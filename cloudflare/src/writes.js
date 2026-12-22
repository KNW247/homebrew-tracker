// Saving changes: a port of the POST / PUT / PATCH / DELETE routes in app/main.py and the
// write functions in app/db.py. Each request checks everything first, then makes all of its
// changes in one D1 batch, which D1 runs as a single transaction: like the Python app, a
// request either saves everything or nothing.

import { loadFullState, settingsFrom } from "./state.js";
import { computeCompetitionFields } from "./logic.js";
import {
  AddBeersPayload,
  ArchivePayload,
  BEER_EXTRA_FIELDS,
  BEER_STATUSES,
  BeerPayload,
  CompetitionFlagsPayload,
  CompetitionPayload,
  CompetitionStatusPayload,
  EntryPayload,
  PLACES,
  ProfilePayload,
  competitionChecks,
  entryNeedsABeer,
} from "./models.js";
import { ValidationError, parseModel } from "./validate.js";
import { ImportError, importCompetitionFromUrl } from "./importer.js";

export class HttpError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

const notFound = (what) => new HttpError(404, `${what} not found`);

const MEDAL_PLACES = ["1st", "2nd", "3rd"];
const COMPETITION_ENTRY_STATUSES = ["Shipped", "Judged"];

// utc_now_iso() in app/db.py: seconds, with +00:00.
export const utcNowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");

// json.dumps() with Python's default separators and ASCII escaping, so the stored profile
// is byte-for-byte what the Python app stores.
function pyJsonDumps(obj) {
  const esc = (s) =>
    JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return `{${Object.entries(obj).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(", ")}}`;
}

// ------------------------------------------------------------------ places and awards

function awardSummary(cat, bos) {
  if (bos && bos !== "None") return "BOS";
  if (MEDAL_PLACES.includes(cat)) return cat;
  if (cat && cat.startsWith("HM")) return "HM";
  return "None";
}

function placesFromAward(award) {
  if (award === "BOS") return ["1st", "1st"];
  if (MEDAL_PLACES.includes(award) || award === "HM") return [award, "None"];
  return ["None", "None"];
}

// _entry_places in app/db.py: [award, category_place, bos_place].
function entryPlacesFor(data) {
  let cat = data.category_place ?? null;
  let bos = data.bos_place ?? null;
  if (cat === null && bos === null) [cat, bos] = placesFromAward(data.award || "None");
  cat = PLACES.includes(cat) ? cat : "None";
  bos = PLACES.includes(bos) ? bos : "None";
  return [awardSummary(cat, bos), cat, bos];
}

// _requested_beer_status in app/db.py.
function requestedBeerStatus(data) {
  if (BEER_STATUSES.includes(data.beer_status)) return data.beer_status;
  if (BEER_STATUSES.includes(data.entry_status)) return data.entry_status;
  return null;
}

// ------------------------------------------------------------------ database helpers

const first = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
const fetchCompetition = (db, id) => first(db, "SELECT * FROM competitions WHERE id = ?", id);
const fetchBeer = (db, id) => first(db, "SELECT * FROM beers WHERE id = ?", id);
const fetchEntry = (db, id) =>
  first(
    db,
    `SELECT e.*, c.name AS competition_name, c.shipping_deadline AS competition_shipping_deadline
     FROM entries e JOIN competitions c ON c.id = e.competition_id WHERE e.id = ?`,
    id,
  );

async function entryExistsFor(db, compId, beerId, excludeEntryId = null) {
  return Boolean(
    await first(db, "SELECT id FROM entries WHERE competition_id = ? AND beer_id = ? AND id IS NOT ?", compId, beerId, excludeEntryId),
  );
}

async function batchNumberTaken(db, number, excludeBeerId) {
  const n = (number || "").trim();
  if (!n) return false;
  return Boolean(await first(db, "SELECT id FROM beers WHERE batch_number = ? AND id IS NOT ?", n, excludeBeerId ?? null));
}

async function checkBatchNumber(db, data, beerId) {
  const number = data.batch_number || "";
  if (await batchNumberTaken(db, number, beerId)) {
    throw new HttpError(409, `Batch number ${number} is already used by another beer`);
  }
}

// A beer id for statements in a batch: a number, or the beer the batch just created.
const NEW_BEER = { sql: "(SELECT MAX(id) FROM beers)" };
const NEW_ENTRY = { sql: "(SELECT MAX(id) FROM entries)" };
const idSql = (ref) => (typeof ref === "object" ? ref.sql : "?");
const idArgs = (ref) => (typeof ref === "object" ? [] : [ref]);

function setBeerStatusStmts(db, beerRef, status, now) {
  return [
    db.prepare(`UPDATE beers SET status = ?, updated_at = ? WHERE id = ${idSql(beerRef)}`).bind(status, now, ...idArgs(beerRef)),
    db
      .prepare(`UPDATE entries SET entry_status = ? WHERE beer_id = ${idSql(beerRef)} AND entry_status NOT IN ('Shipped', 'Judged')`)
      .bind(status, ...idArgs(beerRef)),
  ];
}

function insertBeerStmt(db, data, now) {
  let status = data.status || "Planned";
  if (!BEER_STATUSES.includes(status)) status = "Planned";
  return db
    .prepare(
      "INSERT INTO beers (name, bjcp_style, batch_notes, status, batch_number, bottles_packaged, ready_days, created_at, updated_at) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      data.name,
      data.bjcp_style ?? "",
      data.batch_notes ?? "",
      status,
      (data.batch_number || "").trim(),
      data.bottles_packaged ?? null,
      data.ready_days ?? null,
      now,
      now,
    );
}

function replaceJudgeScoresStmts(db, entryRef, sheets, now) {
  const stmts = [db.prepare(`DELETE FROM judge_scores WHERE entry_id = ${idSql(entryRef)}`).bind(...idArgs(entryRef))];
  for (const s of sheets) {
    stmts.push(
      db
        .prepare(
          "INSERT INTO judge_scores (entry_id, judge_name, aroma, appearance, flavor, mouthfeel, overall, total, created_at) " +
            `VALUES (${idSql(entryRef)}, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(...idArgs(entryRef), (s.judge_name || "").trim(), s.aroma ?? null, s.appearance ?? null, s.flavor ?? null, s.mouthfeel ?? null, s.overall ?? null, s.total ?? null, now),
    );
  }
  return stmts;
}

// insert_entry() in app/db.py, as batch statements. data.beer_id may be missing: then a beer
// is created from beer_name etc. Returns the statements and the index of the entry insert.
function insertEntryStmts(db, data, now, beerRefOverride) {
  const stmts = [];
  let beerRef = beerRefOverride ?? data.beer_id ?? null;
  if (!beerRef) {
    stmts.push(
      insertBeerStmt(db, { name: data.beer_name, bjcp_style: data.bjcp_style ?? "", batch_notes: data.batch_notes ?? "", status: requestedBeerStatus(data) }, now),
    );
    beerRef = NEW_BEER;
  } else if (BEER_STATUSES.includes(data.beer_status)) {
    stmts.push(...setBeerStatusStmts(db, beerRef, data.beer_status, now));
  }
  const requested = data.entry_status ?? null;
  const [award, cat, bos] = entryPlacesFor(data);
  const entryIndex = stmts.length;
  stmts.push(
    db
      .prepare(
        `INSERT INTO entries (competition_id, beer_id, beer_name, bjcp_style, batch_notes, entry_status, score, award,
           category_place, bos_place, judge_notes, created_at, updated_at)
         SELECT ?, b.id, b.name, b.bjcp_style, b.batch_notes,
           CASE WHEN ? IN ('Shipped', 'Judged') THEN ? ELSE b.status END, ?, ?, ?, ?, ?, ?, ?
         FROM beers b WHERE b.id = ${idSql(beerRef)}`,
      )
      .bind(data.competition_id, requested, requested, data.score ?? null, award, cat, bos, data.judge_notes ?? "", now, now, ...idArgs(beerRef)),
  );
  // A beer entered in a new competition is back in play: a hand-set archive or unarchive
  // gives way to the automatic rule again. The same goes for the competition.
  stmts.push(db.prepare(`UPDATE beers SET archive_mode = 'auto' WHERE id = ${idSql(beerRef)}`).bind(...idArgs(beerRef)));
  stmts.push(db.prepare("UPDATE competitions SET archive_mode = 'auto' WHERE id = ?").bind(data.competition_id));
  if (data.judge_scores !== null && data.judge_scores !== undefined) {
    stmts.push(...replaceJudgeScoresStmts(db, NEW_ENTRY, data.judge_scores, now));
  }
  return { stmts, entryIndex };
}

// update_beer() in app/db.py. Only call for a beer that exists.
function updateBeerStmts(db, beerId, data, now) {
  const stmts = [
    db
      .prepare("UPDATE beers SET name = ?, bjcp_style = ?, batch_notes = ?, updated_at = ? WHERE id = ?")
      .bind(data.name, data.bjcp_style ?? "", data.batch_notes ?? "", now, beerId),
  ];
  const extras = {
    batch_number: (data.batch_number || "").trim(),
    bottles_packaged: data.bottles_packaged ?? null,
    ready_days: data.ready_days ?? null,
  };
  for (const field of BEER_EXTRA_FIELDS) {
    if (field in data) stmts.push(db.prepare(`UPDATE beers SET ${field} = ? WHERE id = ?`).bind(extras[field], beerId));
  }
  stmts.push(
    db
      .prepare("UPDATE entries SET beer_name = ?, bjcp_style = ?, batch_notes = ? WHERE beer_id = ?")
      .bind(data.name, data.bjcp_style ?? "", data.batch_notes ?? "", beerId),
  );
  if (BEER_STATUSES.includes(data.status)) stmts.push(...setBeerStatusStmts(db, beerId, data.status, now));
  return stmts;
}

// BeerPayload.to_db(): optional beer fields not sent are left out.
function beerToDb(data, sent) {
  const out = { ...data };
  for (const name of BEER_EXTRA_FIELDS) if (!sent.has(name)) delete out[name];
  return out;
}

const compValues = (d) => [
  d.name, d.organizer, d.location, d.website_url, d.shipping_deadline, d.judging_date,
  d.prep_lead_days, d.ship_lead_days, d.delivery_method || "mail", d.manual_status, d.notes,
  d.entered ? 1 : 0, d.paid ? 1 : 0, d.entry_fee ?? null, d.bottles_per_entry ?? null, d.shipping_cost ?? null,
  d.judging || d.judging_only ? 1 : 0, d.judging_only ? 1 : 0, [...new Set(d.my_judging_dates || [])].sort().join(","),
];

async function findIn(env, listName, id, what) {
  const state = await loadFullState(env);
  const item = state[listName].find((x) => Number(x.id) === id);
  if (!item) throw notFound(what);
  return item;
}

// _unlink_stored_files: called after the rows are deleted, so a failure here only leaves a
// stray file in R2, never a row without its file.
export async function removeStoredFiles(env, names) {
  const keys = names.filter(Boolean);
  if (!keys.length || !env.SHEETS) return;
  for (let i = 0; i < keys.length; i += 1000) await env.SHEETS.delete(keys.slice(i, i + 1000));
}

async function scoreSheetFilesFor(db, sql, ...args) {
  const { results } = await db.prepare(sql).bind(...args).all();
  return results.map((r) => r.stored_filename);
}

// ------------------------------------------------------------------ routes

async function readBody(request) {
  const raw = await request.text();
  if (!raw.trim()) {
    throw new ValidationError([{ type: "missing", loc: ["body"], msg: "Field required", input: null }]);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new ValidationError([{ type: "json_invalid", loc: ["body", 0], msg: "JSON decode error", input: {}, ctx: { error: String(err.message) } }]);
  }
}

function queryBool(url, name) {
  const raw = url.searchParams.get(name);
  if (raw === null) return false;
  const t = raw.trim().toLowerCase();
  if (["1", "on", "t", "true", "y", "yes"].includes(t)) return true;
  if (["0", "off", "f", "false", "n", "no"].includes(t)) return false;
  throw new ValidationError([{ type: "bool_parsing", loc: ["query", name], msg: "Input should be a valid boolean, unable to interpret input", input: raw }]);
}

const ROUTES = [];
const on = (method, pattern, handler, status = 200) => ROUTES.push({ method, re: new RegExp(`^${pattern}$`), handler, status });
const ID = "(\\d+)";

on("POST", "/api/competitions", async ({ db, env, body }) => {
  const { data } = parseModel(body, CompetitionPayload, ["body"], competitionChecks);
  const now = utcNowIso();
  const res = await db
    .prepare(
      `INSERT INTO competitions (name, organizer, location, website_url, shipping_deadline, judging_date, prep_lead_days,
         ship_lead_days, delivery_method, manual_status, notes, entered, paid, entry_fee, bottles_per_entry, shipping_cost,
         judging, judging_only, my_judging_dates, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(...compValues(data), now, now)
    .run();
  const comp = await fetchCompetition(db, res.meta.last_row_id);
  return computeCompetitionFields(comp, [], settingsFrom(env).today);
}, 201);

// Read a competition's web page into form fields. Nothing is saved.
on("POST", "/api/competitions/import", async ({ env, body }) => {
  const { data } = parseModel(body, { url: { type: "str", required: true, minLen: 1, maxLen: 500 } });
  try {
    return await importCompetitionFromUrl(data.url, settingsFrom(env).timezone);
  } catch (err) {
    if (err instanceof ImportError) throw new HttpError(400, err.message);
    throw err;
  }
});

on("PUT", `/api/competitions/${ID}`, async ({ db, env, body, id }) => {
  const { data } = parseModel(body, CompetitionPayload, ["body"], competitionChecks);
  const res = await db
    .prepare(
      `UPDATE competitions SET name = ?, organizer = ?, location = ?, website_url = ?, shipping_deadline = ?, judging_date = ?,
         prep_lead_days = ?, ship_lead_days = ?, delivery_method = ?, manual_status = ?, notes = ?, entered = ?, paid = ?,
         entry_fee = ?, bottles_per_entry = ?, shipping_cost = ?, judging = ?, judging_only = ?, my_judging_dates = ?,
         updated_at = ? WHERE id = ?`,
    )
    .bind(...compValues(data), utcNowIso(), id)
    .run();
  if (!res.meta.changes) throw notFound("Competition");
  return findIn(env, "competitions", id, "Competition");
});

on("PATCH", `/api/competitions/${ID}/status`, async ({ db, env, body, id }) => {
  const { data } = parseModel(body, CompetitionStatusPayload);
  if (!(await fetchCompetition(db, id))) throw notFound("Competition");
  const now = utcNowIso();
  const stmts = [db.prepare("UPDATE competitions SET manual_status = ?, updated_at = ? WHERE id = ?").bind(data.manual_status, now, id)];
  if (data.apply_to_entries && ["shipped", "judged"].includes(data.manual_status)) {
    const status = data.manual_status === "shipped" ? "Shipped" : "Judged";
    const skip = status === "Shipped" ? "('Shipped', 'Judged')" : "('Judged')";
    stmts.push(
      db.prepare(`UPDATE entries SET entry_status = ?, updated_at = ? WHERE competition_id = ? AND entry_status NOT IN ${skip}`).bind(status, now, id),
    );
  }
  await db.batch(stmts);
  return findIn(env, "competitions", id, "Competition");
});

on("PATCH", `/api/competitions/${ID}/flags`, async ({ db, env, body, id }) => {
  const { data } = parseModel(body, CompetitionFlagsPayload);
  const names = ["entered", "paid"].filter((n) => data[n] !== null);
  if (!names.length) {
    if (!(await fetchCompetition(db, id))) throw notFound("Competition");
  } else {
    const res = await db
      .prepare(`UPDATE competitions SET ${names.map((n) => `${n} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
      .bind(...names.map((n) => (data[n] ? 1 : 0)), utcNowIso(), id)
      .run();
    if (!res.meta.changes) throw notFound("Competition");
  }
  return findIn(env, "competitions", id, "Competition");
});

on("PUT", `/api/competitions/${ID}/archive`, async ({ db, env, body, id }) => {
  const { data } = parseModel(body, ArchivePayload);
  const res = await db.prepare("UPDATE competitions SET archive_mode = ?, updated_at = ? WHERE id = ?").bind(data.mode, utcNowIso(), id).run();
  if (!res.meta.changes) throw notFound("Competition");
  return findIn(env, "competitions", id, "Competition");
});

on("DELETE", `/api/competitions/${ID}`, async ({ db, env, id }) => {
  const files = await scoreSheetFilesFor(
    db,
    "SELECT s.stored_filename FROM score_sheets s JOIN entries e ON e.id = s.entry_id WHERE e.competition_id = ?",
    id,
  );
  const res = await db.prepare("DELETE FROM competitions WHERE id = ?").bind(id).run();
  if (!res.meta.changes) throw notFound("Competition");
  await removeStoredFiles(env, files);
  return { deleted: true, removed_files: files.length };
});

on("POST", `/api/competitions/${ID}/entries`, async ({ db, body, id }) => {
  const { data } = parseModel(body, AddBeersPayload);
  if (!(await fetchCompetition(db, id))) throw notFound("Competition");
  const unique = [...new Set(data.beer_ids)];
  const toAdd = [];
  for (const beerId of unique) {
    if (!(await fetchBeer(db, beerId))) throw notFound("Beer");
    if (await entryExistsFor(db, id, beerId)) continue;
    toAdd.push(beerId);
  }
  const now = utcNowIso();
  const stmts = [];
  const entryIndexes = [];
  for (const beerId of toAdd) {
    const { stmts: s, entryIndex } = insertEntryStmts(db, { competition_id: id, beer_id: beerId }, now);
    entryIndexes.push(stmts.length + entryIndex);
    stmts.push(...s);
  }
  const results = stmts.length ? await db.batch(stmts) : [];
  return { added_entry_ids: entryIndexes.map((i) => results[i].meta.last_row_id), skipped: unique.length - toAdd.length };
}, 201);

on("DELETE", `/api/competitions/${ID}/entries`, async ({ db, env, id }) => {
  if (!(await fetchCompetition(db, id))) throw notFound("Competition");
  const files = await scoreSheetFilesFor(
    db,
    "SELECT s.stored_filename FROM score_sheets s JOIN entries e ON e.id = s.entry_id WHERE e.competition_id = ?",
    id,
  );
  const [count] = await db.batch([
    db.prepare("SELECT COUNT(*) AS n FROM entries WHERE competition_id = ?").bind(id),
    db.prepare("DELETE FROM entries WHERE competition_id = ?").bind(id),
  ]);
  await removeStoredFiles(env, files);
  return { removed_entries: count.results[0].n, removed_files: files.length };
});

on("PUT", "/api/profile", async ({ db, body }) => {
  const { data } = parseModel(body, ProfilePayload);
  await db
    .prepare("INSERT INTO app_settings (key, value) VALUES ('profile', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(pyJsonDumps(data))
    .run();
  return data;
});

on("POST", "/api/beers", async ({ db, env, body }) => {
  const { data, sent } = parseModel(body, BeerPayload);
  const compIds = [...new Set(data.competition_ids)];
  for (const compId of compIds) {
    if (!(await fetchCompetition(db, compId))) throw notFound("Competition");
  }
  const beer = beerToDb(data, sent);
  await checkBatchNumber(db, beer, null);
  const now = utcNowIso();
  const stmts = [insertBeerStmt(db, beer, now)];
  for (const compId of compIds) {
    stmts.push(...insertEntryStmts(db, { competition_id: compId }, now, NEW_BEER).stmts);
  }
  const results = await db.batch(stmts);
  return findIn(env, "beers", results[0].meta.last_row_id, "Beer");
}, 201);

on("PUT", `/api/beers/${ID}`, async ({ db, env, body, id }) => {
  const { data, sent } = parseModel(body, BeerPayload);
  const beer = beerToDb(data, sent);
  await checkBatchNumber(db, beer, id);
  if (!(await fetchBeer(db, id))) throw notFound("Beer");
  await db.batch(updateBeerStmts(db, id, beer, utcNowIso()));
  return findIn(env, "beers", id, "Beer");
});

on("PUT", `/api/beers/${ID}/archive`, async ({ db, env, body, id }) => {
  const { data } = parseModel(body, ArchivePayload);
  const res = await db.prepare("UPDATE beers SET archive_mode = ?, updated_at = ? WHERE id = ?").bind(data.mode, utcNowIso(), id).run();
  if (!res.meta.changes) throw notFound("Beer");
  return findIn(env, "beers", id, "Beer");
});

on("DELETE", "/api/beers", async ({ db, env }) => {
  const files = await scoreSheetFilesFor(db, "SELECT stored_filename FROM score_sheets");
  // D1's change count includes rows removed by ON DELETE CASCADE, so count the rows first.
  const [entries, beers] = await db.batch([
    db.prepare("SELECT COUNT(*) AS n FROM entries"),
    db.prepare("SELECT COUNT(*) AS n FROM beers"),
    db.prepare("DELETE FROM entries"),
    db.prepare("DELETE FROM beers"),
  ]);
  await removeStoredFiles(env, files);
  return { deleted_beers: beers.results[0].n, removed_entries: entries.results[0].n, removed_files: files.length };
});

on("DELETE", `/api/beers/${ID}`, async ({ db, env, id, url }) => {
  const force = queryBool(url, "force");
  if (!(await fetchBeer(db, id))) throw notFound("Beer");
  const { n } = await first(db, "SELECT COUNT(*) AS n FROM entries WHERE beer_id = ?", id);
  if (n && !force) {
    throw new HttpError(409, `This beer is entered in ${n} competition(s). Remove those entries first.`);
  }
  const files = await scoreSheetFilesFor(
    db,
    "SELECT s.stored_filename FROM score_sheets s JOIN entries e ON e.id = s.entry_id WHERE e.beer_id = ?",
    id,
  );
  await db.batch([db.prepare("DELETE FROM entries WHERE beer_id = ?").bind(id), db.prepare("DELETE FROM beers WHERE id = ?").bind(id)]);
  await removeStoredFiles(env, files);
  return { deleted: true, removed_entries: n, removed_files: files.length };
});

on("POST", "/api/entries", async ({ db, body }) => {
  const { data } = parseModel(body, EntryPayload, ["body"], entryNeedsABeer);
  if (!(await fetchCompetition(db, data.competition_id))) throw notFound("Competition");
  if (data.beer_id !== null) {
    if (!(await fetchBeer(db, data.beer_id))) throw notFound("Beer");
    if (await entryExistsFor(db, data.competition_id, data.beer_id)) {
      throw new HttpError(409, "That beer is already entered in this competition");
    }
  }
  const { stmts, entryIndex } = insertEntryStmts(db, data, utcNowIso());
  const results = await db.batch(stmts);
  const entry = await fetchEntry(db, results[entryIndex].meta.last_row_id);
  return { ...entry, score_sheets: [] };
}, 201);

on("PUT", `/api/entries/${ID}`, async ({ db, env, body, id }) => {
  const { data } = parseModel(body, EntryPayload, ["body"], entryNeedsABeer);
  const existing = await fetchEntry(db, id);
  if (!existing) throw notFound("Entry");
  if (!(await fetchCompetition(db, data.competition_id))) throw notFound("Competition");
  const now = utcNowIso();
  const stmts = [];
  let beerId = data.beer_id;
  if (beerId === null) {
    // Older clients send the beer's fields instead of a beer: update that beer.
    beerId = Number(existing.beer_id);
    if (!(await fetchBeer(db, beerId))) throw new HttpError(500, "Internal Server Error");
    stmts.push(...updateBeerStmts(db, beerId, { name: data.beer_name, bjcp_style: data.bjcp_style, batch_notes: data.batch_notes }, now));
  } else if (!(await fetchBeer(db, beerId))) {
    throw notFound("Beer");
  }
  if (await entryExistsFor(db, data.competition_id, beerId, id)) {
    throw new HttpError(409, "That beer is already entered in this competition");
  }
  // update_entry() in app/db.py: a brewing status goes on the beer; Shipped and Judged stay here.
  const requested = requestedBeerStatus(data);
  if (requested) stmts.push(...setBeerStatusStmts(db, beerId, requested, now));
  const entryStatus = data.entry_status;
  const [award, cat, bos] = entryPlacesFor(data);
  stmts.push(
    db
      .prepare(
        `UPDATE entries SET competition_id = ?, beer_id = b.id, beer_name = b.name, bjcp_style = b.bjcp_style,
           batch_notes = b.batch_notes, entry_status = CASE WHEN ? IN ('Shipped', 'Judged') THEN ? ELSE b.status END,
           score = ?, award = ?, category_place = ?, bos_place = ?, judge_notes = ?, updated_at = ?
         FROM (SELECT * FROM beers WHERE id = ?) AS b WHERE entries.id = ?`,
      )
      .bind(data.competition_id, entryStatus, entryStatus, data.score, award, cat, bos, data.judge_notes, now, beerId, id),
  );
  if (data.judge_scores !== null) stmts.push(...replaceJudgeScoresStmts(db, id, data.judge_scores, now));
  await db.batch(stmts);
  return findIn(env, "entries", id, "Entry");
});

on("DELETE", `/api/entries/${ID}`, async ({ db, env, id }) => {
  const files = await scoreSheetFilesFor(db, "SELECT stored_filename FROM score_sheets WHERE entry_id = ?", id);
  const res = await db.prepare("DELETE FROM entries WHERE id = ?").bind(id).run();
  if (!res.meta.changes) throw notFound("Entry");
  await removeStoredFiles(env, files);
  return { deleted: true, removed_files: files.length };
});

// Returns a Response, or null when no write route matches the path.
export async function handleWrite(request, env, path, json) {
  const matches = ROUTES.map((r) => ({ r, m: path.match(r.re) })).filter((x) => x.m);
  if (!matches.length) return null;
  const hit = matches.find((x) => x.r.method === request.method);
  if (!hit) return null;
  const url = new URL(request.url);
  try {
    const body = ["POST", "PUT", "PATCH"].includes(request.method) ? await readBody(request) : undefined;
    const id = hit.m[1] !== undefined ? Number(hit.m[1]) : undefined;
    const result = await hit.r.handler({ db: env.DB, env, body, id, url, request });
    return json(result, hit.r.status);
  } catch (err) {
    if (err instanceof HttpError) return json({ detail: err.detail }, err.status);
    if (err instanceof ValidationError) return json({ detail: err.errors }, 422);
    throw err;
  }
}

// Paths of write routes, so the router can tell "wrong method" from "no such page".
export const writePathMatches = (path) => ROUTES.some((r) => r.re.test(path));
