-- A judge's total typed in on its own, for score sheets kept without the section breakdown.
-- Same as ("judge_scores", "total", "REAL") in ADDED_COLUMNS in app/db.py.
ALTER TABLE judge_scores ADD COLUMN total REAL;
