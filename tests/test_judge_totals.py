"""Judge score sheets kept as one total per judge, without the section breakdown."""

from __future__ import annotations

import sqlite3
import tempfile
import unittest
from pathlib import Path

try:
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app
except (ImportError, RuntimeError) as exc:
    raise unittest.SkipTest(f"API test dependencies missing: {exc}") from exc

from app import db
from app.logic import judge_sheet_total


class TestJudgeSheetTotal(unittest.TestCase):
    def test_total_alone(self) -> None:
        self.assertEqual(judge_sheet_total({"total": 40}), 40.0)

    def test_sections_decide_when_present(self) -> None:
        sheet = {"aroma": 9, "appearance": 3, "flavor": 15, "mouthfeel": 4, "overall": 9, "total": 12}
        self.assertEqual(judge_sheet_total(sheet), 40.0)

    def test_nothing_entered(self) -> None:
        self.assertIsNone(judge_sheet_total({}))
        self.assertIsNone(judge_sheet_total({"total": None}))


class TestJudgeTotalsApi(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        settings = Settings(self.root / "data" / "hb.db", self.root / "uploads", 1, "America/Los_Angeles")
        client = TestClient(create_app(settings))
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        comp = self.client.post("/api/competitions", json={
            "name": "Mayfaire", "shipping_deadline": "2030-04-01", "judging_date": "2030-04-13",
        }).json()
        self.comp_id = comp["id"]

    def _entry(self, judges: list[dict]) -> dict:
        res = self.client.post("/api/entries", json={
            "competition_id": self.comp_id, "beer_name": "Knight Takes Queen", "bjcp_style": "3A Czech Pale Lager",
            "score": 38, "judge_scores": judges,
        })
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()

    def _dashboard_entry(self, entry_id: int) -> dict:
        entries = self.client.get("/api/dashboard").json()["entries"]
        return next(e for e in entries if e["id"] == entry_id)

    def test_totals_saved_and_averaged(self) -> None:
        entry = self._entry([{"judge_name": "", "total": 36}, {"judge_name": "Tiffany", "total": "40"}])
        got = self._dashboard_entry(entry["id"])
        self.assertEqual([j["total"] for j in got["judge_scores"]], [36.0, 40.0])
        self.assertEqual(got["judge_avg"], 38.0)
        self.assertEqual(got["score"], 38.0)  # the consensus score is untouched

    def test_blank_total_is_none(self) -> None:
        entry = self._entry([{"total": ""}])
        self.assertIsNone(self._dashboard_entry(entry["id"])["judge_scores"][0]["total"])

    def test_total_out_of_range_rejected(self) -> None:
        res = self.client.post("/api/entries", json={
            "competition_id": self.comp_id, "beer_name": "X", "judge_scores": [{"total": 51}],
        })
        self.assertEqual(res.status_code, 422)

    def test_update_replaces_totals(self) -> None:
        entry = self._entry([{"total": 30}])
        body = {k: entry[k] for k in ("competition_id", "beer_id", "score", "judge_notes", "entry_status")}
        res = self.client.put(f"/api/entries/{entry['id']}", json={**body, "judge_scores": [{"total": 41}, {"total": 39}]})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual([j["total"] for j in self._dashboard_entry(entry["id"])["judge_scores"]], [41.0, 39.0])

    def test_csv_export_lists_totals(self) -> None:
        self._entry([{"total": 36}, {"total": 40}])
        csv_text = self.client.get("/api/export/csv").text
        self.assertIn("Judge: 36; Judge: 40", csv_text)


class TestTotalColumnAdded(unittest.TestCase):
    def test_older_database_gets_the_column(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "old.db"
            conn = sqlite3.connect(path)
            # The base schema has no total column; it is only ever added by _add_missing_columns.
            conn.executescript(db.SCHEMA_SQL)
            conn.execute("INSERT INTO judge_scores (entry_id, aroma, created_at) VALUES (1, 9, 'x')")
            conn.row_factory = sqlite3.Row
            db._add_missing_columns(conn)
            row = dict(conn.execute("SELECT * FROM judge_scores").fetchone())
            self.assertIn("total", row)
            self.assertIsNone(row["total"])
            self.assertEqual(row["aroma"], 9)
            conn.close()


if __name__ == "__main__":
    unittest.main()
