"""Parity test for competition import: cloudflare/src/importer.js must read pages exactly
like app/importer.py. Runs both on the same cases (Nic's test pages, the saved Beer Awards
Platform response, and a few thousand generated pages full of dates, ranges, fees and
bottle counts) and compares every field. No network: fetching is not part of this test.

Run from the repository root:   python cloudflare/tests/importer_parity.py
"""

from __future__ import annotations

import copy
import json
import random
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from app import importer  # noqa: E402

BAP_FIXTURE = ROOT / "tests" / "fixtures" / "bap_2027_portland_brewers_cup.json"


def python_result(case: dict):
    try:
        if case["kind"] == "html":
            return {"ok": importer.parse_competition_html(case["html"], case["url"])}
        if case["kind"] == "date":
            return {"ok": importer._parse_date_token(case["text"])}
        if case["kind"] == "bap":
            return {"ok": importer.parse_bap_competition(copy.deepcopy(case["data"]), case["url"], case["tz"])}
        if case["kind"] == "bapkey":
            return {"ok": importer.bap_competition_key(case["url"])}
        if case["kind"] == "url":
            return {"ok": importer.validate_public_http_url(case["url"])}
    except ValueError as exc:
        return {"error": str(exc)}
    raise AssertionError(case["kind"])


# ---------------------------------------------------------------- cases

BCOEM_PAGE = """
<html><head><title>Cascadia Cup - Brew Competition Online Entry &amp; Management</title>
<script>
var entry_open = "2027-01-05 08:00:00"; var entry_close = "2027-02-10 23:59:00";
var shipping_open = "2027-01-20 08:00:00"; var shipping_close = "2027-02-12 17:00:00";
var dropoff_open = "2027-01-20 08:00:00"; var dropoff_close = "2027-02-15 17:00:00";
var judging_open = "2027-02-27 09:00:00";
</script></head>
<body><p>Organized by Cascade Brewers Guild, Seattle, WA.</p>
<p>Entry Fees $12.00 per entry. BCOE&amp;M</p></body></html>
"""

FIXED_TEXTS = [
    "Entry Shipping: January 20, 2027 through February 12, 2027",
    "Entry Shipping opens January 20, 2027 and closes on Friday, February 12, 2027",
    "Entry Shipping 01/20/2027 8:00 AM - 02/12/2027 5:00 PM",
    "Shipping Deadline: February 12, 2027. Judging to be held February 27, 2027",
    "Each entry must consist of two (2) 12 oz. bottles with no labels.",
    "Entries: 3 brown or clear bottles per entry, 10-16 oz.",
    "Please send 2 bottles for each entry.",
    "Each entry requires one 750 ml bottle.",
    "Bring 12 oz bottles to the meeting.",
    "We recycle bottles.",
    "Entry Drop-Off: Sept 3, 2027 \u2013 Sept 10, 2027",
    "Drop Off Feb 30, 2027 to March 2, 2027",
    "Judging Sessions Saturday, March 6 2027",
    "Registration Deadline 2/5/2027 \u2014 midnight. Entry Fee $15 (USD) per entry, max 6.",
    "Entry Fees $10.50 per entry and $5 for each additional entry. Mail-In Feb 12, 2027.",
    "Organized by Caf\u00e9 Brewers, Montr\u00e9al, QC. Judging Date: 2027-04-10",
    "Entry Registration 03-01-2027 thru 03-15-2027",
]

PAGES_EXTRA = [
    '<meta property="og:title" content="Big &amp; Bold Cup | Brew Competition Online Entry and Management">',
    '<meta content="Reverse Meta Cup" name="og:title"><title>Ignored</title>',
    '<script type="application/ld+json">{"@type":"Event","name":" LD Cup ","startDate":"2027-05-01T10:00",'
    '"organizer":{"name":"LD Club"},"location":{"address":{"streetAddress":"1 Main","addressLocality":"Town",'
    '"addressRegion":"CA"}}}</script>',
    '<script type="application/ld+json">[{"@type":"Thing"},{"@type":"event","location":{"name":"Hall"}}]</script>',
    '<script type="application/ld+json">{"@type":["Event"],"name":"List type"}</script>',
    '<script type="application/ld+json">{bad json}</script><title>Bad LD &#8211; Cup&nbsp;2027</title>',
    "<title>\n  Spaced\tTitle &#x2014; 2027 \n</title>",
    "<p>nothing useful here</p>",
]

KEYWORDS = ["Entry Shipping", "Shipping Info", "Shipping Deadline", "Mail-In", "Entry Drop-Off",
            "Drop-Off Locations", "Drop-off Deadline", "Drop Off", "Entry Registration",
            "Registration Deadline", "Judging Sessions", "Judging Date", "Judging", "judging"]
MONTHS = ["January", "February", "March", "Apr", "May", "Jun", "July", "Aug", "Sept", "Sep", "Oct",
          "Nov", "Dec", "december"]
JOINERS = [" to ", " through ", " thru ", " until ", " and ", " closes ", " closing on ", " ends ",
           " - ", "\u2013", " \u2014 ", " to Saturday, ", " - Wed ", ". ", " then ", "  "]
WEEKDAYS = ["", "Friday, ", "Sat ", "Tues. ", "Wednesday "]
BOTTLES = ["two (2) 12 oz. bottles per entry", "3 bottles for each entry", "one 22oz bottle per entry",
           "four brown, clear or green bottles per entry", "Each entry: 2 x 500 ml bottles",
           "6 bottles", "1 bottle per entry.", "entries need 2 bottles", "12 bottles per entry"]
FEES = ["Entry Fee $12.00 per entry.", "Entry Fees $8 per entry for members.", "Entry Fee $9.99 (CAD) per entry.",
        "Entry fee: $10 per entry.", "Entry Fees $1,200 per entry."]


def rand_date(rnd: random.Random) -> str:
    y = rnd.choice([2026, 2027, 2028])
    m, d = rnd.randint(1, 12), rnd.randint(1, 31)
    style = rnd.randint(0, 4)
    if style == 0:
        return f"{y}-{m:02d}-{d:02d}"
    if style == 1:
        return f"{m}/{d}/{y}"
    if style == 2:
        return f"{rnd.choice(MONTHS)} {d}, {y}"
    if style == 3:
        return f"{rnd.choice(MONTHS)} {d} {y}"
    return f"{m:02d}-{d:02d}-{y}"


def random_page(rnd: random.Random) -> str:
    parts = []
    for _ in range(rnd.randint(1, 5)):
        kind = rnd.randint(0, 5)
        if kind <= 2:
            text = f"{rnd.choice(KEYWORDS)}{rnd.choice([': ', ' ', ' opens ', ' - ', ' window '])}" \
                   f"{rnd.choice(WEEKDAYS)}{rand_date(rnd)}"
            if rnd.random() < 0.6:
                text += f"{rnd.choice(JOINERS)}{rnd.choice(WEEKDAYS)}{rand_date(rnd)}"
            parts.append(text + rnd.choice([".", " ", "<br>", "\n", "!"]))
        elif kind == 3:
            parts.append(rnd.choice(BOTTLES) + ".")
        elif kind == 4:
            parts.append(rnd.choice(FEES))
        else:
            parts.append(rnd.choice(["Organized by The Club, Austin, TX.", "organized by Hops &amp; Co, Ore.",
                                     "<b>BCOE&amp;M</b>", "&nbsp;caf\u00e9 &copy; 2027", "<!-- c -->"]))
    html = "<p>" + " ".join(parts) + "</p>"
    if rnd.random() < 0.3:
        html = rnd.choice(PAGES_EXTRA) + html
    if rnd.random() < 0.2:
        html = f'<script>var shipping_close = "{rand_date(rnd)}";</script>' + html
    return html


def bap_cases(rnd: random.Random) -> list[dict]:
    base = json.loads(BAP_FIXTURE.read_text(encoding="utf-8"))
    url = "https://beerawardsplatform.com/2027-portland-brewers-cup"
    out = [{"kind": "bap", "data": base, "url": url, "tz": tz}
           for tz in ("America/Los_Angeles", "UTC", "America/New_York", "Pacific/Auckland", None)]
    comp = base["competition"]
    variants = [
        {"competition": {"name": "Bare"}},
        {"name": "No wrapper", "city": "Bend", "state": "OR", "country": "USA"},
        {"competition": {**comp, "country": "ca"}},
        {"competition": {**comp, "country": "Germany", "state": ""}},
        {"competition": {**comp, "prices": [{"registrationPrice": "15.5", "currency": "eur"}]}},
        {"competition": {**comp, "prices": [{"registrationPrice": 0}, {"registrationPrice": "7", "default": True}]}},
        {"competition": {**comp, "prices": []}},
        {"competition": {**comp, "numberOfBottles": "two"}},
        {"competition": {**comp, "numberOfBottles": 99}},
        {"competition": {**comp, "submissionEnd": "2027-01-30", "dropOffEnd": "2027-02-03T23:00:00+05:30"}},
        {"competition": {**comp, "judgingStart": "2027-02-05 08:00:00Z", "judgingEnd": "not a date"}},
        {"competition": {**comp, "dropOffEnd": "2027-02-30T10:00:00Z"}},
        {"competition": {**comp, "contactEmail": "  x@y.test ", "maxEntriesPerParticipant": 4}},
        {"competition": "oops"},
    ]
    out += [{"kind": "bap", "data": v, "url": url, "tz": "America/Los_Angeles"} for v in variants]
    return out


def all_cases(n_random: int = 3000) -> list[dict]:
    rnd = random.Random(11)
    url = "https://example.com/comp"
    cases = [{"kind": "html", "html": BCOEM_PAGE, "url": url}]
    cases += [{"kind": "html", "html": f"<p>{t}</p>", "url": url} for t in FIXED_TEXTS]
    cases += [{"kind": "html", "html": p + "<p>Judging Date: May 2, 2027</p>", "url": url} for p in PAGES_EXTRA]
    cases += [{"kind": "html", "html": random_page(rnd), "url": url} for _ in range(n_random)]
    tokens = ["2027-02-12", "2/5/2027", "02/05/2027", "13/01/2027", "February 29, 2028", "February 29, 2027",
              "Sept 3, 2027", "Sep 3, 2027", "sep 3 2027", "MARCH 9, 2027", "Mar  9,  2027", " 2027-1-5 ",
              "2027-01-5", "1-5-2027", "May 31 2027", "June 31, 2027", "Dec 1,2027", "Jan 05, 2027"]
    cases += [{"kind": "date", "text": t} for t in tokens]
    cases += [{"kind": "date", "text": rand_date(rnd)} for _ in range(300)]
    cases += bap_cases(rnd)
    keys = ["https://beerawardsplatform.com/2027-portland-brewers-cup",
            "https://www.beerawardsplatform.com/2027-portland-brewers-cup/",
            "beerawardsplatform.com/2027-portland-brewers-cup?ref=x#top",
            "https://beerawardsplatform.com/2027-portland-brewers-cup/results",
            "HTTPS://BeerAwardsPlatform.com/Cup_1", "https://example.com/2027-portland-brewers-cup",
            "https://beerawardsplatform.com/", "https://beerawardsplatform.com/signin",
            "https://beerawardsplatform.com/has%20space", "https://beerawardsplatform.com/caf%C3%A9",
            "  https://beerawardsplatform.com/x  "]
    cases += [{"kind": "bapkey", "url": u} for u in keys]
    urls = ["file:///etc/passwd", "http://127.0.0.1/", "http://10.0.0.5/", "http://100.64.0.1/", "http://[::1]/",
            "http://localhost/", "http://192.168.1.1:8080/x", "ftp://example.com/", "not a url", "http://",
            "https://8.8.8.8/", "http://169.254.169.254/latest", "http://[fe80::1]/", "http://0.0.0.0/",
            "http://224.0.0.1/", "https://[2606:4700:4700::1111]/", "http://[::ffff:10.0.0.1]/"]
    cases += [{"kind": "url", "url": u} for u in urls]
    return cases


def diff(a, b, path=""):
    if isinstance(a, dict) and isinstance(b, dict):
        out = []
        for k in sorted(set(a) | set(b)):
            out += diff(a.get(k, "<missing>"), b.get(k, "<missing>"), f"{path}.{k}")
        return out
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool):
        return [] if a == b else [f"{path}: Python {a!r}, Worker {b!r}"]
    return [] if a == b else [f"{path}: Python {a!r}, Worker {b!r}"]


def run(n_random: int = 3000) -> list[str]:
    cases = all_cases(n_random)
    js = subprocess.run(["node", str(ROOT / "cloudflare" / "tests" / "importer_run.mjs")],
                        input=json.dumps(cases), capture_output=True, text=True, check=True)
    worker = json.loads(js.stdout)
    problems = []
    for case, cf in zip(cases, worker):
        py = python_result(case)
        lines = diff(py, cf)
        if lines:
            label = case.get("html") or case.get("text") or case.get("url") or json.dumps(case.get("data"))[:80]
            problems.append(f"{case['kind']} {label[:160]!r}: " + "; ".join(lines[:4]))
    return problems


if __name__ == "__main__":
    found = run()
    print(f"importer: {'OK' if not found else f'{len(found)} differences'}")
    for line in found[:30]:
        print("   ", line)
    raise SystemExit(1 if found else 0)
