// Score sheets: a port of the score sheet routes in app/main.py. The files live in R2 (the
// SHEETS bucket) under the same random names the Python app uses on disk; the score_sheets
// table is the same.

import { settingsFrom } from "./state.js";
import { HttpError, removeStoredFiles, utcNowIso } from "./writes.js";

const ALLOWED_FILE_TYPES = { ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

function detectMagicMime(head) {
  const starts = (bytes) => bytes.every((b, i) => head[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  return null;
}

// Path(name).suffix in Python: the last ".xxx" of the name, unless the name starts with it.
function pySuffix(name) {
  const i = name.lastIndexOf(".");
  if (i <= 0 || i === name.length - 1) return "";
  return name.slice(i);
}

// validate_and_detect_upload in app/logic.py: [clean original name, extension, MIME type].
export function validateAndDetectUpload(filename, head) {
  const rawName = String(filename || "").split("/").pop();
  let sanitized = rawName.replace(/[\x00-\x1f\x7f"\\/:*?<>|]+/g, "_").replace(/^[ .]+|[ .]+$/g, "");
  if (!sanitized) sanitized = "scoresheet";
  const ext = pySuffix(sanitized).toLowerCase();
  if (!(ext in ALLOWED_FILE_TYPES)) throw new HttpError(400, "Unsupported file type. Allowed extensions: PDF, PNG, JPG, JPEG.");
  const expected = ALLOWED_FILE_TYPES[ext];
  if (detectMagicMime(head) !== expected) {
    throw new HttpError(400, `File content does not match ${ext.toUpperCase()} format. Upload a valid PDF, PNG, or JPG file.`);
  }
  return [sanitized, ext === ".jpeg" ? ".jpg" : ext, expected];
}

const sheetUrls = (sheet) => ({ ...sheet, view_url: `/api/score-sheets/${sheet.id}`, download_url: `/api/score-sheets/${sheet.id}?download=1` });

export async function uploadScoreSheets(request, env, entryId) {
  const db = env.DB;
  let form;
  try {
    form = await request.formData();
  } catch {
    form = null;
  }
  const files = form ? form.getAll("files").filter((f) => typeof f === "object" && f !== null && "arrayBuffer" in f) : [];
  // Like FastAPI: a request without files is turned away before the entry is looked up.
  if (!files.length) {
    return { validation: [{ type: "missing", loc: ["body", "files"], msg: "Field required", input: null }] };
  }
  if (!(await db.prepare("SELECT id FROM entries WHERE id = ?").bind(entryId).first())) {
    throw new HttpError(404, "Entry not found");
  }
  const settings = settingsFrom(env);
  const maxBytes = settings.maxUploadMb * 1024 * 1024;
  const ready = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.length) throw new HttpError(400, "Uploaded file is empty");
    const [originalName, ext, mime] = validateAndDetectUpload(file.name, bytes.subarray(0, 65536));
    if (bytes.length > maxBytes) throw new HttpError(413, `File exceeds maximum size of ${settings.maxUploadMb} MB`);
    const stored = `${crypto.randomUUID().replaceAll("-", "")}${ext}`;
    ready.push({ bytes, originalName, mime, stored });
  }
  // Files first, then the rows; if the rows fail, the files are removed again.
  await Promise.all(ready.map((f) => env.SHEETS.put(f.stored, f.bytes, { httpMetadata: { contentType: f.mime } })));
  const now = utcNowIso();
  try {
    const results = await db.batch(
      ready.map((f) =>
        db
          .prepare(
            "INSERT INTO score_sheets (entry_id, original_filename, stored_filename, mime_type, size_bytes, uploaded_at) " +
              "VALUES (?, ?, ?, ?, ?, ?) RETURNING *",
          )
          .bind(entryId, f.originalName, f.stored, f.mime, f.bytes.length, now),
      ),
    );
    return { created: results.map((r) => sheetUrls(r.results[0])) };
  } catch (err) {
    await env.SHEETS.delete(ready.map((f) => f.stored));
    throw err;
  }
}

// urllib.parse.quote(name): what Starlette puts in filename*= for names that need it.
function pyQuote(text) {
  const bytes = new TextEncoder().encode(text);
  let out = "";
  for (const b of bytes) {
    const c = String.fromCharCode(b);
    out += /[A-Za-z0-9_.\-~/]/.test(c) ? c : `%${b.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

export async function getScoreSheet(env, sheetId, download) {
  const sheet = await env.DB.prepare("SELECT * FROM score_sheets WHERE id = ?").bind(sheetId).first();
  if (!sheet) throw new HttpError(404, "Score sheet not found");
  const object = await env.SHEETS.get(sheet.stored_filename);
  if (!object) throw new HttpError(404, "Score sheet file missing from storage");
  const disposition = download ? "attachment" : "inline";
  const quoted = pyQuote(sheet.original_filename);
  return new Response(object.body, {
    headers: {
      "Content-Type": sheet.mime_type,
      "Content-Length": String(object.size),
      "Content-Disposition":
        quoted !== sheet.original_filename
          ? `${disposition}; filename*=utf-8''${quoted}`
          : `${disposition}; filename="${sheet.original_filename}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function deleteScoreSheet(env, sheetId) {
  const row = await env.DB.prepare("SELECT stored_filename FROM score_sheets WHERE id = ?").bind(sheetId).first();
  if (!row) throw new HttpError(404, "Score sheet not found");
  await env.DB.prepare("DELETE FROM score_sheets WHERE id = ?").bind(sheetId).run();
  await removeStoredFiles(env, [row.stored_filename]);
  return { deleted: true };
}
