/**
 * Reusable lead capture (estimator and future consumer tools)
 * -----------------------------------------------------------------
 * POST JSON from leads/lead-form.js. Validates the request, checks
 * that every selected partner is live in leads/leads.config.js,
 * rebuilds the consent text server-side and requires it to match
 * what the person saw, then appends one row to a Google Sheet.
 *
 * Partners are NOT contacted automatically: delivery to each partner
 * is set up per partner later. Separate from the story-application
 * and newsletter functions; nothing here changes them.
 *
 * Environment variables:
 *   LEADS_SHEET_ID                      (required)
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL        (required, shared with /apply)
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY  (required, shared with /apply)
 *
 * Never logs names, emails or phone numbers.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");
const LEADS = require("../../leads/leads.config.js");

const ALLOWED_HOSTS = [/^crash2claim\.com$/, /^www\.crash2claim\.com$/, /--crash2claim\.netlify\.app$/, /^crash2claim\.netlify\.app$/, /^localhost(:\d+)?$/];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_FILL_MS = 2500;
const ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "subid", "subid2", "fbclid", "gclid", "msclkid", "ttclid"];
const COLUMNS = [
  "received_at", "lead_id", "category", "source_tool", "partner_ids", "partner_names",
  "first_name", "email", "phone", "zip",
  "consent_version", "consent_text", "consent_at",
  "context_json", "landing_page", "referrer", "user_agent",
].concat(ATTRIBUTION_KEYS);

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 5;
}

function json(statusCode, body) {
  return { statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) };
}

function originOk(headers) {
  const o = headers.origin || headers.Origin || headers.referer || headers.Referer || "";
  try { const h = new URL(o).host; return ALLOWED_HOSTS.some((re) => re.test(h)); } catch (e) { return false; }
}

function str(v, max) { return typeof v === "string" ? v.trim().slice(0, max) : ""; }

// Text written to the sheet as RAW values, never formulas.
function cell(v) { return v == null ? "" : String(v); }

function validate(input) {
  const category = str(input.category, 40);
  if (!LEADS.categories[category]) return { error: "invalid_category" };
  const live = LEADS.partnersFor(category);
  const ids = Array.isArray(input.partnerIds) ? input.partnerIds.map((x) => str(x, 60)) : [];
  const chosen = live.filter((p) => ids.indexOf(p.id) !== -1);
  if (!live.length) return { error: "no_partners" };
  if (!chosen.length || chosen.length !== ids.length) return { error: "invalid_partners" };
  const firstName = str(input.firstName, 60);
  const email = str(input.email, 254).toLowerCase();
  const phone = str(input.phone, 30).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const zip = str(input.zip, 5);
  if (!firstName) return { error: "invalid_name" };
  if (!EMAIL_RE.test(email)) return { error: "invalid_email" };
  if (!/^\d{10}$/.test(phone)) return { error: "invalid_phone" };
  if (!/^\d{5}$/.test(zip)) return { error: "invalid_zip" };
  const names = chosen.map((p) => p.name);
  const expected = LEADS.consentText(category, names);
  if (input.consent !== true || input.consentVersion !== LEADS.consent.version || input.consentText !== expected) return { error: "consent_required" };
  return { category, chosen, firstName, email, phone, zip, consentText: expected };
}

function base64url(s) { return Buffer.from(s).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_"); }

function normalizeKey(raw) {
  let k = String(raw || "").trim();
  if ((k[0] === '"' && k.endsWith('"')) || (k[0] === "'" && k.endsWith("'"))) k = k.slice(1, -1);
  return k.replace(/\\n/g, "\n").replace(/\r\n?/g, "\n").trim() + "\n";
}

async function googleToken(email, key) {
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

async function appendRow(sheetId, token, row) {
  const meta = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" + sheetId + "?fields=" + encodeURIComponent("sheets.properties.title"), { headers: { Authorization: "Bearer " + token } });
  if (!meta.ok) throw new Error("sheet_meta_failed_" + meta.status);
  const tab = (await meta.json()).sheets[0].properties.title;
  const url = "https://sheets.googleapis.com/v4/spreadsheets/" + sheetId + "/values/" + encodeURIComponent(tab + "!A1") + ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS";
  const res = await fetch(url, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ values: [row] }) });
  if (!res.ok) throw new Error("sheet_append_failed_" + res.status);
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return json(405, { error: "method_not_allowed" });
  const headers = event.headers || {};
  if (!originOk(headers)) return json(403, { error: "forbidden" });
  if ((event.body || "").length > 8192) return json(413, { error: "too_large" });

  let input;
  try { input = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "invalid_json" }); }

  // Bots: answer like a success; nothing is stored.
  if (input.company || Number(input.elapsedMs) < MIN_FILL_MS) return json(200, { status: "received" });

  const ip = headers["x-nf-client-connection-ip"] || headers["x-forwarded-for"] || "unknown";
  if (rateLimited(String(ip).split(",")[0].trim())) return json(429, { error: "rate_limited" });

  const v = validate(input);
  if (v.error) return json(v.error === "no_partners" ? 409 : 400, { error: v.error });

  const sheetId = process.env.LEADS_SHEET_ID;
  const saEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const saKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!sheetId || !saEmail || !saKey) {
    console.error("[lead-capture] not configured");
    return json(503, { error: "not_configured" });
  }

  const leadId = "LEAD-" + crypto.randomUUID();
  const now = new Date().toISOString();
  const attribution = input.attribution && typeof input.attribution === "object" ? input.attribution : {};
  let context = "";
  try { context = JSON.stringify(input.context || {}).slice(0, 2000); } catch (e) { context = ""; }
  const rowObj = {
    received_at: now,
    lead_id: leadId,
    category: v.category,
    source_tool: str(input.source, 60),
    partner_ids: v.chosen.map((p) => p.id).join(","),
    partner_names: v.chosen.map((p) => p.name).join(", "),
    first_name: v.firstName,
    email: v.email,
    phone: v.phone,
    zip: v.zip,
    consent_version: LEADS.consent.version,
    consent_text: v.consentText,
    consent_at: str(input.consentAt, 40) || now,
    context_json: context,
    landing_page: str(input.landingPage, 300),
    referrer: str(input.referrer, 300),
    user_agent: str(headers["user-agent"] || "", 300),
  };
  ATTRIBUTION_KEYS.forEach((k) => { rowObj[k] = str(attribution[k], 200); });

  try {
    const token = await googleToken(saEmail, normalizeKey(saKey));
    await appendRow(sheetId, token, COLUMNS.map((c) => cell(rowObj[c])));
  } catch (err) {
    console.error("[lead-capture] store failed", leadId, err && err.message);
    return json(502, { error: "store_failed" });
  }
  console.log("[lead-capture] stored", leadId, v.category, rowObj.partner_ids);
  return json(200, { status: "received", leadId });
};

exports._test = { validate, COLUMNS };
