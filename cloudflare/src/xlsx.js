// A small .xlsx reader: enough to read cell values (numbers, text, dates as numbers) from
// every sheet of a workbook. An .xlsx file is a ZIP of XML files; this reads the ZIP's
// central directory, inflates the parts it needs with DecompressionStream, and pulls the
// cells out of the sheet XML.

const td = new TextDecoder();

function u16(b, o) { return b[o] | (b[o + 1] << 8); }
function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

function zipEntries(bytes) {
  // End of central directory record: signature 0x06054b50, within the last 64 KB.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a ZIP file");
  const count = u16(bytes, eocd + 10);
  let p = u32(bytes, eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (u32(bytes, p) !== 0x02014b50) throw new Error("bad ZIP directory");
    const method = u16(bytes, p + 10);
    const compSize = u32(bytes, p + 20);
    const nameLen = u16(bytes, p + 28);
    const extraLen = u16(bytes, p + 30);
    const commentLen = u16(bytes, p + 32);
    const local = u32(bytes, p + 42);
    const name = td.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, { method, compSize, local });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(bytes, entry) {
  const p = entry.local;
  const start = p + 30 + u16(bytes, p + 26) + u16(bytes, p + 28);
  const data = bytes.subarray(start, start + entry.compSize);
  if (entry.method === 0) return td.decode(data);
  if (entry.method !== 8) throw new Error(`unsupported ZIP compression ${entry.method}`);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return td.decode(await new Response(stream).arrayBuffer());
}

const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function xmlText(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return XML_ENTITIES[e] ?? all;
  });
}
// The text of an <si> or <is> element: all its <t> runs joined.
const runText = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => xmlText(m[1])).join("");

function colIndex(ref) {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Returns { sheetName: rows } where rows[r][c] is a number, a string, or undefined.
export async function readWorkbook(bytes) {
  const entries = zipEntries(bytes);
  const get = async (name) => (entries.has(name) ? readEntry(bytes, entries.get(name)) : null);
  const workbook = await get("xl/workbook.xml");
  const rels = (await get("xl/_rels/workbook.xml.rels")) || "";
  if (!workbook) throw new Error("not an Excel workbook");
  const shared = [...((await get("xl/sharedStrings.xml")) || "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runText(m[1]));
  const targets = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1] || "";
    return [id, target.startsWith("/") ? target.slice(1) : `xl/${target}`];
  }));
  const sheets = {};
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = xmlText(/\bname="([^"]*)"/.exec(m[0])?.[1] || "");
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1];
    const xml = await get(targets.get(rid) || "");
    if (!xml) continue;
    const rows = [];
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      if (!ref || !c[2]) continue;
      const type = /\bt="(\w+)"/.exec(attrs)?.[1] || "n";
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1];
      let value;
      if (type === "s") value = shared[Number(v)];
      else if (type === "inlineStr") value = runText(c[2]);
      else if (type === "str" || type === "e") value = v === undefined ? undefined : xmlText(v);
      else if (type === "b") value = v === "1";
      else value = v === undefined || v === "" ? undefined : Number(v);
      if (value === undefined || value === "") continue;
      const r = Number(ref.replace(/[A-Z]+/, "")) - 1;
      (rows[r] ||= [])[colIndex(ref)] = value;
    }
    sheets[name] = rows;
  }
  return sheets;
}

// An Excel date serial number as YYYY-MM-DD.
export function excelDate(serial) {
  return new Date(Math.round((serial - 25569) * 86400000)).toISOString().slice(0, 10);
}
