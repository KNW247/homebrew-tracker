"""FastAPI application for Homebrew Competition Tracker."""

from __future__ import annotations

import csv
import io
import json
import re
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
from pydantic import BaseModel, Field, field_validator
from starlette.background import BackgroundTask

from app import db
from app.config import Settings, load_settings
from app.importer import import_competition_from_url
from app.logic import (
    AWARDS,
    COMPETITION_MANUAL_STATUSES,
    DELIVERY_METHODS,
    ENTRY_STATUSES,
    compute_competition_fields,
    compute_summary,
    validate_and_detect_upload,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"

_ISO_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}", re.ASCII)


def _parse_strict_date(text: str) -> str:
    """Accept only YYYY-MM-DD. date.fromisoformat alone also takes 20261201 and 2026-W50-1."""
    if not _ISO_DATE_RE.fullmatch(text):
        raise ValueError("Dates must use the YYYY-MM-DD format")
    return date.fromisoformat(text).isoformat()


class CompetitionPayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    organizer: str = Field(default="", max_length=200)
    location: str = Field(default="", max_length=200)
    website_url: str = Field(default="", max_length=500)
    shipping_deadline: str
    judging_date: str = ""
    prep_lead_days: int = Field(default=28, ge=0, le=365)
    ship_lead_days: int = Field(default=5, ge=0, le=365)
    delivery_method: str = Field(default="mail")
    manual_status: str = Field(default="auto")
    notes: str = Field(default="", max_length=4000)

    @field_validator("name", "organizer", "location", "website_url", "notes", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        return "" if value is None else str(value).strip()

    @field_validator("shipping_deadline")
    @classmethod
    def _validate_shipping_date(cls, value: str) -> str:
        return _parse_strict_date(value.strip())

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


class CompetitionImportPayload(BaseModel):
    url: str = Field(..., min_length=1, max_length=500)


class CompetitionStatusPayload(BaseModel):
    manual_status: str

    @field_validator("manual_status")
    @classmethod
    def _validate_manual_status(cls, value: str) -> str:
        val = value.strip().lower()
        if val not in COMPETITION_MANUAL_STATUSES:
            raise ValueError(f"manual_status must be one of {COMPETITION_MANUAL_STATUSES}")
        return val


class EntryPayload(BaseModel):
    competition_id: int = Field(..., gt=0)
    beer_name: str = Field(..., min_length=1, max_length=200)
    bjcp_style: str = Field(default="", max_length=150)
    batch_notes: str = Field(default="", max_length=4000)
    entry_status: str = Field(default="Planned")
    score: float | None = Field(default=None, ge=0.0, le=50.0)
    award: str = Field(default="None")
    judge_notes: str = Field(default="", max_length=4000)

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

    @field_validator("award")
    @classmethod
    def _validate_award(cls, value: str) -> str:
        if value not in AWARDS:
            raise ValueError(f"award must be one of {AWARDS}")
        return value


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
        item = {
            **entry,
            "score_sheets": sheets_by_entry.get(int(entry["id"]), []),
        }
        enriched_entries.append(item)
        entries_by_comp[int(entry["competition_id"])].append(item)

    enriched_comps = [
        compute_competition_fields(comp, entries_by_comp.get(int(comp["id"]), []), today)
        for comp in raw_comps
    ]
    comp_status_map = {int(c["id"]): c["status"] for c in enriched_comps}
    for entry in enriched_entries:
        entry["competition_status"] = comp_status_map.get(int(entry["competition_id"]), "")

    summary = compute_summary(enriched_comps, enriched_entries)
    return {
        "today": today.isoformat(),
        "timezone": settings.timezone,
        "max_upload_mb": settings.max_upload_mb,
        "competitions": enriched_comps,
        "entries": enriched_entries,
        "summary": summary,
    }


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or load_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        settings.ensure_dirs()
        db.init_db(settings.db_path, settings.sqlite_vfs)
        yield

    application = FastAPI(title="Homebrew Competition Tracker", version="1.0.0", lifespan=lifespan)
    application.state.settings = settings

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
            "today": settings.today().isoformat(),
            "timezone": settings.timezone,
            "max_upload_mb": settings.max_upload_mb,
        }

    @application.get("/api/dashboard")
    def get_dashboard() -> dict[str, Any]:
        return _load_full_state(settings)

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
        state = _load_full_state(settings)
        for comp in state["competitions"]:
            if int(comp["id"]) == comp_id:
                return comp
        raise HTTPException(status_code=404, detail="Competition not found")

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

    @application.post("/api/entries", status_code=201)
    def create_entry(payload: EntryPayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.fetch_competition(conn, payload.competition_id):
                raise HTTPException(status_code=404, detail="Competition not found")
            entry_id = db.insert_entry(conn, payload.model_dump())
            entry = db.fetch_entry(conn, entry_id)
        assert entry is not None
        entry["score_sheets"] = []
        return entry

    @application.put("/api/entries/{entry_id}")
    def update_entry(entry_id: int, payload: EntryPayload) -> dict[str, Any]:
        with db.get_connection(settings.db_path, settings.sqlite_vfs) as conn:
            if not db.fetch_competition(conn, payload.competition_id):
                raise HTTPException(status_code=404, detail="Competition not found")
            if not db.update_entry(conn, entry_id, payload.model_dump()):
                raise HTTPException(status_code=404, detail="Entry not found")
        state = _load_full_state(settings)
        for entry in state["entries"]:
            if int(entry["id"]) == entry_id:
                return entry
        raise HTTPException(status_code=404, detail="Entry not found")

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
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "entry_id",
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
                "batch_notes",
                "judge_notes",
                "score_sheets",
            ]
        )
        for entry in state["entries"]:
            comp = comp_map.get(int(entry["competition_id"]), {})
            sheet_names = "; ".join(s["original_filename"] for s in entry.get("score_sheets", []))
            writer.writerow(
                [
                    entry["id"],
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

    return application


app = create_app()
