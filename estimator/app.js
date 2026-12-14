/**
 * Damage Repair Estimator — interface
 * -----------------------------------------------------------------
 * Three steps: vehicle -> damage photos -> estimate (with sponsored
 * options right below the price).
 *
 * The photos are resized here (longest side 1280 px, re-encoded as
 * JPEG, which drops EXIF and GPS data) and sent to
 * /.netlify/functions/analyze-damage, where a Claude vision model
 * reports what it SEES: damaged parts, damage type and severity. It
 * never sets a price: the estimate comes from the sourced pricing
 * engine (C2C_ESTIMATE with C2C_PRICING). If the analysis is not
 * available, no estimate is shown.
 *
 * Tracking (no personal data; photos, ZIP and vehicle model are never
 * sent): estimator_view, estimator_start, estimator_vehicle_type,
 * estimator_step_complete, estimator_photo_added, estimator_analysis
 * {result, findings, quality, ms}, estimator_retake,
 * estimator_result_view, estimate_completed, estimator_edit,
 * estimator_share, estimator_restart, estimator_feedback_open/submit,
 * estimator_offers_zip.
 * Sponsored options: monetization_section_viewed,
 * offer_category_impression, advertiser_impression, advertiser_click,
 * repair_shop_click / vehicle_buyout_click / auto_insurance_click,
 * advertiser_call_clicked, with {category, advertiser_id,
 * campaign_id, position, vehicle_type, damage_bucket, traffic_source}.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var Z = window.C2C_ZONES, OART = window.C2C_OFFER_ART, PRICING = window.C2C_PRICING, ENGINE = window.C2C_ESTIMATE, VEH = window.C2C_VEHICLES;
  var root = document.getElementById("est");
  if (!root || !Z || !PRICING || !ENGINE || !VEH) return;
  var track = function (e, p) { if (window.C2C_TRACK) window.C2C_TRACK(e, p || {}); };
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var MAX_PHOTOS = 4, MAX_SIDE = 1280, JPEG_Q = 0.82;
  var ANALYZE = "/.netlify/functions/analyze-damage";
  // Steps: 0 vehicle, 1 photos, 2 analyzing, 3 needs a better photo / error, 4 results.
  var S = {
    step: 0, vtype: "", year: "", make: "", model: "", models: null, modelsState: "idle",
    photos: [], analysis: null, problem: null, zip: "", started: false, shared: false, busy: 0,
  };
  var result = null;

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
    camera: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    image: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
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
    spark: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  };

  // ---------- shell ----------
  function progress(n, back) {
    return '<div class="est-progress">' +
      (back ? '<button type="button" class="est-back" data-act="back" aria-label="Back">' + ICON.back + "</button>" : "") +
      '<ol class="est-dots" aria-label="Step ' + n + ' of 3">' + [1, 2, 3].map(function (i) {
        return '<li class="' + (i < n ? "is-done" : i === n ? "is-on" : "") + '"><span>' + (i < n ? ICON.check : i) + "</span>" + ["Vehicle", "Photos", "Estimate"][i - 1] + "</li>";
      }).join("") + "</ol></div>";
  }

  function render(dir) {
    var html = [screenVehicle, screenPhotos, screenAnalyzing, screenProblem, screenResults][S.step]();
    root.classList.toggle("is-results", S.step === 4);
    root.innerHTML = '<div class="est-screen' + (dir ? " est-in-" + dir : "") + '">' + html + "</div>";
    if (S.step === 0) bindCombos();
    var h = root.querySelector("h1");
    if (h && dir) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    if (dir) window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.scrollY - 70), behavior: reduceMotion ? "auto" : "smooth" });
  }
  function go(step) { var dir = step >= S.step ? "fwd" : "back"; S.step = step; render(dir); }
  function vehicleName() { return [S.year, S.make, S.model].filter(Boolean).join(" "); }
  function noun() { return S.vtype === "motorcycle" ? "motorcycle" : S.vtype === "pickup" ? "truck" : "car"; }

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
      '<button type="button" class="est-cta" data-act="to-photos"' + (vehicleReady() ? "" : " disabled") + ">Continue</button>" +
      '<p class="est-note est-center">Free · No sign-up · About a minute</p>';
  }
  function syncVehicleCta() { var b = root.querySelector('[data-act="to-photos"]'); if (b) b.disabled = !vehicleReady(); }
  function setType(t) {
    if (!Z.TYPES[t] || t === S.vtype) return;
    if (!S.started) { S.started = true; track("estimator_start", {}); }
    var was = S.vtype;
    S.vtype = t;
    if (was && (was === "motorcycle") !== (t === "motorcycle")) { S.make = ""; S.model = ""; S.models = null; }
    else if (S.make && S.year) loadModels();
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
    setupCombo("model", function () { return S.models || []; }, function (v) { S.model = v; syncVehicleCta(); }, false);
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

  // ---------- 2. photos ----------
  function screenPhotos() {
    var thumbs = S.photos.map(function (p, i) {
      return '<div class="est-thumb"><img src="' + p.url + '" alt="Damage photo ' + (i + 1) + '"><button type="button" data-act="rm-photo" data-i="' + i + '" aria-label="Remove photo ' + (i + 1) + '">' + ICON.x + "</button></div>";
    }).join("");
    var more = S.photos.length < MAX_PHOTOS;
    var picker = S.photos.length
      ? (more ? '<label class="est-thumb est-thumb-add"><input type="file" accept="image/*" multiple data-act="photos">' + ICON.plus + "<span>Add</span></label>" : "")
      : "";
    return progress(2, true) +
      '<h1 class="est-h1">Show us the damage</h1>' +
      '<p class="est-sub">One clear photo is enough. Add up to ' + MAX_PHOTOS + " for a better read.</p>" +
      (S.photos.length
        ? '<div class="est-thumbs est-thumbs--big">' + thumbs + picker + "</div>"
        : '<div class="est-pick">' +
            '<label class="est-pick-btn est-pick-btn--main"><input type="file" accept="image/*" capture="environment" data-act="photos">' + ICON.camera + "<span>Take a photo</span></label>" +
            '<label class="est-pick-btn"><input type="file" accept="image/*" multiple data-act="photos">' + ICON.image + "<span>Upload photos</span></label>" +
          "</div>" +
          '<ul class="est-tips"><li>Step back so the whole panel is in the shot</li><li>Good light, no flash glare</li><li>Add a close-up for small damage</li></ul>') +
      (S.busy ? '<p class="est-note est-center" role="status">Preparing photo…</p>' : "") +
      '<p class="est-photo-err" role="alert"></p>' +
      '<button type="button" class="est-cta" data-act="analyze"' + (S.photos.length && !S.busy ? "" : " disabled") + ">" + ICON.spark + "Analyze damage</button>" +
      '<p class="est-note est-center">Photos are analyzed by AI to find visible damage. Crash2Claim doesn’t store them. <a href="/privacy" target="_blank" rel="noopener">Privacy</a></p>';
  }

  // Downscale + re-encode in the browser: faster uploads, lower AI cost,
  // and no EXIF/GPS metadata leaves the phone.
  function loadImage(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return createImageBitmap(file); }).catch(function () { return viaImg(file); });
    }
    return viaImg(file);
  }
  function viaImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("decode")); };
      img.src = url;
    });
  }
  function prepare(file) {
    return loadImage(file).then(function (img) {
      var w = img.width, h = img.height;
      if (!w || !h) throw new Error("decode");
      var k = Math.min(1, MAX_SIDE / Math.max(w, h));
      var c = document.createElement("canvas");
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      if (img.close) img.close();
      return new Promise(function (resolve, reject) {
        c.toBlob(function (blob) {
          if (!blob) return reject(new Error("encode"));
          var fr = new FileReader();
          fr.onload = function () {
            resolve({ url: URL.createObjectURL(blob), type: "image/jpeg", data: String(fr.result).split(",")[1], w: c.width, h: c.height, bytes: blob.size });
          };
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        }, "image/jpeg", JPEG_Q);
      });
    });
  }
  function addPhotos(files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name); })
      .slice(0, MAX_PHOTOS - S.photos.length);
    if (!list.length) return;
    S.busy += list.length;
    render();
    var failed = 0;
    Promise.all(list.map(function (f) {
      return prepare(f).catch(function () { failed++; return null; });
    })).then(function (done) {
      done.forEach(function (p) { if (p && S.photos.length < MAX_PHOTOS) S.photos.push(p); });
      S.busy = 0;
      track("estimator_photo_added", { count: S.photos.length, failed: failed });
      render();
      if (failed) { var el = root.querySelector(".est-photo-err"); if (el) el.textContent = "We couldn’t open " + (failed === 1 ? "one photo" : failed + " photos") + ". Try a JPEG or PNG, or take the photo again."; }
    });
  }

  // ---------- 3. analyzing ----------
  function screenAnalyzing() {
    var p = S.photos[0];
    return progress(2) +
      '<div class="est-scan" role="status" aria-live="polite">' +
        '<div class="est-scan-frame">' + (p ? '<img src="' + p.url + '" alt="">' : "") +
          '<span class="est-scan-line" aria-hidden="true"></span><span class="est-scan-grid" aria-hidden="true"></span>' +
          '<i class="c1"></i><i class="c2"></i><i class="c3"></i><i class="c4"></i>' +
          (S.photos.length > 1 ? '<b class="est-scan-count">' + S.photos.length + " photos</b>" : "") +
        "</div>" +
        '<h1 class="est-h1 est-scan-h">Analyzing damage</h1>' +
        '<ul class="est-scan-steps"><li style="--d:0">Finding damaged parts</li><li style="--d:1">Judging damage type and severity</li><li style="--d:2">Matching sourced repair costs</li></ul>' +
      "</div>";
  }
  function analyze() {
    track("estimator_step_complete", { step: "photos" });
    go(2);
    var started = Date.now();
    var body = JSON.stringify({
      vehicle: { type: S.vtype, year: S.year, make: S.make, model: S.model },
      photos: S.photos.map(function (p) { return { type: p.type, data: p.data }; }),
    });
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
    fetch(ANALYZE, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: body, signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) { return res.json().catch(function () { return {}; }).then(function (b) { return { status: res.status, body: b }; }); })
      .catch(function () { return { status: 0, body: {} }; })
      .then(function (r) {
        clearTimeout(timer);
        // Let the animation breathe a moment even on fast answers.
        var wait = Math.max(0, (reduceMotion ? 300 : 1600) - (Date.now() - started));
        setTimeout(function () { handleAnalysis(r, Date.now() - started); }, wait);
      });
  }
  function handleAnalysis(r, ms) {
    if (S.step !== 2) return;
    var a = r.status === 200 && r.body && r.body.ok ? r.body.analysis : null;
    if (!a) {
      var err = (r.body && r.body.error) || (r.status ? "http_" + r.status : "network");
      track("estimator_analysis", { result: err, ms: ms, photos: S.photos.length, vehicle_type: S.vtype });
      S.problem = { kind: "error", code: err };
      return go(3);
    }
    var usable = a.findings.length > 0;
    track("estimator_analysis", { result: usable ? "ok" : "retake", findings: a.findings.length, quality: a.photoQuality, reason: a.retakeReason, confidence: a.confidence, ms: ms, photos: S.photos.length, vehicle_type: S.vtype });
    if (!usable) { S.problem = { kind: "retake", reason: a.photoQuality === "usable" ? "damage_not_visible" : a.retakeReason, analysis: a }; return go(3); }
    S.analysis = a;
    S.analysisType = S.vtype;
    S.problem = null;
    showResults(false);
  }

  // ---------- needs a better photo / analysis unavailable ----------
  var RETAKE_TEXT = {
    too_dark: ["It’s a bit dark", "Try again in daylight or a well-lit spot."],
    blurry: ["That photo is blurry", "Hold still for a second and tap to focus on the damage."],
    too_far: ["The damage is too small to see", "Move closer so the damage fills more of the frame."],
    too_close: ["We need a little more context", "Step back so we can see which part is damaged."],
    damage_not_visible: ["We couldn’t spot any damage", "Make sure the damaged area is in the shot, in good light."],
    not_a_vehicle: ["We couldn’t find a vehicle", "Take a photo of the damaged part of your vehicle."],
    obstructed: ["Something’s in the way", "Get a clear view of the damaged area."],
    none: ["We need a clearer photo", "Try another angle with the damage in the middle of the frame."],
  };
  var ERROR_TEXT = {
    not_configured: ["Photo analysis isn’t switched on yet", "This preview isn’t connected to the AI service yet, so we can’t estimate from photos. No estimate is shown rather than a guess."],
    disabled: ["Photo analysis is paused", "Please try again later."],
    rate_limited: ["You’ve hit the limit for now", "Please wait a few minutes before trying again."],
    declined: ["We couldn’t analyze these photos", "Try a different photo of the damaged area."],
    timeout: ["That took too long", "Please try again. Fewer photos can help."],
    busy: ["We’re a little busy", "Please try again in a moment."],
  };
  function screenProblem() {
    var p = S.problem || { kind: "error", code: "network" };
    var t = p.kind === "retake" ? (RETAKE_TEXT[p.reason] || RETAKE_TEXT.none) : (ERROR_TEXT[p.code] || ["Something went wrong", "We couldn’t reach the photo analysis. Please try again."]);
    var thumb = S.photos[0] ? '<img class="est-prob-photo" src="' + S.photos[0].url + '" alt="Your photo">' : "";
    var retry = p.kind === "error" && ["not_configured", "disabled", "rate_limited", "declined"].indexOf(p.code) === -1;
    return progress(2, true) +
      '<div class="est-prob est-prob--' + p.kind + '">' + thumb +
        '<span class="est-prob-ic">' + (p.kind === "retake" ? ICON.camera : ICON.warn) + "</span>" +
        '<h1 class="est-h1">' + t[0] + "</h1><p class=\"est-sub\">" + t[1] + "</p></div>" +
      (p.kind === "retake" || p.code === "declined"
        ? '<label class="est-cta est-cta--file"><input type="file" accept="image/*" capture="environment" data-act="retake">' + ICON.camera + "Take a new photo</label>" +
          '<button type="button" class="est-cta est-cta--ghost" data-act="back">Choose different photos</button>'
        : (retry ? '<button type="button" class="est-cta" data-act="analyze">Try again</button>' : "") +
          '<button type="button" class="est-cta est-cta--ghost" data-act="restart">Start over</button>');
  }

  // ---------- 4. results ----------
  var DAMAGE_WORD = { scratch: "Scratch", dent: "Dent", crack_or_broken: "Cracked or broken", unclear: "Damage" };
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
      unsure_damage: "For damage the photo can’t fully show, the range runs from a repair to a replacement.",
      photo_unclear: "The photos were hard to read, so this estimate is less certain.",
      inspection_advised: "Some damage may go deeper than the photo shows.",
      many_areas: "Several parts are damaged, which widens the range.",
      major_damage: "Signs of structural damage, deployed airbags or a vehicle that can’t be driven aren’t included in this range. Insurers sometimes declare a vehicle like this a total loss.",
      vehicle_unknown: "Without the exact vehicle, parts prices are less certain.",
      tier_premium: "These figures are for mainstream cars. Parts and repairs for " + make + " vehicles usually cost more.",
      tier_luxury: "These figures are for mainstream cars. Parts and repairs for " + make + " vehicles usually cost well above them.",
      large_vehicle: "Published figures are mostly for cars. SUV and pickup parts often cost more.",
      unpriced_areas: "Some parts need an in-person inspection and aren’t included in the total.",
      proxy_prices: "One part is priced from a similar part because we haven’t verified a source for it yet.",
      replacement_unpriced: "If a damaged panel has to be replaced rather than repaired, that cost isn’t included.",
      replacement_parts: "Cracked or broken parts are usually replaced rather than repaired.",
      national_rates: "Labor is based on national averages. Shop rates near you may be higher or lower.",
      regional_labor: "Labor is adjusted for typical wages in your state.",
    }[f] || "";
  }
  function days(d) {
    if (!d) return "";
    var f = function (x) { return String(x).replace(".5", "½"); };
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
  function findingFor(zone) {
    return S.analysis ? S.analysis.findings.filter(function (f) { return f.part === zone; })[0] : null;
  }
  function itemRow(z) {
    var f = findingFor(z.zone);
    var what = f ? DAMAGE_WORD[f.damageType] + " · " + f.severity : { scratch: "Scratch", dent: "Dent", crack: "Replace", unsure: "Damage" }[z.damage] || "";
    var act = z.unpriced ? "" : z.replace ? "Replace" : z.spansReplacement ? (z.replacementUnpriced ? "Repair (replacing it isn’t priced)" : "Repair or replace") : "Repair";
    var price = z.unpriced ? '<b class="est-insp">Inspection</b>' : "<b>" + range(z.total) + "</b>";
    return '<li><span class="est-item-main"><span class="est-item-name">' + partName(z.zone) + "</span>" +
      '<small>' + esc(cap(what)) + (act ? " · " + act : "") + (z.inspect && !z.unpriced ? " · check for hidden damage" : "") + "</small>" +
      (f && f.note ? '<small class="est-item-note">' + esc(f.note) + "</small>" : "") + "</span>" + price + "</li>";
  }
  function screenResults() {
    var r = result, a = S.analysis || {};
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
          (r.major ? "The photos suggest " + [a.structural ? "possible structural damage" : "", a.airbags ? "deployed airbags" : "", a.notDrivable ? "the vehicle may not be safe to drive" : ""].filter(Boolean).join(", ") + ". A shop needs to inspect it before anyone can price the repair. " : "") +
          (r.unpriced.length ? "Not priced: " + r.unpriced.map(function (u) { return partName(u.zone); }).join(", ") + ". " : "") +
          (unpricedNotes[0] || (r.unpriced.length ? "We don’t have verified prices for these parts, so a shop needs to quote them." : "")) + "</p></div></div>"
      : "";
    var mismatch = a.matchesVehicle === false && Z.TYPES[a.vehicleTypeSeen]
      ? '<p class="est-mismatch">' + ICON.info + "<span>The photo looks like a" + (a.vehicleTypeSeen === "suv" ? "n" : "") + " " + esc(Z.TYPES[a.vehicleTypeSeen].label) + ', but you chose ' + esc(Z.TYPES[S.vtype].label) + '. <button type="button" class="est-link" data-act="edit">Change vehicle</button></span></p>'
      : "";
    var sources = r.sources.map(function (s) {
      return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a> <span>" + esc(s.publisher) + " · " + esc(s.date) + "</span></li>";
    }).join("");
    var photos = S.photos.length
      ? '<div class="est-hero-photos">' + S.photos.slice(0, 4).map(function (p, i) { return '<img src="' + p.url + '" alt="' + (i ? "" : "Your damage photo") + '"' + (i ? ' aria-hidden="true"' : "") + ">"; }).join("") + "</div>"
      : "";
    var detected = r.zones.length;
    return '<div class="est-rtop"><span class="est-rtitle">' + ICON.spark + "AI photo estimate</span>" +
        '<span class="est-rtop-acts"><button type="button" class="est-link" data-act="edit">Edit</button><button type="button" class="est-link" data-act="restart">New estimate</button></span></div>' +
      '<section class="est-hero2">' + photos +
        '<div class="est-hero-main">' +
          '<p class="est-hero-veh">' + esc(vehicleName()) + " · " + esc(Z.TYPES[S.vtype].label) + "</p>" +
          '<h1 class="est-hero-h">Estimated repair cost</h1>' +
          '<div class="est-hero-range">' + (hasTotal ? range(r.total) : "Inspection needed") + "</div>" +
          '<div class="est-hero-meta"><span class="est-pill">' + detected + " damaged part" + (detected === 1 ? "" : "s") + " found</span>" +
            '<span class="est-conf2" title="Estimate confidence">Confidence <span class="est-meter" aria-hidden="true"><i class="' + (conf >= 1 ? "on" : "") + '"></i><i class="' + (conf >= 2 ? "on" : "") + '"></i><i class="' + (conf >= 3 ? "on" : "") + '"></i></span><b>' + cap(r.confidence) + "</b></span>" +
            (hasTotal && !r.unpriced.length ? "" : hasTotal ? '<span class="est-pill est-pill--warn">Excludes some parts</span>' : "") +
          "</div>" +
        "</div>" +
      "</section>" +
      mismatch +
      '<section class="est-offers" aria-labelledby="est-offers-h" hidden></section>' +
      '<section class="est-card"><h2 class="est-h2">Detected damage</h2>' +
        (a.summary ? '<p class="est-summary">' + esc(a.summary) + "</p>" : "") +
        '<ul class="est-items">' + r.zones.map(itemRow).join("") + "</ul>" +
        inspectBox +
      "</section>" +
      (hasTotal ? '<section class="est-card"><h2 class="est-h2">Cost breakdown</h2><ul class="est-break">' + rows.join("") + "</ul>" +
        '<p class="est-hint">' + ICON.info + "Rounded to the nearest $50. Hidden damage can change the price.</p></section>" : "") +
      '<details class="est-more"><summary>Confidence and limitations</summary><ul class="est-factors">' +
        "<li>The AI identifies visible damage from your photos; prices come from published repair-cost sources, not from the AI.</li>" +
        factors.map(function (f) { return "<li>" + f + "</li>"; }).join("") + "</ul></details>" +
      '<details class="est-more"><summary>What could add to the cost</summary><ul class="est-extras">' + extras + "</ul></details>" +
      feedbackCard() +
      '<details class="est-more est-method"><summary>How we calculate this</summary>' +
        "<p>An AI vision model looks at your photos and lists the damaged parts, the type of damage and how severe it looks. Each part is then priced with published repair-cost ranges for that part and damage type, with labor from national body-shop rate surveys" + (r.region.regional ? ", adjusted with state wage data" : "") + ". Parts we have no verified price for are listed for inspection, never guessed. These ranges aren’t yet checked against real repair invoices.</p>" +
        (sources ? "<p><b>Sources used for this estimate</b></p><ul class=\"est-sources\">" + sources + "</ul>" : "") +
        '<p class="est-ver">Pricing data version ' + esc(r.configVersion) + "</p></details>" +
      '<div class="est-actions"><button type="button" class="est-link" data-act="share">' + ICON.share + 'Save or share</button><button type="button" class="est-link" data-act="restart">Start a new estimate</button></div>' +
      '<p class="est-toast" role="status" aria-live="polite"></p>' +
      '<p class="est-disclaimer">This is an estimate from photos, not a repair quote or an insurance appraisal. Actual costs depend on an in-person inspection.' +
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
    var n = S.vtype === "motorcycle" ? "motorcycle" : S.vtype === "pickup" ? "truck" : "car";
    var title = c.category === "insurance" ? (S.vtype === "motorcycle" ? "Compare insurance" : t.title) : t.title.replace("car", n);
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
      '<div class="est-offers-head"><h2 id="est-offers-h">Your next steps</h2>' +
        '<details class="est-spons"><summary>Sponsored' + ICON.chev + "</summary>" +
        "<p>Crash2Claim may be paid when you visit or call these companies. They don’t change your estimate. A new insurance policy won’t cover an accident that has already happened.</p></details></div>" +
      '<div class="est-offer-list">' + d.categories.map(function (c) { return offerCard(c, c.advertisers[0]); }).join("") + "</div>" +
      zipBox() +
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
    var keepSeen = OFFERS.data && OFFERS.seen;
    OFFERS.data = null;
    if (!keepSeen) OFFERS.seen = {};
    var mid = estimateMid();
    var url = OFFERS.endpoint + "?zip=" + encodeURIComponent(/^\d{5}$/.test(S.zip) ? S.zip : "") + "&vt=" + encodeURIComponent(S.vtype) + "&mid=" + (mid == null ? "" : mid);
    var want = encodeState();
    fetch(url, { headers: { Accept: "application/json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (d) { if (!d || S.step !== 4 || encodeState() !== want) return; OFFERS.data = d; renderOffers(); })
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
      if (note) note.textContent = "Sample advertiser: the tracked link goes here when a real advertiser is live.";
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
    var a = S.analysis || {};
    var payload = {
      quoteTotal: total, parts: split[0], labor: split[1], paint: split[2],
      quoteSource: val("fb-source"), replaced: val("fb-replaced") || "unsure",
      consent: true, consentVersion: FB.version, company: val("company"), elapsedMs: Date.now() - FB.opened,
      estimate: { zones: pricedZones(), damage: result.damage === "mixed" ? "unsure" : result.damage, airbags: !!a.airbags, drivable: !a.notDrivable, year: S.year, make: S.make, model: S.model,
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

  // ---------- state in the URL (save / share; never the photos) ----------
  var DT = ["scratch", "dent", "crack_or_broken", "unclear"], SV = ["minor", "moderate", "severe"], AC = ["repair", "replace", "inspect"];
  function encodeState() {
    var a = S.analysis || { findings: [] };
    var o = { v: 2, t: S.vtype, y: S.year, mk: S.make, md: S.model, zip: S.zip,
      f: a.findings.map(function (f) { return [f.part, DT.indexOf(f.damageType), SV.indexOf(f.severity), AC.indexOf(f.action)]; }),
      s: a.structural ? 1 : 0, ab: a.airbags ? 1 : 0, nd: a.notDrivable ? 1 : 0, c: a.confidence };
    return "e=" + btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, "");
  }
  function decodeState(h) {
    var m = /(?:^|[#&])e=([A-Za-z0-9+/]+)/.exec(h);
    if (!m) return false;
    try {
      var o = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      if (o.v !== 2 || !Z.TYPES[o.t]) return false;
      var allowed = Z.partsFor(o.t);
      S.vtype = o.t; S.year = String(o.y || "").slice(0, 4); S.make = String(o.mk || "").slice(0, 40); S.model = String(o.md || "").slice(0, 60);
      S.zip = /^\d{5}$/.test(o.zip) ? o.zip : "";
      var seen = {};
      var findings = (o.f || []).filter(function (f) { return Array.isArray(f) && allowed.indexOf(f[0]) !== -1 && !seen[f[0]] && (seen[f[0]] = true); }).slice(0, 12)
        .map(function (f) { return { part: f[0], damageType: DT[f[1]] || "unclear", severity: SV[f[2]] || "moderate", action: AC[f[3]] || "inspect", note: "" }; });
      if (!findings.length) return false;
      S.analysisType = o.t;
      S.analysis = { findings: findings, structural: !!o.s, airbags: !!o.ab, notDrivable: !!o.nd, confidence: ["high", "medium", "low"].indexOf(o.c) !== -1 ? o.c : "medium", matchesVehicle: true, summary: "" };
      return true;
    } catch (e) { return false; }
  }

  function compute() {
    var a = S.analysis;
    var items = ENGINE.itemsFromFindings(a.findings.map(function (f) { return { part: f.part, damage_type: f.damageType, severity: f.severity, likely_action: f.action }; }));
    result = ENGINE.estimate({
      items: items, airbags: a.airbags, drivable: !a.notDrivable, structural: a.structural, analysisConfidence: a.confidence,
      vehicle: { type: S.vtype, year: S.year, make: S.make, model: S.model }, zip: S.zip,
    }, PRICING, { stateForZip: window.C2C_ZIPSTATE && window.C2C_ZIPSTATE.stateForZip });
    return result;
  }
  // Same buckets as the server (netlify/functions/_offers/engine.js).
  function bucketOf(mid) { return mid == null ? "not_priced" : mid < 2000 ? "under_2k" : mid < 5000 ? "2k_5k" : mid < 10000 ? "5k_10k" : "10k_plus"; }

  function showResults(shared) {
    compute();
    S.shared = shared;
    S.step = 4;
    render("fwd");
    try { history.replaceState(null, "", location.pathname + location.search + "#" + encodeState()); } catch (e) {}
    var unpriced = result.unpriced.length;
    track("estimator_result_view", { confidence: result.confidence, zone_count: result.zones.length, unpriced_count: unpriced, damage: result.damage, tier: result.tier, pricing_status: result.status, shared: !!shared, vehicle_type: S.vtype, major: result.major });
    if (!shared) track("estimate_completed", { vehicle_type: S.vtype, damage_type: result.damage, zone_count: result.zones.length, damage_bucket: bucketOf(estimateMid()), confidence: result.confidence, pricing_status: result.status, traffic_source: trafficSource(), source: "photo_ai" });
    loadOffers();
  }

  function resetPhotos() { S.photos.forEach(function (ph) { URL.revokeObjectURL(ph.url); }); S.photos = []; }

  // ---------- events ----------
  root.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act]");
    if (!t || !root.contains(t)) return;
    switch (t.getAttribute("data-act")) {
      case "vtype": setType(t.getAttribute("data-v")); break;
      case "to-photos":
        if (!vehicleReady()) return;
        track("estimator_step_complete", { step: "vehicle", vehicle_type: S.vtype });
        // Editing after an estimate: same vehicle type -> re-price the same
        // findings (no new AI call); a different type -> new photos step.
        if (S.analysis && S.analysisType === S.vtype) showResults(S.shared);
        else { S.analysis = null; go(1); }
        break;
      case "back": go(S.step === 3 ? 1 : Math.max(0, S.step - 1)); break;
      case "rm-photo":
        var p = S.photos.splice(+t.getAttribute("data-i"), 1)[0];
        if (p) URL.revokeObjectURL(p.url);
        render();
        break;
      case "analyze": if (S.photos.length && !S.busy) analyze(); break;
      case "edit": track("estimator_edit", {}); go(0); break;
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
        S.analysis = null; S.problem = null; result = null; S.vtype = ""; S.year = ""; S.make = ""; S.model = ""; S.models = null;
        resetPhotos();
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
    if (act === "photos") { addPhotos(t.files); t.value = ""; }
    else if (act === "retake") {
      track("estimator_retake", { reason: S.problem && (S.problem.reason || S.problem.code) });
      resetPhotos();
      S.step = 1;
      addPhotos(t.files);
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
