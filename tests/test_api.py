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

    def test_page_and_assets_are_revalidated(self) -> None:
        for path in ("/", "/static/index.html", "/static/app.js"):
            res = self.client.get(path)
            self.assertEqual(res.status_code, 200, path)
            self.assertEqual(res.headers["cache-control"], "no-cache", path)
        self.assertEqual(self.client.get("/api/health").headers["cache-control"], "no-store")


if __name__ == "__main__":
    unittest.main()
