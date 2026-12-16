"""iCalendar (.ics) feed of competition deadlines and brew-by dates."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

PRODID = "-//Homebrew Competition Tracker//EN"


def _escape(text: str) -> str:
    """Escape a TEXT value (RFC 5545 section 3.3.11)."""
    return (
        text.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
        .replace("\r", "\\n")
    )


def _fold(line: str) -> str:
    """Fold a content line at 75 octets, never inside a UTF-8 character."""
    out: list[str] = []
    current = ""
    size = 0
    limit = 75
    for ch in line:
        width = len(ch.encode("utf-8"))
        if size + width > limit:
            out.append(current)
            current = " "
            size = 1
            limit = 75
        current += ch
        size += width
    out.append(current)
    return "\r\n".join(out)


def _event(uid: str, day: str, summary: str, description: str, stamp: str, url: str = "") -> list[str]:
    start = date.fromisoformat(day)
    lines = [
        "BEGIN:VEVENT",
        f"UID:{uid}",
        f"DTSTAMP:{stamp}",
        f"DTSTART;VALUE=DATE:{start.strftime('%Y%m%d')}",
        f"DTEND;VALUE=DATE:{(start + timedelta(days=1)).strftime('%Y%m%d')}",
        f"SUMMARY:{_escape(summary)}",
        "TRANSP:TRANSPARENT",
    ]
    if description:
        lines.append(f"DESCRIPTION:{_escape(description)}")
    if url:
        lines.append(f"URL:{url}")
    lines.append("END:VEVENT")
    return lines


def build_calendar(competitions: list[dict[str, Any]], beers: list[dict[str, Any]]) -> str:
    """All-day events for each competition's package, ship, deadline and judging dates, and
    each beer's brew-by date. UIDs stay the same between downloads, so a subscribed
    calendar updates events instead of adding copies."""
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:{PRODID}",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Homebrew competitions",
    ]
    for comp in competitions:
        cid = comp["id"]
        name = comp.get("name") or "Competition"
        dropoff = comp.get("delivery_method") == "dropoff"
        url = comp.get("website_url") or ""
        if url and not url.lower().startswith(("http://", "https://")):
            url = ""
        url = url.replace("\r", "").replace("\n", "")
        done = comp.get("status") in ("Shipped", "Judged")
        events = []
        if not done:
            events += [
                ("prep", comp.get("prep_date"), f"Package/bottle: {name}"),
                ("ship", comp.get("target_ship_date"), f"{'Drop off' if dropoff else 'Ship'}: {name}"),
                ("deadline", comp.get("shipping_deadline"),
                 f"{'Drop-off' if dropoff else 'Shipping'} deadline: {name}"),
            ]
        events.append(("judging", comp.get("judging_date"), f"Judging: {name}"))
        desc_parts = [f"Status: {comp.get('status', '')}"]
        if comp.get("location"):
            desc_parts.append(f"Location: {comp['location']}")
        if comp.get("entry_count"):
            desc_parts.append(f"Entries: {comp['entry_count']}")
        for kind, day, summary in events:
            if not day:
                continue
            lines += _event(f"comp-{cid}-{kind}@homebrew-tracker", day, summary,
                            "\n".join(desc_parts), stamp, url)
    for beer in beers:
        if not beer.get("brew_by") or (beer.get("status") or "Planned") != "Planned":
            continue
        style = f" ({beer['bjcp_style']})" if beer.get("bjcp_style") else ""
        lines += _event(
            f"beer-{beer['id']}-brew@homebrew-tracker",
            beer["brew_by"],
            f"Brew by: {beer['name']}",
            f"{beer['name']}{style} needs about {beer.get('ready_days_effective')} days to be ready.",
            stamp,
        )
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in lines) + "\r\n"
