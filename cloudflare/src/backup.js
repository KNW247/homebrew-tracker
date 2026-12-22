// Nightly backup (Cloudflare only). The cron trigger in wrangler.jsonc runs this once a day.
// It saves the same JSON the Export button gives to R2:
//   backups/daily/   one file per day, the newest 30 kept
//   backups/weekly/  one file per week (Sundays, UTC, or the first run if there is none yet),
//                    the newest 52 kept, so about a year of history
// Score sheet files already live in the same bucket, so the JSON plus the bucket hold everything.

import { exportJson } from "./exports.js";

const KEEP = { daily: 30, weekly: 52 };

async function listKeys(env, prefix) {
  const keys = [];
  let cursor;
  do {
    const page = await env.SHEETS.list({ prefix, cursor });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

// Saves one copy under backups/<kind>/ and deletes all but the newest `keep`.
async function saveAndPrune(env, kind, day, body) {
  const prefix = `backups/${kind}/`;
  await env.SHEETS.put(`${prefix}homebrew-tracker-${day}.json`, body, {
    httpMetadata: { contentType: "application/json" },
  });
  // Names carry the date, so sorting by name sorts by day.
  const keys = (await listKeys(env, prefix)).sort().reverse();
  const old = keys.slice(KEEP[kind]);
  if (old.length) await env.SHEETS.delete(old);
  return { kept: keys.length - old.length, removed: old.length };
}

export async function runBackup(env, now = new Date()) {
  const body = await (await exportJson(env)).text();
  JSON.parse(body); // never store a broken file
  const day = now.toISOString().slice(0, 10);
  const result = { saved: day, daily: await saveAndPrune(env, "daily", day, body) };
  const weeklyDue = now.getUTCDay() === 0 || (await listKeys(env, "backups/weekly/")).length === 0;
  if (weeklyDue) result.weekly = await saveAndPrune(env, "weekly", day, body);
  return result;
}
