/**
 * Claim Calculator: results tiers (shared by the page and the tests)
 * -----------------------------------------------------------------
 * Deterministic: the same answers always give the same tier. No
 * scores, no dollar amounts, no promise of eligibility or
 * representation. Built on the existing screening in questionnaire.js
 * (classify(), unchanged):
 *
 *   Tier 1  (cr-v2 headline: "Your Answers Match Our Screening Criteria")
 *           classify() passes (18+, accident within 2 years, claim
 *           ongoing, injured, not represented) AND the other party
 *           was at fault AND medical treatment was received.
 *   Tier 2  (same headline; adds a note about fault / treatment)
 *           classify() passes, but fault or treatment is something
 *           else (shared fault, not determined, not sure, no
 *           treatment yet, prefer not to say...).
 *   Tier 3  ("Learn About Your Options")
 *           classify() does not pass. The copy never says the person
 *           has no case: only that the answers don't match our
 *           initial screening, and that it isn't a legal opinion.
 *
 * Tiers 1 and 2 are the potential legal candidates (the same group
 * the existing offer was shown to), so the attorney call button is
 * only ever offered to them; tier 3 gets "Explore Legal Resources".
 * Whether a call is actually available is decided by the server
 * (legal-route), never here.
 *
 * Nothing here is sent to analytics.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var Q = (typeof module !== "undefined" && module.exports) ? require("../questionnaire.js") : root.C2C_Q;

  var VERSION = "cr-v2";
  var STRONG = { fault: ["other_party"], treatment: ["yes_immediate", "yes_later"] };

  function lower(s) { return String(s || "").charAt(0).toLowerCase() + String(s || "").slice(1); }

  /** { tier: 1|2|3, version, failed: [...] } */
  function tierFor(a) {
    a = a || {};
    var c = Q.classify(a);
    if (!c.qualified) return { tier: 3, version: VERSION, failed: c.failed };
    var weak = [];
    if (STRONG.fault.indexOf(Q.codeFor("fault", a.fault)) === -1) weak.push("fault");
    if (STRONG.treatment.indexOf(Q.codeFor("treatment", a.treatment)) === -1) weak.push("treatment");
    return { tier: weak.length ? 2 : 1, version: VERSION, failed: [], weak: weak };
  }

  /** "your car accident in Florida" (falls back gracefully). */
  function accidentPhrase(a) {
    var type = Q.labelFor("accidentType", Q.codeFor("accidentType", a.accidentType));
    var noun = type && Q.codeFor("accidentType", a.accidentType) !== "other" ? lower(type) : "accident";
    var state = Q.labelFor("state", Q.codeFor("state", a.state));
    return "your " + noun + (state ? " in " + state : "");
  }

  /**
   * Everything the results card shows, as plain text (the page
   * escapes it). first = the person's first name.
   */
  function content(a, first) {
    var t = tierFor(a);
    var name = String(first || "").trim();
    var acc = accidentPhrase(a || {});
    // cr-v2 (2026-12-29): screening language only. No merits, eligibility
    // or compensation wording (cr-v1 said "Strong Match for Case Review",
    // "Potential Claim" and "potential compensation options").
    var NOT_EVAL = "This result is based only on your answers. It isn\u2019t legal advice or an evaluation of your claim.";
    if (t.tier === 1 || t.tier === 2) {
      return {
        tier: t.tier, version: VERSION, key: t.tier === 1 ? "strong" : "potential", icon: t.tier === 1 ? "check" : "scales",
        headline: "Your Answers Match Our Screening Criteria",
        badge: "Preliminary Result",
        body: [
          (name ? name + ", your" : "Your") + " answers about " + acc + " match the criteria we use to offer more information about legal resources.",
          t.tier === 1 ? NOT_EVAL
            : NOT_EVAL + " Questions about " + (t.weak.indexOf("fault") !== -1 && t.weak.indexOf("treatment") !== -1 ? "fault and medical treatment"
              : t.weak.indexOf("fault") !== -1 ? "who was at fault" : "medical treatment") + " are common. Only an attorney can review your situation.",
        ],
        nextIcon: "phone", next: "Learn about legal resources for your situation.",
        cta: "call", footnote: "Preliminary screening only. Not legal advice. No attorney-client relationship is created.",
      };
    }
    return {
      tier: 3, version: VERSION, key: "review", icon: "search",
      headline: "Learn About Your Options",
      badge: "Preliminary Result",
      body: [
        (name ? name + ", your" : "Your") + " answers about " + acc + " don\u2019t match the criteria we use for this tool.",
        "This isn\u2019t a legal opinion about your accident. Only an attorney can evaluate your situation.",
      ],
      nextIcon: "book", next: "Learn more about your options following an accident.",
      cta: "resources", footnote: "Preliminary screening only. Not legal advice.",
    };
  }

  var API = { VERSION: VERSION, STRONG: STRONG, tierFor: tierFor, content: content };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.C2C_CLAIM_RESULTS = API;
})(this);
