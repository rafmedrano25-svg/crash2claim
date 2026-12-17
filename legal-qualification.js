/**
 * Crash2Claim — Share Your Story answer options + potential legal
 * candidate classification (shared, browser + Netlify functions)
 * -----------------------------------------------------------------
 * ONE place for:
 *   - the answer options of the /apply accident questions (code +
 *     the label applicants see; the label is what the recruitment
 *     Sheet stores, so the Sheet stays readable for the team and for
 *     the interview workflow)
 *   - the internal `potential_legal_candidate` rules
 *
 * potential_legal_candidate is a PRELIMINARY MARKETING ELIGIBILITY
 * INDICATOR, NOT A LEGAL DETERMINATION. It never changes the story
 * application itself: every applicant gets the same questions, the
 * same submission, the same media-release/interview workflow and the
 * same reward eligibility, whatever it says.
 *
 * Default rules (ALL must be true; anything unknown, blank, "Not
 * sure" or otherwise ambiguous never qualifies):
 *   - 18 or older (from the date of birth)
 *   - accident within the last two years
 *   - claim still ongoing
 *   - explicitly injured ("Yes")
 *   - explicitly no attorney ("No")
 * Medical treatment and fault are recorded but are NOT required,
 * unless a list is set below (e.g. a campaign spec that needs them).
 *
 * The browser uses it to decide whether the optional post-submission
 * offer may be shown; the server (submit-story-application.js)
 * recomputes it from the submitted answers and stores it in the
 * Sheet, so the stored value never trusts the browser.
 *
 * Changing a rule: edit RULES and bump VERSION (stored with every
 * row as qualification_version).
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var VERSION = "lq-v1";

  // [code, label]. Codes are internal; labels are shown and stored.
  var OPTIONS = {
    accident_type: [
      ["car", "Car accident"],
      ["truck", "Truck accident"],
      ["motorcycle", "Motorcycle accident"],
      ["rideshare", "Rideshare accident"],
      ["pedestrian_bicycle", "Pedestrian or bicycle accident"],
      ["other", "Other"],
    ],
    accident_timeframe: [
      ["under_30d", "Within the last 30 days"],
      ["1_3m", "1–3 months ago"],
      ["3_6m", "3–6 months ago"],
      ["6_12m", "6–12 months ago"],
      ["1_2y", "1–2 years ago"],
      ["over_2y", "More than 2 years ago"],
      ["unsure", "Not sure"],
    ],
    situation_status: [
      ["ongoing", "My claim is still ongoing"],
      ["settled", "My claim has been settled"],
      ["not_filed", "I haven't filed a claim"],
      ["denied", "My claim was denied"],
      ["unsure", "Not sure"],
    ],
    accident_circumstance: [
      ["rear_end", "Rear-end collision"],
      ["intersection", "Intersection collision"],
      ["head_on", "Head-on collision"],
      ["sideswipe", "Sideswipe"],
      ["hit_and_run", "Hit-and-run"],
      ["single_vehicle", "Single-vehicle accident"],
      ["other", "Other"],
    ],
    primary_fault: [
      ["other_party", "The other party"],
      ["me", "I was at fault"],
      ["both", "Both parties"],
      ["undetermined", "Fault has not been determined"],
      ["unsure", "Not sure"],
    ],
    injured: [
      ["yes", "Yes"],
      ["no", "No"],
      ["unsure", "Not sure"],
    ],
    medical_treatment_timing: [
      ["yes_immediate", "Yes, immediately after the accident"],
      ["yes_later", "Yes, sometime after the accident"],
      ["planning", "No, but I plan to seek treatment"],
      ["no", "No"],
      ["prefer_not", "Prefer not to answer"],
    ],
    has_hired_attorney: [
      ["yes", "Yes"],
      ["no", "No"],
      ["previously", "Previously had an attorney, but no longer represented"],
      ["unsure", "Not sure"],
    ],
  };

  // Accepted answer CODES per rule. An empty list means "not a
  // requirement". "unsure" must never be added to any list.
  var RULES = {
    minAge: 18,
    accident_timeframe: ["under_30d", "1_3m", "3_6m", "6_12m", "1_2y"],
    situation_status: ["ongoing"],
    injured: ["yes"],
    // "previously" (no longer represented) is deliberately NOT
    // included: the rule is "explicitly no attorney". Add it here
    // only if an approved campaign spec says so.
    has_hired_attorney: ["no"],
    primary_fault: [], // e.g. ["other_party", "both"] for a campaign that requires it
    medical_treatment_timing: [], // e.g. ["yes_immediate", "yes_later"]
    states: [], // two-letter or full names; empty = any state
    excludeStates: [],
  };

  function codeFor(field, label) {
    var list = OPTIONS[field] || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i][1] === label || list[i][0] === label) return list[i][0];
    }
    return "";
  }

  function labelFor(field, code) {
    var list = OPTIONS[field] || [];
    for (var i = 0; i < list.length; i++) if (list[i][0] === code) return list[i][1];
    return "";
  }

  // "YYYY-MM-DD" -> whole years on `today` (a Date), or null when the
  // date is missing, malformed, impossible or in the future.
  function ageOn(dob, today) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || "").trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var b = new Date(Date.UTC(y, mo - 1, d));
    if (b.getUTCFullYear() !== y || b.getUTCMonth() !== mo - 1 || b.getUTCDate() !== d) return null;
    var t = today || new Date();
    var ty = t.getFullYear(), tm = t.getMonth() + 1, td = t.getDate();
    if (y > ty || (y === ty && (mo > tm || (mo === tm && d > td)))) return null;
    var age = ty - y;
    if (tm < mo || (tm === mo && td < d)) age--;
    return age;
  }

  function inList(list, value) {
    return !list || !list.length || list.indexOf(value) !== -1;
  }

  /**
   * @param {Object} a  answers by Sheet field name, values are the
   *   stored labels (or codes): date_of_birth, state,
   *   accident_timeframe, situation_status, injured,
   *   has_hired_attorney, primary_fault, medical_treatment_timing
   * @param {Object} [rules]  defaults to RULES
   * @param {Date} [today]
   * @returns {{qualified: boolean, version: string, failed: string[]}}
   *   failed lists the rule names that did not pass (internal only).
   */
  function classify(a, rules, today) {
    a = a || {};
    var r = rules || RULES;
    var failed = [];
    var age = ageOn(a.date_of_birth, today);
    if (age === null || age < (r.minAge || 18)) failed.push("age");

    ["accident_timeframe", "situation_status", "injured", "has_hired_attorney", "primary_fault", "medical_treatment_timing"].forEach(function (f) {
      var list = r[f] || [];
      if (!list.length) return; // not a requirement
      var code = codeFor(f, a[f]);
      if (!code || code === "unsure" || list.indexOf(code) === -1) failed.push(f);
    });

    var st = String(a.state || "");
    if ((r.states && r.states.length && !inList(r.states, st)) || (r.excludeStates && r.excludeStates.indexOf(st) !== -1)) {
      failed.push("state");
    }
    return { qualified: failed.length === 0, version: VERSION, failed: failed };
  }

  var API = { VERSION: VERSION, OPTIONS: OPTIONS, RULES: RULES, classify: classify, codeFor: codeFor, labelFor: labelFor, ageOn: ageOn };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.C2C_LEGAL_QUAL = API;
})(this);
