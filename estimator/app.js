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
 * estimator_start, estimator_vehicle_type, estimator_step_complete,
 * estimator_result_view, estimate_completed, estimator_edit,
 * estimator_share, estimator_restart, estimator_feedback_open/submit.
 * Sponsored options: monetization_section_viewed,
 * offer_category_impression, advertiser_impression, advertiser_click,
 * repair_shop_click / vehicle_buyout_click / auto_insurance_click,
 * advertiser_call_clicked, with {category, advertiser_id,
 * campaign_id, position, vehicle_type, damage_bucket, traffic_source}.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var CAR = window.C2C_CAR, OART = window.C2C_OFFER_ART, PRICING = window.C2C_PRICING, ENGINE = window.C2C_ESTIMATE, VEH = window.C2C_VEHICLES;
  var root = document.getElementById("est");
  if (!root || !CAR || !PRICING || !ENGINE || !VEH) return;
  var track = function (e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p || {}); };
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var S = {
    step: 0, vtype: "sedan", view: 0, zones: [], photos: [], damage: null, airbags: false, drivable: true,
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
    clock: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    out: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>',
    phone: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  };

  // Damage-type example images: rendered close-ups of a painted panel
  // (images/estimator/damage-*.jpg, generated for Crash2Claim; no stock photos).
  function art(id) {
    return '<img class="est-dmg-art" src="/images/estimator/damage-' + id + '.jpg?v=20261214-2" alt="" width="600" height="450" decoding="async">';
  }
  var ART = { scratch: art("scratch"), dent: art("dent"), crack: art("crack"), unsure: art("unsure") };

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
    root.classList.toggle("is-results", S.step === 4);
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
  function views() { return CAR.viewsFor(S.vtype); }
  function typeSelector() {
    return '<div class="est-types" role="radiogroup" aria-label="Vehicle type">' + CAR.TYPE_IDS.map(function (t) {
      var on = S.vtype === t;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="est-type' + (on ? " is-on" : "") + '" data-act="vtype" data-v="' + t + '">' + CAR.ICONS[t] + "<span>" + esc(CAR.TYPES[t].label) + "</span></button>";
    }).join("") + "</div>";
  }
  function setType(t) {
    if (!CAR.TYPES[t] || t === S.vtype) return;
    var was = S.vtype;
    S.vtype = t; S.view = 0;
    S.zones = S.zones.filter(function (z) { return CAR.TYPES[t].zones.indexOf(z) !== -1; });
    if ((was === "motorcycle") !== (t === "motorcycle")) { S.make = ""; S.model = ""; S.models = null; }
    if (t === "motorcycle") S.airbags = false;
    track("estimator_vehicle_type", { vehicle_type: t });
    render();
    var b = root.querySelector('[data-act="vtype"][data-v="' + t + '"]');
    if (b) b.focus();
  }
  function screenDamage() {
    var view = views()[S.view] || views()[0];
    var hs = view.art.hotspots;
    var spots = Object.keys(hs).map(function (id) {
      var on = S.zones.indexOf(id) !== -1;
      return '<button type="button" class="est-hot' + (on ? " is-on" : "") + '" data-zone="' + id + '" aria-pressed="' + on + '" aria-label="' + esc(CAR.ZONES[id]) + '" style="left:' + (hs[id][0] / CAR.W * 100) + "%;top:" + (hs[id][1] / CAR.H * 100) + '%">' + (on ? ICON.check : ICON.plus) + "</button>";
    }).join("");
    var chips = S.zones.map(function (id) {
      return '<button type="button" class="est-chip" data-zone="' + id + '" aria-label="Remove ' + esc(CAR.ZONES[id]) + '">' + esc(CAR.ZONES[id]) + ICON.x + "</button>";
    }).join("");
    var thumbs = S.photos.map(function (p, i) {
      return '<div class="est-thumb"><img src="' + p.url + '" alt="Damage photo ' + (i + 1) + '"><button type="button" data-act="rm-photo" data-i="' + i + '" aria-label="Remove photo ' + (i + 1) + '">' + ICON.x + "</button></div>";
    }).join("");
    return progress(1) +
      '<h1 class="est-h1">Where’s the damage?</h1><p class="est-sub">Choose your vehicle, then tap all areas that apply.</p>' +
      typeSelector() +
      '<div class="est-stage"><div class="est-car est-car--' + S.vtype + '">' + CAR.svg(view, S.zones) + spots + "</div>" +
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
      (S.vtype === "motorcycle" ? "" : seg("airbags", "Airbags deployed?", S.airbags)) + seg("drivable", S.vtype === "motorcycle" ? "Still rideable?" : "Still drivable?", S.drivable) +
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
      '<p class="est-note">We use your ZIP code for regional pricing. It isn’t shared.</p>' +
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
    VEH.fetchModels(S.make, S.year, S.vtype).then(function (list) {
      if (want !== S.make + S.year) return;
      S.models = list;
      S.modelsState = list ? "ready" : "failed";
      var inp = document.getElementById("c-model");
      if (inp) { inp.disabled = false; inp.placeholder = list ? "Search model" : "Type your model"; }
    });
  }

  function bindCombos() {
    setupCombo("make", function () { return VEH.makesFor(S.vtype); }, function (v) {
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
      "Looked up repair costs for a " + esc(vehicleName()),
      "Applied published repair costs",
      "Added labor, paint and repair time",
    ];
    return progress(4) +
      '<div class="est-calc" role="status" aria-live="polite"><div class="est-spinner" aria-hidden="true"></div>' +
      '<h1 class="est-h1">Calculating your estimate</h1><ul class="est-calc-list">' +
      steps.map(function (s, i) { return '<li style="--d:' + i + '"><span class="est-tick">' + ICON.check + "</span>" + s + "</li>"; }).join("") +
      "</ul></div>";
  }

  // ---------- 5. results ----------
  var EXTRA_TEXT = {
    calibration: ["Sensor or camera recalibration, if your car has them in this area", null],
    airbags: ["Airbag replacement", "Priced by a shop"],
    towing: ["Towing", "Varies"],
    rental: ["Rental car while it’s repaired", "Check your policy"],
    hidden: ["Hidden damage found once the car is taken apart", "Varies"],
  };
  function zoneName(id) { return esc(CAR.ZONES[id] || id); }
  function factorText(f) {
    var make = esc(S.make);
    return {
      unsure_damage: "You weren’t sure about the damage, so the range runs from a simple repair to a replacement.",
      many_areas: "Several areas are damaged, which widens the range.",
      major_damage: "Deployed airbags or a car that can’t be driven can mean structural damage that this range doesn’t include. Insurers sometimes decide a car like this is a total loss.",
      vehicle_unknown: "Without the exact vehicle, parts prices are less certain.",
      tier_premium: "These figures are for mainstream cars. Parts and repairs for " + make + " vehicles usually cost more.",
      tier_luxury: "These figures are for mainstream cars. Parts and repairs for " + make + " vehicles usually cost well above them.",
      unpriced_areas: "Some areas need an in-person inspection and aren’t included in the total.",
      proxy_prices: "One area is priced from a similar part because we haven’t verified a source for it yet.",
      replacement_unpriced: "If a damaged panel has to be replaced rather than repaired, that cost isn’t included.",
      replacement_parts: "Cracked or broken parts are usually replaced rather than repaired.",
      national_rates: "Labor is based on national averages. Shop rates in your area may be higher or lower.",
      regional_labor: "Labor is adjusted for typical wages in your state.",
    }[f] || "";
  }
  function days(d) {
    if (!d) return "";
    var f = function (x) { return x === 0.5 ? "½" : String(x).replace(".5", "½"); };
    if (d[1] <= 0.5) return "Same day";
    if (d[1] <= 1) return "About a day";
    return f(d[0]) + "–" + f(d[1]) + " days";
  }

  var LINES = [
    ["parts", "Parts", "g", "gear", "#3ccf91"],
    ["labor", "Labor", "b", "wrench", "#7cc4f2"],
    ["paint", "Paint &amp; materials", "p", "spray", "#b79cf2"],
    ["combined", "Repair, all in", "t", "wrench", "#7fd3cf"],
  ];

  function screenResults() {
    var r = result;
    var mid = function (x) { return (x[0] + x[1]) / 2; };
    var present = LINES.filter(function (l) { return r.lines[l[0]]; });
    var sum = present.reduce(function (a, l) { return a + mid(r.lines[l[0]]); }, 0) || 1;
    var bar = present.map(function (l) { return '<span style="width:' + (mid(r.lines[l[0]]) / sum * 100) + "%;background:" + l[4] + '"></span>'; }).join("");
    var conf = { high: 3, medium: 2, low: 1 }[r.confidence];
    var beta = r.status !== "calibrated";
    var hasTotal = r.total[1] > 0;
    var factors = r.factors.map(factorText).filter(Boolean);
    r.notes.forEach(function (n) { factors.push(esc(n)); });
    r.proxies.forEach(function (p) { factors.push(zoneName(p.zone) + ": " + esc(p.note)); });
    var extras = r.extras.map(function (x) {
      var t = EXTRA_TEXT[x.id];
      return "<li><span>" + t[0] + "</span><b>" + (x.range ? range(x.range) : t[1]) + "</b></li>";
    }).join("");
    var rows = present.map(function (l) {
      var sub = l[0] === "combined" ? "<small>Sources give one figure</small>" : "";
      return '<li><span class="est-ic est-ic--' + l[2] + '">' + ICON[l[3]] + "</span><span>" + l[1] + sub + "</span><b>" + range(r.lines[l[0]]) + "</b></li>";
    });
    if (!r.lines.parts && !r.lines.combined && hasTotal) rows.unshift('<li><span class="est-ic est-ic--g">' + ICON.gear + "</span><span>Parts<small>Repaired, not replaced</small></span><b>Usually none</b></li>");
    if (r.days) rows.push('<li><span class="est-ic est-ic--o">' + ICON.clock + "</span><span>Time in the shop<small>Parts delivery and insurance approval can add time</small></span><b>" + days(r.days) + "</b></li>");
    var unpriced = r.unpriced.length ? '<p class="est-unpriced">' + ICON.info + "<span><b>Not included:</b> " + r.unpriced.map(function (u) { return zoneName(u.zone); }).join(", ") + ". " + (r.unpriced[0].note ? esc(r.unpriced[0].note) : "Needs an in-person inspection.") + "</span></p>" : "";
    var sources = r.sources.map(function (s) {
      return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a> <span>" + esc(s.publisher) + " · " + esc(s.date) + "</span></li>";
    }).join("");
    var side = CAR.viewsFor(S.vtype).filter(function (v) { return v.id === "left"; })[0];
    return '<div class="est-rtop"><span class="est-rtitle">Your estimate</span><button type="button" class="est-link est-edit" data-act="edit">Edit estimate</button></div>' +
      '<section class="est-sum">' +
        '<div class="est-sum-main">' +
          '<p class="est-sum-veh"><b>' + esc(vehicleName()) + '</b><span aria-hidden="true">•</span><b>' + esc(S.zip) + "</b></p>" +
          '<p class="est-range-label">' + (r.region.regional ? "Regional estimate" : "National estimate") + (beta ? " · Beta" : "") + "</p>" +
          '<h1 class="est-sum-h">Estimated repair cost</h1>' +
          '<div class="est-range">' + (hasTotal ? range(r.total) : "Inspection needed") + "</div>" +
          '<details class="est-bd"' + (hasTotal ? "" : " open") + '><summary>View breakdown' + ICON.chev + "</summary>" +
            (hasTotal ? '<div class="est-tri" aria-hidden="true">' + bar + "</div>" : "") +
            (rows.length ? '<ul class="est-break">' + rows.join("") + "</ul>" : "") +
            unpriced +
            '<p class="est-hint">' + ICON.info + "Hidden damage may change the price.</p>" +
            '<div class="est-conf"><span>Estimate confidence</span><span class="est-meter" aria-hidden="true"><i class="' + (conf >= 1 ? "on" : "") + '"></i><i class="' + (conf >= 2 ? "on" : "") + '"></i><i class="' + (conf >= 3 ? "on" : "") + '"></i></span><b>' + r.confidence.charAt(0).toUpperCase() + r.confidence.slice(1) + "</b></div>" +
          "</details>" +
        "</div>" +
        (side ? '<div class="est-sum-art" aria-hidden="true">' + CAR.svg(side, S.zones) + "</div>" : "") +
      "</section>" +
      '<section class="est-offers" aria-labelledby="est-offers-h" hidden></section>' +
      feedbackCard() +
      '<details class="est-more"><summary>What could add to the cost</summary><ul class="est-extras">' + extras + "</ul></details>" +
      '<details class="est-more"><summary>What affects this estimate</summary><ul class="est-factors">' + factors.map(function (f) { return "<li>" + f + "</li>"; }).join("") + "</ul></details>" +
      '<details class="est-more est-method"><summary>How we calculate this</summary>' +
        "<p>Each damaged area uses published repair-cost ranges for that part and type of damage. Labor rates come from national industry surveys of body-shop rates" + (r.region.regional ? ", adjusted with state wage data" : "") + ". We add the areas together and round to the nearest $50. These ranges aren’t yet checked against real repair invoices; quotes people share with us will be used to do that.</p>" +
        (sources ? "<p><b>Sources used for this estimate</b></p><ul class=\"est-sources\">" + sources + "</ul>" : "") +
        '<p class="est-ver">Pricing data version ' + esc(r.configVersion) + "</p></details>" +
      '<div class="est-actions"><button type="button" class="est-link" data-act="share">' + ICON.share + 'Save or share</button><button type="button" class="est-link" data-act="restart">Start over</button></div>' +
      '<p class="est-toast" role="status" aria-live="polite"></p>' +
      '<p class="est-disclaimer">This is an estimate, not a repair quote or an insurance appraisal. Actual costs depend on an in-person inspection.' +
      (beta ? " <strong>Beta: ranges come from published cost guides and industry surveys and haven’t yet been checked against real invoices.</strong>" : "") + "</p>";
  }

  // ---------- sponsored options (advertisers come from the server) ----------
  // Which advertisers show, and their tracked links, are decided by
  // netlify/functions/offers.js; this only draws the cards and counts
  // views and clicks (no personal data).
  var OFFERS = { endpoint: "/.netlify/functions/offers", data: null, seen: {}, observer: null };
  var OFFER_TEXT = {
    repair: { title: "Repair your car", event: "repair_shop_click" },
    buyout: { title: "Sell your damaged car", event: "vehicle_buyout_click" },
    insurance: { title: "Compare auto insurance", event: "auto_insurance_click", sub: "Future coverage" },
  };
  function trafficSource() {
    var a = typeof getAttribution === "function" ? (getAttribution() || {}) : {};
    return String(a.utm_source || "direct").slice(0, 40);
  }
  function estimateMid() { return result && result.total[1] > 0 ? Math.round((result.total[0] + result.total[1]) / 2) : null; }
  function offerProps(cat, ad, pos) {
    return {
      category: cat, advertiser_id: ad ? ad.id : undefined, campaign_id: ad ? ad.campaignId : undefined, position: pos,
      vehicle_type: S.vtype, damage_bucket: OFFERS.data ? OFFERS.data.bucket : undefined, traffic_source: trafficSource(),
      sample: ad && ad.demo ? true : undefined,
    };
  }
  function offerCard(c, ad) {
    var t = OFFER_TEXT[c.category];
    var noun = S.vtype === "motorcycle" ? "motorcycle" : "car";
    var title = c.category === "insurance" ? (S.vtype === "motorcycle" ? "Compare insurance" : t.title) : t.title.replace("car", noun);
    var sub = [esc(ad.name)];
    if (ad.location) sub.push(esc(ad.location));
    if (t.sub) sub.push(t.sub);
    var points = (ad.sellingPoints || []).slice(0, 3).map(function (p) { return "<li>" + ICON.check + esc(p) + "</li>"; }).join("");
    var rating = ad.rating ? '<p class="est-offer-rating"><span aria-hidden="true">★</span> ' + esc(ad.rating.value) + (ad.rating.count ? " (" + esc(ad.rating.count) + " " + esc(ad.rating.source) + " reviews)" : " on " + esc(ad.rating.source)) + "</p>" : "";
    var art = ad.logo ? '<img src="' + esc(ad.logo) + '" alt="' + esc(ad.name) + ' logo" loading="lazy">' : (OART ? OART.ART[c.category] : "");
    var attrs = ' data-cat="' + c.category + '" data-adv="' + esc(ad.id) + '" data-pos="' + c.position + '"';
    var href = ad.clickUrl ? ad.clickUrl + (ad.clickUrl.indexOf("?") === -1 ? "?" : "&") + "p=" + c.position + "&src=" + encodeURIComponent(trafficSource()) : "";
    var cta = href
      ? '<a class="est-offer-cta" href="' + esc(href) + '" target="_blank" rel="sponsored noopener" data-act="offer"' + attrs + ">" + esc(ad.ctaText) + ICON.out + "</a>"
      : '<button type="button" class="est-offer-cta" data-act="offer"' + attrs + ">" + esc(ad.ctaText) + ICON.out + "</button>";
    var call = ad.phone ? '<a class="est-offer-call" href="tel:' + esc(ad.phone.tel) + '" data-act="offer-call"' + attrs + ">" + ICON.phone + "Call " + esc(ad.phone.display) + "</a>" : "";
    return '<article class="est-offer est-offer--' + c.category + '"' + attrs + ">" +
      '<div class="est-offer-art" aria-hidden="' + (ad.logo ? "false" : "true") + '">' + art + "</div>" +
      '<div class="est-offer-body"><h3 class="est-offer-title">' + title + '</h3><p class="est-offer-sub">' + sub.join(" · ") + "</p>" +
        (ad.description ? '<p class="est-offer-desc">' + esc(ad.description) + "</p>" : "") +
        (points ? '<ul class="est-offer-points">' + points + "</ul>" : "") + rating +
        '<span class="est-offer-tag">' + (ad.demo ? "Sample advertiser" : "Sponsored") + "</span></div>" +
      '<div class="est-offer-actions">' + cta + call + '<p class="est-offer-note" role="status"></p></div>' +
      "</article>";
  }
  function renderOffers() {
    var box = root.querySelector(".est-offers");
    var d = OFFERS.data;
    if (!box || !d || !d.categories || !d.categories.length) return;
    box.innerHTML =
      '<div class="est-offers-head"><h2 id="est-offers-h">Explore your options</h2>' +
        '<details class="est-spons"><summary>Sponsored offers' + ICON.chev + "</summary>" +
        "<p>Crash2Claim may be paid when you visit or call these companies. They don’t change your estimate. A new insurance policy won’t cover an accident that has already happened.</p></details></div>" +
      '<div class="est-offer-list">' + d.categories.map(function (c) { return offerCard(c, c.advertisers[0]); }).join("") + "</div>" +
      (d.demo ? '<p class="est-offers-foot">Preview only · Sample advertisers</p>' : "");
    box.hidden = false;
    observeOffers(box);
  }
  function observeOffers(box) {
    var once = function (key, fn) { if (!OFFERS.seen[key]) { OFFERS.seen[key] = true; fn(); } };
    var onView = function (el) {
      if (el === box) {
        once("section", function () { track("monetization_section_viewed", { categories: OFFERS.data.categories.map(function (c) { return c.category; }).join(","), vehicle_type: S.vtype, damage_bucket: OFFERS.data.bucket, traffic_source: trafficSource() }); });
        return;
      }
      var cat = el.getAttribute("data-cat"), pos = +el.getAttribute("data-pos");
      var c = OFFERS.data.categories.filter(function (x) { return x.category === cat; })[0];
      if (!c) return;
      once("cat:" + cat, function () { track("offer_category_impression", offerProps(cat, null, pos)); });
      once("ad:" + c.advertisers[0].id, function () { track("advertiser_impression", offerProps(cat, c.advertisers[0], pos)); });
    };
    var els = [box].concat(Array.prototype.slice.call(box.querySelectorAll(".est-offer")));
    if (!("IntersectionObserver" in window)) { els.forEach(onView); return; }
    if (OFFERS.observer) OFFERS.observer.disconnect();
    OFFERS.observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { onView(e.target); OFFERS.observer.unobserve(e.target); } });
    }, { threshold: 0.5 });
    els.forEach(function (el) { OFFERS.observer.observe(el); });
  }
  function loadOffers() {
    OFFERS.data = null; OFFERS.seen = {};
    var mid = estimateMid();
    var url = OFFERS.endpoint + "?zip=" + encodeURIComponent(S.zip) + "&vt=" + encodeURIComponent(S.vtype) + "&mid=" + (mid == null ? "" : mid);
    var want = encodeState();
    fetch(url, { headers: { Accept: "application/json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (d) { if (!d || S.step !== 4 || encodeState() !== want) return; OFFERS.data = d; renderOffers(); })
      .catch(function () { /* no offers: the section stays hidden */ });
  }
  function offerClick(t, call) {
    var cat = t.getAttribute("data-cat"), pos = +t.getAttribute("data-pos"), id = t.getAttribute("data-adv");
    var c = OFFERS.data && OFFERS.data.categories.filter(function (x) { return x.category === cat; })[0];
    var ad = c && c.advertisers.filter(function (a) { return a.id === id; })[0];
    if (!ad) return;
    var props = offerProps(cat, ad, pos);
    if (call) { track("advertiser_call_clicked", props); return; }
    track("advertiser_click", props);
    track(OFFER_TEXT[cat].event, props);
    if (ad.demo) {
      var note = t.closest(".est-offer").querySelector(".est-offer-note");
      if (note) note.textContent = "Sample advertiser: the tracked link goes here when a real advertiser is live.";
    }
  }

  // ---------- optional: share a real repair quote ----------
  var FB = { endpoint: "/.netlify/functions/estimate-feedback", version: "fb-2026-12-14", state: "closed", opened: 0,
    consent: "Crash2Claim may store this quote amount and my answers, without my name or contact details, to improve repair estimates." };
  function feedbackCard() {
    if (FB.state === "sent") return '<div class="est-fb est-fb--done" role="status">' + ICON.check + "<span>Thanks. Your quote will help make these estimates more accurate.</span></div>";
    var head = '<div class="est-fb"><p class="est-fb-title">Already have a repair quote?</p><p class="est-fb-text">Share the total to help make these estimates more accurate. No name or contact details needed.</p>';
    if (FB.state !== "open") return head + '<button type="button" class="est-link est-fb-open" data-act="fb-open">Share my quote</button></div>';
    var money = function (id, label, req) {
      return '<div class="est-field"><label for="' + id + '">' + label + '</label><div class="est-money"><span aria-hidden="true">$</span><input id="' + id + '" name="' + id + '" inputmode="numeric" autocomplete="off"' + (req ? " required" : "") + "></div></div>";
    };
    return head + '<form class="est-fb-form" data-act="fb-form" novalidate>' +
      money("fb-total", "Quote total", true) +
      '<div class="est-field"><label for="fb-source">Who gave you the quote?</label><select id="fb-source" name="fb-source" required><option value="">Select one</option><option value="independent_shop">Independent body shop</option><option value="dealer">Dealership</option><option value="insurance">Insurance appraiser</option><option value="other">Other</option></select></div>' +
      '<div class="est-field"><label for="fb-replaced">Does it replace any parts?</label><select id="fb-replaced" name="fb-replaced"><option value="unsure">Not sure</option><option value="yes">Yes</option><option value="no">No, repair only</option></select></div>' +
      '<details class="est-fb-split"><summary>Add the breakdown (optional)</summary><div class="est-fields">' + money("fb-parts", "Parts") + money("fb-labor", "Labor") + money("fb-paint", "Paint &amp; materials") + "</div></details>" +
      '<div class="lead-hp" aria-hidden="true"><label>Company <input name="company" tabindex="-1" autocomplete="off"></label></div>' +
      '<label class="est-fb-consent"><input type="checkbox" name="fb-consent" required> <span>' + FB.consent + "</span></label>" +
      '<p class="est-fb-err" role="alert"></p>' +
      '<button type="submit" class="est-cta est-cta--ghost">Send quote</button></form></div>';
  }
  function feedbackSubmit(form) {
    var err = form.querySelector(".est-fb-err");
    var val = function (n) { var el = form.elements[n]; return el ? String(el.value || "").trim() : ""; };
    var num = function (v) { return v === "" ? "" : Number(v.replace(/[$,\s]/g, "")); };
    var total = num(val("fb-total"));
    var fail = function (m) { err.textContent = m; };
    if (!(total >= 50 && total <= 100000)) return fail("Enter the quote total in dollars, between $50 and $100,000.");
    if (!val("fb-source")) return fail("Choose who gave you the quote.");
    if (!form.elements["fb-consent"].checked) return fail("Please tick the box to agree before sending.");
    var split = ["parts", "labor", "paint"].map(function (k) { return num(val("fb-" + k)); });
    if (split.some(function (x) { return x !== "" && !(x >= 0); })) return fail("Breakdown amounts must be numbers.");
    if (split.reduce(function (s, x) { return s + (x || 0); }, 0) > total * 1.05) return fail("The breakdown adds up to more than the total.");
    var attr = typeof getAttribution === "function" ? (getAttribution() || {}) : {};
    var payload = {
      quoteTotal: total, parts: split[0], labor: split[1], paint: split[2],
      quoteSource: val("fb-source"), replaced: val("fb-replaced") || "unsure",
      consent: true, consentVersion: FB.version, company: val("company"), elapsedMs: Date.now() - FB.opened,
      estimate: { zones: S.zones, damage: S.damage, airbags: S.airbags, drivable: S.drivable, year: S.year, make: S.make, model: S.model,
        zip3: String(S.zip).slice(0, 3), predictedLow: result.total[0], predictedHigh: result.total[1], confidence: result.confidence, configVersion: result.configVersion },
      attribution: { utm_source: attr.utm_source, utm_medium: attr.utm_medium, utm_campaign: attr.utm_campaign },
    };
    var btn = form.querySelector('[type="submit"]');
    btn.disabled = true; fail("");
    fetch(FB.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (res) { return res.json().catch(function () { return {}; }).then(function (b) { return { ok: res.ok, status: res.status, body: b }; }); })
      .then(function (r) {
        track("estimator_feedback_submit", { result: r.ok ? "ok" : String(r.status), quote_source: payload.quoteSource, has_split: split.some(function (x) { return x !== ""; }) });
        if (r.ok) { FB.state = "sent"; var card = form.closest(".est-fb"); if (card) card.outerHTML = feedbackCard(); return; }
        btn.disabled = false;
        fail(r.status === 503 ? "Quote sharing isn’t switched on yet in this preview. Nothing was sent." : r.status === 429 ? "Too many tries. Please wait a few minutes." : "Something went wrong. Please check the amounts and try again.");
      })
      .catch(function () { btn.disabled = false; fail("We couldn’t connect. Please try again."); });
  }

  // ---------- state in the URL (save / share) ----------
  function encodeState() {
    var o = { t: S.vtype, z: S.zones, d: S.damage, a: S.airbags ? 1 : 0, r: S.drivable ? 1 : 0, y: S.year, mk: S.make, md: S.model, zip: S.zip };
    return "e=" + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, "");
  }
  function decodeState(h) {
    var m = /(?:^|[#&])e=([A-Za-z0-9+/]+)/.exec(h);
    if (!m) return false;
    try {
      var o = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      S.vtype = CAR.TYPES[o.t] ? o.t : "sedan";
      S.zones = (o.z || []).filter(function (z) { return CAR.TYPES[S.vtype].zones.indexOf(z) !== -1; });
      S.damage = ["scratch", "dent", "crack", "unsure"].indexOf(o.d) !== -1 ? o.d : "unsure";
      S.airbags = !!o.a; S.drivable = !!o.r;
      S.year = String(o.y || ""); S.make = String(o.mk || "").slice(0, 40); S.model = String(o.md || "").slice(0, 60); S.zip = /^\d{5}$/.test(o.zip) ? o.zip : "";
      return S.zones.length > 0 && !!S.zip;
    } catch (e) { return false; }
  }

  function compute() {
    result = ENGINE.estimate({ zones: S.zones, damage: S.damage, airbags: S.airbags, drivable: S.drivable, vehicle: { type: S.vtype, year: S.year, make: S.make, model: S.model }, zip: S.zip }, PRICING, { stateForZip: window.C2C_ZIPSTATE && window.C2C_ZIPSTATE.stateForZip });
    return result;
  }

  // Same buckets as the server (netlify/functions/_offers/engine.js).
  function bucketOf(mid) { return mid == null ? "not_priced" : mid < 2000 ? "under_2k" : mid < 5000 ? "2k_5k" : mid < 10000 ? "5k_10k" : "10k_plus"; }

  function showResults(shared) {
    compute();
    S.step = 4;
    render("fwd");
    try { history.replaceState(null, "", location.pathname + location.search + "#" + encodeState()); } catch (e) {}
    track("estimator_result_view", { confidence: result.confidence, zone_count: S.zones.length, damage: S.damage, airbags: S.airbags, drivable: S.drivable, tier: result.tier, pricing_status: result.status, shared: !!shared, vehicle_type: S.vtype });
    if (!shared) track("estimate_completed", { vehicle_type: S.vtype, damage_type: S.damage, zone_count: S.zones.length, damage_bucket: bucketOf(estimateMid()), confidence: result.confidence, pricing_status: result.status, traffic_source: trafficSource() });
    loadOffers();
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
        S.view = (S.view + +t.getAttribute("data-d") + views().length) % views().length;
        render();
        var r = root.querySelector('[data-act="rot"][data-d="' + t.getAttribute("data-d") + '"]');
        if (r) r.focus();
        break;
      case "next":
        track("estimator_step_complete", { step: S.step === 0 ? "damage" : "severity" });
        go(S.step + 1);
        break;
      case "back": go(S.step - 1); break;
      case "vtype": setType(t.getAttribute("data-v")); break;
      case "edit": track("estimator_edit", {}); go(0); break;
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
      case "offer": offerClick(t, false); break;
      case "offer-call": offerClick(t, true); break;
      case "fb-open":
        FB.state = "open"; FB.opened = Date.now();
        var card = t.closest(".est-fb");
        if (card) { card.outerHTML = feedbackCard(); var tot = document.getElementById("fb-total"); if (tot) tot.focus(); }
        track("estimator_feedback_open", {});
        break;
      case "restart":
        track("estimator_restart", {});
        FB.state = "closed";
        S.zones = []; S.damage = null; S.airbags = false; S.drivable = true; S.view = 0; S.vtype = "sedan";
        S.photos.forEach(function (ph) { URL.revokeObjectURL(ph.url); }); S.photos = [];
        try { history.replaceState(null, "", location.pathname + location.search); } catch (e2) {}
        go(0);
        break;
    }
  });

  root.addEventListener("submit", function (e) {
    if (e.target.getAttribute("data-act") === "fb-form") { e.preventDefault(); feedbackSubmit(e.target); }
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
    var fbErr = e.target.closest && e.target.closest(".est-fb-form") && root.querySelector(".est-fb-err");
    if (fbErr) fbErr.textContent = "";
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
