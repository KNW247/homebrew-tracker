"""Auto-import competition metadata from homebrew competition web pages (BCOE&M, BAP, others)."""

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
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

MAX_HTML_BYTES = 2 * 1024 * 1024
REQUEST_TIMEOUT_SEC = 12
DEFAULT_TIMEZONE = "America/Los_Angeles"

BAP_HOSTS = ("beerawardsplatform.com", "www.beerawardsplatform.com")
BAP_API_URL = "https://beerawardsplatform.com/api/loadCompetitionInfo"
# First path segments on beerawardsplatform.com that are app pages, not competitions.
_BAP_RESERVED_PATHS = {"signin", "signup", "login", "register", "account", "profile", "admin", "api", "assets"}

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
    return _fetch_text(raw_url, "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", ("html", "xml", "text"))


def _fetch_text(raw_url: str, accept: str, allowed_types: tuple[str, ...]) -> tuple[str, str]:
    """Fetch a public URL safely, returning (final_url, body_text)."""
    url = validate_public_http_url(raw_url)
    opener = urllib.request.build_opener(SafeRedirectHandler())
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            "Accept": accept,
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    try:
        with opener.open(req, timeout=REQUEST_TIMEOUT_SEC) as resp:
            final_url = resp.geturl()
            validate_public_http_url(final_url)
            content_type = (resp.headers.get("Content-Type") or "").lower()
            if content_type and not any(t in content_type for t in allowed_types):
                raise ValueError(f"URL returned unexpected content ({content_type}).")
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


_NUMBER_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}
_BOTTLE_COUNT_RE = re.compile(
    r"\b(\d{1,2}|one|two|three|four|five|six)\b(?:\s*\(\d{1,2}\))?"  # "two (2)"
    r"(?![\s.-]*(?:oz|ounce|ml|fl\b|cl\b|l\b|liter|litre))"  # not a bottle size like "12 oz"
    r"(?:[\s,.-]+(?!bottles?\b|entr)[\w.'()/-]+){0,6}?[\s,.-]+bottles?\b",
    re.IGNORECASE,
)


def _extract_bottle_count(plain_text: str) -> int | None:
    """Find how many bottles make up one entry, e.g. 'Each entry requires two (2) 12 oz. bottles'."""
    for match in _BOTTLE_COUNT_RE.finditer(plain_text):
        nearby = plain_text[max(0, match.start() - 120) : match.end() + 60].lower()
        if "entr" not in nearby:
            continue
        token = match.group(1).lower()
        count = _NUMBER_WORDS.get(token) or (int(token) if token.isdigit() else 0)
        if 1 <= count <= 6:
            return count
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
    entry_fee = None
    if fee_match:
        note_parts.append(f"Fee: {fee_match.group(1).strip()}")
        entry_fee = _money(fee_match.group(1))

    bottle_count = _extract_bottle_count(plain_text)
    if bottle_count:
        note_parts.append(f"Bottles per entry: {bottle_count}")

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
        "entry_fee": entry_fee,
        "bottles_per_entry": bottle_count,
        "source_type": "BCOE&M" if "BCOE&M" in plain_text or "shipping_close" in raw_html else "Web Page",
    }


def _money(text: str) -> float | None:
    """The first amount in a fee text such as '$12.00 per entry', or None."""
    match = re.search(r"(\d+(?:\.\d{1,2})?)", text.replace(",", ""))
    if not match:
        return None
    try:
        value = float(match.group(1))
    except ValueError:
        return None
    return value if 0 <= value <= 10000 else None


def bap_competition_key(raw_url: str) -> str | None:
    """Return the competition key for a Beer Awards Platform URL, or None for other sites."""
    url = raw_url.strip()
    if not re.match(r"^[a-z][a-z0-9+.-]*://", url, re.IGNORECASE):
        url = f"https://{url}"
    parsed = urllib.parse.urlparse(url)
    if (parsed.hostname or "").lower() not in BAP_HOSTS:
        return None
    segments = [seg for seg in parsed.path.split("/") if seg]
    if not segments or segments[0].lower() in _BAP_RESERVED_PATHS:
        raise ValueError("That Beer Awards Platform address doesn't point to a competition page.")
    key = urllib.parse.unquote(segments[0])
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,120}", key):
        raise ValueError("That Beer Awards Platform address doesn't point to a competition page.")
    return key


def _resolve_zone(tz_name: str | None) -> ZoneInfo | None:
    try:
        return ZoneInfo((tz_name or DEFAULT_TIMEZONE).strip().lstrip(":") or DEFAULT_TIMEZONE)
    except (ZoneInfoNotFoundError, ValueError):
        return None


def _bap_local_date(value: Any, zone: ZoneInfo | None) -> str:
    """Convert a BAP UTC timestamp (e.g. 2027-01-30T05:00:00.000Z) to a local calendar date."""
    if not isinstance(value, str) or not value.strip():
        return ""
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        moment = datetime.fromisoformat(text)
    except ValueError:
        return _parse_date_token(text[:10]) or ""
    if moment.tzinfo is not None:
        moment = moment.astimezone(zone) if zone else moment.astimezone()
    return moment.date().isoformat()


def _bap_window(start: str, end: str) -> str:
    if start and end and start != end:
        return f"{start} to {end}"
    return end or start


def parse_bap_competition(data: dict[str, Any], source_url: str, tz_name: str | None = None) -> dict[str, Any]:
    """Map a Beer Awards Platform loadCompetitionInfo response to competition fields.

    BAP stores times as UTC instants; dates are converted to the tracker's time zone so a
    deadline like 9 PM Pacific doesn't land on the next day.
    """
    comp = data.get("competition") if isinstance(data.get("competition"), dict) else data
    if not isinstance(comp, dict):
        comp = {}
    zone = _resolve_zone(tz_name)

    name = str(comp.get("name") or "").strip()

    place = [str(comp.get(k) or "").strip() for k in ("city", "state")]
    country = str(comp.get("country") or "").strip()
    if country and country.lower() not in ("us", "usa"):
        place.append(country.upper() if len(country) <= 3 else country)
    location = ", ".join(p for p in place if p)

    reg_open = _bap_local_date(comp.get("submissionStart"), zone)
    reg_close = _bap_local_date(comp.get("submissionEnd"), zone)
    drop_open = _bap_local_date(comp.get("dropOffStart"), zone)
    drop_close = _bap_local_date(comp.get("dropOffEnd"), zone)
    judge_start = _bap_local_date(comp.get("judgingStart"), zone)
    judge_end = _bap_local_date(comp.get("judgingEnd"), zone)

    # BAP has a single "drop-off/mail-in" window, so it is both the mail and drop-off deadline.
    shipping_deadline = drop_close or reg_close

    note_parts: list[str] = []
    prices = comp.get("prices") if isinstance(comp.get("prices"), list) else []
    price = next((p for p in prices if isinstance(p, dict) and p.get("default")), None) or (
        prices[0] if prices and isinstance(prices[0], dict) else None
    )
    entry_fee = None
    if price and str(price.get("registrationPrice") or "").strip():
        amount = str(price["registrationPrice"]).strip()
        entry_fee = _money(amount)
        currency = str(price.get("currency") or "").strip().upper()
        fee = f"${amount}" if currency in ("", "USD") else f"{amount} {currency}"
        note_parts.append(f"Fee: {fee} per entry")
    if reg_open or reg_close:
        note_parts.append(f"Registration window: {_bap_window(reg_open, reg_close)}")
    if drop_open or drop_close:
        note_parts.append(f"Drop-off/mail-in window: {_bap_window(drop_open, drop_close)}")
    if judge_start or judge_end:
        note_parts.append(f"Judging: {_bap_window(judge_start, judge_end)}")
    bottles = None
    if str(comp.get("numberOfBottles") or "").strip():
        try:
            bottles = int(str(comp["numberOfBottles"]).strip())
        except ValueError:
            bottles = None
        note_parts.append(f"Bottles per entry: {str(comp['numberOfBottles']).strip()}")
    if str(comp.get("maxEntriesPerParticipant") or "").strip():
        note_parts.append(f"Max entries per entrant: {str(comp['maxEntriesPerParticipant']).strip()}")
    if str(comp.get("contactEmail") or "").strip():
        note_parts.append(f"Contact: {str(comp['contactEmail']).strip()}")

    return {
        "name": name,
        "organizer": "",
        "location": location,
        "website_url": source_url,
        "shipping_deadline": shipping_deadline,
        "mail_deadline": drop_close,
        "dropoff_deadline": drop_close,
        "judging_date": judge_start,
        "delivery_method": "mail",
        "notes": "\n".join(note_parts),
        "entry_fee": entry_fee,
        "bottles_per_entry": bottles if bottles is not None and 0 < bottles <= 50 else None,
        "source_type": "BAP",
    }


def import_bap_competition(competition_key: str, page_url: str, tz_name: str | None = None) -> dict[str, Any]:
    """Load a competition from the Beer Awards Platform JSON API (its pages are rendered by JavaScript)."""
    api_url = f"{BAP_API_URL}?{urllib.parse.urlencode({'competitionKey': competition_key})}"
    try:
        _, body = _fetch_text(api_url, "application/json", ("json",))
    except ValueError as exc:
        if "HTTP 404" in str(exc):
            raise ValueError("Beer Awards Platform has no competition at that address.") from exc
        raise
    try:
        data = json.loads(body)
    except json.JSONDecodeError as exc:
        raise ValueError("Beer Awards Platform sent a response that couldn't be read.") from exc
    if not isinstance(data, dict):
        raise ValueError("Beer Awards Platform sent a response that couldn't be read.")
    return parse_bap_competition(data, page_url, tz_name)


def import_competition_from_url(raw_url: str, tz_name: str | None = None) -> dict[str, Any]:
    """Fetch and parse competition metadata from a public URL."""
    bap_key = bap_competition_key(raw_url)
    if bap_key:
        parsed = import_bap_competition(bap_key, f"https://beerawardsplatform.com/{bap_key}", tz_name)
    else:
        final_url, raw_html = fetch_competition_html(raw_url)
        parsed = parse_competition_html(raw_html, final_url)
    if not parsed["name"] and not parsed["shipping_deadline"] and not parsed["judging_date"]:
        raise ValueError("Could not detect competition details on that page.")
    return parsed
