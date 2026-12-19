"""Archived competitions: the automatic rule, archiving by hand, and the upgrade of old databases."""

from __future__ import annotations

import sqlite3
import tempfile
import unittest
from datetime import date
from pathlib import Path

try:
    from fastapi.testclient import TestClient

    from app import db
    from app.config import Settings
    from app.logic import competition_archive_state
    from app.main import create_app
except (ImportError, RuntimeError) as exc:
    raise unittest.SkipTest(f"API test dependencies missing: {exc}") from exc


TODAY = date(2027, 3, 1)


class TestCompetitionArchiveRule(unittest.TestCase):
    def test_rule(self) -> None:
        judged = {"status": "Judged", "judging_date": "2027-02-20", "shipping_deadline": "2027-02-01"}
        scored = [{"score": 38.0}, {"score": None, "category_place": "2nd"}]
        waiting = [{"score": 38.0}, {"score": None}]
        # Every result in: archived 14 days after judging, not before.
        self.assertFalse(competition_archive_state(judged, scored, date(2027, 3, 5))["archived"])
        self.assertEqual(competition_archive_state(judged, scored, date(2027, 3, 6))["archive_reason"], "results")
        # Results still missing: never archived on its own, however long ago judging was.
        self.assertFalse(competition_archive_state(judged, waiting, date(2028, 1, 1))["archived"])
        self.assertFalse(competition_archive_state(judged, [], date(2028, 1, 1))["archived"])
        # No judging date: counted from the shipping deadline.
        no_date = {"status": "Judged", "judging_date": "", "shipping_deadline": "2027-02-14"}
        self.assertEqual(competition_archive_state(no_date, scored, TODAY)["archive_reason"], "results")
        self.assertFalse(competition_archive_state(no_date, scored, date(2027, 2, 27))["archived"])
        # Not judged yet: never archived on its own, even with scores.
        self.assertFalse(competition_archive_state({**judged, "status": "Shipped"}, scored, TODAY)["archived"])
        # Set by hand wins over the rule both ways.
        self.assertTrue(competition_archive_state({"status": "Upcoming", "archive_mode": "archived"}, [], TODAY)["archived"])
        self.assertFalse(competition_archive_state({**judged, "archive_mode": "active"}, scored, date(2027, 4, 1))["archived"])


class TestCompetitionArchiveApi(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        settings = Settings(self.root / "data" / "hb.db", self.root / "uploads", 1, "America/Los_Angeles")
        client = TestClient(create_app(settings))
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)

    def _comp(self, comp_id: int) -> dict:
        return next(c for c in self.client.get("/api/competitions").json() if c["id"] == comp_id)

    def test_scored_comp_archives_and_can_be_unarchived(self) -> None:
        comp = self.client.post("/api/competitions", json={"name": "Cup", "shipping_deadline": "2027-02-12"}).json()
        # Judged long enough ago that a scored competition archives (judged on the deadline).
        past = {**comp, "shipping_deadline": "2020-02-12", "judging_date": "2020-03-01"}
        past = {k: past[k] for k in ("name", "organizer", "location", "website_url", "shipping_deadline",
                                     "judging_date", "prep_lead_days", "ship_lead_days", "manual_status", "notes")}
        res = self.client.put(f"/api/competitions/{comp['id']}", json=past)
        self.assertEqual(res.status_code, 200, res.text)
        entry = self.client.post("/api/entries", json={"competition_id": comp["id"], "beer_name": "Pils"}).json()
        self.assertFalse(self._comp(comp["id"])["archived"])
        self.client.patch(f"/api/competitions/{comp['id']}/status",
                          json={"manual_status": "judged", "apply_to_entries": True})
        # Judged long ago but no results yet: still shown.
        self.assertFalse(self._comp(comp["id"])["archived"])
        full = next(e for e in self.client.get("/api/entries").json() if e["id"] == entry["id"])
        res = self.client.put(f"/api/entries/{entry['id']}", json={
            "competition_id": comp["id"], "beer_id": full["beer_id"], "beer_name": "Pils",
            "entry_status": "Judged", "score": 41})
        self.assertIn(res.status_code, (200, 201), res.text)
        got = self._comp(comp["id"])
        self.assertTrue(got["archived"])
        self.assertEqual(got["archive_reason"], "results")

        res = self.client.put(f"/api/competitions/{comp['id']}/archive", json={"mode": "active"})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertFalse(res.json()["archived"])

        # Adding a beer hands a hand-archived competition back to the automatic rule.
        self.client.put(f"/api/competitions/{comp['id']}/archive", json={"mode": "archived"})
        self.assertTrue(self._comp(comp["id"])["archived"])
        self.client.post("/api/entries", json={"competition_id": comp["id"], "beer_name": "Stout"})
        got = self._comp(comp["id"])
        self.assertEqual(got["archive_mode"], "auto")
        # Back on the automatic rule, and the new beer has no result yet.
        self.assertFalse(got["archived"])

    def test_bad_mode_and_missing_comp(self) -> None:
        comp = self.client.post("/api/competitions", json={"name": "Cup", "shipping_deadline": "2027-02-12"}).json()
        self.assertEqual(self.client.put(f"/api/competitions/{comp['id']}/archive", json={"mode": "gone"}).status_code, 422)
        self.assertEqual(self.client.put("/api/competitions/999/archive", json={"mode": "archived"}).status_code, 404)

    def test_old_database_gets_the_column(self) -> None:
        path = self.root / "old.db"
        conn = sqlite3.connect(path)
        conn.execute("CREATE TABLE competitions (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, "
                     "organizer TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '', "
                     "website_url TEXT NOT NULL DEFAULT '', shipping_deadline TEXT NOT NULL, "
                     "judging_date TEXT NOT NULL DEFAULT '', prep_lead_days INTEGER NOT NULL DEFAULT 28, "
                     "ship_lead_days INTEGER NOT NULL DEFAULT 5, manual_status TEXT NOT NULL DEFAULT 'auto', "
                     "notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)")
        conn.execute("INSERT INTO competitions (name, shipping_deadline, created_at, updated_at) "
                     "VALUES ('Cup', '2027-02-12', 'x', 'x')")
        conn.commit()
        conn.close()
        db.init_db(path)
        with db.get_connection(path) as conn:
            self.assertEqual(db.fetch_all_competitions(conn)[0]["archive_mode"], "auto")


if __name__ == "__main__":
    unittest.main()
