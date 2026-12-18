/**
 * Legal assistance routing: server-side eligibility pass
 * -----------------------------------------------------------------
 * The advertiser's tracking number is only released by legal-route
 * for a visitor the SERVER has qualified. The submit functions
 * (claim-submit.js, submit-story-application.js) classify the answers
 * with the shared rules (questionnaire.js) after an accepted,
 * non-duplicate submission and, only when the visitor qualifies,
 * return a short-lived signed pass. legal-route verifies the pass
 * and takes the acquisition source, the accident state and the
 * answers used by campaign-specific qualification FROM THE PASS,
 * never from what the browser claims.
 *
 * The pass is an HMAC-SHA256 signed token: base64url(JSON) + "." +
 * base64url(signature). It holds no name, phone, email, DOB or free
 * text: only the source, two-letter state, the rules version, a few
 * answer categories, the submission reference and the expiry. It
 * stays in the visitor's own tab (sessionStorage) and is never sent
 * to analytics or to an advertiser.
 *
 * Secret: the Netlify environment variable LEGAL_ROUTE_SECRET (32+
 * characters). Without it, production issues no passes, so no live
 * campaign can ever be served (fails closed). Deploy previews and
 * localhost use a fixed development secret so the flow can be tested;
 * those passes are rejected on production because the secrets differ.
 * -----------------------------------------------------------------
 */
"use strict";

const crypto = require("crypto");
const Q = require("../../../questionnaire.js");
const deploy = require("../_shared/deploy.js");

const TTL_MS = 30 * 60 * 1000; // 30 minutes
const DEV_SECRET = "c2c-preview-only-legal-route-secret-not-for-production";
// Answer categories a campaign may add requirements on (see
// campaigns.js `qualification`). Category values only.
const QUALIFICATION_KEYS = ["accidentAge", "claimStatus", "injured", "attorney", "treatment", "fault"];

function b64u(buf) { return Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_"); }
function unb64u(s) { return Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64"); }

/**
 * The signing secret for this request, or "" when passes must not be
 * issued or accepted. opts: { env, headers, production } (production
 * overrides detection; used by tests).
 */
function secretFor(opts) {
  opts = opts || {};
  const env = opts.env || process.env;
  const s = String(env.LEGAL_ROUTE_SECRET || "");
  if (s.length >= 32) return s;
  const production = typeof opts.production === "boolean"
    ? opts.production
    : !deploy.isPreview(opts.headers || {});
  return production ? "" : DEV_SECRET;
}

function sign(payload, secret) {
  const body = b64u(JSON.stringify(payload));
  const sig = b64u(crypto.createHmac("sha256", secret).update(body).digest());
  return body + "." + sig;
}

/**
 * Issues a pass when the answers qualify under the shared rules.
 * answers: questionnaire field names (state, dob, accidentAge, ...).
 * Returns "" when the visitor does not qualify or no secret exists.
 */
function issue(opts) {
  const secret = secretFor(opts);
  if (!secret) return "";
  const answers = opts.answers || {};
  const c = Q.classify(answers);
  if (!c.qualified) return "";
  const st = stateCode(answers.state);
  if (!st) return "";
  const qa = {};
  // Answer codes (story applications store labels; both normalize).
  QUALIFICATION_KEYS.forEach((k) => { const code = Q.codeFor(k, answers[k]); if (code) qa[k] = code; });
  const now = typeof opts.now === "number" ? opts.now : Date.now();
  return sign({ v: 1, src: String(opts.source || ""), st, qv: c.version, qa, ref: String(opts.ref || "").slice(0, 40), exp: now + TTL_MS }, secret);
}

/**
 * Verifies a pass. Returns the payload or null (bad signature,
 * expired, malformed, or no secret).
 */
function verify(token, opts) {
  opts = opts || {};
  const secret = secretFor(opts);
  if (!secret || typeof token !== "string" || token.length > 2000) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  let got;
  try { got = unb64u(parts[1]); } catch (e) { return null; }
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) return null;
  let p;
  try { p = JSON.parse(unb64u(parts[0]).toString("utf8")); } catch (e) { return null; }
  const now = typeof opts.now === "number" ? opts.now : Date.now();
  if (!p || p.v !== 1 || typeof p.exp !== "number" || p.exp < now) return null;
  if (p.qv !== Q.VERSION) return null; // rules changed since it was issued
  return p;
}

// Two-letter code from a code or a state name (questionnaire.js list).
const NAME_TO_CODE = {};
(Q.STATES || []).forEach((s) => { NAME_TO_CODE[s[0].toLowerCase()] = s[0]; NAME_TO_CODE[s[1].toLowerCase()] = s[0]; });
function stateCode(v) { return NAME_TO_CODE[String(v || "").trim().toLowerCase()] || Q.codeFor("state", v) || ""; }

module.exports = { issue, verify, secretFor, stateCode, TTL_MS, QUALIFICATION_KEYS, _sign: sign };
