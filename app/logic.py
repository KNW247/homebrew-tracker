"""Domain calculations, summary aggregations, and upload validation."""

from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Any

COMPETITION_MANUAL_STATUSES = ("auto", "shipped", "judged")
DELIVERY_METHODS = ("mail", "dropoff")
ENTRY_STATUSES = ("Planned", "Brewing", "Conditioning", "Packaged", "Shipped", "Judged")
AWARDS = ("None", "1st", "2nd", "3rd", "HM", "BOS")
PLACES = ("None", "1st", "2nd", "3rd", "HM", "HM 1st", "HM 2nd", "HM 3rd")
MEDAL_PLACES = ("1st", "2nd", "3rd")
# Most points each section of a BJCP score sheet allows.
SCORE_SECTIONS = {"aroma": 12, "appearance": 3, "flavor": 20, "mouthfeel": 5, "overall": 10}
# A competition still not marked Shipped this many days after its deadline, with no judging
# date, is treated as past judging.
FOLLOWUP_DAYS_WITHOUT_JUDGING_DATE = 14
# A judged competition with every result in is archived this many days after judging.
COMPETITION_ARCHIVE_DAYS = 14
COMPETITION_BADGES = ("Prep Soon", "Pack & Ship", "Shipped", "Judged", "Overdue", "Upcoming")

ALLOWED_FILE_TYPES: dict[str, str] = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


def parse_iso_date(value: str | None) -> date | None:
    """Parse an optional YYYY-MM-DD string into a date, returning None if blank."""
    if not value:
        return None
    return date.fromisoformat(value.strip())


def _detect_magic_mime(head_bytes: bytes) -> str | None:
    if head_bytes.startswith(b"%PDF-"):
        return "application/pdf"
    if head_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    return None


def validate_and_detect_upload(filename: str | None, head_bytes: bytes) -> tuple[str, str, str]:
    """Validate extension and magic bytes for an uploaded score sheet.

    Returns (sanitized_original_filename, canonical_extension, mime_type).
    """
    raw_name = Path(filename or "").name
    sanitized = re.sub(r"[\x00-\x1f\x7f\"\\/:*?<>|]+", "_", raw_name).strip(" .")
    if not sanitized:
        sanitized = "scoresheet"

    ext = Path(sanitized).suffix.lower()
    if ext not in ALLOWED_FILE_TYPES:
        raise ValueError("Unsupported file type. Allowed extensions: PDF, PNG, JPG, JPEG.")

    expected_mime = ALLOWED_FILE_TYPES[ext]
    detected_mime = _detect_magic_mime(head_bytes)
    if detected_mime != expected_mime:
        raise ValueError(
            f"File content does not match {ext.upper()} format. Upload a valid PDF, PNG, or JPG file."
        )

    canonical_ext = ".jpg" if ext == ".jpeg" else ext
    return sanitized, canonical_ext, expected_mime


def entry_places(entry: dict[str, Any]) -> tuple[str, str]:
    """(category_place, bos_place) of an entry, from its places or, if missing, its award."""
    cat = entry.get("category_place")
    bos = entry.get("bos_place")
    if cat is None and bos is None:
        award = entry.get("award") or "None"
        if award == "BOS":
            return "1st", "1st"
        if award in MEDAL_PLACES or award == "HM":
            return award, "None"
        return "None", "None"
    return cat or "None", bos or "None"


def has_placing(entry: dict[str, Any]) -> bool:
    cat, bos = entry_places(entry)
    return cat != "None" or bos != "None"


def is_medal(entry: dict[str, Any]) -> bool:
    """A medal is 1st, 2nd or 3rd in the category, or any Best of Show place but an HM."""
    cat, bos = entry_places(entry)
    return cat in MEDAL_PLACES or bos in MEDAL_PLACES


# Typical days from brew day until a beer is ready to package and send, by BJCP 2021 style.
# Estimates only: a beer's own ready_days overrides them.
_STYLE_READY_DAYS: dict[str, int] = {
    "9A": 70, "9B": 90, "9C": 70,
    "10": 21, "11": 21, "12": 21, "12C": 28, "13": 28, "14": 28, "15": 28, "16": 28,
    "17A": 42, "17B": 90, "17C": 60, "17D": 120,
    "18": 21, "19": 21, "19B": 35, "20": 28, "20C": 90,
    "21": 21, "21C": 14, "22A": 28, "22B": 42, "22C": 120, "22D": 120,
    "23": 180, "23A": 28, "23G": 28,
    "24": 28, "25": 35, "25C": 49, "26": 35, "26C": 56, "26D": 70, "27": 35,
    "28": 180, "28D": 28, "29": 42, "30": 42, "31": 35, "32": 42, "33": 90, "34": 42,
}
LAGER_READY_DAYS = 42
DEFAULT_READY_DAYS = 35
_STYLE_CODE_RE = re.compile(r"^\s*(\d{1,2})\s*([A-Za-z])?\b")


def style_ready_days(style: str | None) -> int:
    """Estimated brew-to-ready days for a BJCP style such as '5D - German Pils'."""
    match = _STYLE_CODE_RE.match(style or "")
    if not match:
        return DEFAULT_READY_DAYS
    number = int(match.group(1))
    letter = (match.group(2) or "").upper()
    for key in (f"{number}{letter}", str(number)):
        if key in _STYLE_READY_DAYS:
            return _STYLE_READY_DAYS[key]
    if 1 <= number <= 8:
        return LAGER_READY_DAYS
    return DEFAULT_READY_DAYS


def compute_beer_plan(
    beer: dict[str, Any],
    beer_entries: list[dict[str, Any]],
    comps: dict[int, dict[str, Any]],
    today: date,
) -> dict[str, Any]:
    """Brew-by date and bottle counts for a beer.

    beer_entries are the beer's entries; comps maps competition id to its computed fields.
    The brew-by date is the earliest target ship date of a competition still to ship, less
    the beer's ready time. A beer still Planned after that date is late. Bottles packaged,
    less those sent with entries now Shipped or Judged, are the bottles left.
    """
    ready = beer.get("ready_days")
    ready_days = int(ready) if ready not in (None, "") else style_ready_days(beer.get("bjcp_style"))
    brew_by: date | None = None
    bottles_used = 0
    bottles_needed = 0
    for entry in beer_entries:
        comp = comps.get(int(entry["competition_id"]))
        if not comp:
            continue
        per_entry = int(comp.get("bottles_per_entry") or 0)
        if entry.get("entry_status") in ("Shipped", "Judged") or comp.get("status") in ("Shipped", "Judged"):
            bottles_used += per_entry
            continue
        if comp.get("needs_followup"):
            continue
        bottles_needed += per_entry
        by = date.fromisoformat(comp["target_ship_date"]) - timedelta(days=ready_days)
        brew_by = by if brew_by is None or by < brew_by else brew_by
    packaged = beer.get("bottles_packaged")
    # In stock: packaged less those sent. Reserved: needed by entries not yet sent.
    # Free: in stock and not reserved, so available for another competition.
    bottles_left = None if packaged in (None, "") else int(packaged) - bottles_used
    bottles_free = None if bottles_left is None else bottles_left - bottles_needed
    planned = (beer.get("status") or "Planned") == "Planned"
    return {
        "ready_days_effective": ready_days,
        "ready_days_is_estimate": ready in (None, ""),
        "brew_by": brew_by.isoformat() if brew_by else None,
        "days_to_brew_by": (brew_by - today).days if brew_by else None,
        "brew_late": bool(brew_by and planned and today > brew_by),
        "bottles_used": bottles_used,
        "bottles_needed": bottles_needed,
        "bottles_left": bottles_left,
        "bottles_reserved": bottles_needed,
        "bottles_free": bottles_free,
        "bottles_short": bool(bottles_free is not None and bottles_free < 0),
    }


def beer_archive_state(beer: dict[str, Any], beer_entries: list[dict[str, Any]],
                       plan: dict[str, Any]) -> dict[str, Any]:
    """Whether a beer is archived, and why.

    A beer set by hand stays as set. Otherwise it is archived once every competition it is
    entered in is judged, or once its counted bottles are all gone with none still needed.
    """
    mode = beer.get("archive_mode") or "auto"
    if mode == "archived":
        return {"archived": True, "archive_reason": "manual"}
    if mode == "active":
        return {"archived": False, "archive_reason": ""}
    judged = bool(beer_entries) and all(
        e.get("entry_status") == "Judged" or e.get("competition_status") == "Judged"
        for e in beer_entries
    )
    if judged:
        return {"archived": True, "archive_reason": "judged"}
    left = plan.get("bottles_left")
    if left is not None and left <= 0 and not plan.get("bottles_needed") and beer.get("status") == "Packaged":
        return {"archived": True, "archive_reason": "bottles"}
    return {"archived": False, "archive_reason": ""}


def judging_days(comp: dict[str, Any]) -> list[date]:
    """The days the brewer judges at a competition, from my_judging_dates (YYYY-MM-DD, comma-separated)."""
    days = []
    for text in str(comp.get("my_judging_dates") or "").split(","):
        day = parse_iso_date(text.strip())
        if day is not None:
            days.append(day)
    return sorted(set(days))


def competition_archive_state(comp: dict[str, Any], entries: list[dict[str, Any]],
                              today: date) -> dict[str, Any]:
    """Whether a competition is archived, and why. ``comp`` has its computed status.

    A competition set by hand stays as set. Otherwise a judged competition is archived
    COMPETITION_ARCHIVE_DAYS after judging once every entry has a score or a placing. One
    still missing results stays in view until they are in or it is archived by hand. Days
    count from the judging date, or the shipping deadline when there is none.
    """
    mode = comp.get("archive_mode") or "auto"
    if mode == "archived":
        return {"archived": True, "archive_reason": "manual"}
    if mode == "active" or comp.get("status") != "Judged":
        return {"archived": False, "archive_reason": ""}
    judged_on = parse_iso_date(comp.get("judging_date")) or parse_iso_date(comp.get("shipping_deadline"))
    my_days = judging_days(comp)
    if comp.get("judging_only") and my_days:
        judged_on = my_days[-1]
    days = (today - judged_on).days if judged_on is not None else 0
    scored = bool(entries) and all(e.get("score") is not None or has_placing(e) for e in entries)
    # A competition only judged has no results to wait for.
    if comp.get("judging_only") and not entries:
        scored = True
    if scored and days >= COMPETITION_ARCHIVE_DAYS:
        return {"archived": True, "archive_reason": "results"}
    return {"archived": False, "archive_reason": ""}


def judge_sheet_total(sheet: dict[str, Any]) -> float | None:
    """A judge's total: the sum of the sections entered, or, with no sections, the total
    typed in on its own (sheets kept as one number per judge)."""
    values = [sheet.get(k) for k in SCORE_SECTIONS]
    if all(v is None for v in values):
        total = sheet.get("total")
        return None if total is None else float(total)
    return float(sum(float(v) for v in values if v is not None))


def compute_competition_fields(
    comp: dict[str, Any],
    entries: list[dict[str, Any]],
    today: date,
) -> dict[str, Any]:
    """Enrich a competition dictionary with calculated dates, countdowns, status, and entry stats."""
    shipping_date = date.fromisoformat(comp["shipping_deadline"])
    judging_date = parse_iso_date(comp.get("judging_date"))
    prep_lead_days = int(comp["prep_lead_days"])
    ship_lead_days = int(comp["ship_lead_days"])

    prep_date = shipping_date - timedelta(days=prep_lead_days)
    target_ship_date = shipping_date - timedelta(days=ship_lead_days)

    days_remaining = (shipping_date - today).days
    days_to_prep = (prep_date - today).days
    days_to_target_ship = (target_ship_date - today).days
    days_to_judging = (judging_date - today).days if judging_date else None

    manual_status = (comp.get("manual_status") or "auto").lower()
    all_judged = bool(entries) and all(e["entry_status"] == "Judged" for e in entries)
    all_shipped_or_judged = bool(entries) and all(
        e["entry_status"] in ("Shipped", "Judged") for e in entries
    )

    if comp.get("entered") is not None:
        comp = {**comp, "entered": bool(comp.get("entered")), "paid": bool(comp.get("paid"))}
    judging_only = bool(comp.get("judging_only"))
    my_days = judging_days(comp)
    if comp.get("judging") is not None:
        comp = {**comp, "judging": bool(comp.get("judging")) or judging_only, "judging_only": judging_only}
    next_day = next((d for d in my_days if d >= today), None)

    if judging_only:
        # Nothing to package or ship: upcoming until the last judging day has passed.
        last_day = my_days[-1] if my_days else (judging_date or shipping_date)
        status = "Judged" if manual_status == "judged" or today > last_day else "Upcoming"
    elif manual_status == "judged" or all_judged:
        status = "Judged"
    elif manual_status == "shipped" or all_shipped_or_judged:
        if judging_date and today > judging_date:
            status = "Judged"
        else:
            status = "Shipped"
    elif today > shipping_date:
        status = "Overdue"
    elif today >= target_ship_date:
        status = "Pack & Ship"
    elif today >= prep_date:
        status = "Prep Soon"
    else:
        status = "Upcoming"

    scores = [float(e["score"]) for e in entries if e.get("score") is not None]
    awards = [e for e in entries if has_placing(e)]
    # Past judging and never marked Shipped: ask whether it was entered at all, and stop
    # nagging about it as overdue.
    needs_followup = not judging_only and status == "Overdue" and (
        (judging_date is not None and today > judging_date)
        or (judging_date is None and days_remaining < -FOLLOWUP_DAYS_WITHOUT_JUDGING_DATE)
    )
    fee = comp.get("entry_fee")
    per_entry = comp.get("bottles_per_entry")

    enriched = dict(comp)
    enriched.update(
        {
            "prep_date": prep_date.isoformat(),
            "target_ship_date": target_ship_date.isoformat(),
            "days_remaining": days_remaining,
            "days_to_prep": days_to_prep,
            "days_to_target_ship": days_to_target_ship,
            "days_to_judging": days_to_judging,
            "status": status,
            "entry_count": len(entries),
            "scored_count": len(scores),
            "avg_score": round(sum(scores) / len(scores), 2) if scores else None,
            "award_count": len(awards),
            "medal_count": sum(1 for e in entries if is_medal(e)),
            "needs_followup": needs_followup,
            "fees_total": round(float(fee) * len(entries), 2) if fee is not None else None,
            "bottles_total": int(per_entry) * len(entries) if per_entry is not None else None,
            "my_judging_days": [d.isoformat() for d in my_days],
            "next_judging_day": next_day.isoformat() if next_day else None,
            "days_to_next_judging": (next_day - today).days if next_day else None,
        }
    )
    return enriched


def compute_summary(
    competitions: list[dict[str, Any]],
    entries: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute overall dashboard statistics across competitions and entries."""
    comp_status_counts = {badge: 0 for badge in COMPETITION_BADGES}
    # Competitions only judged aren't entered, so they stay out of the competition counts.
    judging_upcoming = sum(1 for c in competitions if c.get("next_judging_day"))
    competitions = [c for c in competitions if not c.get("judging_only")]
    for comp in competitions:
        badge = comp.get("status")
        if badge in comp_status_counts:
            comp_status_counts[badge] += 1

    entry_status_counts = {status: 0 for status in ENTRY_STATUSES}
    award_counts = {award: 0 for award in AWARDS if award != "None"}
    scores: list[float] = []
    score_sheet_count = 0

    for entry in entries:
        st = entry.get("entry_status")
        if st in entry_status_counts:
            entry_status_counts[st] += 1
        if entry.get("score") is not None:
            scores.append(float(entry["score"]))
        cat, bos = entry_places(entry)
        if bos != "None":
            award_counts["BOS"] += 1
        if cat in MEDAL_PLACES:
            award_counts[cat] += 1
        elif cat.startswith("HM"):
            award_counts["HM"] += 1
        score_sheet_count += len(entry.get("score_sheets", []))

    return {
        "total_competitions": len(competitions),
        "comp_status_counts": comp_status_counts,
        "total_entries": len(entries),
        "entry_status_counts": entry_status_counts,
        "scored_entries": len(scores),
        "average_score": round(sum(scores) / len(scores), 2) if scores else None,
        "highest_score": max(scores) if scores else None,
        "total_awards": sum(1 for e in entries if has_placing(e)),
        "total_medals": sum(1 for e in entries if is_medal(e)),
        "award_counts": award_counts,
        "score_sheet_count": score_sheet_count,
        "judging_upcoming": judging_upcoming,
    }


def _avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


def _result_date(entry: dict[str, Any], comp: dict[str, Any]) -> str:
    return comp.get("judging_date") or comp.get("shipping_deadline") or ""


def _is_spent(comp: dict[str, Any], entries: list[dict[str, Any]]) -> bool:
    """Whether the competition's fees count as spent: marked entered or paid, or shipped."""
    return bool(comp.get("entered") or comp.get("paid")) or any(
        e.get("entry_status") in ("Shipped", "Judged") for e in entries
    )


def compute_metrics(
    competitions: list[dict[str, Any]],
    entries: list[dict[str, Any]],
    beers: list[dict[str, Any]],
) -> dict[str, Any]:
    """Results and metrics: medals by beer, style and competition, scores, costs, batches.

    entries carry their judge_scores; competitions carry their computed fields.
    """
    comp_map = {int(c["id"]): c for c in competitions}
    entries_by_comp: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for e in entries:
        entries_by_comp[int(e["competition_id"])].append(e)

    judged = [
        e for e in entries
        if e.get("entry_status") == "Judged" or e.get("score") is not None or has_placing(e)
    ]
    scored = [e for e in entries if e.get("score") is not None]
    medals = [e for e in entries if is_medal(e)]

    def group(key_fn) -> list[dict[str, Any]]:
        groups: dict[str, dict[str, Any]] = {}
        for e in judged:
            key = key_fn(e)
            if not key:
                continue
            g = groups.setdefault(key, {"name": key, "entries": 0, "medals": 0, "placings": 0,
                                        "bos": 0, "scores": []})
            g["entries"] += 1
            g["medals"] += 1 if is_medal(e) else 0
            g["placings"] += 1 if has_placing(e) else 0
            g["bos"] += 1 if entry_places(e)[1] != "None" else 0
            if e.get("score") is not None:
                g["scores"].append(float(e["score"]))
        out = []
        for g in groups.values():
            scores = g.pop("scores")
            g["avg_score"] = _avg(scores)
            g["best_score"] = max(scores) if scores else None
            g["medal_rate"] = round(g["medals"] / g["entries"], 3) if g["entries"] else None
            out.append(g)
        out.sort(key=lambda g: (-g["medals"], -g["placings"], -(g["avg_score"] or 0), g["name"].casefold()))
        return out

    by_beer = group(lambda e: e.get("beer_name") or "")
    by_style = group(lambda e: (e.get("bjcp_style") or "").strip() or "No style")
    by_comp = group(lambda e: comp_map.get(int(e["competition_id"]), {}).get("name", ""))

    trend = []
    for e in scored:
        comp = comp_map.get(int(e["competition_id"]), {})
        trend.append({
            "date": _result_date(e, comp),
            "score": float(e["score"]),
            "beer_name": e.get("beer_name", ""),
            "competition_name": comp.get("name", ""),
            "entry_id": e["id"],
        })
    trend.sort(key=lambda t: (t["date"], t["entry_id"]))

    fees = 0.0
    shipping = 0.0
    for comp in competitions:
        comp_entries = entries_by_comp.get(int(comp["id"]), [])
        if not _is_spent(comp, comp_entries):
            continue
        if comp.get("entry_fee") is not None:
            fees += float(comp["entry_fee"]) * len(comp_entries)
        if comp.get("shipping_cost") is not None:
            shipping += float(comp["shipping_cost"])
    spent = fees + shipping

    section_totals: dict[str, list[float]] = {k: [] for k in SCORE_SECTIONS}
    for e in entries:
        for sheet in e.get("judge_scores") or []:
            for k in SCORE_SECTIONS:
                if sheet.get(k) is not None:
                    section_totals[k].append(float(sheet[k]))

    results = []
    for e in judged:
        comp = comp_map.get(int(e["competition_id"]), {})
        cat, bos = entry_places(e)
        results.append({
            "entry_id": e["id"],
            "beer_id": e.get("beer_id"),
            "beer_name": e.get("beer_name", ""),
            "bjcp_style": e.get("bjcp_style", ""),
            "competition_id": e["competition_id"],
            "competition_name": comp.get("name", ""),
            "date": _result_date(e, comp),
            "score": e.get("score"),
            "category_place": cat,
            "bos_place": bos,
        })
    results.sort(key=lambda r: (r["date"], r["entry_id"]), reverse=True)

    return {
        "judged_entries": len(judged),
        "scored_entries": len(scored),
        "medals": len(medals),
        "placings": sum(1 for e in entries if has_placing(e)),
        "bos": sum(1 for e in entries if entry_places(e)[1] != "None"),
        "medal_rate": round(len(medals) / len(judged), 3) if judged else None,
        "average_score": _avg([float(e["score"]) for e in scored]),
        "fees_total": round(fees, 2),
        "shipping_total": round(shipping, 2),
        "spent_total": round(spent, 2),
        "cost_per_medal": round(spent / len(medals), 2) if medals and spent else None,
        "by_beer": by_beer,
        "by_style": by_style,
        "by_competition": by_comp,
        "score_trend": trend,
        "section_averages": {
            k: {"avg": _avg(v), "max": SCORE_SECTIONS[k], "count": len(v)}
            for k, v in section_totals.items()
        },
        "results": results,
        "batch_groups": compute_batch_groups(beers),
    }


def recipe_key(beer: dict[str, Any]) -> str:
    """Batches of the same recipe share a beer name (case and extra spaces ignored)."""
    return " ".join((beer.get("name") or "").split()).casefold()


def compute_batch_groups(beers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Recipes brewed as two or more beers (batches), each batch with its results."""
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for beer in beers:
        key = recipe_key(beer)
        if key:
            groups[key].append(beer)
    out = []
    for batches in groups.values():
        if len(batches) < 2:
            continue
        batches = sorted(batches, key=lambda b: (b.get("batch_number") or "", b.get("created_at") or "", b["id"]))
        label = batches[0]["name"]
        out.append({
            "recipe": label,
            "batches": [
                {
                    "beer_id": b["id"],
                    "name": b["name"],
                    "batch_number": b.get("batch_number") or "",
                    "bjcp_style": b.get("bjcp_style") or "",
                    "status": b.get("status") or "Planned",
                    "entry_count": b.get("entry_count", 0),
                    "avg_score": b.get("avg_score"),
                    "best_score": b.get("best_score"),
                    "medal_count": b.get("medal_count", 0),
                    "section_averages": b.get("section_averages", {}),
                }
                for b in batches
            ],
        })
    out.sort(key=lambda g: g["recipe"].casefold())
    return out
