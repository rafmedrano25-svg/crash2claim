/**
 * Legal assistance routing
 * -----------------------------------------------------------------
 * POST /.netlify/functions/legal-route
 *   { source: "c2c_story_referral" | "c2c_claim_direct" | "c2c_organic",
 *     state: "Florida" | "FL" | "", candidate: true | false }
 * Returns the campaign /legal-options may show (advertiser identity,
 * tracking number, required acknowledgment) or { available: false,
 * reason, fallback }. Matching rules stay on the server
 * (_legal/campaigns.js, _legal/engine.js).
 *
 * Live (non-demo) campaigns additionally need the Netlify environment
 * variable LEGAL_ROUTING_ENABLED=true and the accident state in
 * LEGAL_ALLOWED_STATES (_legal/eligibility.js; missing or invalid =
 * no live call). Demo campaigns only match on deploy previews and
 * localhost.
 *
 * Eligibility is decided HERE, never taken from the browser:
 *   - story referrals: only a signed token that submit-story-
 *     application.js issued after saving a qualified application
 *     (its state comes from the token);
 *   - Free Case Evaluator: the answers are validated and classified
 *     again on the server (questionnaire.js, same hot lead rules);
 *   - anything else (organic, a bare or edited link): not a candidate.
 * The browser's own "candidate" and "state" values are ignored.
 * -----------------------------------------------------------------
 */
"use strict";

const http = require("./_claim/http.js");
const engine = require("./_legal/engine.js");
const CAMPAIGNS = require("./_legal/campaigns.js");
const elig = require("./_legal/eligibility.js");
const claimEngine = require("./_claim/engine.js");
const Q = require("../../questionnaire.js");

const limited = http.limiter(60, 60000);

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return http.json(405, { available: false });
  if (!http.originOk(event.headers)) return http.json(403, { available: false });
  if (limited(http.clientIp(event.headers))) return http.json(429, { available: false });
  const parsed = http.parse(event, 2000);
  if (parsed.error) return parsed.error;
  const b = parsed.body;
  const source = http.str(b.source, 40);
  let candidate = false, state = "";
  if (source === "c2c_story_referral") {
    const v = elig.verifyToken(http.str(b.token, 600), source);
    if (v.ok) { candidate = true; state = v.state; }
  } else if (source === "c2c_claim_direct") {
    const va = claimEngine.validateAnswers(b.answers);
    if (!va.error) { candidate = Q.classify(va.answers).qualified === true; state = va.answers.state; }
  }
  const allowed = elig.allowedStates(process.env);
  const result = engine.select(CAMPAIGNS, {
    source,
    state,
    candidate,
    allowedStates: allowed.ok ? allowed.states : null,
    now: new Date(),
    allowDemo: http.allowDemo(event.headers),
    envEnabled: process.env.LEGAL_ROUTING_ENABLED === "true",
    persistentStore: false, // no persistent click store yet: daily caps are not enforced
  });
  return http.json(200, result);
};
