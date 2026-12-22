// Nightly backup (Cloudflare only). The cron trigger in wrangler.jsonc runs this once a day:
// it saves the same JSON the Export button gives to R2 under backups/, one file per day,
// and keeps the newest KEEP_BACKUPS of them. Score sheet files already live in the same
// bucket, so the JSON plus the bucket hold everything.

import { exportJson } from "./exports.js";

const PREFIX = "backups/";
const KEEP_BACKUPS = 30;

export async function runBackup(env) {
  const res = await exportJson(env);
  const body = await res.text();
  JSON.parse(body); // never store a broken file
  const day = new Date().toISOString().slice(0, 10);
  await env.SHEETS.put(`${PREFIX}homebrew-tracker-${day}.json`, body, {
    httpMetadata: { contentType: "application/json" },
  });

  const keys = [];
  let cursor;
  do {
    const page = await env.SHEETS.list({ prefix: PREFIX, cursor });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  // Names carry the date, so sorting by name sorts by day.
  const old = keys.sort().reverse().slice(KEEP_BACKUPS);
  if (old.length) await env.SHEETS.delete(old);
  return { saved: day, kept: Math.min(keys.length, KEEP_BACKUPS), removed: old.length };
}
