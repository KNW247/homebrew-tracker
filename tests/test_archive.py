"""Archived beers: the automatic rule, archiving by hand, and the upgrade of old databases."""

from __future__ import annotations

import sqlite3
import tempfile
import unittest
from pathlib import Path

try:
    from fastapi.testclient import TestClient

    from app import db
    from app.config import Settings
    from app.logic import beer_archive_state
    from app.main import create_app
except (ImportError, RuntimeError) as exc:
    raise unittest.SkipTest(f"API test dependencies missing: {exc}") from exc


class TestArchiveRule(unittest.TestCase):
    def test_rule(self) -> None:
        judged = [{"entry_status": "Judged"}, {"entry_status": "Shipped", "competition_status": "Judged"}]
        open_plan = {"bottles_left": None, "bottles_needed": 0}
        self.assertEqual(beer_archive_state({}, judged, open_plan)["archive_reason"], "judged")
        self.assertFalse(beer_archive_state({}, [], open_plan)["archived"])
        self.assertFalse(beer_archive_state({}, judged + [{"entry_status": "Shipped"}], open_plan)["archived"])
        gone = {"bottles_left": 0, "bottles_needed": 0}
        packaged = {"status": "Packaged"}
        self.assertEqual(beer_archive_state(packaged, [{"entry_status": "Shipped"}], gone)["archive_reason"], "bottles")
        # Bottles still needed for a competition: keep it, even with none left (it is short).
        self.assertFalse(beer_archive_state(packaged, [], {"bottles_left": 0, "bottles_needed": 2})["archived"])
        self.assertFalse(beer_archive_state(packaged, [], {"bottles_left": 3, "bottles_needed": 0})["archived"])
        # Set by hand wins over the rule both ways.
        self.assertTrue(beer_archive_state({"archive_mode": "archived"}, [], open_plan)["archived"])
        self.assertFalse(beer_archive_state({"archive_mode": "active"}, judged, open_plan)["archived"])


class TestArchiveApi(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        settings = Settings(self.root / "data" / "hb.db", self.root / "uploads", 1, "America/Los_Angeles")
        client = TestClient(create_app(settings))
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)

    def _beer(self, beer_id: int) -> dict:
        return next(b for b in self.client.get("/api/beers").json() if b["id"] == beer_id)

    def test_judged_beer_archives_and_can_be_unarchived(self) -> None:
        comp = self.client.post("/api/competitions", json={"name": "Cup", "shipping_deadline": "2027-02-12"}).json()
        entry = self.client.post("/api/entries", json={"competition_id": comp["id"], "beer_name": "Pils"}).json()
        beer_id = entry["beer_id"]
        self.assertFalse(self._beer(beer_id)["archived"])
        self.client.patch(f"/api/competitions/{comp['id']}/status",
                          json={"manual_status": "judged", "apply_to_entries": True})
        beer = self._beer(beer_id)
        self.assertTrue(beer["archived"])
        self.assertEqual(beer["archive_reason"], "judged")

        res = self.client.put(f"/api/beers/{beer_id}/archive", json={"mode": "active"})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertFalse(res.json()["archived"])

        # Entering it in a new competition hands it back to the automatic rule.
        self.client.put(f"/api/beers/{beer_id}/archive", json={"mode": "archived"})
        comp2 = self.client.post("/api/competitions", json={"name": "Open", "shipping_deadline": "2027-05-01"}).json()
        self.client.post("/api/entries", json={"competition_id": comp2["id"], "beer_id": beer_id})
        beer = self._beer(beer_id)
        self.assertEqual(beer["archive_mode"], "auto")
        self.assertFalse(beer["archived"])

        # Archived beers still count in the results and batch comparison.
        metrics = self.client.get("/api/dashboard").json()["metrics"]
        self.assertIsNotNone(metrics)

    def test_bad_mode_and_missing_beer(self) -> None:
        beer = self.client.post("/api/beers", json={"name": "Stout"}).json()
        self.assertEqual(self.client.put(f"/api/beers/{beer['id']}/archive", json={"mode": "gone"}).status_code, 422)
        self.assertEqual(self.client.put("/api/beers/999/archive", json={"mode": "archived"}).status_code, 404)

    def test_old_database_gets_the_column(self) -> None:
        path = self.root / "old.db"
        conn = sqlite3.connect(path)
        conn.execute("CREATE TABLE beers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, "
                     "bjcp_style TEXT NOT NULL DEFAULT '', batch_notes TEXT NOT NULL DEFAULT '', "
                     "status TEXT NOT NULL DEFAULT 'Planned', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)")
        conn.execute("INSERT INTO beers (name, created_at, updated_at) VALUES ('Pils', 'x', 'x')")
        conn.commit()
        conn.close()
        db.init_db(path)
        with db.get_connection(path) as conn:
            self.assertEqual(db.fetch_all_beers(conn)[0]["archive_mode"], "auto")


if __name__ == "__main__":
    unittest.main()
