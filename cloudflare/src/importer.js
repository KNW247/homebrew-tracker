// Competition import: a port of app/importer.py. Reads a competition's web page (BCOE&M
// and others) or Beer Awards Platform's API and turns it into form fields. Nothing is saved.
//
// The patterns are copied from the Python ones. Python's \w, \W and \b match letters of any
// language, so they are written here as Unicode classes (see W, NW, B below).

import { pyStr } from "./validate.js";

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 12000;
const DEFAULT_TIMEZONE = "America/Los_Angeles";
const BAP_HOSTS = ["beerawardsplatform.com", "www.beerawardsplatform.com"];
const BAP_API_URL = "https://beerawardsplatform.com/api/loadCompetitionInfo";
const BAP_RESERVED_PATHS = new Set(["signin", "signup", "login", "register", "account", "profile", "admin", "api", "assets"]);
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export class ImportError extends Error {}
const fail = (msg) => {
  throw new ImportError(msg);
};

// Python's re module (str patterns) treats \s, \w, \W and \b as Unicode-aware, and its \s
// is str.isspace(), which differs a little from JavaScript's. pyRe() rewrites a pattern
// written in Python syntax so JavaScript matches the same text.
const PY_SPACE = "\\t\\n\\v\\f\\r \\x1c-\\x1f\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_WORD = "\\p{L}\\p{N}_";
const W = `[${PY_WORD}]`;
const NW = `[^${PY_WORD}]`;
const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;

function pyRe(pattern, flags = "") {
  let out = "";
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      const next = pattern[i + 1];
      i++;
      if (next === "s") out += inClass ? PY_SPACE : `[${PY_SPACE}]`;
      else if (next === "w") out += inClass ? PY_WORD : W;
      else if (next === "W" && !inClass) out += NW;
      else if (next === "b" && !inClass) out += B;
      else out += `\\${next}`;
      continue;
    }
    if (ch === "[" && !inClass) inClass = true;
    else if (ch === "]" && inClass && !pattern.slice(0, i).endsWith("[") && !pattern.slice(0, i).endsWith("[^")) inClass = false;
    out += ch;
  }
  return new RegExp(out, `${flags}u`);
}

const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES =
  "January|February|March|April|May|June|July|August|September|October|November|December|" +
  "Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec";

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Python truthiness, for the `value or ""` patterns.
const truthy = (v) =>
  !(v === null || v === undefined || v === false || v === 0 || v === "" ||
    (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0));
const isDict = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const pyStrip = (s) => s.replace(new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "gu"), "");

// ------------------------------------------------------------------ HTML text

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", ndash: "\u2013", mdash: "\u2014",
  lsquo: "\u2018", rsquo: "\u2019", sbquo: "\u201a", ldquo: "\u201c", rdquo: "\u201d", bdquo: "\u201e",
  hellip: "\u2026", bull: "\u2022", middot: "\u00b7", copy: "\u00a9", reg: "\u00ae", trade: "\u2122",
  deg: "\u00b0", frac12: "\u00bd", frac14: "\u00bc", frac34: "\u00be", times: "\u00d7", divide: "\u00f7",
  laquo: "\u00ab", raquo: "\u00bb", iexcl: "\u00a1", iquest: "\u00bf", cent: "\u00a2", pound: "\u00a3",
  euro: "\u20ac", yen: "\u00a5", sect: "\u00a7", para: "\u00b6", shy: "\u00ad", ensp: "\u2002", emsp: "\u2003",
  thinsp: "\u2009", zwnj: "\u200c", zwj: "\u200d", lrm: "\u200e", rlm: "\u200f", dagger: "\u2020",
  Dagger: "\u2021", permil: "\u2030", prime: "\u2032", Prime: "\u2033", larr: "\u2190", rarr: "\u2192",
  uarr: "\u2191", darr: "\u2193", harr: "\u2194", hyphen: "\u2010", dash: "\u2010", colon: ":",
  comma: ",", period: ".", excl: "!", quest: "?", num: "#", dollar: "$", percnt: "%", lpar: "(",
  rpar: ")", ast: "*", plus: "+", sol: "/", semi: ";", equals: "=", commat: "@", lsqb: "[", rsqb: "]",
  lowbar: "_", grave: "`", lcub: "{", rcub: "}", verbar: "|", vert: "|", tilde: "~", Tab: "\t",
  NewLine: "\n", ordf: "\u00aa", ordm: "\u00ba", sup1: "\u00b9", sup2: "\u00b2", sup3: "\u00b3",
  micro: "\u00b5", not: "\u00ac", macr: "\u00af", acute: "\u00b4", cedil: "\u00b8", uml: "\u00a8",
  plusmn: "\u00b1", curren: "\u00a4", brvbar: "\u00a6", szlig: "\u00df",
};
// Accented letters: &eacute; &Uuml; ...
for (const [base, marks] of Object.entries({
  a: "\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5", e: "\u00e8\u00e9\u00ea\u00eb", i: "\u00ec\u00ed\u00ee\u00ef",
  o: "\u00f2\u00f3\u00f4\u00f5\u00f6", u: "\u00f9\u00fa\u00fb\u00fc", y: "\u00fd", n: "\u00f1", c: "\u00e7",
})) {
  const names = base === "y" ? ["acute"] : base === "n" ? ["tilde"] : base === "c" ? ["cedil"]
    : base === "e" ? ["grave", "acute", "circ", "uml"] : base === "i" ? ["grave", "acute", "circ", "uml"]
    : base === "u" ? ["grave", "acute", "circ", "uml"] : base === "o" ? ["grave", "acute", "circ", "tilde", "uml"]
    : ["grave", "acute", "circ", "tilde", "uml", "ring"];
  names.forEach((n, i) => {
    ENTITIES[base + n] = marks[i];
    ENTITIES[base.toUpperCase() + n] = marks[i].toUpperCase();
  });
}
ENTITIES.yuml = "\u00ff";
ENTITIES.oslash = "\u00f8";
ENTITIES.Oslash = "\u00d8";
ENTITIES.aelig = "\u00e6";
ENTITIES.AElig = "\u00c6";

// Python maps these numeric references the way browsers do (windows-1252).
const CP1252 = {
  0x80: "\u20ac", 0x82: "\u201a", 0x83: "\u0192", 0x84: "\u201e", 0x85: "\u2026", 0x86: "\u2020", 0x87: "\u2021",
  0x88: "\u02c6", 0x89: "\u2030", 0x8a: "\u0160", 0x8b: "\u2039", 0x8c: "\u0152", 0x8e: "\u017d", 0x91: "\u2018",
  0x92: "\u2019", 0x93: "\u201c", 0x94: "\u201d", 0x95: "\u2022", 0x96: "\u2013", 0x97: "\u2014", 0x98: "\u02dc",
  0x99: "\u2122", 0x9a: "\u0161", 0x9b: "\u203a", 0x9c: "\u0153", 0x9e: "\u017e", 0x9f: "\u0178",
};

function htmlUnescape(s) {
  if (!s.includes("&")) return s;
  return s.replace(/&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/g, (all, ref) => {
    if (ref[0] === "#") {
      const num = ref[1] === "x" || ref[1] === "X" ? Number.parseInt(ref.slice(2), 16) : Number.parseInt(ref.slice(1), 10);
      if (CP1252[num]) return CP1252[num];
      if ((num >= 0xd800 && num <= 0xdfff) || num > 0x10ffff) return "\ufffd";
      if (num === 0) return "\ufffd";
      return String.fromCodePoint(num);
    }
    const name = ref.endsWith(";") ? ref.slice(0, -1) : ref;
    if (Object.hasOwn(ENTITIES, name)) return ENTITIES[name];
    // Without a semicolon, Python takes the longest known name at the start.
    if (!ref.endsWith(";")) {
      for (let x = name.length - 1; x > 1; x--) {
        if (["amp", "lt", "gt", "quot", "nbsp", "copy", "reg"].includes(name.slice(0, x))) {
          return ENTITIES[name.slice(0, x)] + name.slice(x);
        }
      }
    }
    return all;
  });
}

function cleanText(fragment) {
  const text = fragment.replace(/<[^>]+>/g, " ");
  return pyStrip(htmlUnescape(text).replace(pyRe("\\s+", "g"), " "));
}

// ------------------------------------------------------------------ dates

// datetime.strptime with the formats _parse_date_token tries, then a real-date check.
const RE_Y = "(\\d\\d\\d\\d)";
const RE_M = "(1[0-2]|0[1-9]|[1-9])";
const RE_D = "(3[01]|[12]\\d|0[1-9]|[1-9]| [1-9])";
const byLength = (names) => [...names].sort((a, b) => b.length - a.length).join("|");
const DATE_FORMATS = [
  [new RegExp(`^${RE_Y}-${RE_M}-${RE_D}$`), (m) => [m[1], m[2], m[3]]],
  [new RegExp(`^${RE_M}/${RE_D}/${RE_Y}$`), (m) => [m[3], m[1], m[2]]],
  [new RegExp(`^${RE_M}-${RE_D}-${RE_Y}$`), (m) => [m[3], m[1], m[2]]],
  [pyRe(`^(${byLength(MONTHS_FULL)})\\s+${RE_D},\\s+${RE_Y}$`, "i"), (m) => [m[3], MONTHS_FULL, m[1], m[2]]],
  [pyRe(`^(${byLength(MONTHS_ABBR)})\\s+${RE_D},\\s+${RE_Y}$`, "i"), (m) => [m[3], MONTHS_ABBR, m[1], m[2]]],
  [pyRe(`^(${byLength(MONTHS_FULL)})\\s+${RE_D}\\s+${RE_Y}$`, "i"), (m) => [m[3], MONTHS_FULL, m[1], m[2]]],
  [pyRe(`^(${byLength(MONTHS_ABBR)})\\s+${RE_D}\\s+${RE_Y}$`, "i"), (m) => [m[3], MONTHS_ABBR, m[1], m[2]]],
];

function isoIfReal(y, m, d) {
  if (y < 1 || m < 1 || m > 12 || d < 1) return null;
  const last = new Date(Date.UTC(2000, m, 0)).getUTCDate();
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const max = m === 2 ? (leap ? 29 : 28) : last;
  if (d > max) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseDateToken(token) {
  const text = pyStrip(token);
  for (const [re, pick] of DATE_FORMATS) {
    const m = text.match(re);
    if (!m) continue;
    const parts = pick(m);
    let y;
    let mo;
    let d;
    if (parts.length === 4) {
      y = Number(parts[0]);
      mo = parts[1].findIndex((n) => n.toLowerCase() === parts[2].toLowerCase()) + 1;
      d = Number(parts[3].trim());
    } else {
      [y, mo, d] = parts.map((p) => Number(String(p).trim()));
    }
    const iso = isoIfReal(y, mo, d);
    if (iso) return iso;
  }
  return null;
}

function extractMetaContent(raw, prop) {
  const p = escapeRe(prop);
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${p}["']`, "i"),
  ];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m) return pyStrip(htmlUnescape(m[1]));
  }
  return "";
}

function extractJsVarDate(raw, name) {
  const m = raw.match(pyRe(`\\bvar\\s+${escapeRe(name)}\\s*=\\s*["'](\\d{4}-\\d{2}-\\d{2})(?:\\s+\\d{2}:\\d{2}:\\d{2})?["']`));
  if (!m) return null;
  const [y, mo, d] = m[1].split("-").map(Number);
  return isoIfReal(y, mo, d);
}

function extractJsonLdEvent(raw) {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of raw.matchAll(re)) {
    let data;
    try {
      data = JSON.parse(pyStrip(m[1]));
    } catch {
      continue;
    }
    const items = Array.isArray(data) ? data : [data];
    for (const item of items) {
      if (isDict(item) && typeof item["@type"] === "string" && item["@type"].toLowerCase() === "event") return item;
    }
  }
  return {};
}

const DATE_PATTERN = `(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}/\\d{4}|(?:${MONTH_NAMES})\\s+\\d{1,2},?\\s+\\d{4})`;
const RANGE_END = pyRe(
  "[^\\n]{0,40}?(?:\\b(?:to|through|thru|until|and|closes?|closing|ends?)\\b|[-\\u2013\\u2014])" +
    `\\W*(?:on\\s+)?(?:(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?\\W+)?${DATE_PATTERN}`,
  "iy",
);

function extractDateNearKeyword(plain, keywords, preferEnd = false) {
  for (const kw of keywords) {
    const re = pyRe(`${kw}[^.\\n]{0,140}?(?:Close|Deadline|End|By|Due)?[^.\\n]{0,40}?${DATE_PATTERN}`, "i");
    const m = re.exec(plain);
    if (!m) continue;
    let parsed = parseDateToken(m[1]);
    if (preferEnd) {
      RANGE_END.lastIndex = m.index + m[0].length;
      const end = RANGE_END.exec(plain);
      if (end) parsed = parseDateToken(end[1]) || parsed;
    }
    if (parsed) return parsed;
  }
  return null;
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const BOTTLE_COUNT_RE = pyRe(
  "\\b(\\d{1,2}|one|two|three|four|five|six)\\b(?:\\s*\\(\\d{1,2}\\))?" + // "two (2)"
    "(?![\\s.\\-]*(?:oz|ounce|ml|fl\\b|cl\\b|l\\b|liter|litre))" + // not a bottle size like "12 oz"
    "(?:[\\s,.\\-]+(?!bottles?\\b|entr)[\\w.'()/\\-]+){0,6}?[\\s,.\\-]+bottles?\\b",
  "gi",
);

function extractBottleCount(plain) {
  for (const m of plain.matchAll(BOTTLE_COUNT_RE)) {
    const nearby = plain.slice(Math.max(0, m.index - 120), m.index + m[0].length + 60).toLowerCase();
    if (!nearby.includes("entr")) continue;
    const token = m[1].toLowerCase();
    const count = NUMBER_WORDS[token] || (/^\d+$/.test(token) ? Number(token) : 0);
    if (count >= 1 && count <= 6) return count;
  }
  return null;
}

function money(text) {
  const m = text.replaceAll(",", "").match(/(\d+(?:\.\d{1,2})?)/);
  if (!m) return null;
  const value = Number.parseFloat(m[1]);
  return value >= 0 && value <= 10000 ? value : null;
}

export function parseCompetitionHtml(raw, sourceUrl) {
  const plain = cleanText(raw);
  const eventLd = extractJsonLdEvent(raw);

  let name = extractMetaContent(raw, "og:title");
  if (!name && typeof eventLd.name === "string") name = pyStrip(eventLd.name);
  if (!name) {
    const t = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (t) name = cleanText(t[1]);
  }
  name = pyStrip(name.replace(pyRe("\\s*[-–|]\\s*Brew Competition Online Entry\\s*(?:&|and)\\s*Management[^\\n]*(?=\\n?$)", "i"), ""));

  let organizer = "";
  let location = "";
  const org = plain.match(pyRe("organized by\\s+([^,<.\\n]+?)\\s*,\\s*([^.\\n]+?)\\.", "i"));
  if (org) {
    organizer = pyStrip(org[1]);
    location = pyStrip(org[2]);
  } else {
    if (isDict(eventLd.organizer)) organizer = pyStrip(pyStr(truthy(eventLd.organizer.name) ? eventLd.organizer.name : ""));
    if (isDict(eventLd.location)) {
      const loc = eventLd.location;
      const addr = loc.address;
      if (isDict(addr)) {
        location = [addr.streetAddress, addr.addressLocality, addr.addressRegion].filter(truthy).map((p) => pyStrip(pyStr(p))).join(", ");
      } else if (typeof loc.name === "string") {
        location = pyStrip(loc.name);
      }
    }
  }

  const mailDeadline =
    extractJsVarDate(raw, "shipping_close") ||
    extractDateNearKeyword(plain, ["Entry Shipping", "Shipping Info", "Shipping Deadline", "Mail-In"], true);
  const dropoffDeadline =
    extractJsVarDate(raw, "dropoff_close") ||
    extractDateNearKeyword(plain, ["Entry Drop-Off", "Drop-Off Locations", "Drop-off Deadline", "Drop Off"], true);
  const entryClose =
    extractJsVarDate(raw, "entry_close") || extractDateNearKeyword(plain, ["Entry Registration", "Registration Deadline"], true);
  let judgingDate = extractJsVarDate(raw, "judging_open") || extractDateNearKeyword(plain, ["Judging Sessions", "Judging Date", "Judging"]);
  if (!judgingDate && typeof eventLd.startDate === "string") judgingDate = parseDateToken(eventLd.startDate.slice(0, 10)) || "";

  let deliveryMethod = "mail";
  let shippingDeadline;
  if (mailDeadline) shippingDeadline = mailDeadline;
  else if (dropoffDeadline) {
    deliveryMethod = "dropoff";
    shippingDeadline = dropoffDeadline;
  } else shippingDeadline = entryClose || "";

  const notes = [];
  const fee = plain.match(pyRe("Entry Fees?\\s+(\\$\\d+(?:\\.\\d{2})?(?:\\s*\\([A-Z]{3}\\))?\\s*per entry[^.]*\\.)", "i"));
  let entryFee = null;
  if (fee) {
    notes.push(`Fee: ${pyStrip(fee[1])}`);
    entryFee = money(fee[1]);
  }
  const bottles = extractBottleCount(plain);
  if (bottles) notes.push(`Bottles per entry: ${bottles}`);
  const window = (open, close) => (open ? `${open} to ${close}` : close);
  if (mailDeadline) notes.push(`Mail/Shipping window: ${window(extractJsVarDate(raw, "shipping_open"), mailDeadline)}`);
  if (dropoffDeadline) notes.push(`Drop-off window: ${window(extractJsVarDate(raw, "dropoff_open"), dropoffDeadline)}`);
  if (entryClose) notes.push(`Registration window: ${window(extractJsVarDate(raw, "entry_open"), entryClose)}`);

  return {
    name,
    organizer,
    location,
    website_url: sourceUrl,
    shipping_deadline: shippingDeadline || "",
    mail_deadline: mailDeadline || "",
    dropoff_deadline: dropoffDeadline || "",
    judging_date: judgingDate || "",
    delivery_method: deliveryMethod,
    notes: notes.join("\n"),
    entry_fee: entryFee,
    bottles_per_entry: bottles,
    source_type: plain.includes("BCOE&M") || raw.includes("shipping_close") ? "BCOE&M" : "Web Page",
  };
}

// ------------------------------------------------------------------ Beer Awards Platform

export function bapCompetitionKey(rawUrl) {
  let url = pyStrip(rawUrl);
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!BAP_HOSTS.includes(parsed.hostname.toLowerCase())) return null;
  const segments = parsed.pathname.split("/").filter(Boolean);
  const bad = "That Beer Awards Platform address doesn't point to a competition page.";
  if (!segments.length || BAP_RESERVED_PATHS.has(segments[0].toLowerCase())) fail(bad);
  let key;
  try {
    key = decodeURIComponent(segments[0]);
  } catch {
    key = segments[0];
  }
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(key)) fail(bad);
  return key;
}

function zoneOrNull(tz) {
  const name = String(tz || DEFAULT_TIMEZONE).trim().replace(/^:+/, "") || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: name });
    return name;
  } catch {
    return null;
  }
}

const ISO_MOMENT = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2})(?::?(\d{2})(?::?(\d{2})(?:[.,](\d{1,6}))?)?)?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/;

// _bap_local_date: a BAP UTC time (e.g. 2027-01-30T05:00:00.000Z) as a date in the time zone.
function bapLocalDate(value, zone) {
  if (typeof value !== "string" || !pyStrip(value)) return "";
  const text = pyStrip(value);
  const m = text.match(ISO_MOMENT);
  const fallback = () => parseDateToken(text.slice(0, 10)) || "";
  if (!m) return fallback();
  const [y, mo, d, hh = "0", mi = "0", ss = "0", frac = "0", off] = m.slice(1);
  if (!isoIfReal(Number(y), Number(mo), Number(d)) || Number(hh) > 23 || Number(mi) > 59 || Number(ss) > 59) return fallback();
  if (!off) return `${y}-${mo}-${d}`;
  let offsetMin = 0;
  if (off !== "Z") {
    const sign = off[0] === "-" ? -1 : 1;
    const digits = off.slice(1).replace(":", "");
    offsetMin = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4) || 0));
  }
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mi), Number(ss), Number(frac.padEnd(3, "0").slice(0, 3))) - offsetMin * 60000;
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

const bapWindow = (start, end) => (start && end && start !== end ? `${start} to ${end}` : end || start);
const field = (obj, key) => pyStrip(pyStr(truthy(obj[key]) ? obj[key] : ""));

export function parseBapCompetition(data, sourceUrl, tzName) {
  let comp = isDict(data.competition) ? data.competition : data;
  if (!isDict(comp)) comp = {};
  const zone = zoneOrNull(tzName);

  const name = field(comp, "name");
  const place = [field(comp, "city"), field(comp, "state")];
  const country = field(comp, "country");
  if (country && !["us", "usa"].includes(country.toLowerCase())) place.push(country.length <= 3 ? country.toUpperCase() : country);
  const location = place.filter(Boolean).join(", ");

  const regOpen = bapLocalDate(comp.submissionStart, zone);
  const regClose = bapLocalDate(comp.submissionEnd, zone);
  const dropOpen = bapLocalDate(comp.dropOffStart, zone);
  const dropClose = bapLocalDate(comp.dropOffEnd, zone);
  const judgeStart = bapLocalDate(comp.judgingStart, zone);
  const judgeEnd = bapLocalDate(comp.judgingEnd, zone);
  const shippingDeadline = dropClose || regClose;

  const notes = [];
  const prices = Array.isArray(comp.prices) ? comp.prices : [];
  const price = prices.find((p) => isDict(p) && truthy(p.default)) || (prices.length && isDict(prices[0]) ? prices[0] : null);
  let entryFee = null;
  if (price && field(price, "registrationPrice")) {
    const amount = pyStrip(pyStr(price.registrationPrice));
    entryFee = money(amount);
    const currency = field(price, "currency").toUpperCase();
    notes.push(`Fee: ${currency === "" || currency === "USD" ? `$${amount}` : `${amount} ${currency}`} per entry`);
  }
  if (regOpen || regClose) notes.push(`Registration window: ${bapWindow(regOpen, regClose)}`);
  if (dropOpen || dropClose) notes.push(`Drop-off/mail-in window: ${bapWindow(dropOpen, dropClose)}`);
  if (judgeStart || judgeEnd) notes.push(`Judging: ${bapWindow(judgeStart, judgeEnd)}`);
  let bottles = null;
  if (field(comp, "numberOfBottles")) {
    const t = pyStrip(pyStr(comp.numberOfBottles));
    bottles = /^[+-]?\d+(?:_\d+)*$/.test(t) ? Number.parseInt(t.replaceAll("_", ""), 10) : null;
    notes.push(`Bottles per entry: ${t}`);
  }
  if (field(comp, "maxEntriesPerParticipant")) notes.push(`Max entries per entrant: ${field(comp, "maxEntriesPerParticipant")}`);
  if (field(comp, "contactEmail")) notes.push(`Contact: ${field(comp, "contactEmail")}`);

  return {
    name,
    organizer: "",
    location,
    website_url: sourceUrl,
    shipping_deadline: shippingDeadline,
    mail_deadline: dropClose,
    dropoff_deadline: dropClose,
    judging_date: judgeStart,
    delivery_method: "mail",
    notes: notes.join("\n"),
    entry_fee: entryFee,
    bottles_per_entry: bottles !== null && bottles > 0 && bottles <= 50 ? bottles : null,
    source_type: "BAP",
  };
}

// ------------------------------------------------------------------ fetching

function ipv4Blocked(parts) {
  const [a, b, c] = parts;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function ipv6Blocked(host) {
  const h = host.toLowerCase();
  const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4Blocked(mapped[1].split(".").map(Number));
  const groups = h.split(":");
  const first = Number.parseInt(groups[0] || "0", 16);
  const second = Number.parseInt(groups[1] || "0", 16);
  // Only global unicast (2000::/3) is public, less 2001::/23 and 2001:db8::/32.
  if (!(first >= 0x2000 && first <= 0x3fff)) return true;
  return first === 0x2001 && (second < 0x200 || second === 0xdb8);
}

// validate_public_http_url: http(s) only, and never a private or local address. Workers can't
// look up DNS, so names are checked by Cloudflare itself, which won't fetch private addresses.
export function validatePublicHttpUrl(rawUrl) {
  const url = pyStrip(rawUrl);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    fail("Please provide a valid http:// or https:// URL.");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.host) fail("Please provide a valid http:// or https:// URL.");
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!host) fail("URL is missing a hostname.");
  const private_ = "Access to private or local network addresses is not allowed.";
  if (host === "localhost" || host.endsWith(".localhost")) fail(private_);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && ipv4Blocked(host.split(".").map(Number))) fail(private_);
  if (host.includes(":") && ipv6Blocked(host)) fail(private_);
  return url;
}

const REASONS = {
  400: "Bad Request", 401: "Unauthorized", 402: "Payment Required", 403: "Forbidden", 404: "Not Found",
  405: "Method Not Allowed", 406: "Not Acceptable", 408: "Request Timeout", 410: "Gone", 418: "I'm a Teapot",
  429: "Too Many Requests", 451: "Unavailable For Legal Reasons", 500: "Internal Server Error", 501: "Not Implemented",
  502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout", 520: "", 521: "", 522: "", 523: "", 524: "",
};

function charsetOf(contentType) {
  const m = contentType.match(/;\s*charset\s*=\s*"?([^";\s]+)"?/i);
  return m ? m[1].toLowerCase() : null;
}

async function fetchText(rawUrl, accept, allowedTypes) {
  let url = validatePublicHttpUrl(rawUrl);
  for (let hop = 0; ; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let resp;
    try {
      resp = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": USER_AGENT, Accept: accept, "Accept-Language": "en-US,en;q=0.9" },
      });
    } catch (err) {
      clearTimeout(timer);
      if (controller.signal.aborted) fail("The competition site took too long to respond.");
      fail(`Failed to fetch URL: ${err && err.message ? err.message : err}`);
    }
    const location = resp.headers.get("Location");
    if ([301, 302, 303, 307, 308].includes(resp.status) && location) {
      clearTimeout(timer);
      const reason = resp.statusText || REASONS[resp.status] || "";
      if (hop >= 10) {
        fail(`Remote site returned HTTP ${resp.status} (The HTTP server returned a redirect error that would lead to an infinite loop.\nThe last 30x error message was:\n${reason}).`);
      }
      let next;
      try {
        next = new URL(location, url).href;
      } catch {
        fail("Please provide a valid http:// or https:// URL.");
      }
      validatePublicHttpUrl(next);
      url = next;
      continue;
    }
    try {
      if (resp.status < 200 || resp.status >= 300) {
        fail(`Remote site returned HTTP ${resp.status} (${resp.statusText || REASONS[resp.status] || ""}).`);
      }
      validatePublicHttpUrl(url);
      const contentType = (resp.headers.get("Content-Type") || "").toLowerCase();
      if (contentType && !allowedTypes.some((t) => contentType.includes(t))) fail(`URL returned unexpected content (${contentType}).`);
      let data;
      try {
        data = new Uint8Array(await resp.arrayBuffer());
      } catch (err) {
        if (controller.signal.aborted) fail("The competition site took too long to respond.");
        fail("The connection to the competition site failed.");
      }
      if (data.length > MAX_HTML_BYTES) fail("Competition page is too large to parse.");
      let decoder;
      try {
        decoder = new TextDecoder(charsetOf(contentType) || "utf-8");
      } catch {
        decoder = new TextDecoder("utf-8");
      }
      return [url, decoder.decode(data)];
    } finally {
      clearTimeout(timer);
    }
  }
}

async function importBapCompetition(key, pageUrl, tzName) {
  const apiUrl = `${BAP_API_URL}?${new URLSearchParams({ competitionKey: key })}`;
  let body;
  try {
    [, body] = await fetchText(apiUrl, "application/json", ["json"]);
  } catch (err) {
    if (err instanceof ImportError && err.message.includes("HTTP 404")) fail("Beer Awards Platform has no competition at that address.");
    throw err;
  }
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    fail("Beer Awards Platform sent a response that couldn't be read.");
  }
  if (!isDict(data)) fail("Beer Awards Platform sent a response that couldn't be read.");
  return parseBapCompetition(data, pageUrl, tzName);
}

// import_competition_from_url. Throws ImportError with a message for the screen.
export async function importCompetitionFromUrl(rawUrl, tzName) {
  const key = bapCompetitionKey(rawUrl);
  let parsed;
  if (key) {
    parsed = await importBapCompetition(key, `https://beerawardsplatform.com/${key}`, tzName);
  } else {
    const [finalUrl, raw] = await fetchText(rawUrl, "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", ["html", "xml", "text"]);
    parsed = parseCompetitionHtml(raw, finalUrl);
  }
  if (!parsed.name && !parsed.shipping_deadline && !parsed.judging_date) fail("Could not detect competition details on that page.");
  return parsed;
}
