// Port of app/logic.py (calculations only). Keep this file in step with logic.py: each
// function here has the same name in snake_case there, and the same rules.

import { pyRound, casefold, sortBy, sum, dayNumber, isoFromDay, parseIsoDate } from "./pyish.js";

export const ENTRY_STATUSES = ["Planned", "Brewing", "Conditioning", "Packaged", "Shipped", "Judged"];
export const AWARDS = ["None", "1st", "2nd", "3rd", "HM", "BOS"];
export const MEDAL_PLACES = ["1st", "2nd", "3rd"];
export const SCORE_SECTIONS = { aroma: 12, appearance: 3, flavor: 20, mouthfeel: 5, overall: 10 };
export const FOLLOWUP_DAYS_WITHOUT_JUDGING_DATE = 14;
export const COMPETITION_ARCHIVE_DAYS = 14;
export const COMPETITION_BADGES = ["Prep Soon", "Pack & Ship", "Shipped", "Judged", "Overdue", "Upcoming"];

export function entryPlaces(entry) {
  const cat = entry.category_place;
  const bos = entry.bos_place;
  if ((cat === null || cat === undefined) && (bos === null || bos === undefined)) {
    const award = entry.award || "None";
    if (award === "BOS") return ["1st", "1st"];
    if (MEDAL_PLACES.includes(award) || award === "HM") return [award, "None"];
    return ["None", "None"];
  }
  return [cat || "None", bos || "None"];
}

export function hasPlacing(entry) {
  const [cat, bos] = entryPlaces(entry);
  return cat !== "None" || bos !== "None";
}

export function isMedal(entry) {
  const [cat, bos] = entryPlaces(entry);
  return MEDAL_PLACES.includes(cat) || MEDAL_PLACES.includes(bos);
}

const STYLE_READY_DAYS = {
  "9A": 70, "9B": 90, "9C": 70,
  "10": 21, "11": 21, "12": 21, "12C": 28, "13": 28, "14": 28, "15": 28, "16": 28,
  "17A": 42, "17B": 90, "17C": 60, "17D": 120,
  "18": 21, "19": 21, "19B": 35, "20": 28, "20C": 90,
  "21": 21, "21C": 14, "22A": 28, "22B": 42, "22C": 120, "22D": 120,
  "23": 180, "23A": 28, "23G": 28,
  "24": 28, "25": 35, "25C": 49, "26": 35, "26C": 56, "26D": 70, "27": 35,
  "28": 180, "28D": 28, "29": 42, "30": 42, "31": 35, "32": 42, "33": 90, "34": 42,
};
const LAGER_READY_DAYS = 42;
const DEFAULT_READY_DAYS = 35;
// Python's \b after the letter: the next character is not a word character.
const STYLE_CODE_RE = /^\s*(\d{1,2})\s*([A-Za-z])?(?![A-Za-z0-9_])/;

export function styleReadyDays(style) {
  const match = STYLE_CODE_RE.exec(style || "");
  if (!match) return DEFAULT_READY_DAYS;
  const number = Number(match[1]);
  const letter = (match[2] || "").toUpperCase();
  for (const key of [`${number}${letter}`, String(number)]) {
    if (key in STYLE_READY_DAYS) return STYLE_READY_DAYS[key];
  }
  if (number >= 1 && number <= 8) return LAGER_READY_DAYS;
  return DEFAULT_READY_DAYS;
}

const blank = (v) => v === null || v === undefined || v === "";

export function computeBeerPlan(beer, beerEntries, comps, today) {
  const ready = beer.ready_days;
  const readyDays = !blank(ready) ? Math.trunc(Number(ready)) : styleReadyDays(beer.bjcp_style);
  let brewBy = null;
  let bottlesUsed = 0;
  let bottlesNeeded = 0;
  for (const entry of beerEntries) {
    const comp = comps.get(Number(entry.competition_id));
    if (!comp) continue;
    const perEntry = Math.trunc(Number(comp.bottles_per_entry || 0));
    if (["Shipped", "Judged"].includes(entry.entry_status) || ["Shipped", "Judged"].includes(comp.status)) {
      bottlesUsed += perEntry;
      continue;
    }
    if (comp.needs_followup) continue;
    bottlesNeeded += perEntry;
    const by = dayNumber(comp.target_ship_date) - readyDays;
    brewBy = brewBy === null || by < brewBy ? by : brewBy;
  }
  const packaged = beer.bottles_packaged;
  const bottlesLeft = blank(packaged) ? null : Math.trunc(Number(packaged)) - bottlesUsed;
  const bottlesFree = bottlesLeft === null ? null : bottlesLeft - bottlesNeeded;
  const planned = (beer.status || "Planned") === "Planned";
  const todayDay = dayNumber(today);
  return {
    ready_days_effective: readyDays,
    ready_days_is_estimate: blank(ready),
    brew_by: brewBy !== null ? isoFromDay(brewBy) : null,
    days_to_brew_by: brewBy !== null ? brewBy - todayDay : null,
    brew_late: Boolean(brewBy !== null && planned && todayDay > brewBy),
    bottles_used: bottlesUsed,
    bottles_needed: bottlesNeeded,
    bottles_left: bottlesLeft,
    bottles_reserved: bottlesNeeded,
    bottles_free: bottlesFree,
    bottles_short: Boolean(bottlesFree !== null && bottlesFree < 0),
  };
}

export function beerArchiveState(beer, beerEntries, plan) {
  const mode = beer.archive_mode || "auto";
  if (mode === "archived") return { archived: true, archive_reason: "manual" };
  if (mode === "active") return { archived: false, archive_reason: "" };
  const judged =
    beerEntries.length > 0 &&
    beerEntries.every((e) => e.entry_status === "Judged" || e.competition_status === "Judged");
  if (judged) return { archived: true, archive_reason: "judged" };
  const left = plan.bottles_left;
  if (left !== null && left !== undefined && left <= 0 && !plan.bottles_needed && beer.status === "Packaged") {
    return { archived: true, archive_reason: "bottles" };
  }
  return { archived: false, archive_reason: "" };
}

// judging_days() in app/logic.py: the brewer's judging days as day numbers, sorted, no repeats.
export function judgingDays(comp) {
  const days = String(comp.my_judging_dates || "")
    .split(",")
    .map((t) => parseIsoDate(t.trim()))
    .filter((d) => d !== null);
  return [...new Set(days)].sort((a, b) => a - b);
}

export function competitionArchiveState(comp, entries, today) {
  const mode = comp.archive_mode || "auto";
  if (mode === "archived") return { archived: true, archive_reason: "manual" };
  if (mode === "active" || comp.status !== "Judged") return { archived: false, archive_reason: "" };
  let judgedOn = parseIsoDate(comp.judging_date) ?? parseIsoDate(comp.shipping_deadline);
  const myDays = judgingDays(comp);
  if (comp.judging_only && myDays.length) judgedOn = myDays[myDays.length - 1];
  const days = judgedOn !== null ? dayNumber(today) - judgedOn : 0;
  let scored = entries.length > 0 && entries.every((e) => (e.score !== null && e.score !== undefined) || hasPlacing(e));
  // A competition only judged has no results to wait for.
  if (comp.judging_only && !entries.length) scored = true;
  if (scored && days >= COMPETITION_ARCHIVE_DAYS) return { archived: true, archive_reason: "results" };
  return { archived: false, archive_reason: "" };
}

// judge_sheet_total() in app/logic.py: the sum of the sections entered, or, with no
// sections, the total typed in on its own.
export function judgeSheetTotal(sheet) {
  const values = Object.keys(SCORE_SECTIONS).map((k) => sheet[k]);
  if (values.every((v) => v === null || v === undefined)) {
    return sheet.total === null || sheet.total === undefined ? null : Number(sheet.total);
  }
  return sum(values.filter((v) => v !== null && v !== undefined).map(Number));
}

export function computeCompetitionFields(compIn, entries, today) {
  let comp = compIn;
  const shipping = dayNumber(comp.shipping_deadline);
  const judging = parseIsoDate(comp.judging_date);
  const prepLead = Math.trunc(Number(comp.prep_lead_days));
  const shipLead = Math.trunc(Number(comp.ship_lead_days));
  const t = dayNumber(today);

  const prep = shipping - prepLead;
  const targetShip = shipping - shipLead;
  const daysRemaining = shipping - t;

  const manual = String(comp.manual_status || "auto").toLowerCase();
  const allJudged = entries.length > 0 && entries.every((e) => e.entry_status === "Judged");
  const allShippedOrJudged = entries.length > 0 && entries.every((e) => ["Shipped", "Judged"].includes(e.entry_status));

  if (comp.entered !== null && comp.entered !== undefined) {
    comp = { ...comp, entered: Boolean(comp.entered), paid: Boolean(comp.paid) };
  }
  const judgingOnly = Boolean(comp.judging_only);
  const myDays = judgingDays(comp);
  if (comp.judging !== null && comp.judging !== undefined) {
    comp = { ...comp, judging: Boolean(comp.judging) || judgingOnly, judging_only: judgingOnly };
  }
  const nextDay = myDays.find((d) => d >= t) ?? null;

  let status;
  if (judgingOnly) {
    // Nothing to package or ship: upcoming until the last judging day has passed.
    const lastDay = myDays.length ? myDays[myDays.length - 1] : judging ?? shipping;
    status = manual === "judged" || t > lastDay ? "Judged" : "Upcoming";
  } else if (manual === "judged" || allJudged) status = "Judged";
  else if (manual === "shipped" || allShippedOrJudged) status = judging !== null && t > judging ? "Judged" : "Shipped";
  else if (t > shipping) status = "Overdue";
  else if (t >= targetShip) status = "Pack & Ship";
  else if (t >= prep) status = "Prep Soon";
  else status = "Upcoming";

  const scores = entries.filter((e) => e.score !== null && e.score !== undefined).map((e) => Number(e.score));
  const awards = entries.filter((e) => hasPlacing(e));
  const needsFollowup =
    !judgingOnly &&
    status === "Overdue" &&
    ((judging !== null && t > judging) || (judging === null && daysRemaining < -FOLLOWUP_DAYS_WITHOUT_JUDGING_DATE));
  const fee = comp.entry_fee;
  const perEntry = comp.bottles_per_entry;

  return {
    ...comp,
    prep_date: isoFromDay(prep),
    target_ship_date: isoFromDay(targetShip),
    days_remaining: daysRemaining,
    days_to_prep: prep - t,
    days_to_target_ship: targetShip - t,
    days_to_judging: judging !== null ? judging - t : null,
    status,
    entry_count: entries.length,
    scored_count: scores.length,
    avg_score: scores.length ? pyRound(sum(scores) / scores.length, 2) : null,
    award_count: awards.length,
    medal_count: entries.filter((e) => isMedal(e)).length,
    needs_followup: needsFollowup,
    fees_total: fee !== null && fee !== undefined ? pyRound(Number(fee) * entries.length, 2) : null,
    bottles_total: perEntry !== null && perEntry !== undefined ? Math.trunc(Number(perEntry)) * entries.length : null,
    my_judging_days: myDays.map(isoFromDay),
    next_judging_day: nextDay !== null ? isoFromDay(nextDay) : null,
    days_to_next_judging: nextDay !== null ? nextDay - t : null,
  };
}

export function computeSummary(allCompetitions, entries) {
  const compStatusCounts = Object.fromEntries(COMPETITION_BADGES.map((b) => [b, 0]));
  // Competitions only judged aren't entered, so they stay out of the competition counts.
  const judgingUpcoming = allCompetitions.filter((c) => c.next_judging_day).length;
  const competitions = allCompetitions.filter((c) => !c.judging_only);
  for (const comp of competitions) {
    if (comp.status in compStatusCounts) compStatusCounts[comp.status] += 1;
  }
  const entryStatusCounts = Object.fromEntries(ENTRY_STATUSES.map((s) => [s, 0]));
  const awardCounts = Object.fromEntries(AWARDS.filter((a) => a !== "None").map((a) => [a, 0]));
  const scores = [];
  let scoreSheetCount = 0;
  for (const entry of entries) {
    if (entry.entry_status in entryStatusCounts) entryStatusCounts[entry.entry_status] += 1;
    if (entry.score !== null && entry.score !== undefined) scores.push(Number(entry.score));
    const [cat, bos] = entryPlaces(entry);
    if (bos !== "None") awardCounts.BOS += 1;
    if (MEDAL_PLACES.includes(cat)) awardCounts[cat] += 1;
    else if (cat.startsWith("HM")) awardCounts.HM += 1;
    scoreSheetCount += (entry.score_sheets || []).length;
  }
  return {
    total_competitions: competitions.length,
    comp_status_counts: compStatusCounts,
    total_entries: entries.length,
    entry_status_counts: entryStatusCounts,
    scored_entries: scores.length,
    average_score: scores.length ? pyRound(sum(scores) / scores.length, 2) : null,
    highest_score: scores.length ? Math.max(...scores) : null,
    total_awards: entries.filter((e) => hasPlacing(e)).length,
    total_medals: entries.filter((e) => isMedal(e)).length,
    award_counts: awardCounts,
    score_sheet_count: scoreSheetCount,
    judging_upcoming: judgingUpcoming,
  };
}

const avg = (values) => (values.length ? pyRound(sum(values) / values.length, 2) : null);
const resultDate = (comp) => comp.judging_date || comp.shipping_deadline || "";
const isSpent = (comp, entries) =>
  Boolean(comp.entered || comp.paid) || entries.some((e) => ["Shipped", "Judged"].includes(e.entry_status));

export function computeMetrics(competitions, entries, beers) {
  const compMap = new Map(competitions.map((c) => [Number(c.id), c]));
  const entriesByComp = new Map();
  for (const e of entries) {
    const k = Number(e.competition_id);
    if (!entriesByComp.has(k)) entriesByComp.set(k, []);
    entriesByComp.get(k).push(e);
  }
  const hasScore = (e) => e.score !== null && e.score !== undefined;
  const judged = entries.filter((e) => e.entry_status === "Judged" || hasScore(e) || hasPlacing(e));
  const scored = entries.filter(hasScore);
  const medals = entries.filter((e) => isMedal(e));

  const group = (keyFn) => {
    const groups = new Map();
    for (const e of judged) {
      const key = keyFn(e);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, { name: key, entries: 0, medals: 0, placings: 0, bos: 0, scores: [] });
      const g = groups.get(key);
      g.entries += 1;
      g.medals += isMedal(e) ? 1 : 0;
      g.placings += hasPlacing(e) ? 1 : 0;
      g.bos += entryPlaces(e)[1] !== "None" ? 1 : 0;
      if (hasScore(e)) g.scores.push(Number(e.score));
    }
    const out = [];
    for (const g of groups.values()) {
      const { scores, ...rest } = g;
      out.push({
        ...rest,
        avg_score: avg(scores),
        best_score: scores.length ? Math.max(...scores) : null,
        medal_rate: rest.entries ? pyRound(rest.medals / rest.entries, 3) : null,
      });
    }
    return sortBy(out, (g) => [-g.medals, -g.placings, -(g.avg_score || 0), casefold(g.name)]);
  };

  const byBeer = group((e) => e.beer_name || "");
  const byStyle = group((e) => String(e.bjcp_style || "").trim() || "No style");
  const byComp = group((e) => compMap.get(Number(e.competition_id))?.name ?? "");

  const trend = sortBy(
    scored.map((e) => {
      const comp = compMap.get(Number(e.competition_id)) || {};
      return {
        date: resultDate(comp),
        score: Number(e.score),
        beer_name: e.beer_name ?? "",
        competition_name: comp.name ?? "",
        entry_id: e.id,
      };
    }),
    (t) => [t.date, t.entry_id],
  );

  let fees = 0;
  let shipping = 0;
  for (const comp of competitions) {
    const compEntries = entriesByComp.get(Number(comp.id)) || [];
    if (!isSpent(comp, compEntries)) continue;
    if (comp.entry_fee !== null && comp.entry_fee !== undefined) fees += Number(comp.entry_fee) * compEntries.length;
    if (comp.shipping_cost !== null && comp.shipping_cost !== undefined) shipping += Number(comp.shipping_cost);
  }
  const spent = fees + shipping;

  const sectionTotals = Object.fromEntries(Object.keys(SCORE_SECTIONS).map((k) => [k, []]));
  for (const e of entries) {
    for (const sheet of e.judge_scores || []) {
      for (const k of Object.keys(SCORE_SECTIONS)) {
        if (sheet[k] !== null && sheet[k] !== undefined) sectionTotals[k].push(Number(sheet[k]));
      }
    }
  }

  const results = sortBy(
    judged.map((e) => {
      const comp = compMap.get(Number(e.competition_id)) || {};
      const [cat, bos] = entryPlaces(e);
      return {
        entry_id: e.id,
        beer_id: e.beer_id ?? null,
        beer_name: e.beer_name ?? "",
        bjcp_style: e.bjcp_style ?? "",
        competition_id: e.competition_id,
        competition_name: comp.name ?? "",
        date: resultDate(comp),
        score: e.score ?? null,
        category_place: cat,
        bos_place: bos,
      };
    }),
    (r) => [r.date, r.entry_id],
    true,
  );

  return {
    judged_entries: judged.length,
    scored_entries: scored.length,
    medals: medals.length,
    placings: entries.filter((e) => hasPlacing(e)).length,
    bos: entries.filter((e) => entryPlaces(e)[1] !== "None").length,
    medal_rate: judged.length ? pyRound(medals.length / judged.length, 3) : null,
    average_score: avg(scored.map((e) => Number(e.score))),
    fees_total: pyRound(fees, 2),
    shipping_total: pyRound(shipping, 2),
    spent_total: pyRound(spent, 2),
    cost_per_medal: medals.length && spent ? pyRound(spent / medals.length, 2) : null,
    by_beer: byBeer,
    by_style: byStyle,
    by_competition: byComp,
    score_trend: trend,
    section_averages: Object.fromEntries(
      Object.entries(sectionTotals).map(([k, v]) => [k, { avg: avg(v), max: SCORE_SECTIONS[k], count: v.length }]),
    ),
    results,
    batch_groups: computeBatchGroups(beers),
  };
}

export const recipeKey = (beer) => casefold(String(beer.name || "").split(/\s+/).filter(Boolean).join(" "));

export function computeBatchGroups(beers) {
  const groups = new Map();
  for (const beer of beers) {
    const key = recipeKey(beer);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(beer);
  }
  const out = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const batches = sortBy(list, (b) => [b.batch_number || "", b.created_at || "", b.id]);
    out.push({
      recipe: batches[0].name,
      batches: batches.map((b) => ({
        beer_id: b.id,
        name: b.name,
        batch_number: b.batch_number || "",
        bjcp_style: b.bjcp_style || "",
        status: b.status || "Planned",
        entry_count: b.entry_count ?? 0,
        avg_score: b.avg_score ?? null,
        best_score: b.best_score ?? null,
        medal_count: b.medal_count ?? 0,
        section_averages: b.section_averages ?? {},
      })),
    });
  }
  return sortBy(out, (g) => casefold(g.recipe));
}
