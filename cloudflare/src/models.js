// The request bodies the API accepts: a port of the Pydantic models in app/main.py.
// Keep field names, limits and messages in step with them.

import { AWARDS, ENTRY_STATUSES, SCORE_SECTIONS } from "./logic.js";
import { blankToNone, oneOf, pyStr, reject, strictDate, stripText } from "./validate.js";

export const DELIVERY_METHODS = ["mail", "dropoff"];
export const COMPETITION_MANUAL_STATUSES = ["auto", "shipped", "judged"];
export const PLACES = ["None", "1st", "2nd", "3rd", "HM", "HM 1st", "HM 2nd", "HM 3rd"];
export const BEER_STATUSES = ["Planned", "Brewing", "Conditioning", "Packaged"];
export const ARCHIVE_MODES = ["auto", "archived", "active"];
export const BEER_EXTRA_FIELDS = ["batch_number", "bottles_packaged", "ready_days"];

const text = (maxLen, extra = {}) => ({ type: "str", default: "", maxLen, before: stripText, ...extra });

const manualStatus = (v) => {
  const val = v.trim().toLowerCase();
  return oneOf(COMPETITION_MANUAL_STATUSES, "manual_status")(val);
};

export const CompetitionPayload = {
  name: text(200, { required: true, minLen: 1 }),
  organizer: text(200),
  location: text(200),
  website_url: text(500),
  // Required unless judging_only: then it defaults to the first judging day (see competitionChecks).
  shipping_deadline: { type: "str", default: "", after: (v) => (v.trim() ? strictDate(v.trim()) : "") },
  judging_date: {
    type: "str",
    default: "",
    before: (v) => (v === null || v === undefined ? "" : pyStr(v).trim()),
    after: (v) => (v ? strictDate(v) : ""),
  },
  prep_lead_days: { type: "int", default: 28, min: 0, max: 365 },
  ship_lead_days: { type: "int", default: 5, min: 0, max: 365 },
  delivery_method: {
    type: "str",
    default: "mail",
    before: (v) => {
      const val = v === null || v === undefined ? "mail" : pyStr(v).trim().toLowerCase().replaceAll("-", "").replaceAll(" ", "");
      return oneOf(DELIVERY_METHODS, "delivery_method")(val);
    },
  },
  manual_status: { type: "str", default: "auto", after: manualStatus },
  notes: text(4000),
  entered: { type: "bool", default: false },
  paid: { type: "bool", default: false },
  entry_fee: { type: "float", nullable: true, default: null, min: 0, max: 10000, before: blankToNone },
  bottles_per_entry: { type: "int", nullable: true, default: null, min: 0, max: 50, before: blankToNone },
  shipping_cost: { type: "float", nullable: true, default: null, min: 0, max: 100000, before: blankToNone },
  judging: { type: "bool", default: false },
  judging_only: { type: "bool", default: false },
  my_judging_dates: {
    type: "list",
    default: () => [],
    maxLen: 10,
    items: { type: "str" },
    before: (v) => {
      if (v === null || v === undefined) return [];
      if (typeof v === "string") return v.split(",").map((p) => p.trim()).filter(Boolean);
      return v;
    },
    after: (v) => [...new Set(v.filter((t) => t.trim()).map((t) => strictDate(t.trim())))].sort(),
  },
};

// The model check on CompetitionPayload in app/main.py (_deadline_or_judging).
export function competitionChecks(data) {
  if (data.judging_only) {
    data.judging = true;
    if (!data.shipping_deadline) {
      const first = data.my_judging_dates.length ? data.my_judging_dates[0] : data.judging_date;
      if (!first) reject("Add a judging day for a competition you're only judging");
      data.shipping_deadline = first;
    }
  } else if (!data.shipping_deadline) {
    reject("Shipping / drop-off deadline is required");
  }
  if (!data.judging) data.my_judging_dates = [];
}

export const CompetitionFlagsPayload = {
  entered: { type: "bool", nullable: true, default: null },
  paid: { type: "bool", nullable: true, default: null },
};

export const CompetitionStatusPayload = {
  manual_status: { type: "str", required: true, after: manualStatus },
  apply_to_entries: { type: "bool", default: false },
};

export const ProfilePayload = Object.fromEntries(
  [
    ["name", 200], ["email", 200], ["phone", 50], ["address", 1000], ["clubs", 1000],
    ["circuits", 1000], ["aha_number", 50], ["bjcp_id", 50], ["mhp_number", 50],
  ].map(([name, max]) => [name, text(max)]),
);

const sectionScore = (max) => ({ type: "float", nullable: true, default: null, min: 0, max, before: blankToNone });

export const JudgeScorePayload = {
  judge_name: text(100),
  ...Object.fromEntries(Object.entries(SCORE_SECTIONS).map(([k, max]) => [k, sectionScore(max)])),
  total: sectionScore(50),
};

export const BeerPayload = {
  name: text(200, { required: true, minLen: 1 }),
  bjcp_style: text(150),
  batch_notes: text(4000),
  status: { type: "str", nullable: true, default: null, after: (v) => (v === null ? null : oneOf(BEER_STATUSES, "status")(v)) },
  competition_ids: { type: "list", default: () => [], maxLen: 200, items: { type: "int" } },
  batch_number: text(50),
  bottles_packaged: { type: "int", nullable: true, default: null, min: 0, max: 10000, before: blankToNone },
  ready_days: { type: "int", nullable: true, default: null, min: 1, max: 730, before: blankToNone },
};

export const ArchivePayload = {
  mode: { type: "str", required: true, after: oneOf(ARCHIVE_MODES, "mode") },
};

export const AddBeersPayload = {
  beer_ids: { type: "list", required: true, minLen: 1, maxLen: 200, items: { type: "int" } },
};

const place = (v) => (v === null ? null : oneOf(PLACES, "place")(v));

export const EntryPayload = {
  competition_id: { type: "int", required: true, gt: 0 },
  beer_id: { type: "int", nullable: true, default: null, gt: 0 },
  beer_name: text(200),
  bjcp_style: text(150),
  batch_notes: text(4000),
  entry_status: { type: "str", default: "Planned", after: oneOf(ENTRY_STATUSES, "entry_status") },
  beer_status: { type: "str", nullable: true, default: null, after: (v) => (v === null ? null : oneOf(BEER_STATUSES, "beer_status")(v)) },
  score: {
    type: "float",
    nullable: true,
    default: null,
    min: 0,
    max: 50,
    before: (v) => {
      if (v === null || v === undefined || v === "") return null;
      if (typeof v === "boolean") return v ? 1 : 0;
      if (typeof v === "number") return v;
      if (typeof v === "string" && /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/.test(v)) return Number(v);
      return reject(`could not convert string to float: '${pyStr(v)}'`);
    },
  },
  award: { type: "str", default: "None", after: oneOf(AWARDS, "award") },
  category_place: { type: "str", nullable: true, default: null, after: place },
  bos_place: { type: "str", nullable: true, default: null, after: place },
  judge_notes: text(4000),
  judge_scores: { type: "list", nullable: true, default: null, maxLen: 10, items: { type: "object", fields: JudgeScorePayload } },
};

export function entryNeedsABeer(data) {
  if (data.beer_id === null && !data.beer_name) reject("Choose a beer or give a beer name");
}
