# Changelog

## 1.1.1 (2026-12-16)

### Fixed

- The judge score table no longer cuts off the Overall column.

## 1.1.0 (2026-12-16)

Existing databases upgrade on their own the first time the new version starts. Make a backup first, as always.

### Added

- **Entered** and **Paid** status for each competition, with a Not Paid reminder.
- Entry fee, bottles per entry and shipping cost on competitions, filled in by the importer where the site lists them.
- Bottle inventory: bottles packaged per beer, reserved for upcoming competitions and free to enter, on the Beers tab.
- Brew-by dates from the earliest ship date and the style's ready time, with late beers flagged.
- Overdue safety net: competitions past their judging date that were never marked Shipped or Judged are flagged for you to mark.
- A unique batch number for each beer, taken from existing batch notes when upgrading.
- Separate category place (1st to 3rd) and Best of Show place (1st to 3rd, or HM 1st to 3rd) for each entry.
- BJCP score breakdowns: each judge's aroma, appearance, flavor, mouthfeel and overall points, with their average as the score.
- **Results** tab: medals, medal rate, average score, spending and cost per medal, score trend, most medals by beer, style and competition, average score by style, BJCP section averages and batch comparison.
- Brewer **Profile** with click-to-copy fields for registration forms.
- Calendar feed at `/api/calendar.ics`.
- Built-in **Help** guide (`/guide`), also in [app/docs/user-guide.md](app/docs/user-guide.md).
- Delete any beer, and **Delete All Beers**.

### Changed

- The single award field is now the category place plus the Best of Show place. Older awards are carried over.

### Removed

- The Recipe field.

## 1.0.0 (2026-12-15)

First public release.
