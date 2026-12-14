/**
 * First three ZIP digits -> state (USPS prefix ranges, approximate:
 * a few prefixes straddle state lines). Used only to look up the
 * regional labor index; unknown prefixes fall back to national figures.
 */
(function (root) {
  "use strict";
  // [first prefix, last prefix, state]
  var RANGES = [
    [5, 5, "NY"], [6, 7, "PR"], [9, 9, "PR"],
    [10, 27, "MA"], [28, 29, "RI"], [30, 38, "NH"], [39, 49, "ME"], [50, 59, "VT"],
    [60, 69, "CT"], [70, 89, "NJ"], [100, 149, "NY"], [150, 196, "PA"], [197, 199, "DE"],
    [200, 200, "DC"], [201, 201, "VA"], [202, 205, "DC"], [206, 219, "MD"], [220, 246, "VA"],
    [247, 268, "WV"], [270, 289, "NC"], [290, 299, "SC"], [300, 319, "GA"], [320, 339, "FL"],
    [341, 349, "FL"], [350, 369, "AL"], [370, 385, "TN"], [386, 397, "MS"], [398, 399, "GA"],
    [400, 427, "KY"], [430, 459, "OH"], [460, 479, "IN"], [480, 499, "MI"], [500, 528, "IA"],
    [530, 549, "WI"], [550, 567, "MN"], [570, 577, "SD"], [580, 588, "ND"], [590, 599, "MT"],
    [600, 629, "IL"], [630, 658, "MO"], [660, 679, "KS"], [680, 693, "NE"], [700, 714, "LA"],
    [716, 729, "AR"], [730, 732, "OK"], [733, 733, "TX"], [734, 749, "OK"], [750, 799, "TX"],
    [800, 816, "CO"], [820, 831, "WY"], [832, 838, "ID"], [840, 847, "UT"], [850, 865, "AZ"],
    [870, 884, "NM"], [885, 885, "TX"], [889, 898, "NV"], [900, 961, "CA"], [967, 968, "HI"],
    [970, 979, "OR"], [980, 994, "WA"], [995, 999, "AK"],
  ];
  function stateForZip(zip) {
    var m = /^(\d{3})\d{2}$/.exec(String(zip || ""));
    if (!m) return null;
    var p = Number(m[1]);
    for (var i = 0; i < RANGES.length; i++) if (p >= RANGES[i][0] && p <= RANGES[i][1]) return RANGES[i][2];
    return null;
  }
  var api = { stateForZip: stateForZip, RANGES: RANGES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_ZIPSTATE = api;
})(this);
