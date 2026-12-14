/**
 * Damage Repair Estimator — vehicle types and damage areas
 * -----------------------------------------------------------------
 * The parts the photo analysis can report, per vehicle type, with
 * their display names. Used by the browser (window.C2C_ZONES), by
 * netlify/functions/analyze-damage.js (allowed part ids in the AI
 * response) and by the tests.
 *
 * PRICED parts map to sourced ranges in estimator/pricing.config.js
 * (config.zones). OTHER parts are recognised but never priced: they
 * always need an in-person inspection.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var LABELS = {
    front_bumper: "Front bumper", rear_bumper: "Rear bumper",
    hood: "Hood", trunk: "Trunk lid", roof: "Roof",
    windshield: "Windshield", rear_window: "Rear window",
    headlights: "Headlight", taillights: "Tail light",
    left_front_fender: "Driver-side front fender", right_front_fender: "Passenger-side front fender",
    left_front_door: "Driver front door", left_rear_door: "Driver-side rear door",
    right_front_door: "Passenger front door", right_rear_door: "Passenger-side rear door",
    left_rear_quarter: "Driver-side rear quarter panel", right_rear_quarter: "Passenger-side rear quarter panel",
    left_mirror: "Driver mirror", right_mirror: "Passenger mirror",
    liftgate: "Liftgate", tailgate: "Tailgate",
    left_bed_side: "Driver-side truck bed", right_bed_side: "Passenger-side truck bed",
    moto_front_wheel: "Front wheel", moto_front_fender: "Front fender", moto_fork: "Front fork",
    moto_headlight: "Headlight", moto_fairing: "Fairing & windscreen", moto_handlebar: "Handlebars & mirrors",
    moto_tank: "Fuel tank", moto_seat: "Seat", moto_side_cover: "Side cover", moto_exhaust: "Exhaust",
    moto_rear_fender: "Rear fender & tail light", moto_rear_wheel: "Rear wheel",
    // Recognised, never priced.
    grille: "Grille", wheel_tire: "Wheel or tire", suspension: "Suspension or steering",
    frame_structure: "Frame or structure", airbag: "Airbags", interior: "Interior",
    engine_bay: "Engine bay or radiator", rocker_panel: "Rocker panel", moto_frame: "Frame",
    moto_engine: "Engine", other: "Other part",
  };

  var CAR_BODY = ["front_bumper", "hood", "windshield", "headlights", "roof", "rear_bumper", "rear_window", "taillights",
    "left_front_fender", "right_front_fender", "left_front_door", "left_rear_door", "right_front_door", "right_rear_door",
    "left_mirror", "right_mirror"];
  var CAR_OTHER = ["grille", "wheel_tire", "suspension", "frame_structure", "airbag", "interior", "engine_bay", "rocker_panel", "other"];

  var TYPES = {
    sedan: { label: "Sedan", priced: CAR_BODY.concat(["trunk", "left_rear_quarter", "right_rear_quarter"]), other: CAR_OTHER },
    suv: { label: "SUV", priced: CAR_BODY.concat(["liftgate", "left_rear_quarter", "right_rear_quarter"]), other: CAR_OTHER },
    pickup: { label: "Pickup", priced: CAR_BODY.concat(["tailgate", "left_bed_side", "right_bed_side"]), other: CAR_OTHER },
    // No verified motorcycle repair prices yet: every part is listed for
    // inspection (pricing.config.js kind "moto" is unpriced).
    motorcycle: { label: "Motorcycle", priced: ["moto_front_wheel", "moto_front_fender", "moto_fork", "moto_headlight", "moto_fairing",
      "moto_handlebar", "moto_tank", "moto_seat", "moto_side_cover", "moto_exhaust", "moto_rear_fender", "moto_rear_wheel"],
      other: ["moto_frame", "moto_engine", "suspension", "other"] },
  };
  var TYPE_IDS = ["sedan", "suv", "pickup", "motorcycle"];

  function partsFor(type) {
    var t = TYPES[type] || TYPES.sedan;
    return t.priced.concat(t.other);
  }

  // Selection-card icons (line art, 40 x 24).
  var ICONS = {
    sedan: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 16v-3l4-1 6-5h12l6 5 5 1v3z"/><circle cx="11" cy="17" r="3" fill="#fff"/><circle cx="29" cy="17" r="3" fill="#fff"/></svg>',
    suv: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 17v-5l4-1 4-6h21l3 6 2 1v5z"/><circle cx="11" cy="17" r="3" fill="#fff"/><circle cx="29" cy="17" r="3" fill="#fff"/></svg>',
    pickup: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M2 17v-5l4-1 4-6h10v6h18v6z"/><circle cx="10" cy="17" r="3" fill="#fff"/><circle cx="30" cy="17" r="3" fill="#fff"/></svg>',
    motorcycle: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="16" r="5"/><circle cx="32" cy="16" r="5"/><path d="M8 16l5-9h4M15 11h9l3 5M24 11l-3-3h-3M27 11h6"/></svg>',
  };

  var api = { LABELS: LABELS, TYPES: TYPES, TYPE_IDS: TYPE_IDS, ICONS: ICONS, partsFor: partsFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_ZONES = api;
})(this);
