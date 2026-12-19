/**
 * Commercial call eligibility (server-side only, shared by both funnels)
 * -----------------------------------------------------------------
 * ONE state allowlist for the C2C inbound call line, read from the
 * Netlify environment variable LEGAL_ALLOWED_STATES (two-letter codes,
 * comma separated, e.g. "AK,AZ,CO,CT,MA,ND,NV,RI,UT,WA"). Used by
 * legal-route.js (the offer / call page for Share Your Story and the
 * Free Case Evaluator), submit-story-application.js and claim-submit.js
 * (what each lead is recorded as). No state list lives in the browser.
 *
 * Fail-closed: a missing, empty or invalid value (any entry that is not
 * one of the 50 states or DC) disables commercial routing everywhere.
 * Neither funnel stops accepting submissions: editorial and evaluator
 * submissions are accepted from all 50 states and DC regardless.
 *
 * Commercial eligibility = existing hot lead rules (questionnaire.js
 * classify().qualified, unchanged) AND accident state in the allowlist.
 *
 * Share Your Story proves a saved, qualified application with a short-
 * lived signed token issued by submit-story-application.js after the
 * row is written; legal-route.js accepts nothing else for story
 * referrals, so a direct /legal-options link or a hand-made request
 * cannot reach the call. The signing key is LEGAL_TOKEN_SECRET when
 * set, otherwise derived from the existing Google service account key
 * (no new secret is required). No key = no token = no story routing.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");
const CLAIM = require("../../../claim/claim.config.js");

const VALID = (CLAIM.states || []).map((s) => s[0]);
const NAME_TO_CODE = {};
(CLAIM.states || []).forEach((s) => { NAME_TO_CODE[String(s[1]).toLowerCase()] = s[0]; NAME_TO_CODE[String(s[0]).toLowerCase()] = s[0]; });
const TOKEN_TTL_MS = 6 * 3600 * 1000; // matches the call page's 6-hour story context

function stateCode(v) { return NAME_TO_CODE[String(v || "").trim().toLowerCase()] || ""; }

/** { ok, states, reason }: ok false = commercial routing off. */
function allowedStates(env) {
  const raw = String((env || process.env).LEGAL_ALLOWED_STATES || "").trim();
  if (!raw) return { ok: false, states: [], reason: "missing" };
  const parts = raw.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  if (!parts.length) return { ok: false, states: [], reason: "missing" };
  for (const p of parts) if (VALID.indexOf(p) === -1) return { ok: false, states: [], reason: "invalid" };
  return { ok: true, states: parts.filter((p, i) => parts.indexOf(p) === i), reason: "" };
}

function isApprovedState(state, env) {
  const cfg = allowedStates(env);
  const st = stateCode(state);
  return cfg.ok && !!st && cfg.states.indexOf(st) !== -1;
}

/**
 * What a lead is recorded as (lead storage only; never sent to
 * analytics or ad platforms):
 *   hot_lead_approved_state | hot_lead_outside_approved_states |
 *   hot_lead_state_config_unavailable | not_hot_lead
 */
function leadCategory(hot, state, env) {
  if (!hot) return "not_hot_lead";
  if (!allowedStates(env).ok) return "hot_lead_state_config_unavailable";
  return isApprovedState(state, env) ? "hot_lead_approved_state" : "hot_lead_outside_approved_states";
}

function secret(env) {
  env = env || process.env;
  if (env.LEGAL_TOKEN_SECRET && String(env.LEGAL_TOKEN_SECRET).length >= 16) return String(env.LEGAL_TOKEN_SECRET);
  if (env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) return crypto.createHash("sha256").update("c2c-legal-eligibility|" + env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY).digest("hex");
  return "";
}

const b64 = (s) => Buffer.from(s).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const unb64 = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
const sign = (body, key) => crypto.createHmac("sha256", key).update(body).digest("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Token for a saved, commercially eligible application ("" if none can be issued). */
function issueToken(o, env, now) {
  const key = secret(env);
  const st = stateCode(o && o.state);
  if (!key || !st) return "";
  const body = b64(JSON.stringify({ v: 1, src: String(o.source || ""), st, ref: String(o.ref || "").slice(0, 80), exp: (now || Date.now()) + TOKEN_TTL_MS }));
  return body + "." + sign(body, key);
}

/** { ok, state, ref } when the token is genuine, unexpired and for this source. */
function verifyToken(token, source, env, now) {
  const key = secret(env);
  const t = String(token || "");
  const i = t.indexOf(".");
  if (!key || i < 1 || t.length > 600) return { ok: false };
  const body = t.slice(0, i), sig = t.slice(i + 1);
  const want = sign(body, key);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return { ok: false };
  let p;
  try { p = JSON.parse(unb64(body)); } catch (e) { return { ok: false }; }
  if (!p || p.v !== 1 || p.src !== source || !(p.exp > (now || Date.now())) || !stateCode(p.st)) return { ok: false };
  return { ok: true, state: p.st, ref: p.ref || "" };
}

module.exports = { allowedStates, isApprovedState, leadCategory, issueToken, verifyToken, stateCode, VALID };
