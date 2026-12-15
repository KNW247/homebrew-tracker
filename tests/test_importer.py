"""Unit tests for competition page parsing and URL safety checks."""

from __future__ import annotations

import json
import unittest
from pathlib import Path
from unittest import mock

from app import importer

BCOEM_PAGE = """
<html><head><title>Cascadia Cup - Brew Competition Online Entry &amp; Management</title>
<script>
var entry_open = "2027-01-05 08:00:00"; var entry_close = "2027-02-10 23:59:00";
var shipping_open = "2027-01-20 08:00:00"; var shipping_close = "2027-02-12 17:00:00";
var dropoff_open = "2027-01-20 08:00:00"; var dropoff_close = "2027-02-15 17:00:00";
var judging_open = "2027-02-27 09:00:00";
</script></head>
<body><p>Organized by Cascade Brewers Guild, Seattle, WA.</p></body></html>
"""

BAP_FIXTURE = Path(__file__).parent / "fixtures" / "bap_2027_portland_brewers_cup.json"
BAP_URL = "https://beerawardsplatform.com/2027-portland-brewers-cup"


class TestImporter(unittest.TestCase):
    def test_bcoem_page(self) -> None:
        result = importer.parse_competition_html(BCOEM_PAGE, "https://example.com/")
        self.assertEqual(result["name"], "Cascadia Cup")
        self.assertEqual(result["organizer"], "Cascade Brewers Guild")
        self.assertEqual(result["location"], "Seattle, WA")
        self.assertEqual(result["delivery_method"], "mail")
        self.assertEqual(result["shipping_deadline"], "2027-02-12")
        self.assertEqual(result["dropoff_deadline"], "2027-02-15")
        self.assertEqual(result["judging_date"], "2027-02-27")

    def test_text_ranges_use_closing_date(self) -> None:
        for text in (
            "Entry Shipping: January 20, 2027 through February 12, 2027",
            "Entry Shipping opens January 20, 2027 and closes on Friday, February 12, 2027",
            "Entry Shipping 01/20/2027 8:00 AM - 02/12/2027 5:00 PM",
            "Shipping Deadline: February 12, 2027. Judging to be held February 27, 2027",
        ):
            with self.subTest(text=text):
                result = importer.parse_competition_html(f"<p>{text}</p>", "https://example.com/")
                self.assertEqual(result["shipping_deadline"], "2027-02-12")

    def test_bottle_count_in_notes(self) -> None:
        for text, count in (
            ("Each entry must consist of two (2) 12 oz. bottles with no labels.", 2),
            ("Entries: 3 brown or clear bottles per entry, 10-16 oz.", 3),
            ("Please send 2 bottles for each entry.", 2),
            ("Each entry requires one 750 ml bottle.", 1),
        ):
            with self.subTest(text=text):
                result = importer.parse_competition_html(f"<p>{text}</p>", "https://example.com/")
                self.assertIn(f"Bottles per entry: {count}", result["notes"])
        for text in ("Bring 12 oz bottles to the meeting.", "We recycle bottles."):
            with self.subTest(text=text):
                result = importer.parse_competition_html(f"<p>{text}</p>", "https://example.com/")
                self.assertNotIn("Bottles per entry", result["notes"])

    def test_rejects_unsafe_urls(self) -> None:
        for url in (
            "file:///etc/passwd",
            "http://127.0.0.1/",
            "http://10.0.0.5/",
            "http://100.64.0.1/",
            "http://[::1]/",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                importer.validate_public_http_url(url)

    def test_read_timeout_is_reported(self) -> None:
        opener = mock.Mock()
        opener.open.side_effect = TimeoutError()
        with (
            mock.patch.object(importer, "validate_public_http_url", side_effect=lambda u: u),
            mock.patch.object(importer.urllib.request, "build_opener", return_value=opener),
            self.assertRaisesRegex(ValueError, "too long"),
        ):
            importer.fetch_competition_html("https://example.com/")


class TestBapImporter(unittest.TestCase):
    def setUp(self) -> None:
        self.raw = BAP_FIXTURE.read_text(encoding="utf-8")

    def test_parses_saved_bap_response(self) -> None:
        result = importer.parse_bap_competition(json.loads(self.raw), BAP_URL, "America/Los_Angeles")
        self.assertEqual(result["name"], "2027 Portland Brewers Cup")
        self.assertEqual(result["location"], "Portland, Oregon")
        self.assertEqual(result["website_url"], BAP_URL)
        self.assertEqual(result["source_type"], "BAP")
        self.assertEqual(result["delivery_method"], "mail")
        # dropOffEnd 2027-02-03T23:00Z is 3 PM Pacific on Feb 3.
        self.assertEqual(result["shipping_deadline"], "2027-02-03")
        self.assertEqual(result["mail_deadline"], "2027-02-03")
        self.assertEqual(result["dropoff_deadline"], "2027-02-03")
        # judgingStart 2027-02-05T08:00Z is midnight Pacific, not Feb 4.
        self.assertEqual(result["judging_date"], "2027-02-05")
        notes = result["notes"]
        self.assertIn("Fee: $12 per entry", notes)
        # submissionEnd 2027-01-30T05:00Z is 9 PM Pacific on Jan 29, as the BAP page shows.
        self.assertIn("Registration window: 2026-11-30 to 2027-01-29", notes)
        self.assertIn("Drop-off/mail-in window: 2026-12-28 to 2027-02-03", notes)
        self.assertIn("Judging: 2027-02-05 to 2027-02-06", notes)

    def test_dates_follow_configured_timezone(self) -> None:
        data = {"competition": {"name": "X", "submissionEnd": "2027-01-30T05:00:00.000Z"}}
        self.assertEqual(importer.parse_bap_competition(data, BAP_URL, "UTC")["shipping_deadline"], "2027-01-30")
        self.assertEqual(
            importer.parse_bap_competition(data, BAP_URL, "America/New_York")["shipping_deadline"], "2027-01-30"
        )
        self.assertEqual(
            importer.parse_bap_competition(data, BAP_URL, "America/Los_Angeles")["shipping_deadline"], "2027-01-29"
        )

    def test_missing_fields_do_not_crash(self) -> None:
        result = importer.parse_bap_competition({"competition": {"name": "Bare"}}, BAP_URL)
        self.assertEqual(result["name"], "Bare")
        self.assertEqual(result["shipping_deadline"], "")
        self.assertEqual(result["judging_date"], "")
        self.assertEqual(result["notes"], "")

    def test_competition_key_from_url(self) -> None:
        for url, key in (
            (BAP_URL, "2027-portland-brewers-cup"),
            ("https://www.beerawardsplatform.com/2027-portland-brewers-cup/", "2027-portland-brewers-cup"),
            ("beerawardsplatform.com/2027-portland-brewers-cup?ref=x#top", "2027-portland-brewers-cup"),
            ("https://beerawardsplatform.com/2027-portland-brewers-cup/results", "2027-portland-brewers-cup"),
            ("https://example.com/2027-portland-brewers-cup", None),
        ):
            with self.subTest(url=url):
                self.assertEqual(importer.bap_competition_key(url), key)
        for url in ("https://beerawardsplatform.com/", "https://beerawardsplatform.com/signin"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                importer.bap_competition_key(url)

    def test_import_uses_bap_api(self) -> None:
        with mock.patch.object(importer, "_fetch_text", return_value=("https://x", self.raw)) as fetch:
            result = importer.import_competition_from_url(BAP_URL + "/", "America/Los_Angeles")
        fetch.assert_called_once()
        self.assertEqual(
            fetch.call_args.args[0],
            "https://beerawardsplatform.com/api/loadCompetitionInfo?competitionKey=2027-portland-brewers-cup",
        )
        self.assertEqual(result["name"], "2027 Portland Brewers Cup")
        self.assertEqual(result["website_url"], BAP_URL)

    def test_unknown_bap_competition(self) -> None:
        with (
            mock.patch.object(importer, "_fetch_text", side_effect=ValueError("Remote site returned HTTP 404 (Not Found).")),
            self.assertRaisesRegex(ValueError, "no competition"),
        ):
            importer.import_competition_from_url("https://beerawardsplatform.com/nope")


if __name__ == "__main__":
    unittest.main()
