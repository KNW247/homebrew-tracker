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
WRITE_CALLS = [("POST", "/api/competitions"), ("PUT", "/api/competitions/1"),
               ("PATCH", "/api/competitions/1/flags"), ("DELETE", "/api/beers/1"),
               ("POST", "/api/entries"), ("PUT", "/api/profile"), ("POST", "/api/restore")]
TABLES = ["competitions", "beers", "entries", "score_sheets", "judge_scores", "app_settings"]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def get(url: str, method: str = "GET") -> tuple[int, bytes]:
    req = urllib.request.Request(url, method=method, data=b"{}" if method != "GET" else None,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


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
            "created_at, updated_at, entered, paid, entry_fee, bottles_per_entry, shipping_cost, archive_mode) "
            f"VALUES ({i}, {q(f'Comp {rnd.randint(1, 30)}')}, 'Org', 'Town', '', {q(ship)}, {q(judging)}, "
            f"{rnd.choice([0, 14, 28, 45])}, {rnd.choice([0, 3, 5, 10])}, {q(rnd.choice(['mail', 'dropoff']))}, "
            f"{q(rnd.choice(['auto', 'auto', 'auto', 'shipped', 'judged']))}, '', '2026-01-0{rnd.randint(1, 9)}T00:00:00+00:00', "
            f"'2026-01-01T00:00:00+00:00', {rnd.randint(0, 1)}, {rnd.randint(0, 1)}, "
            f"{q(rnd.choice([None, 10, 12.5, 15, 0.125, 7.335]))}, {q(rnd.choice([None, 0, 1, 2, 3]))}, "
            f"{q(rnd.choice([None, 0, 22.5, 18.375]))}, {q(rnd.choice(['auto', 'auto', 'auto', 'archived', 'active']))});")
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
                f"'None', '', '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00', "
                f"{q(rnd.choice(places))}, {q(rnd.choice(['None'] * 6 + ['1st', '2nd', 'HM 1st']))} FROM beers WHERE id = {b};")
            for _ in range(rnd.choice([0, 0, 1, 2, 3])):
                vals = [rnd.choice([None, round(rnd.uniform(0, mx) * 4) / 4]) for mx in (12, 3, 20, 5, 10)]
                sql.append(
                    "INSERT INTO judge_scores (entry_id, judge_name, aroma, appearance, flavor, mouthfeel, "
                    f"overall, created_at) VALUES ({entry_id}, 'J', {', '.join(q(v) for v in vals)}, "
                    "'2026-01-01T00:00:00+00:00');")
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
           "TZ": TZ, "SQLITE_VFS": ""}
    py_log, cf_log = tmp / name / "py.log", tmp / name / "cf.log"
    py = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:create_app", "--factory",
                           "--port", str(py_port)], cwd=ROOT, env=env,
                          stdout=py_log.open("w"), stderr=subprocess.STDOUT)
    cf = subprocess.Popen(["npx", "wrangler", "dev", "--local", "--persist-to", str(persist),
                           "--port", str(cf_port), "--var", f"TZ:{TZ}", "--show-interactive-dev-session=false"],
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
        for method, path in WRITE_CALLS:
            cs, cb = get(f"http://127.0.0.1:{cf_port}{path}", method)
            if cs != 501 or "detail" not in json.loads(cb):
                problems.append(f"{method} {path}: Worker should answer 501 with a message, got {cs}")
    finally:
        py.terminate()
        os.killpg(cf.pid, signal.SIGTERM)
        py.wait(10)
        cf.wait(10)
    return problems


def main() -> int:
    failed = False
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
