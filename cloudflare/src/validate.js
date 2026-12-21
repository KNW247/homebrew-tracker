// Request checks that match the Pydantic models in app/main.py, so a bad request gets the
// same status (422) and a readable message on both servers. Pydantic's "lax" conversions
// are copied where the screens could send them: numbers as text, "" for an empty number,
// true/false as text.

export class ValidationError extends Error {
  constructor(errors) {
    super("Validation failed");
    this.errors = errors;
  }
}

class FieldError extends Error {
  constructor(msg, type = "value_error") {
    super(msg);
    this.type = type;
  }
}

const isStr = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

const NUMERIC_TEXT = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/;

function toInt(v) {
  if (typeof v === "boolean") return v ? 1 : 0;
  if (isNum(v)) {
    if (!Number.isInteger(v)) throw new FieldError("Input should be a valid integer, got a number with a fractional part", "int_from_float");
    return v;
  }
  if (isStr(v) && /^\s*[+-]?\d+\s*$/.test(v)) return Number.parseInt(v, 10);
  throw new FieldError("Input should be a valid integer", "int_parsing");
}

function toFloat(v) {
  if (typeof v === "boolean") return v ? 1 : 0;
  if (isNum(v)) return v;
  if (isStr(v) && NUMERIC_TEXT.test(v)) return Number(v);
  throw new FieldError("Input should be a valid number", "float_parsing");
}

const TRUE_TEXT = ["1", "on", "t", "true", "y", "yes"];
const FALSE_TEXT = ["0", "off", "f", "false", "n", "no"];

function toBool(v) {
  if (typeof v === "boolean") return v;
  if (v === 0 || v === 1) return v === 1;
  if (isStr(v)) {
    const t = v.trim().toLowerCase();
    if (TRUE_TEXT.includes(t)) return true;
    if (FALSE_TEXT.includes(t)) return false;
  }
  throw new FieldError("Input should be a valid boolean", "bool_parsing");
}

function toStr(v) {
  if (isStr(v)) return v;
  throw new FieldError("Input should be a valid string", "string_type");
}

const CONVERT = { int: toInt, float: toFloat, bool: toBool, str: toStr };

// Python's str(value) for the "before" validators that turn any value into text.
export function pyStr(v) {
  if (v === true) return "True";
  if (v === false) return "False";
  if (isNum(v)) return Number.isInteger(v) ? String(v) : String(v);
  if (v === null || v === undefined) return "None";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

// Spec for one field:
//   type: int | float | bool | str | list | object
//   required, nullable, default
//   before(value) / after(value): like Pydantic field validators (throw FieldError to reject)
//   min / max / gt (numbers), minLen / maxLen (text and lists), items (spec for list items)
function checkField(spec, value) {
  let v = value;
  if (spec.before) v = spec.before(v);
  if (v === null && spec.nullable) return spec.after ? spec.after(null) : null;
  if (v === null || v === undefined) {
    throw new FieldError(`Input should be a valid ${spec.type === "str" ? "string" : spec.type}`, `${spec.type}_type`);
  }
  if (spec.type === "list") {
    if (!Array.isArray(v)) throw new FieldError("Input should be a valid list", "list_type");
    if (spec.minLen !== undefined && v.length < spec.minLen) {
      throw new FieldError(`List should have at least ${spec.minLen} item${spec.minLen === 1 ? "" : "s"} after validation, not ${v.length}`, "too_short");
    }
    if (spec.maxLen !== undefined && v.length > spec.maxLen) {
      throw new FieldError(`List should have at most ${spec.maxLen} items after validation, not ${v.length}`, "too_long");
    }
    v = v.map((item) => checkField(spec.items, item));
  } else if (spec.type === "object") {
    v = parseModel(v, spec.fields, []).data;
  } else {
    v = CONVERT[spec.type](v);
    if (spec.type === "str") {
      if (spec.minLen !== undefined && v.length < spec.minLen) {
        throw new FieldError(`String should have at least ${spec.minLen} character${spec.minLen === 1 ? "" : "s"}`, "string_too_short");
      }
      if (spec.maxLen !== undefined && v.length > spec.maxLen) {
        throw new FieldError(`String should have at most ${spec.maxLen} characters`, "string_too_long");
      }
    } else if (spec.type !== "bool") {
      if (spec.gt !== undefined && !(v > spec.gt)) throw new FieldError(`Input should be greater than ${spec.gt}`, "greater_than");
      if (spec.min !== undefined && v < spec.min) throw new FieldError(`Input should be greater than or equal to ${spec.min}`, "greater_than_equal");
      if (spec.max !== undefined && v > spec.max) throw new FieldError(`Input should be less than or equal to ${spec.max}`, "less_than_equal");
    }
  }
  return spec.after ? spec.after(v) : v;
}

// Returns { data, sent } where sent is the set of fields present in the request
// (Pydantic's model_fields_set). Throws ValidationError with every field problem.
export function parseModel(body, fields, loc = ["body"], modelCheck) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new ValidationError([{ type: "model_attributes_type", loc, msg: "Input should be a valid dictionary or object to extract fields from", input: body }]);
  }
  const data = {};
  const sent = new Set();
  const errors = [];
  for (const [name, spec] of Object.entries(fields)) {
    if (!(name in body)) {
      if (spec.required) {
        errors.push({ type: "missing", loc: [...loc, name], msg: "Field required", input: body });
      } else {
        data[name] = typeof spec.default === "function" ? spec.default() : spec.default;
      }
      continue;
    }
    sent.add(name);
    try {
      data[name] = checkField(spec, body[name]);
    } catch (err) {
      if (err instanceof ValidationError) {
        errors.push(...err.errors.map((e) => ({ ...e, loc: [...loc, name, ...e.loc] })));
      } else if (err instanceof FieldError) {
        const msg = err.type === "value_error" ? `Value error, ${err.message}` : err.message;
        errors.push({ type: err.type, loc: [...loc, name], msg, input: body[name] });
      } else {
        throw err;
      }
    }
  }
  if (!errors.length && modelCheck) {
    try {
      modelCheck(data);
    } catch (err) {
      if (!(err instanceof FieldError)) throw err;
      errors.push({ type: "value_error", loc, msg: `Value error, ${err.message}`, input: body });
    }
  }
  if (errors.length) throw new ValidationError(errors);
  return { data, sent };
}

export function reject(msg) {
  throw new FieldError(msg);
}

// ------------------------------------------------------------------ shared field helpers

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// _parse_strict_date in app/main.py: YYYY-MM-DD only, and a real calendar date.
export function strictDate(text) {
  if (!ISO_DATE.test(text)) reject("Dates must use the YYYY-MM-DD format");
  const [y, m, d] = text.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (y < 1 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    if (m < 1 || m > 12) reject("month must be in 1..12");
    reject("day is out of range for month");
  }
  return text;
}

export const stripText = (v) => (v === null || v === undefined ? "" : pyStr(v).trim());
export const blankToNone = (v) => (v === null || v === undefined || (isStr(v) && !v.trim()) ? null : v);

const pyTuple = (items) => `(${items.map((i) => `'${i}'`).join(", ")}${items.length === 1 ? "," : ""})`;

export function oneOf(allowed, label) {
  return (v) => {
    if (!allowed.includes(v)) reject(`${label} must be one of ${pyTuple(allowed)}`);
    return v;
  };
}
