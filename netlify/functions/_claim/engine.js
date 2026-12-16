/**
 * Claim Calculator: qualification engine (pure functions, no I/O)
 * -----------------------------------------------------------------
 * Decides which advertiser campaign, if any, can receive a lead for
 * a set of answers. Runs only on the server (claim-match.js before
 * contact details are asked for, and again in claim-submit.js).
 *
 * "Not eligible" here only means no participating advertiser accepts
 * these answers right now. It says nothing about whether the person
 * has a legal claim, and the page never says that it does.
 * -----------------------------------------------------------------
 */
"use strict";

const CLAIM = require("../../../claim/claim.config.js");
const CONSENT = require("./consent.js");

const ANSWER_IDS = CLAIM.questions.map((q) => q.id);
// Campaign rule key for each answer.
const RULE_FOR = { accidentAge: "accidentAges", fault: "fault", treatment: "treatment", represented: "represented", accidentType: "accidentTypes" };

function list(v) { return Array.isArray(v) ? v : []; }

/** Returns { answers } with only known keys and values, or { error }. */
function validateAnswers(input) {
  if (!input || typeof input !== "object") return { error: "invalid_answers" };
  const answers = {};
  for (const id of ANSWER_IDS) {
    const v = typeof input[id] === "string" ? input[id].trim() : "";
    if (CLAIM.optionValues(id).indexOf(v) === -1) return { error: "invalid_" + id };
    answers[id] = v;
  }
  return { answers };
}

/** Why a campaign cannot take these answers ([] = eligible). */
function reasons(c, answers, ctx) {
  const out = [];
  if (!c || c.active !== true) return ["inactive"];
  if (c.demo && !ctx.allowDemo) out.push("demo_not_allowed");
  if (!c.advertiser || !c.advertiser.name) out.push("no_recipient_name");
  if (!CONSENT.get(c.consentVersion)) out.push("unknown_consent_version");
  const r = c.rules || {};
  if (list(r.states).length && r.states.indexOf(answers.state) === -1) out.push("state");
  if (list(r.excludeStates).indexOf(answers.state) !== -1) out.push("state_excluded");
  Object.keys(RULE_FOR).forEach((id) => {
    const allowed = list(r[RULE_FOR[id]]);
    if (allowed.length && allowed.indexOf(answers[id]) === -1) out.push(id);
  });
  const caps = c.caps || {};
  const n = (ctx.counts && ctx.counts(c.id)) || { day: 0, month: 0 };
  if (caps.daily != null && n.day >= caps.daily) out.push("daily_cap");
  if (caps.monthly != null && n.month >= caps.monthly) out.push("monthly_cap");
  return out;
}

/** Eligible campaigns, highest priority first (ties: config order). */
function eligible(campaigns, answers, ctx) {
  return list(campaigns)
    .map((c, i) => ({ c, i }))
    .filter((x) => reasons(x.c, answers, ctx).length === 0)
    .sort((a, b) => (Number(b.c.priority) || 0) - (Number(a.c.priority) || 0) || a.i - b.i)
    .map((x) => x.c);
}

function match(campaigns, answers, ctx) {
  return eligible(campaigns, answers, ctx)[0] || null;
}

/** What the page may know about a matched campaign. */
function publicMatch(c) {
  const consentText = CONSENT.render(c.consentVersion, c.advertiser.name);
  return {
    available: true,
    matchKey: c.id,
    recipient: { name: c.advertiser.name, privacyUrl: /^https:\/\//.test(c.advertiser.privacyUrl || "") ? c.advertiser.privacyUrl : "" },
    consent: { version: c.consentVersion, text: consentText },
    requireAccidentDate: !!c.requireAccidentDate,
    demo: !!c.demo,
  };
}

/** Is an exact date (YYYY-MM-DD) inside the chosen age range? */
function dateFitsAge(date, age, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return false;
  const t = Date.parse(date + "T12:00:00Z");
  if (isNaN(t)) return false;
  const days = Math.floor(((now || Date.now()) - t) / 86400000);
  const r = CLAIM.ageDays[age];
  if (!r || days < 0) return false;
  // One day of slack on each side for time zones.
  return days >= r[0] - 1 && days < r[1] + 1;
}

module.exports = { ANSWER_IDS, validateAnswers, reasons, eligible, match, publicMatch, dateFitsAge };
