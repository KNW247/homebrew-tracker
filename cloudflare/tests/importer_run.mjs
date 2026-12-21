// Runs the Worker's competition importer on cases read from stdin (JSON) and prints the
// results as JSON, for tests/parity.py to compare with app/importer.py.
import {
  bapCompetitionKey,
  parseBapCompetition,
  parseCompetitionHtml,
  parseDateToken,
  validatePublicHttpUrl,
} from "../src/importer.js";

const run = (fn) => {
  try {
    return { ok: fn() };
  } catch (err) {
    return { error: err.message };
  }
};

let input = "";
for await (const chunk of process.stdin) input += chunk;
const cases = JSON.parse(input);
const out = cases.map((c) => {
  switch (c.kind) {
    case "html":
      return run(() => parseCompetitionHtml(c.html, c.url));
    case "date":
      return run(() => parseDateToken(c.text));
    case "bap":
      return run(() => parseBapCompetition(c.data, c.url, c.tz));
    case "bapkey":
      return run(() => bapCompetitionKey(c.url));
    case "url":
      return run(() => validatePublicHttpUrl(c.url));
    default:
      throw new Error(`unknown case ${c.kind}`);
  }
});
process.stdout.write(JSON.stringify(out));
