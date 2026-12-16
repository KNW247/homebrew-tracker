"""SQLite database schema, connection management, and persistence operations."""

from __future__ import annotations

import logging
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

CREATE INDEX IF NOT EXISTS idx_entries_competition_id ON entries(competition_id);
CREATE INDEX IF NOT EXISTS idx_score_sheets_entry_id ON score_sheets(entry_id);
"""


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
            delivery_method, manual_status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            now,
            now,
        ),
    )
    return int(cur.lastrowid)


def update_competition(conn: sqlite3.Connection, comp_id: int, data: dict[str, Any]) -> bool:
    now = utc_now_iso()
    cur = conn.execute(
        """
        UPDATE competitions
        SET name = ?, organizer = ?, location = ?, website_url = ?,
            shipping_deadline = ?, judging_date = ?, prep_lead_days = ?, ship_lead_days = ?,
            delivery_method = ?, manual_status = ?, notes = ?, updated_at = ?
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
        "INSERT INTO beers (name, bjcp_style, batch_notes, status, created_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (data["name"], data.get("bjcp_style", ""), data.get("batch_notes", ""), status, now, now),
    )
    return int(cur.lastrowid)


def update_beer(conn: sqlite3.Connection, beer_id: int, data: dict[str, Any]) -> bool:
    """Update a beer and the copy of its fields on every competition entry of it."""
    now = utc_now_iso()
    cur = conn.execute(
        "UPDATE beers SET name = ?, bjcp_style = ?, batch_notes = ?, updated_at = ? WHERE id = ?",
        (data["name"], data.get("bjcp_style", ""), data.get("batch_notes", ""), now, beer_id),
    )
    if cur.rowcount == 0:
        return False
    conn.execute(
        "UPDATE entries SET beer_name = ?, bjcp_style = ?, batch_notes = ? WHERE beer_id = ?",
        (data["name"], data.get("bjcp_style", ""), data.get("batch_notes", ""), beer_id),
    )
    if data.get("status") in BEER_STATUSES:
        set_beer_status(conn, beer_id, data["status"])
    return True


def count_beer_entries(conn: sqlite3.Connection, beer_id: int) -> int:
    row = conn.execute("SELECT COUNT(*) AS n FROM entries WHERE beer_id = ?", (beer_id,)).fetchone()
    return int(row["n"])


def delete_beer(conn: sqlite3.Connection, beer_id: int) -> bool:
    """Delete a beer that is in no competition. Callers check count_beer_entries first."""
    cur = conn.execute("DELETE FROM beers WHERE id = ?", (beer_id,))
    return cur.rowcount > 0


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
            entry_status, score, award, judge_notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            data["competition_id"],
            beer["id"],
            beer["name"],
            beer["bjcp_style"],
            beer["batch_notes"],
            _entry_status_for(beer["status"], data.get("entry_status")),
            data.get("score"),
            data.get("award", "None"),
            data.get("judge_notes", ""),
            now,
            now,
        ),
    )
    return int(cur.lastrowid)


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
            entry_status = ?, score = ?, award = ?, judge_notes = ?, updated_at = ?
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
            data["award"],
            data["judge_notes"],
            utc_now_iso(),
            entry_id,
        ),
    )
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
