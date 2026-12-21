// Homebrew Competition Tracker on Cloudflare Workers + D1.
//
// This serves the same screens as the Python app (app/static/, unchanged) and answers the
// same /api requests with the same JSON, so one front end runs on both. The Python app in
// app/ is the reference: when it changes upstream, port the change here (see README.md).
//
// Stage 2: reads and saves (src/writes.js). Stage 3, in progress: competition import
// (src/importer.js) and exports (src/exports.js). Score sheets, backups and the calendar
// feed still get a clear "not available yet" message.

import { APP_VERSION, PLATFORM } from "./version.js";
import { loadFullState, settingsFrom } from "./state.js";
import { renderGuide } from "./guide.js";
import { handleWrite, writePathMatches } from "./writes.js";
import { exportCsv, exportJson } from "./exports.js";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const detail = (status, message) => json({ detail: message }, status);

const NOT_YET_FILES =
  "Score sheets, exports, backups and the calendar feed aren't available on the Cloudflare version yet.";

// GET requests that need files, ZIPs or the calendar: stage 3.
const LATER_GETS = [/^\/api\/score-sheets\/\d+$/, /^\/api\/backup$/, /^\/api\/calendar\.ics$/];
// Saves that need file storage or fetching other sites: stage 3.
const LATER_WRITES = [
  ["POST", /^\/api\/entries\/\d+\/score-sheets$/],
  ["DELETE", /^\/api\/score-sheets\/\d+$/],
  ["POST", /^\/api\/restore$/],
];
const READ_PATHS = ["/api/export/json", "/api/export/csv", "/api/health", "/api/dashboard", "/api/competitions", "/api/entries", "/api/beers", "/api/metrics", "/api/profile"];

async function handleApi(request, env, path) {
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
};
