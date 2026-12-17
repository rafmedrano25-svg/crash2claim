/**
 * Claim Calculator: qualification engine (pure functions, no I/O)
 * -----------------------------------------------------------------
 * Decides which advertiser campaign, if any, could receive a lead for
 * a set of answers. Runs only on the server (claim-submit.js). Today
 * the result is only written to the first-party inquiry record
 * (eligible_campaign); nothing is distributed (see delivery.js).
 *
 * The contact form never depends on this: every completed
 * questionnaire reaches it. "Not eligible" only means no advertiser
 * takes these answers; it says nothing about whether the person has
 * a legal claim.
 * -----------------------------------------------------------------
 */
"use strict";

const CLAIM = require("../../../claim/claim.config.js");
const Q = require("../../../questionnaire.js");

const ANSWER_IDS = CLAIM.questions.map((q) => q.id);
// Campaign rule key for each answer (codes from questionnaire.js).
const RULE_FOR = {
  accidentType: "accidentTypes", accidentAge: "accidentAges", claimStatus: "claimStatus", circumstance: "circumstances",
  fault: "fault", injured: "injured", treatment: "treatment", attorney: "attorney",
};

function list(v) { return Array.isArray(v) ? v : []; }

/** Returns { answers } with only known keys and values, or { error }. */
function validateAnswers(input) {
  if (!input || typeof input !== "object") return { error: "invalid_answers" };
  const answers = {};
  for (const q of CLAIM.questions) {
    const v = typeof input[q.id] === "string" ? input[q.id].trim() : "";
    if (q.type === "dob") {
      const age = Q.ageOn(v);
      if (age === null || age < 18 || age > 110) return { error: "invalid_dob" };
    } else if (CLAIM.optionValues(q.id).indexOf(v) === -1) return { error: "invalid_" + q.id };
    answers[q.id] = v;
  }
  // Optional short note, only with "Other" for what happened.
  const d = typeof input.circumstanceDetails === "string" ? input.circumstanceDetails.replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, 300) : "";
  answers.circumstanceDetails = answers.circumstance === "other" ? d : "";
  return { answers };
}

/** Why a campaign cannot take these answers ([] = eligible). */
function reasons(c, answers, ctx) {
  const out = [];
  if (!c || c.active !== true) return ["inactive"];
  if (c.demo && !ctx.allowDemo) out.push("demo_not_allowed");
  if (!c.advertiser || !c.advertiser.name) out.push("no_recipient_name");
  const r = c.rules || {};
  if (list(r.states).length && r.states.indexOf(answers.state) === -1) out.push("state");
  if (list(r.excludeStates).indexOf(answers.state) !== -1) out.push("state_excluded");
  if (r.minAge && !(Q.ageOn(answers.dob) >= r.minAge)) out.push("age");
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

module.exports = { ANSWER_IDS, validateAnswers, reasons, eligible, match };
