/**
 * Claim Calculator: results tiers (shared by the page and the tests)
 * -----------------------------------------------------------------
 * Deterministic: the same answers always give the same tier. No
 * scores, no dollar amounts, no promise of eligibility or
 * representation. Built on the existing screening in questionnaire.js
 * (classify(), unchanged):
 *
 *   Tier 1  Strong Match for Case Review
 *           classify() passes (18+, accident within 2 years, claim
 *           ongoing, injured, not represented) AND the other party
 *           was at fault AND medical treatment was received.
 *   Tier 2  Potential Claim
 *           classify() passes, but fault or treatment is something
 *           else (shared fault, not determined, not sure, no
 *           treatment yet, prefer not to say...).
 *   Tier 3  Further Review Recommended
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

  var VERSION = "cr-v1";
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
    if (t.tier === 1) {
      return {
        tier: 1, version: VERSION, key: "strong", icon: "check",
        headline: "Strong Match for Case Review",
        badge: "Initial Criteria Matched",
        body: [
          (name ? name + ", your" : "Your") + " responses about " + acc + " match our initial screening criteria.",
          "An attorney can help you explore your potential compensation options.",
        ],
        nextIcon: "phone", next: "Discuss your accident with a legal professional.",
        cta: "call", footnote: "Preliminary screening only. Not legal advice or a guarantee of representation.",
      };
    }
    if (t.tier === 2) {
      var why = t.weak.indexOf("fault") !== -1 && t.weak.indexOf("treatment") !== -1
        ? "Questions about fault and medical treatment are common, and a legal professional can review them with you."
        : t.weak.indexOf("fault") !== -1
          ? "Questions about who was at fault are common, and a legal professional can review them with you."
          : "A legal professional can also review how your medical treatment relates to your situation.";
      return {
        tier: 2, version: VERSION, key: "potential", icon: "scales",
        headline: "Potential Claim",
        badge: "Additional Review",
        body: [
          (name ? name + ", additional" : "Additional") + " details about " + acc + " may help a legal professional assess your potential options.",
          why,
        ],
        nextIcon: "phone", next: "Review your circumstances with a legal professional.",
        cta: "call", footnote: "Subject to qualification. Preliminary screening only, not legal advice.",
      };
    }
    return {
      tier: 3, version: VERSION, key: "review", icon: "search",
      headline: "Further Review Recommended",
      badge: "Review Your Options",
      body: [
        (name ? name + ", your" : "Your") + " responses about " + acc + " do not currently match our initial screening criteria.",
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
