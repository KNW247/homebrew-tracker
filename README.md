# Homebrew Competition Tracker

Fast, lightweight web application for tracking homebrew beer competitions: package and ship deadlines, entries, bottle inventory, scores, BJCP score sheet breakdowns, awards and results.

## Features

- **Competitions** with shipping or drop-off deadlines, judging dates, package and ship reminders, Entered and Paid status, entry fees, bottles per entry and shipping cost. Paste a BCOE&M or Beer Awards Platform link to import one.
- **Beers** saved once and entered in any number of competitions, each with a brewing status, a unique batch number and a brew-by date worked out from the earliest ship date and the style's ready time.
- **Batches grouped by beer** on the Beers tab, one row per beer that opens to show each batch, and **archived beers**: once a beer's competitions are judged or its bottles are gone it leaves the Beers tab and pickers (its results stay), with Show archived and Unarchive. Judged competitions are archived the same way, 14 days after judging once their results are in.
- **Bottle inventory:** bottles in stock, reserved for upcoming competitions and free to enter, for each beer and in total.
- **Scores and awards:** a score, a category place (1st to 3rd) and a separate Best of Show place (1st to 3rd, or an Honorable Mention ranked 1st to 3rd) for every entry, plus uploaded score sheets.
- **BJCP breakdowns:** record each judge's aroma, appearance, flavor, mouthfeel and overall points, and use their average as the score.
- **Results tab:** medals, medal rate, average score, money spent and cost per medal, a score trend, most medals by beer, style and competition, and batch comparison for rebrews of the same beer.
- **Reminders** for beers to package or ship, unpaid entries, and competitions past their judging date that were never marked Shipped or Judged.
- **Calendar** tab and a `.ics` calendar feed you can subscribe to.
- **Brewer profile** with your address, club and circuit memberships, AHA, BJCP and MHP numbers, each one click to copy into a registration form.
- **Printable lists:** a bottling list and packing list for each competition, and all-beers bottling and shipping lists for the competitions you choose.
- **Costs hidden** behind spoilers until you click one, so the app can be shown without the money.
- Light and dark themes, a built-in Help guide, ZIP backups and JSON/CSV exports, and restore from a backup.
- A footer with the running version (linked to its release notes) and links to the source, issue tracker, changelog and Help.

## Screenshots

All data shown is made up.

**Competitions:** each competition shows its package and ship dates, Entered and Paid status, costs (hidden until clicked) and entries. Status changes, Archive, printable lists and Delete are under **More ▾**. Cards can be minimized to just the dates, as the judged ones are here. With **Show archived** ticked, archived competitions follow the open ones, grouped by year.

![Competitions tab, dark theme, with archived competitions grouped by year](docs/screenshots/competitions.png)

**Results:** medals, costs, score trend, medals by beer, style and competition, BJCP section averages and batch comparison.

![Results tab](docs/screenshots/results.png)

**Beers:** every saved beer with its batch number, the competitions it's entered in, its bottle inventory or brew-by date, and its best score.

![Beers tab with batches grouped by beer, an archived batch and bottle inventory](docs/screenshots/beers.png)

**All Entries:** every beer in every competition, with scores, category and Best of Show places, and score sheets.

![All Entries tab](docs/screenshots/entries.png)

**Calendar:** package, ship, deadline, judging and brew-by dates for the month.

![Calendar tab](docs/screenshots/calendar.png)

<table>
  <tr>
    <td colspan="2"><img src="docs/screenshots/edit-entry.png" alt="Edit Beer Entry dialog with BJCP judge score sheets"><br><sub>Record a score, category and Best of Show places, each judge's BJCP breakdown, notes and score sheets</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/add-beers.png" alt="Add Beers to a competition dialog"><br><sub>Add saved beers to a competition</sub></td>
    <td><img src="docs/screenshots/profile.png" alt="Brewer Profile dialog"><br><sub>Brewer profile, with copy buttons for registration forms</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/competitions-light.png" alt="Competitions tab, light theme"><br><sub>Light theme</sub></td>
  </tr>
</table>

## Using the App

See the [user guide](app/docs/user-guide.md) for how to use the tracker day to day: competitions, beers, entries, reminders, results and the calendar feed. The running app shows the same guide under **Help** (`/guide`).

## Stack

- **Backend:** Python 3.12, FastAPI, Uvicorn, standard-library `sqlite3` (rollback journal with the `unix-dotfile` VFS, so the database can live on a CIFS/NFS share)
- **Frontend:** Vanilla HTML/CSS/JS (zero build step, zero external CDN dependencies)
- **Container:** Docker + Docker Compose (`python:3.12-slim`), published to GitHub Container Registry for amd64 and arm64 with [OCI image labels](https://github.com/opencontainers/image-spec/blob/main/annotations.md)

## Data Model (SQLite)

- `competitions`: `id`, `name`, `organizer`, `location`, `website_url`, `shipping_deadline`, `judging_date`, `prep_lead_days`, `ship_lead_days`, `delivery_method` (`mail` | `dropoff`), `manual_status` (`auto` | `shipped` | `judged`), `notes`, `entered`, `paid` (0/1), `entry_fee`, `bottles_per_entry`, `shipping_cost`, `created_at`, `updated_at`
- `beers`: `id`, `name`, `bjcp_style`, `batch_notes`, `status` (`Planned` | `Brewing` | `Conditioning` | `Packaged`, shared by all its entries), `batch_number` (unique when given), `bottles_packaged`, `ready_days` (brew-to-ready days; blank uses a BJCP style estimate), `created_at`, `updated_at`. A beer is saved once and entered in any number of competitions; deleting a competition keeps its beers.
- `entries` (one beer in one competition): `id`, `competition_id` (FK -> `competitions.id` ON DELETE CASCADE), `beer_id` (FK -> `beers.id`), `beer_name`, `bjcp_style`, `batch_notes` (a copy of the beer's fields, kept in step), `entry_status` (`Shipped` | `Judged` for this competition, otherwise a copy of the beer's `status`), `score` (0–50), `category_place` (`None` | `1st` | `2nd` | `3rd`) and `bos_place` (also `HM 1st` | `HM 2nd` | `HM 3rd`); HM category places from older data are kept, `award` (a one-value summary kept for older clients), `judge_notes`, `created_at`, `updated_at`
- `judge_scores` (one judge's BJCP sheet): `id`, `entry_id` (FK -> `entries.id` ON DELETE CASCADE), `judge_name`, `aroma` (/12), `appearance` (/3), `flavor` (/20), `mouthfeel` (/5), `overall` (/10), `created_at`
- `app_settings`: `key`, `value`; holds the brewer profile as JSON
- `score_sheets`: `id`, `entry_id` (FK -> `entries.id` ON DELETE CASCADE), `original_filename`, `stored_filename`, `mime_type`, `size_bytes`, `uploaded_at`

## Installing

There are two ways to run Homebrew Tracker on Mac, Windows or Linux:

- **[With Docker](#install-with-docker)**, if you already use Docker or want the app to run in the background on a server or NAS.
- **[Without Docker](#install-without-docker)**, if you'd rather not learn Docker. You install Python once and double-click a start script.

Either way, your data lives in two folders next to the app: `data/` (the SQLite database, `homebrew.db`) and `uploads/` (score sheets). Those two folders are everything you need to back up.

### Get the code

**With Docker you can skip this:** the app comes as a ready-made image, and you only need two small files (see the next section).

To run it without Docker, or to build the Docker image yourself, download the repository from GitHub (the green **Code** button, then **Download ZIP**) and unzip it somewhere you'll keep it, such as your Documents folder. Or, with git:

```bash
git clone https://github.com/nicatempleton/homebrew-tracker.git
cd homebrew-tracker
```

### Install with Docker

A ready-made image is published for every release at `ghcr.io/nicatempleton/homebrew-tracker`, for regular PCs and servers (amd64) and ARM machines such as a Raspberry Pi 4 or 5 or an Apple Silicon Mac (arm64). Docker picks the right one.

1. Install Docker:
   - **Mac or Windows:** [Docker Desktop](https://www.docker.com/products/docker-desktop/). Start it once and leave it running.
   - **Linux:** [Docker Engine](https://docs.docker.com/engine/install/) with the Compose plugin (`docker compose version` should print a version).
2. Make a folder for the app, such as `homebrew-tracker` in your Documents folder, and save these two files into it (right-click each link, then **Save Link As**). If you cloned or downloaded the code, they're already there.
   - [`docker-compose.example.yml`](https://raw.githubusercontent.com/nicatempleton/homebrew-tracker/main/docker-compose.example.yml)
   - [`.env.example`](https://raw.githubusercontent.com/nicatempleton/homebrew-tracker/main/.env.example)

   Or from a terminal in that folder:
   ```bash
   curl -fsSLO https://raw.githubusercontent.com/nicatempleton/homebrew-tracker/main/docker-compose.example.yml
   curl -fsSLO https://raw.githubusercontent.com/nicatempleton/homebrew-tracker/main/.env.example
   ```
3. Open a terminal (Terminal on Mac, PowerShell on Windows) in that folder.
4. Copy the settings file and edit it if you like (see [Settings](#settings) below):
   - Mac/Linux: `cp .env.example .env`
   - Windows PowerShell: `Copy-Item .env.example .env`
5. **Linux only:** create the data folders yourself, owned by your user, and put your IDs in `.env`. If Docker creates them it makes them owned by root and the app can't write to them.
   ```bash
   mkdir -p data uploads
   id -u   # put this number in .env as PUID
   id -g   # put this number in .env as PGID
   ```
6. Download and start it:
   ```bash
   docker compose -f docker-compose.example.yml up -d
   ```
7. Open <http://localhost:9999> in your browser. From another device on your network, use the computer's IP address instead of `localhost`.

[`docker-compose.example.yml`](docker-compose.example.yml) keeps the database in `./data` and score sheets in `./uploads`, next to the compose file. (The repository's own `docker-compose.yml` is the author's setup. It also runs the published image, but with a fixed user and no `PUID`/`PGID`; use the example file.) To drop the `-f docker-compose.example.yml` from every command, uncomment `COMPOSE_FILE=docker-compose.example.yml` in `.env`.

Useful commands (add `-f docker-compose.example.yml` unless you set `COMPOSE_FILE`):

- `docker compose logs -f` shows the app's log.
- `docker compose down` stops it. It starts again on its own after a reboot until you stop it.

**Updating:** download the new image, then restart the app on it. Your `data/`, `uploads/` and `.env` are kept.

```bash
docker compose -f docker-compose.example.yml pull
docker compose -f docker-compose.example.yml up -d
```

To stay on one version instead of the newest, set `IMAGE_TAG` in `.env` (for example `1.6.0`, or `1.6` to get only fixes for 1.6).

**Without Compose:** the same app runs with a single command. On Linux, add `--user "$(id -u):$(id -g)"` after creating the folders as in step 5.

```bash
docker run -d --name homebrew-tracker --restart unless-stopped -p 9999:8080 \
  -e TZ=America/Los_Angeles -v "$PWD/data:/app/data" -v "$PWD/uploads:/app/uploads" \
  ghcr.io/nicatempleton/homebrew-tracker:latest
```

**Build it yourself:** with the code downloaded, open `docker-compose.example.yml`, comment out the `image:` line, uncomment `build: .`, and start it with `docker compose -f docker-compose.example.yml up -d --build`. Run the same command again after getting new code.

#### Settings

Set these in `.env`. All of them are optional.

| Setting | Default | What it does |
| --- | --- | --- |
| `APP_PORT` | `9999` | Port on your computer the app is served on. Change it if 9999 is taken, then use `http://localhost:<port>`. Inside the container the app always listens on 8080. |
| `TZ` | `America/Los_Angeles` | Your time zone, used to work out package and ship reminder dates. Use a name from the [tz database list](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), such as `America/Chicago` or `Europe/London`. |
| `MAX_UPLOAD_MB` | `15` | Largest score sheet you can upload, in megabytes. |
| `PUID` / `PGID` | `1000` / `1000` | User and group the app runs as inside the container. On Linux they must own `data/` and `uploads/`, or the app can't write its database and uploads; set them from `id -u` and `id -g`, or run `sudo chown -R 1000:1000 data uploads`. Docker Desktop on Mac and Windows maps file ownership for you, so the default works there. |
| `SQLITE_VFS` | `unix-dotfile` | How SQLite locks the database. The default also works when `data/` is on a network share (SMB/CIFS/NFS). Leave it alone unless you know you need something else. |
| `IMAGE_TAG` | `latest` | Which published version of the app to run with `docker-compose.example.yml`. `latest` is the newest release; set `1.6.0` to stay on exactly that version, or `1.6` to get only its fixes. |

### Install without Docker

You need Python 3.12 or newer (3.10 and 3.11 also work). The start script does the rest: the first time it creates a private Python environment in a `.venv` folder and installs what the app needs, which takes a minute and needs internet. After that it starts in a few seconds.

#### 1. Install Python

- **Windows:** download the installer from [python.org/downloads](https://www.python.org/downloads/). On the first screen, tick **Add python.exe to PATH**, then choose **Install Now**.
- **Mac:** download the macOS installer from [python.org/downloads](https://www.python.org/downloads/) and run it. (The `python3` that comes with macOS may be too old. If you use Homebrew, `brew install python` works too.)
- **Linux:** most distributions already have Python 3. Make sure the venv module is there:
  - Debian/Ubuntu/Mint: `sudo apt install python3 python3-venv`
  - Fedora: `sudo dnf install python3`
  - Arch: `sudo pacman -S python`

#### 2. Start the app

- **Windows:** open the `homebrew-tracker` folder and double-click **`start.bat`**. If Windows shows "Windows protected your PC", choose **More info**, then **Run anyway**.
- **Mac:** open **Terminal** (in Applications → Utilities), type `sh ` (with a space after it), drag **`start.sh`** from the `homebrew-tracker` folder into the Terminal window, and press Return.
- **Linux:** in a terminal, run `sh start.sh` from the `homebrew-tracker` folder.

The script opens <http://localhost:9999> in your browser when the app is ready. If it doesn't, open that address yourself. Leave the window open while you use the app; close it or press **Ctrl+C** to stop. Next time, start it the same way.

To change the port, time zone or upload limit, open the start script in a text editor and change the values in the **Settings you can change** block at the top. The Mac/Linux script uses your computer's time zone; on Windows, set `TZ` there to your [time zone name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones). The app only accepts connections from the same computer unless you set `HOST` to `0.0.0.0`.

#### Backups

- In the app, choose **Export / Backup**, then **Full ZIP Backup**. It downloads a ZIP with the database, a JSON export and every uploaded score sheet. Keep a copy somewhere other than this computer.
- Or stop the app and copy the `data` and `uploads` folders.

#### Updating

1. Stop the app and make a backup (above).
2. Download the new ZIP and unzip it, then copy your old `data` and `uploads` folders into the new `homebrew-tracker` folder (or run `git pull` if you used git). Copy over your start script settings too, if you changed any.
3. Start the app again. The script installs any new requirements on its own, and the app updates the database when it starts.

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.

## Importing a Competition

In **+ Competition**, paste the competition's web address and choose **Import**. The form is filled in for review and nothing is saved until you choose **Save Competition**. This works best with BCOE&M and Beer Awards Platform (beerawardsplatform.com) sites. Other pages are read on a best-effort basis. Addresses on private networks are refused.

API: `POST /api/competitions/import` with `{"url": "https://..."}`

## Tests

```bash
pip install -r requirements.txt httpx
python -m unittest discover -s tests
```

GitHub Actions runs the same tests on every pull request to `main`, then builds the Docker image for amd64 and arm64 without publishing it ([`.github/workflows/docker-image.yml`](.github/workflows/docker-image.yml)).

## Releasing

Every change merged to `main` gets a new version: a patch (`1.6.1`) for fixes and docs, a minor version (`1.7.0`) for features.

1. In the pull request, set `__version__` in [`app/__init__.py`](app/__init__.py) and add a section for it at the top of [CHANGELOG.md](CHANGELOG.md).
2. Merge it once the **Docker image** check is green.
3. Create the release, which also creates its tag:
   ```bash
   gh release create v1.6.1 --target main --title v1.6.1 --notes "..."
   ```
4. The tag runs the workflow again. It checks that the tag matches `app/__init__.py`, then publishes `ghcr.io/nicatempleton/homebrew-tracker` as `1.6.1`, `1.6`, `1` and `latest`, with OCI labels for the version, commit and build date. If a publish fails, fix it and run the workflow by hand on the tag from the **Actions** tab.

## Backups & Exports

- **Full ZIP Backup:** `GET /api/backup` (SQLite online backup + JSON export + uploaded files)
- **JSON Export:** `GET /api/export/json`
- **CSV Export:** `GET /api/export/csv`
- **Calendar Feed:** `GET /api/calendar.ics` (subscribe to it in a calendar app)
- **Restore:** `POST /api/restore` with a .zip backup or .json export (replaces all data; the current database is kept first as `before-restore-<date>-<time>.db`)
- **Health and version:** `GET /api/health` reports the running version, as does `GET /api/dashboard`

## Support and License

Found a bug or want a feature? [Open an issue](https://github.com/nicatempleton/homebrew-tracker/issues) and include the version shown in the app's footer. See [CHANGELOG.md](CHANGELOG.md) for what's new.

Made by [Nic Templeton](https://github.com/nicatempleton). Homebrew Competition Tracker is free software under the [GNU General Public License v3.0](LICENSE).
