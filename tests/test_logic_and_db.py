"""Unit tests for date calculations, status badges, validation, and SQLite persistence."""

from __future__ import annotations

import tempfile
import unittest
from datetime import date
from pathlib import Path

from app import db
from app.config import Settings
from app.logic import compute_competition_fields, compute_summary, validate_and_detect_upload


class TestLogicAndDb(unittest.TestCase):
    def test_status_badge_transitions(self) -> None:
        base_comp = {
            "id": 1,
            "name": "Cascadia Brewers Cup",
            "shipping_deadline": "2026-05-30",
            "judging_date": "2026-06-13",
            "prep_lead_days": 28,
            "ship_lead_days": 5,
            "manual_status": "auto",
        }
        # prep_date = 2026-05-02, target_ship_date = 2026-05-25
        upcoming = compute_competition_fields(base_comp, [], date(2026, 4, 20))
        self.assertEqual(upcoming["prep_date"], "2026-05-02")
        self.assertEqual(upcoming["target_ship_date"], "2026-05-25")
        self.assertEqual(upcoming["status"], "Upcoming")
        self.assertEqual(upcoming["days_remaining"], 40)

        prep_soon = compute_competition_fields(base_comp, [], date(2026, 5, 2))
        self.assertEqual(prep_soon["status"], "Prep Soon")

        pack_ship = compute_competition_fields(base_comp, [], date(2026, 5, 25))
        self.assertEqual(pack_ship["status"], "Pack & Ship")

        overdue = compute_competition_fields(base_comp, [], date(2026, 5, 31))
        self.assertEqual(overdue["status"], "Overdue")
        self.assertEqual(overdue["days_remaining"], -1)

        shipped = compute_competition_fields(
            {**base_comp, "manual_status": "shipped"}, [], date(2026, 6, 1)
        )
        self.assertEqual(shipped["status"], "Shipped")

        judged_after_date = compute_competition_fields(
            {**base_comp, "manual_status": "shipped"}, [], date(2026, 6, 14)
        )
        self.assertEqual(judged_after_date["status"], "Judged")

        judged_by_entries = compute_competition_fields(
            base_comp,
            [{"entry_status": "Judged", "score": 41.5, "award": "1st"}],
            date(2026, 6, 10),
        )
        self.assertEqual(judged_by_entries["status"], "Judged")
        self.assertEqual(judged_by_entries["avg_score"], 41.5)
        self.assertEqual(judged_by_entries["award_count"], 1)

    def test_upload_validation(self) -> None:
        name, ext, mime = validate_and_detect_upload("../dir/my sheet.PDF", b"%PDF-1.7\n...")
        self.assertEqual(name, "my sheet.PDF")
        self.assertEqual(ext, ".pdf")
        self.assertEqual(mime, "application/pdf")

        name, ext, mime = validate_and_detect_upload("score.jpeg", b"\xff\xd8\xff\xe0...")
        self.assertEqual(ext, ".jpg")
        self.assertEqual(mime, "image/jpeg")

        name, ext, mime = validate_and_detect_upload("scan.png", b"\x89PNG\r\n\x1a\n...")
        self.assertEqual(ext, ".png")
        self.assertEqual(mime, "image/png")

        with self.assertRaises(ValueError):
            validate_and_detect_upload("fake.pdf", b"<html>not a pdf</html>")

        with self.assertRaises(ValueError):
            validate_and_detect_upload("malware.exe", b"MZ...")

    def test_sqlite_crud_cascade_and_backup(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            db_path = tmp_path / "homebrew.db"
            backup_path = tmp_path / "backup.db"
            db.init_db(db_path)

            with db.get_connection(db_path) as conn:
                comp_id = db.insert_competition(
                    conn,
                    {
                        "name": "Puget Sound Pro-Am",
                        "organizer": "PSBA",
                        "location": "Seattle, WA",
                        "website_url": "https://example.com",
                        "shipping_deadline": "2026-06-10",
                        "judging_date": "2026-06-20",
                        "prep_lead_days": 30,
                        "ship_lead_days": 5,
                        "delivery_method": "dropoff",
                        "manual_status": "auto",
                        "notes": "2 bottles 12oz",
                    },
                )
                entry_id = db.insert_entry(
                    conn,
                    {
                        "competition_id": comp_id,
                        "beer_name": "Cedar Creek Pils",
                        "bjcp_style": "5D - German Pils",
                        "batch_notes": "Batch #42",
                        "entry_status": "Judged",
                        "score": 43.0,
                        "award": "1st",
                        "judge_notes": "Crisp noble hop aroma",
                    },
                )
                sheet = db.insert_score_sheet(
                    conn,
                    entry_id=entry_id,
                    original_filename="cedar_pils.pdf",
                    stored_filename="abc123.pdf",
                    mime_type="application/pdf",
                    size_bytes=2048,
                )
                self.assertEqual(sheet["original_filename"], "cedar_pils.pdf")

                comps = db.fetch_all_competitions(conn)
                entries = db.fetch_all_entries(conn)
                sheets = db.fetch_all_score_sheets(conn)
                self.assertEqual(len(comps), 1)
                self.assertEqual(comps[0]["delivery_method"], "dropoff")
                self.assertEqual(len(entries), 1)
                self.assertEqual(len(sheets), 1)

            db.create_sqlite_backup(db_path, backup_path)
            self.assertTrue(backup_path.is_file())
            with db.get_connection(backup_path) as bconn:
                self.assertEqual(len(db.fetch_all_entries(bconn)), 1)

            with db.get_connection(db_path) as conn:
                deleted, files = db.delete_competition(conn, comp_id)
                self.assertTrue(deleted)
                self.assertEqual(files, ["abc123.pdf"])
                self.assertEqual(len(db.fetch_all_entries(conn)), 0)
                self.assertEqual(len(db.fetch_all_score_sheets(conn)), 0)

    def test_summary_calculations(self) -> None:
        comps = [{"status": "Prep Soon"}, {"status": "Judged"}]
        entries = [
            {"entry_status": "Judged", "score": 40.0, "award": "2nd", "score_sheets": [{}]},
            {"entry_status": "Judged", "score": 44.0, "award": "BOS", "score_sheets": []},
            {"entry_status": "Brewing", "score": None, "award": "None", "score_sheets": []},
        ]
        summary = compute_summary(comps, entries)
        self.assertEqual(summary["total_competitions"], 2)
        self.assertEqual(summary["total_entries"], 3)
        self.assertEqual(summary["scored_entries"], 2)
        self.assertEqual(summary["average_score"], 42.0)
        self.assertEqual(summary["highest_score"], 44.0)
        self.assertEqual(summary["total_awards"], 2)
        self.assertEqual(summary["award_counts"]["BOS"], 1)
        self.assertEqual(summary["score_sheet_count"], 1)

    def test_stale_dotfile_lock_is_cleared_on_startup(self) -> None:
        import sqlite3

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "hb.db"
            db.init_db(db_path)
            # Simulate a crash mid-write: the lock directory and a hot journal stay behind.
            crashed = sqlite3.connect(f"file:{db_path}?vfs=unix-dotfile", uri=True)
            crashed.execute("BEGIN IMMEDIATE")
            crashed.execute(
                "INSERT INTO competitions (name, shipping_deadline, created_at, updated_at) "
                "VALUES ('Half-written', '2026-07-01', 'x', 'x')"
            )
            lock_path = Path(tmp) / "hb.db.lock"
            self.assertTrue(lock_path.exists())

            db.init_db(db_path)  # app restart

            self.assertFalse(lock_path.exists())
            with db.get_connection(db_path) as conn:
                # The uncommitted insert was rolled back, not half-applied.
                self.assertEqual(db.fetch_all_competitions(conn), [])
            crashed.close()

    def test_bad_timezone_falls_back_instead_of_crashing(self) -> None:
        for tz in ("", "UTC0", "../etc", "Not/AZone"):
            settings = Settings(Path("x.db"), Path("u"), 1, tz)
            self.assertIsInstance(settings.today(), date)

    def test_delivery_method_migration_on_legacy_db(self) -> None:
        import sqlite3

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "legacy.db"
            conn = sqlite3.connect(str(db_path))
            conn.execute(
                """
                CREATE TABLE competitions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    organizer TEXT NOT NULL DEFAULT '',
                    location TEXT NOT NULL DEFAULT '',
                    website_url TEXT NOT NULL DEFAULT '',
                    shipping_deadline TEXT NOT NULL,
                    judging_date TEXT NOT NULL DEFAULT '',
                    prep_lead_days INTEGER NOT NULL DEFAULT 28,
                    ship_lead_days INTEGER NOT NULL DEFAULT 5,
                    manual_status TEXT NOT NULL DEFAULT 'auto',
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            conn.execute(
                """
                INSERT INTO competitions (name, shipping_deadline, created_at, updated_at)
                VALUES ('Legacy Comp', '2026-07-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')
                """
            )
            conn.commit()
            conn.close()

            db.init_db(db_path)
            with db.get_connection(db_path) as dconn:
                comps = db.fetch_all_competitions(dconn)
                self.assertEqual(len(comps), 1)
                self.assertEqual(comps[0]["delivery_method"], "mail")

    def test_duplicate_entries_migrate_to_shared_beers(self) -> None:
        import sqlite3

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "legacy.db"
            conn = sqlite3.connect(str(db_path))
            conn.executescript(
                """
                CREATE TABLE competitions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
                    shipping_deadline TEXT NOT NULL, created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL);
                CREATE TABLE entries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
                    beer_name TEXT NOT NULL, bjcp_style TEXT NOT NULL DEFAULT '',
                    batch_notes TEXT NOT NULL DEFAULT '',
                    entry_status TEXT NOT NULL DEFAULT 'Planned', score REAL,
                    award TEXT NOT NULL DEFAULT 'None', judge_notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
                INSERT INTO competitions VALUES (1, 'A', '2027-01-15', 'x', 'x'), (2, 'B', '2027-01-21', 'x', 'x');
                INSERT INTO entries (competition_id, beer_name, bjcp_style, batch_notes, score, created_at, updated_at) VALUES
                    (1, 'Kolsch', '5B - Kölsch', 'Batch 225', 38, 'x', 'x'),
                    (2, 'kolsch ', '5B - Kölsch', 'Batch 225', NULL, 'x', 'x'),
                    (1, 'Krampus', '9A - Doppelbock', 'Batch 232', NULL, 'x', 'x'),
                    (2, 'Krampus', '9A - Doppelbock', 'Batch 240', NULL, 'x', 'x');
                """
            )
            conn.commit()
            conn.close()

            db.init_db(db_path)
            db.init_db(db_path)  # a second start changes nothing
            with db.get_connection(db_path) as dconn:
                beers = db.fetch_all_beers(dconn)
                entries = db.fetch_all_entries(dconn)
            self.assertEqual([b["name"] for b in beers], ["Kolsch", "Krampus", "Krampus"])
            self.assertEqual(len(entries), 4)
            by_id = {e["id"]: e for e in entries}
            self.assertEqual(by_id[1]["beer_id"], by_id[2]["beer_id"])
            self.assertNotEqual(by_id[3]["beer_id"], by_id[4]["beer_id"])  # different batches
            self.assertEqual(by_id[1]["score"], 38)
            self.assertIsNone(by_id[2]["score"])


    def test_brewing_status_migrates_to_beers(self) -> None:
        import sqlite3

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "pre-status.db"
            db.init_db(db_path)
            conn = sqlite3.connect(str(db_path))
            # Drop beers.status to look like a database from before this change.
            conn.executescript(
                """
                ALTER TABLE beers DROP COLUMN status;
                INSERT INTO competitions (id, name, shipping_deadline, created_at, updated_at)
                    VALUES (1, 'A', '2027-01-15', 'x', 'x'), (2, 'B', '2027-01-21', 'x', 'x'),
                           (3, 'C', '2027-02-01', 'x', 'x');
                INSERT INTO beers (id, name, created_at, updated_at) VALUES
                    (1, 'Spezzy', 'x', 'x'), (2, 'Kolsch', 'x', 'x'), (3, 'Idle', 'x', 'x');
                INSERT INTO entries (competition_id, beer_id, beer_name, entry_status, created_at, updated_at) VALUES
                    (1, 1, 'Spezzy', 'Planned', 'x', 'x'),
                    (2, 1, 'Spezzy', 'Conditioning', 'x', 'x'),
                    (1, 2, 'Kolsch', 'Brewing', 'x', 'x'),
                    (2, 2, 'Kolsch', 'Judged', 'x', 'x'),
                    (3, 2, 'Kolsch', 'Planned', 'x', 'x');
                """
            )
            conn.commit()
            conn.close()

            db.init_db(db_path)
            db.init_db(db_path)  # a second start changes nothing
            with db.get_connection(db_path) as dconn:
                beers = {b["id"]: b["status"] for b in db.fetch_all_beers(dconn)}
                entries = [(e["beer_id"], e["competition_id"], e["entry_status"])
                           for e in db.fetch_all_entries(dconn)]
            self.assertEqual(beers, {1: "Conditioning", 2: "Packaged", 3: "Planned"})
            self.assertEqual(
                sorted(entries),
                [(1, 1, "Conditioning"), (1, 2, "Conditioning"),
                 (2, 1, "Packaged"), (2, 2, "Judged"), (2, 3, "Packaged")],
            )

if __name__ == "__main__":
    unittest.main()
