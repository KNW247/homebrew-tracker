# Changelog

## 1.3.1 (2026-12-18)

### Changed

- The Help guide has a new section on the footer: the version, release notes, issue tracker and changelog links.
- README: refreshed screenshots showing the current interface (More ▾ menu, hidden costs, footer), features list updated for printable lists, hidden costs, restore and the footer, and new Support and License section.

## 1.3.0 (2026-12-18)

### Added

- A footer at the bottom of every page with the app version (linked to its release notes), who made it, the GPL-3.0 license, and links to the source on GitHub, the issue tracker, this changelog and Help. It is hidden when printing.
- `/api/health` and `/api/dashboard` now report the app version. The version lives in one place, `app/__init__.py`.

## 1.2.0 (2026-12-17)

### Added

- **Restore** in Export & Backup: replace all data from a .zip backup or a .json export. The current database is kept first as `before-restore-<date>-<time>.db` in the data folder.
- Printable **Bottling list** and **Packing list** for each competition, under **More ▾** on its card.
- **Print Lists…** on the Beers tab: an all-beers bottling list and an itemized shipping list (one tick box per bottle) for the competitions you choose. Ones marked Entered or Paid are chosen for you.
- Marking a competition Shipped or Judged asks whether to mark its beers the same way.
- Costs (fees, shipping, money spent, cost per medal) are hidden behind spoilers until you click one.

### Changed

- Competition cards show only **+ Add Beers** and **Edit**. Status changes, printable lists, Remove All Beers and Delete are in the **More ▾** menu.

### Fixed

- The Export & Backup dialog no longer overflows: the calendar link wraps and its two buttons fit.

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
