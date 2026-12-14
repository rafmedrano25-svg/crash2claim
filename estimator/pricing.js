/**
 * Damage Repair Estimator — pricing engine (Phase 1)
 * -----------------------------------------------------------------
 * Pure function, no DOM and no network. Reads only the pricing
 * config (estimator/pricing.config.js), where every range carries
 * its source. Works in the browser (window.C2C_ESTIMATE) and in Node
 * (require), for tests.
 *
 * estimate(input, config, opts) -> result
 *   input = {
 *     items: [{ zone: "front_bumper", damage: "dent" }, ...],
 *       (one entry per damaged part, each with its own damage type;
 *       from the photo analysis via itemsFromFindings), or the older
 *     zones: ["front_bumper", ...] + damage: "scratch" | "dent" | "crack" | "unsure"
 *       (one damage type for every area),
 *     airbags: boolean, drivable: boolean, structural: boolean,
 *     analysisConfidence: "high" | "medium" | "low" (photo analysis),
 *     vehicle: { type: "sedan" | "suv" | "pickup" | "motorcycle", year: 2021, make: "Honda", model: "Civic" },
 *     zip: "33432"
 *   }
 *   opts.stateForZip: function(zip) -> "FL" (estimator/zip-states.js)
 *
 * Method, per damaged area:
 *   1. Pick the sourced range for the part and damage type
 *      (parts / labor / paint, or one combined figure when the
 *      source gives no split). "Not sure" spans the cheapest repair
 *      to the replacement.
 *   2. Apply the regional labor index to the labor share (labor,
 *      paint labor, half of a combined figure). 1.00 until the
 *      official BLS state wage data is loaded.
 *   3. Sum the areas. Areas with no verified price are listed for an
 *      in-person inspection, never guessed.
 *   4. Repair time comes from the same sources (in-shop working
 *      days; parts delivery and approvals come on top).
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var COMPONENTS = ["parts", "labor", "paint", "combined"];
  // Share of each component that is shop labor (regional index applies).
  var LABOR_SHARE = { parts: 0, labor: 1, paint: 0.5 };

  function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function round(v, to) { return Math.max(0, Math.round(v / to) * to); }
  function roundR(r, to) {
    var lo = round(r[0], to), hi = round(r[1], to);
    if (hi < lo) hi = lo;
    if (hi === lo && hi > 0) hi = lo + to;
    return [lo, hi];
  }
  function halfUp(v) { return Math.ceil(v * 2) / 2; }

  function tierFor(make, cfg) {
    var m = String(make || "").toLowerCase();
    var tiers = cfg.makeTiers || {};
    for (var t in tiers) {
      if (tiers[t].some(function (x) { return x.toLowerCase() === m; })) return t;
    }
    return "mainstream";
  }

  function regionFor(zip, cfg, opts) {
    var li = cfg.laborIndex || {};
    var state = opts && opts.stateForZip ? opts.stateForZip(zip) : null;
    var k = state && li.byState ? li.byState[state] : null;
    if (typeof k === "number" && k > 0) return { state: state, factor: k, source: li.source, regional: true };
    return { state: state, factor: 1, source: null, regional: false };
  }

  // The sourced entry for one kind of part and damage type, as
  // { parts, labor, paint, combined, days, src, ... }.
  function entryFor(kind, damage, cfg) {
    var e = kind.all || kind[damage];
    if (!e) return null;
    var out = { src: e.src || [], days: e.days, replace: !!e.replace, unpriced: !!e.unpriced, note: e.note, proxy: e.proxy, derived: e.derived };
    if (e.unpriced) return out;
    COMPONENTS.forEach(function (c) { if (e[c]) out[c] = e[c].slice(); });
    if (e.laborHours) {
      var rate = cfg.laborRate.range;
      out.labor = add(out.labor || [0, 0], [e.laborHours[0] * rate[0], e.laborHours[1] * rate[1]]);
      out.src = out.src.concat(cfg.laborRate.src);
    }
    return out;
  }
  function entryTotal(e) {
    return COMPONENTS.reduce(function (s, c) { return e[c] ? add(s, e[c]) : s; }, [0, 0]);
  }

  // "Not sure": from the cheapest priced repair to the replacement.
  function unsureEntry(kind, cfg) {
    if (kind.all) return entryFor(kind, "all", cfg);
    var opts = ["scratch", "dent", "crack"].map(function (d) { return entryFor(kind, d, cfg); }).filter(Boolean);
    var priced = opts.filter(function (e) { return !e.unpriced; });
    if (!priced.length) return opts[0] || null;
    var lo = Infinity, hi = 0, dLo = Infinity, dHi = 0, src = [], proxy = null;
    priced.forEach(function (e) {
      var t = entryTotal(e);
      lo = Math.min(lo, t[0]); hi = Math.max(hi, t[1]);
      if (e.days) { dLo = Math.min(dLo, e.days[0]); dHi = Math.max(dHi, e.days[1]); }
      src = src.concat(e.src);
      if (e.proxy) proxy = e.proxy;
    });
    return {
      combined: [lo, hi], days: [dLo, dHi], src: src, proxy: proxy, spansReplacement: true,
      replacementUnpriced: opts.some(function (e) { return e.unpriced; }),
    };
  }

  function estimate(input, cfg, opts) {
    if (!cfg) throw new Error("pricing config required");
    var DMG = ["scratch", "dent", "crack", "unsure"];
    var items;
    if (Array.isArray(input.items)) {
      var seen = {};
      items = input.items.filter(function (it) {
        if (!it || typeof it.zone !== "string" || seen[it.zone]) return false;
        seen[it.zone] = true;
        return true;
      }).map(function (it) { return { zone: it.zone, damage: DMG.indexOf(it.damage) !== -1 ? it.damage : "unsure", inspect: !!it.inspect }; });
    } else {
      var d0 = DMG.indexOf(input.damage) !== -1 ? input.damage : "unsure";
      items = (input.zones || []).filter(function (id) { return cfg.zones[id] && cfg.kinds[cfg.zones[id]]; })
        .map(function (id) { return { zone: id, damage: d0 }; });
    }
    if (!items.length) throw new Error("select at least one damaged area");
    var zones = items.map(function (it) { return it.zone; });
    var damages = items.map(function (it) { return it.damage; });
    var damage = damages.every(function (d) { return d === damages[0]; }) ? damages[0] : "mixed";
    var anyUnsure = damages.indexOf("unsure") !== -1;
    var major = !!input.airbags || input.drivable === false || !!input.structural;
    var year = Number(input.vehicle && input.vehicle.year) || null;
    var make = input.vehicle && input.vehicle.make;
    var tier = tierFor(make, cfg);
    var vtype = (input.vehicle && input.vehicle.type) || "sedan";
    var region = regionFor(input.zip, cfg, opts);
    var combinedShare = cfg.combinedLaborShare == null ? 0.5 : cfg.combinedLaborShare;

    var sums = { parts: [0, 0], labor: [0, 0], paint: [0, 0], combined: [0, 0] };
    var days = [0, 0], priced = 0;
    var unpriced = [], proxies = [], sourceIds = {}, notes = [];
    var anyReplace = false, spansReplacement = false, replacementUnpriced = [];
    var sensorZones = [];

    var perZone = items.map(function (it) {
      var id = it.zone;
      var kind = cfg.zones[id] && cfg.kinds[cfg.zones[id]];
      if (!kind) {
        // A part we recognise but have no verified price for (wheels,
        // suspension, frame, airbags...): listed for inspection, never guessed.
        unpriced.push({ zone: id, note: null });
        return { zone: id, damage: it.damage, unpriced: true };
      }
      var e = it.damage === "unsure" ? unsureEntry(kind, cfg) : entryFor(kind, it.damage, cfg);
      if (kind.sensors) sensorZones.push(id);
      if (!e || e.unpriced) {
        unpriced.push({ zone: id, note: e && e.note });
        return { zone: id, damage: it.damage, unpriced: true };
      }
      e.src.forEach(function (s) { sourceIds[s] = true; });
      if (e.proxy) proxies.push({ zone: id, note: e.proxy });
      if (e.replace) anyReplace = true;
      if (e.spansReplacement) spansReplacement = true;
      if (e.replacementUnpriced) replacementUnpriced.push(id);
      if (e.note && notes.indexOf(e.note) === -1) notes.push(e.note);
      var row = { zone: id, damage: it.damage, src: e.src, total: [0, 0], replace: !!e.replace, spansReplacement: !!e.spansReplacement, replacementUnpriced: !!e.replacementUnpriced, inspect: !!it.inspect };
      COMPONENTS.forEach(function (c) {
        if (!e[c]) return;
        var share = c === "combined" ? combinedShare : LABOR_SHARE[c];
        var k = 1 + share * (region.factor - 1);
        var v = [e[c][0] * k, e[c][1] * k];
        sums[c] = add(sums[c], v);
        row[c] = v;
        row.total = add(row.total, v);
      });
      row.total = roundR(row.total, cfg.roundTo || 50);
      if (e.days) {
        // Areas are worked on together: the longest job sets the pace,
        // each extra area adds up to half a day at the top of the range.
        days = [Math.max(days[0], e.days[0]), Math.max(days[1], e.days[1])];
      }
      priced++;
      return row;
    });
    if (priced > 1) days[1] += 0.5 * (priced - 1);

    var to = cfg.roundTo || 50;
    var lines = {};
    COMPONENTS.forEach(function (c) { if (sums[c][1] > 0) lines[c] = roundR(sums[c], to); });
    // The headline range is the sum of the displayed lines.
    var total = COMPONENTS.reduce(function (s, c) { return lines[c] ? add(s, lines[c]) : s; }, [0, 0]);

    // Confidence: 3 = high, 2 = medium, 1 = low. Sourced national
    // ranges start at medium until real quotes calibrate them.
    var score = cfg.status === "calibrated" ? 3 : 2;
    var factors = [];
    if (anyUnsure) { score--; factors.push("unsure_damage"); }
    if (input.analysisConfidence === "low") { score--; factors.push("photo_unclear"); }
    if (items.some(function (it) { return it.inspect; })) factors.push("inspection_advised");
    if (zones.length >= 4) { score--; factors.push("many_areas"); }
    if (major) { score -= 2; factors.push("major_damage"); }
    if (!year || !make) { score--; factors.push("vehicle_unknown"); }
    if (tier !== "mainstream") { score--; factors.push("tier_" + tier); }
    if ((cfg.largeVehicleTypes || []).indexOf(vtype) !== -1) { score--; factors.push("large_vehicle"); }
    if (unpriced.length) { score--; factors.push("unpriced_areas"); }
    if (proxies.length) factors.push("proxy_prices");
    if (replacementUnpriced.length) factors.push("replacement_unpriced");
    if (damages.indexOf("crack") !== -1 || anyReplace) factors.push("replacement_parts");
    factors.push(region.regional ? "regional_labor" : "national_rates");
    score = Math.max(1, score);

    var extras = [];
    if (sensorZones.length) extras.push({ id: "calibration", range: cfg.extras.calibration.range, src: cfg.extras.calibration.src });
    if (input.airbags) extras.push({ id: "airbags", range: null });
    if (input.structural) extras.push({ id: "structural", range: null });
    if (input.drivable === false) extras.push({ id: "towing", range: null });
    extras.push({ id: "rental", range: null });
    extras.push({ id: "hidden", range: null });
    if (sensorZones.length) cfg.extras.calibration.src.forEach(function (s) { sourceIds[s] = true; });

    var sources = Object.keys(sourceIds).filter(function (s) { return cfg.sources[s]; })
      .map(function (s) { var o = cfg.sources[s]; return { id: s, publisher: o.publisher, title: o.title, url: o.url, date: o.date, quality: o.quality }; });

    return {
      status: cfg.status,
      configVersion: cfg.version,
      total: total,
      lines: lines,
      days: priced ? [halfUp(days[0]), halfUp(days[1])] : null,
      confidence: score === 3 ? "high" : score === 2 ? "medium" : "low",
      tier: tier,
      vehicleType: vtype,
      major: major,
      damage: damage,
      region: region,
      zones: perZone,
      unpriced: unpriced,
      proxies: proxies,
      notes: notes,
      factors: factors,
      extras: extras,
      sources: sources,
    };
  }

  /**
   * Photo-analysis findings -> pricing items.
   * finding = { part, damage_type: "scratch" | "dent" | "crack_or_broken" | "unclear",
   *             severity: "minor" | "moderate" | "severe",
   *             likely_action: "repair" | "replace" | "inspect" }
   * The AI only says what it sees; the price always comes from the
   * sourced range for that part and damage type:
   *   replace or crack/broken -> the part's replacement entry ("crack")
   *   dent -> dent, scratch -> scratch
   *   unclear, or "inspect" with no clear damage type -> "unsure"
   *     (from the cheapest repair to the replacement)
   * A severe dent or scratch is priced as "unsure" too, so the range
   * reaches the replacement price.
   */
  function itemsFromFindings(findings) {
    var out = [], seen = {};
    (findings || []).forEach(function (f) {
      if (!f || typeof f.part !== "string" || seen[f.part]) return;
      seen[f.part] = true;
      var d;
      if (f.likely_action === "replace" || f.damage_type === "crack_or_broken") d = "crack";
      else if (f.damage_type === "dent" || f.damage_type === "scratch") d = f.severity === "severe" ? "unsure" : f.damage_type;
      else d = "unsure";
      out.push({ zone: f.part, damage: d, inspect: f.likely_action === "inspect" || f.severity === "severe" });
    });
    return out;
  }

  var api = { estimate: estimate, tierFor: tierFor, itemsFromFindings: itemsFromFindings };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_ESTIMATE = api;
})(this);
