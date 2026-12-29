/**
 * Crash2Claim — shared accident questionnaire
 * -----------------------------------------------------------------
 * ONE definition of the core questions, answer options, order and
 * potential-legal-candidate rules, used by:
 *   - Share Your Story (/apply, apply-app.js), paid and organic
 *   - the Claim Calculator (/tools/claim-calculator, claim/app.js)
 *   - their servers (submit-story-application.js, claim-submit.js),
 *     which recompute the classification and never trust the browser
 * It also renders the core question screens (answer cards, name,
 * date of birth, state search) so both funnels look and behave the
 * same. Styles: styles-questionnaire.css.
 *
 * Core order (after the funnel's Let's Begin screen):
 *   accident type, name, date of birth, state, accident date, claim
 *   status, what happened, fault, injured, medical treatment, attorney.
 * Then each funnel adds its own screens: Share Your Story asks the
 * on-camera question, contact details and the editorial agreement;
 * the Claim Calculator asks contact details with its own consent.
 * Editorial and commercial consent stay separate.
 *
 * potential_legal_candidate is a PRELIMINARY MARKETING ELIGIBILITY
 * INDICATOR, NOT A LEGAL DETERMINATION, and it does NOT mean the
 * person is interested in legal help: interest is only established
 * when they choose "Yes, I'd Like to Speak With an Attorney" after
 * submitting. Hot lead rules (lq-v3, ALL required; an unknown answer
 * never qualifies, and "Not sure" qualifies only where a rule lists
 * "unsure", which today is fault alone):
 *   18 or older; accident within two years; claim still ongoing or
 *   not yet filed (never denied, settled or "Not sure"); injured; fault is the other
 *   party, both parties or "Not sure"; medical treatment received
 *   (immediately or later); NOT currently represented by an attorney
 *   (looking, or not actively searching). Every state, DC and PR.
 * Changing a rule: edit RULES and bump VERSION.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var VERSION = "lq-v3";

  var STATES = [
    ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"],
    ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"],
    ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"],
    ["IA", "Iowa"], ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"],
    ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"],
    ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"],
    ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"],
    ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["PR", "Puerto Rico"], ["RI", "Rhode Island"],
    ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"],
    ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"],
    ["WY", "Wyoming"],
  ];

  // Options: [code, label] or [code, label, description]. Codes are
  // internal and stable; labels are shown (and stored in the
  // recruitment Sheet, which the team and the interview workflow read).
  var CORE = [
    {
      id: "accidentType", type: "choice", title: "What type of accident were you involved in?",
      options: [
        ["car", "Car accident"], ["truck", "Truck accident"], ["motorcycle", "Motorcycle accident"],
        ["rideshare", "Rideshare accident"], ["pedestrian_bicycle", "Pedestrian or bicycle accident"], ["other", "Other"],
      ],
    },
    { id: "name", type: "name", title: "What's your name?" },
    { id: "dob", type: "dob", title: "What is your date of birth?", hint: "You must be 18 or older." },
    { id: "state", type: "state", title: "What state did the accident happen in?" },
    {
      id: "accidentAge", type: "choice", title: "When did the accident happen?",
      options: [
        ["under_30d", "Within the last 30 days"], ["1_3m", "1–3 months ago"], ["3_6m", "3–6 months ago"],
        ["6_12m", "6–12 months ago"], ["1_2y", "1–2 years ago"], ["over_2y", "More than 2 years ago"], ["unsure", "Not sure"],
      ],
    },
    {
      id: "claimStatus", type: "choice", title: "What's the status of your claim?",
      options: [
        ["ongoing", "My claim is still ongoing"], ["settled", "My claim has been settled"],
        ["not_filed", "I haven't filed a claim"], ["denied", "My claim was denied"], ["unsure", "Not sure"],
      ],
    },
    {
      id: "circumstance", type: "choice", title: "Which best describes what happened?", detailsFor: "other",
      options: [
        ["rear_end", "Rear-end collision"], ["intersection", "Intersection collision"], ["head_on", "Head-on collision"],
        ["sideswipe", "Sideswipe"], ["hit_and_run", "Hit-and-run"], ["single_vehicle", "Single-vehicle accident"], ["other", "Other"],
      ],
    },
    {
      id: "fault", type: "choice", title: "Who was at fault for the accident?",
      options: [
        ["other_party", "The other party"], ["me", "I was at fault"], ["both", "Both parties"],
        ["undetermined", "Fault has not been determined"], ["unsure", "Not sure"],
      ],
    },
    { id: "injured", type: "choice", title: "Were you injured in the accident?", sensitive: true, hint: "Health information. We use it only for this form, and we never sell it or send it to advertising platforms.", options: [["yes", "Yes"], ["no", "No"], ["unsure", "Not sure"]] },
    {
      id: "treatment", type: "choice", title: "Did you receive medical treatment?", sensitive: true, hint: "Health information. We use it only for this form, and we never sell it or send it to advertising platforms.",
      options: [
        ["yes_immediate", "Yes, immediately after the accident"], ["yes_later", "Yes, sometime after the accident"],
        ["planning", "No, but I plan to seek treatment"], ["no", "No"], ["prefer_not", "Prefer not to answer"],
      ],
    },
    {
      id: "attorney", type: "choice", title: "Are you currently represented by an attorney for this accident?",
      options: [
        ["looking", "Looking for an attorney", "I don't currently have one."],
        ["not_searching", "Not actively searching for an attorney", "I don't currently have one."],
        ["switching", "Looking to switch attorneys", "I have an attorney but want someone else."],
        ["represented", "Already have an attorney", "I'm represented for this accident."],
        ["settled", "Case already settled", "I've already settled my claim for this accident."],
      ],
    },
  ];

  // Share Your Story only (editorial).
  var EXTRA = {
    camera: { id: "camera", type: "choice", title: "Are you comfortable participating in a recorded video interview?", options: [["yes", "Yes"], ["no", "No"]] },
  };

  // Representation status and attorney search intent, kept separate.
  var REPRESENTATION = { looking: "unrepresented", not_searching: "unrepresented", switching: "represented", represented: "represented", settled: "settled" };
  var SEARCH_INTENT = { looking: "looking", not_searching: "not_searching", switching: "switching", represented: "none", settled: "none" };

  // Accepted answer CODES per question; an empty list = not required.
  // "unsure" qualifies only where listed (fault alone).
  var RULES = {
    minAge: 18,
    accidentAge: ["under_30d", "1_3m", "3_6m", "6_12m", "1_2y"],
    claimStatus: ["ongoing", "not_filed"], // excludes denied, settled and "Not sure"
    injured: ["yes"],
    attorney: ["looking", "not_searching"], // not currently represented
    fault: ["other_party", "both", "unsure"], // "The other party", "Both parties", "Not sure"
    treatment: ["yes_immediate", "yes_later"], // medical treatment received: "Yes"
    states: [], // two-letter codes; empty = any (all 50 states, DC and PR)
    excludeStates: [],
  };

  function question(id) {
    for (var i = 0; i < CORE.length; i++) if (CORE[i].id === id) return CORE[i];
    return EXTRA[id] || null;
  }
  function optionsFor(id) {
    var q = question(id);
    if (!q) return [];
    if (q.type === "state") return STATES;
    return q.options || [];
  }
  /** Code for a code OR a label (case-insensitive for states). */
  function codeFor(id, v) {
    var s = String(v == null ? "" : v).trim();
    if (!s) return "";
    var list = optionsFor(id);
    for (var i = 0; i < list.length; i++) {
      if (list[i][0] === s || list[i][1] === s) return list[i][0];
      if (id === "state" && (list[i][0].toLowerCase() === s.toLowerCase() || list[i][1].toLowerCase() === s.toLowerCase())) return list[i][0];
    }
    return "";
  }
  function labelFor(id, code) {
    var list = optionsFor(id);
    for (var i = 0; i < list.length; i++) if (list[i][0] === code) return list[i][1];
    return "";
  }

  // "YYYY-MM-DD" -> whole years on `today`, or null if missing,
  // malformed, impossible or in the future.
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

  /**
   * @param {Object} a  answers by question id (codes or labels):
   *   dob, state, accidentAge, claimStatus, injured, attorney, fault, treatment
   * @returns {{qualified: boolean, version: string, failed: string[]}}
   */
  function classify(a, rules, today) {
    a = a || {};
    var r = rules || RULES;
    var failed = [];
    var age = ageOn(a.dob, today);
    if (age === null || age < (r.minAge || 18)) failed.push("age");
    ["accidentAge", "claimStatus", "injured", "attorney", "fault", "treatment"].forEach(function (id) {
      var list = r[id] || [];
      if (!list.length) return;
      var code = codeFor(id, a[id]);
      // "unsure" passes only where the rule lists it (fault).
      if (!code || list.indexOf(code) === -1) failed.push(id);
    });
    var st = codeFor("state", a.state);
    if ((r.states && r.states.length && r.states.indexOf(st) === -1) || (r.excludeStates && st && r.excludeStates.indexOf(st) !== -1)) failed.push("state");
    return { qualified: failed.length === 0, version: VERSION, failed: failed };
  }

  function representation(attorneyCode) { return REPRESENTATION[codeFor("attorney", attorneyCode)] || ""; }
  function searchIntent(attorneyCode) { return SEARCH_INTENT[codeFor("attorney", attorneyCode)] || ""; }

  var API = {
    VERSION: VERSION, STATES: STATES, CORE: CORE, EXTRA: EXTRA, RULES: RULES,
    question: question, optionsFor: optionsFor, codeFor: codeFor, labelFor: labelFor,
    ageOn: ageOn, classify: classify, representation: representation, searchIntent: searchIntent,
  };

  // -----------------------------------------------------------------
  // Screens (browser only)
  // -----------------------------------------------------------------
  if (typeof document !== "undefined") {
    var ICON = {
      back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
      chev: '<svg class="q-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
      check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 12.3l2.7 2.7L16 9.6"/></svg>',
      down: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    };
    var esc = function (s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
    };
    var NAME_RE = /^[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ' .-]{0,49}$/;

    API.icons = ICON;
    API.esc = esc;

    /** Back arrow + "Question n of total" + coral progress bar. */
    API.header = function (n, total) {
      var pct = Math.round((n / total) * 100);
      return '<div class="q-top"><button type="button" class="q-back" data-q-back aria-label="Back">' + ICON.back + "</button>" +
        '<p class="q-stepinfo">Question ' + n + " of " + total + "<b>" + pct + "%</b></p></div>" +
        '<div class="q-bar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>';
    };

    function heading(q) {
      return '<h1 class="q-title" id="qTitle" tabindex="-1">' + esc(q.title) + "</h1>" + (q.hint ? '<p class="q-hint">' + esc(q.hint) + "</p>" : "");
    }
    API.field = function (id, label, value, attrs, err) {
      return '<div class="q-field"><label for="' + id + '">' + label + "</label>" +
        '<input class="q-input" id="' + id + '" value="' + esc(value) + '" ' + (attrs || "") + (err ? ' aria-invalid="true"' : "") + ' aria-describedby="' + id + 'Err">' +
        '<p class="q-err" id="' + id + 'Err" role="alert">' + esc(err || "") + "</p></div>";
    };

    /** HTML for a question screen body (no header). */
    API.render = function (q, A) {
      if (q.type === "choice") {
        var cur = A[q.id];
        var opts = q.options.map(function (o, i) {
          var on = o[0] === cur;
          return '<button type="button" class="q-opt' + (o[2] ? " q-opt--desc" : "") + '" role="radio" aria-checked="' + on + '" data-value="' + esc(o[0]) + '" id="q_' + q.id + "_" + i + '">' +
            '<span class="q-dot">' + (on ? ICON.check : "") + '</span><span class="q-opt-label">' + esc(o[1]) +
            (o[2] ? '<span class="q-opt-desc">' + esc(o[2]) + "</span>" : "") + "</span>" + ICON.chev + "</button>";
        }).join("");
        var details = q.detailsFor
          ? '<div class="q-details" id="qDetailsWrap"' + (cur === q.detailsFor ? "" : " hidden") + ">" +
            '<label for="qDetails">Anything you&rsquo;d like to add? <small>(optional)</small></label>' +
            '<textarea class="q-input q-textarea" id="qDetails" maxlength="300" rows="3" placeholder="A few words is plenty" data-tf-sensitive="true">' + esc(A[q.id + "Details"]) + "</textarea>" +
            '<button type="button" class="q-btn" id="qDetailsContinue">Continue</button></div>'
          : "";
        return heading(q) + '<div class="q-opts" role="radiogroup" aria-labelledby="qTitle"' + (q.sensitive ? ' data-tf-sensitive="true"' : "") + ">" + opts + "</div>" + details;
      }
      if (q.type === "name") {
        return heading(q) + '<div class="q-row">' +
          API.field("qFirstName", "First name", A.firstName, 'type="text" autocomplete="given-name" autocapitalize="words" maxlength="50" placeholder="First name"') +
          API.field("qLastName", "Last name", A.lastName, 'type="text" autocomplete="family-name" autocapitalize="words" maxlength="50" placeholder="Last name"') +
          '</div><button type="button" class="q-btn" id="qContinue">Continue</button>';
      }
      if (q.type === "dob") {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(A.dob || "");
        return heading(q) +
          '<div class="q-field"><label class="q-sr" for="qDob">Date of birth (MM/DD/YYYY)</label>' +
          '<input class="q-input q-dob" id="qDob" type="text" inputmode="numeric" autocomplete="bday" placeholder="MM/DD/YYYY" maxlength="10" value="' + (m ? m[2] + "/" + m[3] + "/" + m[1] : "") + '" data-tf-sensitive="true" aria-describedby="qDobErr">' +
          '<p class="q-err" id="qDobErr" role="alert"></p></div>' +
          '<button type="button" class="q-btn" id="qContinue">Continue</button>';
      }
      if (q.type === "state") {
        return heading(q) +
          '<div class="q-combo"><label class="q-sr" for="qState">State</label>' +
          '<input class="q-input" id="qState" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="qStateList" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Select or type your state" value="' + esc(labelFor("state", A.state)) + '">' +
          '<button class="q-combo-toggle" type="button" tabindex="-1" aria-label="Show all states" id="qStateToggle">' + ICON.down + "</button>" +
          '<ul id="qStateList" role="listbox" aria-label="States" hidden></ul></div>' +
          '<p class="q-err" id="qStateErr" role="alert"></p>' +
          '<button type="button" class="q-btn" id="qContinue"' + (A.state ? "" : " disabled") + ">Continue</button>";
      }
      return "";
    };

    /**
     * Wires a rendered question. Writes the answer into A (by question
     * id; name -> A.firstName/A.lastName) and calls done(result):
     * {} to advance, { stop: "under18" } when the date of birth is
     * under 18. Funnel-specific rules (e.g. a state stop) belong to
     * the caller.
     */
    API.bind = function (el, q, A, done) {
      var $ = function (s) { return el.querySelector(s); };
      if (q.type === "choice") {
        var group = $(".q-opts"), busy = false;
        Array.prototype.forEach.call(group.querySelectorAll(".q-opt"), function (btn) {
          btn.addEventListener("click", function () {
            if (busy) return;
            var v = btn.getAttribute("data-value");
            A[q.id] = v;
            Array.prototype.forEach.call(group.querySelectorAll(".q-opt"), function (b) {
              var on = b === btn;
              b.setAttribute("aria-checked", on ? "true" : "false");
              b.querySelector(".q-dot").innerHTML = on ? ICON.check : "";
            });
            if (q.detailsFor) {
              var wrap = $("#qDetailsWrap");
              if (v === q.detailsFor) { wrap.hidden = false; $("#qDetails").focus(); return; }
              wrap.hidden = true;
              A[q.id + "Details"] = "";
            }
            busy = true;
            setTimeout(function () { done({}); }, 140); // the tap registers visibly, then advance
          });
        });
        group.addEventListener("keydown", function (e) {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          var btns = Array.prototype.slice.call(group.querySelectorAll(".q-opt"));
          var next = btns[(btns.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length];
          if (next) { e.preventDefault(); next.focus(); }
        });
        if (q.detailsFor) {
          $("#qDetailsContinue").addEventListener("click", function () {
            A[q.id + "Details"] = ($("#qDetails").value || "").trim().slice(0, 300);
            done({});
          });
        }
        return;
      }
      if (q.type === "name") {
        var f = $("#qFirstName"), l = $("#qLastName");
        var submitName = function () {
          var fv = (f.value || "").trim().replace(/\s+/g, " "), lv = (l.value || "").trim().replace(/\s+/g, " ");
          var fe = NAME_RE.test(fv) ? "" : fv ? "Please enter a valid first name." : "Please enter your first name.";
          var le = NAME_RE.test(lv) ? "" : lv ? "Please enter a valid last name." : "Please enter your last name.";
          $("#qFirstNameErr").textContent = fe; $("#qLastNameErr").textContent = le;
          f.toggleAttribute("aria-invalid", !!fe); l.toggleAttribute("aria-invalid", !!le);
          if (fe || le) { (fe ? f : l).focus(); return; }
          A.firstName = fv; A.lastName = lv;
          done({});
        };
        $("#qContinue").addEventListener("click", submitName);
        [f, l].forEach(function (inp) {
          inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (inp === f && !l.value) l.focus(); else submitName(); } });
        });
        return;
      }
      if (q.type === "dob") {
        var input = $("#qDob"), err = $("#qDobErr");
        input.addEventListener("input", function () {
          var d = (input.value || "").replace(/\D/g, "").slice(0, 8);
          input.value = d.length <= 2 ? d : d.length <= 4 ? d.slice(0, 2) + "/" + d.slice(2) : d.slice(0, 2) + "/" + d.slice(2, 4) + "/" + d.slice(4);
        });
        var submitDob = function () {
          var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((input.value || "").trim());
          var iso = m ? m[3] + "-" + m[1] + "-" + m[2] : "";
          var now = new Date();
          var age = ageOn(iso, now);
          err.textContent = !input.value ? "Please enter your date of birth." : age === null ? "Please enter a valid date of birth (MM/DD/YYYY)." : age > 110 ? "Please check the year you entered." : "";
          input.toggleAttribute("aria-invalid", !!err.textContent);
          if (err.textContent) return;
          A.dob = iso;
          done(age < 18 ? { stop: "under18" } : {});
        };
        $("#qContinue").addEventListener("click", submitDob);
        input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); submitDob(); } });
        return;
      }
      if (q.type === "state") {
        var si = $("#qState"), list = $("#qStateList"), cont = $("#qContinue");
        var chosen = A.state || "", items = [], active = -1;
        var norm = function (s) { return String(s).toLowerCase().replace(/[^a-z]/g, ""); };
        var filter = function (text) {
          var t = norm(text);
          if (!t) return STATES.slice();
          var starts = [], contains = [];
          STATES.forEach(function (s) {
            var n = norm(s[1]);
            if (n.indexOf(t) === 0 || s[0].toLowerCase() === t) starts.push(s); else if (n.indexOf(t) > 0) contains.push(s);
          });
          return starts.concat(contains);
        };
        var setActive = function (k) {
          active = k;
          var lis = list.querySelectorAll("li[data-code]");
          Array.prototype.forEach.call(lis, function (li, n) { li.setAttribute("aria-selected", n === k ? "true" : "false"); });
          if (lis[k]) { si.setAttribute("aria-activedescendant", lis[k].id); lis[k].scrollIntoView({ block: "nearest" }); }
        };
        var open = function (text) {
          items = filter(text);
          list.innerHTML = items.length
            ? items.map(function (s) { return '<li role="option" id="qst_' + s[0] + '" data-code="' + s[0] + '" aria-selected="false">' + esc(s[1]) + "</li>"; }).join("")
            : '<li class="q-combo-empty" aria-disabled="true">No matching state</li>';
          list.hidden = false;
          si.setAttribute("aria-expanded", "true");
          setActive(items.length ? 0 : -1);
        };
        var close = function () { list.hidden = true; si.setAttribute("aria-expanded", "false"); si.removeAttribute("aria-activedescendant"); };
        var choose = function (code) { chosen = code; si.value = labelFor("state", code); cont.disabled = false; $("#qStateErr").textContent = ""; close(); };
        var submitState = function () {
          if (!chosen) { $("#qStateErr").textContent = "Please select your state."; return; }
          A.state = chosen;
          done({});
        };
        si.addEventListener("focus", function () { if (!chosen) open(si.value); });
        si.addEventListener("click", function () { open(chosen ? "" : si.value); });
        si.addEventListener("input", function () { chosen = ""; cont.disabled = true; open(si.value); });
        si.addEventListener("keydown", function (e) {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (list.hidden) { open(chosen ? "" : si.value); return; }
            if (items.length) setActive((active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (!list.hidden && items[active]) choose(items[active][0]); else submitState();
          } else if (e.key === "Escape") close();
        });
        si.addEventListener("blur", function () {
          setTimeout(function () {
            if (!chosen) { var c = codeFor("state", si.value); if (c) choose(c); }
            close();
          }, 150);
        });
        list.addEventListener("mousedown", function (e) { e.preventDefault(); });
        list.addEventListener("click", function (e) { var li = e.target.closest("li[data-code]"); if (li) choose(li.getAttribute("data-code")); });
        $("#qStateToggle").addEventListener("click", function () { if (list.hidden) { si.focus(); open(""); } else close(); });
        cont.addEventListener("click", submitState);
      }
    };

    /** Focus target after a screen renders (typing fields, else the title). */
    API.focus = function (el, q) {
      var id = { name: "#qFirstName", dob: "#qDob", state: "#qState" }[q && q.type] || "#qTitle";
      var t = el.querySelector(id) || el.querySelector("#qTitle");
      if (t) { try { t.focus({ preventScroll: true }); } catch (e) {} }
    };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.C2C_Q = API;
})(this);
