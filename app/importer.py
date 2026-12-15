"""Auto-import competition metadata from homebrew competition web pages (e.g., BCOE&M)."""

from __future__ import annotations

import html
import http.client
import ipaddress
import json
import re
import socket
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from typing import Any

MAX_HTML_BYTES = 2 * 1024 * 1024
REQUEST_TIMEOUT_SEC = 12

_MONTH_NAMES = (
    "January|February|March|April|May|June|July|August|September|October|November|December|"
    "Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec"
)


class SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Validate every redirect target against SSRF rules before following."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        validate_public_http_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def validate_public_http_url(raw_url: str) -> str:
    """Ensure URL is http/https and does not resolve to private, loopback, or link-local IPs."""
    url = raw_url.strip()
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Please provide a valid http:// or https:// URL.")

    hostname = parsed.hostname
    if not hostname:
        raise ValueError("URL is missing a hostname.")

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        addr_infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve host '{hostname}'.") from exc

    if not addr_infos:
        raise ValueError(f"No addresses found for host '{hostname}'.")

    for info in addr_infos:
        ip_str = info[4][0].split("%")[0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
            or not ip_obj.is_global
        ):
            raise ValueError("Access to private or local network addresses is not allowed.")

    return url


def fetch_competition_html(raw_url: str) -> tuple[str, str]:
    """Fetch HTML from a public competition URL safely, returning (final_url, html_text)."""
    url = validate_public_http_url(raw_url)
    opener = urllib.request.build_opener(SafeRedirectHandler())
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    try:
        with opener.open(req, timeout=REQUEST_TIMEOUT_SEC) as resp:
            final_url = resp.geturl()
            validate_public_http_url(final_url)
            content_type = (resp.headers.get("Content-Type") or "").lower()
            if content_type and "html" not in content_type and "xml" not in content_type and "text" not in content_type:
                raise ValueError(f"URL returned non-HTML content ({content_type}).")
            data = resp.read(MAX_HTML_BYTES + 1)
            if len(data) > MAX_HTML_BYTES:
                raise ValueError("Competition page is too large to parse.")
            charset = resp.headers.get_content_charset() or "utf-8"
            try:
                return final_url, data.decode(charset, errors="replace")
            except LookupError:
                return final_url, data.decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        raise ValueError(f"Remote site returned HTTP {exc.code} ({exc.reason}).") from exc
    except urllib.error.URLError as exc:
        raise ValueError(f"Failed to fetch URL: {exc.reason}") from exc
    except TimeoutError as exc:
        raise ValueError("The competition site took too long to respond.") from exc
    except (OSError, http.client.HTTPException) as exc:
        raise ValueError("The connection to the competition site failed.") from exc


def _clean_text(fragment: str) -> str:
    text = re.sub(r"<[^>]+>", " ", fragment)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def _parse_date_token(token: str) -> str | None:
    text = token.strip()
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%m-%d-%Y", "%B %d, %Y", "%b %d, %Y", "%B %d %Y", "%b %d %Y"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def _extract_meta_content(raw_html: str, prop: str) -> str:
    patterns = [
        rf'<meta[^>]+(?:property|name)=["\']{re.escape(prop)}["\'][^>]+content=["\']([^"\']+)["\']',
        rf'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']{re.escape(prop)}["\']',
    ]
    for pat in patterns:
        match = re.search(pat, raw_html, re.IGNORECASE)
        if match:
            return html.unescape(match.group(1)).strip()
    return ""


def _extract_js_var_date(raw_html: str, var_name: str) -> str | None:
    match = re.search(
        rf'\bvar\s+{re.escape(var_name)}\s*=\s*["\'](\d{{4}}-\d{{2}}-\d{{2}})(?:\s+\d{{2}}:\d{{2}}:\d{{2}})?["\']',
        raw_html,
    )
    if match:
        try:
            return date.fromisoformat(match.group(1)).isoformat()
        except ValueError:
            return None
    return None


def _extract_json_ld_event(raw_html: str) -> dict[str, Any]:
    for match in re.finditer(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        raw_html,
        re.IGNORECASE | re.DOTALL,
    ):
        try:
            data = json.loads(match.group(1).strip())
        except json.JSONDecodeError:
            continue
        items = data if isinstance(data, list) else [data]
        for item in items:
            if isinstance(item, dict) and str(item.get("@type", "")).lower() == "event":
                return item
    return {}


def _extract_date_near_keyword(
    plain_text: str, keywords: tuple[str, ...], prefer_end: bool = False
) -> str | None:
    """Return the first date after a keyword, or the closing date of a range if prefer_end."""
    date_pattern = rf"(\d{{4}}-\d{{2}}-\d{{2}}|\d{{1,2}}/\d{{1,2}}/\d{{4}}|(?:{_MONTH_NAMES})\s+\d{{1,2}},?\s+\d{{4}})"
    range_end = re.compile(
        r"[^\n]{0,40}?(?:\b(?:to|through|thru|until|and|closes?|closing|ends?)\b|[-\u2013\u2014])"
        rf"\W*(?:on\s+)?(?:(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?\W+)?{date_pattern}",
        re.IGNORECASE,
    )
    for kw in keywords:
        pat = rf"{kw}[^.\n]{{0,140}}?(?:Close|Deadline|End|By|Due)?[^.\n]{{0,40}}?{date_pattern}"
        match = re.search(pat, plain_text, re.IGNORECASE)
        if match:
            parsed = _parse_date_token(match.group(1))
            if prefer_end and (end := range_end.match(plain_text, match.end())):
                parsed = _parse_date_token(end.group(1)) or parsed
            if parsed:
                return parsed
    return None


def parse_competition_html(raw_html: str, source_url: str) -> dict[str, Any]:
    """Extract competition fields from BCOE&M or general homebrew competition HTML."""
    plain_text = _clean_text(raw_html)
    event_ld = _extract_json_ld_event(raw_html)

    # 1. Competition Name
    name = _extract_meta_content(raw_html, "og:title")
    if not name and isinstance(event_ld.get("name"), str):
        name = event_ld["name"].strip()
    if not name:
        title_match = re.search(r"<title[^>]*>(.*?)</title>", raw_html, re.IGNORECASE | re.DOTALL)
        if title_match:
            name = _clean_text(title_match.group(1))
    name = re.sub(
        r"\s*[-–|]\s*Brew Competition Online Entry\s*(?:&|and)\s*Management.*$",
        "",
        name,
        flags=re.IGNORECASE,
    ).strip()

    # 2. Organizer & Location (BCOE&M hero text or JSON-LD)
    organizer = ""
    location = ""
    org_match = re.search(
        r"organized by\s+([^,<.\n]+?)\s*,\s*([^.\n]+?)\.",
        plain_text,
        re.IGNORECASE,
    )
    if org_match:
        organizer = org_match.group(1).strip()
        location = org_match.group(2).strip()
    else:
        if isinstance(event_ld.get("organizer"), dict):
            organizer = str(event_ld["organizer"].get("name") or "").strip()
        if isinstance(event_ld.get("location"), dict):
            loc_obj = event_ld["location"]
            addr = loc_obj.get("address")
            if isinstance(addr, dict):
                parts = [addr.get("streetAddress"), addr.get("addressLocality"), addr.get("addressRegion")]
                location = ", ".join(str(p).strip() for p in parts if p)
            elif isinstance(loc_obj.get("name"), str):
                location = loc_obj["name"].strip()

    # 3. Dates (prefer exact BCOE&M JS variables, fall back to text/JSON-LD)
    mail_deadline = _extract_js_var_date(raw_html, "shipping_close") or _extract_date_near_keyword(
        plain_text, ("Entry Shipping", "Shipping Info", "Shipping Deadline", "Mail-In"), prefer_end=True
    )
    dropoff_deadline = _extract_js_var_date(raw_html, "dropoff_close") or _extract_date_near_keyword(
        plain_text, ("Entry Drop-Off", "Drop-Off Locations", "Drop-off Deadline", "Drop Off"), prefer_end=True
    )
    entry_close = _extract_js_var_date(raw_html, "entry_close") or _extract_date_near_keyword(
        plain_text, ("Entry Registration", "Registration Deadline"), prefer_end=True
    )
    judging_date = _extract_js_var_date(raw_html, "judging_open") or _extract_date_near_keyword(
        plain_text, ("Judging Sessions", "Judging Date", "Judging")
    )
    if not judging_date and isinstance(event_ld.get("startDate"), str):
        judging_date = _parse_date_token(event_ld["startDate"][:10]) or ""

    # Determine default delivery method & shipping_deadline
    if mail_deadline:
        delivery_method = "mail"
        shipping_deadline = mail_deadline
    elif dropoff_deadline:
        delivery_method = "dropoff"
        shipping_deadline = dropoff_deadline
    else:
        delivery_method = "mail"
        shipping_deadline = entry_close or ""

    # 4. Notes summary (entry fee, limits, windows)
    note_parts: list[str] = []
    fee_match = re.search(
        r"Entry Fees?\s+(\$\d+(?:\.\d{2})?(?:\s*\([A-Z]{3}\))?\s*per entry[^.]*\.)",
        plain_text,
        re.IGNORECASE,
    )
    if fee_match:
        note_parts.append(f"Fee: {fee_match.group(1).strip()}")

    ship_open = _extract_js_var_date(raw_html, "shipping_open")
    if mail_deadline:
        window = f"{ship_open} to {mail_deadline}" if ship_open else mail_deadline
        note_parts.append(f"Mail/Shipping window: {window}")

    drop_open = _extract_js_var_date(raw_html, "dropoff_open")
    if dropoff_deadline:
        window = f"{drop_open} to {dropoff_deadline}" if drop_open else dropoff_deadline
        note_parts.append(f"Drop-off window: {window}")

    entry_open = _extract_js_var_date(raw_html, "entry_open")
    if entry_close:
        window = f"{entry_open} to {entry_close}" if entry_open else entry_close
        note_parts.append(f"Registration window: {window}")

    return {
        "name": name,
        "organizer": organizer,
        "location": location,
        "website_url": source_url,
        "shipping_deadline": shipping_deadline or "",
        "mail_deadline": mail_deadline or "",
        "dropoff_deadline": dropoff_deadline or "",
        "judging_date": judging_date or "",
        "delivery_method": delivery_method,
        "notes": "\n".join(note_parts),
        "source_type": "BCOE&M" if "BCOE&M" in plain_text or "shipping_close" in raw_html else "Web Page",
    }


def import_competition_from_url(raw_url: str) -> dict[str, Any]:
    """Fetch and parse competition metadata from a public URL."""
    final_url, raw_html = fetch_competition_html(raw_url)
    parsed = parse_competition_html(raw_html, final_url)
    if not parsed["name"] and not parsed["shipping_deadline"] and not parsed["judging_date"]:
        raise ValueError("Could not detect competition details on that page.")
    return parsed
