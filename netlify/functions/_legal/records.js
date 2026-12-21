/**
 * Internal funnel events and consent records
 * -----------------------------------------------------------------
 * Every event is written to the function log as one JSON line with
 * NO personal data (no name, phone, email, DOB, injury, claim or
 * attorney answers, and no qualification result). When
 *   FUNNEL_EVENTS_SHEET_ID
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
 * are all set, the same row is also appended to that private Google
 * Sheet (same service account as the recruitment Sheet; share the
 * new Sheet with it). The header row is written automatically when
 * the Sheet is empty. Values are written RAW (never as formulas).
 *
 * Step events (evaluator_* / story_* page views and steps) are the
 * high-volume part. They are written only to their own Sheet with
 * their own service account (see target()); otherwise they appear in
 * the function log only.
 * A Google Sheet holds at most 10 million cells: at ~45 columns that
 * is roughly 220,000 rows, so plan to archive the steps Sheet (or move
 * it to a database) as paid traffic grows.
 *
 * Columns are only ever appended at the end. An existing Sheet's
 * header row gets the new header cells filled in automatically (only
 * blank cells; a renamed or moved column is never overwritten, see
 * _claim/records.js headerPlan()).
 *
 * Consent records (event legal_consent_captured) carry the timestamp,
 * the disclosure version and verbatim text, the acquisition source
 * and the authorized recipient (the advertiser ID). They authorize a
 * visitor-initiated call only; nothing is sent to the advertiser.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");
const claimRecords = require("../_claim/records.js");

const COLUMNS = [
  "received_at", "event", "test", "demo", "host", "page",
  "source", "applicant_id", "campaign_id", "advertiser_id",
  "consent_version", "consent_text", "consent_recipient", "consent_at",
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
  "subid", "subid2", "gclid", "fbclid", "msclkid", "ttclid", "referrer_host",
  // Appended 2026-12-21: Meta sub IDs, entry page, join keys, funnel steps.
  "sub1", "sub2", "sub3", "sub4", "sub5", "landing_page",
  "session_id", "click_id", "step", "step_id", "result",
];

const STEP_EVENT = /^(evaluator|story)_(page_viewed|started|step_completed|completed|submit_result)$/;

// Where an event is written, or null (function log only).
// Step events are high volume. They are written to a Sheet ONLY when
// they have their own Sheet AND their own service account
// (FUNNEL_STEPS_SHEET_ID + FUNNEL_STEPS_SERVICE_ACCOUNT_EMAIL /
// _PRIVATE_KEY). Google Sheets allows 60 requests per minute per
// account, and the shared account also stores story applications,
// evaluator leads and consent records: step traffic must never use
// its quota. All other events keep the existing Sheet and account.
function target(env, event) {
  if (STEP_EVENT.test(event || "")) {
    if (env.FUNNEL_STEPS_SHEET_ID && env.FUNNEL_STEPS_SERVICE_ACCOUNT_EMAIL && env.FUNNEL_STEPS_SERVICE_ACCOUNT_PRIVATE_KEY) {
      return { id: env.FUNNEL_STEPS_SHEET_ID, email: env.FUNNEL_STEPS_SERVICE_ACCOUNT_EMAIL, key: env.FUNNEL_STEPS_SERVICE_ACCOUNT_PRIVATE_KEY };
    }
    return null;
  }
  if (env.FUNNEL_EVENTS_SHEET_ID && env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
    return { id: env.FUNNEL_EVENTS_SHEET_ID, email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, key: env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY };
  }
  return null;
}

function sheetIdFor(env, event) {
  const t = target(env, event);
  return t ? t.id : "";
}

function enabled(env, event) {
  return !!target(env, event);
}

// Per warm function instance: the first tab's title and a confirmed
// header, so a typical write costs one Sheets request (the append)
// instead of three. Re-checked every 10 minutes.
const sheetCache = new Map();
const CACHE_MS = 10 * 60 * 1000;

function b64u(s) { return Buffer.from(s).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_"); }

function normalizeKey(raw) {
  let k = String(raw || "").trim();
  if ((k[0] === '"' && k.endsWith('"')) || (k[0] === "'" && k.endsWith("'"))) k = k.slice(1, -1);
  return k.replace(/\\n/g, "\n").replace(/\r\n?/g, "\n").trim() + "\n";
}

async function token(email, key) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." +
    b64u(JSON.stringify({ iss: email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(key).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + sig }).toString(),
  });
  if (!res.ok) throw new Error("token_failed_" + res.status);
  return (await res.json()).access_token;
}

async function append(env, rowObj) {
  const dest = target(env, rowObj.event);
  if (!dest) return;
  const t = await token(dest.email, normalizeKey(dest.key));
  const id = dest.id;
  const auth = { Authorization: "Bearer " + t };
  const base = "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/";
  const cached = sheetCache.get(id);
  let tab;
  if (cached && Date.now() - cached.at < CACHE_MS) {
    tab = cached.tab;
  } else {
    const meta = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" + id + "?fields=" + encodeURIComponent("sheets.properties.title"), { headers: auth });
    if (!meta.ok) throw new Error("sheet_meta_failed_" + meta.status);
    tab = (await meta.json()).sheets[0].properties.title;
    // Writes the header on an empty Sheet and fills in header cells for
    // columns appended later; never blocks the append (returns a status).
    const header = await claimRecords.ensureHeader(t, id, tab, COLUMNS);
    if (header === "ok" || header === "header_written" || header.indexOf("header_filled") === 0) sheetCache.set(id, { tab, at: Date.now() });
    else console.log("[funnel-event] sheet header: " + header);
  }
  const row = COLUMNS.map((c) => (rowObj[c] == null ? "" : String(rowObj[c])));
  const res = await fetch(base + encodeURIComponent(tab + "!A1") + ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, auth), body: JSON.stringify({ values: [row] }) });
  if (!res.ok) { sheetCache.delete(id); throw new Error("sheet_append_failed_" + res.status); }
}

module.exports = { COLUMNS, enabled, append, sheetIdFor, target, _sheetCache: sheetCache };
