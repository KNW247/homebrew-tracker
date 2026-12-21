// Port of _load_full_state() in app/main.py: reads every table and works out what the
// screens show. /api/dashboard, /api/competitions, /api/beers, /api/entries, /api/metrics
// and /api/profile all come from this.

import { pyRound, sortBy, sum, todayIn } from "./pyish.js";
import {
  SCORE_SECTIONS,
  beerArchiveState,
  competitionArchiveState,
  computeBeerPlan,
  computeCompetitionFields,
  computeMetrics,
  computeSummary,
  entryPlaces,
  isMedal,
  judgeSheetTotal,
} from "./logic.js";

// The brewer profile fields, as ProfilePayload in app/main.py.
export const PROFILE_FIELDS = [
  "name", "email", "phone", "address", "clubs", "circuits", "aha_number", "bjcp_id", "mhp_number",
];

async function all(db, sql) {
  const { results } = await db.prepare(sql).all();
  return results;
}

function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const k = keyFn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

export function settingsFrom(env) {
  const tz = String(env.TZ || "").trim().replace(/^:+/, "") || "America/Los_Angeles";
  let maxUploadMb = Number.parseInt(env.MAX_UPLOAD_MB ?? "15", 10);
  if (!Number.isFinite(maxUploadMb)) maxUploadMb = 15;
  return { timezone: tz, maxUploadMb: Math.max(1, maxUploadMb), today: todayIn(tz) };
}

export async function loadFullState(env) {
  const settings = settingsFrom(env);
  const today = settings.today;
  const db = env.DB;
  const [rawComps, rawEntries, rawSheets, rawBeers, rawJudge, profileRows] = await db.batch([
    db.prepare("SELECT * FROM competitions ORDER BY shipping_deadline ASC, id ASC"),
    db.prepare(
      `SELECT e.*, c.name AS competition_name, c.shipping_deadline AS competition_shipping_deadline
       FROM entries e JOIN competitions c ON c.id = e.competition_id
       ORDER BY c.shipping_deadline ASC, e.id DESC`,
    ),
    db.prepare("SELECT * FROM score_sheets ORDER BY uploaded_at DESC, id DESC"),
    db.prepare("SELECT * FROM beers ORDER BY name COLLATE NOCASE ASC, id ASC"),
    db.prepare("SELECT * FROM judge_scores ORDER BY entry_id, id"),
    db.prepare("SELECT value FROM app_settings WHERE key = 'profile'"),
  ]).then((rs) => rs.map((r) => r.results));

  let profile = {};
  if (profileRows.length) {
    try {
      const value = JSON.parse(profileRows[0].value);
      if (value && typeof value === "object" && !Array.isArray(value)) profile = value;
    } catch {
      profile = {};
    }
  }

  const judgeByEntry = groupBy(
    rawJudge.map((s) => ({ ...s, total: judgeSheetTotal(s) })),
    (s) => Number(s.entry_id),
  );
  const sheetsByEntry = groupBy(
    rawSheets.map((s) => ({
      ...s,
      view_url: `/api/score-sheets/${s.id}`,
      download_url: `/api/score-sheets/${s.id}?download=1`,
    })),
    (s) => Number(s.entry_id),
  );

  const entriesByComp = new Map();
  const enrichedEntries = rawEntries.map((entry) => {
    const judges = judgeByEntry.get(Number(entry.id)) || [];
    const totals = judges.map((j) => j.total).filter((t) => t !== null);
    const item = {
      ...entry,
      score_sheets: sheetsByEntry.get(Number(entry.id)) || [],
      judge_scores: judges,
      judge_avg: totals.length ? pyRound(sum(totals) / totals.length, 1) : null,
    };
    const k = Number(entry.competition_id);
    if (!entriesByComp.has(k)) entriesByComp.set(k, []);
    entriesByComp.get(k).push(item);
    return item;
  });

  const enrichedComps = rawComps.map((comp) => {
    const compEntries = entriesByComp.get(Number(comp.id)) || [];
    const enriched = computeCompetitionFields(comp, compEntries, today);
    return { ...enriched, ...competitionArchiveState(enriched, compEntries, today) };
  });
  const compMap = new Map(enrichedComps.map((c) => [Number(c.id), c]));
  for (const entry of enrichedEntries) {
    entry.competition_status = compMap.get(Number(entry.competition_id))?.status ?? "";
  }

  const entriesByBeer = new Map();
  for (const entry of enrichedEntries) {
    if (entry.beer_id === null || entry.beer_id === undefined) continue;
    const comp = compMap.get(Number(entry.competition_id)) || {};
    const k = Number(entry.beer_id);
    if (!entriesByBeer.has(k)) entriesByBeer.set(k, []);
    entriesByBeer.get(k).push({
      entry_id: entry.id,
      competition_id: entry.competition_id,
      competition_name: entry.competition_name,
      shipping_deadline: entry.competition_shipping_deadline,
      competition_status: comp.status ?? "",
      entry_status: entry.entry_status,
      score: entry.score,
      award: entry.award,
      category_place: entry.category_place ?? "None",
      bos_place: entry.bos_place ?? "None",
      score_sheet_count: entry.score_sheets.length,
      judge_scores: entry.judge_scores,
    });
  }

  const beers = rawBeers.map((beer) => {
    const beerEntries = sortBy(entriesByBeer.get(Number(beer.id)) || [], (e) => e.shipping_deadline);
    const scores = beerEntries.filter((e) => e.score !== null && e.score !== undefined).map((e) => Number(e.score));
    const sections = {};
    for (const key of Object.keys(SCORE_SECTIONS)) {
      const vals = beerEntries.flatMap((e) => e.judge_scores.map((j) => j[key])).filter((v) => v !== null && v !== undefined).map(Number);
      sections[key] = vals.length ? pyRound(sum(vals) / vals.length, 1) : null;
    }
    const plan = computeBeerPlan(beer, beerEntries, compMap, today);
    return {
      ...beer,
      ...plan,
      ...beerArchiveState(beer, beerEntries, plan),
      entries: beerEntries,
      entry_count: beerEntries.length,
      avg_score: scores.length ? pyRound(sum(scores) / scores.length, 2) : null,
      best_score: scores.length ? Math.max(...scores) : null,
      award_count: beerEntries.filter((e) => entryPlaces(e).join("|") !== "None|None").length,
      medal_count: beerEntries.filter((e) => isMedal(e)).length,
      section_averages: sections,
    };
  });
  const plans = new Map(beers.map((b) => [Number(b.id), b]));
  for (const entry of enrichedEntries) {
    const plan = entry.beer_id !== null && entry.beer_id !== undefined ? plans.get(Number(entry.beer_id)) : undefined;
    entry.beer_brew_by = plan ? plan.brew_by : null;
    entry.beer_brew_late = Boolean(plan && plan.brew_late);
  }

  const summary = computeSummary(enrichedComps, enrichedEntries);
  summary.total_beers = beers.length;
  const defaults = Object.fromEntries(PROFILE_FIELDS.map((f) => [f, ""]));
  return {
    today,
    timezone: settings.timezone,
    max_upload_mb: settings.maxUploadMb,
    competitions: enrichedComps,
    entries: enrichedEntries,
    beers,
    summary,
    metrics: computeMetrics(enrichedComps, enrichedEntries, beers),
    profile: { ...defaults, ...profile },
  };
}
