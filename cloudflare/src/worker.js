// Homebrew Competition Tracker on Cloudflare Workers + D1.
//
// This serves the same screens as the Python app (app/static/, unchanged) and answers the
// same /api requests with the same JSON, so one front end runs on both. The Python app in
// app/ is the reference: when it changes upstream, port the change here (see README.md).
//
// Stage 2: reads and saves (src/writes.js). Stage 3, in progress: competition import
// (src/importer.js), exports (src/exports.js) and score sheets in R2 (src/sheets.js).
// The ZIP backup, restore and the calendar feed still get a clear "not available yet"
// message.

import { APP_VERSION, PLATFORM } from "./version.js";
import { loadFullState, settingsFrom } from "./state.js";
import { renderGuide } from "./guide.js";
import { handleWrite, writePathMatches } from "./writes.js";
import { exportCsv, exportJson } from "./exports.js";
import { runBackup } from "./backup.js";
import { deleteScoreSheet, getScoreSheet, uploadScoreSheets } from "./sheets.js";
import { HttpError } from "./writes.js";
import scoreSheetsTool from "./tools/score-sheets.html";
import { getMhp, saveMhpLink } from "./mhp.js";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const detail = (status, message) => json({ detail: message }, status);

const NOT_YET_FILES = "Backups and the calendar feed aren't available on the Cloudflare version yet.";

// GET requests that need files, ZIPs or the calendar: stage 3.
const LATER_GETS = [/^\/api\/backup$/, /^\/api\/calendar\.ics$/];
// Saves that need file storage or fetching other sites: stage 3.
const LATER_WRITES = [
  ["POST", /^\/api\/restore$/],
];
const READ_PATHS = ["/api/export/json", "/api/export/csv", "/api/health", "/api/dashboard", "/api/competitions", "/api/entries", "/api/beers", "/api/metrics", "/api/profile"];

// Score sheets: files in R2 (src/sheets.js). Returns null for other paths.
async function handleSheets(request, env, path) {
  const sheet = path.match(/^\/api\/score-sheets\/(\d+)$/);
  const upload = path.match(/^\/api\/entries\/(\d+)\/score-sheets$/);
  if (!sheet && !upload) return null;
  try {
    if (sheet && (request.method === "GET" || request.method === "HEAD")) {
      const download = ["1", "true", "yes", "on", "t", "y"].includes((new URL(request.url).searchParams.get("download") || "").toLowerCase());
      return await getScoreSheet(env, Number(sheet[1]), download);
    }
    if (sheet && request.method === "DELETE") return json(await deleteScoreSheet(env, Number(sheet[1])));
    if (upload && request.method === "POST") {
      const result = await uploadScoreSheets(request, env, Number(upload[1]));
      return result.validation ? json({ detail: result.validation }, 422) : json(result.created, 201);
    }
    return detail(405, "Method Not Allowed");
  } catch (err) {
    if (err instanceof HttpError) return detail(err.status, err.detail);
    throw err;
  }
}

// MHP record (Cloudflare-only, src/mhp.js): GET /api/mhp, PUT /api/mhp/link.
async function handleMhp(request, env, path) {
  if (path !== "/api/mhp" && path !== "/api/mhp/link") return null;
  try {
    if (path === "/api/mhp" && request.method === "GET") {
      return json(await getMhp(env, new URL(request.url).searchParams.get("refresh") === "1"));
    }
    if (path === "/api/mhp/link" && request.method === "PUT") {
      let body;
      try {
        body = await request.json();
      } catch {
        return detail(422, "Send the link as JSON: {\"url\": \"...\"}");
      }
      return json(await saveMhpLink(env, body));
    }
    return detail(405, "Method Not Allowed");
  } catch (err) {
    if (err instanceof HttpError) return detail(err.status, err.detail);
    throw err;
  }
}

async function handleApi(request, env, path) {
  const mhp = await handleMhp(request, env, path);
  if (mhp) return mhp;
  const sheets = await handleSheets(request, env, path);
  if (sheets) return sheets;
  const method = request.method;
  if (method === "GET" || method === "HEAD") {
    if (path === "/api/health") {
      const s = settingsFrom(env);
      return json({
        status: "ok",
        version: APP_VERSION,
        today: s.today,
        timezone: s.timezone,
        max_upload_mb: s.maxUploadMb,
        platform: PLATFORM,
      });
    }
    const reads = {
      "/api/dashboard": (st) => ({ ...st, version: APP_VERSION }),
      "/api/competitions": (st) => st.competitions,
      "/api/entries": (st) => st.entries,
      "/api/beers": (st) => st.beers,
      "/api/metrics": (st) => st.metrics,
      "/api/profile": (st) => st.profile,
    };
    if (path in reads) return json(reads[path](await loadFullState(env)));
    if (path === "/api/export/json") return exportJson(env);
    if (path === "/api/export/csv") return exportCsv(env);
    if (LATER_GETS.some((re) => re.test(path))) return detail(501, NOT_YET_FILES);
    if (writePathMatches(path)) return detail(405, "Method Not Allowed");
    return detail(404, "Not Found");
  }
  if (LATER_WRITES.some(([m, re]) => m === method && re.test(path))) return detail(501, NOT_YET_FILES);
  const saved = await handleWrite(request, env, path, json);
  if (saved) return saved;
  if (READ_PATHS.includes(path) || writePathMatches(path) || LATER_GETS.some((re) => re.test(path))) {
    return detail(405, "Method Not Allowed");
  }
  return detail(404, "Not Found");
}

function withCacheHeaders(response, path) {
  const res = new Response(response.body, response);
  if (!res.headers.has("Cache-Control")) {
    // Same rule as the Python app: never cache /api, revalidate everything else.
    res.headers.set("Cache-Control", path.startsWith("/api/") ? "no-store" : "no-cache");
  }
  return res;
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith("/api/")) return handleApi(request, env, path);
  // Cloudflare-only tools (not in the Python app): bulk score sheet upload.
  if (path === "/tools/score-sheets") {
    return new Response(scoreSheetsTool, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  if (path === "/guide") {
    return new Response(renderGuide(), { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  if (path === "/") {
    return env.ASSETS.fetch(new Request(new URL("/index.html", url), request));
  }
  if (path.startsWith("/static/")) {
    const asset = await env.ASSETS.fetch(new Request(new URL(path.slice("/static".length), url), request));
    if (asset.status !== 404) return asset;
  }
  return detail(404, "Not Found");
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    try {
      return withCacheHeaders(await route(request, env), path);
    } catch (err) {
      console.error(err);
      return withCacheHeaders(detail(500, "Internal Server Error"), path);
    }
  },
  // Nightly backup to R2 (cron in wrangler.jsonc).
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runBackup(env).then((r) => console.log("backup", JSON.stringify(r))));
  },
};
