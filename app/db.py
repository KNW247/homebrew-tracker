"""SQLite database schema, connection management, and persistence operations."""

from __future__ import annotations

import json
import logging
import re
import shutil
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

_DB_LOCK = threading.RLock()

logger = logging.getLogger(__name__)

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS competitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    organizer TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    website_url TEXT NOT NULL DEFAULT '',
    shipping_deadline TEXT NOT NULL,
    judging_date TEXT NOT NULL DEFAULT '',
    prep_lead_days INTEGER NOT NULL DEFAULT 28,
    ship_lead_days INTEGER NOT NULL DEFAULT 5,
    delivery_method TEXT NOT NULL DEFAULT 'mail',
    manual_status TEXT NOT NULL DEFAULT 'auto',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS beers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    bjcp_style TEXT NOT NULL DEFAULT '',
    batch_notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Planned',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- An entry is one beer entered in one competition. beer_name, bjcp_style and batch_notes
-- are a copy of the beer's fields, kept in step on every write, so a database migrated to
-- beers still reads correctly in versions of the app that predate them.
-- entry_status is Shipped or Judged for this competition, or else a copy of the beer's
-- brewing status (Planned .. Packaged), kept in step the same way.
CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    beer_id INTEGER REFERENCES beers(id),
    beer_name TEXT NOT NULL,
    bjcp_style TEXT NOT NULL DEFAULT '',
    batch_notes TEXT NOT NULL DEFAULT '',
    entry_status TEXT NOT NULL DEFAULT 'Planned',
    score REAL,
    award TEXT NOT NULL DEFAULT 'None',
    judge_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS score_sheets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    original_filename TEXT NOT NULL,
    stored_filename TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    uploaded_at TEXT NOT NULL
);

-- One judge's BJCP score sheet for an entry: aroma /12, appearance /3, flavor /20,
-- mouthfeel /5, overall impression /10.
CREATE TABLE IF NOT EXISTS judge_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    judge_name TEXT NOT NULL DEFAULT '',
    aroma REAL,
    appearance REAL,
    flavor REAL,
    mouthfeel REAL,
    overall REAL,
    created_at TEXT NOT NULL
);

-- Small key/value store for app-wide data such as the brewer profile (JSON).
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_competition_id ON entries(competition_id);
CREATE INDEX IF NOT EXISTS idx_score_sheets_entry_id ON score_sheets(entry_id);
CREATE INDEX IF NOT EXISTS idx_judge_scores_entry_id ON judge_scores(entry_id);
"""

# Columns added after the first release. Each is added with ALTER TABLE when missing, so an
# existing database keeps all its rows; the defaults leave old rows as they were.
ADDED_COLUMNS: tuple[tuple[str, str, str], ...] = (
    ("competitions", "entered", "INTEGER NOT NULL DEFAULT 0"),
    ("competitions", "paid", "INTEGER NOT NULL DEFAULT 0"),
    ("competitions", "entry_fee", "REAL"),
    ("competitions", "bottles_per_entry", "INTEGER"),
    ("competitions", "shipping_cost", "REAL"),
    # auto: archived by the rule in logic.competition_archive_state. archived / active: set by hand.
    ("competitions", "archive_mode", "TEXT NOT NULL DEFAULT 'auto'"),
    ("beers", "batch_number", "TEXT NOT NULL DEFAULT ''"),
    ("beers", "bottles_packaged", "INTEGER"),
    ("beers", "ready_days", "INTEGER"),
    # auto: archived by the rule in logic.beer_archive_state. archived / active: set by hand.
    ("beers", "archive_mode", "TEXT NOT NULL DEFAULT 'auto'"),
    ("entries", "category_place", "TEXT NOT NULL DEFAULT 'None'"),
    ("entries", "bos_place", "TEXT NOT NULL DEFAULT 'None'"),
    # Judging: the brewer judges at this competition (judging), maybe without entering
    # it (judging_only), on these days (comma-separated YYYY-MM-DD).
    ("competitions", "judging", "INTEGER NOT NULL DEFAULT 0"),
    ("competitions", "judging_only", "INTEGER NOT NULL DEFAULT 0"),
    ("competitions", "my_judging_dates", "TEXT NOT NULL DEFAULT ''"),
    # A judge's total typed in on its own, for sheets kept without the section breakdown.
    # The sections, when there are any, still decide the total (logic.judge_sheet_total).
    ("judge_scores", "total", "REAL"),
)

# Category place and Best of Show place each take one of these.
PLACES = ("None", "1st", "2nd", "3rd", "HM", "HM 1st", "HM 2nd", "HM 3rd")
MEDAL_PLACES = ("1st", "2nd", "3rd")


def award_summary(category_place: str, bos_place: str) -> str:
    """The single award value kept in entries.award for older clients and exports."""
    if bos_place and bos_place != "None":
        return "BOS"
    if category_place in MEDAL_PLACES:
        return category_place
    if category_place and category_place.startswith("HM"):
        return "HM"
    return "None"


def places_from_award(award: str) -> tuple[str, str]:
    """Split an old single award into (category_place, bos_place).

    A Best of Show winner is taken to have won 1st in its category, as it almost always has.
    """
    if award == "BOS":
        return "1st", "1st"
    if award in MEDAL_PLACES or award == "HM":
        return award, "None"
    return "None", "None"


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _open_sqlite(db_path: Path, vfs: str = "unix-dotfile") -> sqlite3.Connection:
    if vfs:
        uri = f"file:{db_path.resolve().as_posix()}?vfs={vfs}"
        return sqlite3.connect(uri, uri=True, check_same_thread=False)
    return sqlite3.connect(str(db_path), check_same_thread=False)


def _configure_connection(conn: sqlite3.Connection) -> None:
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")


@contextmanager
def get_connection(db_path: Path, vfs: str = "unix-dotfile") -> Iterator[sqlite3.Connection]:
    """Open a configured SQLite connection with automatic commit/rollback."""
    with _DB_LOCK:
        conn = _open_sqlite(db_path, vfs=vfs)
        try:
            _configure_connection(conn)
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def clear_stale_dotfile_lock(db_path: Path, vfs: str = "unix-dotfile") -> bool:
    """Remove a lock left behind by a process that died while holding it.

    The unix-dotfile VFS locks by creating ``<db>.lock`` and never cleans it up
    after a crash, which leaves the database locked until it is removed by hand.
    Only call this at startup, before any connection is opened: the app runs as
    a single process, so nothing else can be holding the lock at that point.
    Returns True if a stale lock was removed.
    """
    if vfs != "unix-dotfile":
        return False
    lock_path = db_path.with_name(db_path.name + ".lock")
    if lock_path.is_dir() and not lock_path.is_symlink():
        shutil.rmtree(lock_path)
    elif lock_path.exists() or lock_path.is_symlink():
        lock_path.unlink()
    else:
        return False
    logger.warning("Removed stale SQLite lock %s left by an earlier crash", lock_path)
    return True


def init_db(db_path: Path, vfs: str = "unix-dotfile") -> None:
    """Create schema tables, indexes, and apply lightweight column migrations."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    clear_stale_dotfile_lock(db_path, vfs)
    with get_connection(db_path, vfs=vfs) as conn:
        conn.executescript(SCHEMA_SQL)
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(competitions)").fetchall()}
        if "delivery_method" not in cols:
            conn.execute(
                "ALTER TABLE competitions ADD COLUMN delivery_method TEXT NOT NULL DEFAULT 'mail'"
            )
        entry_cols = {row["name"] for row in conn.execute("PRAGMA table_info(entries)").fetchall()}
        if "beer_id" not in entry_cols:
            conn.execute("ALTER TABLE entries ADD COLUMN beer_id INTEGER REFERENCES beers(id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_entries_beer_id ON entries(beer_id)")
        merged = migrate_entries_to_beers(conn)
        if merged:
            logger.info("Linked %d existing entries to shared beers", merged)
        beer_cols = {row["name"] for row in conn.execute("PRAGMA table_info(beers)").fetchall()}
        if "status" not in beer_cols:
            conn.execute("ALTER TABLE beers ADD COLUMN status TEXT NOT NULL DEFAULT 'Planned'")
            moved = migrate_status_to_beers(conn)
            logger.info("Moved brewing status onto %d beers", moved)
        added = _add_missing_columns(conn)
        if ("entries", "category_place") in added:
            split = migrate_awards_to_places(conn)
            logger.info("Split awards into category and Best of Show places on %d entries", split)
        if ("beers", "batch_number") in added:
            filled = migrate_batch_numbers_from_notes(conn)
            logger.info("Took batch numbers from batch notes for %d beers", filled)
        # Batch numbers are unique when given; blank ones may repeat.
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_beers_batch_number ON beers(batch_number) "
            "WHERE batch_number <> ''"
        )


def _add_missing_columns(conn: sqlite3.Connection) -> set[tuple[str, str]]:
    added: set[tuple[str, str]] = set()
    existing: dict[str, set[str]] = {}
    for table, column, ddl in ADDED_COLUMNS:
        if table not in existing:
            existing[table] = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})")}
        if column not in existing[table]:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
            existing[table].add(column)
            added.add((table, column))
    return added


_BATCH_IN_NOTES_RE = re.compile(r"\bbatch\s*(?:no\.?|number|#)?\s*#?\s*(\d[\w-]{0,19})\b", re.IGNORECASE)


def migrate_batch_numbers_from_notes(conn: sqlite3.Connection) -> int:
    """Fill a blank batch number from batch notes such as 'Batch 225' or 'Batch #12'.

    The notes are left as they are. A number found on more than one beer is skipped, since
    batch numbers must be unique. Returns how many beers got one.
    """
    found: dict[int, str] = {}
    for row in conn.execute("SELECT id, batch_notes FROM beers WHERE batch_number = ''"):
        match = _BATCH_IN_NOTES_RE.search(row["batch_notes"] or "")
        if match:
            found[int(row["id"])] = match.group(1)
    counts: dict[str, int] = {}
    for number in found.values():
        counts[number] = counts.get(number, 0) + 1
    taken = {r["batch_number"] for r in conn.execute("SELECT batch_number FROM beers WHERE batch_number <> ''")}
    filled = 0
    for beer_id, number in found.items():
        if counts[number] == 1 and number not in taken:
            conn.execute("UPDATE beers SET batch_number = ? WHERE id = ?", (number, beer_id))
            filled += 1
    return filled


def migrate_awards_to_places(conn: sqlite3.Connection) -> int:
    """Fill category_place and bos_place from each entry's old award. Returns entries changed."""
    changed = 0
    for row in conn.execute("SELECT id, award FROM entries WHERE award <> 'None'").fetchall():
        cat, bos = places_from_award(row["award"])
        conn.execute(
            "UPDATE entries SET category_place = ?, bos_place = ? WHERE id = ?", (cat, bos, row["id"])
        )
        changed += 1
    return changed


BEER_STATUSES = ("Planned", "Brewing", "Conditioning", "Packaged")
COMPETITION_ENTRY_STATUSES = ("Shipped", "Judged")


def migrate_status_to_beers(conn: sqlite3.Connection) -> int:
    """Give each beer the furthest brewing stage any of its entries reached.

    An entry already Shipped or Judged counts as Packaged and keeps its own status. Every
    other entry of the beer then takes the beer's status. Returns how many beers were set.
    """
    rank = {s: i for i, s in enumerate(BEER_STATUSES)}
    best: dict[int, int] = {}
    for row in conn.execute("SELECT beer_id, entry_status FROM entries WHERE beer_id IS NOT NULL"):
        st = row["entry_status"]
        r = rank["Packaged"] if st in COMPETITION_ENTRY_STATUSES else rank.get(st, 0)
        best[int(row["beer_id"])] = max(r, best.get(int(row["beer_id"]), 0))
    for beer_id, r in best.items():
        set_beer_status(conn, beer_id, BEER_STATUSES[r], touch=False)
    return len(best)


def set_beer_status(conn: sqlite3.Connection, beer_id: int, status: str, touch: bool = True) -> None:
    """Set a beer's brewing status and copy it to its entries not yet Shipped or Judged."""
    if touch:
        conn.execute("UPDATE beers SET status = ?, updated_at = ? WHERE id = ?",
                     (status, utc_now_iso(), beer_id))
    else:
        conn.execute("UPDATE beers SET status = ? WHERE id = ?", (status, beer_id))
    conn.execute(
        "UPDATE entries SET entry_status = ? WHERE beer_id = ? "
        "AND entry_status NOT IN ('Shipped', 'Judged')",
        (status, beer_id),
    )


def _entry_status_for(beer_status: str, requested: str | None) -> str:
    return requested if requested in COMPETITION_ENTRY_STATUSES else beer_status


def _beer_key(name: str, style: str, batch_notes: str) -> tuple[str, str, str]:
    return (" ".join(name.split()).casefold(), " ".join(style.split()).casefold(), batch_notes.strip())


def migrate_entries_to_beers(conn: sqlite3.Connection) -> int:
    """Give every entry without a beer a shared beer, and return how many entries were linked.

    Entries with the same beer name, BJCP style and batch notes (ignoring case and extra
    spaces in the name and style) become one beer. Entries whose batch notes differ stay
    separate beers, so no batch notes are lost. An entry that matches a beer already in the
    table joins it. Scores, awards, status, judge notes and
    score sheets stay on each entry.
    """
    rows = conn.execute(
        "SELECT id, beer_name, bjcp_style, batch_notes, created_at FROM entries "
        "WHERE beer_id IS NULL ORDER BY id"
    ).fetchall()
    if not rows:
        return 0
    beer_ids: dict[tuple[str, str, str], int] = {}
    for beer in conn.execute("SELECT * FROM beers ORDER BY id DESC").fetchall():
        beer_ids[_beer_key(beer["name"], beer["bjcp_style"], beer["batch_notes"])] = int(beer["id"])
    for row in rows:
        key = _beer_key(row["beer_name"], row["bjcp_style"], row["batch_notes"])
        if key not in beer_ids:
            now = utc_now_iso()
            cur = conn.execute(
                "INSERT INTO beers (name, bjcp_style, batch_notes, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (row["beer_name"].strip(), row["bjcp_style"].strip(), row["batch_notes"].strip(),
                 row["created_at"] or now, now),
            )
            beer_ids[key] = int(cur.lastrowid)
        conn.execute("UPDATE entries SET beer_id = ? WHERE id = ?", (beer_ids[key], row["id"]))
    return len(rows)


def create_sqlite_backup(db_path: Path, dest_path: Path, vfs: str = "unix-dotfile") -> None:
    """Create a consistent online backup of the SQLite database."""
    with _DB_LOCK:
        src = _open_sqlite(db_path, vfs=vfs)
        dst = sqlite3.connect(str(dest_path), check_same_thread=False)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()


def fetch_all_competitions(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM competitions ORDER BY shipping_deadline ASC, id ASC"
    ).fetchall()
    return [dict(r) for r in rows]


def fetch_competition(conn: sqlite3.Connection, comp_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM competitions WHERE id = ?", (comp_id,)).fetchone()
    return dict(row) if row else None


def insert_competition(conn: sqlite3.Connection, data: dict[str, Any]) -> int:
    now = utc_now_iso()
    cur = conn.execute(
        """
        INSERT INTO competitions (
            name, organizer, location, website_url,
            shipping_deadline, judging_date, prep_lead_days, ship_lead_days,
            delivery_method, manual_status, notes, entered, paid, entry_fee,
            bottles_per_entry, shipping_cost, judging, judging_only, my_judging_dates,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            data["name"],
            data["organizer"],
            data["location"],
            data["website_url"],
            data["shipping_deadline"],
            data["judging_date"],
            data["prep_lead_days"],
            data["ship_lead_days"],
            data.get("delivery_method", "mail"),
            data["manual_status"],
            data["notes"],
            *_comp_extra_values(data),
            *_comp_judging_values(data),
            now,
            now,
        ),
    )
    return int(cur.lastrowid)


def _comp_extra_values(data: dict[str, Any]) -> tuple[Any, ...]:
    return (
        1 if data.get("entered") else 0,
        1 if data.get("paid") else 0,
        data.get("entry_fee"),
        data.get("bottles_per_entry"),
        data.get("shipping_cost"),
    )


def _comp_judging_values(data: dict[str, Any]) -> tuple[Any, ...]:
    days = data.get("my_judging_dates") or []
    if isinstance(days, str):
        days = [d for d in days.split(",") if d]
    return (
        1 if data.get("judging") or data.get("judging_only") else 0,
        1 if data.get("judging_only") else 0,
        ",".join(sorted(set(days))),
    )


def update_competition(conn: sqlite3.Connection, comp_id: int, data: dict[str, Any]) -> bool:
    now = utc_now_iso()
    cur = conn.execute(
        """
        UPDATE competitions
        SET name = ?, organizer = ?, location = ?, website_url = ?,
            shipping_deadline = ?, judging_date = ?, prep_lead_days = ?, ship_lead_days = ?,
            delivery_method = ?, manual_status = ?, notes = ?, entered = ?, paid = ?,
            entry_fee = ?, bottles_per_entry = ?, shipping_cost = ?,
            judging = ?, judging_only = ?, my_judging_dates = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            data["name"],
            data["organizer"],
            data["location"],
            data["website_url"],
            data["shipping_deadline"],
            data["judging_date"],
            data["prep_lead_days"],
            data["ship_lead_days"],
            data.get("delivery_method", "mail"),
            data["manual_status"],
            data["notes"],
            *_comp_extra_values(data),
            *_comp_judging_values(data),
            now,
            comp_id,
        ),
    )
    return cur.rowcount > 0


def update_competition_status(conn: sqlite3.Connection, comp_id: int, manual_status: str) -> bool:
    cur = conn.execute(
        "UPDATE competitions SET manual_status = ?, updated_at = ? WHERE id = ?",
        (manual_status, utc_now_iso(), comp_id),
    )
    return cur.rowcount > 0


def set_competition_entries_status(conn: sqlite3.Connection, comp_id: int, status: str) -> int:
    """Mark every entry in a competition Shipped or Judged. Shipped leaves Judged entries alone."""
    if status not in COMPETITION_ENTRY_STATUSES:
        raise ValueError(f"status must be one of {COMPETITION_ENTRY_STATUSES}")
    skip = ("Shipped", "Judged") if status == "Shipped" else ("Judged",)
    cur = conn.execute(
        f"UPDATE entries SET entry_status = ?, updated_at = ? WHERE competition_id = ? "
        f"AND entry_status NOT IN ({', '.join('?' for _ in skip)})",
        (status, utc_now_iso(), comp_id, *skip),
    )
    return cur.rowcount


def update_competition_flags(conn: sqlite3.Connection, comp_id: int, flags: dict[str, bool]) -> bool:
    """Set the Entered and/or Paid flags of a competition."""
    sets = [f"{name} = ?" for name in ("entered", "paid") if name in flags]
    if not sets:
        return fetch_competition(conn, comp_id) is not None
    values = [1 if flags[name] else 0 for name in ("entered", "paid") if name in flags]
    cur = conn.execute(
        f"UPDATE competitions SET {', '.join(sets)}, updated_at = ? WHERE id = ?",
        (*values, utc_now_iso(), comp_id),
    )
    return cur.rowcount > 0


def delete_competition(conn: sqlite3.Connection, comp_id: int) -> tuple[bool, list[str]]:
    """Delete competition (cascades entries & score_sheets) and return stored filenames to unlink."""
    rows = conn.execute(
        """
        SELECT s.stored_filename
        FROM score_sheets s
        JOIN entries e ON e.id = s.entry_id
        WHERE e.competition_id = ?
        """,
        (comp_id,),
    ).fetchall()
    stored_files = [r["stored_filename"] for r in rows]
    cur = conn.execute("DELETE FROM competitions WHERE id = ?", (comp_id,))
    return cur.rowcount > 0, stored_files


def fetch_all_entries(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT e.*, c.name AS competition_name, c.shipping_deadline AS competition_shipping_deadline
        FROM entries e
        JOIN competitions c ON c.id = e.competition_id
        ORDER BY c.shipping_deadline ASC, e.id DESC
        """
    ).fetchall()
    return [dict(r) for r in rows]


def fetch_entry(conn: sqlite3.Connection, entry_id: int) -> dict[str, Any] | None:
    row = conn.execute(
        """
        SELECT e.*, c.name AS competition_name, c.shipping_deadline AS competition_shipping_deadline
        FROM entries e
        JOIN competitions c ON c.id = e.competition_id
        WHERE e.id = ?
        """,
        (entry_id,),
    ).fetchone()
    return dict(row) if row else None


def fetch_all_beers(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM beers ORDER BY name COLLATE NOCASE ASC, id ASC").fetchall()
    return [dict(r) for r in rows]


def fetch_beer(conn: sqlite3.Connection, beer_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM beers WHERE id = ?", (beer_id,)).fetchone()
    return dict(row) if row else None


def insert_beer(conn: sqlite3.Connection, data: dict[str, Any]) -> int:
    now = utc_now_iso()
    status = data.get("status") or "Planned"
    if status not in BEER_STATUSES:
        status = "Planned"
    cur = conn.execute(
        "INSERT INTO beers (name, bjcp_style, batch_notes, status, batch_number, "
        "bottles_packaged, ready_days, created_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (data["name"], data.get("bjcp_style", ""), data.get("batch_notes", ""), status,
         *_beer_extra_values(data), now, now),
    )
    return int(cur.lastrowid)


BEER_EXTRA_FIELDS = ("batch_number", "bottles_packaged", "ready_days")


def _beer_extra_values(data: dict[str, Any]) -> tuple[Any, ...]:
    return (
        (data.get("batch_number") or "").strip(),
        data.get("bottles_packaged"),
        data.get("ready_days"),
    )


def batch_number_taken(conn: sqlite3.Connection, batch_number: str, exclude_beer_id: int | None = None) -> bool:
    if not batch_number.strip():
        return False
    row = conn.execute(
        "SELECT id FROM beers WHERE batch_number = ? AND id IS NOT ?",
        (batch_number.strip(), exclude_beer_id),
    ).fetchone()
    return row is not None


def update_beer(conn: sqlite3.Connection, beer_id: int, data: dict[str, Any]) -> bool:
    """Update a beer and the copy of its fields on every competition entry of it."""
    now = utc_now_iso()
    cur = conn.execute(
        "UPDATE beers SET name = ?, bjcp_style = ?, batch_notes = ?, updated_at = ? WHERE id = ?",
        (data["name"], data.get("bjcp_style", ""), data.get("batch_notes", ""), now, beer_id),
    )
    if cur.rowcount == 0:
        return False
    # Batch number, bottle count and ready time change only when the caller sends
    # them, so older clients that send just name, style and notes leave them alone.
    for field, value in zip(BEER_EXTRA_FIELDS, _beer_extra_values(data)):
        if field in data:
            conn.execute(f"UPDATE beers SET {field} = ? WHERE id = ?", (value, beer_id))
    conn.execute(
        "UPDATE entries SET beer_name = ?, bjcp_style = ?, batch_notes = ? WHERE beer_id = ?",
        (data["name"], data.get("bjcp_style", ""), data.get("batch_notes", ""), beer_id),
    )
    if data.get("status") in BEER_STATUSES:
        set_beer_status(conn, beer_id, data["status"])
    return True


ARCHIVE_MODES = ("auto", "archived", "active")


def set_beer_archive_mode(conn: sqlite3.Connection, beer_id: int, mode: str) -> bool:
    if mode not in ARCHIVE_MODES:
        raise ValueError(f"archive mode must be one of {ARCHIVE_MODES}")
    cur = conn.execute("UPDATE beers SET archive_mode = ?, updated_at = ? WHERE id = ?",
                       (mode, utc_now_iso(), beer_id))
    return cur.rowcount > 0


def set_competition_archive_mode(conn: sqlite3.Connection, comp_id: int, mode: str) -> bool:
    if mode not in ARCHIVE_MODES:
        raise ValueError(f"archive mode must be one of {ARCHIVE_MODES}")
    cur = conn.execute("UPDATE competitions SET archive_mode = ?, updated_at = ? WHERE id = ?",
                       (mode, utc_now_iso(), comp_id))
    return cur.rowcount > 0


def count_beer_entries(conn: sqlite3.Connection, beer_id: int) -> int:
    row = conn.execute("SELECT COUNT(*) AS n FROM entries WHERE beer_id = ?", (beer_id,)).fetchone()
    return int(row["n"])


def delete_beer(conn: sqlite3.Connection, beer_id: int) -> tuple[bool, list[str]]:
    """Delete a beer with its competition entries and their score sheets.

    Returns whether it existed and the stored score sheet filenames to unlink.
    """
    rows = conn.execute(
        "SELECT s.stored_filename FROM score_sheets s JOIN entries e ON e.id = s.entry_id "
        "WHERE e.beer_id = ?",
        (beer_id,),
    ).fetchall()
    conn.execute("DELETE FROM entries WHERE beer_id = ?", (beer_id,))
    cur = conn.execute("DELETE FROM beers WHERE id = ?", (beer_id,))
    return cur.rowcount > 0, [r["stored_filename"] for r in rows]


def delete_all_beers(conn: sqlite3.Connection) -> tuple[int, int, list[str]]:
    """Delete every beer and every competition entry. Competitions stay.

    Returns (beers deleted, entries deleted, stored score sheet filenames to unlink).
    """
    rows = conn.execute("SELECT stored_filename FROM score_sheets").fetchall()
    entries = conn.execute("DELETE FROM entries").rowcount
    beers = conn.execute("DELETE FROM beers").rowcount
    return beers, entries, [r["stored_filename"] for r in rows]


def entry_exists_for(conn: sqlite3.Connection, competition_id: int, beer_id: int,
                     exclude_entry_id: int | None = None) -> bool:
    row = conn.execute(
        "SELECT id FROM entries WHERE competition_id = ? AND beer_id = ? AND id IS NOT ?",
        (competition_id, beer_id, exclude_entry_id),
    ).fetchone()
    return row is not None


def _requested_beer_status(data: dict[str, Any]) -> str | None:
    """The brewing status an entry write asks for: beer_status, or a brewing-stage
    entry_status from clients that predate beer_status."""
    if data.get("beer_status") in BEER_STATUSES:
        return data["beer_status"]
    if data.get("entry_status") in BEER_STATUSES:
        return data["entry_status"]
    return None


def _beer_for_entry(conn: sqlite3.Connection, data: dict[str, Any]) -> dict[str, Any]:
    """Return the entry's beer, creating one from beer_name etc. when no beer_id is given.

    A new beer takes the requested brewing status. An existing beer's status changes only
    when beer_status is given, so adding a saved beer to a competition never resets it.
    """
    beer_id = data.get("beer_id")
    if not beer_id:
        beer_id = insert_beer(
            conn,
            {
                "name": data["beer_name"],
                "bjcp_style": data.get("bjcp_style", ""),
                "batch_notes": data.get("batch_notes", ""),
                "status": _requested_beer_status(data),
            },
        )
    elif data.get("beer_status") in BEER_STATUSES:
        set_beer_status(conn, int(beer_id), data["beer_status"])
    beer = fetch_beer(conn, int(beer_id))
    if beer is None:
        raise ValueError("Beer not found")
    return beer


def insert_entry(conn: sqlite3.Connection, data: dict[str, Any]) -> int:
    now = utc_now_iso()
    beer = _beer_for_entry(conn, data)
    cur = conn.execute(
        """
        INSERT INTO entries (
            competition_id, beer_id, beer_name, bjcp_style, batch_notes,
            entry_status, score, award, category_place, bos_place, judge_notes,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            data["competition_id"],
            beer["id"],
            beer["name"],
            beer["bjcp_style"],
            beer["batch_notes"],
            _entry_status_for(beer["status"], data.get("entry_status")),
            data.get("score"),
            *_entry_places(data),
            data.get("judge_notes", ""),
            now,
            now,
        ),
    )
    entry_id = int(cur.lastrowid)
    # A beer entered in a new competition is back in play: a hand-set archive or unarchive
    # gives way to the automatic rule again.
    conn.execute("UPDATE beers SET archive_mode = 'auto' WHERE id = ?", (beer["id"],))
    # The same goes for a competition that gets a new beer.
    conn.execute("UPDATE competitions SET archive_mode = 'auto' WHERE id = ?", (data["competition_id"],))
    if data.get("judge_scores") is not None:
        replace_judge_scores(conn, entry_id, data["judge_scores"])
    return entry_id


def _entry_places(data: dict[str, Any]) -> tuple[str, str, str]:
    """(award, category_place, bos_place) for an entry write.

    New clients send category_place and bos_place; older ones send only award, which is
    split into the two places.
    """
    cat = data.get("category_place")
    bos = data.get("bos_place")
    if cat is None and bos is None:
        cat, bos = places_from_award(data.get("award") or "None")
    cat = cat if cat in PLACES else "None"
    bos = bos if bos in PLACES else "None"
    return award_summary(cat, bos), cat, bos


def replace_judge_scores(conn: sqlite3.Connection, entry_id: int, sheets: list[dict[str, Any]]) -> None:
    """Replace every judge score sheet of an entry with the given ones."""
    conn.execute("DELETE FROM judge_scores WHERE entry_id = ?", (entry_id,))
    now = utc_now_iso()
    for sheet in sheets:
        conn.execute(
            "INSERT INTO judge_scores (entry_id, judge_name, aroma, appearance, flavor, mouthfeel, "
            "overall, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (entry_id, (sheet.get("judge_name") or "").strip(), sheet.get("aroma"),
             sheet.get("appearance"), sheet.get("flavor"), sheet.get("mouthfeel"),
             sheet.get("overall"), sheet.get("total"), now),
        )


def fetch_all_judge_scores(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM judge_scores ORDER BY entry_id, id").fetchall()
    return [dict(r) for r in rows]


def fetch_profile(conn: sqlite3.Connection) -> dict[str, Any]:
    row = conn.execute("SELECT value FROM app_settings WHERE key = 'profile'").fetchone()
    if not row:
        return {}
    try:
        value = json.loads(row["value"])
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def save_profile(conn: sqlite3.Connection, profile: dict[str, Any]) -> None:
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES ('profile', ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        (json.dumps(profile),),
    )


def update_entry(conn: sqlite3.Connection, entry_id: int, data: dict[str, Any]) -> bool:
    """Update an entry's competition, beer and per-competition results.

    A brewing status (beer_status, or a brewing-stage entry_status) is set on the beer, so
    it changes in every competition the beer is in. Shipped and Judged stay on this entry.
    """
    if fetch_beer(conn, int(data["beer_id"])) is None:
        raise ValueError("Beer not found")
    requested = _requested_beer_status(data)
    if requested:
        set_beer_status(conn, int(data["beer_id"]), requested)
    beer = fetch_beer(conn, int(data["beer_id"]))
    assert beer is not None
    cur = conn.execute(
        """
        UPDATE entries
        SET competition_id = ?, beer_id = ?, beer_name = ?, bjcp_style = ?, batch_notes = ?,
            entry_status = ?, score = ?, award = ?, category_place = ?, bos_place = ?,
            judge_notes = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            data["competition_id"],
            beer["id"],
            beer["name"],
            beer["bjcp_style"],
            beer["batch_notes"],
            _entry_status_for(beer["status"], data.get("entry_status")),
            data["score"],
            *_entry_places(data),
            data["judge_notes"],
            utc_now_iso(),
            entry_id,
        ),
    )
    if cur.rowcount and data.get("judge_scores") is not None:
        replace_judge_scores(conn, entry_id, data["judge_scores"])
    return cur.rowcount > 0


def delete_entry(conn: sqlite3.Connection, entry_id: int) -> tuple[bool, list[str]]:
    rows = conn.execute(
        "SELECT stored_filename FROM score_sheets WHERE entry_id = ?", (entry_id,)
    ).fetchall()
    stored_files = [r["stored_filename"] for r in rows]
    cur = conn.execute("DELETE FROM entries WHERE id = ?", (entry_id,))
    return cur.rowcount > 0, stored_files


def delete_competition_entries(conn: sqlite3.Connection, comp_id: int) -> tuple[int, list[str]]:
    """Delete every entry in a competition (and their score sheets). Beers stay saved.

    Returns the number of entries deleted and the stored filenames to unlink.
    """
    rows = conn.execute(
        """
        SELECT s.stored_filename
        FROM score_sheets s
        JOIN entries e ON e.id = s.entry_id
        WHERE e.competition_id = ?
        """,
        (comp_id,),
    ).fetchall()
    stored_files = [r["stored_filename"] for r in rows]
    cur = conn.execute("DELETE FROM entries WHERE competition_id = ?", (comp_id,))
    return cur.rowcount, stored_files


def fetch_all_score_sheets(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM score_sheets ORDER BY uploaded_at DESC, id DESC"
    ).fetchall()
    return [dict(r) for r in rows]


def fetch_score_sheet(conn: sqlite3.Connection, sheet_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM score_sheets WHERE id = ?", (sheet_id,)).fetchone()
    return dict(row) if row else None


def insert_score_sheet(
    conn: sqlite3.Connection,
    entry_id: int,
    original_filename: str,
    stored_filename: str,
    mime_type: str,
    size_bytes: int,
) -> dict[str, Any]:
    now = utc_now_iso()
    cur = conn.execute(
        """
        INSERT INTO score_sheets (
            entry_id, original_filename, stored_filename, mime_type, size_bytes, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        (entry_id, original_filename, stored_filename, mime_type, size_bytes, now),
    )
    sheet_id = int(cur.lastrowid)
    return fetch_score_sheet(conn, sheet_id)  # type: ignore[return-value]


def delete_score_sheet(conn: sqlite3.Connection, sheet_id: int) -> str | None:
    row = conn.execute(
        "SELECT stored_filename FROM score_sheets WHERE id = ?", (sheet_id,)
    ).fetchone()
    if not row:
        return None
    conn.execute("DELETE FROM score_sheets WHERE id = ?", (sheet_id,))
    return str(row["stored_filename"])
