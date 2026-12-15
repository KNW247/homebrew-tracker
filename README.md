# Homebrew Competition Tracker

Fast, lightweight web application for tracking homebrew beer competitions, prep/shipping deadlines, entries, scores, awards, and uploaded score sheets.

## Stack

- **Backend:** Python 3.12, FastAPI, Uvicorn, standard-library `sqlite3` (WAL mode)
- **Frontend:** Vanilla HTML/CSS/JS (zero build step, zero external CDN dependencies)
- **Container:** Docker + Docker Compose (`python:3.12-slim`)

## Data Model (SQLite)

- `competitions`: `id`, `name`, `organizer`, `location`, `website_url`, `shipping_deadline`, `judging_date`, `prep_lead_days`, `ship_lead_days`, `manual_status` (`auto` | `shipped` | `judged`), `notes`, `created_at`, `updated_at`
- `entries`: `id`, `competition_id` (FK -> `competitions.id` ON DELETE CASCADE), `beer_name`, `bjcp_style`, `batch_notes`, `entry_status` (`Planned` | `Brewing` | `Conditioning` | `Packaged` | `Shipped` | `Judged`), `score` (0–50), `award` (`None` | `1st` | `2nd` | `3rd` | `HM` | `BOS`), `judge_notes`, `created_at`, `updated_at`
- `score_sheets`: `id`, `entry_id` (FK -> `entries.id` ON DELETE CASCADE), `original_filename`, `stored_filename`, `mime_type`, `size_bytes`, `uploaded_at`

## Docker Volume Layout

On the Docker host (`/srv/homebrew-tracker`):

- `/srv/homebrew-tracker/data:/app/data` — SQLite database (`homebrew.db`)
- `/srv/homebrew-tracker/uploads:/app/uploads` — uploaded score sheets (PDF, PNG, JPG)

## Configuration

Copy `.env.example` to `.env` if you want to customize settings:

- `APP_PORT` (default `8080`)
- `TZ` (default `America/Los_Angeles`)
- `MAX_UPLOAD_MB` (default `15`)

## Running with Docker Compose

```bash
mkdir -p data uploads
docker compose up -d --build
```

## Backups & Exports

- **Full ZIP Backup:** `GET /api/backup` (SQLite online backup + JSON export + uploaded files)
- **JSON Export:** `GET /api/export/json`
- **CSV Export:** `GET /api/export/csv`
