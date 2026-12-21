-- Judging: the brewer judges at a competition (judging), maybe without entering it
-- (judging_only), on these days (my_judging_dates: comma-separated YYYY-MM-DD).
-- Same columns as ADDED_COLUMNS in app/db.py.
ALTER TABLE competitions ADD COLUMN judging INTEGER NOT NULL DEFAULT 0;
ALTER TABLE competitions ADD COLUMN judging_only INTEGER NOT NULL DEFAULT 0;
ALTER TABLE competitions ADD COLUMN my_judging_dates TEXT NOT NULL DEFAULT '';
