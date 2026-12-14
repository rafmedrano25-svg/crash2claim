/**
 * Damage Repair Estimator — vehicle illustration
 * -----------------------------------------------------------------
 * A generic, unbranded sedan drawn as layered inline SVG in four
 * views, with pearl-white paint gradients, tinted glass, alloy
 * wheels, lights and a soft ground shadow for a premium 3D look.
 *
 * Every damage area is a path tagged data-zone. Selected areas get
 * the orange paint gradient; a shared shading layer on top keeps the
 * light and shadow consistent whether a panel is selected or not.
 * Hotspot positions are in viewBox units (W x H) and are turned into
 * accessible HTML buttons by app.js.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var W = 400, H = 200;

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

  // Zones that are glass or lights use their own material when not selected.
  var MATERIAL = { windshield: "glass", rear_window: "glass", headlights: "lamp", taillights: "tail" };

  // Mirror an absolute M/L/Q/C/Z path left-to-right across the viewBox.
  function flip(d) {
    var n = 0;
    return d.replace(/-?\d+(\.\d+)?/g, function (v) {
      var out = n % 2 === 0 ? String(Math.round((W - parseFloat(v)) * 10) / 10) : v;
      n++;
      return out;
    });
  }
  function both(d) { return [d, flip(d)]; }

  var DEFS =
    "<defs>" +
    '<linearGradient id="c2cPaint" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#f1f4f8"/><stop offset=".8" stop-color="#d9e0e9"/><stop offset="1" stop-color="#c3ccd8"/></linearGradient>' +
    '<linearGradient id="c2cSel" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffa27a"/><stop offset=".5" stop-color="#ff6a3d"/><stop offset="1" stop-color="#e04a22"/></linearGradient>' +
    '<linearGradient id="c2cGlass" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#5d7798"/><stop offset=".38" stop-color="#2c4364"/><stop offset=".4" stop-color="#3b5579"/><stop offset=".55" stop-color="#22385a"/><stop offset="1" stop-color="#16263f"/></linearGradient>' +
    '<linearGradient id="c2cLamp" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#dfeaf6"/><stop offset="1" stop-color="#a9bbd0"/></linearGradient>' +
    '<linearGradient id="c2cTail" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ff7a7a"/><stop offset=".5" stop-color="#d42a2a"/><stop offset="1" stop-color="#8e1616"/></linearGradient>' +
    '<linearGradient id="c2cShade" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#0b1b33" stop-opacity="0"/><stop offset=".55" stop-color="#0b1b33" stop-opacity="0"/><stop offset="1" stop-color="#0b1b33" stop-opacity=".22"/></linearGradient>' +
    '<linearGradient id="c2cTrim" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#3a4656"/><stop offset="1" stop-color="#111821"/></linearGradient>' +
    '<radialGradient id="c2cTire" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#3a4250"/><stop offset=".75" stop-color="#1a1f27"/><stop offset="1" stop-color="#0d1015"/></radialGradient>' +
    '<radialGradient id="c2cRim" cx=".42" cy=".36" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#d4dbe4"/><stop offset="1" stop-color="#7d8a9b"/></radialGradient>' +
    '<filter id="c2cBlur" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="4"/></filter>' +
    "</defs>";

  function shadow(cx, cy, rx) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="8" fill="#0b1b33" opacity=".22" filter="url(#c2cBlur)"/>';
  }

  // Side-view alloy wheel.
  function wheel(cx, cy) {
    var spokes = "";
    for (var i = 0; i < 5; i++) {
      spokes += '<path d="M' + cx + " " + (cy - 4) + " L" + (cx - 3.2) + " " + (cy - 17) + " L" + (cx + 3.2) + " " + (cy - 17) + ' Z" fill="#aeb9c6" transform="rotate(' + i * 72 + " " + cx + " " + cy + ')"/>';
    }
    return '<circle cx="' + cx + '" cy="' + cy + '" r="27" fill="url(#c2cTire)"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="19" fill="url(#c2cRim)"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="15.5" fill="#56616f"/>' + spokes +
      '<circle cx="' + cx + '" cy="' + cy + '" r="19" fill="none" stroke="#eef2f6" stroke-width="1.2"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#e3e8ee" stroke="#7d8a9b"/>';
  }

  /* ---------------- Side view (car faces left) ---------------- */
  var SIDE_BODY = "M18 112 Q16 96 30 90 L50 88 L132 84 L176 50 Q220 38 262 42 L326 88 L364 90 L376 92 Q386 98 386 112 L386 134 Q384 150 366 152 L34 152 Q20 148 18 134 Z";
  var SIDE = {
    paths: [
      ["front_bumper", "M18 112 Q16 96 30 90 L50 88 L52 152 L34 152 Q20 148 18 134 Z"],
      ["{side}_front_fender", "M50 88 L132 84 L134 152 L126 152 A34 34 0 0 0 58 152 L52 152 Z"],
      ["{side}_front_door", "M134 92 L214 92 L214 156 L136 156 Z"],
      ["{side}_rear_door", "M214 92 L284 92 L284 140 Q281 151 277 156 L214 156 Z"],
      ["{side}_rear_quarter", "M284 92 L326 88 L364 90 L366 152 L346 152 A34 34 0 0 0 278 152 L284 140 Z"],
      ["rear_bumper", "M364 90 L376 92 Q386 98 386 112 L386 134 Q384 150 366 152 Z"],
      ["roof", "M166 55 Q171 51 178 48 Q220 37 264 41 Q272 46 280 55 L258 51 L210 52 L184 55 Z"],
      ["{side}_mirror", "M126 80 Q128 70 144 69 L150 81 L132 85 Z"],
    ],
    under:
      shadow(200, 178, 190) +
      '<circle cx="92" cy="152" r="33" fill="#141b25"/><circle cx="312" cy="152" r="33" fill="#141b25"/>' +
      // Greenhouse (pillars) and glass
      '<path d="M132 90 Q150 62 178 48 Q220 37 264 41 Q298 60 328 92 Z" fill="url(#c2cPaint)" stroke="#a5b1c0" stroke-width="1"/>' +
      '<path d="M146 90 Q160 68 184 55 L210 52 L210 90 Z" fill="url(#c2cGlass)"/>' +
      '<path d="M218 90 L218 52 L258 51 Q282 66 308 90 Z" fill="url(#c2cGlass)"/>' +
      '<path d="M210 52 L218 52 L218 90 L210 90 Z" fill="#1b2430"/>',
    over:
      // Lights
      '<path d="M21 101 Q25 93 38 91 L50 90 L50 101 L24 105 Z" fill="url(#c2cLamp)" stroke="#8fa0b4" stroke-width=".8"/>' +
      '<path d="M367 93 L378 95 Q384 99 384 107 L367 105 Z" fill="url(#c2cTail)"/>' +
      // Sill, handles, character line and reflections
      '<path d="M136 156 L277 156 L274 163 L139 163 Z" fill="url(#c2cTrim)"/>' +
      '<rect x="188" y="101" width="16" height="4" rx="2" fill="#c3ccd8" stroke="#94a2b3" stroke-width=".6"/>' +
      '<rect x="258" y="101" width="16" height="4" rx="2" fill="#c3ccd8" stroke="#94a2b3" stroke-width=".6"/>' +
      '<path d="M40 108 Q200 99 380 104" fill="none" stroke="#ffffff" stroke-opacity=".85" stroke-width="2"/>' +
      '<path d="M156 86 Q166 70 186 60" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M226 86 L226 58" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="7"/>' +
      wheel(92, 152) + wheel(312, 152),
    shade: SIDE_BODY,
    hotspots: {
      front_bumper: [32, 120], "{side}_front_fender": [94, 102], "{side}_front_door": [174, 124],
      "{side}_rear_door": [248, 124], "{side}_rear_quarter": [326, 106], rear_bumper: [378, 124],
      roof: [222, 36], "{side}_mirror": [138, 66],
    },
  };

  /* ---------------- Front view ---------------- */
  var FRONT_BODY = "M60 126 Q60 110 66 106 L86 102 L126 86 L146 42 Q200 34 254 42 L274 86 L314 102 L334 106 Q340 110 340 126 L340 152 Q340 162 328 162 L72 162 Q60 162 60 152 Z";
  var FRONT = {
    paths: [
      ["windshield", "M130 86 L152 47 Q200 41 248 47 L270 86 Z"],
      ["hood", "M86 104 L128 87 L272 87 L314 104 Q200 112 86 104 Z"],
      ["right_front_fender", "M64 110 Q66 106 86 103 Q92 110 88 121 L62 125 Q61 116 64 110 Z"],
      ["left_front_fender", flip("M64 110 Q66 106 86 103 Q92 110 88 121 L62 125 Q61 116 64 110 Z")],
      ["headlights", "M90 108 Q120 112 152 112 L148 124 Q114 125 86 122 Z " + flip("M90 108 Q120 112 152 112 L148 124 Q114 125 86 122 Z")],
      ["front_bumper", "M62 126 Q200 133 338 126 L340 151 Q340 161 328 161 L72 161 Q60 161 60 151 Z"],
      ["right_mirror", "M86 80 Q94 71 116 73 L118 88 L93 90 Q84 88 86 80 Z"],
      ["left_mirror", flip("M86 80 Q94 71 116 73 L118 88 L93 90 Q84 88 86 80 Z")],
    ],
    under:
      shadow(200, 180, 160) +
      '<rect x="70" y="140" width="40" height="38" rx="9" fill="url(#c2cTire)"/><rect x="290" y="140" width="40" height="38" rx="9" fill="url(#c2cTire)"/>' +
      '<path d="M120 90 L146 42 Q200 34 254 42 L280 90 Z" fill="url(#c2cPaint)" stroke="#aeb9c7" stroke-width="1"/>',
    over:
      '<path d="M162 115 L238 115 L234 129 L166 129 Z" fill="url(#c2cTrim)"/>' +
      '<path d="M168 119 L232 119 M170 124 L230 124" stroke="#6b7889" stroke-width="1.2"/>' +
      '<path d="M138 141 L262 141 L255 154 L145 154 Z" fill="url(#c2cTrim)"/>' +
      '<rect x="176" y="145" width="48" height="10" rx="2" fill="#ffffff" stroke="#aeb9c7" stroke-width=".8"/>' +
      '<path d="M158 60 Q176 50 200 48" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M100 103 Q200 109 300 103" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="1.6"/>',
    shade: FRONT_BODY,
    hotspots: {
      windshield: [200, 66], hood: [200, 97], headlights: [118, 117], front_bumper: [200, 136],
      right_front_fender: [68, 100], left_front_fender: [332, 100], right_mirror: [100, 68], left_mirror: [300, 68],
    },
  };

  /* ---------------- Rear view ---------------- */
  var REAR = {
    paths: [
      ["rear_window", "M134 86 L154 50 Q200 44 246 50 L266 86 Z"],
      ["trunk", "M88 104 L130 87 L270 87 L312 104 Q200 113 88 104 Z"],
      ["left_rear_quarter", "M64 110 Q66 106 88 103 Q94 110 90 121 L62 125 Q61 116 64 110 Z"],
      ["right_rear_quarter", flip("M64 110 Q66 106 88 103 Q94 110 90 121 L62 125 Q61 116 64 110 Z")],
      ["taillights", "M92 108 Q124 112 158 112 L154 122 Q118 124 88 121 Z " + flip("M92 108 Q124 112 158 112 L154 122 Q118 124 88 121 Z")],
      ["rear_bumper", "M62 126 Q200 133 338 126 L340 151 Q340 161 328 161 L72 161 Q60 161 60 151 Z"],
    ],
    under:
      shadow(200, 180, 160) +
      '<rect x="70" y="140" width="40" height="38" rx="9" fill="url(#c2cTire)"/><rect x="290" y="140" width="40" height="38" rx="9" fill="url(#c2cTire)"/>' +
      '<path d="M124 90 L148 46 Q200 38 252 46 L276 90 Z" fill="url(#c2cPaint)" stroke="#aeb9c7" stroke-width="1"/>',
    over:
      '<rect x="176" y="132" width="48" height="13" rx="2" fill="#ffffff" stroke="#aeb9c7" stroke-width=".8"/>' +
      '<path d="M150 150 L250 150 L246 157 L154 157 Z" fill="url(#c2cTrim)"/>' +
      '<ellipse cx="282" cy="160" rx="8" ry="3.5" fill="#5f6b7a" stroke="#2b3340"/>' +
      '<path d="M162 64 Q178 55 200 53" fill="none" stroke="#ffffff" stroke-opacity=".3" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M100 104 Q200 110 300 104" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="1.6"/>',
    shade: FRONT_BODY,
    hotspots: {
      rear_window: [200, 68], trunk: [200, 97], taillights: [122, 117], rear_bumper: [200, 140],
      left_rear_quarter: [68, 100], right_rear_quarter: [332, 100],
    },
  };

  function sideView(side) {
    var map = function (id) { return id.replace("{side}", side); };
    var hs = {};
    Object.keys(SIDE.hotspots).forEach(function (k) {
      var p = SIDE.hotspots[k];
      hs[map(k)] = side === "right" ? [W - p[0], p[1]] : p;
    });
    return {
      paths: SIDE.paths.map(function (p) { return [map(p[0]), p[1]]; }),
      under: SIDE.under, over: SIDE.over, shade: SIDE.shade, hotspots: hs,
      mirror: side === "right",
    };
  }

  var VIEWS = [
    { id: "front", label: "Front", art: FRONT },
    { id: "left", label: "Driver side", art: sideView("left") },
    { id: "rear", label: "Rear", art: REAR },
    { id: "right", label: "Passenger side", art: sideView("right") },
  ];

  var FILL = { glass: "url(#c2cGlass)", lamp: "url(#c2cLamp)", tail: "url(#c2cTail)" };

  function svg(view, selected) {
    var a = view.art;
    var panels = a.paths.map(function (p) {
      var on = selected.indexOf(p[0]) !== -1;
      var mat = MATERIAL[p[0]];
      var fill = on ? "url(#c2cSel)" : mat ? FILL[mat] : "url(#c2cPaint)";
      return '<path class="' + (on ? "is-on" : "") + '" data-zone="' + p[0] + '" d="' + p[1] + '" fill="' + fill +
        '" stroke="' + (on ? "#c93d17" : "#a5b1c0") + '" stroke-width="' + (on ? 1.4 : 1) + '" stroke-linejoin="round"/>';
    }).join("");
    var shade = '<path d="' + a.shade + '" fill="url(#c2cShade)" pointer-events="none"/>';
    var body = a.under + panels + shade + a.over;
    if (a.mirror) body = '<g transform="translate(' + W + ' 0) scale(-1 1)">' + body + "</g>";
    return '<svg class="est-car-svg" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true" focusable="false">' + DEFS + body + "</svg>";
  }

  var api = { ZONES: ZONES, VIEWS: VIEWS, svg: svg, W: W, H: H };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_CAR = api;
})(this);
