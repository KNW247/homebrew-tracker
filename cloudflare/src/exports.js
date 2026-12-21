// Exports: a port of /api/export/json and /api/export/csv in app/main.py. Same content,
// same file names, and a CSV that is byte-for-byte what Python's csv module writes.

import { loadFullState, settingsFrom } from "./state.js";

const CSV_HEADER = [
  "entry_id", "beer_id", "competition_name", "delivery_method", "shipping_deadline", "judging_date",
  "competition_status", "beer_name", "bjcp_style", "entry_status", "score", "award", "category_place",
  "bos_place", "judge_scores", "batch_number", "entry_fee", "bottles_per_entry", "batch_notes",
  "judge_notes", "score_sheets",
];

// D1 gives every number as a JavaScript number. Values from REAL columns are floats in
// Python, which prints 41.0 where JavaScript prints 41.
const pyFloat = (v) => {
  if (!Number.isFinite(v)) return String(v);
  if (Number.isInteger(v)) return Math.abs(v) >= 1e16 ? v.toExponential().replace(/e\+?/, "e+").replace("e+-", "e-") : `${v}.0`;
  return String(v);
};

// Python's format(x, "g"): six significant digits, no trailing zeros.
const pyG = (v) => {
  if (v === 0) return "0";
  const exp = Math.floor(Math.log10(Math.abs(v)));
  if (exp < -4 || exp >= 6) {
    const [m, e] = v.toExponential(5).split("e");
    const mant = m.includes(".") ? m.replace(/0+$/, "").replace(/\.$/, "") : m;
    const n = Number(e);
    return `${mant}e${n < 0 ? "-" : "+"}${String(Math.abs(n)).padStart(2, "0")}`;
  }
  return String(Number(v.toPrecision(6)));
};

// csv.writer's default dialect: QUOTE_MINIMAL, "" for None, \r\n line ends.
function csvField(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[,"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const csvRow = (fields) => `${fields.map(csvField).join(",")}\r\n`;

const stampOf = (today) => today.replaceAll("-", "");

export async function exportJson(env) {
  const state = await loadFullState(env);
  return new Response(JSON.stringify(state), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="homebrew-tracker-${stampOf(settingsFrom(env).today)}.json"`,
    },
  });
}

export async function exportCsv(env) {
  const state = await loadFullState(env);
  const compMap = new Map(state.competitions.map((c) => [Number(c.id), c]));
  const beerMap = new Map(state.beers.map((b) => [b.id, b]));
  let out = csvRow(CSV_HEADER);
  for (const entry of state.entries) {
    const comp = compMap.get(Number(entry.competition_id)) || {};
    const beer = beerMap.get(entry.beer_id) || {};
    const sheets = (entry.score_sheets || []).map((s) => s.original_filename).join("; ");
    const judges = (entry.judge_scores || [])
      .filter((j) => j.total !== null && j.total !== undefined)
      .map((j) => `${j.judge_name || "Judge"}: ${pyG(j.total)}`)
      .join("; ");
    out += csvRow([
      entry.id,
      entry.beer_id ?? "",
      "name" in comp ? comp.name : entry.competition_name ?? "",
      comp.delivery_method ?? "mail",
      comp.shipping_deadline ?? "",
      comp.judging_date ?? "",
      comp.status ?? "",
      entry.beer_name,
      entry.bjcp_style,
      entry.entry_status,
      entry.score === null || entry.score === undefined ? "" : pyFloat(entry.score),
      entry.award,
      entry.category_place ?? "None",
      entry.bos_place ?? "None",
      judges,
      beer.batch_number ?? "",
      comp.entry_fee === null || comp.entry_fee === undefined ? "" : pyFloat(comp.entry_fee),
      comp.bottles_per_entry === null || comp.bottles_per_entry === undefined ? "" : comp.bottles_per_entry,
      entry.batch_notes,
      entry.judge_notes,
      sheets,
    ]);
  }
  return new Response(out, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="homebrew-entries-${stampOf(settingsFrom(env).today)}.csv"`,
    },
  });
}
