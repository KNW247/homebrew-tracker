# Homebrew Tracker on Cloudflare

This folder runs the Homebrew Competition Tracker on Cloudflare (a Worker plus a D1
database) instead of Docker, so it works from your phone and computer at your own web
address with nothing to keep running at home.

It adds to Nic's app without changing it:

- **The screens are shared.** The Worker serves `app/static/` exactly as it is, so screen
  changes from Nic arrive with a normal `git pull`.
- **The server is a port.** `src/` answers the same `/api/...` requests as the Python app in
  `app/`, with the same JSON. The Python app is the reference.
- **Docker ignores this folder** (`.dockerignore`), so Nic's image builds exactly as before.
- **Your data stays yours.** It lives in your own D1 database in your Cloudflare account.
  Forking or pulling code never moves data.

## Status

| Stage | What works | State |
| --- | --- | --- |
| 1 | Every tab, Help, Results | Done |
| 2 | Adding, editing and deleting competitions, beers, entries, judge scores, profile | Done |
| 3 | Comp import (BCOE&M pages, Beer Awards Platform, other sites), JSON and CSV exports | Done |
| 3 | Score sheet uploads, viewing and deleting (files in R2) | Done |
| 3 | ZIP backup (restore stays off) | Next |
| 4 | Cloudflare Access login, your own address, your history loaded from Google Sheets | |

## One-time setup (Cloudflare dashboard, about 10 minutes)

1. **Sign in** at <https://dash.cloudflare.com>.
2. **Create the database.** Go to **Storage & Databases → D1 → Create database**. Name it
   `homebrew-tracker` and create it. Copy its **Database ID** and paste it into
   `wrangler.jsonc` in place of `00000000-0000-0000-0000-000000000000` (or send it to
   Claude to commit).
3. **Connect the Worker to GitHub.** Go to **Workers & Pages → Create application →
   Import a repository**, pick `homebrew-tracker` under your GitHub account, and set:
   - Project name: `homebrew-tracker` (must match `name` in `wrangler.jsonc`)
   - Production branch: `cloudflare` (later `main`, once this is merged)
   - Root directory / Path: `cloudflare`
   - Build command: `npm ci`
   - Deploy command: `npm run deploy`
   - Build variable: `SEED_SAMPLE` = `1` (loads the made-up sample data into the empty
     database; remove it before loading your real data)

   Save and deploy. Each push to the branch deploys again on its own.
4. **Make the score sheet storage.** Go to **R2 Object Storage → Create bucket**, name it
   `homebrew-tracker-sheets`, and create it (the Worker finds it by that name).
5. **Lock it to you.** In the Worker's **Settings → Domains & Routes**, turn on
   **Cloudflare Access** for the `workers.dev` address (or set up Zero Trust → Access →
   Applications), and allow only your email address. Without this, anyone with the link
   could see the app.

Then open the `homebrew-tracker.<your-subdomain>.workers.dev` address on your phone and
computer.

## Working on it

```bash
cd cloudflare
npm ci
npm run dev          # local Worker with a local database at http://localhost:8787
npm run seed:local   # load the sample data into the local database
npm test             # parity test: Worker vs Python app (needs pip install -r requirements.txt)
```

## When Nic updates the app

1. Pull his changes into `main` (GitHub's **Sync fork** button), then merge `main` into
   `cloudflare`.
2. Anything under `app/static/` or `app/docs/` needs nothing more.
3. For each change in the Python server files, port it to `src/`:

   | Python file | Port to |
   | --- | --- |
   | `app/logic.py` | `src/logic.js` (same function names, camelCase) |
   | `app/main.py` `_load_full_state` and read routes | `src/state.js`, `src/worker.js` |
   | `app/main.py` Pydantic models | `src/models.js` |
   | `app/main.py` write routes, `app/db.py` write functions | `src/writes.js` |
   | `app/db.py` new column or table | a new file in `migrations/` (`0002_...sql`) |
   | `app/guide.py` | `src/guide.js` |
   | `app/importer.py` | `src/importer.js` (checked by `tests/importer_parity.py`) |
   | `app/main.py` `export_json` / `export_csv` | `src/exports.js` |
   | `app/main.py` score sheet routes, `validate_and_detect_upload` | `src/sheets.js` |

4. Run `npm test`. It loads the same data into both versions, sends both the same set of
   saves (good and bad ones), and fails on any difference in answers or stored rows,
   including a database column that's missing a migration. The GitHub Action
   `.github/workflows/cloudflare.yml` runs the same check on every push and pull request.

## Tools only on the Cloudflare version

- **Nightly backup**: every night at about 2 a.m. Pacific the Worker saves the JSON export to
  the score sheet bucket: `backups/daily/` keeps the newest 30 days, and `backups/weekly/`
  (Sundays) keeps the newest 52 weeks, about a year. With the score sheet files already in the
  same bucket, that covers everything. Set by `triggers` in wrangler.jsonc; the code is
  src/backup.js.
- **/tools/score-sheets**: attach a whole folder of score sheets at once. Each subfolder is
  matched to a competition (by its name or initials, or picked by hand), then each file to an
  entry: first by the file name recorded in the entry's notes ("Score sheet file: …"), then
  by beer and style. Every match is shown for checking before anything uploads, and sheets
  already attached are skipped. It uses the same upload as the + Sheet button.

- **MHP tab**: the brewer's Master Homebrewer Program record, read from the MHP
  spreadsheet MHP shares by link. Paste the link once on the tab; it is kept in the
  database (app_settings), never in code. Shows rank, stars, award progress, score-sheet
  counts by minimum score, and the next rank's requirements against those counts, with the
  subcategories closest to the next rank's minimum score. Re-read every few hours (or with
  Refresh). The tab only appears on this version: the Python app has no /api/mhp.

## Roadmap (beyond the four stages)

- **Share button:** a button in the app that copies the link to Nic's project
  (<https://github.com/nicatempleton/homebrew-tracker>), so other brewers can set up
  their own copy. Shares the project, never your data.
- **View-only login:** an optional read-only role so someone can see your results without
  being able to change them.
- **Offer this folder upstream:** send it to Nic as a pull request so his repo supports
  both Docker and Cloudflare.
