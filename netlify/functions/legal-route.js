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
 * variable LEGAL_ROUTING_ENABLED=true. Demo campaigns only match on
 * deploy previews and localhost.
 * -----------------------------------------------------------------
 */
"use strict";

const http = require("./_claim/http.js");
const engine = require("./_legal/engine.js");
const CAMPAIGNS = require("./_legal/campaigns.js");

const limited = http.limiter(60, 60000);

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return http.json(405, { available: false });
  if (!http.originOk(event.headers)) return http.json(403, { available: false });
  if (limited(http.clientIp(event.headers))) return http.json(429, { available: false });
  const parsed = http.parse(event, 2000);
  if (parsed.error) return parsed.error;
  const b = parsed.body;
  const result = engine.select(CAMPAIGNS, {
    source: http.str(b.source, 40),
    state: http.str(b.state, 40),
    candidate: b.candidate === true,
    now: new Date(),
    allowDemo: http.allowDemo(event.headers),
    envEnabled: process.env.LEGAL_ROUTING_ENABLED === "true",
    persistentStore: false, // no persistent click store yet: daily caps are not enforced
  });
  return http.json(200, result);
};
