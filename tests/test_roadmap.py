"""Tests for entered/paid, costs, bottles, brew-by dates, follow-ups, places, judge sheets,
metrics, batch comparison, the brewer profile, the calendar feed and the user guide."""

from __future__ import annotations

import sqlite3
import tempfile
import unittest
from datetime import date
from pathlib import Path

from app import db
from app.calendar_feed import build_calendar
from app.guide import markdown_to_html, render_guide
from app.importer import parse_bap_competition
from app.logic import (
    compute_batch_groups,
    compute_beer_plan,
    compute_competition_fields,
    compute_metrics,
    compute_summary,
    style_ready_days,
)

COMP = {
    "id": 1,
    "name": "Cup",
    "shipping_deadline": "2027-03-01",
    "judging_date": "2027-03-20",
    "prep_lead_days": 28,
    "ship_lead_days": 5,
    "manual_status": "auto",
}


class TestLogic(unittest.TestCase):
    def test_style_ready_days(self) -> None:
        self.assertEqual(style_ready_days("5D - German Pils"), 42)
        self.assertEqual(style_ready_days("21A - American IPA"), 21)
        self.assertEqual(style_ready_days("21C - Hazy IPA"), 14)
        self.assertEqual(style_ready_days("22C - American Barleywine"), 120)
        self.assertEqual(style_ready_days("27 - Historical Beer: Gose"), 35)
        self.assertEqual(style_ready_days(""), 35)
        self.assertEqual(style_ready_days("My own thing"), 35)

    def test_followup_after_judging(self) -> None:
        overdue = compute_competition_fields(COMP, [], date(2027, 3, 5))
        self.assertEqual(overdue["status"], "Overdue")
        self.assertFalse(overdue["needs_followup"])
        past = compute_competition_fields(COMP, [], date(2027, 3, 21))
        self.assertTrue(past["needs_followup"])
        no_judging = {**COMP, "judging_date": ""}
        self.assertFalse(compute_competition_fields(no_judging, [], date(2027, 3, 15))["needs_followup"])
        self.assertTrue(compute_competition_fields(no_judging, [], date(2027, 3, 16))["needs_followup"])
        shipped = compute_competition_fields({**COMP, "manual_status": "shipped"}, [], date(2027, 3, 21))
        self.assertFalse(shipped["needs_followup"])

    def test_fee_and_bottle_totals(self) -> None:
        comp = {**COMP, "entry_fee": 12.5, "bottles_per_entry": 2, "entered": 1, "paid": 0}
        entries = [{"entry_status": "Planned"}, {"entry_status": "Planned"}]
        out = compute_competition_fields(comp, entries, date(2027, 1, 1))
        self.assertEqual(out["fees_total"], 25.0)
        self.assertEqual(out["bottles_total"], 4)
        self.assertIs(out["entered"], True)
        self.assertIs(out["paid"], False)

    def test_beer_plan(self) -> None:
        today = date(2027, 1, 1)
        c1 = compute_competition_fields({**COMP, "bottles_per_entry": 2}, [], today)  # ship by 02-24
        c2 = compute_competition_fields(
            {**COMP, "id": 2, "shipping_deadline": "2027-02-01", "judging_date": "",
             "bottles_per_entry": 3}, [], today)  # ship by 01-27
        comps = {1: c1, 2: c2}
        beer = {"id": 1, "bjcp_style": "21A - American IPA", "status": "Planned", "bottles_packaged": None}
        entries = [{"competition_id": 1, "entry_status": "Planned"},
                   {"competition_id": 2, "entry_status": "Planned"}]
        plan = compute_beer_plan(beer, entries, comps, today)
        self.assertEqual(plan["ready_days_effective"], 21)
        self.assertEqual(plan["brew_by"], "2027-01-06")  # 01-27 less 21 days
        self.assertFalse(plan["brew_late"])
        self.assertEqual(plan["bottles_needed"], 5)
        self.assertIsNone(plan["bottles_left"])

        late = compute_beer_plan(beer, entries, comps, date(2027, 1, 7))
        self.assertTrue(late["brew_late"])
        brewing = compute_beer_plan({**beer, "status": "Brewing"}, entries, comps, date(2027, 1, 7))
        self.assertFalse(brewing["brew_late"])

        packaged = {**beer, "status": "Packaged", "bottles_packaged": 4, "ready_days": 10}
        shipped = [{"competition_id": 1, "entry_status": "Planned"},
                   {"competition_id": 2, "entry_status": "Shipped"}]
        plan = compute_beer_plan(packaged, shipped, comps, today)
        self.assertEqual(plan["bottles_used"], 3)
        self.assertEqual(plan["bottles_left"], 1)
        self.assertEqual(plan["bottles_reserved"], 2)
        self.assertEqual(plan["bottles_free"], -1)
        self.assertTrue(plan["bottles_short"])
        # A competition marked shipped counts its bottles as sent even if the entry isn't.
        sent = {1: {**c1, "status": "Shipped"}, 2: c2}
        sent_plan = compute_beer_plan({**packaged, "bottles_packaged": 10}, shipped, sent, today)
        self.assertEqual(
            (sent_plan["bottles_left"], sent_plan["bottles_reserved"], sent_plan["bottles_free"]), (5, 0, 5))
        self.assertEqual(plan["brew_by"], "2027-02-14")
        self.assertFalse(plan["ready_days_is_estimate"])

    def test_summary_counts_places(self) -> None:
        entries = [
            {"entry_status": "Judged", "score": 44, "category_place": "1st", "bos_place": "2nd"},
            {"entry_status": "Judged", "score": 35, "category_place": "HM 2nd", "bos_place": "None"},
            {"entry_status": "Judged", "score": 30, "category_place": "None", "bos_place": "None"},
        ]
        s = compute_summary([], entries)
        self.assertEqual(s["award_counts"]["BOS"], 1)
        self.assertEqual(s["award_counts"]["1st"], 1)
        self.assertEqual(s["award_counts"]["HM"], 1)
        self.assertEqual(s["total_awards"], 2)
        self.assertEqual(s["total_medals"], 1)

    def test_metrics(self) -> None:
        today = date(2027, 4, 1)
        c1 = compute_competition_fields({**COMP, "entry_fee": 10, "shipping_cost": 30, "entered": 1}, [], today)
        c2 = compute_competition_fields({**COMP, "id": 2, "name": "Open", "entry_fee": 99}, [], today)
        entries = [
            {"id": 1, "competition_id": 1, "beer_id": 1, "beer_name": "Pils", "bjcp_style": "5D - German Pils",
             "entry_status": "Judged", "score": 42.0, "category_place": "1st", "bos_place": "None",
             "judge_scores": [{"aroma": 10, "appearance": 3, "flavor": 17, "mouthfeel": 4, "overall": 8}]},
            {"id": 2, "competition_id": 1, "beer_id": 2, "beer_name": "IPA", "bjcp_style": "21A - American IPA",
             "entry_status": "Judged", "score": 33.0, "category_place": "HM", "bos_place": "None",
             "judge_scores": []},
            {"id": 3, "competition_id": 2, "beer_id": 2, "beer_name": "IPA", "bjcp_style": "21A - American IPA",
             "entry_status": "Planned", "score": None, "category_place": "None", "bos_place": "None",
             "judge_scores": []},
        ]
        m = compute_metrics([c1, c2], entries, [])
        self.assertEqual(m["judged_entries"], 2)
        self.assertEqual(m["medals"], 1)
        self.assertEqual(m["placings"], 2)
        self.assertEqual(m["medal_rate"], 0.5)
        self.assertEqual(m["fees_total"], 20.0)  # comp 2 isn't entered, paid or shipped
        self.assertEqual(m["shipping_total"], 30.0)
        self.assertEqual(m["cost_per_medal"], 50.0)
        self.assertEqual(m["by_beer"][0]["name"], "Pils")
        self.assertEqual([t["score"] for t in m["score_trend"]], [42.0, 33.0])  # same date: by entry
        self.assertEqual(m["section_averages"]["flavor"]["avg"], 17.0)

    def test_batch_groups(self) -> None:
        beers = [
            {"id": 1, "name": "House Pils", "batch_number": "12"},
            {"id": 2, "name": "house  pils", "batch_number": "15"},
            {"id": 3, "name": "Stout", "batch_number": ""},
        ]
        groups = compute_batch_groups(beers)
        self.assertEqual(len(groups), 1)
        self.assertEqual([b["beer_id"] for b in groups[0]["batches"]], [1, 2])
        self.assertEqual(groups[0]["recipe"], "House Pils")


class TestMigration(unittest.TestCase):
    def test_old_awards_split_and_new_columns_added(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "hb.db"
            conn = sqlite3.connect(path)
            conn.executescript(
                """
                CREATE TABLE competitions (id INTEGER PRIMARY KEY, name TEXT NOT NULL,
                    organizer TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '',
                    website_url TEXT NOT NULL DEFAULT '', shipping_deadline TEXT NOT NULL,
                    judging_date TEXT NOT NULL DEFAULT '', prep_lead_days INTEGER NOT NULL DEFAULT 28,
                    ship_lead_days INTEGER NOT NULL DEFAULT 5, delivery_method TEXT NOT NULL DEFAULT 'mail',
                    manual_status TEXT NOT NULL DEFAULT 'auto', notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
                CREATE TABLE beers (id INTEGER PRIMARY KEY, name TEXT NOT NULL,
                    bjcp_style TEXT NOT NULL DEFAULT '', batch_notes TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'Planned', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
                CREATE TABLE entries (id INTEGER PRIMARY KEY, competition_id INTEGER NOT NULL,
                    beer_id INTEGER, beer_name TEXT NOT NULL, bjcp_style TEXT NOT NULL DEFAULT '',
                    batch_notes TEXT NOT NULL DEFAULT '', entry_status TEXT NOT NULL DEFAULT 'Planned',
                    score REAL, award TEXT NOT NULL DEFAULT 'None', judge_notes TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
                INSERT INTO competitions VALUES (1, 'Cup', '', '', '', '2026-01-01', '', 28, 5, 'mail',
                    'auto', 'keep me', 'x', 'x');
                INSERT INTO beers VALUES (1, 'Pils', '', 'Batch 225, Wyeast 2124', 'Packaged', 'x', 'x');
                INSERT INTO beers VALUES (2, 'Ale', '', 'batch #7', 'Planned', 'x', 'x');
                INSERT INTO beers VALUES (3, 'Ale 2', '', 'Batch 7 again', 'Planned', 'x', 'x');
                INSERT INTO beers VALUES (4, 'Stout', '', 'no number', 'Planned', 'x', 'x');
                INSERT INTO entries VALUES (1, 1, 1, 'Pils', '', '', 'Judged', 44, 'BOS', '', 'x', 'x');
                INSERT INTO entries VALUES (2, 1, 1, 'Pils', '', '', 'Judged', 38, '2nd', '', 'x', 'x');
                INSERT INTO entries VALUES (3, 1, 1, 'Pils', '', '', 'Judged', 30, 'None', '', 'x', 'x');
                """
            )
            conn.commit()
            conn.close()
            db.init_db(path, vfs="")
            db.init_db(path, vfs="")  # a second start changes nothing
            with db.get_connection(path, vfs="") as conn:
                rows = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM entries")}
                comp = db.fetch_competition(conn, 1)
                beer = db.fetch_beer(conn, 1)
            self.assertEqual((rows[1]["category_place"], rows[1]["bos_place"]), ("1st", "1st"))
            self.assertEqual((rows[2]["category_place"], rows[2]["bos_place"]), ("2nd", "None"))
            self.assertEqual((rows[3]["category_place"], rows[3]["bos_place"]), ("None", "None"))
            self.assertEqual(rows[1]["award"], "BOS")
            self.assertEqual(comp["notes"], "keep me")
            self.assertEqual(comp["entered"], 0)
            self.assertIsNone(comp["entry_fee"])
            self.assertEqual(beer["batch_number"], "225")
            self.assertEqual(beer["batch_notes"], "Batch 225, Wyeast 2124")
            with db.get_connection(path, vfs="") as conn:
                numbers = [r[0] for r in conn.execute("SELECT batch_number FROM beers ORDER BY id")]
            self.assertEqual(numbers, ["225", "", "", ""])  # 7 is on two beers, so neither gets it
            self.assertIsNone(beer["bottles_packaged"])


class TestCalendarAndGuide(unittest.TestCase):
    def test_ics_feed(self) -> None:
        comp = compute_competition_fields(
            {**COMP, "name": "Big, Cup; Fest", "website_url": "https://example.com", "location": "Here"},
            [], date(2027, 1, 1))
        beer = {"id": 7, "name": "Pils", "status": "Planned", "brew_by": "2027-01-10",
                "bjcp_style": "5D - German Pils", "ready_days_effective": 42}
        ics = build_calendar([comp], [beer])
        self.assertTrue(ics.startswith("BEGIN:VCALENDAR\r\n"))
        self.assertTrue(ics.endswith("END:VCALENDAR\r\n"))
        self.assertIn("UID:comp-1-deadline@homebrew-tracker", ics)
        self.assertIn("DTSTART;VALUE=DATE:20270301", ics)
        self.assertIn("DTEND;VALUE=DATE:20270302", ics)
        self.assertIn("SUMMARY:Shipping deadline: Big\\, Cup\\; Fest", ics)
        self.assertIn("UID:beer-7-brew@homebrew-tracker", ics)
        for line in ics.split("\r\n"):
            self.assertLessEqual(len(line.encode("utf-8")), 75)

    def test_shipped_comp_keeps_only_judging(self) -> None:
        comp = compute_competition_fields({**COMP, "manual_status": "shipped"}, [], date(2027, 3, 5))
        ics = build_calendar([comp], [])
        self.assertNotIn("comp-1-deadline", ics)
        self.assertIn("comp-1-judging", ics)

    def test_markdown(self) -> None:
        out = markdown_to_html("# Title\n\nSome **bold** and `code` <b>.\n\n- one\n- [two](https://x.y)\n\n1. a\n")
        self.assertIn('<h1 id="title">Title</h1>', out)
        self.assertIn("<strong>bold</strong>", out)
        self.assertIn("&lt;b&gt;", out)
        self.assertIn('<a href="https://x.y" target="_blank" rel="noopener noreferrer">two</a>', out)
        self.assertIn("<ol>", out)
        self.assertNotIn("javascript", markdown_to_html("[x](javascript:alert(1))"))

    def test_guide_renders(self) -> None:
        page = render_guide()
        self.assertIn("How to Use the Homebrew Competition Tracker", page)
        self.assertIn("Back to the tracker", page)


class TestImporterFields(unittest.TestCase):
    def test_bap_fee_and_bottles(self) -> None:
        out = parse_bap_competition(
            {"competition": {"name": "X", "numberOfBottles": "2",
                             "prices": [{"default": True, "registrationPrice": "12.50", "currency": "USD"}]}},
            "https://beerawardsplatform.com/x")
        self.assertEqual(out["entry_fee"], 12.5)
        self.assertEqual(out["bottles_per_entry"], 2)


try:
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app
except (ImportError, RuntimeError):  # pragma: no cover
    TestClient = None  # type: ignore[assignment]


@unittest.skipIf(TestClient is None, "API test dependencies missing")
class TestRoadmapApi(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        settings = Settings(root / "data" / "hb.db", root / "uploads", 1, "America/Los_Angeles", "")
        client = TestClient(create_app(settings))
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)

    def _comp(self, **extra):
        res = self.client.post("/api/competitions", json={"name": "Cup", "shipping_deadline": "2030-02-12", **extra})
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()

    def test_competition_fields_and_flags(self) -> None:
        comp = self._comp(entry_fee="12", bottles_per_entry=2, shipping_cost="", entered=True)
        self.assertEqual(comp["entry_fee"], 12.0)
        self.assertEqual(comp["bottles_per_entry"], 2)
        self.assertIsNone(comp["shipping_cost"])
        self.assertIs(comp["entered"], True)
        res = self.client.patch(f"/api/competitions/{comp['id']}/flags", json={"paid": True})
        self.assertEqual(res.status_code, 200)
        self.assertIs(res.json()["paid"], True)
        self.assertIs(res.json()["entered"], True)
        self.assertEqual(self.client.patch("/api/competitions/999/flags", json={"paid": True}).status_code, 404)

    def test_beer_extras_and_batch_number_unique(self) -> None:
        b1 = self.client.post("/api/beers", json={"name": "Pils", "batch_number": "12",
                                                  "bottles_packaged": 10, "ready_days": ""}).json()
        self.assertEqual(b1["batch_number"], "12")
        self.assertIsNone(b1["ready_days"])
        dup = self.client.post("/api/beers", json={"name": "Pils 2", "batch_number": "12"})
        self.assertEqual(dup.status_code, 409)
        blank = [self.client.post("/api/beers", json={"name": f"B{i}"}).status_code for i in range(2)]
        self.assertEqual(blank, [201, 201])
        # An update without the new fields keeps them.
        res = self.client.put(f"/api/beers/{b1['id']}", json={"name": "Pils", "bjcp_style": "5D - German Pils"})
        self.assertEqual(res.json()["batch_number"], "12")
        self.assertEqual(res.json()["bottles_packaged"], 10)
        self.assertEqual(res.json()["ready_days_effective"], 42)

    def test_entry_places_and_judge_scores(self) -> None:
        comp = self._comp()
        res = self.client.post("/api/entries", json={
            "competition_id": comp["id"], "beer_name": "Pils", "score": 41,
            "category_place": "1st", "bos_place": "HM 2nd",
            "judge_scores": [{"judge_name": "A", "aroma": 10, "appearance": 3, "flavor": 17, "mouthfeel": 4,
                              "overall": 8},
                             {"judge_name": "B", "aroma": "", "flavor": 16}],
        })
        self.assertEqual(res.status_code, 201, res.text)
        entry_id = res.json()["id"]
        entry = next(e for e in self.client.get("/api/entries").json() if e["id"] == entry_id)
        self.assertEqual(entry["category_place"], "1st")
        self.assertEqual(entry["bos_place"], "HM 2nd")
        self.assertEqual(entry["award"], "BOS")
        self.assertEqual([j["total"] for j in entry["judge_scores"]], [42.0, 16.0])
        self.assertEqual(entry["judge_avg"], 29.0)
        bad = self.client.post("/api/entries", json={"competition_id": comp["id"], "beer_name": "X",
                                                     "judge_scores": [{"aroma": 13}]})
        self.assertEqual(bad.status_code, 422)
        # Older client: award only, no judge_scores, so the sheets stay.
        put = self.client.put(f"/api/entries/{entry_id}", json={
            "competition_id": comp["id"], "beer_id": entry["beer_id"], "score": 41, "award": "2nd",
            "judge_notes": ""})
        self.assertEqual(put.status_code, 200, put.text)
        self.assertEqual((put.json()["category_place"], put.json()["bos_place"]), ("2nd", "None"))
        self.assertEqual(len(put.json()["judge_scores"]), 2)

    def test_delete_beer_in_competition_and_delete_all(self) -> None:
        comp = self._comp()
        entry = self.client.post("/api/entries", json={"competition_id": comp["id"], "beer_name": "Pils"}).json()
        beer_id = entry["beer_id"]
        self.assertEqual(self.client.delete(f"/api/beers/{beer_id}").status_code, 409)
        res = self.client.delete(f"/api/beers/{beer_id}?force=1")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["removed_entries"], 1)
        self.assertEqual(self.client.get("/api/entries").json(), [])
        for name in ("A", "B"):
            self.client.post("/api/entries", json={"competition_id": comp["id"], "beer_name": name})
        res = self.client.delete("/api/beers").json()
        self.assertEqual((res["deleted_beers"], res["removed_entries"]), (2, 2))
        self.assertEqual(self.client.get("/api/beers").json(), [])
        self.assertEqual(len(self.client.get("/api/competitions").json()), 1)

    def test_profile_metrics_calendar_guide(self) -> None:
        self.assertEqual(self.client.get("/api/profile").json()["name"], "")
        res = self.client.put("/api/profile", json={"name": " Pat ", "aha_number": "123", "address": "1 Main"})
        self.assertEqual(res.json()["name"], "Pat")
        self.assertEqual(self.client.get("/api/profile").json()["aha_number"], "123")
        self.assertIn("medals", self.client.get("/api/metrics").json())
        self._comp()
        ics = self.client.get("/api/calendar.ics")
        self.assertEqual(ics.status_code, 200)
        self.assertTrue(ics.headers["content-type"].startswith("text/calendar"))
        self.assertIn("BEGIN:VEVENT", ics.text)
        guide = self.client.get("/guide")
        self.assertEqual(guide.status_code, 200)
        self.assertIn("Judge Score Sheets", guide.text)
        csv_text = self.client.get("/api/export/csv").text
        self.assertIn("category_place", csv_text.splitlines()[0])


if __name__ == "__main__":
    unittest.main()
