/**
 * Damage Repair Estimator — pricing engine
 * -----------------------------------------------------------------
 * Pure function, no DOM and no network. Reads only the pricing
 * config (estimator/pricing.config.js), so rates can change without
 * touching the interface. Works in the browser (window.C2C_ESTIMATE)
 * and in Node (require), for tests.
 *
 * estimate(input, config) -> result
 *   input = {
 *     zones: ["front_bumper", ...],
 *     damage: "scratch" | "dent" | "crack" | "unsure",
 *     airbags: boolean, drivable: boolean,
 *     vehicle: { year: 2021, make: "Honda", model: "Civic" },
 *     zip: "33432"
 *   }
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  function add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k]; }
  function mulR(a, r) { return [a[0] * r[0], a[1] * r[1]]; }
  function round(v, to) { return Math.max(0, Math.round(v / to) * to); }
  function roundR(r, to) {
    var lo = round(r[0], to), hi = round(r[1], to);
    if (hi < lo) hi = lo;
    if (hi === lo && hi > 0) hi = lo + to;
    return [lo, hi];
  }

  function tierFor(make, cfg) {
    var m = String(make || "").toLowerCase();
    var tiers = cfg.makeTiers || {};
    for (var t in tiers) {
      if (tiers[t].some(function (x) { return x.toLowerCase() === m; })) return t;
    }
    return "mainstream";
  }

  // Labor hours, part cost and paint hours for one area and damage type.
  function zoneCost(z, damage) {
    var zero = [0, 0];
    if (damage === "crack") return { parts: z.part, hours: z.replaceHours, paint: z.paint ? z.paintHours : zero, replaced: true };
    var hours = z.repairHours[damage] || z.repairHours.dent;
    var paintFactor = damage === "scratch" ? 0.75 : 1;
    return { parts: zero, hours: hours, paint: z.paint ? mul(z.paintHours, paintFactor) : zero, replaced: false };
  }

  function estimate(input, cfg) {
    if (!cfg) throw new Error("pricing config required");
    var zones = (input.zones || []).filter(function (id) { return cfg.zones[id]; });
    if (!zones.length) throw new Error("select at least one damaged area");
    var damage = input.damage || "unsure";
    var major = !!input.airbags || input.drivable === false;
    var year = Number(input.vehicle && input.vehicle.year) || null;
    var make = input.vehicle && input.vehicle.make;
    var tier = tierFor(make, cfg);
    var zipDigit = /^\d{5}$/.test(String(input.zip || "")) ? String(input.zip)[0] : null;
    var region = zipDigit != null ? cfg.regionByZipFirstDigit[zipDigit] || 1 : 1;
    var rate = mul(cfg.laborRate, region);
    var partsK = cfg.tierPartsMultiplier[tier] || 1;

    var parts = [0, 0], hours = [0, 0], paintHours = [0, 0];
    var perZone = zones.map(function (id) {
      var z = cfg.zones[id];
      var c;
      if (damage === "unsure") {
        // Not sure: from a repair (dent) to a replacement (crack).
        var lo = zoneCost(z, "dent"), hi = zoneCost(z, "crack");
        c = { parts: [lo.parts[0], hi.parts[1]], hours: [Math.min(lo.hours[0], hi.hours[0]), Math.max(lo.hours[1], hi.hours[1])], paint: [lo.paint[0], Math.max(lo.paint[1], hi.paint[1])] };
      } else {
        c = zoneCost(z, damage);
      }
      var p = mul(c.parts, partsK);
      parts = add(parts, p);
      hours = add(hours, c.hours);
      paintHours = add(paintHours, c.paint);
      return { zone: id, parts: p, hours: c.hours, paintHours: c.paint };
    });

    if (major) hours = mulR(hours, cfg.majorLaborMultiplier);

    var labor = mulR(hours, rate);
    var paint = add(mulR(paintHours, rate), mulR(paintHours, cfg.paintMaterialsPerHour));
    var to = cfg.roundTo || 50;
    parts = roundR(parts, to);
    labor = roundR(labor, to);
    paint = roundR(paint, to);
    // The headline range is the sum of the displayed lines.
    var total = add(add(parts, labor), paint);

    // Confidence: 3 = high, 2 = medium, 1 = low.
    var score = 3;
    var factors = [];
    if (damage === "unsure") { score--; factors.push("unsure_damage"); }
    if (zones.length >= 4) { score--; factors.push("many_areas"); }
    if (major) { score -= 2; factors.push("major_damage"); }
    if (!year || !make) { score--; factors.push("vehicle_unknown"); }
    if (tier !== "mainstream") factors.push("tier_" + tier);
    if (damage === "crack") factors.push("replacement_parts");
    score = Math.max(1, score);
    // Lower confidence widens the top of the range.
    var widen = 1 + (3 - score) * 0.15;
    total = [total[0], total[1] * widen];

    var extras = [];
    var adas = cfg.extras.adasCalibration;
    if (year && year >= adas.fromModelYear && zones.some(function (z) { return adas.zones.indexOf(z) !== -1; })) {
      extras.push({ id: "adas", range: adas.range });
    }
    if (input.airbags) extras.push({ id: "airbags", range: cfg.extras.airbags.range });
    if (input.drivable === false) extras.push({ id: "towing", range: cfg.extras.towing.range });
    extras.push({ id: "rental", range: cfg.extras.rentalPerDay.range, perDay: true });
    extras.push({ id: "hidden", range: null });

    return {
      status: cfg.status,
      configVersion: cfg.version,
      total: roundR(total, to),
      parts: parts,
      labor: labor,
      paint: paint,
      laborHours: [Math.round(hours[0] * 10) / 10, Math.round(hours[1] * 10) / 10],
      confidence: score === 3 ? "high" : score === 2 ? "medium" : "low",
      tier: tier,
      major: major,
      zones: perZone,
      factors: factors,
      extras: extras,
    };
  }

  var api = { estimate: estimate, tierFor: tierFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_ESTIMATE = api;
})(this);
