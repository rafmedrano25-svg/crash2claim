/**
 * Damage Repair Estimator — interface
 * -----------------------------------------------------------------
 * Screens: damage areas -> damage type -> vehicle + ZIP ->
 * calculating -> results. All pricing comes from C2C_ESTIMATE
 * (estimator/pricing.js) with C2C_PRICING (pricing.config.js); this
 * file only collects answers and shows the result.
 *
 * Photos are optional, stay in this browser tab and are never
 * uploaded or analysed.
 *
 * Tracking (no personal data, ZIP never sent): estimator_view,
 * estimator_start, estimator_step_complete {step},
 * estimator_result_view {...}, estimator_shops_click,
 * estimator_share {method}, estimator_restart.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var CAR = window.C2C_CAR, PRICING = window.C2C_PRICING, ENGINE = window.C2C_ESTIMATE, VEH = window.C2C_VEHICLES;
  var root = document.getElementById("est");
  if (!root || !CAR || !PRICING || !ENGINE || !VEH) return;
  var track = function (e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p || {}); };
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var S = {
    step: 0, view: 0, zones: [], photos: [], damage: null, airbags: false, drivable: true,
    year: "", make: "", model: "", zip: "", models: null, modelsState: "idle", started: false,
  };
  var result = null;
  var TOTAL_STEPS = 4;

  var DAMAGE = [
    { id: "scratch", label: "Scratch" },
    { id: "dent", label: "Dent" },
    { id: "crack", label: "Crack" },
    { id: "unsure", label: "Not sure" },
  ];

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function range(r) { return money(r[0]) + " – " + money(r[1]); }
  var ICON = {
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    camera: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    rotL: '<svg viewBox="0 0 32 24" width="30" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M27 9c-3-4-16-5-21 3"/><path d="M5 6v6h6"/></svg>',
    rotR: '<svg viewBox="0 0 32 24" width="30" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9c3-4 16-5 21 3"/><path d="M27 6v6h-6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M13.6 2l.5 2.6a8 8 0 0 1 1.9.8l2.2-1.5 2.3 2.3-1.5 2.2c.3.6.6 1.2.8 1.9l2.6.5v3.2l-2.6.5a8 8 0 0 1-.8 1.9l1.5 2.2-2.3 2.3-2.2-1.5a8 8 0 0 1-1.9.8L13.6 22h-3.2l-.5-2.6a8 8 0 0 1-1.9-.8l-2.2 1.5-2.3-2.3 1.5-2.2a8 8 0 0 1-.8-1.9L1.6 13.6v-3.2l2.6-.5c.2-.7.5-1.3.8-1.9L3.5 5.8l2.3-2.3L8 5a8 8 0 0 1 1.9-.8l.5-2.6zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg>',
    wrench: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8a2.8 2.8 0 0 1-4-4l8-8z" transform="translate(-2 -2)"/><path d="M15 4a4.5 4.5 0 0 0 5 5"/></svg>',
    spray: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="9" width="8" height="12" rx="2"/><path d="M7 9V6h4v3M11 4h2M16 5h.01M19 4h.01M19 7h.01M16 8h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/></svg>',
    shield: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5z" fill="#2fc98a"/><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  };

  // Damage-type illustrations: a painted panel with a tire corner.
  function panel(inner) {
    return '<svg class="est-dmg-art" viewBox="0 0 160 100" aria-hidden="true" focusable="false"><defs>' +
      '<linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9f0f8"/><stop offset="1" stop-color="#b9c9dc"/></linearGradient>' +
      '<radialGradient id="dg" cx="0.5" cy="0.45" r="0.5"><stop offset="0" stop-color="#8fa4bd"/><stop offset="0.6" stop-color="#c3d1e1"/><stop offset="1" stop-color="#dce6f1" stop-opacity="0"/></radialGradient>' +
      '</defs><rect width="160" height="100" fill="url(#pg)"/>' +
      '<path d="M0 30 Q80 18 160 26" stroke="#ffffff" stroke-opacity=".7" stroke-width="3" fill="none"/>' +
      inner + '<circle cx="168" cy="112" r="44" fill="#1b2533"/><circle cx="168" cy="112" r="26" fill="#3a475a"/></svg>';
  }
  var ART = {
    scratch: panel('<g stroke-linecap="round" fill="none"><path d="M30 70 L104 36" stroke="#ffffff" stroke-width="2.2"/><path d="M36 76 L112 42" stroke="#7d90a8" stroke-width="1.4"/><path d="M44 78 L118 46" stroke="#ffffff" stroke-width="1.6"/><path d="M52 82 L110 56" stroke="#7d90a8" stroke-width="1"/></g>'),
    dent: panel('<ellipse cx="80" cy="52" rx="38" ry="26" fill="url(#dg)"/><path d="M50 50 Q80 30 110 48" stroke="#ffffff" stroke-opacity=".8" stroke-width="2" fill="none"/>'),
    crack: panel('<path d="M18 86 L46 72 L58 76 L78 58 L92 60 L108 40 L124 34 L138 14" stroke="#141d2b" stroke-width="2.6" fill="none" stroke-linejoin="round"/><path d="M78 58 L84 70 M108 40 L100 30" stroke="#141d2b" stroke-width="1.6" fill="none"/>'),
    unsure: panel('<text x="76" y="72" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="58" fill="#0f2540">?</text>'),
  };

  // ---------- shell ----------
  function progress(n, back) {
    var pct = Math.round((n / TOTAL_STEPS) * 100);
    return '<div class="est-progress">' +
      (back ? '<button type="button" class="est-back" data-act="back" aria-label="Back">' + ICON.back + "</button>" : "") +
      '<span class="est-step">' + n + " of " + TOTAL_STEPS + "</span>" +
      '<div class="est-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + TOTAL_STEPS + '" aria-valuenow="' + n + '" aria-label="Progress"><span data-pct="' + pct + '"></span></div></div>';
  }

  function render(dir) {
    var html = [screenDamage, screenSeverity, screenVehicle, screenCalculating, screenResults][S.step]();
    root.innerHTML = '<div class="est-screen' + (dir ? " est-in-" + dir : "") + '">' + html + "</div>";
    // Animate the progress bar from its previous width.
    var bar = root.querySelector(".est-bar span");
    if (bar) {
      bar.style.width = (render.lastPct || 0) + "%";
      requestAnimationFrame(function () { requestAnimationFrame(function () { bar.style.width = bar.getAttribute("data-pct") + "%"; render.lastPct = +bar.getAttribute("data-pct"); }); });
    }
    if (S.step === 2) bindCombos();
    var h = root.querySelector("h1");
    if (h && dir) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    if (dir) window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.scrollY - 70), behavior: reduceMotion ? "auto" : "smooth" });
  }

  function go(step) {
    var dir = step > S.step ? "fwd" : "back";
    S.step = step;
    render(dir);
  }

  // ---------- 1. damage areas ----------
  function screenDamage() {
    var view = CAR.VIEWS[S.view];
    var hs = view.art.hotspots;
    var spots = Object.keys(hs).map(function (id) {
      var on = S.zones.indexOf(id) !== -1;
      return '<button type="button" class="est-hot' + (on ? " is-on" : "") + '" data-zone="' + id + '" aria-pressed="' + on + '" aria-label="' + esc(CAR.ZONES[id]) + '" style="left:' + (hs[id][0] / 360 * 100) + "%;top:" + (hs[id][1] / 170 * 100) + '%">' + (on ? ICON.check : ICON.plus) + "</button>";
    }).join("");
    var chips = S.zones.map(function (id) {
      return '<button type="button" class="est-chip" data-zone="' + id + '" aria-label="Remove ' + esc(CAR.ZONES[id]) + '">' + esc(CAR.ZONES[id]) + ICON.x + "</button>";
    }).join("");
    var thumbs = S.photos.map(function (p, i) {
      return '<div class="est-thumb"><img src="' + p.url + '" alt="Damage photo ' + (i + 1) + '"><button type="button" data-act="rm-photo" data-i="' + i + '" aria-label="Remove photo ' + (i + 1) + '">' + ICON.x + "</button></div>";
    }).join("");
    return progress(1) +
      '<h1 class="est-h1">Where’s the damage?</h1><p class="est-sub">Tap all areas that apply.</p>' +
      '<div class="est-stage"><div class="est-car">' + CAR.svg(view, S.zones) + spots + "</div>" +
      '<div class="est-rotate"><button type="button" data-act="rot" data-d="-1" aria-label="Rotate left">' + ICON.rotL + '</button><span aria-live="polite">' + esc(view.label) + '</span><button type="button" data-act="rot" data-d="1" aria-label="Rotate right">' + ICON.rotR + "</button></div></div>" +
      '<div class="est-chips" aria-live="polite">' + chips + "</div>" +
      '<label class="est-photos"><input type="file" accept="image/*" multiple data-act="photos"><span class="est-photos-icon">' + ICON.camera + '</span><span><strong>Add photos</strong><small>Optional · they stay on your phone</small></span></label>' +
      (thumbs ? '<div class="est-thumbs">' + thumbs + "</div>" : "") +
      '<button type="button" class="est-cta" data-act="next"' + (S.zones.length ? "" : " disabled") + ">Continue</button>";
  }

  // ---------- 2. damage type ----------
  function seg(name, label, val) {
    return '<div class="est-q"><span id="q-' + name + '">' + label + '</span><div class="est-seg" role="group" aria-labelledby="q-' + name + '">' +
      '<button type="button" data-act="seg" data-k="' + name + '" data-v="1" aria-pressed="' + (val === true) + '">Yes</button>' +
      '<button type="button" data-act="seg" data-k="' + name + '" data-v="0" aria-pressed="' + (val === false) + '">No</button></div></div>';
  }
  function screenSeverity() {
    var cards = DAMAGE.map(function (d) {
      var on = S.damage === d.id;
      return '<button type="button" class="est-dmg' + (on ? " is-on" : "") + '" data-act="damage" data-v="' + d.id + '" aria-pressed="' + on + '">' + ART[d.id] +
        '<span class="est-dmg-label">' + d.label + "</span>" + (on ? '<span class="est-dmg-check">' + ICON.check + "</span>" : "") + "</button>";
    }).join("");
    return progress(2, true) +
      '<h1 class="est-h1">How bad is it?</h1>' +
      '<div class="est-dmg-grid">' + cards + "</div>" +
      seg("airbags", "Airbags deployed?", S.airbags) + seg("drivable", "Still drivable?", S.drivable) +
      '<button type="button" class="est-cta" data-act="next"' + (S.damage ? "" : " disabled") + ">Continue</button>";
  }

  // ---------- 3. vehicle ----------
  function combo(id, label, value, placeholder, disabled) {
    return '<div class="est-field est-combo" data-combo="' + id + '"><label for="c-' + id + '">' + label + "</label>" +
      '<input id="c-' + id + '" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="l-' + id + '" autocomplete="off" value="' + esc(value) + '" placeholder="' + placeholder + '"' + (disabled ? " disabled" : "") + ">" +
      '<ul id="l-' + id + '" role="listbox" hidden></ul></div>';
  }
  function vehicleReady() { return S.year && S.make && S.model.trim() && /^\d{5}$/.test(S.zip); }
  function screenVehicle() {
    var yrs = VEH.years().map(function (y) { return '<option' + (y === S.year ? " selected" : "") + ">" + y + "</option>"; }).join("");
    var modelHint = S.modelsState === "loading" ? "Loading models…" : S.modelsState === "failed" ? "Type your model" : "Search model";
    return progress(3, true) +
      '<h1 class="est-h1">What are you driving?</h1>' +
      '<div class="est-fields">' +
        '<div class="est-field"><label for="c-year">Year</label><select id="c-year" data-act="year"><option value="">Select year</option>' + yrs + "</select></div>" +
        combo("make", "Make", S.make, "Search make", !S.year) +
        combo("model", "Model", S.model, modelHint, !S.make) +
        '<div class="est-field"><label for="c-zip">ZIP code</label><input id="c-zip" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="postal-code" placeholder="e.g. 33432" value="' + esc(S.zip) + '" data-act="zip"></div>' +
      "</div>" +
      '<p class="est-note">We use your ZIP code to apply local labor rates. It isn’t shared.</p>' +
      '<button type="button" class="est-cta" data-act="calc"' + (vehicleReady() ? "" : " disabled") + ">See my estimate</button>";
  }

  function syncVehicleCta() {
    var b = root.querySelector('[data-act="calc"]');
    if (b) b.disabled = !vehicleReady();
  }

  function loadModels() {
    S.models = null;
    if (!S.make || !S.year) return;
    S.modelsState = "loading";
    var want = S.make + S.year;
    var input = document.getElementById("c-model");
    if (input) input.placeholder = "Loading models…";
    VEH.fetchModels(S.make, S.year).then(function (list) {
      if (want !== S.make + S.year) return;
      S.models = list;
      S.modelsState = list ? "ready" : "failed";
      var inp = document.getElementById("c-model");
      if (inp) { inp.disabled = false; inp.placeholder = list ? "Search model" : "Type your model"; }
    });
  }

  function bindCombos() {
    setupCombo("make", function () { return VEH.MAKES; }, function (v) {
      if (v !== S.make) { S.make = v; S.model = ""; var m = document.getElementById("c-model"); if (m) { m.value = ""; m.disabled = !v; } loadModels(); }
      syncVehicleCta();
    }, true);
    setupCombo("model", function () { return S.models || []; }, function (v) { S.model = v; syncVehicleCta(); }, false);
  }

  function setupCombo(id, source, commit, strict) {
    var box = root.querySelector('[data-combo="' + id + '"]');
    if (!box) return;
    var input = box.querySelector("input"), list = box.querySelector("ul");
    var active = -1, items = [];
    function show(q) {
      var all = source();
      var qq = q.trim().toLowerCase();
      items = all.filter(function (x) { return !qq || x.toLowerCase().indexOf(qq) !== -1; })
        .sort(function (a, b) { return (b.toLowerCase().indexOf(qq) === 0) - (a.toLowerCase().indexOf(qq) === 0); })
        .slice(0, 8);
      active = items.length ? 0 : -1;
      list.innerHTML = items.map(function (x, i) {
        return '<li role="option" id="o-' + id + "-" + i + '" data-i="' + i + '"' + (i === active ? ' aria-selected="true"' : "") + ">" + esc(x) + "</li>";
      }).join("");
      var open = items.length > 0 && document.activeElement === input;
      list.hidden = !open;
      input.setAttribute("aria-expanded", String(open));
      input.setAttribute("aria-activedescendant", active >= 0 ? "o-" + id + "-" + active : "");
    }
    function pick(v) {
      input.value = v;
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      commit(v);
    }
    input.addEventListener("focus", function () { show(input.value === "" ? "" : input.value); });
    input.addEventListener("input", function () {
      show(input.value);
      if (!strict) commit(input.value.trim());
      else if (S[id] && input.value !== S[id]) { commit(""); }
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!items.length) return;
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        Array.prototype.forEach.call(list.children, function (li, i) { li.setAttribute("aria-selected", String(i === active)); });
        input.setAttribute("aria-activedescendant", "o-" + id + "-" + active);
      } else if (e.key === "Enter") {
        if (active >= 0 && !list.hidden) { e.preventDefault(); pick(items[active]); }
      } else if (e.key === "Escape") { list.hidden = true; }
    });
    input.addEventListener("blur", function () {
      setTimeout(function () {
        list.hidden = true;
        input.setAttribute("aria-expanded", "false");
        if (strict) {
          var exact = source().filter(function (x) { return x.toLowerCase() === input.value.trim().toLowerCase(); })[0];
          if (exact) pick(exact);
          else if (input.value.trim() && items.length === 1) pick(items[0]);
        }
      }, 150);
    });
    list.addEventListener("mousedown", function (e) {
      var li = e.target.closest("li");
      if (li) { e.preventDefault(); pick(items[+li.getAttribute("data-i")]); }
    });
  }

  // ---------- 4. calculating ----------
  function vehicleName() { return [S.year, S.make, S.model].filter(Boolean).join(" "); }
  function screenCalculating() {
    var dmg = DAMAGE.filter(function (d) { return d.id === S.damage; })[0];
    var steps = [
      "Matched " + S.zones.length + " damaged area" + (S.zones.length === 1 ? "" : "s"),
      "Damage type: " + (dmg ? dmg.label.toLowerCase() : "not sure"),
      "Priced parts for a " + esc(vehicleName()),
      "Applied labor rates for " + esc(S.zip),
      "Added paint and materials",
    ];
    return progress(4) +
      '<div class="est-calc" role="status" aria-live="polite"><div class="est-spinner" aria-hidden="true"></div>' +
      '<h1 class="est-h1">Calculating your estimate</h1><ul class="est-calc-list">' +
      steps.map(function (s, i) { return '<li style="--d:' + i + '"><span class="est-tick">' + ICON.check + "</span>" + s + "</li>"; }).join("") +
      "</ul></div>";
  }

  // ---------- 5. results ----------
  var EXTRA_TEXT = {
    adas: "Sensor calibration for driver-assist cameras or radar",
    airbags: "Airbag system replacement",
    towing: "Towing",
    rental: "Rental car, per day",
    hidden: "Hidden damage found once the car is taken apart",
  };
  function factorText(f) {
    var make = esc(S.make);
    return {
      unsure_damage: "You weren’t sure about the damage, so the range covers both a repair and a replacement.",
      many_areas: "Several areas are damaged, which widens the range.",
      major_damage: "Deployed airbags or a car that can’t be driven can mean structural damage. Insurers sometimes decide a car like this is a total loss.",
      vehicle_unknown: "Without the exact vehicle, parts prices are less certain.",
      tier_premium: "Parts for " + make + " vehicles usually cost more than average.",
      tier_luxury: "Parts for " + make + " vehicles usually cost well above average.",
      tier_economy: "Parts for " + make + " vehicles usually cost less than average.",
      replacement_parts: "Cracked or broken parts are usually replaced rather than repaired.",
    }[f] || "";
  }

  function screenResults() {
    var r = result;
    var mid = function (x) { return (x[0] + x[1]) / 2; };
    var segs = [["parts", "#3ccf91"], ["labor", "#7cc4f2"], ["paint", "#b79cf2"]];
    var sum = segs.reduce(function (a, s) { return a + mid(r[s[0]]); }, 0) || 1;
    var bar = segs.map(function (s) { var w = mid(r[s[0]]) / sum * 100; return w > 0 ? '<span style="width:' + w + "%;background:" + s[1] + '"></span>' : ""; }).join("");
    var conf = { high: 3, medium: 2, low: 1 }[r.confidence];
    var sample = r.status !== "sourced";
    var leadsOn = window.C2C_LEADS && (window.C2C_LEADS.available("body_shop").length || window.C2C_LEADS.preview);
    var tradeOn = window.C2C_LEADS && (window.C2C_LEADS.available("trade_in").length || window.C2C_LEADS.preview);
    var mapsUrl = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("auto body shop near " + S.zip);
    var factors = r.factors.map(factorText).filter(Boolean);
    factors.push("Hidden damage behind panels is common and is only found once a shop takes the car apart.");
    var extras = r.extras.map(function (x) {
      return "<li><span>" + EXTRA_TEXT[x.id] + "</span><b>" + (x.range ? range(x.range) : "Varies") + "</b></li>";
    }).join("");
    return progress(4) +
      '<h1 class="est-h1">Your repair estimate</h1><p class="est-sub">' + esc(vehicleName()) + " • " + esc(S.zip) + "</p>" +
      '<div class="est-hero"><div class="est-range">' + range(r.total) + "</div>" +
        '<div class="est-range-label">Illustrative range' + (sample ? ' <span class="est-sample">Sample data</span>' : "") + "</div>" +
        '<div class="est-tri" aria-hidden="true">' + bar + "</div></div>" +
      '<ul class="est-break">' +
        '<li><span class="est-ic est-ic--g">' + ICON.gear + "</span><span>Parts" + (r.parts[1] === 0 ? "<small>Repaired, not replaced</small>" : "") + "</span><b>" + (r.parts[1] === 0 ? "Usually none" : range(r.parts)) + "</b></li>" +
        '<li><span class="est-ic est-ic--b">' + ICON.wrench + "</span><span>Labor <small>" + r.laborHours[0] + "–" + r.laborHours[1] + " hrs</small></span><b>" + range(r.labor) + "</b></li>" +
        '<li><span class="est-ic est-ic--p">' + ICON.spray + "</span><span>Paint &amp; materials</span><b>" + range(r.paint) + "</b></li>" +
      "</ul>" +
      '<p class="est-hint">' + ICON.info + "Hidden damage may change the price.</p>" +
      '<div class="est-conf"><span>Estimate confidence</span><span class="est-meter" aria-hidden="true"><i class="' + (conf >= 1 ? "on" : "") + '"></i><i class="' + (conf >= 2 ? "on" : "") + '"></i><i class="' + (conf >= 3 ? "on" : "") + '"></i></span><b>' + r.confidence.charAt(0).toUpperCase() + r.confidence.slice(1) + "</b></div>" +
      '<a class="est-cta est-cta--link" href="' + mapsUrl + '" target="_blank" rel="noopener" data-act="shops">' + ICON.pin + "Find nearby body shops</a>" +
      (leadsOn ? '<button type="button" class="est-cta est-cta--ghost" data-act="lead" data-cat="body_shop">Get quotes from local shops</button>' : "") +
      (tradeOn ? '<button type="button" class="est-cta est-cta--ghost" data-act="lead" data-cat="trade_in">Explore trade-in options</button>' : "") +
      (leadsOn || tradeOn ? '<p class="est-trust">' + ICON.shield + "You choose who contacts you.</p>" : "") +
      '<details class="est-more"><summary>What could add to the cost</summary><ul class="est-extras">' + extras + "</ul></details>" +
      '<details class="est-more"><summary>What affects this estimate</summary><ul class="est-factors">' + factors.map(function (f) { return "<li>" + f + "</li>"; }).join("") + "</ul></details>" +
      '<div class="est-actions"><button type="button" class="est-link" data-act="share">' + ICON.share + 'Save or share</button><button type="button" class="est-link" data-act="restart">Start over</button></div>' +
      '<p class="est-toast" role="status" aria-live="polite"></p>' +
      '<p class="est-disclaimer">This is an estimate, not a repair quote or an insurance appraisal. Actual costs depend on an in-person inspection.' +
      (sample ? " <strong>Preview: these figures use sample rates, not real repair-cost data.</strong>" : "") + "</p>";
  }

  // ---------- state in the URL (save / share) ----------
  function encodeState() {
    var o = { z: S.zones, d: S.damage, a: S.airbags ? 1 : 0, r: S.drivable ? 1 : 0, y: S.year, mk: S.make, md: S.model, zip: S.zip };
    return "e=" + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, "");
  }
  function decodeState(h) {
    var m = /(?:^|[#&])e=([A-Za-z0-9+/]+)/.exec(h);
    if (!m) return false;
    try {
      var o = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      S.zones = (o.z || []).filter(function (z) { return CAR.ZONES[z]; });
      S.damage = ["scratch", "dent", "crack", "unsure"].indexOf(o.d) !== -1 ? o.d : "unsure";
      S.airbags = !!o.a; S.drivable = !!o.r;
      S.year = String(o.y || ""); S.make = String(o.mk || "").slice(0, 40); S.model = String(o.md || "").slice(0, 60); S.zip = /^\d{5}$/.test(o.zip) ? o.zip : "";
      return S.zones.length > 0 && !!S.zip;
    } catch (e) { return false; }
  }

  function compute() {
    result = ENGINE.estimate({ zones: S.zones, damage: S.damage, airbags: S.airbags, drivable: S.drivable, vehicle: { year: S.year, make: S.make, model: S.model }, zip: S.zip }, PRICING);
    return result;
  }

  function showResults(shared) {
    compute();
    S.step = 4;
    render("fwd");
    try { history.replaceState(null, "", location.pathname + location.search + "#" + encodeState()); } catch (e) {}
    track("estimator_result_view", { confidence: result.confidence, zone_count: S.zones.length, damage: S.damage, airbags: S.airbags, drivable: S.drivable, tier: result.tier, pricing_status: result.status, shared: !!shared });
  }

  function calculate() {
    track("estimator_step_complete", { step: "vehicle" });
    go(3);
    compute(); // the work happens now; the list paces its display
    setTimeout(function () { showResults(false); }, reduceMotion ? 300 : 2300);
  }

  // ---------- events ----------
  function toggleZone(id) {
    if (!S.started) { S.started = true; track("estimator_start", {}); }
    var i = S.zones.indexOf(id);
    if (i === -1) S.zones.push(id); else S.zones.splice(i, 1);
    var hadFocus = document.activeElement && document.activeElement.getAttribute("data-zone") === id && document.activeElement.classList.contains("est-hot");
    render();
    if (hadFocus) { var b = root.querySelector('.est-hot[data-zone="' + id + '"]'); if (b) b.focus(); }
  }

  root.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act],[data-zone]");
    if (!t || !root.contains(t)) return;
    var act = t.getAttribute("data-act");
    if (!act && t.hasAttribute("data-zone")) return toggleZone(t.getAttribute("data-zone"));
    switch (act) {
      case "rot":
        S.view = (S.view + +t.getAttribute("data-d") + CAR.VIEWS.length) % CAR.VIEWS.length;
        render();
        var r = root.querySelector('[data-act="rot"][data-d="' + t.getAttribute("data-d") + '"]');
        if (r) r.focus();
        break;
      case "next":
        track("estimator_step_complete", { step: S.step === 0 ? "damage" : "severity" });
        go(S.step + 1);
        break;
      case "back": go(S.step - 1); break;
      case "damage": S.damage = t.getAttribute("data-v"); render(); break;
      case "seg": S[t.getAttribute("data-k")] = t.getAttribute("data-v") === "1"; render(); break;
      case "rm-photo":
        var p = S.photos.splice(+t.getAttribute("data-i"), 1)[0];
        if (p) URL.revokeObjectURL(p.url);
        render();
        break;
      case "calc": if (vehicleReady()) calculate(); break;
      case "shops": track("estimator_shops_click", {}); break;
      case "lead":
        var cat = t.getAttribute("data-cat");
        window.C2C_LEADS.open({
          category: cat, source: "repair-estimator", zip: S.zip,
          title: cat === "trade_in" ? "Trade-in offers" : "Quotes from local body shops",
          context: { vehicle: vehicleName(), zones: S.zones, damage: S.damage, airbags: S.airbags, drivable: S.drivable, estimate: result && result.total, pricing: result && result.configVersion },
        });
        break;
      case "share": share(); break;
      case "restart":
        track("estimator_restart", {});
        S.zones = []; S.damage = null; S.airbags = false; S.drivable = true; S.view = 0;
        S.photos.forEach(function (ph) { URL.revokeObjectURL(ph.url); }); S.photos = [];
        try { history.replaceState(null, "", location.pathname + location.search); } catch (e2) {}
        go(0);
        break;
    }
  });

  root.addEventListener("change", function (e) {
    var t = e.target;
    var act = t.getAttribute("data-act");
    if (act === "photos") {
      Array.prototype.slice.call(t.files || [], 0, 6 - S.photos.length).forEach(function (f) {
        if (/^image\//.test(f.type)) S.photos.push({ url: URL.createObjectURL(f) });
      });
      render();
    } else if (act === "year") {
      S.year = t.value;
      var mk = document.getElementById("c-make");
      if (mk) mk.disabled = !S.year;
      loadModels();
      syncVehicleCta();
    }
  });
  root.addEventListener("input", function (e) {
    if (e.target.getAttribute("data-act") === "zip") {
      e.target.value = e.target.value.replace(/\D/g, "").slice(0, 5);
      S.zip = e.target.value;
      syncVehicleCta();
    }
  });

  function toast(msg) {
    var el = root.querySelector(".est-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-on");
    setTimeout(function () { el.classList.remove("is-on"); }, 2600);
  }
  function share() {
    var url = location.href;
    var text = "My repair estimate: " + range(result.total) + " (" + vehicleName() + ")";
    if (navigator.share) {
      navigator.share({ title: "Repair estimate · Crash2Claim", text: text, url: url })
        .then(function () { track("estimator_share", { method: "native" }); }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { toast("Link copied. Open it any time to see this estimate."); track("estimator_share", { method: "copy" }); });
    } else {
      toast("Bookmark this page to keep your estimate.");
    }
  }

  // ---------- start ----------
  if (typeof captureAttribution === "function") captureAttribution();
  track("estimator_view", {});
  if (decodeState(location.hash)) showResults(true);
  else render();
})();
