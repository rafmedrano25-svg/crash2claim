/**
 * Reusable lead form (bottom sheet)
 * -----------------------------------------------------------------
 * C2C_LEADS.available(category)  -> live partners for that category
 * C2C_LEADS.open({ category, source, zip, context, onClose })
 *
 * Shown only when at least one partner is live in
 * leads/leads.config.js. The person picks which businesses may
 * contact them (one checkbox each); the consent text names exactly
 * those businesses and is re-checked by the server.
 *
 * Preview: ?leads_preview=1 opens the sheet with NO partners and a
 * "preview" notice so the layout can be reviewed. Submitting is
 * disabled in that mode; no business is ever invented.
 *
 * Tracking (no personal data): lead_form_open, lead_submit_attempt,
 * lead_submit_success {category, partner_count, source}.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";
  var CFG = window.C2C_LEADS_CONFIG;
  var track = function (e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p); };
  var PREVIEW = /[?&]leads_preview=1\b/.test(location.search);

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function available(category) {
    return CFG ? CFG.partnersFor(category) : [];
  }

  function open(opts) {
    var category = opts.category;
    var cat = CFG.categories[category];
    var partners = available(category);
    if (!partners.length && !PREVIEW) return false;
    var started = Date.now();
    track("lead_form_open", { category: category, source: opts.source, preview: PREVIEW && !partners.length });

    var wrap = document.createElement("div");
    wrap.className = "lead-sheet";
    wrap.innerHTML =
      '<div class="lead-backdrop" data-close></div>' +
      '<div class="lead-panel" role="dialog" aria-modal="true" aria-labelledby="leadTitle">' +
        '<button type="button" class="lead-x" data-close aria-label="Close"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
        '<h2 id="leadTitle" class="lead-title">' + esc(opts.title || cat.label) + "</h2>" +
        '<p class="lead-sub">Choose who can contact you. Only the businesses you check will get your details.</p>' +
        (partners.length ? "" : '<p class="lead-preview">Preview only: no partner is configured yet, so this form can\'t be submitted. Approved partners appear here as checkboxes.</p>') +
        '<form class="lead-form" novalidate>' +
          '<fieldset class="lead-partners"><legend class="ui-sr">Businesses</legend>' +
            partners.map(function (p) {
              return '<label class="lead-partner"><input type="checkbox" name="partner" value="' + esc(p.id) + '"> <span><strong>' + esc(p.name) + "</strong><small>" + esc(p.disclosure) + ' <a href="' + esc(p.privacyUrl) + '" target="_blank" rel="noopener">Privacy</a></small></span></label>';
            }).join("") +
          "</fieldset>" +
          '<label class="lead-field"><span>First name</span><input name="firstName" autocomplete="given-name" maxlength="60" required></label>' +
          '<label class="lead-field"><span>Email</span><input name="email" type="email" inputmode="email" autocomplete="email" maxlength="254" required></label>' +
          '<label class="lead-field"><span>Mobile phone</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required></label>' +
          '<label class="lead-field"><span>ZIP code</span><input name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="5" value="' + esc(opts.zip || "") + '" required></label>' +
          '<div class="lead-hp" aria-hidden="true"><label>Company <input name="company" tabindex="-1" autocomplete="off"></label></div>' +
          '<label class="lead-consent"><input type="checkbox" name="consent"> <span><span class="lead-consent-text"></span> <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a></span></label>' +
          '<p class="lead-msg" role="status" aria-live="polite"></p>' +
          '<button class="lead-submit" type="submit"' + (partners.length ? "" : " disabled") + ">Submit</button>" +
        "</form>" +
      "</div>";
    document.body.appendChild(wrap);
    document.documentElement.classList.add("lead-open");

    var form = wrap.querySelector("form");
    var consentEl = wrap.querySelector(".lead-consent-text");
    var msg = wrap.querySelector(".lead-msg");

    function selected() {
      return Array.prototype.slice.call(form.querySelectorAll('input[name="partner"]:checked')).map(function (i) {
        return partners.filter(function (p) { return p.id === i.value; })[0];
      });
    }
    function refreshConsent() {
      var names = selected().map(function (p) { return p.name; });
      consentEl.textContent = names.length ? CFG.consentText(category, names) : "Select at least one business above to see the consent you'd be giving.";
    }
    refreshConsent();
    form.addEventListener("change", refreshConsent);

    function close() {
      wrap.remove();
      document.documentElement.classList.remove("lead-open");
      if (opts.onClose) opts.onClose();
    }
    wrap.addEventListener("click", function (e) { if (e.target.closest("[data-close]")) close(); });
    wrap.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    setTimeout(function () { var f = wrap.querySelector("input"); if (f) f.focus(); }, 50);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!partners.length) return;
      var chosen = selected();
      var d = new FormData(form);
      var err = !chosen.length ? "Choose at least one business." :
        !String(d.get("firstName")).trim() ? "Enter your first name." :
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(d.get("email")).trim()) ? "Enter a valid email address." :
        String(d.get("phone")).replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "").length !== 10 ? "Enter a 10-digit mobile number." :
        !/^\d{5}$/.test(String(d.get("zip"))) ? "Enter a 5-digit ZIP code." :
        !d.get("consent") ? "Please check the consent box to continue." : "";
      if (err) { msg.className = "lead-msg is-error"; msg.textContent = err; return; }
      var names = chosen.map(function (p) { return p.name; });
      var payload = {
        category: category,
        source: opts.source,
        partnerIds: chosen.map(function (p) { return p.id; }),
        firstName: String(d.get("firstName")).trim(),
        email: String(d.get("email")).trim(),
        phone: String(d.get("phone")),
        zip: String(d.get("zip")),
        consent: true,
        consentVersion: CFG.consent.version,
        consentText: CFG.consentText(category, names),
        consentAt: new Date().toISOString(),
        context: opts.context || {},
        attribution: typeof getAttribution === "function" ? getAttribution() : {},
        landingPage: location.pathname,
        referrer: document.referrer.slice(0, 300),
        company: String(d.get("company") || ""),
        elapsedMs: Date.now() - started,
      };
      var btn = form.querySelector(".lead-submit");
      btn.disabled = true;
      msg.className = "lead-msg";
      msg.textContent = "Sending…";
      track("lead_submit_attempt", { category: category, partner_count: chosen.length, source: opts.source });
      fetch(CFG.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (r) {
          if (r.ok && r.body.status === "received") {
            track("lead_submit_success", { category: category, partner_count: chosen.length, source: opts.source });
            form.innerHTML = '<p class="lead-done">Thanks, ' + esc(payload.firstName) + ". Only the businesses you chose can contact you.</p>";
            return;
          }
          var e2 = r.body && r.body.error;
          msg.className = "lead-msg is-error";
          msg.textContent = e2 === "not_configured" ? "This isn't available yet. Nothing was sent." :
            e2 === "rate_limited" ? "Too many attempts. Please try again later." :
            "Something went wrong. Nothing was sent. Please try again.";
          btn.disabled = false;
        })
        .catch(function () {
          msg.className = "lead-msg is-error";
          msg.textContent = "Connection problem. Nothing was sent. Please try again.";
          btn.disabled = false;
        });
    });
    return true;
  }

  window.C2C_LEADS = { available: available, open: open, preview: PREVIEW };
})();
