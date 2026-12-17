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
 * Consent records (event legal_consent_captured) carry the timestamp,
 * the disclosure version and verbatim text, the acquisition source
 * and the authorized recipient (the advertiser ID). They authorize a
 * visitor-initiated call only; nothing is sent to the advertiser.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");

const COLUMNS = [
  "received_at", "event", "test", "demo", "host", "page",
  "source", "applicant_id", "campaign_id", "advertiser_id",
  "consent_version", "consent_text", "consent_recipient", "consent_at",
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
  "subid", "subid2", "gclid", "fbclid", "msclkid", "ttclid", "referrer_host",
];

function enabled(env) {
  return !!(env.FUNNEL_EVENTS_SHEET_ID && env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
}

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
  const t = await token(env.GOOGLE_SERVICE_ACCOUNT_EMAIL, normalizeKey(env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY));
  const id = env.FUNNEL_EVENTS_SHEET_ID;
  const auth = { Authorization: "Bearer " + t };
  const meta = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" + id + "?fields=" + encodeURIComponent("sheets.properties.title"), { headers: auth });
  if (!meta.ok) throw new Error("sheet_meta_failed_" + meta.status);
  const tab = (await meta.json()).sheets[0].properties.title;
  const base = "https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/";
  const first = await fetch(base + encodeURIComponent(tab + "!A1:A1"), { headers: auth });
  if (!first.ok) throw new Error("sheet_read_failed_" + first.status);
  if (!((await first.json()).values || []).length) {
    const put = await fetch(base + encodeURIComponent(tab + "!A1") + "?valueInputOption=RAW", { method: "PUT", headers: Object.assign({ "Content-Type": "application/json" }, auth), body: JSON.stringify({ values: [COLUMNS] }) });
    if (!put.ok) throw new Error("sheet_header_failed_" + put.status);
  }
  const row = COLUMNS.map((c) => (rowObj[c] == null ? "" : String(rowObj[c])));
  const res = await fetch(base + encodeURIComponent(tab + "!A1") + ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, auth), body: JSON.stringify({ values: [row] }) });
  if (!res.ok) throw new Error("sheet_append_failed_" + res.status);
}

module.exports = { COLUMNS, enabled, append };
