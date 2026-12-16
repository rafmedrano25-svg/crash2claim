/**
 * Claim Calculator: lead delivery to advertisers
 * -----------------------------------------------------------------
 * A lead is transmitted ONLY when every gate in liveGates() passes:
 *   1. CLAIM_LIVE_DELIVERY=enabled in the site's environment
 *      (unset everywhere today)
 *   2. the request came to crash2claim.com (never a deploy preview,
 *      branch deploy or localhost)
 *   3. the campaign is not a demo and has deliveryApproved: true
 *   4. the consent the person gave is approved AND covers sharing with
 *      third-party attorneys. The Claim Calculator's current consent
 *      (claim/consent.js) is first-party only, so this always fails
 *      today: third-party distribution is off by design.
 *   5. a persistent lead store is configured (store.js)
 *   6. lead records are being kept (records.js) for consent evidence
 *   7. the lead is not a test lead (?test=1)
 *   8. the campaign has a delivery method and an https URL
 * Otherwise the payload is built and logged as a dry run, and nothing
 * leaves the server.
 *
 * Methods
 *   http_post  POST JSON to the advertiser's endpoint
 *   webhook    the same, plus an HMAC-SHA256 signature header
 * Both send Idempotency-Key: <lead id>, so an advertiser can drop a
 * retried copy of the same lead.
 *
 * Future Everflow / network campaigns: use http_post (or webhook)
 * with the network's lead endpoint and a fieldMap with its parameter
 * names (sub1-sub5, offer_id, ...). Nothing else changes.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");
const CONSENT = require("../../../claim/consent.js");

const PRODUCTION_HOSTS = /^(www\.)?crash2claim\.com$/i;
const METHODS = ["http_post", "webhook"];

function get(obj, p) {
  return String(p).split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function set(obj, p, v) {
  const keys = String(p).split(".");
  let o = obj;
  keys.slice(0, -1).forEach((k) => { if (o[k] == null || typeof o[k] !== "object") o[k] = {}; o = o[k]; });
  o[keys[keys.length - 1]] = v;
}

function format(v, f) {
  if (v == null || v === "") return v;
  if (f === "e164") return "+1" + String(v).replace(/\D/g, "").slice(-10);
  if (f === "digits") return String(v).replace(/\D/g, "");
  if (f === "upper") return String(v).toUpperCase();
  return v;
}

/** Builds the advertiser payload from the canonical lead and a fieldMap. */
function mapFields(source, fieldMap) {
  const out = {};
  Object.keys(fieldMap || {}).forEach((field) => {
    const spec = fieldMap[field];
    let v;
    if (typeof spec === "string") v = get(source, spec);
    else if (spec && Object.prototype.hasOwnProperty.call(spec, "const")) v = spec.const;
    else if (spec && spec.path) {
      v = get(source, spec.path);
      if (spec.map && v != null) v = Object.prototype.hasOwnProperty.call(spec.map, v) ? spec.map[v] : spec.default;
      v = format(v, spec.format);
    }
    if (v === undefined || v === "") return; // empty fields are left out
    set(out, field, v);
  });
  return out;
}

function deliveryUrl(d, env) {
  const u = (d && (d.url || (d.urlEnv && env[d.urlEnv]))) || "";
  return /^https:\/\//.test(u) ? u : "";
}

/** Every reason this lead may not be transmitted ([] = live). */
function liveGates(o) {
  const { campaign, consentVersion, env, host, store, recordsEnabled, test } = o;
  const d = campaign.delivery || {};
  const consent = CONSENT.get(consentVersion);
  const out = [];
  if ((env || {}).CLAIM_LIVE_DELIVERY !== "enabled") out.push("live_delivery_switch_off");
  if (!PRODUCTION_HOSTS.test(String(host || ""))) out.push("not_production_host");
  if (campaign.demo) out.push("demo_campaign");
  if (campaign.deliveryApproved !== true) out.push("campaign_not_approved");
  if (!consent || consent.approved !== true) out.push("consent_not_approved");
  if (!consent || !consent.covers || consent.covers.shareWithThirdParties !== true) out.push("consent_does_not_cover_attorney_sharing");
  if (!store || store.persistent !== true) out.push("store_not_persistent");
  if (!recordsEnabled) out.push("lead_records_not_configured");
  if (test) out.push("test_lead");
  if (METHODS.indexOf(d.method) === -1) out.push("no_delivery_method");
  else if (!deliveryUrl(d, env || {})) out.push("no_delivery_url");
  return out;
}

function headersFor(d, env, body, leadId) {
  const h = { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": leadId, "User-Agent": "Crash2Claim-LeadDelivery/1.0" };
  const a = d.auth || {};
  const token = a.tokenEnv ? env[a.tokenEnv] : "";
  if (a.type === "bearer" && token) h.Authorization = "Bearer " + token;
  else if (a.type === "header" && token) h[a.header || "X-Api-Key"] = token;
  else if (a.type === "basic" && token) h.Authorization = "Basic " + Buffer.from(token).toString("base64");
  if (d.method === "webhook" && d.signingSecretEnv && env[d.signingSecretEnv]) {
    h["X-C2C-Signature"] = "sha256=" + crypto.createHmac("sha256", env[d.signingSecretEnv]).update(body).digest("hex");
  }
  return h;
}

function readResponse(d, status, data) {
  const r = d.response || {};
  const ok2xx = status >= 200 && status < 300;
  let accepted = ok2xx;
  if (ok2xx && r.acceptPath) accepted = (r.acceptValues || [true]).indexOf(get(data, r.acceptPath)) !== -1;
  const reason = r.reasonPath ? get(data, r.reasonPath) : undefined;
  return {
    status: accepted ? "accepted" : "rejected",
    httpStatus: status,
    advertiserLeadId: r.leadIdPath ? String(get(data, r.leadIdPath) || "").slice(0, 100) : "",
    reason: accepted ? "" : String(reason || "http_" + status).slice(0, 120),
  };
}

/** Sends the payload. Never call without liveGates() returning []. */
async function send(campaign, payload, env, leadId, fetchImpl) {
  const d = campaign.delivery || {};
  const url = deliveryUrl(d, env);
  const body = JSON.stringify(payload);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), d.timeoutMs || 8000);
  const started = Date.now();
  try {
    const res = await (fetchImpl || fetch)(url, { method: "POST", headers: headersFor(d, env, body, leadId), body, signal: ctrl.signal });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    // 5xx and 429 are delivery errors (may be retried), not rejections.
    if (res.status >= 500 || res.status === 429) return { status: "error", httpStatus: res.status, reason: "http_" + res.status, ms: Date.now() - started };
    return Object.assign(readResponse(d, res.status, data), { ms: Date.now() - started });
  } catch (e) {
    return { status: "error", httpStatus: 0, reason: e && e.name === "AbortError" ? "timeout" : "network_error", ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { PRODUCTION_HOSTS, mapFields, liveGates, send, headersFor, readResponse, deliveryUrl };
