/**
 * Repair-quote feedback for the Damage Repair Estimator
 * -----------------------------------------------------------------
 * POST JSON from the estimator's results screen when someone shares
 * the total of a real shop quote. Stores one anonymous row in a
 * Google Sheet: the quote amount, the estimator's answers and the
 * range we showed. tools/calibration-report.js reads an export of
 * that sheet to measure how close the estimates are.
 *
 * Collects no name, email, phone, IP address or full ZIP code
 * (first three digits only).
 *
 * Environment variables:
 *   FEEDBACK_SHEET_ID                   (required)
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL        (required, shared with /apply)
 *   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY  (required, shared with /apply)
 * Without them it answers 503 not_configured and stores nothing.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");
const PRICING = require("../../estimator/pricing.config.js");

const CONSENT_VERSION = "fb-2026-12-14";
const CONSENT_TEXT = "Crash2Claim may store this quote amount and my answers, without my name or contact details, to improve repair estimates.";
const ALLOWED_HOSTS = [/^crash2claim\.com$/, /^www\.crash2claim\.com$/, /--crash2claim\.netlify\.app$/, /^crash2claim\.netlify\.app$/, /^localhost(:\d+)?$/];
const MIN_FILL_MS = 2000;
const MIN_QUOTE = 50, MAX_QUOTE = 100000;
const SOURCES = ["independent_shop", "dealer", "insurance", "other"];
const REPLACED = ["yes", "no", "unsure"];
const DAMAGE = ["scratch", "dent", "crack", "unsure"];
const ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign"];
const COLUMNS = [
  "received_at", "feedback_id", "config_version",
  "quote_total", "quote_parts", "quote_labor", "quote_paint", "quote_source", "replaced",
  "zones", "damage", "airbags", "drivable", "vehicle_year", "vehicle_make", "vehicle_model", "zip3",
  "predicted_low", "predicted_high", "confidence", "consent_version",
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
function money(v) {
  if (v === "" || v == null) return null;
  const n = Math.round(Number(String(v).replace(/[$,\s]/g, "")));
  return Number.isFinite(n) ? n : NaN;
}

function validate(input) {
  if (input.consent !== true || input.consentVersion !== CONSENT_VERSION) return { error: "consent_required" };
  const total = money(input.quoteTotal);
  if (!(total >= MIN_QUOTE && total <= MAX_QUOTE)) return { error: "invalid_total" };
  const split = {};
  for (const k of ["parts", "labor", "paint"]) {
    const v = money(input[k]);
    if (v === null) { split[k] = ""; continue; }
    if (!(v >= 0 && v <= MAX_QUOTE)) return { error: "invalid_" + k };
    split[k] = v;
  }
  const splitSum = ["parts", "labor", "paint"].reduce((s, k) => s + (split[k] || 0), 0);
  if (splitSum > total * 1.05) return { error: "split_exceeds_total" };
  const source = SOURCES.indexOf(input.quoteSource) !== -1 ? input.quoteSource : null;
  if (!source) return { error: "invalid_source" };
  const replaced = REPLACED.indexOf(input.replaced) !== -1 ? input.replaced : "unsure";

  const est = input.estimate && typeof input.estimate === "object" ? input.estimate : {};
  const zones = Array.isArray(est.zones) ? est.zones.filter((z) => typeof z === "string" && PRICING.zones[z]) : [];
  if (!zones.length || zones.length !== (est.zones || []).length) return { error: "invalid_zones" };
  if (DAMAGE.indexOf(est.damage) === -1) return { error: "invalid_damage" };
  const zip3 = str(est.zip3, 10);
  // ZIP is optional in the photo estimator (asked only for local offers).
  if (zip3 && !/^\d{3}$/.test(zip3)) return { error: "invalid_zip" };
  const year = Number(est.year);
  const lo = Number(est.predictedLow), hi = Number(est.predictedHigh);
  if (!(lo >= 0 && hi >= lo && hi <= 1000000)) return { error: "invalid_prediction" };
  return {
    total, split, source, replaced, zones, damage: est.damage, zip3,
    airbags: est.airbags === true, drivable: est.drivable !== false,
    year: year >= 1980 && year <= 2035 ? year : "",
    make: str(est.make, 40), model: str(est.model, 60),
    lo, hi, confidence: ["high", "medium", "low"].indexOf(est.confidence) !== -1 ? est.confidence : "",
    configVersion: str(est.configVersion, 40),
  };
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
  if ((event.body || "").length > 4096) return json(413, { error: "too_large" });

  let input;
  try { input = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "invalid_json" }); }

  // Bots: answer like a success; nothing is stored.
  if (input.company || Number(input.elapsedMs) < MIN_FILL_MS) return json(200, { status: "received" });

  const ip = headers["x-nf-client-connection-ip"] || headers["x-forwarded-for"] || "unknown";
  if (rateLimited(String(ip).split(",")[0].trim())) return json(429, { error: "rate_limited" });

  const v = validate(input);
  if (v.error) return json(400, { error: v.error });

  const sheetId = process.env.FEEDBACK_SHEET_ID;
  const saEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const saKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!sheetId || !saEmail || !saKey) {
    console.error("[estimate-feedback] not configured");
    return json(503, { error: "not_configured" });
  }

  const id = "FB-" + crypto.randomUUID();
  const attribution = input.attribution && typeof input.attribution === "object" ? input.attribution : {};
  const row = {
    received_at: new Date().toISOString(),
    feedback_id: id,
    config_version: v.configVersion,
    quote_total: v.total, quote_parts: v.split.parts, quote_labor: v.split.labor, quote_paint: v.split.paint,
    quote_source: v.source, replaced: v.replaced,
    zones: v.zones.join(","), damage: v.damage, airbags: v.airbags ? "yes" : "no", drivable: v.drivable ? "yes" : "no",
    vehicle_year: v.year, vehicle_make: v.make, vehicle_model: v.model, zip3: v.zip3,
    predicted_low: v.lo, predicted_high: v.hi, confidence: v.confidence, consent_version: CONSENT_VERSION,
  };
  ATTRIBUTION_KEYS.forEach((k) => { row[k] = str(attribution[k], 200); });

  try {
    const token = await googleToken(saEmail, normalizeKey(saKey));
    await appendRow(sheetId, token, COLUMNS.map((c) => (row[c] == null ? "" : String(row[c]))));
  } catch (err) {
    console.error("[estimate-feedback] store failed", id, err && err.message);
    return json(502, { error: "store_failed" });
  }
  console.log("[estimate-feedback] stored", id);
  return json(200, { status: "received" });
};

exports._test = { validate, COLUMNS, CONSENT_VERSION, CONSENT_TEXT };
