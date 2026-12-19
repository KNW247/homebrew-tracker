"""API tests for competition import and score sheet uploads (needs fastapi and httpx)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest import mock

try:
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app
except (ImportError, RuntimeError) as exc:
    raise unittest.SkipTest(f"API test dependencies missing: {exc}") from exc


class TestApi(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.upload_dir = root / "uploads"
        settings = Settings(root / "data" / "hb.db", self.upload_dir, 1, "America/Los_Angeles")
        client = TestClient(create_app(settings))
        self.client = client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)

    def _entry_id(self) -> int:
        comp = self.client.post(
            "/api/competitions", json={"name": "Cup", "shipping_deadline": "2027-02-12"}
        ).json()
        return self.client.post(
            "/api/entries", json={"competition_id": comp["id"], "beer_name": "Pils"}
        ).json()["id"]

    def test_import_returns_fields_without_saving(self) -> None:
        with mock.patch(
            "app.main.import_competition_from_url", return_value={"name": "Cascadia Cup"}
        ):
            res = self.client.post("/api/competitions/import", json={"url": "https://example.com"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["name"], "Cascadia Cup")
        self.assertEqual(self.client.get("/api/competitions").json(), [])

    def test_import_error_is_400(self) -> None:
        res = self.client.post("/api/competitions/import", json={"url": "http://127.0.0.1/"})
        self.assertEqual(res.status_code, 400)
        self.assertIn("private or local", res.json()["detail"])

    def test_unicode_filename_can_be_viewed_and_downloaded(self) -> None:
        sheet = self.client.post(
            f"/api/entries/{self._entry_id()}/score-sheets",
            files={"files": ("Käse 酒.pdf", b"%PDF-1.7")},
        ).json()[0]
        view = self.client.get(sheet["view_url"])
        self.assertEqual(view.status_code, 200)
        self.assertTrue(view.headers["content-disposition"].startswith("inline"))
        download = self.client.get(sheet["download_url"])
        self.assertTrue(download.headers["content-disposition"].startswith("attachment"))

    def test_oversized_upload_leaves_no_files(self) -> None:
        res = self.client.post(
            f"/api/entries/{self._entry_id()}/score-sheets",
            files=[
                ("files", ("ok.pdf", b"%PDF-1.7")),
                ("files", ("big.pdf", b"%PDF-" + b"0" * 2_000_000)),
            ],
        )
        self.assertEqual(res.status_code, 413)
        self.assertEqual(list(self.upload_dir.iterdir()), [])

    def test_dates_must_be_yyyy_mm_dd(self) -> None:
        for bad in ("20261201", "2026-W50-1", "2026-12-1"):
            res = self.client.post(
                "/api/competitions", json={"name": "Cup", "shipping_deadline": bad}
            )
            self.assertEqual(res.status_code, 422, bad)
            res = self.client.post(
                "/api/competitions",
                json={"name": "Cup", "shipping_deadline": "2026-12-01", "judging_date": bad},
            )
            self.assertEqual(res.status_code, 422, bad)
        res = self.client.post(
            "/api/competitions",
            json={"name": "Cup", "shipping_deadline": " 2026-12-01 ", "judging_date": ""},
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["shipping_deadline"], "2026-12-01")

    def _comp(self, name: str = "Cup") -> int:
        return self.client.post(
            "/api/competitions", json={"name": name, "shipping_deadline": "2027-02-12"}
        ).json()["id"]

    def test_beer_is_entered_in_many_competitions(self) -> None:
        cup, fest = self._comp("Cup"), self._comp("Fest")
        res = self.client.post(
            "/api/beers",
            json={"name": "Kolsch", "bjcp_style": "5B - Kölsch", "competition_ids": [cup]},
        )
        self.assertEqual(res.status_code, 201)
        beer = res.json()
        self.assertEqual([e["competition_id"] for e in beer["entries"]], [cup])

        res = self.client.post(f"/api/competitions/{fest}/entries", json={"beer_ids": [beer["id"]]})
        self.assertEqual(res.status_code, 201)
        self.assertEqual(len(res.json()["added_entry_ids"]), 1)
        again = self.client.post(f"/api/competitions/{fest}/entries", json={"beer_ids": [beer["id"]]})
        self.assertEqual(again.json(), {"added_entry_ids": [], "skipped": 1})
        dup = self.client.post("/api/entries", json={"competition_id": fest, "beer_id": beer["id"]})
        self.assertEqual(dup.status_code, 409)

        # Results stay per competition; the beer's details are shared.
        entries = self.client.get("/api/entries").json()
        cup_entry = next(e for e in entries if e["competition_id"] == cup)
        res = self.client.put(
            f"/api/entries/{cup_entry['id']}",
            json={"competition_id": cup, "beer_id": beer["id"], "score": 41, "award": "1st",
                  "entry_status": "Judged"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        self.client.put(f"/api/beers/{beer['id']}", json={"name": "Kölsch No. 2"})
        entries = self.client.get("/api/entries").json()
        self.assertEqual({e["beer_name"] for e in entries}, {"Kölsch No. 2"})
        self.assertEqual(sorted(str(e["score"]) for e in entries), ["41.0", "None"])

        self.assertEqual(self.client.delete(f"/api/beers/{beer['id']}").status_code, 409)
        self.client.delete(f"/api/competitions/{cup}")
        beers = self.client.get("/api/beers").json()
        self.assertEqual(len(beers), 1)  # deleting a competition keeps the beer
        self.assertEqual(beers[0]["entry_count"], 1)
        for e in self.client.get("/api/entries").json():
            self.client.delete(f"/api/entries/{e['id']}")
        self.assertEqual(self.client.delete(f"/api/beers/{beer['id']}").status_code, 200)

    def test_brewing_status_is_shared_but_shipped_is_per_competition(self) -> None:
        cup, fest, show = self._comp("Cup"), self._comp("Fest"), self._comp("Show")
        beer = self.client.post(
            "/api/beers", json={"name": "Rauch", "competition_ids": [cup, fest]}
        ).json()
        self.assertEqual(beer["status"], "Planned")
        by_comp = {e["competition_id"]: e for e in self.client.get("/api/entries").json()}

        # Setting the beer's status on one entry moves every entry of the beer.
        res = self.client.put(
            f"/api/entries/{by_comp[cup]['id']}",
            json={"competition_id": cup, "beer_id": beer["id"], "beer_status": "Conditioning",
                  "entry_status": "Conditioning"},
        )
        self.assertEqual(res.status_code, 200, res.text)
        statuses = {e["competition_id"]: e["entry_status"] for e in self.client.get("/api/entries").json()}
        self.assertEqual(statuses, {cup: "Conditioning", fest: "Conditioning"})

        # Shipped stays on its own competition, and later brewing changes leave it alone.
        self.client.put(
            f"/api/entries/{by_comp[cup]['id']}",
            json={"competition_id": cup, "beer_id": beer["id"], "beer_status": "Packaged",
                  "entry_status": "Shipped"},
        )
        self.client.put(f"/api/beers/{beer['id']}", json={"name": "Rauch", "status": "Brewing"})
        statuses = {e["competition_id"]: e["entry_status"] for e in self.client.get("/api/entries").json()}
        self.assertEqual(statuses, {cup: "Shipped", fest: "Brewing"})

        # A beer added to another competition takes the beer's status; a beer PUT without
        # status leaves it unchanged.
        self.client.post(f"/api/competitions/{show}/entries", json={"beer_ids": [beer["id"]]})
        self.client.put(f"/api/beers/{beer['id']}", json={"name": "Rauch 2"})
        statuses = {e["competition_id"]: e["entry_status"] for e in self.client.get("/api/entries").json()}
        self.assertEqual(statuses, {cup: "Shipped", fest: "Brewing", show: "Brewing"})
        self.assertEqual(self.client.get("/api/beers").json()[0]["status"], "Brewing")

        # Older clients send a brewing stage as entry_status: it goes on the beer.
        self.client.put(
            f"/api/entries/{by_comp[fest]['id']}",
            json={"competition_id": fest, "beer_id": beer["id"], "entry_status": "Packaged"},
        )
        statuses = {e["competition_id"]: e["entry_status"] for e in self.client.get("/api/entries").json()}
        self.assertEqual(statuses, {cup: "Shipped", fest: "Packaged", show: "Packaged"})
        bad = self.client.put(f"/api/beers/{beer['id']}", json={"name": "x", "status": "Shipped"})
        self.assertEqual(bad.status_code, 422)

    def test_remove_all_entries_keeps_beers(self) -> None:
        cup, fest = self._comp("Cup"), self._comp("Fest")
        beer = self.client.post(
            "/api/beers", json={"name": "Kolsch", "competition_ids": [cup, fest]}
        ).json()
        self.client.post("/api/beers", json={"name": "Spezzy", "competition_ids": [cup]})
        cup_entry = next(e for e in beer["entries"] if e["competition_id"] == cup)
        self.client.post(
            f"/api/entries/{cup_entry['entry_id']}/score-sheets",
            files={"files": ("sheet.pdf", b"%PDF-1.7")},
        )

        res = self.client.delete(f"/api/competitions/{cup}/entries")
        self.assertEqual(res.json(), {"removed_entries": 2, "removed_files": 1})
        self.assertEqual(list(self.upload_dir.iterdir()), [])
        entries = self.client.get("/api/entries").json()
        self.assertEqual([e["competition_id"] for e in entries], [fest])
        self.assertEqual(len(self.client.get("/api/beers").json()), 2)
        self.assertEqual(self.client.delete("/api/competitions/999/entries").status_code, 404)

    def test_entry_with_beer_name_still_creates_a_beer(self) -> None:
        self._entry_id()
        beers = self.client.get("/api/beers").json()
        self.assertEqual([b["name"] for b in beers], ["Pils"])
        res = self.client.post("/api/entries", json={"competition_id": self._comp()})
        self.assertEqual(res.status_code, 422)

    def test_version_is_reported_for_the_footer(self) -> None:
        from app import __version__

        self.assertRegex(__version__, r"^\d+\.\d+\.\d+$")
        self.assertEqual(self.client.get("/api/health").json()["version"], __version__)
        self.assertEqual(self.client.get("/api/dashboard").json()["version"], __version__)
        self.assertEqual(self.client.get("/openapi.json").json()["info"]["version"], __version__)
        page = self.client.get("/").text
        self.assertIn('class="site-footer"', page)
        self.assertIn("https://github.com/nicatempleton/homebrew-tracker", page)
        self.assertIn("gpl-3.0", page)

    def test_page_and_assets_are_revalidated(self) -> None:
        for path in ("/", "/static/index.html", "/static/app.js"):
            res = self.client.get(path)
            self.assertEqual(res.status_code, 200, path)
            self.assertEqual(res.headers["cache-control"], "no-cache", path)
        self.assertEqual(self.client.get("/api/health").headers["cache-control"], "no-store")


if __name__ == "__main__":
    unittest.main()
