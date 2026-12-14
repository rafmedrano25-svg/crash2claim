/**
 * Damage Repair Estimator — vehicle illustration
 * -----------------------------------------------------------------
 * A generic sedan (no brand marks) drawn as inline SVG in four
 * views. Each damage area is a path tagged data-zone; selected areas
 * are filled orange. Hotspot positions are in viewBox units
 * (360 x 170) and are turned into accessible HTML buttons by app.js.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var ZONES = {
    front_bumper: "Front bumper",
    hood: "Hood",
    windshield: "Windshield",
    headlights: "Headlights",
    roof: "Roof",
    rear_bumper: "Rear bumper",
    trunk: "Trunk",
    rear_window: "Rear window",
    taillights: "Taillights",
    left_front_fender: "Driver front fender",
    left_front_door: "Driver front door",
    left_rear_door: "Driver rear door",
    left_rear_quarter: "Driver rear quarter",
    left_mirror: "Driver mirror",
    right_front_fender: "Passenger front fender",
    right_front_door: "Passenger front door",
    right_rear_door: "Passenger rear door",
    right_rear_quarter: "Passenger rear quarter",
    right_mirror: "Passenger mirror",
  };

  var BG = "#f4f7fb";
  var GLASS = "#2b4466";

  function wheel(cx, cy) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="29" fill="' + BG + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="24" fill="#1b2533"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="14" fill="#c9d2dc"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="5" fill="#8a97a8"/>';
  }

  // Side view, car facing left. Zone ids use the {side} placeholder.
  var SIDE = {
    paths: [
      ["front_bumper", "M14 98 Q14 84 28 80 L42 79 L42 128 L24 128 Q14 122 14 110 Z"],
      ["{side}_front_fender", "M42 79 L120 77 L122 128 L42 128 Z"],
      ["{side}_front_door", "M122 82 L198 82 L198 128 L122 128 Z"],
      ["{side}_rear_door", "M198 82 L262 82 L258 128 L198 128 Z"],
      ["{side}_rear_quarter", "M262 82 L300 79 L334 80 L334 128 L258 128 Z"],
      ["rear_bumper", "M334 80 L340 81 Q348 86 346 100 L346 116 Q344 128 334 128 Z"],
      ["roof", "M158 46 Q206 36 254 44 L258 52 L154 52 Z"],
      ["{side}_mirror", "M116 70 L132 68 L134 80 L120 80 Z"],
    ],
    under:
      '<ellipse cx="180" cy="152" rx="160" ry="8" fill="#dfe5ee"/>' +
      // pillars and glass
      '<path d="M120 80 L156 50 L258 50 L298 80 Z" fill="#e6ebf2" stroke="#b9c4d2" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M130 80 L160 54 L196 54 L196 80 Z" fill="' + GLASS + '"/>' +
      '<path d="M202 80 L202 54 L252 54 L284 80 Z" fill="' + GLASS + '"/>',
    over:
      wheel(80, 128) + wheel(290, 128) +
      '<path d="M16 92 L30 88 L32 96 L18 98 Z" fill="#fff6d8" stroke="#b9c4d2"/>' +
      '<path d="M344 88 L336 87 L336 96 L345 97 Z" fill="#e8482a"/>' +
      '<path d="M164 100 L178 100 M232 100 L246 100" stroke="#8a97a8" stroke-width="3" stroke-linecap="round"/>',
    hotspots: {
      front_bumper: [28, 106], "{side}_front_fender": [84, 92], "{side}_front_door": [160, 104],
      "{side}_rear_door": [228, 104], "{side}_rear_quarter": [304, 96], rear_bumper: [340, 112],
      roof: [206, 44], "{side}_mirror": [126, 66],
    },
  };

  var FRONT = {
    paths: [
      ["windshield", "M110 80 L132 40 L228 40 L250 80 Z"],
      ["hood", "M78 98 L110 80 L250 80 L282 98 Z"],
      ["right_front_fender", "M62 100 L78 98 L72 114 L60 116 Z"],
      ["left_front_fender", "M298 100 L282 98 L288 114 L300 116 Z"],
      ["headlights", "M76 100 L122 100 L118 114 L70 114 Z M284 100 L238 100 L242 114 L290 114 Z"],
      ["front_bumper", "M60 118 L300 118 L302 142 Q302 150 292 150 L68 150 Q58 150 58 142 Z"],
      ["right_mirror", "M82 74 L104 72 L104 86 L84 88 Z"],
      ["left_mirror", "M278 74 L256 72 L256 86 L276 88 Z"],
    ],
    under:
      '<ellipse cx="180" cy="160" rx="140" ry="7" fill="#dfe5ee"/>' +
      '<rect x="64" y="132" width="34" height="30" rx="8" fill="#1b2533"/><rect x="262" y="132" width="34" height="30" rx="8" fill="#1b2533"/>' +
      '<path d="M104 82 L128 36 L232 36 L256 82 Z" fill="#e6ebf2" stroke="#b9c4d2" stroke-width="1.5" stroke-linejoin="round"/>',
    over:
      '<rect x="138" y="104" width="84" height="12" rx="4" fill="#33445c"/>' +
      '<rect x="128" y="126" width="104" height="14" rx="5" fill="#33445c"/>',
    hotspots: {
      windshield: [180, 60], hood: [180, 90], headlights: [96, 107], front_bumper: [180, 146],
      right_front_fender: [64, 92], left_front_fender: [296, 92], right_mirror: [90, 66], left_mirror: [270, 66],
    },
  };

  var REAR = {
    paths: [
      ["rear_window", "M114 80 L134 44 L226 44 L246 80 Z"],
      ["trunk", "M82 98 L114 80 L246 80 L278 98 Z"],
      ["left_rear_quarter", "M62 100 L82 98 L74 116 L60 116 Z"],
      ["right_rear_quarter", "M298 100 L278 98 L286 116 L300 116 Z"],
      ["taillights", "M70 100 L120 100 L118 112 L66 114 Z M290 100 L240 100 L242 112 L294 114 Z"],
      ["rear_bumper", "M60 118 L300 118 L302 142 Q302 150 292 150 L68 150 Q58 150 58 142 Z"],
    ],
    under:
      '<ellipse cx="180" cy="160" rx="140" ry="7" fill="#dfe5ee"/>' +
      '<rect x="64" y="132" width="34" height="30" rx="8" fill="#1b2533"/><rect x="262" y="132" width="34" height="30" rx="8" fill="#1b2533"/>' +
      '<path d="M108 82 L130 40 L230 40 L252 82 Z" fill="#e6ebf2" stroke="#b9c4d2" stroke-width="1.5" stroke-linejoin="round"/>',
    over: '<rect x="150" y="126" width="60" height="12" rx="3" fill="#ffffff" stroke="#b9c4d2"/>',
    hotspots: {
      rear_window: [180, 62], trunk: [180, 90], taillights: [94, 107], rear_bumper: [180, 146],
      left_rear_quarter: [62, 92], right_rear_quarter: [298, 92],
    },
  };

  function sideView(side) {
    var map = function (id) { return id.replace("{side}", side); };
    var hs = {};
    Object.keys(SIDE.hotspots).forEach(function (k) {
      var p = SIDE.hotspots[k];
      hs[map(k)] = side === "right" ? [360 - p[0], p[1]] : p;
    });
    return {
      paths: SIDE.paths.map(function (p) { return [map(p[0]), p[1]]; }),
      under: SIDE.under, over: SIDE.over, hotspots: hs,
      mirror: side === "right",
    };
  }

  var VIEWS = [
    { id: "front", label: "Front", art: FRONT },
    { id: "left", label: "Driver side", art: sideView("left") },
    { id: "rear", label: "Rear", art: REAR },
    { id: "right", label: "Passenger side", art: sideView("right") },
  ];

  function svg(view, selected) {
    var a = view.art;
    var body = a.under + a.paths.map(function (p) {
      var on = selected.indexOf(p[0]) !== -1;
      return '<path data-zone="' + p[0] + '" d="' + p[1] + '" fill="' + (on ? "#ff6a3d" : "#e6ebf2") +
        '" stroke="' + (on ? "#e8482a" : "#b9c4d2") + '" stroke-width="1.5" stroke-linejoin="round"/>';
    }).join("") + a.over;
    if (a.mirror) body = '<g transform="translate(360 0) scale(-1 1)">' + body + "</g>";
    return '<svg class="est-car-svg" viewBox="0 0 360 170" aria-hidden="true" focusable="false">' + body + "</svg>";
  }

  var api = { ZONES: ZONES, VIEWS: VIEWS, svg: svg };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_CAR = api;
})(this);
