// Safety check for the open data that On The Record and others depend on.
// Run from the repo root after build-archive.mjs and before pushing:
//   node scripts/check-data.mjs
// Fails (exit 1) if a data file doesn't parse, a required field is missing,
// or a field, body key or source URL that was published before has disappeared.
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";

const REQUIRED = {
  meetings: ["date", "time", "body", "body_key", "title", "status", "note", "official_source", "first_seen", "last_seen"],
  documents: ["date", "body", "body_key", "title", "url", "summary", "first_seen", "last_seen"],
  bodies: ["key", "name", "type", "schedule", "location", "official_site", "phone"],
  sources: ["name", "url", "region", "tier"],
};
const errors = [];
const load = (txt, label) => { try { return JSON.parse(txt); } catch (e) { errors.push(`${label}: does not parse (${e.message})`); return null; } };
const prev = path => { try { return execSync(`git show HEAD:${path}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }); } catch { return null; } };
const fieldsOf = rows => new Set(rows.flatMap(r => Object.keys(r)));

for (const [name, req] of Object.entries(REQUIRED)) {
  const path = `public/data/${name}.json`;
  const cur = load(readFileSync(path, "utf8"), path); if (!cur) continue;
  const rows = cur[name];
  if (!Array.isArray(rows) || !rows.length) { errors.push(`${path}: no "${name}" rows`); continue; }
  rows.forEach((r, i) => { for (const f of req) if (!(f in r)) errors.push(`${path}: row ${i} missing "${f}"`); });

  const oldTxt = prev(path); if (!oldTxt) continue;
  const old = load(oldTxt, `${path} (last commit)`); if (!old || !Array.isArray(old[name])) continue;
  const curFields = fieldsOf(rows);
  for (const f of fieldsOf(old[name])) if (!curFields.has(f)) errors.push(`${path}: field "${f}" was removed`);
  const keyOf = { bodies: r => r.key, sources: r => r.url, documents: r => r.url };
  if (keyOf[name]) {
    const now = new Set(rows.map(keyOf[name]));
    for (const r of old[name]) if (!now.has(keyOf[name](r))) errors.push(`${path}: "${keyOf[name](r)}" was removed`);
  }
}

if (errors.length) { console.error("Data check FAILED:\n- " + errors.slice(0, 40).join("\n- ")); process.exit(1); }
console.log("Data check passed: meetings, documents, bodies and sources are intact.");
