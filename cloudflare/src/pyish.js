// Small helpers that behave like the Python the app is written in, so the Worker gives
// the same answers as app/logic.py and app/main.py.

// Python's round(x, n): round half to even on the number's exact decimal value.
export function pyRound(x, n = 0) {
  if (x === null || x === undefined || !Number.isFinite(x)) return x;
  const neg = x < 0;
  const exact = Math.abs(x).toFixed(20); // exact binary value, to 20 decimal places
  const [intPart, fracPart] = exact.split(".");
  const keep = fracPart.slice(0, n);
  const rest = fracPart.slice(n);
  let digits = (intPart + keep).split("").map(Number);
  const first = Number(rest[0]);
  const tail = rest.slice(1);
  let roundUp;
  if (first > 5) roundUp = true;
  else if (first < 5) roundUp = false;
  else if (/[1-9]/.test(tail)) roundUp = true;
  else roundUp = digits.length > 0 && digits[digits.length - 1] % 2 === 1; // exact tie: to even
  if (roundUp) {
    let i = digits.length - 1;
    while (i >= 0) {
      if (digits[i] === 9) {
        digits[i] = 0;
        i -= 1;
      } else {
        digits[i] += 1;
        break;
      }
    }
    if (i < 0) digits = [1, ...digits];
  }
  const s = digits.join("");
  const whole = s.slice(0, s.length - n) || "0";
  const frac = n > 0 ? s.slice(s.length - n) : "";
  const out = Number(n > 0 ? `${whole}.${frac}` : whole);
  return neg && out !== 0 ? -out : out;
}

// Python's str.casefold() is close enough to toLowerCase() for names and styles.
export const casefold = (s) => String(s ?? "").toLowerCase();

// Compare two values the way Python compares tuples of str / int / float.
export function cmp(a, b) {
  if (Array.isArray(a)) {
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
      const c = cmp(a[i], b[i]);
      if (c !== 0) return c;
    }
    return a.length - b.length;
  }
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function sortBy(items, keyFn, reverse = false) {
  const sign = reverse ? -1 : 1;
  return [...items].sort((x, y) => sign * cmp(keyFn(x), keyFn(y)));
}

export const sum = (values) => values.reduce((t, v) => t + v, 0);

// Dates are plain YYYY-MM-DD strings, as in the Python app. They are counted as days
// since 1970-01-01 so the arithmetic never touches time zones.
export function dayNumber(iso) {
  const [y, m, d] = iso.trim().split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function isoFromDay(day) {
  return new Date(day * 86400000).toISOString().slice(0, 10);
}

export function parseIsoDate(value) {
  if (!value || !String(value).trim()) return null;
  return dayNumber(String(value));
}

// Today's date in the given time zone, like Settings.today() in app/config.py.
export function todayIn(timeZone) {
  const fmt = (tz) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  try {
    return fmt(timeZone);
  } catch {
    return fmt("UTC");
  }
}
