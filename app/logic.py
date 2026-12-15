"""Domain calculations, summary aggregations, and upload validation."""

from __future__ import annotations

import re
from datetime import date, timedelta
from pathlib import Path
from typing import Any

COMPETITION_MANUAL_STATUSES = ("auto", "shipped", "judged")
DELIVERY_METHODS = ("mail", "dropoff")
ENTRY_STATUSES = ("Planned", "Brewing", "Conditioning", "Packaged", "Shipped", "Judged")
AWARDS = ("None", "1st", "2nd", "3rd", "HM", "BOS")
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

    if manual_status == "judged" or all_judged:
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
    awards = [e for e in entries if e.get("award") and e["award"] != "None"]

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
        }
    )
    return enriched


def compute_summary(
    competitions: list[dict[str, Any]],
    entries: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute overall dashboard statistics across competitions and entries."""
    comp_status_counts = {badge: 0 for badge in COMPETITION_BADGES}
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
        award = entry.get("award")
        if award in award_counts:
            award_counts[award] += 1
        score_sheet_count += len(entry.get("score_sheets", []))

    return {
        "total_competitions": len(competitions),
        "comp_status_counts": comp_status_counts,
        "total_entries": len(entries),
        "entry_status_counts": entry_status_counts,
        "scored_entries": len(scores),
        "average_score": round(sum(scores) / len(scores), 2) if scores else None,
        "highest_score": max(scores) if scores else None,
        "total_awards": sum(award_counts.values()),
        "award_counts": award_counts,
        "score_sheet_count": score_sheet_count,
    }
