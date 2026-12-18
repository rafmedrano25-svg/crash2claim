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
]);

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

/** Writes the header row when the tab is empty (a new sheet). */
async function ensureHeader(t, id, tab) {
  const base = "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/";
  const res = await fetch(base + encodeURIComponent(tab + "!A1:A1"), { headers: { Authorization: "Bearer " + t } });
  if (!res.ok) throw new Error("sheet_read_failed_" + res.status);
  if (((await res.json()).values || []).length) return;
  const put = await fetch(base + encodeURIComponent(tab + "!A1") + "?valueInputOption=RAW", {
    method: "PUT", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ values: [COLUMNS] }),
  });
  if (!put.ok) throw new Error("sheet_header_failed_" + put.status);
}

async function append(env, rowObj) {
  const { t, id, tab } = await sheet(env);
  await ensureHeader(t, id, tab);
  const url = "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/" + encodeURIComponent(tab + "!A1") + ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS";
  const row = COLUMNS.map((c) => (rowObj[c] == null ? "" : String(rowObj[c])));
  const res = await fetch(url, { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ values: [row] }) });
  if (!res.ok) throw new Error("sheet_append_failed_" + res.status);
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

module.exports = { ATTRIBUTION_KEYS, COLUMNS, enabled, retentionDays, append, lookup, findIn };
