// PublicDocket calendar feeds + change detection (v1, Product Crew Top 5 Item 4).
// Run from the repo root after the daily data update, before pushing:
//   node scripts/generate-calendars.mjs
// Reads public/data/meetings.json, bodies.json and documents.json and writes:
//   public/calendars/<body_key>.ics   one subscribable feed per Flagler body
//   public/calendars/all-flagler.ics  every Flagler body in one feed
//   public/data/changes.json          change log vs the previous run's snapshot
//   public/data/snapshots/meetings-prev.json  (the snapshot the next run diffs against)
// Rules (standing instructions, Dec. 4, 2026): Flagler rows only (skip body_key
// "vol" and any non-Flagler area); "Canceled" / "No longer listed" never appear
// as upcoming; "Date may change" rows carry that caution in the description;
// every event links its official_source — PublicDocket is never cited as the
// source. Only meetings dated today or later (America/New_York) are upcoming.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.env.PD_ROOT || ".";
const DATA = join(ROOT, "public", "data");
const OUT = join(ROOT, "public", "calendars");
const BASE = (process.env.PD_BASE_URL || "https://publicdocket.coastalenterprises386.workers.dev").replace(/\/$/, "");
const UPCOMING = new Set(["Confirmed", "On regular schedule", "Date may change"]);
const GONE = new Set(["Canceled", "No longer listed"]);

const todayET = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, ""); // ends in Z
const rowKey = (r) => `${r.body_key}|${r.date}|${r.time}`;
const uidFor = (r) => r.id || `${r.body_key}-${r.date}-${(parseTime(r.time) || "0000").slice(0, 4)}`;

const load = (name) => JSON.parse(readFileSync(join(DATA, name), "utf8"));
const meetingsFile = load("meetings.json");
const bodiesFile = load("bodies.json");
const documentsFile = load("documents.json");
const bodies = Object.fromEntries(bodiesFile.bodies.map((b) => [b.key, b]));
const flaglerBodies = bodiesFile.bodies.filter((b) => b.area === "Flagler County");

const isFlagler = (r) => r.area === "Flagler County" && r.body_key !== "vol";
const isUpcoming = (r) => isFlagler(r) && UPCOMING.has(r.status) && r.date >= todayET;

// "9:00 a.m." -> "090000"
function parseTime(t) {
  const m = /^(\d{1,2}):(\d{2})\s*([ap])\.m\.$/i.exec((t || "").trim());
  if (!m) return null;
  let h = parseInt(m[1], 10) % 12;
  if (m[3].toLowerCase() === "p") h += 12;
  return `${String(h).padStart(2, "0")}${m[2]}00`;
}

const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line) {
  const out = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > 74) { out.push(cur); cur = " " + ch; }
    else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n");
}

const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  "TZID:America/New_York",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:-0500",
  "TZOFFSETTO:-0400",
  "TZNAME:EDT",
  "DTSTART:19700308T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:-0400",
  "TZOFFSETTO:-0500",
  "TZNAME:EST",
  "DTSTART:19701101T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

function eventFor(r) {
  const time = parseTime(r.time);
  if (!time) return null;
  const body = bodies[r.body_key];
  const desc = [];
  if (r.note) desc.push(r.note);
  if (r.status === "On regular schedule")
    desc.push("Expected: this meeting is on the body's regular schedule and has not yet been confirmed on the official calendar.");
  if (r.status === "Date may change")
    desc.push("Caution: this date may change. Check the official source before you go.");
  desc.push("Length is approximate (about two hours) unless the official source says otherwise.");
  desc.push(`Official source: ${r.official_source}`);
  const lines = [
    "BEGIN:VEVENT",
    `UID:${uidFor(r)}@publicdocket.coastalenterprises386.workers.dev`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=America/New_York:${r.date.replace(/-/g, "")}T${time}`,
    "DURATION:PT2H",
    fold(`SUMMARY:${esc(`${r.body} — ${r.title}`)}`),
  ];
  const where = r.place || (body && body.location);
  if (where) lines.push(fold(`LOCATION:${esc(where)}`));
  lines.push(fold(`DESCRIPTION:${esc(desc.join("\n"))}`));
  lines.push(fold(`URL:${r.official_source}`));
  lines.push("END:VEVENT");
  return lines.join("\r\n");
}

function feed(calName, rows) {
  const events = rows.map(eventFor).filter(Boolean);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Flagler Coastal Enterprises//PublicDocket//EN",
    `X-WR-CALNAME:${calName}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...VTIMEZONE,
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

mkdirSync(OUT, { recursive: true });
const upcoming = meetingsFile.meetings.filter(isUpcoming)
  .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
const summary = [];
writeFileSync(join(OUT, "all-flagler.ics"), feed("PublicDocket — All Flagler County meetings", upcoming));
summary.push(`all-flagler.ics: ${upcoming.length} events`);
for (const b of flaglerBodies) {
  const rows = upcoming.filter((r) => r.body_key === b.key);
  writeFileSync(join(OUT, `${b.key}.ics`), feed(`PublicDocket — ${b.name}`, rows));
  summary.push(`${b.key}.ics: ${rows.length} events`);
}

// ---------- Change detection vs the previous run's snapshot ----------
const snapPath = join(DATA, "snapshots", "meetings-prev.json");
const changesPath = join(DATA, "changes.json");
let changes = [];
if (existsSync(snapPath)) {
  // Rows are keyed by body + date + time (the composite the `id` field
  // encodes) so detection also works against snapshots from before the
  // `id` field existed. Only high-confidence changes are reported:
  // a "new" row must carry a first_seen later than the previous
  // snapshot's generated date, and a "moved" pairing must be the unique
  // candidate on both sides, within 21 days.
  const prev = JSON.parse(readFileSync(snapPath, "utf8"));
  const prevGenerated = prev.generated || "";
  const prevRows = prev.meetings.filter(isFlagler);
  const curRows = meetingsFile.meetings.filter(isFlagler);
  const prevByKey = new Map(prevRows.map((r) => [rowKey(r), r]));
  const curByKey = new Map(curRows.map((r) => [rowKey(r), r]));
  const fresh = (r) => !prevByKey.has(rowKey(r)) && r.first_seen > prevGenerated && UPCOMING.has(r.status);
  const freshRows = curRows.filter(fresh);
  // Moved-pairing pool: any currently-upcoming row whose key is new —
  // a moved listing may keep its original first_seen, so the pool is
  // wider than "fresh"; the unique-candidate rule keeps it honest.
  const pairPool = curRows.filter((r) => !prevByKey.has(rowKey(r)) && UPCOMING.has(r.status));
  const vanished = prevRows.filter((r) => !curByKey.has(rowKey(r)) && UPCOMING.has(r.status) && r.date >= prevGenerated);
  const usedFresh = new Set();
  const movedFrom = new Set();
  const dayDiff = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 864e5);
  for (const old of vanished) {
    const candidates = pairPool.filter((r) => !usedFresh.has(rowKey(r))
      && r.body_key === old.body_key && r.title === old.title && dayDiff(r.date, old.date) <= 21);
    const rivals = vanished.filter((o) => o !== old && o.body_key === old.body_key && o.title === old.title
      && candidates.some((r) => dayDiff(r.date, o.date) <= 21));
    if (candidates.length === 1 && rivals.length === 0) {
      const match = candidates[0];
      usedFresh.add(rowKey(match));
      movedFrom.add(rowKey(old));
      changes.push({ type: "moved", detected: todayET, body: match.body, body_key: match.body_key,
        title: match.title, from_date: old.date, from_time: old.time, to_date: match.date,
        to_time: match.time, official_source: match.official_source });
    }
  }
  for (const r of freshRows) {
    if (usedFresh.has(rowKey(r))) continue;
    changes.push({ type: "new", detected: todayET, body: r.body, body_key: r.body_key,
      title: r.title, date: r.date, time: r.time, official_source: r.official_source });
  }
  for (const r of curRows) {
    const old = prevByKey.get(rowKey(r));
    if (!old) continue;
    if (UPCOMING.has(old.status) && GONE.has(r.status))
      changes.push({ type: "canceled", detected: todayET, body: r.body, body_key: r.body_key,
        title: r.title, date: r.date, time: r.time, official_source: r.official_source });
    else if (UPCOMING.has(r.status) && old.status !== r.status && r.status === "Date may change")
      changes.push({ type: "date-may-change", detected: todayET, body: r.body, body_key: r.body_key,
        title: r.title, date: r.date, time: r.time, official_source: r.official_source });
  }
  for (const old of vanished) {
    if (movedFrom.has(rowKey(old))) continue;
    changes.push({ type: "canceled", detected: todayET, body: old.body, body_key: old.body_key,
      title: old.title, date: old.date, time: old.time, official_source: old.official_source });
  }
  // Agenda posted: a document first seen since the previous snapshot that
  // matches a current upcoming meeting by body + date.
  for (const d of documentsFile.documents) {
    if (d.area !== "Flagler County" || d.first_seen <= prevGenerated) continue;
    const mtg = curRows.find((r) => r.body_key === d.body_key && r.date === d.date && UPCOMING.has(r.status));
    if (mtg)
      changes.push({ type: "agenda-posted", detected: todayET, body: d.body, body_key: d.body_key,
        title: d.title, date: d.date, time: mtg.time, url: d.url, official_source: mtg.official_source });
  }
}
let log = { generated: todayET, changes: [] };
if (existsSync(changesPath)) { try { log = JSON.parse(readFileSync(changesPath, "utf8")); } catch { /* start fresh */ } }
const cutoff = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
log.changes = [...log.changes.filter((ch) => ch.detected >= cutoff), ...changes];
log.generated = todayET;
writeFileSync(changesPath, JSON.stringify(log, null, 1) + "\n");
mkdirSync(join(DATA, "snapshots"), { recursive: true });
writeFileSync(snapPath, JSON.stringify(meetingsFile, null, 1) + "\n");

console.log(`Calendar feeds written (${todayET}):`);
for (const s of summary) console.log("  " + s);
console.log(`Changes detected vs previous snapshot: ${changes.length}`);
for (const ch of changes) console.log(`  ${ch.type}: ${ch.body} — ${ch.title} (${ch.to_date || ch.date || ""})`);
console.log(`Feed base: ${BASE}/calendars/`);
