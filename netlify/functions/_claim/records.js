/**
 * Claim Calculator: first-party inquiry records
 * -----------------------------------------------------------------
 * One row per inquiry (all answers, contact details and consent
 * evidence) in a dedicated, private Google Sheet, with
 * the same service account the site already uses for /apply and
 * lead-capture (no new service or cost). Enabled only when all of
 *   CLAIM_LEADS_SHEET_ID
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
 * are set; even then nothing is written until the other collection
 * gates in claim-submit.js pass (switch on, consent approved). Share
 * the sheet with the service account only.
 *
 * Each row carries delete_after (received + CLAIM_RETENTION_DAYS,
 * default 730 days, pending legal sign-off) so rows past their
 * retention date can be found and deleted. Values are written RAW
 * (never as formulas).
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");

const ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "subid", "subid2", "fbclid", "gclid", "msclkid", "ttclid", "campaign_id", "source_id", "sub1", "sub2", "sub3", "sub4", "sub5"];

const COLUMNS = [
  "received_at", "lead_id", "status", "test_lead",
  "first_name", "last_name", "phone", "email",
  "accident_state", "accident_age", "fault", "treatment", "represented", "accident_type",
  "consent_version", "consent_text", "consent_scope", "consent_checked_at",
  "submission_url", "referrer", "trustedform_cert_url",
  "eligible_campaign", "distribution", "delete_after",
].concat(ATTRIBUTION_KEYS).concat([
  // Standardized questionnaire (appended; existing columns keep their
  // place). accident_age, fault and treatment above now hold the
  // shared questionnaire codes; represented holds the representation
  // status (unrepresented / represented / settled); accident_type
  // holds the accident (vehicle) type.
  "date_of_birth", "claim_status", "accident_circumstance", "accident_details", "injured",
  "attorney_answer", "attorney_search_intent", "potential_legal_candidate", "qualification_version",
  // Commercial call eligibility (server-derived, _legal/eligibility.js):
  // hot_lead_approved_state / hot_lead_outside_approved_states /
  // hot_lead_state_config_unavailable / not_hot_lead
  "commercial_eligibility",
  // Appended 2026-12-21: join keys. session_id = the visit's first-party
  // UUID (attribution.js), shared with the funnel events and, later,
  // call-tracking records; landing_page = the path the ad click arrived on.
  "session_id", "landing_page",
]);

const COLS_DEFAULT = COLUMNS;

function enabled(env) {
  return !!(env.CLAIM_LEADS_SHEET_ID && env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
}

function retentionDays(env) {
  const n = parseInt(env.CLAIM_RETENTION_DAYS, 10);
  return n > 0 ? n : 730;
}

function base64url(s) { return Buffer.from(s).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_"); }

function normalizeKey(raw) {
  let k = String(raw || "").trim();
  if ((k[0] === '"' && k.endsWith('"')) || (k[0] === "'" && k.endsWith("'"))) k = k.slice(1, -1);
  return k.replace(/\\n/g, "\n").replace(/\r\n?/g, "\n").trim() + "\n";
}

async function token(email, key) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." +
    base64url(JSON.stringify({ iss: email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(key).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + sig }).toString(),
  });
  if (!res.ok) throw new Error("token_failed_" + res.status);
  return (await res.json()).access_token;
}

async function sheet(env) {
  const t = await token(env.GOOGLE_SERVICE_ACCOUNT_EMAIL, normalizeKey(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY));
  const id = env.CLAIM_LEADS_SHEET_ID;
  const meta = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" + id + "?fields=" + encodeURIComponent("sheets.properties.title"), { headers: { Authorization: "Bearer " + t } });
  if (!meta.ok) throw new Error("sheet_meta_failed_" + meta.status);
  return { t, id, tab: (await meta.json()).sheets[0].properties.title };
}

function colLetter(i) {
  let s = "", n = i + 1;
  while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; }
  return s;
}

function norm(v) { return String(v == null ? "" : v).trim().toLowerCase(); }

/**
 * Decides what to do with the header row (row 1), given its current
 * cells. Pure, so it can be tested without Google.
 *   { action: "ok" }                    header complete
 *   { action: "write_all" }             row 1 is empty: new sheet
 *   { action: "fill", runs: [[a, b]] }  some header cells are blank and
 *        every filled cell matches the expected header in its column;
 *        fill ONLY the blank cells (index runs a..b, inclusive)
 *   { action: "mismatch", columns }     a filled cell doesn't match its
 *        expected header (renamed, moved or extra column): change nothing
 * Matching ignores case and surrounding spaces.
 */
function headerPlan(current, columns) {
  const COLUMNS = columns || COLS_DEFAULT; // eslint-disable-line no-shadow
  const cells = Array.isArray(current) ? current : [];
  if (!cells.some((v) => norm(v))) return { action: "write_all" };
  const bad = [];
  cells.forEach((v, i) => { if (norm(v) && norm(v) !== norm(COLUMNS[i])) bad.push(colLetter(i)); });
  if (bad.length) return { action: "mismatch", columns: bad };
  const runs = [];
  COLUMNS.forEach((c, i) => {
    if (norm(cells[i])) return;
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i; else runs.push([i, i]);
  });
  return runs.length ? { action: "fill", runs } : { action: "ok" };
}

/**
 * Writes the header row on a new sheet, and fills in header cells that
 * are missing when the field list grows (new columns are always added
 * at the end). Never overwrites a filled cell, never moves a column,
 * and never stops a lead from being stored: it returns a status for
 * the log and does not throw.
 */
async function ensureHeader(t, id, tab, columns) {
  const COLUMNS = columns || COLS_DEFAULT; // eslint-disable-line no-shadow
  try {
    const base = "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values";
    const res = await fetch(base + "/" + encodeURIComponent(tab + "!1:1"), { headers: { Authorization: "Bearer " + t } });
    if (!res.ok) return "header_read_failed_" + res.status;
    const plan = headerPlan(((await res.json()).values || [])[0], COLUMNS);
    if (plan.action === "ok") return "ok";
    if (plan.action === "mismatch") return "header_mismatch:" + plan.columns.join(",");
    const runs = plan.action === "write_all" ? [[0, COLUMNS.length - 1]] : plan.runs;
    const data = runs.map(([a, b]) => ({ range: tab + "!" + colLetter(a) + "1:" + colLetter(b) + "1", values: [COLUMNS.slice(a, b + 1)] }));
    const put = await fetch(base + ":batchUpdate", {
      method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" },
      body: JSON.stringify({ valueInputOption: "RAW", data }),
    });
    if (!put.ok) return "header_write_failed_" + put.status;
    return plan.action === "write_all" ? "header_written" : "header_filled:" + runs.map(([a, b]) => colLetter(a) + (b > a ? "-" + colLetter(b) : "")).join(",");
  } catch (err) {
    return "header_error";
  }
}

async function append(env, rowObj) {
  const { t, id, tab } = await sheet(env);
  const header = await ensureHeader(t, id, tab);
  const url = "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/" + encodeURIComponent(tab + "!A1") + ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS";
  const row = COLUMNS.map((c) => (rowObj[c] == null ? "" : String(rowObj[c])));
  const res = await fetch(url, { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ values: [row] }) });
  if (!res.ok) throw new Error("sheet_append_failed_" + res.status);
  return { header };
}

/**
 * Duplicate check against the sheet itself (works across server
 * instances, unlike the in-memory store): is this lead ID already
 * stored, and was this phone number stored within `days`?
 * Reads only the first columns (received_at .. phone).
 */
function findIn(rows, leadId, phone, days, now) {
  const out = { leadId: false, recentPhone: false };
  const since = (now || Date.now()) - days * 86400000;
  const iLead = COLUMNS.indexOf("lead_id"), iPhone = COLUMNS.indexOf("phone"), iAt = COLUMNS.indexOf("received_at");
  (rows || []).forEach((r) => {
    if (!Array.isArray(r)) return;
    if (r[iLead] === leadId) out.leadId = true;
    const at = Date.parse(r[iAt]);
    if (String(r[iPhone] || "").replace(/\D/g, "") === phone && at >= since) out.recentPhone = true;
  });
  return out;
}

async function lookup(env, leadId, phone, days) {
  const { t, id, tab } = await sheet(env);
  const last = String.fromCharCode(65 + COLUMNS.indexOf("phone"));
  const res = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/" + encodeURIComponent(tab + "!A:" + last) + "?valueRenderOption=UNFORMATTED_VALUE", { headers: { Authorization: "Bearer " + t } });
  if (!res.ok) throw new Error("sheet_read_failed_" + res.status);
  return findIn((await res.json()).values, leadId, phone, days);
}

module.exports = { ATTRIBUTION_KEYS, COLUMNS, enabled, retentionDays, append, lookup, findIn, headerPlan, ensureHeader, colLetter };
