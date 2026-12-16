# Homebrew Competition Tracker

Fast, lightweight web application for tracking homebrew beer competitions, prep/shipping deadlines, entries, scores, awards, and uploaded score sheets.

## Stack

- **Backend:** Python 3.12, FastAPI, Uvicorn, standard-library `sqlite3` (rollback journal with the `unix-dotfile` VFS, so the database can live on a CIFS/NFS share)
- **Frontend:** Vanilla HTML/CSS/JS (zero build step, zero external CDN dependencies)
- **Container:** Docker + Docker Compose (`python:3.12-slim`)

## Data Model (SQLite)

- `competitions`: `id`, `name`, `organizer`, `location`, `website_url`, `shipping_deadline`, `judging_date`, `prep_lead_days`, `ship_lead_days`, `delivery_method` (`mail` | `dropoff`), `manual_status` (`auto` | `shipped` | `judged`), `notes`, `created_at`, `updated_at`
- `beers`: `id`, `name`, `bjcp_style`, `batch_notes`, `status` (`Planned` | `Brewing` | `Conditioning` | `Packaged`, shared by all its entries), `created_at`, `updated_at`. A beer is saved once and entered in any number of competitions; deleting a competition keeps its beers.
- `entries` (one beer in one competition): `id`, `competition_id` (FK -> `competitions.id` ON DELETE CASCADE), `beer_id` (FK -> `beers.id`), `beer_name`, `bjcp_style`, `batch_notes` (a copy of the beer's fields, kept in step), `entry_status` (`Shipped` | `Judged` for this competition, otherwise a copy of the beer's `status`), `score` (0–50), `award` (`None` | `1st` | `2nd` | `3rd` | `HM` | `BOS`), `judge_notes`, `created_at`, `updated_at`
- `score_sheets`: `id`, `entry_id` (FK -> `entries.id` ON DELETE CASCADE), `original_filename`, `stored_filename`, `mime_type`, `size_bytes`, `uploaded_at`

## Docker Volume Layout

On the Docker host (`/srv/homebrew-tracker`):

- `/srv/homebrew-tracker/data:/app/data` — SQLite database (`homebrew.db`)
- `/srv/homebrew-tracker/uploads:/app/uploads` — uploaded score sheets (PDF, PNG, JPG)

## Configuration

Copy `.env.example` to `.env` if you want to customize settings:

- `APP_PORT` (default `9999`)
- `TZ` (default `America/Los_Angeles`)
- `MAX_UPLOAD_MB` (default `15`)
- `SQLITE_VFS` (default `unix-dotfile`)

## Running with Docker Compose

```bash
# Both folders must be writable by UID/GID 1000
mkdir -p /srv/homebrew-tracker/data /srv/homebrew-tracker/uploads
docker compose up -d --build
```

## Beers and Entries

Add a beer with **+ Beer** and tick the competitions to enter it in, or use **+ Add Beers** on a competition to pick saved beers. Shipped/Judged, score, award, judge notes and score sheets belong to each entry; name, style, brewing status (Planned, Brewing, Conditioning, Packaged) and batch notes belong to the beer.

On startup, entries from before beers existed are linked to beers: entries with the same name, style and batch notes share one beer.

API: `GET/POST /api/beers`, `PUT/DELETE /api/beers/{id}`, `POST /api/competitions/{id}/entries` with `{"beer_ids": [...]}`

## Importing a Competition

In **+ Competition**, paste the competition's web address and choose **Import**. The form is filled in for review and nothing is saved until you choose **Save Competition**. This works best with BCOE&M and Beer Awards Platform (beerawardsplatform.com) sites. Other pages are read on a best-effort basis. Addresses on private networks are refused.

API: `POST /api/competitions/import` with `{"url": "https://..."}`

## Tests

```bash
pip install -r requirements.txt httpx
python -m unittest discover -s tests
```

## Backups & Exports

- **Full ZIP Backup:** `GET /api/backup` (SQLite online backup + JSON export + uploaded files)
- **JSON Export:** `GET /api/export/json`
- **CSV Export:** `GET /api/export/csv`
