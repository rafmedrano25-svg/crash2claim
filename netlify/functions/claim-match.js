/**
 * Claim Calculator: is a participating advertiser available?
 * -----------------------------------------------------------------
 * POST { answers: { accidentAge, state, fault, treatment,
 *                   represented, accidentType } }
 *
 * Called after the last question and BEFORE any contact details are
 * asked for. Returns either
 *   { available: true, matchKey, recipient: { name, privacyUrl },
 *     consent: { version, text }, requireAccidentDate, demo }
 * or
 *   { available: false }
 * Advertiser rules stay on the server (_claim/campaigns.js); the page
 * never learns why a campaign did not match. Nothing is stored.
 * -----------------------------------------------------------------
 */
"use strict";

const CAMPAIGNS = require("./_claim/campaigns.js");
const engine = require("./_claim/engine.js");
const storeMod = require("./_claim/store.js");
const http = require("./_claim/http.js");

const limited = http.limiter(30, 10 * 60 * 1000);

async function countsFor(store, campaigns) {
  const out = {};
  for (const c of campaigns) out[c.id] = await store.counts(c.id);
  return (id) => out[id] || { day: 0, month: 0 };
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return http.json(405, { error: "method_not_allowed" });
  const headers = event.headers || {};
  if (!http.originOk(headers)) return http.json(403, { error: "forbidden" });
  if (limited(http.clientIp(headers))) return http.json(429, { error: "rate_limited" });
  const p = http.parse(event, 2048);
  if (p.error) return p.error;

  const v = engine.validateAnswers(p.body.answers);
  if (v.error) return http.json(400, { error: v.error });

  const store = storeMod.get();
  const ctx = { allowDemo: http.allowDemo(headers), counts: await countsFor(store, CAMPAIGNS.campaigns) };
  const c = engine.match(CAMPAIGNS.campaigns, v.answers, ctx);
  return http.json(200, c ? engine.publicMatch(c) : { available: false });
};

exports._test = { countsFor };
