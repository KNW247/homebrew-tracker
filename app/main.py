"""FastAPI application for Homebrew Competition Tracker."""

from __future__ import annotations

import csv
import io
import json
import re
import shutil
import tempfile
import uuid
import zipfile
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator, model_validator
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from app import __version__ as APP_VERSION
from app import db
from app.config import Settings, load_settings
from app.calendar_feed import build_calendar
from app.guide import render_guide
from app.importer import import_competition_from_url
from app.restore import RestoreError, restore_from_upload
from app.logic import (
    AWARDS,
    COMPETITION_MANUAL_STATUSES,
    DELIVERY_METHODS,
    ENTRY_STATUSES,
    PLACES,
    SCORE_SECTIONS,
    beer_archive_state,
    competition_archive_state,
    compute_beer_plan,
    compute_competition_fields,
    compute_metrics,
    compute_summary,
    entry_places,
    is_medal,
    judge_sheet_total,
    validate_and_detect_upload,
)

BEER_STATUSES = db.BEER_STATUSES

STATIC_DIR = Path(__file__).resolve().parent / "static"
# A full ZIP backup holds every score sheet, so it may be far larger than one upload.
RESTORE_MAX_BYTES = 2 * 1024 * 1024 * 1024

_ISO_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}", re.ASCII)


def _parse_strict_date(text: str) -> str:
    """Accept only YYYY-MM-DD. date.fromisoformat alone also takes 20261201 and 2026-W50-1."""
    if not _ISO_DATE_RE.fullmatch(text):
        raise ValueError("Dates must use the YYYY-MM-DD format")
    return date.fromisoformat(text).isoformat()


def _blank_to_none(value: Any) -> Any:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    return value


class CompetitionPayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    organizer: str = Field(default="", max_length=200)
    location: str = Field(default="", max_length=200)
    website_url: str = Field(default="", max_length=500)
    # Required unless judging_only: then it defaults to the first judging day.
    shipping_deadline: str = ""
    judging_date: str = ""
    prep_lead_days: int = Field(default=28, ge=0, le=365)
    ship_lead_days: int = Field(default=5, ge=0, le=365)
    delivery_method: str = Field(default="mail")
    manual_status: str = Field(default="auto")
    notes: str = Field(default="", max_length=4000)
    entered: bool = False
    paid: bool = False
    entry_fee: float | None = Field(default=None, ge=0, le=10000)
    bottles_per_entry: int | None = Field(default=None, ge=0, le=50)
    shipping_cost: float | None = Field(default=None, ge=0, le=100000)
    # The brewer judges here, on these days; judging_only: judging without entering.
    judging: bool = False
    judging_only: bool = False
    my_judging_dates: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("entry_fee", "bottles_per_entry", "shipping_cost", mode="before")
    @classmethod
    def _blank_number(cls, value: Any) -> Any:
        return _blank_to_none(value)

    @field_validator("name", "organizer", "location", "website_url", "notes", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        return "" if value is None else str(value).strip()

    @field_validator("shipping_deadline")
    @classmethod
    def _validate_shipping_date(cls, value: str) -> str:
        text = value.strip()
        return _parse_strict_date(text) if text else ""

    @field_validator("my_judging_dates", mode="before")
    @classmethod
    def _split_judging_dates(cls, value: Any) -> Any:
        if value is None:
            return []
        if isinstance(value, str):
            return [part for part in (p.strip() for p in value.split(",")) if part]
        return value

    @field_validator("my_judging_dates")
    @classmethod
    def _validate_judging_dates(cls, value: list[str]) -> list[str]:
        days = {_parse_strict_date(text.strip()) for text in value if text.strip()}
        return sorted(days)

    @model_validator(mode="after")
    def _deadline_or_judging(self) -> "CompetitionPayload":
        if self.judging_only:
            self.judging = True
            if not self.shipping_deadline:
                first = self.my_judging_dates[0] if self.my_judging_dates else self.judging_date
                if not first:
                    raise ValueError("Add a judging day for a competition you're only judging")
                self.shipping_deadline = first
        elif not self.shipping_deadline:
            raise ValueError("Shipping / drop-off deadline is required")
        if not self.judging:
            self.my_judging_dates = []
        return self

    @field_validator("judging_date", mode="before")
    @classmethod
    def _validate_judging_date(cls, value: Any) -> str:
        if value is None:
            return ""
        text = str(value).strip()
        return _parse_strict_date(text) if text else ""

    @field_validator("delivery_method", mode="before")
    @classmethod
    def _validate_delivery_method(cls, value: Any) -> str:
        val = "mail" if value is None else str(value).strip().lower().replace("-", "").replace(" ", "")
        if val not in DELIVERY_METHODS:
            raise ValueError(f"delivery_method must be one of {DELIVERY_METHODS}")
        return val

    @field_validator("manual_status")
    @classmethod
    def _validate_manual_status(cls, value: str) -> str:
        val = value.strip().lower()
        if val not in COMPETITION_MANUAL_STATUSES:
            raise ValueError(f"manual_status must be one of {COMPETITION_MANUAL_STATUSES}")
        return val


class CompetitionFlagsPayload(BaseModel):
    entered: bool | None = None
    paid: bool | None = None


class ProfilePayload(BaseModel):
    """The brewer's own details, kept handy for competition registration forms."""

    name: str = Field(default="", max_length=200)
    email: str = Field(default="", max_length=200)
    phone: str = Field(default="", max_length=50)
    address: str = Field(default="", max_length=1000)
    clubs: str = Field(default="", max_length=1000)
    circuits: str = Field(default="", max_length=1000)
    aha_number: str = Field(default="", max_length=50)
    bjcp_id: str = Field(default="", max_length=50)
    mhp_number: str = Field(default="", max_length=50)

    @field_validator("*", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        return "" if value is None else str(value).strip()


class JudgeScorePayload(BaseModel):
    """One judge's BJCP score sheet. Every section is optional."""

    judge_name: str = Field(default="", max_length=100)
    aroma: float | None = Field(default=None, ge=0, le=SCORE_SECTIONS["aroma"])
    appearance: float | None = Field(default=None, ge=0, le=SCORE_SECTIONS["appearance"])
    flavor: float | None = Field(default=None, ge=0, le=SCORE_SECTIONS["flavor"])
    mouthfeel: float | None = Field(default=None, ge=0, le=SCORE_SECTIONS["mouthfeel"])
    overall: float | None = Field(default=None, ge=0, le=SCORE_SECTIONS["overall"])
    # The judge's total on its own, for a sheet kept without the sections. When sections are
    # given they decide the total instead.
    total: float | None = Field(default=None, ge=0, le=50)

    @field_validator("judge_name", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        return "" if value is None else str(value).strip()

    @field_validator("aroma", "appearance", "flavor", "mouthfeel", "overall", "total", mode="before")
    @classmethod
    def _blank_number(cls, value: Any) -> Any:
        return _blank_to_none(value)


class CompetitionImportPayload(BaseModel):
    url: str = Field(..., min_length=1, max_length=500)


class CompetitionStatusPayload(BaseModel):
    manual_status: str
    # With shipped or judged: also set that status on the competition's beer entries.
    apply_to_entries: bool = False

    @field_validator("manual_status")
    @classmethod
    def _validate_manual_status(cls, value: str) -> str:
        val = value.strip().lower()
        if val not in COMPETITION_MANUAL_STATUSES:
            raise ValueError(f"manual_status must be one of {COMPETITION_MANUAL_STATUSES}")
        return val


class BeerPayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    bjcp_style: str = Field(default="", max_length=150)
    batch_notes: str = Field(default="", max_length=4000)
    # Brewing status, shared by every competition the beer is in. Left out: unchanged.
    status: str | None = Field(default=None)
    # Only read when a beer is created: enter it in these competitions straight away.
    competition_ids: list[int] = Field(default_factory=list, max_length=200)
    # Left out on an update: unchanged.
    batch_number: str = Field(default="", max_length=50)
    bottles_packaged: int | None = Field(default=None, ge=0, le=10000)
    ready_days: int | None = Field(default=None, ge=1, le=730)

    @field_validator("name", "bjcp_style", "batch_notes", "batch_number", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        return "" if value is None else str(value).strip()

    @field_validator("bottles_packaged", "ready_days", mode="before")
    @classmethod
    def _blank_number(cls, value: Any) -> Any:
        return _blank_to_none(value)

    def to_db(self) -> dict[str, Any]:
        """Fields for the database. Optional beer fields not sent are left out, so an
        update from a client that doesn't know them keeps their values."""
        data = self.model_dump()
        for name in db.BEER_EXTRA_FIELDS:
            if name not in self.model_fields_set:
                data.pop(name)
        return data


    @field_validator("status")
    @classmethod
    def _validate_status(cls, value: str | None) -> str | None:
        if value is not None and value not in BEER_STATUSES:
            raise ValueError(f"status must be one of {BEER_STATUSES}")
        return value


class ArchivePayload(BaseModel):
    # archived / active: set by hand. auto: archived once its competitions are judged
    # or its bottles are gone.
    mode: str

    @field_validator("mode")
    @classmethod
    def _validate_mode(cls, value: str) -> str:
        if value not in db.ARCHIVE_MODES:
            raise ValueError(f"mode must be one of {db.ARCHIVE_MODES}")
        return value


class AddBeersPayload(BaseModel):
    beer_ids: list[int] = Field(..., min_length=1, max_length=200)


class EntryPayload(BaseModel):
    """One beer in one competition.

    Give beer_id to use a saved beer. Without it, beer_name (with bjcp_style and batch_notes)
    creates a new beer on POST, and on PUT updates the entry's beer everywhere it is entered.
    """

    competition_id: int = Field(..., gt=0)
    beer_id: int | None = Field(default=None, gt=0)
    beer_name: str = Field(default="", max_length=200)
    bjcp_style: str = Field(default="", max_length=150)
    batch_notes: str = Field(default="", max_length=4000)
    # Shipped or Judged for this competition; any other value means "not yet", and the entry
    # shows its beer's brewing status. Older clients send a brewing stage here instead of
    # beer_status, and it is set on the beer.
    entry_status: str = Field(default="Planned")
    # The beer's brewing status (Planned .. Packaged), shared by all its competitions.
    beer_status: str | None = Field(default=None)
    score: float | None = Field(default=None, ge=0.0, le=50.0)
    # Older clients send one award. Newer ones send the category place and the Best of Show
    # place, and award is then worked out from them.
    award: str = Field(default="None")
    category_place: str | None = Field(default=None)
    bos_place: str | None = Field(default=None)
    judge_notes: str = Field(default="", max_length=4000)
    # Left out: the entry's judge score sheets stay as they are. A list replaces them all.
    judge_scores: list[JudgeScorePayload] | None = Field(default=None, max_length=10)

    @field_validator("category_place", "bos_place")
    @classmethod
    def _validate_place(cls, value: str | None) -> str | None:
        if value is not None and value not in PLACES:
            raise ValueError(f"place must be one of {PLACES}")
        return value

    @field_validator("beer_name", "bjcp_style", "batch_notes", "judge_notes", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        return "" if value is None else str(value).strip()

    @field_validator("score", mode="before")
    @classmethod
    def _empty_score_to_none(cls, value: Any) -> Any:
        if value is None or value == "":
            return None
        return float(value)

    @field_validator("entry_status")
    @classmethod
    def _validate_entry_status(cls, value: str) -> str:
        if value not in ENTRY_STATUSES:
            raise ValueError(f"entry_status must be one of {ENTRY_STATUSES}")
        return value

    @field_validator("beer_status")
    @classmethod
    def _validate_beer_status(cls, value: str | None) -> str | None:
        if value is not None and value not in BEER_STATUSES:
            raise ValueError(f"beer_status must be one of {BEER_STATUSES}")
        return value

    @field_validator("award")
    @classmethod
    def _validate_award(cls, value: str) -> str:
        if value not in AWARDS:
            raise ValueError(f"award must be one of {AWARDS}")
        return value

    @model_validator(mode="after")
    def _needs_a_beer(self) -> "EntryPayload":
        if self.beer_id is None and not self.beer_name:
            raise ValueError("Choose a beer or give a beer name")
        return self


def _unlink_stored_files(upload_dir: Path, filenames: list[str]) -> None:
    resolved_dir = upload_dir.resolve()
    for name in filenames:
        candidate = (resolved_dir / name).resolve()
        if candidate.parent == resolved_dir and candidate.is_file():
            candidate.unlink(missing_ok=True)


def _load_full_state(settings: Settings) -> dict[str, Any]:
    today = settings.today()
    with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
        raw_comps = db.fetch_all_competitions(conn)
        raw_entries = db.fetch_all_entries(conn)
        raw_sheets = db.fetch_all_score_sheets(conn)
        raw_beers = db.fetch_all_beers(conn)
        raw_judge_scores = db.fetch_all_judge_scores(conn)
        profile = db.fetch_profile(conn)

    judge_by_entry: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for sheet in raw_judge_scores:
        judge_by_entry[int(sheet["entry_id"])].append({**sheet, "total": judge_sheet_total(sheet)})

    sheets_by_entry: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for sheet in raw_sheets:
        sheets_by_entry[int(sheet["entry_id"])].append(
            {
                **sheet,
                "view_url": f"/api/score-sheets/{sheet['id']}",
                "download_url": f"/api/score-sheets/{sheet['id']}?download=1",
            }
        )

    entries_by_comp: dict[int, list[dict[str, Any]]] = defaultdict(list)
    enriched_entries: list[dict[str, Any]] = []
    for entry in raw_entries:
        judges = judge_by_entry.get(int(entry["id"]), [])
        totals = [j["total"] for j in judges if j["total"] is not None]
        item = {
            **entry,
            "score_sheets": sheets_by_entry.get(int(entry["id"]), []),
            "judge_scores": judges,
            "judge_avg": round(sum(totals) / len(totals), 1) if totals else None,
        }
        enriched_entries.append(item)
        entries_by_comp[int(entry["competition_id"])].append(item)

    enriched_comps = []
    for comp in raw_comps:
        comp_entries = entries_by_comp.get(int(comp["id"]), [])
        enriched = compute_competition_fields(comp, comp_entries, today)
        enriched.update(competition_archive_state(enriched, comp_entries, today))
        enriched_comps.append(enriched)
    comp_status_map = {int(c["id"]): c["status"] for c in enriched_comps}
    for entry in enriched_entries:
        entry["competition_status"] = comp_status_map.get(int(entry["competition_id"]), "")

    comp_map = {int(c["id"]): c for c in enriched_comps}
    entries_by_beer: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for entry in enriched_entries:
        if entry.get("beer_id") is None:
            continue
        comp = comp_map.get(int(entry["competition_id"]), {})
        entries_by_beer[int(entry["beer_id"])].append(
            {
                "entry_id": entry["id"],
                "competition_id": entry["competition_id"],
                "competition_name": entry["competition_name"],
                "shipping_deadline": entry["competition_shipping_deadline"],
                "competition_status": comp.get("status", ""),
                "entry_status": entry["entry_status"],
                "score": entry["score"],
                "award": entry["award"],
                "category_place": entry.get("category_place", "None"),
                "bos_place": entry.get("bos_place", "None"),
                "score_sheet_count": len(entry["score_sheets"]),
                "judge_scores": entry["judge_scores"],
            }
        )
    beers = []
    for beer in raw_beers:
        beer_entries = sorted(
            entries_by_beer.get(int(beer["id"]), []), key=lambda e: e["shipping_deadline"]
        )
        scores = [float(e["score"]) for e in beer_entries if e["score"] is not None]
        sections: dict[str, Any] = {}
        for key in SCORE_SECTIONS:
            vals = [float(j[key]) for e in beer_entries for j in e["judge_scores"] if j[key] is not None]
            sections[key] = round(sum(vals) / len(vals), 1) if vals else None
        plan = compute_beer_plan(beer, beer_entries, comp_map, today)
        beers.append(
            {
                **beer,
                **plan,
                **beer_archive_state(beer, beer_entries, plan),
                "entries": beer_entries,
                "entry_count": len(beer_entries),
                "avg_score": round(sum(scores) / len(scores), 2) if scores else None,
                "best_score": max(scores) if scores else None,
                "award_count": sum(1 for e in beer_entries if entry_places(e) != ("None", "None")),
                "medal_count": sum(1 for e in beer_entries if is_medal(e)),
                "section_averages": sections,
            }
        )
    plans = {int(b["id"]): b for b in beers}
    for entry in enriched_entries:
        plan = plans.get(int(entry["beer_id"])) if entry.get("beer_id") is not None else None
        entry["beer_brew_by"] = plan["brew_by"] if plan else None
        entry["beer_brew_late"] = bool(plan and plan["brew_late"])

    summary = compute_summary(enriched_comps, enriched_entries)
    summary["total_beers"] = len(beers)
    return {
        "today": today.isoformat(),
        "timezone": settings.timezone,
        "max_upload_mb": settings.max_upload_mb,
        "competitions": enriched_comps,
        "entries": enriched_entries,
        "beers": beers,
        "summary": summary,
        "metrics": compute_metrics(enriched_comps, enriched_entries, beers),
        "profile": {**ProfilePayload().model_dump(), **profile},
    }


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or load_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        settings.ensure_dirs()
        db.init_db(settings.db_path, settings.sqlite_vfs)
        yield

    application = FastAPI(title="Homebrew Competition Tracker", version=APP_VERSION, lifespan=lifespan)
    application.state.settings = settings

    def _find(items: list[dict[str, Any]], item_id: int, what: str) -> dict[str, Any]:
        for item in items:
            if int(item["id"]) == item_id:
                return item
        raise HTTPException(status_code=404, detail=f"{what} not found")

    def _check_batch_number(conn: Any, data: dict[str, Any], beer_id: int | None) -> None:
        number = data.get("batch_number") or ""
        if db.batch_number_taken(conn, number, beer_id):
            raise HTTPException(status_code=409, detail=f"Batch number {number} is already used by another beer")

    @application.middleware("http")
    async def no_cache_api(request: Request, call_next):
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        else:
            # Revalidate the page and its assets each load so a redeploy shows up at once.
            response.headers.setdefault("Cache-Control", "no-cache")
        return response

    @application.get("/", response_class=HTMLResponse)
    async def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    application.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @application.get("/api/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "version": APP_VERSION,
            "today": settings.today().isoformat(),
            "timezone": settings.timezone,
            "max_upload_mb": settings.max_upload_mb,
        }

    @application.get("/api/dashboard")
    def get_dashboard() -> dict[str, Any]:
        return {**_load_full_state(settings), "version": APP_VERSION}

    @application.get("/api/competitions")
    def list_competitions() -> list[dict[str, Any]]:
        return _load_full_state(settings)["competitions"]

    @application.post("/api/competitions", status_code=201)
    def create_competition(payload: CompetitionPayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            comp_id = db.insert_competition(conn, payload.model_dump())
            comp = db.fetch_competition(conn, comp_id)
        return compute_competition_fields(comp, [], settings.today())  # type: ignore[arg-type]

    @application.post("/api/competitions/import")
    def import_competition(payload: CompetitionImportPayload) -> dict[str, Any]:
        """Parse a competition web page into form fields. Nothing is saved."""
        try:
            return import_competition_from_url(payload.url, settings.timezone)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @application.put("/api/competitions/{comp_id}")
    def update_competition(comp_id: int, payload: CompetitionPayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.update_competition(conn, comp_id, payload.model_dump()):
                raise HTTPException(status_code=404, detail="Competition not found")
        state = _load_full_state(settings)
        for comp in state["competitions"]:
            if int(comp["id"]) == comp_id:
                return comp
        raise HTTPException(status_code=404, detail="Competition not found")

    @application.patch("/api/competitions/{comp_id}/status")
    def patch_competition_status(comp_id: int, payload: CompetitionStatusPayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.update_competition_status(conn, comp_id, payload.manual_status):
                raise HTTPException(status_code=404, detail="Competition not found")
            if payload.apply_to_entries and payload.manual_status in ("shipped", "judged"):
                db.set_competition_entries_status(conn, comp_id, payload.manual_status.capitalize())
        state = _load_full_state(settings)
        for comp in state["competitions"]:
            if int(comp["id"]) == comp_id:
                return comp
        raise HTTPException(status_code=404, detail="Competition not found")

    @application.patch("/api/competitions/{comp_id}/flags")
    def patch_competition_flags(comp_id: int, payload: CompetitionFlagsPayload) -> dict[str, Any]:
        """Set Entered and/or Paid. A flag left out stays as it is."""
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            flags = payload.model_dump(exclude_none=True)
            if not db.update_competition_flags(conn, comp_id, flags):
                raise HTTPException(status_code=404, detail="Competition not found")
        return _find(_load_full_state(settings)["competitions"], comp_id, "Competition")

    @application.put("/api/competitions/{comp_id}/archive")
    def archive_competition(comp_id: int, payload: ArchivePayload) -> dict[str, Any]:
        """Archive or unarchive a competition by hand, or hand it back to the automatic rule."""
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.set_competition_archive_mode(conn, comp_id, payload.mode):
                raise HTTPException(status_code=404, detail="Competition not found")
        return _find(_load_full_state(settings)["competitions"], comp_id, "Competition")

    @application.get("/api/profile")
    def get_profile() -> dict[str, Any]:
        return _load_full_state(settings)["profile"]

    @application.put("/api/profile")
    def put_profile(payload: ProfilePayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            db.save_profile(conn, payload.model_dump())
        return payload.model_dump()

    @application.get("/api/metrics")
    def get_metrics() -> dict[str, Any]:
        return _load_full_state(settings)["metrics"]

    @application.get("/api/calendar.ics")
    def calendar_feed() -> Response:
        """Deadlines as an iCalendar feed that calendar apps can subscribe to."""
        state = _load_full_state(settings)
        return Response(
            content=build_calendar(state["competitions"], state["beers"]),
            media_type="text/calendar; charset=utf-8",
            headers={"Content-Disposition": 'inline; filename="homebrew-tracker.ics"'},
        )

    @application.get("/guide", response_class=HTMLResponse)
    def user_guide() -> HTMLResponse:
        return HTMLResponse(render_guide())

    @application.delete("/api/competitions/{comp_id}")
    def delete_competition(comp_id: int) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            deleted, stored_files = db.delete_competition(conn, comp_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Competition not found")
        _unlink_stored_files(settings.upload_dir, stored_files)
        return {"deleted": True, "removed_files": len(stored_files)}

    @application.get("/api/entries")
    def list_entries() -> list[dict[str, Any]]:
        return _load_full_state(settings)["entries"]

    @application.get("/api/beers")
    def list_beers() -> list[dict[str, Any]]:
        return _load_full_state(settings)["beers"]

    @application.post("/api/beers", status_code=201)
    def create_beer(payload: BeerPayload) -> dict[str, Any]:
        comp_ids = list(dict.fromkeys(payload.competition_ids))
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            for comp_id in comp_ids:
                if not db.fetch_competition(conn, comp_id):
                    raise HTTPException(status_code=404, detail="Competition not found")
            data = payload.to_db()
            _check_batch_number(conn, data, None)
            beer_id = db.insert_beer(conn, data)
            for comp_id in comp_ids:
                db.insert_entry(conn, {"competition_id": comp_id, "beer_id": beer_id})
        return _find(_load_full_state(settings)["beers"], beer_id, "Beer")

    @application.put("/api/beers/{beer_id}")
    def update_beer(beer_id: int, payload: BeerPayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            data = payload.to_db()
            _check_batch_number(conn, data, beer_id)
            if not db.update_beer(conn, beer_id, data):
                raise HTTPException(status_code=404, detail="Beer not found")
        return _find(_load_full_state(settings)["beers"], beer_id, "Beer")

    @application.put("/api/beers/{beer_id}/archive")
    def archive_beer(beer_id: int, payload: ArchivePayload) -> dict[str, Any]:
        """Archive or unarchive a beer by hand, or hand it back to the automatic rule."""
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.set_beer_archive_mode(conn, beer_id, payload.mode):
                raise HTTPException(status_code=404, detail="Beer not found")
        return _find(_load_full_state(settings)["beers"], beer_id, "Beer")

    @application.delete("/api/beers")
    def delete_all_beers() -> dict[str, Any]:
        """Delete every beer and its entries, scores and score sheets. Competitions stay."""
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            beers, entries, stored_files = db.delete_all_beers(conn)
        _unlink_stored_files(settings.upload_dir, stored_files)
        return {"deleted_beers": beers, "removed_entries": entries, "removed_files": len(stored_files)}

    @application.delete("/api/beers/{beer_id}")
    def delete_beer(beer_id: int, force: bool = Query(default=False)) -> dict[str, Any]:
        """Delete a beer. A beer entered in competitions needs force=1, which deletes those
        entries with their scores and score sheets too."""
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.fetch_beer(conn, beer_id):
                raise HTTPException(status_code=404, detail="Beer not found")
            count = db.count_beer_entries(conn, beer_id)
            if count and not force:
                raise HTTPException(
                    status_code=409,
                    detail=f"This beer is entered in {count} competition(s). Remove those entries first.",
                )
            _, stored_files = db.delete_beer(conn, beer_id)
        _unlink_stored_files(settings.upload_dir, stored_files)
        return {"deleted": True, "removed_entries": count, "removed_files": len(stored_files)}

    @application.post("/api/competitions/{comp_id}/entries", status_code=201)
    def add_beers_to_competition(comp_id: int, payload: AddBeersPayload) -> dict[str, Any]:
        """Enter saved beers in a competition. Beers already entered there are skipped."""
        added: list[int] = []
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.fetch_competition(conn, comp_id):
                raise HTTPException(status_code=404, detail="Competition not found")
            for beer_id in dict.fromkeys(payload.beer_ids):
                if not db.fetch_beer(conn, beer_id):
                    raise HTTPException(status_code=404, detail="Beer not found")
                if db.entry_exists_for(conn, comp_id, beer_id):
                    continue
                added.append(db.insert_entry(conn, {"competition_id": comp_id, "beer_id": beer_id}))
        return {"added_entry_ids": added, "skipped": len(set(payload.beer_ids)) - len(added)}

    @application.delete("/api/competitions/{comp_id}/entries")
    def remove_all_competition_entries(comp_id: int) -> dict[str, Any]:
        """Take every beer out of a competition. The beers stay saved."""
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.fetch_competition(conn, comp_id):
                raise HTTPException(status_code=404, detail="Competition not found")
            removed, stored_files = db.delete_competition_entries(conn, comp_id)
        _unlink_stored_files(settings.upload_dir, stored_files)
        return {"removed_entries": removed, "removed_files": len(stored_files)}

    @application.post("/api/entries", status_code=201)
    def create_entry(payload: EntryPayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.fetch_competition(conn, payload.competition_id):
                raise HTTPException(status_code=404, detail="Competition not found")
            if payload.beer_id is not None:
                if not db.fetch_beer(conn, payload.beer_id):
                    raise HTTPException(status_code=404, detail="Beer not found")
                if db.entry_exists_for(conn, payload.competition_id, payload.beer_id):
                    raise HTTPException(
                        status_code=409, detail="That beer is already entered in this competition"
                    )
            entry_id = db.insert_entry(conn, payload.model_dump())
            entry = db.fetch_entry(conn, entry_id)
        assert entry is not None
        entry["score_sheets"] = []
        return entry

    @application.put("/api/entries/{entry_id}")
    def update_entry(entry_id: int, payload: EntryPayload) -> dict[str, Any]:
        data = payload.model_dump()
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            existing = db.fetch_entry(conn, entry_id)
            if not existing:
                raise HTTPException(status_code=404, detail="Entry not found")
            if not db.fetch_competition(conn, payload.competition_id):
                raise HTTPException(status_code=404, detail="Competition not found")
            if payload.beer_id is None:
                # Older clients send the beer's fields instead of a beer: update that beer.
                data["beer_id"] = existing["beer_id"]
                db.update_beer(
                    conn,
                    int(existing["beer_id"]),
                    {"name": payload.beer_name, "bjcp_style": payload.bjcp_style,
                     "batch_notes": payload.batch_notes},
                )
            elif not db.fetch_beer(conn, payload.beer_id):
                raise HTTPException(status_code=404, detail="Beer not found")
            if db.entry_exists_for(conn, payload.competition_id, int(data["beer_id"]), entry_id):
                raise HTTPException(
                    status_code=409, detail="That beer is already entered in this competition"
                )
            db.update_entry(conn, entry_id, data)
        return _find(_load_full_state(settings)["entries"], entry_id, "Entry")

    @application.delete("/api/entries/{entry_id}")
    def delete_entry(entry_id: int) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            deleted, stored_files = db.delete_entry(conn, entry_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Entry not found")
        _unlink_stored_files(settings.upload_dir, stored_files)
        return {"deleted": True, "removed_files": len(stored_files)}

    @application.post("/api/entries/{entry_id}/score-sheets", status_code=201)
    async def upload_score_sheets(
        entry_id: int,
        files: list[UploadFile] = File(...),
    ) -> list[dict[str, Any]]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.fetch_entry(conn, entry_id):
                raise HTTPException(status_code=404, detail="Entry not found")

        if not files:
            raise HTTPException(status_code=400, detail="No files provided")

        saved_temp_files: list[tuple[Path, str, str, str, int]] = []
        written_paths: list[Path] = []
        max_bytes = settings.max_upload_bytes

        try:
            for upload in files:
                first_chunk = await upload.read(65536)
                if not first_chunk:
                    raise HTTPException(status_code=400, detail="Uploaded file is empty")

                try:
                    original_name, canonical_ext, mime_type = validate_and_detect_upload(
                        upload.filename, first_chunk
                    )
                except ValueError as exc:
                    raise HTTPException(status_code=400, detail=str(exc)) from exc

                stored_name = f"{uuid.uuid4().hex}{canonical_ext}"
                dest_path = settings.upload_dir / stored_name
                total_size = len(first_chunk)
                if total_size > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds maximum size of {settings.max_upload_mb} MB",
                    )

                written_paths.append(dest_path)
                with dest_path.open("wb") as out_file:
                    out_file.write(first_chunk)
                    while True:
                        chunk = await upload.read(65536)
                        if not chunk:
                            break
                        total_size += len(chunk)
                        if total_size > max_bytes:
                            raise HTTPException(
                                status_code=413,
                                detail=f"File exceeds maximum size of {settings.max_upload_mb} MB",
                            )
                        out_file.write(chunk)

                saved_temp_files.append(
                    (dest_path, original_name, stored_name, mime_type, total_size)
                )
        except Exception:
            for path in written_paths:
                path.unlink(missing_ok=True)
            raise
        finally:
            for upload in files:
                await upload.close()

        created: list[dict[str, Any]] = []
        try:
            with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
                for _path, original_name, stored_name, mime_type, total_size in saved_temp_files:
                    sheet = db.insert_score_sheet(
                        conn,
                        entry_id=entry_id,
                        original_filename=original_name,
                        stored_filename=stored_name,
                        mime_type=mime_type,
                        size_bytes=total_size,
                    )
                    created.append(
                        {
                            **sheet,
                            "view_url": f"/api/score-sheets/{sheet['id']}",
                            "download_url": f"/api/score-sheets/{sheet['id']}?download=1",
                        }
                    )
        except Exception:
            for path, *_ in saved_temp_files:
                path.unlink(missing_ok=True)
            raise

        return created

    @application.get("/api/score-sheets/{sheet_id}")
    def get_score_sheet(sheet_id: int, download: bool = Query(default=False)) -> FileResponse:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            sheet = db.fetch_score_sheet(conn, sheet_id)
        if not sheet:
            raise HTTPException(status_code=404, detail="Score sheet not found")

        resolved_dir = settings.upload_dir.resolve()
        file_path = (resolved_dir / sheet["stored_filename"]).resolve()
        if file_path.parent != resolved_dir or not file_path.is_file():
            raise HTTPException(status_code=404, detail="Score sheet file missing from storage")

        disposition = "attachment" if download else "inline"
        return FileResponse(
            path=file_path,
            media_type=sheet["mime_type"],
            filename=sheet["original_filename"],
            content_disposition_type=disposition,
            headers={"X-Content-Type-Options": "nosniff"},
        )

    @application.delete("/api/score-sheets/{sheet_id}")
    def delete_score_sheet(sheet_id: int) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            stored_filename = db.delete_score_sheet(conn, sheet_id)
        if not stored_filename:
            raise HTTPException(status_code=404, detail="Score sheet not found")
        _unlink_stored_files(settings.upload_dir, [stored_filename])
        return {"deleted": True}

    @application.get("/api/export/json")
    def export_json() -> Response:
        state = _load_full_state(settings)
        stamp = settings.today().strftime("%Y%m%d")
        payload = json.dumps(state, indent=2)
        return JSONResponse(
            content=json.loads(payload),
            headers={
                "Content-Disposition": f'attachment; filename="homebrew-tracker-{stamp}.json"'
            },
        )

    @application.get("/api/export/csv")
    def export_csv() -> Response:
        state = _load_full_state(settings)
        comp_map = {int(c["id"]): c for c in state["competitions"]}
        beer_map = {b["id"]: b for b in state["beers"]}
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "entry_id",
                "beer_id",
                "competition_name",
                "delivery_method",
                "shipping_deadline",
                "judging_date",
                "competition_status",
                "beer_name",
                "bjcp_style",
                "entry_status",
                "score",
                "award",
                "category_place",
                "bos_place",
                "judge_scores",
                "batch_number",
                "entry_fee",
                "bottles_per_entry",
                "batch_notes",
                "judge_notes",
                "score_sheets",
            ]
        )
        for entry in state["entries"]:
            comp = comp_map.get(int(entry["competition_id"]), {})
            sheet_names = "; ".join(s["original_filename"] for s in entry.get("score_sheets", []))
            beer = beer_map.get(entry.get("beer_id"), {})
            judges = "; ".join(
                f"{j['judge_name'] or 'Judge'}: {j['total']:g}"
                for j in entry.get("judge_scores", []) if j["total"] is not None
            )
            writer.writerow(
                [
                    entry["id"],
                    entry.get("beer_id", ""),
                    comp.get("name", entry.get("competition_name", "")),
                    comp.get("delivery_method", "mail"),
                    comp.get("shipping_deadline", ""),
                    comp.get("judging_date", ""),
                    comp.get("status", ""),
                    entry["beer_name"],
                    entry["bjcp_style"],
                    entry["entry_status"],
                    "" if entry["score"] is None else entry["score"],
                    entry["award"],
                    entry.get("category_place", "None"),
                    entry.get("bos_place", "None"),
                    judges,
                    beer.get("batch_number", ""),
                    "" if comp.get("entry_fee") is None else comp.get("entry_fee"),
                    "" if comp.get("bottles_per_entry") is None else comp.get("bottles_per_entry"),
                    entry["batch_notes"],
                    entry["judge_notes"],
                    sheet_names,
                ]
            )
        stamp = settings.today().strftime("%Y%m%d")
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="homebrew-entries-{stamp}.csv"'
            },
        )

    @application.get("/api/backup")
    def download_backup() -> FileResponse:
        state = _load_full_state(settings)
        stamp = settings.today().strftime("%Y%m%d")
        tmp_dir = Path(tempfile.mkdtemp(prefix="hb-backup-"))
        db_snap = tmp_dir / "homebrew.db"
        zip_path = tmp_dir / f"homebrew-tracker-backup-{stamp}.zip"

        db.create_sqlite_backup(settings.db_path, db_snap, settings.sqlite_vfs)

        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(db_snap, arcname="data/homebrew.db")
            zf.writestr("export.json", json.dumps(state, indent=2))
            for entry in state["entries"]:
                for sheet in entry.get("score_sheets", []):
                    src_file = settings.upload_dir / sheet["stored_filename"]
                    if src_file.is_file():
                        zf.write(src_file, arcname=f"uploads/{sheet['stored_filename']}")

        def _cleanup() -> None:
            for item in tmp_dir.iterdir():
                item.unlink(missing_ok=True)
            tmp_dir.rmdir()

        return FileResponse(
            path=zip_path,
            media_type="application/zip",
            filename=zip_path.name,
            background=BackgroundTask(_cleanup),
        )

    @application.post("/api/restore")
    async def restore_backup(file: UploadFile = File(...)) -> dict[str, Any]:
        """Replace all data with a ZIP backup or JSON export. The old database is kept aside."""
        work_dir = Path(tempfile.mkdtemp(prefix="hb-restore-"))
        try:
            upload_path = work_dir / "upload"
            size = 0
            with open(upload_path, "wb") as out:
                while chunk := await file.read(1024 * 1024):
                    size += len(chunk)
                    if size > RESTORE_MAX_BYTES:
                        raise HTTPException(status_code=413, detail="That backup is too large to restore here.")
                    out.write(chunk)
            if not size:
                raise HTTPException(status_code=400, detail="The chosen file is empty.")
            try:
                return await run_in_threadpool(
                    restore_from_upload,
                    upload_path, work_dir, settings.db_path, settings.upload_dir, settings.sqlite_vfs
                )
            except RestoreError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)

    return application


app = create_app()
