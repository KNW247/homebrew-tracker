-- The Homebrew Tracker database for Cloudflare D1, matching app/db.py as of version 1.6.2.
-- D1 is SQLite, so the tables are the same ones the Python app builds in init_db(),
-- with every column from ADDED_COLUMNS already in place.
--
-- When app/db.py gains a column or table upstream, add a new numbered migration in this
-- folder (0002_..., 0003_...). Never edit this file once it has been applied.

CREATE TABLE IF NOT EXISTS competitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    organizer TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    website_url TEXT NOT NULL DEFAULT '',
    shipping_deadline TEXT NOT NULL,
    judging_date TEXT NOT NULL DEFAULT '',
    prep_lead_days INTEGER NOT NULL DEFAULT 28,
    ship_lead_days INTEGER NOT NULL DEFAULT 5,
    delivery_method TEXT NOT NULL DEFAULT 'mail',
    manual_status TEXT NOT NULL DEFAULT 'auto',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    entered INTEGER NOT NULL DEFAULT 0,
    paid INTEGER NOT NULL DEFAULT 0,
    entry_fee REAL,
    bottles_per_entry INTEGER,
    shipping_cost REAL,
    archive_mode TEXT NOT NULL DEFAULT 'auto'
);

CREATE TABLE IF NOT EXISTS beers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    bjcp_style TEXT NOT NULL DEFAULT '',
    batch_notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Planned',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    batch_number TEXT NOT NULL DEFAULT '',
    bottles_packaged INTEGER,
    ready_days INTEGER,
    archive_mode TEXT NOT NULL DEFAULT 'auto'
);

CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    beer_id INTEGER REFERENCES beers(id),
    beer_name TEXT NOT NULL,
    bjcp_style TEXT NOT NULL DEFAULT '',
    batch_notes TEXT NOT NULL DEFAULT '',
    entry_status TEXT NOT NULL DEFAULT 'Planned',
    score REAL,
    award TEXT NOT NULL DEFAULT 'None',
    judge_notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    category_place TEXT NOT NULL DEFAULT 'None',
    bos_place TEXT NOT NULL DEFAULT 'None'
);

CREATE TABLE IF NOT EXISTS score_sheets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    original_filename TEXT NOT NULL,
    stored_filename TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    uploaded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS judge_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    judge_name TEXT NOT NULL DEFAULT '',
    aroma REAL,
    appearance REAL,
    flavor REAL,
    mouthfeel REAL,
    overall REAL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_competition_id ON entries(competition_id);
CREATE INDEX IF NOT EXISTS idx_score_sheets_entry_id ON score_sheets(entry_id);
CREATE INDEX IF NOT EXISTS idx_judge_scores_entry_id ON judge_scores(entry_id);
CREATE INDEX IF NOT EXISTS idx_entries_beer_id ON entries(beer_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_beers_batch_number ON beers(batch_number) WHERE batch_number <> '';
