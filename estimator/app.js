/**
 * Damage Repair Estimator — interface
 * -----------------------------------------------------------------
 * Three steps: vehicle -> damage (areas + type) -> estimate, with
 * sponsored options right below the price. Everything runs in the
 * browser: prices come from the sourced pricing engine (C2C_ESTIMATE
 * with C2C_PRICING); no paid APIs, no uploads, no contact details.
 *
 * Tracking (no personal data; ZIP and vehicle model are never sent):
 * estimator_view, estimator_start, estimator_vehicle_type,
 * estimator_step_complete, estimator_result_view, estimate_completed,
 * estimator_edit, estimator_share, estimator_restart,
 * estimator_feedback_open/submit, estimator_offers_zip.
 * Sponsored options: monetization_section_viewed,
 * offer_category_impression, advertiser_impression, advertiser_click,
 * repair_shop_click / vehicle_buyout_click / auto_insurance_click,
 * advertiser_call_clicked, with {category, advertiser_id,
 * campaign_id, position, vehicle_type, damage_bucket, traffic_source}.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var Z = window.C2C_ZONES, PRICING = window.C2C_PRICING, ENGINE = window.C2C_ESTIMATE, VEH = window.C2C_VEHICLES;
  var root = document.getElementById("est");
  if (!root || !Z || !PRICING || !ENGINE || !VEH) return;
  var track = function (e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p || {}); };
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Steps: 0 vehicle, 1 damage, 2 results.
  var S = {
    step: 0, vtype: "", year: "", make: "", model: "", models: null, modelsState: "idle",
    zones: [], damage: "", drivable: null, airbags: null, zip: "", started: false, shared: false, bdOpen: false,
  };
  var result = null;
  // Damage types. "severe" prices every area as a replacement and flags
  // possible structural damage (shown as needing an inspection).
  var DAMAGE = [
    { id: "scratch", label: "Scratches", sub: "Paint or scuffs", price: "scratch" },
    { id: "dent", label: "Dents", sub: "Panel pushed in", price: "dent" },
    { id: "broken", label: "Broken parts", sub: "Cracked, torn or smashed", price: "crack" },
    { id: "severe", label: "Severe impact", sub: "Major collision", price: "crack" },
  ];
  function damageOf(id) { return DAMAGE.filter(function (d) { return d.id === id; })[0]; }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function range(r) { return money(r[0]) + " – " + money(r[1]); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  var ICON = {
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M13.6 2l.5 2.6a8 8 0 0 1 1.9.8l2.2-1.5 2.3 2.3-1.5 2.2c.3.6.6 1.2.8 1.9l2.6.5v3.2l-2.6.5a8 8 0 0 1-.8 1.9l1.5 2.2-2.3 2.3-2.2-1.5a8 8 0 0 1-1.9.8L13.6 22h-3.2l-.5-2.6a8 8 0 0 1-1.9-.8l-2.2 1.5-2.3-2.3 1.5-2.2a8 8 0 0 1-.8-1.9L1.6 13.6v-3.2l2.6-.5c.2-.7.5-1.3.8-1.9L3.5 5.8l2.3-2.3L8 5a8 8 0 0 1 1.9-.8l.5-2.6zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg>',
    wrench: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8a2.8 2.8 0 0 1-4-4l8-8z" transform="translate(-2 -2)"/><path d="M15 4a4.5 4.5 0 0 0 5 5"/></svg>',
    spray: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="9" width="8" height="12" rx="2"/><path d="M7 9V6h4v3M11 4h2M16 5h.01M19 4h.01M19 7h.01M16 8h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/></svg>',
    warn: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    out: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>',
    phone: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    share: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  };

  // ---------- shell ----------
  function progress(n, back) {
    return '<div class="est-progress">' +
      (back ? '<button type="button" class="est-back" data-act="back" aria-label="Back">' + ICON.back + "</button>" : "") +
      '<ol class="est-dots" aria-label="Step ' + n + ' of 3">' + [1, 2, 3].map(function (i) {
        return '<li class="' + (i < n ? "is-done" : i === n ? "is-on" : "") + '"><span>' + (i < n ? ICON.check : i) + "</span>" + ["Vehicle", "Damage", "Estimate"][i - 1] + "</li>";
      }).join("") + "</ol></div>";
  }

  function render(dir) {
    var html = [screenVehicle, screenDamage, screenResults][S.step]();
    root.classList.toggle("is-results", S.step === 2);
    root.innerHTML = '<div class="est-screen' + (dir ? " est-in-" + dir : "") + '">' + html + "</div>";
    if (S.step === 0) bindCombos();
    var h = root.querySelector("h1");
    if (h && dir) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    if (dir) window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.scrollY - 70), behavior: reduceMotion ? "auto" : "smooth" });
  }
  function go(step) { var dir = step >= S.step ? "fwd" : "back"; S.step = step; render(dir); }
  function vehicleName() { return [S.year, S.make, S.model].filter(Boolean).join(" "); }

  // ---------- 1. vehicle ----------
  function combo(id, label, value, placeholder, disabled) {
    return '<div class="est-field est-combo" data-combo="' + id + '"><label for="c-' + id + '">' + label + "</label>" +
      '<input id="c-' + id + '" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="l-' + id + '" autocomplete="off" value="' + esc(value) + '" placeholder="' + placeholder + '"' + (disabled ? " disabled" : "") + ">" +
      '<ul id="l-' + id + '" role="listbox" hidden></ul></div>';
  }
  function vehicleReady() { return S.vtype && S.year && S.make && S.model.trim(); }
  function screenVehicle() {
    var types = '<div class="est-types" role="radiogroup" aria-label="Vehicle type">' + Z.TYPE_IDS.map(function (t) {
      var on = S.vtype === t;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="est-type' + (on ? " is-on" : "") + '" data-act="vtype" data-v="' + t + '">' + Z.ICONS[t] + "<span>" + esc(Z.TYPES[t].label) + "</span>" + (on ? '<i class="est-type-check">' + ICON.check + "</i>" : "") + "</button>";
    }).join("") + "</div>";
    var yrs = VEH.years().map(function (y) { return '<option' + (y === S.year ? " selected" : "") + ">" + y + "</option>"; }).join("");
    var modelHint = S.modelsState === "loading" ? "Loading models…" : S.modelsState === "failed" ? "Type your model" : "Search model";
    return progress(1) +
      '<h1 class="est-h1">What are you driving?</h1>' +
      types +
      '<div class="est-fields' + (S.vtype ? "" : " is-waiting") + '">' +
        '<div class="est-field"><label for="c-year">Year</label><select id="c-year" data-act="year"' + (S.vtype ? "" : " disabled") + '><option value="">Select year</option>' + yrs + "</select></div>" +
        combo("make", "Make", S.make, "Search make", !S.year) +
        combo("model", "Model", S.model, modelHint, !S.make) +
      "</div>" +
      '<p class="est-type-note" role="status"></p>' +
      '<button type="button" class="est-cta" data-act="to-damage"' + (vehicleReady() ? "" : " disabled") + ">Continue</button>" +
      '<p class="est-note est-center">Free · No sign-up · Takes 30 seconds</p>';
  }
  function syncVehicleCta() { var b = root.querySelector('[data-act="to-damage"]'); if (b) b.disabled = !vehicleReady(); }
  function setType(t) {
    if (!Z.TYPES[t] || t === S.vtype) return;
    if (!S.started) { S.started = true; track("estimator_start", {}); }
    var was = S.vtype;
    S.vtype = t;
    if (was && (was === "motorcycle") !== (t === "motorcycle")) { S.make = ""; S.model = ""; S.models = null; }
    else if (S.make && S.year) loadModels();
    S.zones = S.zones.filter(function (z) { return Z.TYPES[t].areas.indexOf(z) !== -1; });
    track("estimator_vehicle_type", { vehicle_type: t });
    render();
    var b = root.querySelector('[data-act="vtype"][data-v="' + t + '"]');
    if (b) b.focus();
  }
  function loadModels() {
    S.models = null;
    if (!S.make || !S.year) return;
    S.modelsState = "loading";
    var want = S.make + S.year + S.vtype;
    var input = document.getElementById("c-model");
    if (input) input.placeholder = "Loading models…";
    VEH.fetchModels(S.make, S.year, S.vtype).then(function (list) {
      if (want !== S.make + S.year + S.vtype) return;
      S.models = list;
      S.modelsState = list ? "ready" : "failed";
      var inp = document.getElementById("c-model");
      if (inp) { inp.disabled = false; inp.placeholder = list ? "Search model" : "Type your model"; }
    });
  }
  function bindCombos() {
    setupCombo("make", function () { return VEH.makesFor(S.vtype || "sedan"); }, function (v) {
      if (v !== S.make) { S.make = v; S.model = ""; var m = document.getElementById("c-model"); if (m) { m.value = ""; m.disabled = !v; } loadModels(); }
      syncVehicleCta();
    }, true);
    setupCombo("model", function () { return S.models || []; }, function (v) { S.model = v; matchModelType(); syncVehicleCta(); }, false);
  }
  // NHTSA lists each model under one body class; when the model chosen
  // belongs to another car type than the one tapped (e.g. Stelvio with
  // "Sedan"), switch to the right type so the estimate and the result
  // header agree with the vehicle.
  function matchModelType() {
    if (S.vtype === "motorcycle" || !VEH.classOf) return;
    var t = VEH.classOf(S.make, S.year, S.model);
    if (!t || t === S.vtype || !Z.TYPES[t]) return;
    track("estimator_vehicle_type_corrected", { from: S.vtype, to: t });
    S.vtype = t;
    S.zones = S.zones.filter(function (z) { return Z.TYPES[t].areas.indexOf(z) !== -1; });
    Array.prototype.forEach.call(root.querySelectorAll('[data-act="vtype"]'), function (b) {
      var on = b.getAttribute("data-v") === t;
      b.setAttribute("aria-checked", String(on));
      b.classList.toggle("is-on", on);
      var mark = b.querySelector(".est-type-check");
      if (on && !mark) b.insertAdjacentHTML("beforeend", '<i class="est-type-check">' + ICON.check + "</i>");
      if (!on && mark) mark.remove();
    });
    var note = root.querySelector(".est-type-note");
    if (note) note.textContent = "Vehicle type set to " + Z.TYPES[t].label + " for the " + S.model + ".";
  }
  function setupCombo(id, source, commit, strict) {
    var box = root.querySelector('[data-combo="' + id + '"]');
    if (!box) return;
    var input = box.querySelector("input"), list = box.querySelector("ul");
    var active = -1, items = [];
    function show(q) {
      var qq = q.trim().toLowerCase();
      items = source().filter(function (x) { return !qq || x.toLowerCase().indexOf(qq) !== -1; })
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
    function pick(v) { input.value = v; list.hidden = true; input.setAttribute("aria-expanded", "false"); commit(v); }
    input.addEventListener("focus", function () { show(input.value); });
    input.addEventListener("input", function () {
      show(input.value);
      if (!strict) commit(input.value.trim());
      else if (S[id] && input.value !== S[id]) commit("");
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

  // ---------- 2. damage ----------
  function damageReady() {
    if (!S.zones.length || !S.damage) return false;
    if (S.damage !== "severe") return true;
    return S.drivable !== null && (S.vtype === "motorcycle" || S.airbags !== null);
  }
  function seg(name, label, val) {
    return '<div class="est-q"><span id="q-' + name + '">' + label + '</span><div class="est-seg" role="group" aria-labelledby="q-' + name + '">' +
      '<button type="button" data-act="seg" data-k="' + name + '" data-v="1" aria-pressed="' + (val === true) + '">Yes</button>' +
      '<button type="button" data-act="seg" data-k="' + name + '" data-v="0" aria-pressed="' + (val === false) + '">No</button></div></div>';
  }
  var DICON = {
    scratch: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 17L17 4M7 20L20 7M4 12l8-8"/></svg>',
    dent: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h5c1.5 0 2 4 4 4s2.5-4 4-4h5M3 15h18"/></svg>',
    broken: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l-2 6 4 2-3 5 2 5M5 6l3 3M19 6l-3 4 3 3"/></svg>',
    severe: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l2.5 6.5L21 7l-4 5.5 4 5-6.5-1L12 22l-2.5-5.5L3 17.5l4-5L3 7l6.5 1.5z"/></svg>',
  };
  function screenDamage() {
    var areas = Z.TYPES[S.vtype].areas.map(function (id) {
      var on = S.zones.indexOf(id) !== -1;
      return '<button type="button" class="est-area' + (on ? " is-on" : "") + '" data-act="area" data-v="' + id + '" aria-pressed="' + on + '">' +
        '<span class="est-area-box">' + (on ? ICON.check : "") + "</span>" + esc(Z.LABELS[id]) + "</button>";
    }).join("");
    var types = DAMAGE.map(function (d) {
      var on = S.damage === d.id;
      return '<button type="button" role="radio" aria-checked="' + on + '" class="est-dtype est-dtype--' + d.id + (on ? " is-on" : "") + '" data-act="dtype" data-v="' + d.id + '">' +
        '<span class="est-dtype-ic" aria-hidden="true">' + DICON[d.id] + "</span><span><b>" + d.label + "</b><small>" + d.sub + "</small></span></button>";
    }).join("");
    var follow = S.damage === "severe"
      ? '<div class="est-follow">' + seg("drivable", S.vtype === "motorcycle" ? "Can it still be ridden?" : "Can it still be driven?", S.drivable) +
          (S.vtype === "motorcycle" ? "" : seg("airbags", "Did the airbags go off?", S.airbags)) + "</div>"
      : "";
    return progress(2, true) +
      '<h1 class="est-h1">Where’s the damage?</h1>' +
      '<p class="est-sub">Tap every area that’s damaged.</p>' +
      '<div class="est-areas" role="group" aria-label="Damaged areas">' + areas + "</div>" +
      '<h2 class="est-h2 est-q-h">What kind of damage?</h2>' +
      '<div class="est-dtypes" role="radiogroup" aria-label="Damage type">' + types + "</div>" +
      follow +
      '<button type="button" class="est-cta" data-act="calc"' + (damageReady() ? "" : " disabled") + ">See my estimate</button>";
  }
  function syncDamageCta() { var b = root.querySelector('[data-act="calc"]'); if (b) b.disabled = !damageReady(); }

  // ---------- 3. results ----------
  var EXTRA_TEXT = {
    calibration: ["Sensor or camera recalibration, if fitted in this area", null],
    airbags: ["Airbag replacement", "Priced by a shop"],
    structural: ["Frame or structural repair", "Needs inspection"],
    towing: ["Towing", "Varies"],
    rental: ["Rental while it’s repaired", "Check your policy"],
    hidden: ["Hidden damage found once it’s taken apart", "Varies"],
  };
  function partName(id) { return esc(Z.LABELS[id] || id); }
  function factorText(f) {
    var make = esc(S.make);
    return {
      unsure_damage: "The range runs from a repair to a replacement.",
      inspection_advised: "A severe impact can damage parts you can’t see from outside.",
      many_areas: "Several areas are damaged, which widens the range.",
      major_damage: "Possible structural damage, deployed airbags or a vehicle that can’t be driven aren’t included in this range. Insurers sometimes declare a vehicle like this a total loss.",
      vehicle_unknown: "Without the exact vehicle, parts prices are less certain.",
      tier_premium: "These figures are for mainstream cars. Parts and repairs for " + make + " vehicles usually cost more.",
      tier_luxury: "These figures are for mainstream cars. Parts and repairs for " + make + " vehicles usually cost well above them.",
      large_vehicle: "Published figures are mostly for cars. SUV and pickup parts often cost more.",
      unpriced_areas: "Some areas need an in-person inspection and aren’t included in the total.",
      proxy_prices: "One part is priced from a similar part because we haven’t verified a source for it yet.",
      replacement_unpriced: "If a damaged panel has to be replaced rather than repaired, that cost isn’t included.",
      replacement_parts: "Cracked or broken parts are usually replaced rather than repaired.",
      national_rates: "Labor is based on national averages. Shop rates near you may be higher or lower.",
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
    ["parts", "Parts", "g", "gear"],
    ["labor", "Labor", "b", "wrench"],
    ["paint", "Paint &amp; materials", "p", "spray"],
    ["combined", "Repair, all in", "t", "wrench"],
  ];
  function itemRow(z) {
    var d = damageOf(S.damage);
    var act = z.unpriced ? "" : z.replace ? "Replace" : z.spansReplacement ? (z.replacementUnpriced ? "Repair (replacing it isn’t priced)" : "Repair or replace") : "Repair";
    var price = z.unpriced ? '<b class="est-insp">Inspection</b>' : "<b>" + range(z.total) + "</b>";
    return '<li><span class="est-item-main"><span class="est-item-name">' + partName(z.zone) + "</span>" +
      "<small>" + (d ? d.label : "") + (act ? " · " + act : "") + "</small></span>" + price + "</li>";
  }
  // "Rear bumper dent", "Broken headlight", "Hood and roof · scratches"
  function damageSummary() {
    var d = damageOf(S.damage), n = S.zones.map(function (z) { return Z.LABELS[z] || z; });
    var lo = function (x) { return x.charAt(0).toLowerCase() + x.slice(1); };
    if (!d || !n.length) return "Damage estimate";
    if (n.length === 1) {
      return d.id === "dent" ? n[0] + " dent" : d.id === "scratch" ? n[0] + " scratches" : d.id === "broken" ? "Broken " + lo(n[0]) : n[0] + " · severe impact";
    }
    return (n.length === 2 ? n[0] + " and " + lo(n[1]) : n.length + " areas") + " · " + lo(d.label);
  }
  function screenResults() {
    var r = result;
    var conf = { high: 3, medium: 2, low: 1 }[r.confidence];
    var beta = r.status !== "calibrated";
    var hasTotal = r.total[1] > 0;
    var factors = r.factors.map(factorText).filter(Boolean);
    r.notes.forEach(function (n) { factors.push(esc(n)); });
    r.proxies.forEach(function (p) { factors.push(partName(p.zone) + ": " + esc(p.note)); });
    var extras = r.extras.map(function (x) {
      var t = EXTRA_TEXT[x.id];
      return t ? "<li><span>" + t[0] + "</span><b>" + (x.range ? range(x.range) : t[1]) + "</b></li>" : "";
    }).join("");
    var present = LINES.filter(function (l) { return r.lines[l[0]]; });
    var rows = present.map(function (l) {
      return '<li><span class="est-ic est-ic--' + l[2] + '">' + ICON[l[3]] + "</span><span>" + l[1] + (l[0] === "combined" ? "<small>Sources give one figure</small>" : "") + "</span><b>" + range(r.lines[l[0]]) + "</b></li>";
    });
    if (r.days) rows.push('<li><span class="est-ic est-ic--o">' + ICON.clock + "</span><span>Time in the shop<small>Parts and approvals can add time</small></span><b>" + days(r.days) + "</b></li>");
    var unpricedNotes = r.unpriced.filter(function (u) { return u.note; }).map(function (u) { return esc(u.note); });
    var inspect = r.major || r.unpriced.length || !hasTotal;
    var inspectBox = inspect
      ? '<div class="est-inspect">' + ICON.warn + "<div><b>" + (r.major ? "Get a professional inspection" : "Some damage needs an in-person look") + "</b><p>" +
          (r.major ? "A severe impact" + (S.airbags ? " with deployed airbags" : "") + (S.drivable === false ? " that left the vehicle undrivable" : "") + " can mean frame or structural damage. A shop needs to inspect it before anyone can price that part of the repair. " : "") +
          (r.unpriced.length ? "Not priced: " + r.unpriced.map(function (u) { return partName(u.zone); }).join(", ") + ". " : "") +
          (unpricedNotes[0] || (r.unpriced.length ? "We don’t have verified prices for these parts, so a shop needs to quote them." : "")) + "</p></div></div>"
      : "";
    var sources = r.sources.map(function (s) {
      return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a> <span>" + esc(s.publisher) + " · " + esc(s.date) + "</span></li>";
    }).join("");
    var detected = r.zones.length;
    var time = !r.days ? "" : r.days[1] <= 0.5 ? "Same-day repair" : days(r.days) + " in the shop";
    var warn = r.major ? "Severe impact: get a professional inspection before relying on this estimate."
      : !hasTotal ? "We don’t have verified prices for this damage yet. A shop needs to inspect it and give you a quote."
      : r.unpriced.length ? "Some areas aren’t priced and need an in-person inspection." : "";
    return '<div class="est-rhead"><h1 class="est-rtitle2">' + esc(vehicleName()) + " · " + esc(damageSummary()) + "</h1>" +
        '<button type="button" class="est-link est-rhead-edit" data-act="edit">Edit</button></div>' +
      '<section class="est-banner" aria-label="Your estimate">' +
        '<div class="est-b-cost"><p class="est-b-label">Estimated repair cost</p>' +
          '<p class="est-b-range">' + (hasTotal ? range(r.total) : "Inspection needed") + "</p></div>" +
        (time ? '<p class="est-b-time">' + time + "</p>" : "") +
        '<button type="button" class="est-b-toggle" data-act="breakdown" aria-expanded="' + !!S.bdOpen + '" aria-controls="est-bd">View cost breakdown' + ICON.chev + "</button>" +
      "</section>" +
      (warn ? '<p class="est-b-warn">' + ICON.warn + "<span>" + warn + "</span></p>" : "") +
      '<div class="est-bd" id="est-bd"' + (S.bdOpen ? "" : " hidden") + ">" +
        '<div class="est-bd-meta"><span class="est-pill">' + esc(Z.TYPES[S.vtype].label) + "</span>" +
          '<span class="est-pill">' + detected + " damaged area" + (detected === 1 ? "" : "s") + "</span>" +
          '<span class="est-conf2" title="Estimate confidence">Confidence <span class="est-meter" aria-hidden="true"><i class="' + (conf >= 1 ? "on" : "") + '"></i><i class="' + (conf >= 2 ? "on" : "") + '"></i><i class="' + (conf >= 3 ? "on" : "") + '"></i></span><b>' + cap(r.confidence) + "</b></span>" +
          (hasTotal && r.unpriced.length ? '<span class="est-pill est-pill--warn">Excludes some areas</span>' : "") + "</div>" +
        '<section class="est-card"><h2 class="est-h2">Damaged areas</h2>' +
          '<ul class="est-items">' + r.zones.map(itemRow).join("") + "</ul>" +
          inspectBox +
        "</section>" +
        (hasTotal ? '<section class="est-card"><h2 class="est-h2">Cost breakdown</h2><ul class="est-break">' + rows.join("") + "</ul>" +
          '<p class="est-hint">' + ICON.info + "Rounded to the nearest $50. Hidden damage can change the price.</p></section>" : "") +
        '<details class="est-more"><summary>What could add to the cost</summary><ul class="est-extras">' + extras + "</ul></details>" +
      "</div>" +
      '<section class="est-offers" aria-labelledby="est-offers-h" hidden></section>' +
      '<details class="est-more"><summary>Confidence and limitations</summary><ul class="est-factors">' +
        "<li>Based on the areas and damage type you chose, priced with published repair-cost ranges. A shop’s quote after an inspection is the real number.</li>" +
        factors.map(function (f) { return "<li>" + f + "</li>"; }).join("") + "</ul></details>" +
      feedbackCard() +
      '<details class="est-more est-method"><summary>How we calculate this</summary>' +
        "<p>Each damaged area is priced with published repair-cost ranges for that part and type of damage, with labor from national body-shop rate surveys" + (r.region.regional ? ", adjusted with state wage data" : "") + ". We add the areas together and round to the nearest $50. Parts we have no verified price for are listed for inspection, never guessed. These ranges aren’t yet checked against real repair invoices.</p>" +
        (sources ? "<p><b>Sources used for this estimate</b></p><ul class=\"est-sources\">" + sources + "</ul>" : "") +
        '<p class="est-ver">Pricing data version ' + esc(r.configVersion) + "</p></details>" +
      '<div class="est-actions"><button type="button" class="est-link" data-act="share">' + ICON.share + 'Save or share</button><button type="button" class="est-link" data-act="restart">Start a new estimate</button></div>' +
      '<p class="est-toast" role="status" aria-live="polite"></p>' +
      '<p class="est-disclaimer">This is an estimate, not a repair quote or an insurance appraisal. Actual costs depend on an in-person inspection.' +
      (beta ? " <strong>Beta: ranges come from published cost guides and industry surveys and haven’t yet been checked against real invoices.</strong>" : "") + "</p>";
  }

  // ---------- sponsored options (advertisers come from the server) ----------
  // Which advertisers show, and their tracked links, are decided by
  // netlify/functions/offers.js; this only draws the cards and counts
  // views and clicks (no personal data).
  var OFFERS = { endpoint: "/.netlify/functions/offers", data: null, seen: {}, observer: null };
  // Defaults; each advertiser can set its own headline, description
  // and ctaText in netlify/functions/_offers/advertisers.js.
  var OFFER_TEXT = {
    repair: { title: "Repair your car", event: "repair_shop_click", desc: "Explore nearby collision repair shops." },
    buyout: { title: "Sell your car as-is", event: "vehicle_buyout_click", desc: "Get a cash offer for your damaged vehicle." },
    insurance: { title: "Compare insurance", event: "auto_insurance_click", desc: "Check rates for future coverage.",
      note: "New insurance policies do not cover existing accident damage." },
  };
  var OFFER_ICON = {
    repair: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.1L3.6 17.1a1.9 1.9 0 0 0 2.7 2.7l5.7-5.7a4 4 0 0 0 5.1-5.4l-2.6 2.6-2.4-.4-.4-2.4z"/>',
    buyout: '<path d="M5 11l1.6-4.3A2 2 0 0 1 8.5 5.4h7a2 2 0 0 1 1.9 1.3L19 11"/><rect x="3" y="11" width="18" height="6" rx="2"/><path d="M5.5 17v2M18.5 17v2"/><circle cx="7.5" cy="14" r=".9" fill="currentColor"/><circle cx="16.5" cy="14" r=".9" fill="currentColor"/>',
    insurance: '<path d="M12 3l7.5 3v5.5c0 4.6-3.1 8.3-7.5 9.5-4.4-1.2-7.5-4.9-7.5-9.5V6z"/><path d="M8.7 12.2l2.3 2.3 4.4-4.6"/>',
  };
  function trafficSource() {
    var at = typeof getAttribution === "function" ? (getAttribution() || {}) : {};
    return String(at.utm_source || "direct").slice(0, 40);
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
    var points = (ad.sellingPoints || []).slice(0, 3).map(function (p) { return "<li>" + ICON.check + esc(p) + "</li>"; }).join("");
    var rating = ad.rating ? '<p class="est-offer-rating"><span aria-hidden="true">★</span> ' + esc(ad.rating.value) + (ad.rating.count ? " (" + esc(ad.rating.count) + " " + esc(ad.rating.source) + " reviews)" : " on " + esc(ad.rating.source)) + "</p>" : "";
    var icon = ad.logo ? '<img src="' + esc(ad.logo) + '" alt="' + esc(ad.name) + '" loading="lazy">'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + OFFER_ICON[c.category] + "</svg>";
    var attrs = ' data-cat="' + c.category + '" data-adv="' + esc(ad.id) + '" data-pos="' + c.position + '"';
    var href = ad.clickUrl ? ad.clickUrl + (ad.clickUrl.indexOf("?") === -1 ? "?" : "&") + "p=" + c.position + "&src=" + encodeURIComponent(trafficSource()) : "";
    var label = esc(ad.ctaText) + ' <span aria-hidden="true">→</span>';
    var cta = href
      ? '<a class="est-offer-cta" href="' + esc(href) + '" target="_blank" rel="sponsored noopener" data-act="offer"' + attrs + ">" + label + "</a>"
      : '<button type="button" class="est-offer-cta" data-act="offer"' + attrs + ">" + label + "</button>";
    var call = ad.phone ? '<a class="est-offer-call" href="tel:' + esc(ad.phone.tel) + '" data-act="offer-call"' + attrs + ">" + ICON.phone + "Call " + esc(ad.phone.display) + "</a>" : "";
    return '<article class="est-offer est-offer--' + c.category + '"' + attrs + ">" +
      '<span class="est-offer-ic' + (ad.logo ? " est-offer-ic--logo" : "") + '">' + icon + "</span>" +
      '<div class="est-offer-body"><h3 class="est-offer-title">' + esc(ad.headline || t.title) + "</h3>" +
        '<p class="est-offer-desc">' + esc(ad.description || t.desc) + "</p>" +
        (points ? '<ul class="est-offer-points">' + points + "</ul>" : "") + rating +
        (t.note ? '<p class="est-offer-fine">' + t.note + "</p>" : "") +
        (ad.demo ? '<p class="est-offer-sample">Sample advertiser</p>' : "") + "</div>" +
      '<div class="est-offer-actions">' + cta + call +
        '<p class="est-offer-note" role="status"></p></div>' +
      "</article>";
  }
  function zipBox() {
    return '<form class="est-zip" data-act="zip-form"><label for="est-zip">' + ICON.pin + '<span>See local offers <small>Optional</small></span></label>' +
      '<div class="est-zip-row"><input id="est-zip" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="postal-code" placeholder="ZIP code" value="' + esc(S.zip) + '" data-act="zip">' +
      '<button type="submit" class="est-zip-go">' + (S.zip ? "Update" : "Go") + "</button></div></form>";
  }
  function renderOffers() {
    var box = root.querySelector(".est-offers");
    var d = OFFERS.data;
    if (!box || !d || !d.categories || !d.categories.length) return;
    box.innerHTML =
      '<div class="est-offers-head"><h2 id="est-offers-h">What would you like to do next?</h2>' +
        '<p class="est-offers-disc">Sponsored offers · We may earn a commission if you use these links.</p></div>' +
      '<div class="est-offer-list est-offer-list--n' + d.categories.length + '">' + d.categories.map(function (c) { return offerCard(c, c.advertisers[0]); }).join("") + "</div>" +
      zipBox() +
      (d.demo ? '<p class="est-offers-foot">Preview only: sample advertisers show where real offers will appear. They aren’t shown on crash2claim.com.</p>' : "");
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
    var keepSeen = OFFERS.data && OFFERS.seen;
    OFFERS.data = null;
    if (!keepSeen) OFFERS.seen = {};
    var mid = estimateMid();
    var url = OFFERS.endpoint + "?zip=" + encodeURIComponent(/^\d{5}$/.test(S.zip) ? S.zip : "") + "&vt=" + encodeURIComponent(S.vtype) + "&mid=" + (mid == null ? "" : mid);
    var want = encodeState();
    fetch(url, { headers: { Accept: "application/json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (d) { if (!d || S.step !== 2 || encodeState() !== want) return; OFFERS.data = d; renderOffers(); })
      .catch(function () { /* no offers: the section stays hidden */ });
  }
  function offerClick(t, call) {
    var cat = t.getAttribute("data-cat"), pos = +t.getAttribute("data-pos"), id = t.getAttribute("data-adv");
    var c = OFFERS.data && OFFERS.data.categories.filter(function (x) { return x.category === cat; })[0];
    var ad = c && c.advertisers.filter(function (x) { return x.id === id; })[0];
    if (!ad) return;
    var props = offerProps(cat, ad, pos);
    if (call) { track("advertiser_call_clicked", props); return; }
    track("advertiser_click", props);
    track(OFFER_TEXT[cat].event, props);
    if (ad.demo) {
      var note = t.closest(".est-offer").querySelector(".est-offer-note");
      if (note) note.textContent = "Sample advertiser (preview only): a real advertiser’s tracked link opens here.";
    }
  }

  // ---------- optional: share a real repair quote ----------
  var FB = { endpoint: "/.netlify/functions/estimate-feedback", version: "fb-2026-12-14", state: "closed", opened: 0,
    consent: "Crash2Claim may store this quote amount and my answers, without my name or contact details, to improve repair estimates." };
  function pricedZones() { return result ? result.zones.filter(function (z) { return !z.unpriced && PRICING.zones[z.zone]; }).map(function (z) { return z.zone; }) : []; }
  function feedbackCard() {
    if (!pricedZones().length) return "";
    if (FB.state === "sent") return '<div class="est-fb est-fb--done" role="status">' + ICON.check + "<span>Thanks. Your quote will help make these estimates more accurate.</span></div>";
    var head = '<div class="est-fb"><p class="est-fb-title">Already have a repair quote?</p><p class="est-fb-text">Share the total to help make these estimates more accurate. No name or contact details needed.</p>';
    if (FB.state !== "open") return head + '<button type="button" class="est-link est-fb-open" data-act="fb-open">Share my quote</button></div>';
    var mf = function (id, label, req) {
      return '<div class="est-field"><label for="' + id + '">' + label + '</label><div class="est-money"><span aria-hidden="true">$</span><input id="' + id + '" name="' + id + '" inputmode="numeric" autocomplete="off"' + (req ? " required" : "") + "></div></div>";
    };
    return head + '<form class="est-fb-form" data-act="fb-form" novalidate>' +
      mf("fb-total", "Quote total", true) +
      '<div class="est-field"><label for="fb-source">Who gave you the quote?</label><select id="fb-source" name="fb-source" required><option value="">Select one</option><option value="independent_shop">Independent body shop</option><option value="dealer">Dealership</option><option value="insurance">Insurance appraiser</option><option value="other">Other</option></select></div>' +
      '<div class="est-field"><label for="fb-replaced">Does it replace any parts?</label><select id="fb-replaced" name="fb-replaced"><option value="unsure">Not sure</option><option value="yes">Yes</option><option value="no">No, repair only</option></select></div>' +
      '<details class="est-fb-split"><summary>Add the breakdown (optional)</summary><div class="est-fields">' + mf("fb-parts", "Parts") + mf("fb-labor", "Labor") + mf("fb-paint", "Paint &amp; materials") + "</div></details>" +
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
      estimate: { zones: pricedZones(), damage: damageOf(S.damage).price, airbags: !!S.airbags, drivable: S.drivable !== false, year: S.year, make: S.make, model: S.model,
        zip3: /^\d{5}$/.test(S.zip) ? S.zip.slice(0, 3) : "", predictedLow: result.total[0], predictedHigh: result.total[1], confidence: result.confidence, configVersion: result.configVersion },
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
    var o = { v: 3, t: S.vtype, y: S.year, mk: S.make, md: S.model, zip: S.zip, z: S.zones, d: S.damage,
      r: S.drivable === null ? -1 : S.drivable ? 1 : 0, a: S.airbags ? 1 : 0 };
    return "e=" + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, "");
  }
  function decodeState(h) {
    var m = /(?:^|[#&])e=([A-Za-z0-9+/]+)/.exec(h);
    if (!m) return false;
    try {
      var o = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      if (o.v !== 3 || !Z.TYPES[o.t] || !damageOf(o.d)) return false;
      S.vtype = o.t; S.year = String(o.y || "").slice(0, 4); S.make = String(o.mk || "").slice(0, 40); S.model = String(o.md || "").slice(0, 60);
      S.zip = /^\d{5}$/.test(o.zip) ? o.zip : "";
      S.zones = (o.z || []).filter(function (z) { return Z.TYPES[S.vtype].areas.indexOf(z) !== -1; });
      S.damage = o.d; S.drivable = o.r === -1 ? null : !!o.r; S.airbags = !!o.a;
      return S.zones.length > 0;
    } catch (e) { return false; }
  }

  function compute() {
    var d = damageOf(S.damage), severe = S.damage === "severe";
    result = ENGINE.estimate({
      items: S.zones.map(function (z) { return { zone: z, damage: d.price, inspect: severe }; }),
      airbags: severe && !!S.airbags, drivable: !(severe && S.drivable === false), structural: severe,
      vehicle: { type: S.vtype, year: S.year, make: S.make, model: S.model }, zip: S.zip,
    }, PRICING, { stateForZip: window.C2C_ZIPSTATE && window.C2C_ZIPSTATE.stateForZip });
    return result;
  }
  // Same buckets as the server (netlify/functions/_offers/engine.js).
  function bucketOf(mid) { return mid == null ? "not_priced" : mid < 1000 ? "under_1k" : mid < 5000 ? "1k_5k" : mid < 10000 ? "5k_10k" : "10k_plus"; }

  function showResults(shared) {
    compute();
    S.shared = shared;
    S.bdOpen = false;
    S.step = 2;
    render("fwd");
    try { history.replaceState(null, "", location.pathname + location.search + "#" + encodeState()); } catch (e) {}
    var unpriced = result.unpriced.length;
    track("estimator_result_view", { confidence: result.confidence, zone_count: result.zones.length, unpriced_count: unpriced, damage: S.damage, tier: result.tier, pricing_status: result.status, shared: !!shared, vehicle_type: S.vtype, major: result.major });
    if (!shared) track("estimate_completed", { vehicle_type: S.vtype, damage_type: S.damage, zone_count: result.zones.length, damage_bucket: bucketOf(estimateMid()), confidence: result.confidence, pricing_status: result.status, traffic_source: trafficSource() });
    loadOffers();
  }

  // ---------- events ----------
  root.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act]");
    if (!t || !root.contains(t)) return;
    switch (t.getAttribute("data-act")) {
      case "vtype": setType(t.getAttribute("data-v")); break;
      case "to-damage":
        if (!vehicleReady()) return;
        track("estimator_step_complete", { step: "vehicle", vehicle_type: S.vtype });
        go(1);
        break;
      case "back": go(Math.max(0, S.step - 1)); break;
      case "area":
        if (!S.started) { S.started = true; track("estimator_start", {}); }
        var z = t.getAttribute("data-v"), i = S.zones.indexOf(z);
        if (i === -1) S.zones.push(z); else S.zones.splice(i, 1);
        var on = i === -1;
        t.classList.toggle("is-on", on); t.setAttribute("aria-pressed", String(on));
        t.querySelector(".est-area-box").innerHTML = on ? ICON.check : "";
        syncDamageCta();
        break;
      case "dtype":
        S.damage = t.getAttribute("data-v");
        if (S.damage !== "severe") { S.drivable = null; S.airbags = null; }
        Array.prototype.forEach.call(root.querySelectorAll('[data-act="dtype"]'), function (b) {
          var sel = b === t; b.classList.toggle("is-on", sel); b.setAttribute("aria-checked", String(sel));
        });
        var fol = root.querySelector(".est-follow");
        if (S.damage === "severe" && !fol) {
          root.querySelector(".est-dtypes").insertAdjacentHTML("afterend", '<div class="est-follow">' +
            seg("drivable", S.vtype === "motorcycle" ? "Can it still be ridden?" : "Can it still be driven?", S.drivable) +
            (S.vtype === "motorcycle" ? "" : seg("airbags", "Did the airbags go off?", S.airbags)) + "</div>");
        } else if (S.damage !== "severe" && fol) fol.parentNode.removeChild(fol);
        syncDamageCta();
        break;
      case "seg":
        S[t.getAttribute("data-k")] = t.getAttribute("data-v") === "1";
        Array.prototype.forEach.call(t.parentNode.children, function (b) { b.setAttribute("aria-pressed", String(b === t)); });
        syncDamageCta();
        break;
      case "calc":
        if (!damageReady()) return;
        track("estimator_step_complete", { step: "damage", vehicle_type: S.vtype });
        showResults(false);
        break;
      case "edit": track("estimator_edit", {}); go(0); break;
      case "share": share(); break;
      case "breakdown": {
        S.bdOpen = !S.bdOpen;
        t.setAttribute("aria-expanded", String(S.bdOpen));
        var bd = document.getElementById("est-bd");
        if (bd) bd.hidden = !S.bdOpen;
        if (S.bdOpen) track("estimator_breakdown_expanded", { vehicle_type: S.vtype, damage_bucket: bucketOf(estimateMid()), confidence: result.confidence });
        break;
      }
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
        result = null; S.zones = []; S.damage = ""; S.drivable = null; S.airbags = null;
        S.vtype = ""; S.year = ""; S.make = ""; S.model = ""; S.models = null;
        try { history.replaceState(null, "", location.pathname + location.search); } catch (e2) {}
        go(0);
        break;
    }
  });
  root.addEventListener("submit", function (e) {
    var act = e.target.getAttribute("data-act");
    if (act === "fb-form") { e.preventDefault(); feedbackSubmit(e.target); }
    if (act === "zip-form") {
      e.preventDefault();
      var v = (e.target.querySelector("input").value || "").replace(/\D/g, "").slice(0, 5);
      if (v && v.length !== 5) return;
      S.zip = v;
      // Regional labor adjusts only when the state index is loaded.
      compute();
      track("estimator_offers_zip", { local: !!v });
      try { history.replaceState(null, "", location.pathname + location.search + "#" + encodeState()); } catch (e3) {}
      loadOffers();
    }
  });
  root.addEventListener("change", function (e) {
    var t = e.target, act = t.getAttribute("data-act");
    if (act === "year") {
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
    if (e.target.getAttribute("data-act") === "zip") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 5);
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
    var text = "My repair estimate: " + (result.total[1] ? range(result.total) : "inspection needed") + " (" + vehicleName() + ")";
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
