/**
 * Damage Repair Estimator — pricing data
 * -----------------------------------------------------------------
 * ALL NUMBERS IN THIS FILE ARE SAMPLE VALUES FOR THE PREVIEW.
 * They are placeholders chosen only so the interface can be
 * exercised end to end. They are NOT sourced from repair-industry
 * data and must not be shown to the public as real estimates.
 *
 * Before launch, replace every value with sourced data and record
 * each source in `sources`, then set `status` to "sourced". While
 * status is anything else, the results screen shows a "Sample data"
 * label and the page stays noindex.
 *
 * The pricing engine (estimator/pricing.js) reads ONLY this file, so
 * rates can change without touching the interface.
 *
 * Units: USD, labor in hours. Every range is [low, high].
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var CONFIG = {
    status: "sample", // "sample" | "sourced"
    version: "sample-2026-12-14",
    sources: [], // e.g. { what: "labor rates", source: "...", date: "..." }

    // Body-shop labor rate per hour, before regional adjustment.
    laborRate: [60, 90],

    // Regional labor multiplier by the first digit of the ZIP code.
    // 1.0 everywhere until sourced regional data is available.
    regionByZipFirstDigit: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 9: 1 },

    // Paint and materials cost per refinish hour.
    paintMaterialsPerHour: [35, 55],

    // Parts price multiplier by vehicle tier (see makeTiers).
    tierPartsMultiplier: { economy: 0.9, mainstream: 1, premium: 1.35, luxury: 1.7 },
    makeTiers: {
      premium: ["Acura", "Audi", "Buick", "Cadillac", "Genesis", "Infiniti", "Lexus", "Lincoln", "Volvo"],
      luxury: ["BMW", "Jaguar", "Land Rover", "Maserati", "Mercedes-Benz", "Porsche", "Tesla"],
      economy: ["Kia", "Mitsubishi", "Nissan", "Hyundai"],
    },

    // Per damaged area. part = replacement part price range.
    // repairHours = labor to repair in place, by damage type.
    // replaceHours = labor to remove and replace. paintHours = refinish.
    // paint: false for glass and lights.
    zones: {
      front_bumper:      { part: [250, 650], repairHours: { scratch: [1, 2], dent: [1.5, 3] }, replaceHours: [1.5, 3], paintHours: [2, 3.5], paint: true },
      hood:              { part: [300, 900], repairHours: { scratch: [1, 2], dent: [2, 4] }, replaceHours: [1, 2], paintHours: [2.5, 4], paint: true },
      windshield:        { part: [250, 600], repairHours: { scratch: [0.5, 1], dent: [0.5, 1] }, replaceHours: [1.5, 2.5], paintHours: [0, 0], paint: false },
      headlights:        { part: [200, 700], repairHours: { scratch: [0.5, 1], dent: [0.5, 1] }, replaceHours: [0.5, 1.5], paintHours: [0, 0], paint: false },
      roof:              { part: [500, 1200], repairHours: { scratch: [1, 2], dent: [3, 6] }, replaceHours: [8, 14], paintHours: [3, 4.5], paint: true },
      rear_bumper:       { part: [250, 650], repairHours: { scratch: [1, 2], dent: [1.5, 3] }, replaceHours: [1.5, 3], paintHours: [2, 3.5], paint: true },
      trunk:             { part: [300, 900], repairHours: { scratch: [1, 2], dent: [2, 4] }, replaceHours: [1, 2], paintHours: [2.5, 4], paint: true },
      rear_window:       { part: [200, 500], repairHours: { scratch: [0.5, 1], dent: [0.5, 1] }, replaceHours: [1.5, 2.5], paintHours: [0, 0], paint: false },
      taillights:        { part: [150, 500], repairHours: { scratch: [0.5, 1], dent: [0.5, 1] }, replaceHours: [0.5, 1], paintHours: [0, 0], paint: false },
      left_front_fender: { part: [200, 600], repairHours: { scratch: [1, 2], dent: [1.5, 3.5] }, replaceHours: [1.5, 3], paintHours: [2, 3], paint: true },
      left_front_door:   { part: [400, 1100], repairHours: { scratch: [1, 2], dent: [2, 4] }, replaceHours: [2.5, 4], paintHours: [2.5, 3.5], paint: true },
      left_rear_door:    { part: [400, 1100], repairHours: { scratch: [1, 2], dent: [2, 4] }, replaceHours: [2.5, 4], paintHours: [2.5, 3.5], paint: true },
      left_rear_quarter: { part: [400, 1200], repairHours: { scratch: [1, 2], dent: [2.5, 5] }, replaceHours: [8, 14], paintHours: [2.5, 4], paint: true },
      left_mirror:       { part: [100, 450], repairHours: { scratch: [0.3, 0.8], dent: [0.5, 1] }, replaceHours: [0.5, 1], paintHours: [0.5, 1], paint: true },
      right_front_fender:{ part: [200, 600], repairHours: { scratch: [1, 2], dent: [1.5, 3.5] }, replaceHours: [1.5, 3], paintHours: [2, 3], paint: true },
      right_front_door:  { part: [400, 1100], repairHours: { scratch: [1, 2], dent: [2, 4] }, replaceHours: [2.5, 4], paintHours: [2.5, 3.5], paint: true },
      right_rear_door:   { part: [400, 1100], repairHours: { scratch: [1, 2], dent: [2, 4] }, replaceHours: [2.5, 4], paintHours: [2.5, 3.5], paint: true },
      right_rear_quarter:{ part: [400, 1200], repairHours: { scratch: [1, 2], dent: [2.5, 5] }, replaceHours: [8, 14], paintHours: [2.5, 4], paint: true },
      right_mirror:      { part: [100, 450], repairHours: { scratch: [0.3, 0.8], dent: [0.5, 1] }, replaceHours: [0.5, 1], paintHours: [0.5, 1], paint: true },
    },

    // Major damage (airbags deployed or not drivable): labor multiplier
    // for possible structural work, applied on top of the area totals.
    majorLaborMultiplier: [1.2, 1.6],

    // Potential costs listed separately (not added to the range).
    extras: {
      adasCalibration: { range: [150, 600], fromModelYear: 2018, zones: ["front_bumper", "rear_bumper", "windshield", "left_mirror", "right_mirror"] },
      airbags: { range: [1000, 3500] },
      towing: { range: [75, 250] },
      rentalPerDay: { range: [35, 70] },
    },

    // Results are rounded to this many dollars.
    roundTo: 50,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CONFIG;
  else root.C2C_PRICING = CONFIG;
})(this);
