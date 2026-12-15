"""Checks on the static front-end files."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

INDEX_HTML = Path(__file__).resolve().parent.parent / "app" / "static" / "index.html"

# Styles per BJCP 2021 category (1-34). Category 27 lists its nine named historical styles.
EXPECTED_STYLE_COUNTS = {
    "1": 4, "2": 3, "3": 4, "4": 3, "5": 4, "6": 3, "7": 2, "8": 2, "9": 3, "10": 3,
    "11": 3, "12": 3, "13": 3, "14": 3, "15": 3, "16": 4, "17": 4, "18": 2, "19": 3,
    "20": 3, "21": 3, "22": 4, "23": 7, "24": 3, "25": 3, "26": 4, "27": 9, "28": 4,
    "29": 4, "30": 4, "31": 2, "32": 2, "33": 2, "34": 3,
}


class TestBjcpStyleList(unittest.TestCase):
    def setUp(self) -> None:
        html = INDEX_HTML.read_text(encoding="utf-8")
        match = re.search(r'<datalist id="bjcpStylesList">(.*?)</datalist>', html, re.DOTALL)
        self.assertIsNotNone(match)
        self.options = re.findall(r"<option\b[^>]*>", match.group(1))
        self.values = [re.search(r'value="([^"]+)"', o).group(1) for o in self.options]

    def test_options_have_no_label(self) -> None:
        # Firefox shows and filters datalist options by label alone, hiding the style name.
        self.assertEqual([o for o in self.options if "label=" in o], [])

    def test_every_bjcp_2021_style_is_listed(self) -> None:
        counts: dict[str, set[str]] = {}
        for value in self.values:
            code = value.split(" - ", 1)[0]
            if ":" in value and not code.startswith("27"):
                continue  # Specialty IPA variants share 21B
            cat = re.match(r"\d+", code).group(0)
            counts.setdefault(cat, set()).add(value if cat == "27" else code)
        self.assertEqual({k: len(v) for k, v in counts.items()}, EXPECTED_STYLE_COUNTS)
        for must in ("6B - Rauchbier", "9A - Doppelbock", "9B - Eisbock", "9C - Baltic Porter"):
            self.assertIn(must, self.values)
        self.assertEqual(len(self.values), len(set(self.values)))


class TestCalendarTab(unittest.TestCase):
    def test_calendar_tab_is_wired_up(self) -> None:
        html = INDEX_HTML.read_text(encoding="utf-8")
        js = (INDEX_HTML.parent / "app.js").read_text(encoding="utf-8")
        self.assertIn('id="tabCalendar"', html)
        self.assertIn('setView("calendar")', js)
        self.assertIn("function renderCalendarView", js)


if __name__ == "__main__":
    unittest.main()
