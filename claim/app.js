/**
 * Claim Calculator: interface
 * -----------------------------------------------------------------
 * Landing -> six questions (one per screen, single-choice answers
 * advance automatically) -> availability check on the server
 * (claim-match) -> contact screen (only if a participating advertiser
 * is available) -> confirmation. Otherwise a neutral "no attorney
 * available" screen. No advertiser rules live in this file.
 *
 * Tracking (analytics.js; no personal data, no answers):
 *   claim_calculator_start, claim_step_completed {step, step_id},
 *   claim_questionnaire_completed, claim_contact_form_view,
 *   claim_lead_submitted, claim_lead_accepted,
 *   claim_lead_rejected {reason}
 * Answers (fault, treatment, ...) are never sent to analytics.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var CFG = window.C2C_CLAIM;
  var root = document.getElementById("cc");
  if (!CFG || !root) return;

  var Q = CFG.questions;
  var TOTAL = Q.length + 1; // + contact screen
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var landingHtml = root.innerHTML;
  var track = function (e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p || {}); };

  var S = freshState();
  function freshState() {
    return {
      screen: "landing", // landing | q0..q5 | checking | contact | nomatch | done
      answers: {}, match: null, startedAt: 0, submissionId: "", contact: { firstName: "", lastName: "", phone: "", email: "", accidentDate: "" },
      consent: false, consentAt: "", touched: {}, sending: false, result: null, formError: "",
    };
  }

  var ICON = {
    back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>',
    chev: '<svg class="cc-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 12.3l2.7 2.7L16 9.6"/></svg>',
    done: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v5M12 7.6v.4"/></svg>',
    person: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v16M7 20h10M5 7h14M5 7l-2.5 6a2.6 2.6 0 0 0 5 0zM19 7l-2.5 6a2.6 2.6 0 0 0 5 0z"/></svg>',
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function qIndex(screen) { return /^q\d$/.test(screen) ? Number(screen.slice(1)) : -1; }

  // ---------------------------------------------------------------
  // Attribution (attribution.js keys + a few extra campaign keys)
  // ---------------------------------------------------------------
  var ATTR_KEY = "c2c_claim_attr";
  function captureExtra() {
    var params = new URLSearchParams(window.location.search);
    var stored = {};
    try { stored = JSON.parse(sessionStorage.getItem(ATTR_KEY) || "{}"); } catch (e) {}
    CFG.extraAttributionKeys.forEach(function (k) { var v = params.get(k); if (v) stored[k] = v.slice(0, 200); });
    try { sessionStorage.setItem(ATTR_KEY, JSON.stringify(stored)); } catch (e) {}
  }
  function attribution() {
    var a = {};
    try { if (typeof getAttribution === "function") a = getAttribution() || {}; } catch (e) {}
    try { var x = JSON.parse(sessionStorage.getItem(ATTR_KEY) || "{}"); Object.keys(x).forEach(function (k) { a[k] = x[k]; }); } catch (e) {}
    return a;
  }
  try { if (typeof captureAttribution === "function") captureAttribution(); } catch (e) {}
  captureExtra();
  var isTest = /[?&]test=1\b/.test(window.location.search);

  // ---------------------------------------------------------------
  // Navigation (browser Back button steps back through the funnel)
  // ---------------------------------------------------------------
  var ORDER = ["landing"].concat(Q.map(function (q, i) { return "q" + i; })).concat(["contact"]);
  function go(screen, dir, opts) {
    S.screen = screen;
    opts = opts || {};
    if (opts.push) history.pushState({ cc: screen }, "");
    else if (opts.replace) history.replaceState({ cc: screen }, "");
    render(dir || "fwd", opts.focus !== false);
  }
  window.addEventListener("popstate", function (e) {
    var target = (e.state && e.state.cc) || "landing";
    if (S.screen === "done" || S.screen === "nomatch") { S = freshState(); go("landing", "back", { replace: true }); return; }
    if (S.sending) { history.pushState({ cc: S.screen }, ""); return; }
    if (target === "checking") target = "q" + (Q.length - 1);
    if (ORDER.indexOf(target) === -1) target = "landing";
    if (target === "contact" && !S.match) target = "q" + (Q.length - 1);
    if (target !== "landing" && !S.startedAt) target = "landing";
    go(target, ORDER.indexOf(target) < ORDER.indexOf(S.screen) ? "back" : "fwd");
  });
  history.replaceState({ cc: "landing" }, "");

  function back() {
    if (history.state && history.state.cc && history.state.cc !== "landing") history.back();
    else go("landing", "back");
  }

  // ---------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------
  function stepHeader(step) {
    var pct = Math.round((step / TOTAL) * 100);
    return '<div class="cc-top"><button class="cc-back" type="button" data-action="back" aria-label="Back">' + ICON.back + "</button>" +
      '<p class="cc-stepinfo">Step ' + step + " of " + TOTAL + "<b>" + pct + "%</b></p></div>" +
      '<div class="cc-bar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div>';
  }

  function choiceScreen(i) {
    var q = Q[i];
    var current = S.answers[q.id];
    var opts = q.options.map(function (o) {
      var on = o[0] === current;
      return '<button class="cc-opt" type="button" role="radio" aria-checked="' + on + '" data-value="' + esc(o[0]) + '">' +
        '<span class="cc-dot">' + (on ? ICON.checkCircle : "") + '</span><span class="cc-opt-label">' + esc(o[1]) + "</span>" + ICON.chev + "</button>";
    }).join("");
    return stepHeader(i + 1) +
      '<h1 class="cc-q" id="cc-q" tabindex="-1">' + esc(q.title) + "</h1>" +
      '<p class="cc-hint">' + esc(q.hint || "Select an answer to continue.") + "</p>" +
      '<div class="cc-opts" role="radiogroup" aria-labelledby="cc-q">' + opts + "</div>";
  }

  function stateScreen(i) {
    var q = Q[i];
    var label = S.answers[q.id] ? CFG.label(q.id, S.answers[q.id]) : "";
    return stepHeader(i + 1) +
      '<h1 class="cc-q" id="cc-q" tabindex="-1">' + esc(q.title) + "</h1>" +
      '<p class="cc-hint" id="cc-state-hint">Select an answer to continue.</p>' +
      '<div class="cc-combo">' +
      '<label class="ui-sr" for="cc-state">State</label>' +
      '<input id="cc-state" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="cc-state-list" aria-describedby="cc-state-hint" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Select or type a state" value="' + esc(label) + '">' +
      '<button class="cc-combo-toggle" type="button" tabindex="-1" aria-label="Show all states" data-action="toggle-states">' + ICON.down + "</button>" +
      '<ul id="cc-state-list" role="listbox" aria-label="States" hidden></ul></div>' +
      '<button class="cc-dark-btn" type="button" data-action="state-continue"' + (S.answers[q.id] ? "" : " disabled") + ">Continue</button>";
  }

  function checkingScreen() {
    return stepHeader(Q.length) + '<div class="cc-checking" role="status"><div class="cc-spin" aria-hidden="true"></div><p>Checking for participating attorneys&hellip;</p></div>';
  }

  function dateBounds() {
    var r = CFG.ageDays[S.answers.accidentAge] || [0, 36500];
    var d = function (days) { var t = new Date(Date.now() - days * 86400000); return t.toISOString().slice(0, 10); };
    return { min: d(r[1]), max: d(r[0]) };
  }

  function field(id, label, attrs, opt) {
    var v = S.contact[id];
    var err = fieldError(id);
    var show = S.touched[id] && err;
    return '<div class="cc-field"><label for="cc-' + id + '">' + label + (opt ? " <small>(optional)</small>" : "") + "</label>" +
      '<input class="cc-input" id="cc-' + id + '" name="' + id + '" ' + attrs + ' value="' + esc(v) + '" aria-describedby="cc-' + id + '-err"' + (show ? ' aria-invalid="true"' : "") + ">" +
      '<p class="cc-err" id="cc-' + id + '-err">' + (show ? esc(err) : "") + "</p></div>";
  }

  function contactScreen() {
    var m = S.match;
    var b = dateBounds();
    var privacy = m.recipient.privacyUrl ? ' <a href="' + esc(m.recipient.privacyUrl) + '" target="_blank" rel="noopener">Their privacy policy</a>.' : "";
    return stepHeader(TOTAL) +
      '<h1 class="cc-q" id="cc-q" tabindex="-1">Connect with an attorney</h1>' +
      '<p class="cc-hint">Request a review of your accident details from a participating attorney.</p>' +
      '<div class="cc-recipient">' + ICON.person + "<span>Your request goes only to <b>" + esc(m.recipient.name) + "</b>, a participating attorney." + privacy + "</span></div>" +
      '<form class="cc-form" novalidate>' +
      '<div class="cc-row">' +
      field("firstName", "First name", 'type="text" autocomplete="given-name" autocapitalize="words" maxlength="50" placeholder="First name"') +
      field("lastName", "Last name", 'type="text" autocomplete="family-name" autocapitalize="words" maxlength="50" placeholder="Last name"') +
      "</div>" +
      field("phone", "Phone number", 'type="tel" inputmode="tel" autocomplete="tel-national" maxlength="14" placeholder="(555) 000-0000"') +
      field("email", "Email address", 'type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="Email address"', true) +
      (m.requireAccidentDate ? field("accidentDate", "Accident date", 'type="date" min="' + b.min + '" max="' + b.max + '"') : "") +
      '<label class="cc-consent"><input type="checkbox" name="consent"' + (S.consent ? " checked" : "") + "><span>" + esc(m.consent.text) + "</span></label>" +
      '<div class="cc-hp" aria-hidden="true"><label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label></div>' +
      '<p class="cc-formerr" role="alert">' + esc(S.formError) + "</p>" +
      '<button class="cc-cta" type="submit"' + (formReady() ? "" : ' aria-disabled="true"') + ">" +
      (S.sending ? '<span class="cc-sending" aria-hidden="true"></span> Sending&hellip;' : 'Request My Case Review <span aria-hidden="true">&rarr;</span>') + "</button>" +
      "</form>" +
      '<p class="cc-legal"><a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> &middot; <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> &middot; No attorney-client relationship is created by submitting this request.</p>' +
      (m.demo ? '<p class="cc-preview">Preview: this is a sample attorney for review only. Live lead delivery is off, so nothing will be sent.</p>' : "");
  }

  function resultLinks() {
    return '<div class="cc-links"><a class="cc-cta" href="/stories">Watch real accident stories</a>' +
      '<a class="cc-dark-btn" href="/resources/legal">Read our legal resources</a></div>';
  }

  function doneScreen() {
    var r = S.result || {};
    var dup = r.status === "duplicate";
    return '<div class="cc-result"><div class="cc-result-ic" aria-hidden="true">' + ICON.done + "</div>" +
      '<h1 class="cc-q" id="cc-q" tabindex="-1">' + (dup ? "We already have your request." : "Your request has been received.") + "</h1>" +
      '<p class="cc-result-text">' + (dup
        ? "A request with this phone number was already submitted for review. There&rsquo;s no need to send it again."
        : "Your information has been submitted for review by the identified participating attorney. They may contact you regarding your request.") + "</p>" +
      (r.leadId ? '<p class="cc-ref">Reference: ' + esc(r.leadId) + "</p>" : "") +
      (r.dryRun ? '<p class="cc-preview">Preview: live lead delivery is off, so nothing was sent to an attorney.</p>' : "") +
      resultLinks() + "</div>";
  }

  function noMatchScreen() {
    var represented = S.answers.represented === "yes";
    var rejected = S.result && S.result.status === "rejected";
    var text = represented
      ? "Because you already have an attorney for this accident, they&rsquo;re the best person to talk to about your claim."
      : rejected
        ? "We weren&rsquo;t able to complete your request with this attorney, so your details were not passed on further. This isn&rsquo;t a judgment about your accident or whether you may have a claim."
        : "We can&rsquo;t currently connect you with a participating attorney through Crash2Claim. This isn&rsquo;t a judgment about your accident or whether you may have a claim.";
    return '<div class="cc-result"><div class="cc-result-ic cc-result-ic--muted" aria-hidden="true">' + ICON.info + "</div>" +
      '<h1 class="cc-q" id="cc-q" tabindex="-1">Thanks for your answers.</h1>' +
      '<p class="cc-result-text">' + text + "</p>" +
      (represented ? "" : '<p class="cc-result-text">You can still contact an attorney licensed in your state directly. Our legal resources explain what to document and what to ask.</p>') +
      resultLinks() +
      '<button class="cc-restart" type="button" data-action="restart">Start over</button></div>';
  }

  function render(dir, focus) {
    var s = S.screen, html;
    var i = qIndex(s);
    if (s === "landing") html = landingHtml;
    else if (i >= 0) html = Q[i].type === "state" ? stateScreen(i) : choiceScreen(i);
    else if (s === "checking") html = checkingScreen();
    else if (s === "contact") html = contactScreen();
    else if (s === "done") html = doneScreen();
    else html = noMatchScreen();
    // The About text is for the landing page only: minimal copy in the funnel.
    document.body.classList.toggle("cc-in-funnel", s !== "landing");
    if (s === "landing") root.innerHTML = html;
    else root.innerHTML = '<div class="cc-screen" data-screen="' + s + '">' + html + "</div>";
    var screen = root.firstElementChild;
    if (!reduceMotion && dir && screen) screen.classList.add(dir === "back" ? "cc-in-back" : "cc-in-fwd");
    bind();
    if (focus) {
      var h = root.querySelector("#cc-q");
      if (h) h.focus({ preventScroll: true });
      var top = root.getBoundingClientRect().top;
      if (top < 0) window.scrollTo({ top: window.scrollY + top - 80, behavior: reduceMotion ? "auto" : "smooth" });
    }
  }

  // ---------------------------------------------------------------
  // Questions
  // ---------------------------------------------------------------
  function answered(i) {
    var q = Q[i];
    track("claim_step_completed", { step: i + 1, step_id: q.name });
    if (i + 1 < Q.length) go("q" + (i + 1), "fwd", { push: true });
    else checkAvailability();
  }

  function checkAvailability() {
    track("claim_questionnaire_completed", { steps: Q.length });
    go("checking", "fwd", { replace: true });
    var minWait = new Promise(function (r) { setTimeout(r, reduceMotion ? 0 : 700); });
    var req = fetch(CFG.matchEndpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify({ answers: S.answers }),
    }).then(function (r) { if (!r.ok) throw new Error("match_" + r.status); return r.json(); });
    Promise.all([req, minWait]).then(function (res) {
      if (S.screen !== "checking") return;
      var m = res[0];
      if (m && m.available && m.consent && m.consent.text && m.recipient && m.recipient.name) {
        S.match = m;
        S.submissionId = uuid();
        S.consent = false;
        history.replaceState({ cc: "q" + (Q.length - 1) }, "");
        go("contact", "fwd", { push: true });
        track("claim_contact_form_view", {});
        loadTrustedForm();
      } else {
        S.match = null;
        go("nomatch", "fwd", { replace: true });
      }
    }).catch(function () {
      if (S.screen !== "checking") return;
      S.screen = "q" + (Q.length - 1);
      render("back", true);
      var hint = root.querySelector(".cc-hint");
      if (hint) { hint.textContent = "We couldn’t check availability. Please check your connection and select an answer again."; hint.setAttribute("role", "alert"); }
    });
  }

  function bindChoice(i) {
    var q = Q[i];
    root.querySelectorAll(".cc-opt").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (S.advancing) return;
        S.answers[q.id] = btn.getAttribute("data-value");
        root.querySelectorAll(".cc-opt").forEach(function (b) {
          var on = b === btn;
          b.setAttribute("aria-checked", on ? "true" : "false");
          b.querySelector(".cc-dot").innerHTML = on ? ICON.checkCircle : "";
        });
        S.advancing = true;
        setTimeout(function () { S.advancing = false; answered(i); }, reduceMotion ? 80 : 260);
      });
    });
    // Arrow keys move between options (radiogroup pattern).
    var group = root.querySelector(".cc-opts");
    group.addEventListener("keydown", function (e) {
      if (["ArrowDown", "ArrowUp"].indexOf(e.key) === -1) return;
      var btns = Array.prototype.slice.call(group.querySelectorAll(".cc-opt"));
      var at = btns.indexOf(document.activeElement);
      var next = btns[(at + (e.key === "ArrowDown" ? 1 : -1) + btns.length) % btns.length];
      if (next) { e.preventDefault(); next.focus(); }
    });
  }

  function bindState(i) {
    var q = Q[i];
    var input = root.querySelector("#cc-state");
    var list = root.querySelector("#cc-state-list");
    var cont = root.querySelector('[data-action="state-continue"]');
    var items = [];
    var active = -1;

    function norm(s) { return String(s).toLowerCase().replace(/[^a-z]/g, ""); }
    function filter(text) {
      var t = norm(text);
      if (!t) return CFG.states.slice();
      var starts = [], contains = [];
      CFG.states.forEach(function (s) {
        var n = norm(s[1]);
        if (n.indexOf(t) === 0 || s[0].toLowerCase() === t) starts.push(s);
        else if (n.indexOf(t) > 0) contains.push(s);
      });
      return starts.concat(contains);
    }
    function open(text) {
      items = filter(text);
      active = items.length ? 0 : -1;
      list.innerHTML = items.length
        ? items.map(function (s, k) { return '<li role="option" id="cc-st-' + s[0] + '" data-code="' + s[0] + '" aria-selected="' + (k === active) + '">' + esc(s[1]) + "</li>"; }).join("")
        : '<li class="cc-empty" role="option" aria-disabled="true">No matching state</li>';
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      setActive(active);
    }
    function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); }
    function setActive(k) {
      active = k;
      list.querySelectorAll("li[data-code]").forEach(function (li, n) { li.setAttribute("aria-selected", n === k ? "true" : "false"); });
      var li = list.querySelectorAll("li[data-code]")[k];
      if (li) { input.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); }
    }
    function choose(code) {
      S.answers[q.id] = code;
      input.value = CFG.label(q.id, code);
      cont.disabled = false;
      close();
    }
    input.addEventListener("focus", function () { if (!S.answers[q.id]) open(input.value); });
    input.addEventListener("click", function () { open(S.answers[q.id] ? "" : input.value); });
    input.addEventListener("input", function () { delete S.answers[q.id]; cont.disabled = true; open(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (list.hidden) { open(S.answers[q.id] ? "" : input.value); return; }
        if (!items.length) return;
        setActive((active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!list.hidden && items[active]) choose(items[active][0]);
        else if (S.answers[q.id]) answered(i);
      } else if (e.key === "Escape") close();
    });
    input.addEventListener("blur", function () {
      setTimeout(function () {
        if (!S.answers[q.id]) {
          // An exact typed name counts as a choice.
          var exact = CFG.states.filter(function (s) { return norm(s[1]) === norm(input.value) || s[0].toLowerCase() === norm(input.value); })[0];
          if (exact) choose(exact[0]);
        }
        close();
      }, 150);
    });
    list.addEventListener("mousedown", function (e) { e.preventDefault(); });
    list.addEventListener("click", function (e) {
      var li = e.target.closest("li[data-code]");
      if (li) choose(li.getAttribute("data-code"));
    });
    root.querySelector('[data-action="toggle-states"]').addEventListener("click", function () {
      if (list.hidden) { input.focus(); open(""); } else close();
    });
    cont.addEventListener("click", function () { if (S.answers[q.id]) answered(i); });
  }

  // ---------------------------------------------------------------
  // Contact form
  // ---------------------------------------------------------------
  var NAME_RE = /^[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ' .-]{0,49}$/;
  function phoneDigits(v) { return String(v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); }
  function fieldError(id) {
    var v = String(S.contact[id] || "").trim();
    if (id === "firstName") return NAME_RE.test(v) ? "" : v ? "Please enter a valid first name." : "Please enter your first name.";
    if (id === "lastName") return NAME_RE.test(v) ? "" : v ? "Please enter a valid last name." : "Please enter your last name.";
    if (id === "phone") { var d = phoneDigits(v); return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) && !/^(\d)\1{9}$/.test(d) ? "" : v ? "Please enter a valid 10-digit US phone number." : "Please enter your phone number."; }
    if (id === "email") return !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "Please enter a valid email address or leave it blank.";
    if (id === "accidentDate") {
      if (!S.match || !S.match.requireAccidentDate) return "";
      var b = dateBounds();
      return v && v >= b.min && v <= b.max ? "" : "Please enter a date that matches when the accident happened.";
    }
    return "";
  }
  var FIELDS = ["firstName", "lastName", "phone", "email", "accidentDate"];
  function formReady() { return S.consent && FIELDS.every(function (f) { return !fieldError(f); }); }
  function formatPhone(v) {
    var d = String(v).replace(/\D/g, "");
    if (d.length === 11 && d[0] === "1") d = d.slice(1);
    d = d.slice(0, 10);
    if (d.length < 4) return d;
    if (d.length < 7) return "(" + d.slice(0, 3) + ") " + d.slice(3);
    return "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6);
  }

  function bindContact() {
    var form = root.querySelector(".cc-form");
    var btn = form.querySelector(".cc-cta");
    function refreshBtn() { if (formReady()) btn.removeAttribute("aria-disabled"); else btn.setAttribute("aria-disabled", "true"); }
    function showErr(id) {
      var input = form.querySelector("#cc-" + id);
      if (!input) return;
      var err = S.touched[id] ? fieldError(id) : "";
      form.querySelector("#cc-" + id + "-err").textContent = err;
      if (err) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
    }
    FIELDS.forEach(function (id) {
      var input = form.querySelector("#cc-" + id);
      if (!input) return;
      input.addEventListener("input", function (e) {
        if (id === "phone" && !/^delete/.test(e.inputType || "")) input.value = formatPhone(input.value);
        S.contact[id] = input.value;
        if (S.touched[id]) showErr(id);
        refreshBtn();
      });
      input.addEventListener("blur", function () {
        if (id === "phone") { input.value = formatPhone(input.value); S.contact.phone = input.value; }
        if (input.value) S.touched[id] = true;
        showErr(id);
        refreshBtn();
      });
    });
    form.querySelector('input[name="consent"]').addEventListener("change", function (e) {
      S.consent = e.target.checked;
      S.consentAt = S.consent ? new Date().toISOString() : "";
      refreshBtn();
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (S.sending) return;
      FIELDS.forEach(function (f) { S.touched[f] = true; showErr(f); });
      var firstBad = FIELDS.filter(function (f) { return fieldError(f) && form.querySelector("#cc-" + f); })[0];
      if (firstBad) { form.querySelector("#cc-" + firstBad).focus(); return; }
      if (!S.consent) { setFormError("Please check the box to agree before requesting your case review."); return; }
      submit(form);
    });
  }

  function setFormError(msg) {
    S.formError = msg;
    var el = root.querySelector(".cc-formerr");
    if (el) el.textContent = msg;
  }

  function submit(form) {
    S.sending = true;
    setFormError("");
    var btn = form.querySelector(".cc-cta");
    btn.innerHTML = '<span class="cc-sending" aria-hidden="true"></span> Sending&hellip;';
    btn.setAttribute("aria-busy", "true");
    track("claim_lead_submitted", { campaign: S.match.matchKey });
    var tf = document.querySelector('input[name="xxTrustedFormCertUrl"]');
    var body = {
      submissionId: S.submissionId,
      matchKey: S.match.matchKey,
      answers: S.answers,
      accidentDate: S.match.requireAccidentDate ? S.contact.accidentDate : "",
      contact: { firstName: S.contact.firstName.trim(), lastName: S.contact.lastName.trim(), phone: phoneDigits(S.contact.phone), email: S.contact.email.trim() },
      consent: { agreed: true, version: S.match.consent.version, text: S.match.consent.text, checkedAt: S.consentAt },
      pageUrl: window.location.href.split("#")[0],
      referrer: document.referrer || "",
      attribution: attribution(),
      trustedformCertUrl: tf ? tf.value : "",
      test: isTest,
      elapsedMs: Date.now() - S.startedAt,
      company: (form.querySelector('input[name="company"]') || {}).value || "",
    };
    fetch(CFG.submitEndpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) { return { http: r.status, data: data || {} }; });
    }).then(function (res) {
      S.sending = false;
      var d = res.data;
      if (d.status === "accepted" || d.status === "duplicate") {
        S.result = d;
        if (d.status === "accepted") track("claim_lead_accepted", { campaign: S.match.matchKey });
        else track("claim_lead_rejected", { reason: "duplicate" });
        go("done", "fwd", { replace: true });
      } else if (d.status === "rejected" || d.status === "unavailable") {
        S.result = d;
        track("claim_lead_rejected", { reason: d.status === "rejected" ? "advertiser_rejected" : "unavailable" });
        go("nomatch", "fwd", { replace: true });
      } else {
        track("claim_lead_rejected", { reason: res.http === 429 ? "rate_limited" : d.error ? "validation" : "error" });
        render(null, false);
        setFormError(res.http === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : d.error === "consent_required"
            ? "The consent wording has changed. Please refresh the page and try again."
            : d.error ? "Please check your details and try again." : "Something went wrong. Please try again.");
      }
    }).catch(function () {
      S.sending = false;
      render(null, false);
      setFormError("We couldn’t send your request. Please check your connection and try again.");
    });
  }

  // TrustedForm (only if enabled in claim.config.js).
  var tfLoaded = false;
  function loadTrustedForm() {
    if (!CFG.trustedForm || !CFG.trustedForm.enabled || tfLoaded) return;
    tfLoaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://api.trustedform.com/trustedform.js?field=xxTrustedFormCertUrl&use_tagged_consent=true&l=" + Date.now() + Math.random();
    document.body.appendChild(s);
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }

  // ---------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------
  function bind() {
    var s = S.screen, i = qIndex(s);
    var start = root.querySelector('[data-action="start"]');
    if (start) {
      start.disabled = false;
      start.addEventListener("click", function () {
        S = freshState();
        S.startedAt = Date.now();
        track("claim_calculator_start", {});
        go("q0", "fwd", { push: true });
      });
    }
    var b = root.querySelector('[data-action="back"]');
    if (b) b.addEventListener("click", back);
    var r = root.querySelector('[data-action="restart"]');
    if (r) r.addEventListener("click", function () { S = freshState(); go("landing", "back", { replace: true }); });
    if (i >= 0) { if (Q[i].type === "state") bindState(i); else bindChoice(i); }
    if (s === "contact") bindContact();
  }

  bind();
})();
