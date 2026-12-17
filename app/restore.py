"""Restore all data from a backup made by the Export & Backup dialog.

Two kinds of backup are accepted:

* the full ZIP backup (``data/homebrew.db``, ``export.json`` and ``uploads/``), which brings
  back everything, score sheet files included;
* the JSON data export, which brings back competitions, beers, entries, judge sheets and the
  brewer profile. Score sheet files are not in a JSON export, so a sheet is kept only when its
  file is still in the upload folder.

Either way the backup is first turned into a complete SQLite database in a temporary folder and
checked. Only then is the current database copied aside (``before-restore-<time>.db`` next to
it) and replaced, so a bad file never leaves the app half restored.
"""

from __future__ import annotations

import json
import re
import shutil
import sqlite3
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any

from app import db

# A stored score sheet name is a uuid hex plus an extension; nothing with a path in it.
_STORED_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_ZIP_DB = "data/homebrew.db"
# Refuse archives that would unpack to more than this, so a crafted file can't fill the disk.
MAX_UNPACKED_BYTES = 4 * 1024 * 1024 * 1024
REQUIRED_TABLES = {"competitions", "entries"}


class RestoreError(ValueError):
    """The uploaded file is not a backup this app can restore."""


def _check_database(path: Path) -> dict[str, int]:
    """Make sure the file is a healthy Homebrew Tracker database and count its rows."""
    try:
        conn = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
    except sqlite3.Error as exc:
        raise RestoreError(f"The backup database can't be opened: {exc}") from exc
    try:
        try:
            ok = conn.execute("PRAGMA quick_check").fetchone()[0]
            tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        except sqlite3.DatabaseError as exc:
            raise RestoreError("The backup's database file is not a SQLite database.") from exc
        if ok != "ok":
            raise RestoreError(f"The backup's database is damaged: {ok}")
        missing = REQUIRED_TABLES - tables
        if missing:
            raise RestoreError("The backup's database is not a Homebrew Tracker database.")
        counts = {}
        for table in ("competitions", "beers", "entries"):
            counts[table] = (
                conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] if table in tables else 0
            )
        return counts
    finally:
        conn.close()


def _columns(conn: sqlite3.Connection, table: str) -> list[str]:
    return [r[1] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()]


def _insert_rows(conn: sqlite3.Connection, table: str, rows: list[dict[str, Any]]) -> int:
    cols = _columns(conn, table)
    now = db.utc_now_iso()
    count = 0
    for row in rows:
        if not isinstance(row, dict):
            raise RestoreError(f"The JSON export has a {table} row that isn't an object.")
        data = {k: row[k] for k in cols if k in row}
        for stamp in ("created_at", "updated_at", "uploaded_at"):
            if stamp in cols and not data.get(stamp):
                data[stamp] = now
        names = ", ".join(data)
        marks = ", ".join("?" for _ in data)
        try:
            conn.execute(f"INSERT INTO {table} ({names}) VALUES ({marks})", tuple(data.values()))
        except sqlite3.Error as exc:
            raise RestoreError(f"A {table} row in the JSON export can't be restored: {exc}") from exc
        count += 1
    return count


def _list(state: dict[str, Any], key: str) -> list[Any]:
    value = state.get(key, [])
    if not isinstance(value, list):
        raise RestoreError(f'The JSON export\'s "{key}" is not a list.')
    return value


def database_from_json(state: Any, dest: Path, upload_dir: Path) -> None:
    """Build a new database at ``dest`` from a JSON data export."""
    if not isinstance(state, dict) or "competitions" not in state or "entries" not in state:
        raise RestoreError("This JSON file is not a Homebrew Tracker export.")
    comps = _list(state, "competitions")
    beers = _list(state, "beers")
    entries = _list(state, "entries")

    db.init_db(dest, vfs="")
    conn = sqlite3.connect(str(dest))
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        _insert_rows(conn, "competitions", comps)
        _insert_rows(conn, "beers", beers)
        judge_rows: list[dict[str, Any]] = []
        sheet_rows: list[dict[str, Any]] = []
        entry_rows: list[dict[str, Any]] = []
        for entry in entries:
            if not isinstance(entry, dict):
                raise RestoreError("The JSON export has an entry that isn't an object.")
            row = dict(entry)
            # Exports from before category and Best of Show places held only one award.
            if "category_place" not in row and row.get("award"):
                row["category_place"], row["bos_place"] = db.places_from_award(str(row["award"]))
            entry_rows.append(row)
            judge_rows.extend(j for j in entry.get("judge_scores") or [] if isinstance(j, dict))
            for sheet in entry.get("score_sheets") or []:
                if not isinstance(sheet, dict):
                    continue
                name = str(sheet.get("stored_filename", ""))
                if _STORED_NAME.match(name) and (upload_dir / name).is_file():
                    sheet_rows.append(sheet)
        _insert_rows(conn, "entries", entry_rows)
        _insert_rows(conn, "judge_scores", judge_rows)
        _insert_rows(conn, "score_sheets", sheet_rows)
        profile = state.get("profile")
        if isinstance(profile, dict):
            conn.execute(
                "INSERT INTO app_settings (key, value) VALUES ('profile', ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (json.dumps(profile),),
            )
        conn.commit()
    finally:
        conn.close()
    # Run the upgrade steps again now that the rows are in (links old entries to beers, etc.).
    db.init_db(dest, vfs="")


def unpack_zip(zip_path: Path, work_dir: Path) -> tuple[Path, list[Path]]:
    """Pull the database and score sheet files out of a ZIP backup."""
    try:
        zf = zipfile.ZipFile(zip_path)
    except zipfile.BadZipFile as exc:
        raise RestoreError("This ZIP file can't be read.") from exc
    with zf:
        infos = zf.infolist()
        if sum(i.file_size for i in infos) > MAX_UNPACKED_BYTES:
            raise RestoreError("This ZIP file is too large to restore.")
        names = {i.filename for i in infos}
        if _ZIP_DB not in names:
            if "export.json" in names:
                raise RestoreError("This ZIP has no database in it. Restore its export.json instead.")
            raise RestoreError("This ZIP is not a Homebrew Tracker backup (no data/homebrew.db in it).")
        db_path = work_dir / "restore.db"
        with zf.open(_ZIP_DB) as src, open(db_path, "wb") as dst:
            shutil.copyfileobj(src, dst)
        sheet_dir = work_dir / "uploads"
        sheet_dir.mkdir()
        sheets: list[Path] = []
        for info in infos:
            if info.is_dir() or not info.filename.startswith("uploads/"):
                continue
            name = info.filename[len("uploads/"):]
            if not _STORED_NAME.match(name):
                continue  # skip anything with a path or an odd name
            out = sheet_dir / name
            with zf.open(info) as src, open(out, "wb") as dst:
                shutil.copyfileobj(src, dst)
            sheets.append(out)
    return db_path, sheets


def restore_from_upload(
    upload_path: Path,
    work_dir: Path,
    db_path: Path,
    upload_dir: Path,
    vfs: str,
) -> dict[str, Any]:
    """Replace all app data with the backup at ``upload_path``. Returns what was restored."""
    sheets: list[Path] = []
    if zipfile.is_zipfile(upload_path):
        new_db, sheets = unpack_zip(upload_path, work_dir)
        kind = "zip"
    else:
        try:
            state = json.loads(upload_path.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, ValueError) as exc:
            raise RestoreError("Choose a .zip backup or a .json export from this app.") from exc
        new_db = work_dir / "restore.db"
        database_from_json(state, new_db, upload_dir)
        kind = "json"

    _check_database(new_db)
    # Bring an older backup up to this version's schema before it goes live.
    db.init_db(new_db, vfs="")
    counts = _check_database(new_db)

    # Keep the current data next to the database. The copy is made in the temporary folder and
    # then copied as a plain file: writing SQLite straight onto a network share can hang.
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    safety_name = f"before-restore-{stamp}.db"
    if db_path.exists():
        tmp_copy = work_dir / safety_name
        db.create_sqlite_backup(db_path, tmp_copy, vfs)
        shutil.copyfile(tmp_copy, db_path.parent / safety_name)
    else:
        safety_name = ""

    upload_dir.mkdir(parents=True, exist_ok=True)
    for sheet in sheets:
        shutil.copyfile(sheet, upload_dir / sheet.name)

    with db._DB_LOCK:
        src = sqlite3.connect(str(new_db))
        dst = db._open_sqlite(db_path, vfs=vfs)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()

    return {
        "restored": True,
        "kind": kind,
        "competitions": counts["competitions"],
        "beers": counts["beers"],
        "entries": counts["entries"],
        "score_sheet_files": len(sheets),
        "previous_copy": safety_name,
    }
