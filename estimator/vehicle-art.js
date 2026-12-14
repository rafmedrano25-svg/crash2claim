/**
 * Damage Repair Estimator — vehicle illustration
 * -----------------------------------------------------------------
 * Generic, unbranded vehicles (sedan, SUV, pickup truck, motorcycle)
 * drawn as layered inline SVG, with pearl-white paint gradients,
 * tinted glass, alloy wheels, lights and a soft ground shadow for a
 * premium 3D look. Cars have four views; the motorcycle has two.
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
    liftgate: "Liftgate",
    tailgate: "Tailgate",
    left_bed_side: "Driver-side truck bed",
    right_bed_side: "Passenger-side truck bed",
    moto_front_wheel: "Front wheel",
    moto_front_fender: "Front fender",
    moto_fork: "Front fork",
    moto_headlight: "Headlight",
    moto_fairing: "Fairing & windscreen",
    moto_handlebar: "Handlebars & mirrors",
    moto_tank: "Fuel tank",
    moto_seat: "Seat",
    moto_side_cover: "Side cover",
    moto_exhaust: "Exhaust",
    moto_rear_fender: "Rear fender & taillight",
    moto_rear_wheel: "Rear wheel",
  };

  // Zones that are glass or lights use their own material when not selected.
  var MATERIAL = { windshield: "glass", rear_window: "glass", headlights: "lamp", taillights: "tail", moto_headlight: "lamp",
    moto_front_wheel: "clear", moto_rear_wheel: "clear", moto_exhaust: "chrome", moto_seat: "seat", moto_fork: "chrome", moto_handlebar: "dark" };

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

  // Turn a side template (car facing left) into the driver or passenger view.
  function sideView(tpl, side) {
    var map = function (id) { return id.replace("{side}", side); };
    var hs = {};
    Object.keys(tpl.hotspots).forEach(function (k) {
      var p = tpl.hotspots[k];
      hs[map(k)] = side === "right" ? [W - p[0], p[1]] : p;
    });
    return {
      paths: tpl.paths.map(function (p) { return [map(p[0]), p[1]]; }),
      under: tpl.under, over: tpl.over, shade: tpl.shade, hotspots: hs,
      mirror: side === "right",
    };
  }

  // Taller, slightly wider version of a front/rear view (SUV, pickup).
  // Scales about the ground line so hotspots stay on their panels.
  function tall(art, sx, sy, rename, extraOver) {
    var ox = 200, oy = 170;
    var hs = {};
    Object.keys(art.hotspots).forEach(function (k) {
      var p = art.hotspots[k];
      hs[(rename && rename[k]) || k] = [Math.round(ox + (p[0] - ox) * sx), Math.round(oy + (p[1] - oy) * sy)];
    });
    return {
      paths: art.paths.map(function (p) { return [(rename && rename[p[0]]) || p[0], p[1]]; }),
      under: art.under, over: art.over + (extraOver || ""), shade: art.shade, hotspots: hs,
      tf: "translate(" + ox + " " + oy + ") scale(" + sx + " " + sy + ") translate(-" + ox + " -" + oy + ")",
    };
  }

  /* ---------------- SUV side (faces left) ---------------- */
  var SUV_BODY = "M18 108 Q16 90 30 86 L50 84 L128 80 L166 40 Q170 36 180 35 L346 36 Q360 37 366 44 L376 86 Q386 92 386 108 L386 136 Q384 152 366 154 L34 154 Q20 150 18 136 Z";
  var SUV_SIDE = {
    paths: [
      ["front_bumper", "M18 108 Q16 90 30 86 L50 84 L52 154 L34 154 Q20 150 18 136 Z"],
      ["{side}_front_fender", "M50 84 L128 80 L130 154 L127 154 A35 35 0 0 0 57 154 L52 154 Z"],
      ["{side}_front_door", "M130 88 L216 88 L216 158 L132 158 Z"],
      ["{side}_rear_door", "M216 88 L290 88 L290 142 Q287 153 283 158 L216 158 Z"],
      ["{side}_rear_quarter", "M290 88 L366 86 L366 154 L349 154 A35 35 0 0 0 279 154 L290 142 Z"],
      ["rear_bumper", "M366 86 L376 86 Q386 92 386 108 L386 136 Q384 152 366 154 Z"],
      ["roof", "M174 39 Q177 35 186 35 L344 36 Q354 37 358 42 L340 40 L190 40 Z"],
      ["{side}_mirror", "M124 76 Q126 66 142 65 L148 77 L130 81 Z"],
    ],
    under:
      shadow(200, 180, 192) +
      '<circle cx="92" cy="154" r="34" fill="#141b25"/><circle cx="314" cy="154" r="34" fill="#141b25"/>' +
      '<path d="M128 88 L166 40 Q170 36 180 35 L346 36 Q360 37 366 44 L372 88 Z" fill="url(#c2cPaint)" stroke="#a5b1c0" stroke-width="1"/>' +
      '<path d="M142 86 L172 46 L212 44 L212 86 Z" fill="url(#c2cGlass)"/>' +
      '<path d="M222 86 L222 44 L286 44 L286 86 Z" fill="url(#c2cGlass)"/>' +
      '<path d="M296 86 L296 44 L344 44 Q354 46 358 54 L362 86 Z" fill="url(#c2cGlass)"/>' +
      '<path d="M212 44 L222 44 L222 86 L212 86 Z M286 44 L296 44 L296 86 L286 86 Z" fill="#1b2430"/>',
    over:
      '<path d="M21 98 Q25 89 38 87 L50 86 L50 97 L24 101 Z" fill="url(#c2cLamp)" stroke="#8fa0b4" stroke-width=".8"/>' +
      '<path d="M368 90 L378 90 Q384 96 384 106 L368 106 Z" fill="url(#c2cTail)"/>' +
      '<path d="M132 158 L283 158 L280 165 L135 165 Z" fill="url(#c2cTrim)"/>' +
      '<path d="M188 32 L342 33" stroke="#3a4656" stroke-width="3" stroke-linecap="round"/>' +
      '<rect x="190" y="98" width="16" height="4" rx="2" fill="#c3ccd8" stroke="#94a2b3" stroke-width=".6"/>' +
      '<rect x="262" y="98" width="16" height="4" rx="2" fill="#c3ccd8" stroke="#94a2b3" stroke-width=".6"/>' +
      '<path d="M40 106 Q200 97 382 102" fill="none" stroke="#ffffff" stroke-opacity=".85" stroke-width="2"/>' +
      '<path d="M154 82 Q164 64 180 52" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>' +
      wheel(92, 154) + wheel(314, 154),
    shade: SUV_BODY,
    hotspots: {
      front_bumper: [32, 118], "{side}_front_fender": [92, 102], "{side}_front_door": [174, 124],
      "{side}_rear_door": [252, 124], "{side}_rear_quarter": [330, 106], rear_bumper: [378, 126],
      roof: [264, 22], "{side}_mirror": [134, 60],
    },
  };

  /* ---------------- Pickup side (crew cab, faces left) ---------------- */
  var TRUCK_BODY = "M18 108 Q16 90 30 86 L50 84 L128 80 L164 40 Q168 36 178 36 L252 36 Q260 37 262 44 L264 84 L384 84 L388 90 L388 140 L362 140 L360 154 L34 154 Q20 150 18 136 Z";
  var TRUCK_SIDE = {
    paths: [
      ["front_bumper", "M18 108 Q16 90 30 86 L50 84 L52 154 L34 154 Q20 150 18 136 Z"],
      ["{side}_front_fender", "M50 84 L128 80 L130 154 L127 154 A35 35 0 0 0 57 154 L52 154 Z"],
      ["{side}_front_door", "M130 88 L196 88 L196 158 L132 158 Z"],
      ["{side}_rear_door", "M196 88 L262 88 L262 158 L196 158 Z"],
      ["{side}_bed_side", "M266 84 L384 84 L384 140 L362 140 L360 154 L351 154 A35 35 0 0 0 281 154 L266 154 Z"],
      ["rear_bumper", "M358 140 L390 140 L390 150 Q389 157 378 158 L356 158 Z"],
      ["roof", "M172 39 Q174 36 182 36 L250 36 Q256 37 258 41 L244 40 L186 40 Z"],
      ["{side}_mirror", "M120 74 Q122 61 144 60 L150 76 L128 81 Z"],
    ],
    under:
      shadow(200, 180, 192) +
      '<circle cx="92" cy="154" r="34" fill="#141b25"/><circle cx="316" cy="154" r="34" fill="#141b25"/>' +
      '<path d="M128 88 L164 40 Q168 36 178 36 L252 36 Q260 37 262 44 L262 88 Z" fill="url(#c2cPaint)" stroke="#a5b1c0" stroke-width="1"/>' +
      '<path d="M142 86 L172 46 L192 44 L192 86 Z" fill="url(#c2cGlass)"/>' +
      '<path d="M200 86 L200 44 L254 44 L254 86 Z" fill="url(#c2cGlass)"/>' +
      '<path d="M192 44 L200 44 L200 86 L192 86 Z" fill="#1b2430"/>',
    over:
      '<path d="M21 98 Q25 89 38 87 L50 86 L50 97 L24 101 Z" fill="url(#c2cLamp)" stroke="#8fa0b4" stroke-width=".8"/>' +
      '<path d="M376 88 L385 88 L385 120 L376 120 Z" fill="url(#c2cTail)"/>' +
      '<path d="M266 84 L384 84 L384 90 L266 90 Z" fill="url(#c2cTrim)"/>' +
      '<path d="M132 158 L262 158 L260 165 L134 165 Z" fill="url(#c2cTrim)"/>' +
      '<rect x="172" y="98" width="16" height="4" rx="2" fill="#c3ccd8" stroke="#94a2b3" stroke-width=".6"/>' +
      '<rect x="238" y="98" width="16" height="4" rx="2" fill="#c3ccd8" stroke="#94a2b3" stroke-width=".6"/>' +
      '<path d="M40 106 Q200 97 382 102" fill="none" stroke="#ffffff" stroke-opacity=".85" stroke-width="2"/>' +
      '<path d="M154 82 Q164 64 178 52" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>' +
      wheel(92, 154) + wheel(316, 154),
    shade: TRUCK_BODY,
    hotspots: {
      front_bumper: [32, 118], "{side}_front_fender": [92, 102], "{side}_front_door": [164, 124],
      "{side}_rear_door": [230, 124], "{side}_bed_side": [330, 108], rear_bumper: [376, 150],
      roof: [214, 22], "{side}_mirror": [134, 56],
    },
  };

  /* ---------------- SUV rear (tall liftgate) ---------------- */
  var SUV_REAR = {
    paths: [
      ["rear_window", "M134 80 L148 44 Q200 38 252 44 L266 80 Z"],
      ["liftgate", "M100 84 L300 84 L304 124 L96 124 Z"],
      ["taillights", "M64 88 L96 86 L94 112 L62 114 Z " + flip("M64 88 L96 86 L94 112 L62 114 Z")],
      ["rear_bumper", "M60 128 Q200 134 340 128 L340 152 Q340 161 329 161 L71 161 Q60 161 60 152 Z"],
    ],
    under:
      shadow(200, 180, 166) +
      '<rect x="68" y="140" width="42" height="38" rx="9" fill="url(#c2cTire)"/><rect x="290" y="140" width="42" height="38" rx="9" fill="url(#c2cTire)"/>' +
      '<path d="M60 92 Q60 82 72 80 L128 78 L144 40 Q200 32 256 40 L272 78 L328 80 Q340 82 340 92 L340 156 L60 156 Z" fill="url(#c2cPaint)" stroke="#aeb9c7" stroke-width="1"/>',
    over:
      '<path d="M144 40 Q200 32 256 40 L254 46 Q200 40 146 46 Z" fill="url(#c2cTrim)"/>' +
      '<rect x="178" y="106" width="44" height="12" rx="2" fill="#ffffff" stroke="#aeb9c7" stroke-width=".8"/>' +
      '<path d="M170 76 L230 70" stroke="#1b2430" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M160 56 Q178 48 200 47" fill="none" stroke="#ffffff" stroke-opacity=".3" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M100 96 Q200 100 300 96" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="1.6"/>' +
      '<path d="M150 150 L250 150 L246 157 L154 157 Z" fill="url(#c2cTrim)"/>',
    shade: "M60 80 L340 80 L340 161 L60 161 Z",
    hotspots: { rear_window: [200, 60], liftgate: [200, 98], taillights: [80, 100], rear_bumper: [200, 142] },
  };

  /* ---------------- Pickup rear ---------------- */
  var TRUCK_REAR = {
    paths: [
      ["rear_window", "M150 56 Q200 50 250 56 L254 80 L146 80 Z"],
      ["tailgate", "M84 96 L316 96 L316 134 L84 134 Z"],
      ["taillights", "M64 96 L82 96 L82 130 L64 130 Z " + flip("M64 96 L82 96 L82 130 L64 130 Z")],
      ["rear_bumper", "M58 136 L342 136 L342 152 Q342 161 331 161 L69 161 Q58 161 58 152 Z"],
    ],
    under:
      shadow(200, 180, 166) +
      '<rect x="68" y="140" width="42" height="38" rx="9" fill="url(#c2cTire)"/><rect x="290" y="140" width="42" height="38" rx="9" fill="url(#c2cTire)"/>' +
      '<path d="M136 92 L146 46 Q200 38 254 46 L264 92 Z" fill="url(#c2cPaint)" stroke="#aeb9c7" stroke-width="1"/>' +
      '<path d="M60 92 L340 92 L340 136 L60 136 Z" fill="url(#c2cPaint)" stroke="#aeb9c7" stroke-width="1"/>',
    over:
      '<path d="M60 92 L340 92 L340 97 L60 97 Z" fill="url(#c2cTrim)"/>' +
      '<rect x="186" y="102" width="28" height="7" rx="3" fill="url(#c2cTrim)"/>' +
      '<rect x="176" y="142" width="48" height="13" rx="2" fill="#ffffff" stroke="#aeb9c7" stroke-width=".8"/>' +
      '<path d="M96 104 Q200 108 304 104" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width="1.6"/>',
    shade: "M60 92 L340 92 L340 161 L60 161 Z",
    hotspots: { rear_window: [200, 66], tailgate: [200, 118], taillights: [73, 113], rear_bumper: [200, 150] },
  };

  /* ---------------- Motorcycle side (faces left) ---------------- */
  function spokeWheel(cx, cy) {
    var sp = "";
    for (var i = 0; i < 10; i++) sp += '<path d="M' + cx + " " + cy + " L" + cx + " " + (cy - 25) + '" stroke="#c6cfda" stroke-width="1.3" transform="rotate(' + i * 36 + " " + cx + " " + cy + ')"/>';
    return '<circle cx="' + cx + '" cy="' + cy + '" r="34" fill="url(#c2cTire)"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="26.5" fill="#202733"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="26.5" fill="none" stroke="url(#c2cRim)" stroke-width="3"/>' + sp +
      '<circle cx="' + cx + '" cy="' + cy + '" r="11" fill="none" stroke="#8d99a8" stroke-width="2.5"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#e3e8ee" stroke="#7d8a9b"/>';
  }
  var MOTO_SIDE = {
    paths: [
      ["moto_front_wheel", "M58 150 A34 34 0 1 0 126 150 A34 34 0 1 0 58 150 Z"],
      ["moto_rear_wheel", "M278 150 A34 34 0 1 0 346 150 A34 34 0 1 0 278 150 Z"],
      ["moto_exhaust", "M262 116 L328 104 Q340 103 341 112 L339 120 Q331 125 320 125 L264 130 Z"],
      ["moto_fork", "M122 62 L134 66 L98 152 L86 148 Z"],
      ["moto_front_fender", "M60 130 Q90 104 124 122 L120 128 Q90 112 66 136 Z"],
      ["moto_side_cover", "M240 86 L304 84 L296 108 L250 112 Z"],
      ["moto_rear_fender", "M300 70 L346 78 Q358 82 360 92 L346 96 Q330 90 318 94 L304 84 Z"],
      ["moto_tank", "M146 70 Q160 50 196 50 Q232 52 244 70 L236 90 L156 92 Z"],
      ["moto_seat", "M238 72 Q262 64 300 68 L332 74 L328 82 L240 86 Z"],
      ["moto_fairing", "M104 70 Q110 52 132 50 L146 62 L138 90 L114 96 Q102 86 104 70 Z M116 52 L130 28 L146 50 Z"],
      ["moto_headlight", "M100 78 A9 10 0 1 0 118 78 A9 10 0 1 0 100 78 Z"],
      ["moto_handlebar", "M136 50 L168 44 L169 49 L137 55 Z M152 47 L156 30 L159 30 L155 48 Z M150 26 Q156 20 166 24 L164 32 Q156 33 152 31 Z"],
    ],
    under:
      shadow(204, 186, 170) +
      '<linearGradient id="c2cMetal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9aa6b5"/><stop offset=".5" stop-color="#5d6978"/><stop offset="1" stop-color="#323b47"/></linearGradient>' +
      // Swingarm, frame, engine and header pipe
      '<path d="M246 112 L314 146 L308 155 L240 120 Z" fill="url(#c2cTrim)"/>' +
      '<path d="M132 66 L246 86 L252 118 M140 70 L178 132" stroke="#3a4656" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
      '<path d="M162 94 L238 92 L246 130 L182 138 Q164 128 162 94 Z" fill="url(#c2cMetal)" stroke="#2b3340"/>' +
      '<path d="M170 102 L236 100 M172 110 L238 108 M176 118 L240 116 M180 126 L242 124" stroke="#c6cfda" stroke-opacity=".7" stroke-width="1.6"/>' +
      '<path d="M176 134 Q200 150 264 126" fill="none" stroke="url(#c2cRim)" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="M282 86 L296 124" stroke="#c6a33c" stroke-width="5" stroke-linecap="round"/>',
    over:
      '<path d="M350 84 L360 88 L359 94 L350 92 Z" fill="url(#c2cTail)"/>' +
      '<path d="M162 60 Q190 52 222 56" fill="none" stroke="#ffffff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M266 118 L330 108" stroke="#ffffff" stroke-opacity=".7" stroke-width="1.5"/>' +
      '<path d="M120 50 L128 36" stroke="#ffffff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>' +
      spokeWheel(92, 150) + spokeWheel(312, 150),
    shade: "M146 50 L244 50 L244 92 L146 92 Z",
    hotspots: {
      moto_front_wheel: [70, 170], moto_front_fender: [72, 116], moto_fork: [106, 130], moto_headlight: [109, 80],
      moto_fairing: [134, 40], moto_handlebar: [170, 50], moto_tank: [204, 66], moto_seat: [284, 64],
      moto_side_cover: [272, 100], moto_exhaust: [306, 116], moto_rear_fender: [346, 84], moto_rear_wheel: [334, 170],
    },
  };
  // The motorcycle's wheels are drawn on top of their own zones, so the
  // wheel zones are re-drawn as a translucent ring when selected.
  var WHEEL_RING = { moto_front_wheel: [92, 150], moto_rear_wheel: [312, 150] };

  var PICKUP_GRILLE = '<path d="M146 111 L254 111 L250 133 L150 133 Z" fill="url(#c2cTrim)"/><path d="M152 118 L248 118 M154 125 L246 125" stroke="#6b7889" stroke-width="1.4"/>';

  var TYPES = {
    sedan: { label: "Sedan", views: [
      { id: "front", label: "Front", art: FRONT },
      { id: "left", label: "Driver side", art: sideView(SIDE, "left") },
      { id: "rear", label: "Rear", art: REAR },
      { id: "right", label: "Passenger side", art: sideView(SIDE, "right") },
    ] },
    suv: { label: "SUV", views: [
      { id: "front", label: "Front", art: tall(FRONT, 1.04, 1.12) },
      { id: "left", label: "Driver side", art: sideView(SUV_SIDE, "left") },
      { id: "rear", label: "Rear", art: SUV_REAR },
      { id: "right", label: "Passenger side", art: sideView(SUV_SIDE, "right") },
    ] },
    pickup: { label: "Pickup", views: [
      { id: "front", label: "Front", art: tall(FRONT, 1.06, 1.15, null, PICKUP_GRILLE) },
      { id: "left", label: "Driver side", art: sideView(TRUCK_SIDE, "left") },
      { id: "rear", label: "Rear", art: TRUCK_REAR },
      { id: "right", label: "Passenger side", art: sideView(TRUCK_SIDE, "right") },
    ] },
    motorcycle: { label: "Motorcycle", views: [
      { id: "left", label: "Left side", art: sideView(MOTO_SIDE, "left") },
      { id: "right", label: "Right side", art: sideView(MOTO_SIDE, "right") },
    ] },
  };
  var TYPE_IDS = ["sedan", "suv", "pickup", "motorcycle"];
  // Every damage area a vehicle type offers, in display order.
  Object.keys(TYPES).forEach(function (t) {
    var z = [];
    TYPES[t].views.forEach(function (v) { v.art.paths.forEach(function (p) { if (z.indexOf(p[0]) === -1) z.push(p[0]); }); });
    TYPES[t].zones = z;
  });

  // Small selector icons (24 x 24 line art).
  var ICONS = {
    sedan: '<svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 16v-3l4-1 6-5h12l6 5 5 1v3z"/><circle cx="11" cy="17" r="3" fill="#fff"/><circle cx="29" cy="17" r="3" fill="#fff"/></svg>',
    suv: '<svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 17v-5l4-1 4-6h21l3 6 2 1v5z"/><circle cx="11" cy="17" r="3" fill="#fff"/><circle cx="29" cy="17" r="3" fill="#fff"/></svg>',
    pickup: '<svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M2 17v-5l4-1 4-6h10v6h18v6z"/><circle cx="10" cy="17" r="3" fill="#fff"/><circle cx="30" cy="17" r="3" fill="#fff"/></svg>',
    motorcycle: '<svg viewBox="0 0 40 24" width="40" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="16" r="5"/><circle cx="32" cy="16" r="5"/><path d="M8 16l5-9h4M15 11h9l3 5M24 11l-3-3h-3M27 11h6"/></svg>',
  };

  var FILL = { glass: "url(#c2cGlass)", lamp: "url(#c2cLamp)", tail: "url(#c2cTail)", chrome: "url(#c2cRim)", seat: "url(#c2cTrim)", dark: "#2b3340", clear: "transparent" };

  function svg(view, selected) {
    var a = view.art;
    var panels = a.paths.map(function (p) {
      var on = selected.indexOf(p[0]) !== -1;
      var mat = MATERIAL[p[0]];
      var fill = on ? "url(#c2cSel)" : mat ? FILL[mat] : "url(#c2cPaint)";
      var stroke = mat === "clear" && !on ? "none" : on ? "#c93d17" : "#a5b1c0";
      return '<path class="' + (on ? "is-on" : "") + '" data-zone="' + p[0] + '" d="' + p[1] + '" fill="' + fill +
        '" stroke="' + stroke + '" stroke-width="' + (on ? 1.4 : 1) + '" stroke-linejoin="round"/>';
    }).join("");
    var rings = "";
    Object.keys(WHEEL_RING).forEach(function (id) {
      if (selected.indexOf(id) === -1 || !a.paths.some(function (p) { return p[0] === id; })) return;
      var c = WHEEL_RING[id];
      rings += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="30" fill="none" stroke="#ff6a3d" stroke-width="8" opacity=".85"/>';
    });
    var shade = '<path d="' + a.shade + '" fill="url(#c2cShade)" pointer-events="none"/>';
    var body = a.under + panels + shade + a.over + rings;
    if (a.tf) body = '<g transform="' + a.tf + '">' + body + "</g>";
    if (a.mirror) body = '<g transform="translate(' + W + ' 0) scale(-1 1)">' + body + "</g>";
    return '<svg class="est-car-svg" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true" focusable="false">' + DEFS + body + "</svg>";
  }

  function viewsFor(type) { return (TYPES[type] || TYPES.sedan).views; }

  var api = { ZONES: ZONES, TYPES: TYPES, TYPE_IDS: TYPE_IDS, ICONS: ICONS, VIEWS: TYPES.sedan.views, viewsFor: viewsFor, svg: svg, W: W, H: H };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_CAR = api;
})(this);
