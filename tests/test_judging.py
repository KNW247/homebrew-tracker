"""Judging: competitions the brewer judges at, with or without entering beers."""

from __future__ import annotations

import tempfile
import unittest
from datetime import date
from pathlib import Path

try:
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app
except (ImportError, RuntimeError) as exc:
    raise unittest.SkipTest(f"API test dependencies missing: {exc}") from exc

from app.logic import competition_archive_state, compute_competition_fields

TODAY = date(2027, 2, 1)


class TestJudgingApi(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        settings = Settings(root / "data" / "hb.db", root / "uploads", 1, "America/Los_Angeles")
        client = TestClient(create_app(settings))
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)

    def test_judging_only_needs_no_shipping_deadline(self) -> None:
        res = self.client.post("/api/competitions", json={
            "name": "Judge Cup", "judging_only": True, "my_judging_dates": ["2030-03-07", "2030-03-06", "2030-03-06"],
        })
        self.assertEqual(res.status_code, 201, res.text)
        comp = res.json()
        self.assertTrue(comp["judging"])
        self.assertTrue(comp["judging_only"])
        self.assertEqual(comp["shipping_deadline"], "2030-03-06")
        self.assertEqual(comp["my_judging_days"], ["2030-03-06", "2030-03-07"])
        self.assertEqual(comp["status"], "Upcoming")
        self.assertFalse(comp["needs_followup"])

    def test_judging_only_needs_a_day(self) -> None:
        res = self.client.post("/api/competitions", json={"name": "No days", "judging_only": True})
        self.assertEqual(res.status_code, 422)
        self.assertIn("judging day", res.text)

    def test_entering_still_needs_a_deadline(self) -> None:
        res = self.client.post("/api/competitions", json={"name": "Entered", "judging": True})
        self.assertEqual(res.status_code, 422)

    def test_bad_judging_day_is_rejected(self) -> None:
        res = self.client.post("/api/competitions", json={
            "name": "Bad", "shipping_deadline": "2030-01-01", "judging": True, "my_judging_dates": "2030-02-30",
        })
        self.assertEqual(res.status_code, 422)

    def test_days_kept_only_while_judging(self) -> None:
        body = {"name": "Both", "shipping_deadline": "2030-01-10", "judging": True,
                "my_judging_dates": "2030-02-01, 2030-02-02"}
        comp = self.client.post("/api/competitions", json=body).json()
        self.assertEqual(comp["my_judging_days"], ["2030-02-01", "2030-02-02"])
        updated = self.client.put(f"/api/competitions/{comp['id']}", json={**body, "judging": False}).json()
        self.assertFalse(updated["judging"])
        self.assertEqual(updated["my_judging_days"], [])

    def test_judge_only_comps_stay_out_of_competition_counts(self) -> None:
        self.client.post("/api/competitions", json={"name": "Entered", "shipping_deadline": "2030-01-10"})
        self.client.post("/api/competitions", json={
            "name": "Judge", "judging_only": True, "my_judging_dates": ["2030-03-06"]})
        summary = self.client.get("/api/dashboard").json()["summary"]
        self.assertEqual(summary["total_competitions"], 1)
        self.assertEqual(summary["judging_upcoming"], 1)

    def test_old_clients_still_work(self) -> None:
        res = self.client.post("/api/competitions", json={"name": "Old", "shipping_deadline": "2030-01-10"})
        self.assertEqual(res.status_code, 201)
        self.assertFalse(res.json()["judging"])
        self.assertEqual(res.json()["my_judging_days"], [])


class TestJudgingLogic(unittest.TestCase):
    def comp(self, **extra):
        base = {"id": 1, "name": "X", "shipping_deadline": "2027-01-10", "judging_date": "", "prep_lead_days": 28,
                "ship_lead_days": 5, "manual_status": "auto", "entered": 0, "paid": 0, "judging": 1,
                "judging_only": 1, "my_judging_dates": "2027-02-06,2027-02-07", "archive_mode": "auto"}
        return {**base, **extra}

    def test_upcoming_until_last_day(self) -> None:
        for today, status in ((date(2027, 2, 7), "Upcoming"), (date(2027, 2, 8), "Judged")):
            with self.subTest(today=today):
                self.assertEqual(compute_competition_fields(self.comp(), [], today)["status"], status)

    def test_next_judging_day(self) -> None:
        fields = compute_competition_fields(self.comp(), [], date(2027, 2, 7))
        self.assertEqual(fields["next_judging_day"], "2027-02-07")
        self.assertEqual(fields["days_to_next_judging"], 0)
        self.assertIsNone(compute_competition_fields(self.comp(), [], date(2027, 2, 8))["next_judging_day"])

    def test_judge_only_archives_two_weeks_after_last_day(self) -> None:
        for today, archived in ((date(2027, 2, 20), False), (date(2027, 2, 21), True)):
            with self.subTest(today=today):
                comp = compute_competition_fields(self.comp(), [], today)
                self.assertEqual(competition_archive_state(comp, [], today)["archived"], archived)

    def test_entered_comp_keeps_its_shipping_status(self) -> None:
        comp = self.comp(judging_only=0, shipping_deadline="2027-01-31")
        self.assertEqual(compute_competition_fields(comp, [], date(2027, 2, 1))["status"], "Overdue")


if __name__ == "__main__":
    unittest.main()
