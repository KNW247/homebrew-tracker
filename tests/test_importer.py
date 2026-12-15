"""Unit tests for competition page parsing and URL safety checks."""

from __future__ import annotations

import unittest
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


if __name__ == "__main__":
    unittest.main()
