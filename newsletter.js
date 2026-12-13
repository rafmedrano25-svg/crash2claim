/**
 * Newsletter signup forms (.nl-form)
 * -----------------------------------------------------------------
 * Posts the email + consent record to the server-side function
 * (netlify/functions/newsletter-subscribe.js), which talks to the
 * email platform. No API keys live in the browser.
 *
 * Sends: email, consent (true), consent version, the page the form is
 * on, which form (data-form), and UTM parameters from this visit.
 * Messages shown are based on the server's actual answer.
 *
 * UTM parameters are kept in sessionStorage for this browser tab only
 * (key "nl_utm"), separately from the /apply funnel's attribution.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var SITE = window.C2C_SITE || {};
  var NL = SITE.newsletter || {};
  var UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function track(e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p); }

  function utm() {
    var stored = {};
    try { stored = JSON.parse(sessionStorage.getItem("nl_utm") || "{}") || {}; } catch (e) {}
    var p = new URLSearchParams(window.location.search);
    var fresh = {};
    UTM_KEYS.forEach(function (k) { if (p.get(k)) fresh[k] = p.get(k).slice(0, 100); });
    if (Object.keys(fresh).length) {
      stored = fresh;
      try { sessionStorage.setItem("nl_utm", JSON.stringify(fresh)); } catch (e) {}
    }
    return stored;
  }

  var MESSAGES = {
    confirm_sent: "Almost done — check your inbox and click the link to confirm your subscription.",
    already_subscribed: "You’re already subscribed. Thanks for reading!",
    invalid_email: "Please enter a valid email address.",
    consent_required: "Please check the box to agree to receive the newsletter.",
    rate_limited: "Too many attempts. Please wait a few minutes and try again.",
    not_configured: "Newsletter signups aren’t open yet. Please check back soon.",
    error: "Something went wrong and you were not subscribed. Please try again.",
  };

  function init(form) {
    var email = form.querySelector('input[type="email"]');
    var consent = form.querySelector('input[name="consent"]');
    var hp = form.querySelector('input[name="company"]');
    var btn = form.querySelector('button[type="submit"]');
    var msg = form.querySelector(".nl-msg");
    var started = Date.now();
    var busy = false;
    utm();

    function show(kind, text) {
      msg.textContent = text;
      msg.className = "nl-msg nl-msg--" + kind;
      msg.hidden = false;
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      var value = (email.value || "").trim();
      email.removeAttribute("aria-invalid");
      if (!EMAIL_RE.test(value) || value.length > 254) {
        email.setAttribute("aria-invalid", "true");
        email.focus();
        return show("error", MESSAGES.invalid_email);
      }
      if (!consent.checked) { consent.focus(); return show("error", MESSAGES.consent_required); }

      var formName = form.getAttribute("data-form") || "unknown";
      track("newsletter_signup_attempt", { form: formName });
      busy = true;
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
      show("info", "Subscribing…");

      fetch(NL.endpoint || "/.netlify/functions/newsletter-subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: value,
          consent: true,
          consentVersion: NL.consentVersion,
          sourcePage: window.location.pathname,
          form: formName,
          utm: utm(),
          company: hp ? hp.value : "",
          elapsedMs: Date.now() - started,
        }),
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (j) { return { ok: res.ok, body: j }; });
        })
        .then(function (r) {
          var status = r.body && r.body.status;
          var code = r.body && r.body.error;
          if (r.ok && (status === "confirm_sent" || status === "already_subscribed")) {
            show("success", MESSAGES[status]);
            if (status === "confirm_sent") track("newsletter_signup_success", { form: formName });
            form.classList.add("is-done");
            email.value = "";
          } else {
            show("error", MESSAGES[code] || MESSAGES.error);
          }
        })
        .catch(function () { show("error", MESSAGES.error); })
        .then(function () {
          busy = false;
          btn.disabled = false;
          btn.removeAttribute("aria-busy");
        });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll("form.nl-form").forEach(init);
  });
})();
