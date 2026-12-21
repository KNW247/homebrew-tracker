-- Made-up sample data for trying the app. Every name here is invented.
-- Loaded only into an empty database (see scripts/deploy.mjs), never over real data.

INSERT INTO competitions (id, name, organizer, location, website_url, shipping_deadline, judging_date,
  prep_lead_days, ship_lead_days, delivery_method, manual_status, notes, created_at, updated_at,
  entered, paid, entry_fee, bottles_per_entry, shipping_cost, archive_mode) VALUES
 (1, 'Harvest Moon Homebrew Open', 'Riverbend Brew Club', 'Riverbend, CA', 'https://example.com/harvest-moon', '2025-09-12', '2025-10-04', 28, 5, 'mail', 'auto', '', '2025-07-01T17:00:00+00:00', '2025-10-20T17:00:00+00:00', 1, 1, 12, 2, 20, 'auto'),
 (2, 'Valley Fermentation Classic', 'Valley Fermenters Club', 'Riverbend, CA', 'https://example.com/valley', '2026-03-14', '2026-03-28', 28, 5, 'mail', 'auto', '', '2026-01-10T17:00:00+00:00', '2026-04-02T17:00:00+00:00', 1, 1, 15, 2, 30, 'auto'),
 (3, 'Spring Hop Fest', 'Hop Hollow Homebrewers', 'Pine Grove, OR', 'https://example.com/spring-hop', '2026-05-02', '2026-05-16', 28, 5, 'mail', 'auto', '', '2026-03-01T17:00:00+00:00', '2026-05-20T17:00:00+00:00', 1, 1, 15, 2, 25, 'auto'),
 (4, 'Summer Lager Open', 'Coldside Brewers Guild', 'Lakeview, WA', 'https://example.com/summer-lager', '2026-08-08', '2026-08-22', 28, 5, 'mail', 'auto', 'Lagers only.', '2026-06-01T17:00:00+00:00', '2026-08-25T17:00:00+00:00', 1, 1, 18, 3, 35, 'auto'),
 (5, 'Autumn Cask Challenge', 'Barrelhouse Society', 'Oak Flats, CA', 'https://example.com/autumn-cask', '2026-10-17', '2026-11-07', 28, 5, 'mail', 'auto', '', '2026-08-15T17:00:00+00:00', '2026-11-10T17:00:00+00:00', 1, 1, 15, 2, 30, 'auto'),
 (6, 'Winter Warmer Invitational', 'Snowline Zymurgists', 'Ridgeview, NV', 'https://example.com/winter-warmer', '2027-01-23', '2027-02-06', 28, 5, 'mail', 'auto', '', '2026-11-20T17:00:00+00:00', '2026-11-20T17:00:00+00:00', 1, 0, 12, 2, NULL, 'auto'),
 (7, 'Coastal Homebrew Cup', 'Tidewater Brewers', 'Seabright, CA', 'https://example.com/coastal', '2027-02-20', '2027-03-06', 28, 5, 'mail', 'auto', '', '2026-12-01T17:00:00+00:00', '2026-12-01T17:00:00+00:00', 0, 0, 14, 2, NULL, 'auto'),
 (8, 'Desert Sun Pro-Am', 'Mesa Mashers', 'Red Rock, AZ', 'https://example.com/desert-sun', '2027-03-27', '2027-04-10', 28, 5, 'dropoff', 'auto', 'Drop off at Mesa Brewing.', '2026-12-05T17:00:00+00:00', '2026-12-05T17:00:00+00:00', 0, 0, 20, 3, NULL, 'auto');

INSERT INTO beers (id, name, bjcp_style, batch_notes, status, created_at, updated_at, batch_number, bottles_packaged, ready_days, archive_mode) VALUES
 (1, 'Ridgeback IPA', '21A American IPA', 'Citra and Mosaic.', 'Packaged', '2025-07-01T17:00:00+00:00', '2025-08-01T17:00:00+00:00', 'B-097', 6, NULL, 'auto'),
 (2, 'Cedar Hollow Pale', '18B American Pale Ale', 'First batch.', 'Packaged', '2026-01-10T17:00:00+00:00', '2026-02-10T17:00:00+00:00', 'B-101', 4, NULL, 'auto'),
 (3, 'Old Stump Porter', '20A American Porter', '', 'Packaged', '2026-01-10T17:00:00+00:00', '2026-02-10T17:00:00+00:00', 'B-102', 12, NULL, 'auto'),
 (4, 'Foxglove Saison', '25B Saison', 'Dupont-style yeast, fermented warm.', 'Packaged', '2026-03-01T17:00:00+00:00', '2026-04-01T17:00:00+00:00', 'B-104', 12, NULL, 'auto'),
 (5, 'Cedar Hollow Pale', '18B American Pale Ale', 'Rebrew with softer water and more late hops.', 'Packaged', '2026-03-01T17:00:00+00:00', '2026-04-01T17:00:00+00:00', 'B-108', 12, NULL, 'auto'),
 (6, 'Lantern Light Helles', '4A Munich Helles', 'Decoction, lagered 6 weeks.', 'Packaged', '2026-06-01T17:00:00+00:00', '2026-07-01T17:00:00+00:00', 'B-110', 18, 56, 'auto'),
 (7, 'Harvest Moon Märzen', '6A Märzen', '', 'Brewing', '2026-12-01T17:00:00+00:00', '2026-12-10T17:00:00+00:00', 'B-115', NULL, NULL, 'auto'),
 (8, 'Blackbird Stout', '16A Sweet Stout', 'Lactose, cocoa nibs.', 'Planned', '2026-12-05T17:00:00+00:00', '2026-12-05T17:00:00+00:00', '', NULL, NULL, 'auto');

INSERT INTO entries (id, competition_id, beer_id, beer_name, bjcp_style, batch_notes, entry_status, score, award, judge_notes, created_at, updated_at, category_place, bos_place) VALUES
 (1, 1, 1, 'Ridgeback IPA', '21A American IPA', 'Citra and Mosaic.', 'Judged', 34, 'None', 'A bit of oxidation.', '2025-07-01T17:00:00+00:00', '2025-10-05T17:00:00+00:00', 'None', 'None'),
 (2, 2, 2, 'Cedar Hollow Pale', '18B American Pale Ale', 'First batch.', 'Judged', 36, 'None', 'Water too hard.', '2026-01-10T17:00:00+00:00', '2026-03-29T17:00:00+00:00', 'None', 'None'),
 (3, 2, 3, 'Old Stump Porter', '20A American Porter', '', 'Judged', 41, '1st', '', '2026-01-10T17:00:00+00:00', '2026-03-29T17:00:00+00:00', '1st', 'None'),
 (4, 3, 5, 'Cedar Hollow Pale', '18B American Pale Ale', 'Rebrew with softer water and more late hops.', 'Judged', 42, 'BOS', '', '2026-03-01T17:00:00+00:00', '2026-05-17T17:00:00+00:00', '1st', 'HM 1st'),
 (5, 3, 4, 'Foxglove Saison', '25B Saison', 'Dupont-style yeast, fermented warm.', 'Judged', 38, '3rd', '', '2026-03-01T17:00:00+00:00', '2026-05-17T17:00:00+00:00', '3rd', 'None'),
 (6, 4, 6, 'Lantern Light Helles', '4A Munich Helles', 'Decoction, lagered 6 weeks.', 'Judged', 44, 'BOS', 'Judges loved it.', '2026-06-01T17:00:00+00:00', '2026-08-23T17:00:00+00:00', '1st', '1st'),
 (7, 4, 5, 'Cedar Hollow Pale', '18B American Pale Ale', 'Rebrew with softer water and more late hops.', 'Judged', 40, '2nd', '', '2026-06-01T17:00:00+00:00', '2026-08-23T17:00:00+00:00', '2nd', 'None'),
 (8, 5, 6, 'Lantern Light Helles', '4A Munich Helles', 'Decoction, lagered 6 weeks.', 'Judged', 41, 'BOS', '', '2026-08-15T17:00:00+00:00', '2026-11-08T17:00:00+00:00', '1st', 'HM 2nd'),
 (9, 5, 3, 'Old Stump Porter', '20A American Porter', '', 'Judged', 39, '2nd', '', '2026-08-15T17:00:00+00:00', '2026-11-08T17:00:00+00:00', '2nd', 'None'),
 (10, 5, 4, 'Foxglove Saison', '25B Saison', 'Dupont-style yeast, fermented warm.', 'Judged', 35, 'None', 'Phenols too strong.', '2026-08-15T17:00:00+00:00', '2026-11-08T17:00:00+00:00', 'None', 'None'),
 (11, 6, 6, 'Lantern Light Helles', '4A Munich Helles', 'Decoction, lagered 6 weeks.', 'Packaged', NULL, 'None', '', '2026-11-20T17:00:00+00:00', '2026-11-20T17:00:00+00:00', 'None', 'None'),
 (12, 6, 3, 'Old Stump Porter', '20A American Porter', '', 'Packaged', NULL, 'None', '', '2026-11-20T17:00:00+00:00', '2026-11-20T17:00:00+00:00', 'None', 'None'),
 (13, 6, 1, 'Ridgeback IPA', '21A American IPA', 'Citra and Mosaic.', 'Packaged', NULL, 'None', '', '2026-11-20T17:00:00+00:00', '2026-11-20T17:00:00+00:00', 'None', 'None'),
 (14, 7, 5, 'Cedar Hollow Pale', '18B American Pale Ale', 'Rebrew with softer water and more late hops.', 'Packaged', NULL, 'None', '', '2026-12-01T17:00:00+00:00', '2026-12-01T17:00:00+00:00', 'None', 'None'),
 (15, 7, 7, 'Harvest Moon Märzen', '6A Märzen', '', 'Brewing', NULL, 'None', '', '2026-12-01T17:00:00+00:00', '2026-12-01T17:00:00+00:00', 'None', 'None'),
 (16, 8, 8, 'Blackbird Stout', '16A Sweet Stout', 'Lactose, cocoa nibs.', 'Planned', NULL, 'None', '', '2026-12-05T17:00:00+00:00', '2026-12-05T17:00:00+00:00', 'None', 'None'),
 (17, 8, 4, 'Foxglove Saison', '25B Saison', 'Dupont-style yeast, fermented warm.', 'Packaged', NULL, 'None', '', '2026-12-05T17:00:00+00:00', '2026-12-05T17:00:00+00:00', 'None', 'None');

INSERT INTO judge_scores (entry_id, judge_name, aroma, appearance, flavor, mouthfeel, overall, created_at) VALUES
 (2, 'Judge A', 8, 2, 14, 3.5, 7, '2026-03-29T17:00:00+00:00'),
 (2, 'Judge B', 9.5, 2, 15, 3.5, 7.5, '2026-03-29T17:00:00+00:00'),
 (4, 'Judge C', 10, 2.5, 17, 4, 8.5, '2026-05-17T17:00:00+00:00'),
 (4, 'Judge D', 9.5, 2.5, 16, 4, 8, '2026-05-17T17:00:00+00:00'),
 (6, 'Judge E', 11, 3, 18, 4.5, 9, '2026-08-23T17:00:00+00:00'),
 (7, 'Judge F', 9.5, 2.5, 16, 4, 8, '2026-08-23T17:00:00+00:00'),
 (8, 'Judge G', 10, 2.5, 16.5, 4, 8.5, '2026-11-08T17:00:00+00:00');

INSERT INTO app_settings (key, value) VALUES
 ('profile', '{"name": "Sample Brewer", "email": "brewer@example.com", "phone": "", "address": "123 Sample St\nRiverbend, CA 90000", "clubs": "Riverbend Brew Club", "circuits": "", "aha_number": "000000", "bjcp_id": "", "mhp_number": ""}');
