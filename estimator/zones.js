/**
 * Damage Repair Estimator — vehicle types and damage areas
 * -----------------------------------------------------------------
 * The damage-area buttons each vehicle type offers, in display order
 * (front to back). Each id is a zone in estimator/pricing.config.js,
 * which maps it to a sourced price range. Left and right sides price
 * the same, so the buttons don't ask which side.
 * Used by the browser (window.C2C_ZONES) and the tests.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var LABELS = {
    front_bumper: "Front bumper", hood: "Hood", headlights: "Headlight", windshield: "Windshield",
    left_front_fender: "Front fender", left_front_door: "Door", left_mirror: "Side mirror", roof: "Roof",
    left_rear_quarter: "Rear quarter panel", left_bed_side: "Truck bed side",
    trunk: "Trunk", liftgate: "Liftgate", tailgate: "Tailgate",
    rear_window: "Rear window", taillights: "Tail light", rear_bumper: "Rear bumper",
    moto_fairing: "Fairing & windscreen", moto_headlight: "Headlight", moto_front_fender: "Front fender",
    moto_front_wheel: "Front wheel", moto_fork: "Front fork", moto_handlebar: "Handlebars & mirrors",
    moto_tank: "Fuel tank", moto_seat: "Seat", moto_side_cover: "Side cover", moto_exhaust: "Exhaust",
    moto_rear_fender: "Rear fender & tail light", moto_rear_wheel: "Rear wheel",
  };

  var FRONT = ["front_bumper", "hood", "headlights", "windshield", "left_front_fender", "left_front_door", "left_mirror", "roof"];
  var REAR = ["rear_window", "taillights", "rear_bumper"];

  var TYPES = {
    sedan: { label: "Sedan", areas: FRONT.concat(["left_rear_quarter", "trunk"], REAR) },
    suv: { label: "SUV", areas: FRONT.concat(["left_rear_quarter", "liftgate"], REAR) },
    pickup: { label: "Pickup", areas: FRONT.concat(["left_bed_side", "tailgate"], REAR) },
    // No verified motorcycle repair prices yet: results say an
    // inspection is needed (pricing.config.js kind "moto" is unpriced).
    motorcycle: { label: "Motorcycle", areas: ["moto_fairing", "moto_headlight", "moto_front_fender", "moto_front_wheel", "moto_fork",
      "moto_handlebar", "moto_tank", "moto_seat", "moto_side_cover", "moto_exhaust", "moto_rear_fender", "moto_rear_wheel"] },
  };
  var TYPE_IDS = ["sedan", "suv", "pickup", "motorcycle"];

  // Selection-card icons (line art, 40 x 24).
  var ICONS = {
    sedan: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 16v-3l4-1 6-5h12l6 5 5 1v3z"/><circle cx="11" cy="17" r="3" fill="#fff"/><circle cx="29" cy="17" r="3" fill="#fff"/></svg>',
    suv: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 17v-5l4-1 4-6h21l3 6 2 1v5z"/><circle cx="11" cy="17" r="3" fill="#fff"/><circle cx="29" cy="17" r="3" fill="#fff"/></svg>',
    pickup: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M2 17v-5l4-1 4-6h10v6h18v6z"/><circle cx="10" cy="17" r="3" fill="#fff"/><circle cx="30" cy="17" r="3" fill="#fff"/></svg>',
    motorcycle: '<svg viewBox="0 0 40 24" width="48" height="29" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="16" r="5"/><circle cx="32" cy="16" r="5"/><path d="M8 16l5-9h4M15 11h9l3 5M24 11l-3-3h-3M27 11h6"/></svg>',
  };

  var api = { LABELS: LABELS, TYPES: TYPES, TYPE_IDS: TYPE_IDS, ICONS: ICONS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_ZONES = api;
})(this);
