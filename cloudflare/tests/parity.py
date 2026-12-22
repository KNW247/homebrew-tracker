"""Parity test: the Cloudflare Worker must answer exactly like the Python app.

Loads the same data into both (the Python app's SQLite file and the Worker's local D1),
starts both servers, and compares every read request the screens use. It runs three data
sets: an empty database, the sample data in seed/sample.sql, and a large random data set
that hits the edge cases (rounding, archive rules, overdue follow-ups, style codes...).

It also checks that the D1 tables have the same columns as the tables app/db.py builds, so
a column added upstream is caught here until a matching migration is added.

Run from the repository root:   python cloudflare/tests/parity.py
Needs: pip install -r requirements.txt   and   (cd cloudflare && npm ci)
"""

from __future__ import annotations

import json
import os
import random
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CF = ROOT / "cloudflare"
sys.path.insert(0, str(ROOT))

from app import db as appdb  # noqa: E402

TZ = "America/Los_Angeles"
JSON_PATHS = ["/api/health", "/api/dashboard", "/api/competitions", "/api/beers",
              "/api/entries", "/api/metrics", "/api/profile"]
SAME_BYTES_PATHS = ["/", "/guide", "/static/app.js", "/static/styles.css", "/static/favicon.svg"]
# Keys only the Worker adds; the Python app may gain them later.
WORKER_ONLY_KEYS = {("/api/health", "platform")}
# Not on Cloudflare yet (stage 3): the Worker must answer 501 with a message.
LATER_CALLS = [("POST", "/api/restore"), ("GET", "/api/backup"), ("GET", "/api/calendar.ics")]
# Set when the row is written, so they differ between the two servers. stored_filename
# is a random name for a score sheet file.
CLOCK_KEYS = {"created_at", "updated_at", "uploaded_at", "stored_filename"}
MAX_UPLOAD_MB = 1
PDF = b"%PDF-1.7\n% score sheet\n" + bytes(range(256)) * 4
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x11" * 64


def multipart(files: list[tuple[str, bytes]]) -> tuple[bytes, str]:
    boundary = "----paritytestboundary7MA4YWxk"
    body = b""
    for name, data in files:
        body += (f"--{boundary}\r\nContent-Disposition: form-data; name=\"files\"; filename=\"{name}\"\r\n"
                 "Content-Type: application/octet-stream\r\n\r\n").encode() + data + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    return body, f"multipart/form-data; boundary={boundary}"


def upload(url: str, files: list[tuple[str, bytes]]) -> tuple[int, bytes]:
    body, ctype = multipart(files)
    req = urllib.request.Request(url, method="POST", data=body, headers={"Content-Type": ctype})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()
TABLES = ["competitions", "beers", "entries", "score_sheets", "judge_scores", "app_settings"]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def get(url: str, method: str = "GET", body: object = None) -> tuple[int, bytes]:
    if body is None:
        data = b"{}" if method in ("POST", "PUT", "PATCH") else None
    elif isinstance(body, bytes):
        data = body
    else:
        data = json.dumps(body).encode()
    req = urllib.request.Request(url, method=method, data=data,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def get_with_headers(url: str) -> tuple[int, bytes, dict]:
    try:
        with urllib.request.urlopen(url, timeout=30) as res:
            return res.status, res.read(), {k.lower(): v for k, v in res.headers.items()}
    except urllib.error.HTTPError as err:
        return err.code, err.read(), {}


def compare_exports(py: str, cf: str, label: str, with_json: bool) -> list[str]:
    """CSV byte for byte; JSON by content; both with the same download file name."""
    problems = []
    paths = ["/api/export/csv"] + (["/api/export/json"] if with_json else [])
    for path in paths:
        ps, pb, ph = get_with_headers(py + path)
        cs, cb, ch = get_with_headers(cf + path)
        if ps != cs:
            problems.append(f"{label} {path}: status Python {ps}, Worker {cs}")
            continue
        for h in ("content-disposition", "content-type"):
            if ph.get(h) != ch.get(h):
                problems.append(f"{label} {path} {h}: Python {ph.get(h)!r}, Worker {ch.get(h)!r}")
        if path.endswith("csv"):
            if pb != cb:
                pl, cl = pb.decode().split("\r\n"), cb.decode().split("\r\n")
                bad = next((i for i, (x, y) in enumerate(zip(pl, cl)) if x != y), min(len(pl), len(cl)))
                problems.append(f"{label} {path}: line {bad} differs: Python {pl[bad] if bad < len(pl) else None!r}"
                                f" / Worker {cl[bad] if bad < len(cl) else None!r}")
        else:
            for line in diff(json.loads(pb), json.loads(cb), endpoint="/api/dashboard"):
                problems.append(f"{label} {path}{line}")
    return problems


def wait_for(url: str, proc: subprocess.Popen, log: Path, seconds: int = 90) -> None:
    deadline = time.time() + seconds
    while time.time() < deadline:
        if proc.poll() is not None:
            raise SystemExit(f"Server exited early. Log:\n{log.read_text()[-3000:]}")
        try:
            if get(url)[0] == 200:
                return
        except OSError:
            pass
        time.sleep(0.5)
    raise SystemExit(f"Server did not start. Log:\n{log.read_text()[-3000:]}")


def wrangler(*args: str, persist: Path) -> str:
    env = {**os.environ, "WRANGLER_SEND_METRICS": "false", "CI": "1"}
    out = subprocess.run(["npx", "wrangler", *args, "--local", "--persist-to", str(persist)],
                         cwd=CF, env=env, capture_output=True, text=True)
    if out.returncode != 0:
        raise SystemExit(f"wrangler {' '.join(args)} failed:\n{out.stdout}\n{out.stderr}")
    return out.stdout


# ---------------------------------------------------------------- data sets

def judging_cols(rnd: random.Random, ship: str) -> str:
    """judging, judging_only, my_judging_dates for a random competition."""
    kind = rnd.choice(["none", "none", "none", "judging", "only", "only"])
    if kind == "none":
        return "0, 0, ''"
    y, m, d = map(int, ship.split("-"))
    days = sorted({f"{y}-{m:02d}-{min(28, d + k):02d}" for k in rnd.sample(range(0, 10), rnd.randint(0, 3))})
    return f"1, {1 if kind == 'only' else 0}, '{','.join(days)}'"


def random_sql(seed: int = 7, comps: int = 40, beers: int = 35) -> str:
    rnd = random.Random(seed)
    q = lambda v: "NULL" if v is None else (str(v) if isinstance(v, (int, float)) else
                                            "'" + str(v).replace("'", "''") + "'")
    styles = ["5D German Pils", "4A Munich Helles", "12C English IPA", "21A American IPA", "9",
              "23G Gose", "26D Belgian Dark Strong", "  17b old ale", "34B Mixed-Style", "X1 Local",
              "", "1A American Light Lager", "33A Wood-Aged", "19B California Common", "8B"]
    names = ["Pils", "Helles", "Stout", "IPA", "Saison", "Gose", "Märzen", "Porter", "Kölsch",
             "Barleywine", "Brown", "Dunkel", "Rye IPA"]
    places = ["None", "None", "None", "1st", "2nd", "3rd", "HM", "HM 1st", "HM 2nd", "HM 3rd"]
    statuses = ["Planned", "Brewing", "Conditioning", "Packaged", "Shipped", "Judged", "Judged"]
    sql = []
    for i in range(1, comps + 1):
        ship = f"20{rnd.choice(['25', '26', '26', '27'])}-{rnd.randint(1, 12):02d}-{rnd.randint(1, 28):02d}"
        y, m, d = map(int, ship.split("-"))
        judging = rnd.choice(["", f"{y}-{m:02d}-{min(28, d + rnd.randint(0, 20)):02d}"])
        sql.append(
            "INSERT INTO competitions (id, name, organizer, location, website_url, shipping_deadline, "
            "judging_date, prep_lead_days, ship_lead_days, delivery_method, manual_status, notes, "
            "created_at, updated_at, entered, paid, entry_fee, bottles_per_entry, shipping_cost, archive_mode, "
            "judging, judging_only, my_judging_dates) "
            f"VALUES ({i}, {q(f'Comp {rnd.randint(1, 30)}')}, 'Org', 'Town', '', {q(ship)}, {q(judging)}, "
            f"{rnd.choice([0, 14, 28, 45])}, {rnd.choice([0, 3, 5, 10])}, {q(rnd.choice(['mail', 'dropoff']))}, "
            f"{q(rnd.choice(['auto', 'auto', 'auto', 'shipped', 'judged']))}, '', '2026-01-0{rnd.randint(1, 9)}T00:00:00+00:00', "
            f"'2026-01-01T00:00:00+00:00', {rnd.randint(0, 1)}, {rnd.randint(0, 1)}, "
            f"{q(rnd.choice([None, 10, 12.5, 15, 0.125, 7.335]))}, {q(rnd.choice([None, 0, 1, 2, 3]))}, "
            f"{q(rnd.choice([None, 0, 22.5, 18.375]))}, {q(rnd.choice(['auto', 'auto', 'auto', 'archived', 'active']))}, "
            f"{judging_cols(rnd, ship)});")
    for i in range(1, beers + 1):
        sql.append(
            "INSERT INTO beers (id, name, bjcp_style, batch_notes, status, created_at, updated_at, "
            "batch_number, bottles_packaged, ready_days, archive_mode) VALUES "
            f"({i}, {q(rnd.choice(names) + rnd.choice(['', ' ', '  x']))}, {q(rnd.choice(styles))}, 'notes', "
            f"{q(rnd.choice(['Planned', 'Brewing', 'Conditioning', 'Packaged']))}, "
            f"'2026-0{rnd.randint(1, 9)}-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00', "
            f"{q(rnd.choice(['', f'B-{i:03d}']))}, {q(rnd.choice([None, 0, 2, 4, 6, 12]))}, "
            f"{q(rnd.choice([None, None, 14, 60]))}, {q(rnd.choice(['auto', 'auto', 'archived', 'active']))});")
    entry_id = 0
    for c in range(1, comps + 1):
        for b in rnd.sample(range(1, beers + 1), rnd.randint(0, 5)):
            entry_id += 1
            score = rnd.choice([None, None, 30, 33.5, 38.25, 40.125, 41, 44.5, 27.75, 36.875])
            sql.append(
                "INSERT INTO entries (id, competition_id, beer_id, beer_name, bjcp_style, batch_notes, "
                "entry_status, score, award, judge_notes, created_at, updated_at, category_place, bos_place) "
                f"SELECT {entry_id}, {c}, id, name, bjcp_style, batch_notes, {q(rnd.choice(statuses))}, {q(score)}, "
                f"'None', {q(rnd.choice(['', '', 'Clean, crisp', 'Said \"wow\"', 'Line one\nline two', 'Café ¡olé!']))}, "
                f"'2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00', "
                f"{q(rnd.choice(places))}, {q(rnd.choice(['None'] * 6 + ['1st', '2nd', 'HM 1st']))} FROM beers WHERE id = {b};")
            for _ in range(rnd.choice([0, 0, 1, 2, 3])):
                vals = [rnd.choice([None, round(rnd.uniform(0, mx) * 4) / 4]) for mx in (12, 3, 20, 5, 10)]
                if rnd.random() < 0.4:  # a sheet kept as one total, sections blank
                    vals = [None] * 5
                total = rnd.choice([None, 36, 40.5, 27, 44])
                sql.append(
                    "INSERT INTO judge_scores (entry_id, judge_name, aroma, appearance, flavor, mouthfeel, "
                    f"overall, total, created_at) VALUES ({entry_id}, 'J', {', '.join(q(v) for v in vals)}, "
                    f"{q(total)}, '2026-01-01T00:00:00+00:00');")
    sql.append("INSERT INTO app_settings (key, value) VALUES ('profile', '{\"name\": \"Fuzz\", \"extra\": 1}');")
    return "\n".join(sql) + "\n"


DATA_SETS = {
    "empty": "",
    "sample": (CF / "seed" / "sample.sql").read_text(encoding="utf-8"),
    "random": random_sql(),
}


# ---------------------------------------------------------------- comparison

def diff(a, b, path="", out=None, endpoint=""):
    out = [] if out is None else out
    if len(out) > 15:
        return out
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if (endpoint, k) in WORKER_ONLY_KEYS and path == "":
                continue
            if k in CLOCK_KEYS:
                continue
            if k not in a:
                out.append(f"{path}/{k}: only in Worker")
            elif k not in b:
                out.append(f"{path}/{k}: only in Python")
            else:
                diff(a[k], b[k], f"{path}/{k}", out, endpoint)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            out.append(f"{path}: Python has {len(a)} items, Worker has {len(b)}")
        for i, (x, y) in enumerate(zip(a, b)):
            diff(x, y, f"{path}[{i}]", out, endpoint)
    elif isinstance(a, bool) or isinstance(b, bool):
        if a is not b:
            out.append(f"{path}: Python {a!r}, Worker {b!r}")
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if a != b:
            out.append(f"{path}: Python {a!r}, Worker {b!r}")
    elif a != b:
        out.append(f"{path}: Python {a!r}, Worker {b!r}")
    return out


# ---------------------------------------------------------------- saving changes

def write_steps(has_data: bool):
    """Requests the screens make, plus bad ones. Each step is (method, path, body), where path
    and body may be functions of the ids the Python app handed back in earlier steps."""
    comp = {"name": "  Parity Cup ", "organizer": "Club", "location": "CA", "website_url": "https://x.test/",
            "shipping_deadline": "2027-03-01", "judging_date": "2027-03-20", "prep_lead_days": "30",
            "ship_lead_days": 4, "delivery_method": "Drop-off", "manual_status": "Auto", "notes": "n",
            "entered": "yes", "paid": 0, "entry_fee": "12.5", "bottles_per_entry": "", "shipping_cost": None}
    steps = [
        ("POST", "/api/competitions", comp, "comp"),
        ("POST", "/api/competitions", {**comp, "name": "   "}),
        ("POST", "/api/competitions", {**comp, "shipping_deadline": "2027-3-1"}),
        ("POST", "/api/competitions", {**comp, "shipping_deadline": "20270301"}),
        ("POST", "/api/competitions", {**comp, "judging_date": "2027-02-30"}),
        ("POST", "/api/competitions", {**comp, "manual_status": "done"}),
        ("POST", "/api/competitions", {**comp, "prep_lead_days": 400}),
        ("POST", "/api/competitions", {k: v for k, v in comp.items() if k != "shipping_deadline"}),
        ("POST", "/api/competitions", b"not json"),
        ("POST", "/api/competitions", [1, 2]),
        ("POST", "/api/competitions", {**comp, "name": "Second", "shipping_deadline": "2026-01-10",
                                       "judging_date": None, "delivery_method": None}, "comp2"),
        ("PUT", lambda i: f"/api/competitions/{i['comp']}", {**comp, "name": "Parity Cup Edited", "entry_fee": 0}),
        # Judging
        ("POST", "/api/competitions", {"name": "Judge Only", "judging_only": True,
                                       "my_judging_dates": ["2027-04-11", " 2027-04-10", "2027-04-10"]}, "jcomp"),
        ("POST", "/api/competitions", {"name": "Judge Only", "judging_only": "true", "judging_date": "2026-11-01"}),
        ("POST", "/api/competitions", {"name": "Judge Only", "judging_only": True, "my_judging_dates": "2026-12-01, 2026-12-21"}),
        ("POST", "/api/competitions", {"name": "No day", "judging_only": True}),
        ("POST", "/api/competitions", {"name": "Bad day", "judging_only": True, "my_judging_dates": ["2027-02-30"]}),
        ("POST", "/api/competitions", {"name": "Number day", "judging_only": True, "my_judging_dates": [20270101]}),
        ("POST", "/api/competitions", {"name": "Too many", "judging_only": True, "my_judging_dates": ["2027-01-01"] * 11}),
        ("POST", "/api/competitions", {**comp, "name": "Enter and judge", "judging": 1, "my_judging_dates": "2027-03-20"}),
        ("POST", "/api/competitions", {**comp, "name": "Days dropped", "judging": False, "my_judging_dates": "2027-03-20"}),
        ("POST", "/api/competitions", {"name": "No deadline", "judging": True}),
        ("PUT", lambda i: f"/api/competitions/{i['jcomp']}", {"name": "Judge Only Edited", "judging_only": False,
                                                               "judging": True, "shipping_deadline": "2027-04-01",
                                                               "my_judging_dates": ["2027-04-10"]}),
        ("PUT", lambda i: f"/api/competitions/{i['jcomp']}/archive", {"mode": "auto"}),
        ("PUT", "/api/competitions/999999", comp),
        ("PATCH", lambda i: f"/api/competitions/{i['comp']}/flags", {"paid": True}),
        ("PATCH", lambda i: f"/api/competitions/{i['comp']}/flags", {}),
        ("PATCH", "/api/competitions/999999/flags", {}),
        ("PUT", lambda i: f"/api/competitions/{i['comp2']}/archive", {"mode": "archived"}),
        ("PUT", lambda i: f"/api/competitions/{i['comp2']}/archive", {"mode": "gone"}),
        ("POST", "/api/beers", {"name": "Parity Pils", "bjcp_style": "5D German Pils", "batch_notes": "b",
                                "status": "Brewing", "batch_number": " PT-1 ", "ready_days": "30"}, "beer"),
        ("POST", "/api/beers", lambda i: {"name": "Parity Stout", "bjcp_style": "20C Imperial Stout",
                                           "competition_ids": [i["comp"], i["comp2"], i["comp"]],
                                           "bottles_packaged": 6}, "beer2"),
        ("POST", "/api/beers", {"name": "Dup", "batch_number": "PT-1"}),
        ("POST", "/api/beers", {"name": "Lost", "competition_ids": [999999]}),
        ("POST", "/api/beers", {"name": "Bad", "ready_days": 0}),
        ("POST", "/api/beers", {"name": "Bad", "status": "Drinking"}),
        ("PUT", lambda i: f"/api/beers/{i['beer']}", {"name": "Parity Pils II", "bjcp_style": "5D German Pils"}),
        ("PUT", lambda i: f"/api/beers/{i['beer2']}", {"name": "Parity Stout", "batch_number": "PT-1"}),
        ("PUT", lambda i: f"/api/beers/{i['beer2']}", {"name": "Parity Stout", "batch_number": "",
                                                        "status": "Packaged", "ready_days": None}),
        ("PUT", "/api/beers/999999", {"name": "x"}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": " New Saison ",
                                             "bjcp_style": "25B Saison", "entry_status": "Conditioning",
                                             "score": "38.5", "category_place": "1st", "bos_place": "HM 2nd",
                                             "judge_scores": [{"judge_name": " A ", "aroma": 10, "flavor": "15",
                                                               "overall": ""}, {}]}, "entry"),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_id": i["beer2"]}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp2"], "beer_id": i["beer"],
                                             "beer_status": "Packaged", "entry_status": "Shipped",
                                             "award": "BOS"}, "entry2"),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"]}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": "x", "score": 51}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": "x", "score": "abc"}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": "x", "category_place": "4th"}),
        ("POST", "/api/entries", {"competition_id": 999999, "beer_name": "x"}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_id": 999999}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": "x",
                                             "judge_scores": [{"aroma": 13}]}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": "Totals Only",
                                             "judge_scores": [{"total": "36"}, {"judge_name": "T", "total": 40.5},
                                                              {"total": ""}, {"aroma": 9, "total": 12}]}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": "x",
                                             "judge_scores": [{"total": 51}]}),
        ("POST", "/api/entries", lambda i: {"competition_id": i["comp"], "beer_name": "x",
                                             "judge_scores": [{"total": "abc"}]}),
        ("PUT", lambda i: f"/api/entries/{i['entry']}", lambda i: {"competition_id": i["comp"], "beer_id": i["beer"],
                                                                    "entry_status": "Judged", "award": "BOS",
                                                                    "score": 41, "judge_scores": []}),
        ("PUT", lambda i: f"/api/entries/{i['entry']}", lambda i: {"competition_id": i["comp"],
                                                                    "beer_name": "Renamed Pils", "bjcp_style": "5D",
                                                                    "entry_status": "Packaged", "judge_notes": "jn"}),
        ("PUT", lambda i: f"/api/entries/{i['entry']}", lambda i: {"competition_id": i["comp"], "beer_id": i["beer2"]}),
        ("PUT", "/api/entries/999999", lambda i: {"competition_id": i["comp"], "beer_name": "x"}),
        # Score sheets (multipart uploads; see run_writes)
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", [("Sheet 1.pdf", PDF), ("photo.PNG", PNG)], "sheet"),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", [("K\u00e4se \u9152 (1).jpeg", JPG)], "sheet2"),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry2']}/score-sheets", [("dir/a<b>:c*?|.pdf", PDF)]),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", [("notes.txt", b"hello")]),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", [("fake.pdf", PNG)]),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", [("empty.pdf", b"")]),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", [("big.pdf", PDF + b"x" * (MAX_UPLOAD_MB * 1024 * 1024))]),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", [("ok.pdf", PDF), ("bad.gif", b"GIF89a")]),
        ("UPLOAD", "/api/entries/999999/score-sheets", [("x.pdf", PDF)]),
        ("UPLOAD", lambda i: f"/api/entries/{i['entry']}/score-sheets", []),
        ("FILE", lambda i: f"/api/score-sheets/{i['sheet']}", None),
        ("FILE", lambda i: f"/api/score-sheets/{i['sheet']}?download=1", None),
        ("FILE", lambda i: f"/api/score-sheets/{i['sheet2']}?download=true", None),
        ("FILE", "/api/score-sheets/999999", None),
        ("DELETE", lambda i: f"/api/score-sheets/{i['sheet2']}", None),
        ("DELETE", lambda i: f"/api/score-sheets/{i['sheet2']}", None),
        ("FILE", lambda i: f"/api/score-sheets/{i['sheet2']}", None),
        ("PATCH", lambda i: f"/api/competitions/{i['comp']}/status", {"manual_status": "Shipped", "apply_to_entries": True}),
        ("PATCH", lambda i: f"/api/competitions/{i['comp2']}/status", {"manual_status": "judged", "apply_to_entries": "true"}),
        ("PATCH", "/api/competitions/999999/status", {"manual_status": "auto"}),
        ("POST", lambda i: f"/api/competitions/{i['comp2']}/entries", lambda i: {"beer_ids": [i["beer2"], i["beer"], i["beer2"]]}),
        ("POST", lambda i: f"/api/competitions/{i['comp2']}/entries", {"beer_ids": []}),
        ("POST", lambda i: f"/api/competitions/{i['comp2']}/entries", {"beer_ids": [999999]}),
        ("PUT", "/api/profile", {"name": " Doug  ", "email": "d@x.test", "clubs": "Kölsch Club", "extra": 1,
                                 "aha_number": 12345}),
        ("PUT", "/api/profile", {"phone": "x" * 51}),
        # Import: only answers that need no network (bad or private addresses).
        ("POST", "/api/competitions/import", {"url": "file:///etc/passwd"}),
        ("POST", "/api/competitions/import", {"url": "http://127.0.0.1/"}),
        ("POST", "/api/competitions/import", {"url": "https://beerawardsplatform.com/signin"}),
        ("POST", "/api/competitions/import", {"url": "not a url"}),
        ("POST", "/api/competitions/import", {"url": ""}),
        ("POST", "/api/competitions/import", {}),
        ("GET", "/api/competitions/1", None),
        ("DELETE", "/api/profile", None),
        ("PUT", lambda i: f"/api/beers/{i['beer']}/archive", {"mode": "active"}),
        ("DELETE", lambda i: f"/api/beers/{i['beer2']}", None),
        ("DELETE", lambda i: f"/api/beers/{i['beer2']}?force=maybe", None),
        ("DELETE", lambda i: f"/api/beers/{i['beer2']}?force=1", None),
        ("DELETE", "/api/beers/999999", None),
        ("DELETE", lambda i: f"/api/entries/{i['entry2']}", None),
        ("DELETE", lambda i: f"/api/entries/{i['entry2']}", None),
        ("DELETE", lambda i: f"/api/competitions/{i['comp2']}/entries", None),
        ("DELETE", lambda i: f"/api/competitions/{i['comp2']}", None),
        ("DELETE", lambda i: f"/api/competitions/{i['comp2']}", None),
    ]
    if has_data:
        steps += [
            ("PUT", "/api/beers/1", {"name": "Edited first beer", "bjcp_style": "1A", "status": "Planned"}),
            ("PUT", "/api/competitions/1", {**comp, "manual_status": "judged"}),
            ("DELETE", "/api/competitions/2", None),
            ("DELETE", "/api/beers", None),
        ]
    return steps


def run_writes(py: str, cf: str, has_data: bool) -> list[str]:
    problems: list[str] = []
    ids: dict = {}
    for n, step in enumerate(write_steps(has_data)):
        method, path, body = step[:3]
        path = path(ids) if callable(path) else path
        body = body(ids) if callable(body) else body
        label = f"write {n} {method} {path}"
        if method == "FILE":
            ps, pb, ph = get_with_headers(py + path)
            cs, cb, ch = get_with_headers(cf + path)
            if ps != cs or (ps == 200 and pb != cb):
                problems.append(f"{label}: Python {ps}/{len(pb)}B, Worker {cs}/{len(cb)}B")
            for h in ("content-type", "content-disposition", "x-content-type-options"):
                if ps == 200 and ph.get(h) != ch.get(h):
                    problems.append(f"{label} {h}: Python {ph.get(h)!r}, Worker {ch.get(h)!r}")
            if ps != 200 and pb != cb:
                problems.append(f"{label}: Python {pb!r}, Worker {cb!r}")
            continue
        if method == "UPLOAD":
            ps, pb = upload(py + path, body)
            cs, cb = upload(cf + path, body)
        else:
            ps, pb = get(py + path, method, body)
            cs, cb = get(cf + path, method, body)
        if ps != cs:
            problems.append(f"{label}: status Python {ps}, Worker {cs}: {pb[:200]!r} / {cb[:200]!r}")
            continue
        pj, cj = json.loads(pb), json.loads(cb)
        # Pydantic's 422 details carry its own error types and links; the status is what counts.
        if ps == 422:
            if not (isinstance(cj.get("detail"), list) and cj["detail"] and cj["detail"][0].get("msg")):
                problems.append(f"{label}: Worker 422 without a readable message")
            continue
        for line in diff(pj, cj):
            problems.append(f"{label}{line}")
        if len(step) > 3 and ps < 300:
            ids[step[3]] = pj[0]["id"] if isinstance(pj, list) else pj["id"]
    for path in JSON_PATHS:
        _, pb = get(py + path)
        _, cb = get(cf + path)
        for line in diff(json.loads(pb), json.loads(cb), endpoint=path):
            problems.append(f"after writes {path}{line}")
    # created_at / updated_at differ now, so the JSON export is compared before the writes only.
    problems += compare_exports(py, cf, "after writes", False)
    return problems


def table_columns_python(db_path: Path) -> dict:
    conn = sqlite3.connect(db_path)
    try:
        return {t: sorted((r[1], r[2].upper(), r[3], r[4]) for r in conn.execute(f"PRAGMA table_info({t})"))
                for t in TABLES}
    finally:
        conn.close()


def table_columns_d1(persist: Path) -> dict:
    cols = {}
    for t in TABLES:
        out = wrangler("d1", "execute", "DB", "--json", "--command", f"PRAGMA table_info({t})", persist=persist)
        rows = json.loads(out)[0]["results"]
        cols[t] = sorted((r["name"], r["type"].upper(), r["notnull"], r["dflt_value"]) for r in rows)
    return cols


def run_set(name: str, sql: str, tmp: Path) -> list[str]:
    problems: list[str] = []
    # Python side: the app builds its own schema, then the data goes in.
    py_db = tmp / name / "hb.db"
    py_db.parent.mkdir(parents=True)
    appdb.init_db(py_db, vfs="")
    conn = sqlite3.connect(py_db)
    conn.executescript(sql)
    conn.commit()
    conn.close()
    # Worker side: the D1 migrations build the schema, then the same data goes in.
    persist = tmp / name / "d1"
    wrangler("d1", "migrations", "apply", "DB", persist=persist)
    if sql:
        sql_file = tmp / name / "data.sql"
        sql_file.write_text(sql, encoding="utf-8")
        wrangler("d1", "execute", "DB", "--file", str(sql_file), persist=persist)

    if name == "empty":
        py_cols, cf_cols = table_columns_python(py_db), table_columns_d1(persist)
        for t in TABLES:
            if py_cols[t] != cf_cols[t]:
                problems.append(f"schema {t}: Python {py_cols[t]} vs D1 {cf_cols[t]} "
                                "(add a migration in cloudflare/migrations)")

    py_port, cf_port = free_port(), free_port()
    env = {**os.environ, "DB_PATH": str(py_db), "UPLOAD_DIR": str(tmp / name / "uploads"),
           "TZ": TZ, "SQLITE_VFS": "", "MAX_UPLOAD_MB": str(MAX_UPLOAD_MB)}
    py_log, cf_log = tmp / name / "py.log", tmp / name / "cf.log"
    py = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:create_app", "--factory",
                           "--port", str(py_port)], cwd=ROOT, env=env,
                          stdout=py_log.open("w"), stderr=subprocess.STDOUT)
    cf = subprocess.Popen(["npx", "wrangler", "dev", "--local", "--persist-to", str(persist),
                           "--port", str(cf_port), "--var", f"TZ:{TZ}", "--var", f"MAX_UPLOAD_MB:{MAX_UPLOAD_MB}", "--show-interactive-dev-session=false"],
                          cwd=CF, env={**os.environ, "WRANGLER_SEND_METRICS": "false", "CI": "1"},
                          stdout=cf_log.open("w"), stderr=subprocess.STDOUT, start_new_session=True)
    try:
        wait_for(f"http://127.0.0.1:{py_port}/api/health", py, py_log)
        wait_for(f"http://127.0.0.1:{cf_port}/api/health", cf, cf_log)
        for path in JSON_PATHS:
            ps, pb = get(f"http://127.0.0.1:{py_port}{path}")
            cs, cb = get(f"http://127.0.0.1:{cf_port}{path}")
            if ps != cs:
                problems.append(f"{path}: status Python {ps}, Worker {cs}")
                continue
            for line in diff(json.loads(pb), json.loads(cb), endpoint=path):
                problems.append(f"{path}{line}")
        for path in SAME_BYTES_PATHS:
            ps, pb = get(f"http://127.0.0.1:{py_port}{path}")
            cs, cb = get(f"http://127.0.0.1:{cf_port}{path}")
            if (ps, pb) != (cs, cb):
                problems.append(f"{path}: Worker page differs from Python ({ps}/{len(pb)}B vs {cs}/{len(cb)}B)")
        problems += compare_exports(f"http://127.0.0.1:{py_port}", f"http://127.0.0.1:{cf_port}", "before writes", True)
        for method, path in LATER_CALLS:
            cs, cb = get(f"http://127.0.0.1:{cf_port}{path}", method)
            if cs != 501 or "detail" not in json.loads(cb):
                problems.append(f"{method} {path}: Worker should answer 501 with a message, got {cs}")
        problems += run_writes(f"http://127.0.0.1:{py_port}", f"http://127.0.0.1:{cf_port}", bool(sql))
    finally:
        py.terminate()
        os.killpg(cf.pid, signal.SIGTERM)
        py.wait(10)
        cf.wait(10)
    # Score sheet files left in storage: the Python uploads folder vs the Worker's local R2.
    py_files = len([f for f in (tmp / name / "uploads").glob("*") if f.is_file()]) if (tmp / name / "uploads").exists() else 0
    cf_files = len([f for f in persist.rglob("*") if f.is_file() and "r2" in f.parts and "blobs" in f.parts])
    if py_files != cf_files:
        problems.append(f"score sheet files left: Python {py_files}, Worker {cf_files}")
    # The stored rows themselves, clock columns aside, must match too.
    conn = sqlite3.connect(py_db)
    conn.row_factory = sqlite3.Row
    for t in TABLES:
        py_rows = [{k: r[k] for k in r.keys() if k not in CLOCK_KEYS | {"uploaded_at"}}
                   for r in conn.execute(f"SELECT * FROM {t} ORDER BY rowid")]
        out = wrangler("d1", "execute", "DB", "--json", "--command", f"SELECT * FROM {t} ORDER BY rowid", persist=persist)
        cf_rows = [{k: v for k, v in r.items() if k not in CLOCK_KEYS | {"uploaded_at"}}
                   for r in json.loads(out)[0]["results"]]
        for line in diff(py_rows, cf_rows):
            problems.append(f"table {t}{line}")
    conn.close()
    return problems


def main() -> int:
    import importer_parity
    found = importer_parity.run()
    print(f"importer: {'OK' if not found else f'{len(found)} differences'}")
    for p in found[:40]:
        print("   ", p)
    failed = bool(found)
    with tempfile.TemporaryDirectory() as tmp_name:
        for name, sql in DATA_SETS.items():
            problems = run_set(name, sql, Path(tmp_name))
            print(f"{name:>7}: {'OK' if not problems else f'{len(problems)} differences'}")
            for p in problems[:40]:
                print("   ", p)
            failed = failed or bool(problems)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
