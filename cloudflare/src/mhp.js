// Master Homebrewer Program (MHP) record: Cloudflare-only. MHP keeps each member's record in
// an .xlsx file shared by link. The brewer pastes that link once (saved in app_settings,
// never in code); /api/mhp reads the file, picks out the parts the MHP panel shows, and
// keeps the result for a few hours so the file isn't downloaded on every page load.

import { excelDate, readWorkbook } from "./xlsx.js";
import { HttpError } from "./writes.js";

const CACHE_SECONDS = 6 * 3600;
const RANKS = [
  "Novice", "Apprentice", "Proficient", "Recognized", "Distinguished", "Master",
  "Grand Master I", "Grand Master II", "Grand Master III", "Grand Master IV", "Grand Master V",
  "Grand Master VI", "Grand Master VII", "Grand Master VIII", "Grand Master IX", "Grand Master X",
  "Legendary", "Supreme",
];

// The Drive file id in any link to it.
export function fileIdFromLink(link) {
  const text = String(link || "").trim();
  const m = /\/(?:spreadsheets\/d|file\/d|document\/d)\/([A-Za-z0-9_-]{20,})/.exec(text) || /[?&]id=([A-Za-z0-9_-]{20,})/.exec(text);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(text) ? text : null;
}

async function savedSettings(db) {
  const row = await db.prepare("SELECT value FROM app_settings WHERE key = 'mhp'").first();
  try {
    return row ? JSON.parse(row.value) : null;
  } catch {
    return null;
  }
}

const str = (v) => (v === undefined || v === null ? "" : String(v).trim());
const cellsOf = (rows) => rows.flatMap((row, r) => (row || []).map((v, c) => ({ r, c, v })).filter((x) => x.v !== undefined && x.v !== null));
function rightOf(rows, r, c) {
  const row = rows[r] || [];
  for (let i = c + 1; i < row.length; i++) if (row[i] !== undefined && row[i] !== null && str(row[i]) !== "") return row[i];
  return undefined;
}

// Pick the MHP panel's data out of the workbook's sheets.
export function parseMhp(sheets) {
  const dash = sheets.DASHBOARD || sheets.Dashboard || [];
  const cells = cellsOf(dash);
  const find = (label) => cells.find((x) => typeof x.v === "string" && x.v.trim().toLowerCase() === label.toLowerCase());
  const valueAfter = (label) => { const at = find(label); return at ? rightOf(dash, at.r, at.c) : undefined; };

  const goodThru = valueAfter("Membership Good Thru:");
  const rank = str(valueAfter("RANK:"));
  const rankIndex = RANKS.findIndex((r) => rank.toLowerCase().replace(/\s*brewer$/, "") === r.toLowerCase());
  const out = {
    name: str((dash[0] || []).find((v) => v !== undefined)),
    rank,
    next_rank: rankIndex >= 0 && rankIndex < RANKS.length - 1 ? RANKS[rankIndex + 1] : null,
    member_number: str(valueAfter("Membership Number:")),
    good_thru: typeof goodThru === "number" ? excelDate(goodThru) : str(goodThru),
    stars: Object.fromEntries(["Gold", "Silver", "Bronze"].map((s) => [s.toLowerCase(), Number(valueAfter(s)) || 0])),
    awards: [],
    rank_up: [],
    score_counts: { thresholds: [], rows: [] },
    styles: [],
    star_details: [],
  };

  // Awards: the column that holds "Jack of All Trades ..." lists every award with its count.
  const joat = cells.find((x) => typeof x.v === "string" && /^jack of all trades/i.test(x.v.trim()));
  if (joat) {
    for (let r = joat.r; r < dash.length; r++) {
      const label = str((dash[r] || [])[joat.c]);
      const m = /^(.*?)\s+(\d+)(\+?)$/.exec(label);
      if (!m) { if (label) continue; if (r > joat.r + 1 && !str((dash[r + 1] || [])[joat.c])) break; continue; }
      out.awards.push({ name: m[1].trim(), target: Number(m[2]), count: Number(rightOf(dash, r, joat.c)) || 0, at_least: m[3] === "+" });
    }
  }

  // Rank-up checklist: "10 TOTAL 43+" ... "Not Yet Met" / "Meets Requirements".
  for (const x of cells) {
    if (typeof x.v === "string" && /^\d+\s+.+\d+\+$/.test(x.v.trim())) {
      const status = str(rightOf(dash, x.r, x.c));
      if (status) out.rank_up.push({ requirement: x.v.trim(), met: /^meets/i.test(status), status });
    }
  }

  // Score-sheet counts by minimum score: a header row "21+, 30+, 38+, 43+" and rows under it.
  const head = cells.find((x) => x.v === "21+");
  if (head) {
    const hrow = dash[head.r];
    const cols = [];
    for (let c = head.c; c < hrow.length && /^\d+\+$/.test(str(hrow[c])); c++) cols.push(c);
    out.score_counts.thresholds = cols.map((c) => str(hrow[c]));
    for (let r = head.r + 1; r < dash.length; r++) {
      const row = dash[r] || [];
      const labelCell = cellsOf([row]).filter((x) => x.c < head.c && typeof x.v === "string" && /min score/i.test(x.v)).pop();
      if (!labelCell) continue;
      out.score_counts.rows.push({ label: labelCell.v.trim(), values: cols.map((c) => Number(row[c]) || 0) });
    }
  }

  // Best score in every subcategory.
  const styles = sheets.Sheet1 || [];
  for (const row of styles.slice(1)) {
    if (!row || !str(row[0]) || !str(row[2])) continue;
    out.styles.push({ code: str(row[0]), category: str(row[1]), style: str(row[2]), score: Number(row[3]) || 0 });
  }

  // Stars earned, with what each was for.
  for (const row of (sheets["Brewing Stars"] || []).slice(1)) {
    if (!row || !str(row[1]) || !str(row[2])) continue;
    out.star_details.push({ type: str(row[1]), for: str(row[2]), details: str(row[3]) });
  }
  out.rank_table = parseRankTable(sheets.Scoretable || []);
  out.next_bump = nextBump(out);
  out.near_misses = nearMisses(out);
  return out;
}

// MHP's rank table: each rank's minimum score, score sheets, categories and lager / sour /
// mead / cider / historical (SMLCH) sheets. A blank minimum score carries down from above.
function parseRankTable(rows) {
  const out = [];
  let minScore = null;
  let started = false;
  for (const row of rows) {
    const name = str((row || [])[0]);
    if (/^rank$/i.test(name)) { started = true; continue; }
    if (!started || !name) continue;
    if (/^brewing stars/i.test(name)) break;
    if (!RANKS.some((r) => r.toLowerCase() === name.toLowerCase())) continue;
    if (str(row[1])) minScore = Number(row[1]) || minScore;
    const smlch = str(row[4]);
    const any = /(\d+)\s+of any/i.exec(smlch);
    const each = /minimum\s+(\d+)\s+of each/i.exec(smlch);
    out.push({
      rank: name,
      min_score: minScore,
      sheets: Number(row[2]) || 0,
      categories: Number(row[3]) || 0,
      smlch_any: any ? Number(any[1]) : 0,
      smlch_each: each ? Number(each[1]) : 0,
    });
  }
  return out;
}

const GROUP_ROWS = { lager: /^lagers/i, sour: /^sours/i, mead: /^meads/i, cider: /^ciders/i, historical: /^historicals/i };

// What the next rank asks for, against the brewer's counts at that rank's minimum score.
function nextBump(data) {
  const rule = data.rank_table.find((r) => data.next_rank && r.rank.toLowerCase() === data.next_rank.toLowerCase());
  if (!rule || !rule.min_score) return null;
  const col = data.score_counts.thresholds.indexOf(`${rule.min_score}+`);
  if (col < 0) return null;
  const count = (re) => { const row = data.score_counts.rows.find((r) => re.test(r.label)); return row ? row.values[col] : 0; };
  const groups = Object.fromEntries(Object.entries(GROUP_ROWS).map(([k, re]) => [k, count(re)]));
  const smlch = Object.values(groups).reduce((a, b) => a + b, 0);
  const items = [
    { label: `Score sheets at ${rule.min_score}+ (different subcategories)`, have: count(/^all subcats/i), need: rule.sheets },
    { label: `Categories with a ${rule.min_score}+`, have: count(/^categories/i), need: rule.categories },
  ];
  if (rule.smlch_any) items.push({ label: `Lager, sour, mead, cider or historical sheets at ${rule.min_score}+`, have: smlch, need: rule.smlch_any, groups });
  for (const [k, v] of Object.entries(groups)) {
    if (rule.smlch_each) items.push({ label: `${k[0].toUpperCase()}${k.slice(1)} sheets at ${rule.min_score}+`, have: v, need: rule.smlch_each });
  }
  for (const it of items) { it.met = it.have >= it.need; it.short = Math.max(0, it.need - it.have); }
  return { rank: rule.rank, min_score: rule.min_score, items, met: items.every((i) => i.met) };
}

// Lager subcategories in the BJCP guidelines (Baltic Porter left out: it may be an ale).
const LAGER_CODES = new Set(["1A", "1B", "2A", "2B", "2C", "3A", "3B", "3C", "3D", "4A", "4B", "4C", "5A", "5C", "5D",
  "6A", "6B", "6C", "7A", "8A", "8B", "9A", "9B"]);
function groupOf(code) {
  const c = code.toUpperCase().replace(/^0+/, "");
  if (c.startsWith("M")) return "mead";
  if (c.startsWith("C")) return "cider";
  if (/^27/.test(c)) return "historical";
  if (/^(23|28)/.test(c)) return "sour";
  if (LAGER_CODES.has(c)) return "lager";
  return null;
}

// Subcategories within a few points of the next rank's minimum: the closest bumps.
function nearMisses(data) {
  const target = data.next_bump ? data.next_bump.min_score : null;
  if (!target) return [];
  return data.styles
    .filter((st) => st.score > 0 && st.score < target && st.score >= target - 5)
    .map((st) => ({ ...st, short: target - st.score, group: groupOf(st.code) }))
    .sort((a, b) => a.short - b.short || a.code.localeCompare(b.code, undefined, { numeric: true }));
}

async function downloadWorkbook(fileId, env) {
  // MHP_DOWNLOAD_URL (tests only, never set on the live app) points at a local copy.
  const template = env.MHP_DOWNLOAD_URL || "https://drive.google.com/uc?export=download&id={id}";
  const url = template.replace("{id}", encodeURIComponent(fileId));
  let res;
  try {
    res = await fetch(url, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 homebrew-tracker" } });
  } catch {
    throw new HttpError(502, "Couldn't reach Google Drive to read your MHP file. Try again in a minute.");
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!res.ok || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new HttpError(502, "Couldn't read your MHP file. Check the link, and that the file can be viewed by anyone with the link.");
  }
  return bytes;
}

export async function getMhp(env, refresh) {
  const settings = await savedSettings(env.DB);
  if (!settings || !settings.file_id) return { configured: false };
  const cacheKey = new Request(`https://mhp.cache/${settings.file_id}`);
  const cache = typeof caches !== "undefined" ? caches.default : null;
  if (cache && !refresh) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit.json();
  }
  const sheets = await readWorkbook(await downloadWorkbook(settings.file_id, env)).catch((err) => {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, "Your MHP file opened, but it isn't a spreadsheet this panel can read.");
  });
  const data = {
    configured: true,
    source_url: `https://drive.google.com/file/d/${settings.file_id}/view`,
    fetched_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    ...parseMhp(sheets),
  };
  if (cache) {
    await cache.put(cacheKey, new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${CACHE_SECONDS}` },
    }));
  }
  return data;
}

export async function saveMhpLink(env, body) {
  if (body && body.url === "") {
    await env.DB.prepare("DELETE FROM app_settings WHERE key = 'mhp'").run();
    return { configured: false };
  }
  const fileId = fileIdFromLink(body && body.url);
  if (!fileId) throw new HttpError(400, "That doesn't look like a Google Drive or Google Sheets link.");
  await env.DB
    .prepare("INSERT INTO app_settings (key, value) VALUES ('mhp', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify({ file_id: fileId }))
    .run();
  return getMhp(env, true);
}
