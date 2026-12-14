/**
 * Illustrations for the estimator's sponsored option cards.
 * Original inline SVG (no stock art, no brand logos).
 */
(function (root) {
  "use strict";

  var DEFS =
    '<defs>' +
    '<linearGradient id="oaRoof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f86d9"/><stop offset="1" stop-color="#21549f"/></linearGradient>' +
    '<linearGradient id="oaWall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#eef2f7"/><stop offset="1" stop-color="#c9d3df"/></linearGradient>' +
    '<linearGradient id="oaDoor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#36465c"/><stop offset="1" stop-color="#1b2636"/></linearGradient>' +
    '<linearGradient id="oaCar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#dfe5ec"/><stop offset="1" stop-color="#a9b5c3"/></linearGradient>' +
    '<linearGradient id="oaRed" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7d5c"/><stop offset="1" stop-color="#d23c1b"/></linearGradient>' +
    '<linearGradient id="oaGlass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5d7798"/><stop offset="1" stop-color="#1b2c46"/></linearGradient>' +
    '<linearGradient id="oaCash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fe0a4"/><stop offset="1" stop-color="#2f9e5b"/></linearGradient>' +
    '<linearGradient id="oaShield" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3f6fb8"/><stop offset="1" stop-color="#14305e"/></linearGradient>' +
    '<radialGradient id="oaTire" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#4a5260"/><stop offset="1" stop-color="#0f1319"/></radialGradient>' +
    '</defs>';

  function car(x, y, s, paint) {
    // A small side-view car, 60 x 24 at scale 1, facing left.
    return '<g transform="translate(' + x + " " + y + ") scale(" + s + ')">' +
      '<ellipse cx="30" cy="25" rx="29" ry="2.6" fill="#0b1b33" opacity=".18"/>' +
      '<path d="M2 15 Q2 10 7 9 L16 8 L23 2 Q30 0 40 1 L49 8 L56 9 Q60 11 60 16 L60 20 Q60 22 57 22 L4 22 Q2 22 2 19 Z" fill="' + (paint || "url(#oaCar)") + '" stroke="#8d99a8" stroke-width=".5"/>' +
      '<path d="M18 8 L24 3 Q30 1.5 31 2 L31 8 Z M33 8 L33 2 Q39 2 41 3 L46 8 Z" fill="url(#oaGlass)"/>' +
      '<path d="M3 13 L8 12 L8 14 L3 15 Z" fill="#fff6c8"/><path d="M57 11 L60 12 L60 14 L57 14 Z" fill="#d42a2a"/>' +
      '<circle cx="14" cy="21" r="4.6" fill="url(#oaTire)"/><circle cx="14" cy="21" r="2.4" fill="#cfd6df"/>' +
      '<circle cx="48" cy="21" r="4.6" fill="url(#oaTire)"/><circle cx="48" cy="21" r="2.4" fill="#cfd6df"/>' +
      "</g>";
  }
  function bush(x, y, r) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#3fa05a"/><circle cx="' + (x + r * 0.7) + '" cy="' + (y + r * 0.2) + '" r="' + r * 0.8 + '" fill="#2f8a4a"/>';
  }

  var ART = {
    repair:
      '<svg viewBox="0 0 120 90" aria-hidden="true" focusable="false">' + DEFS +
      '<ellipse cx="60" cy="82" rx="54" ry="4" fill="#0b1b33" opacity=".12"/>' +
      '<path d="M18 40 L102 40 L102 80 L18 80 Z" fill="url(#oaWall)"/>' +
      '<path d="M22 44 L22 80 M30 44 L30 80 M90 44 L90 80 M98 44 L98 80" stroke="#b6c1ce" stroke-width="1"/>' +
      '<path d="M10 42 L60 18 L110 42 L104 45 L60 25 L16 45 Z" fill="url(#oaRoof)"/>' +
      '<path d="M36 50 L84 50 L84 80 L36 80 Z" fill="url(#oaDoor)"/>' +
      '<path d="M40 52 L80 52 L80 55 L40 55 Z" fill="#ffd56b" opacity=".85"/>' +
      '<path d="M42 72 L78 72 M44 72 L44 80 M76 72 L76 80" stroke="#5c6b7e" stroke-width="2"/>' +
      car(44, 58, 0.53, "url(#oaRed)") +
      '<circle cx="60" cy="33" r="9" fill="#ffffff" stroke="#21549f" stroke-width="2"/>' +
      '<path d="M56 37 L62 31 M61.5 28.5 a3 3 0 1 0 3 3 l-1.5-1.5 -1 1 -1.5-1.5 1-1 z" fill="#21549f" stroke="#21549f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      bush(14, 76, 6) + bush(102, 76, 6) +
      "</svg>",
    buyout:
      '<svg viewBox="0 0 120 90" aria-hidden="true" focusable="false">' + DEFS +
      car(4, 36, 1.2) +
      '<g transform="translate(66 50)">' +
        '<ellipse cx="24" cy="31" rx="26" ry="3" fill="#0b1b33" opacity=".15"/>' +
        '<path d="M0 18 L44 14 L48 26 L4 30 Z" fill="#267a47"/><path d="M0 12 L44 8 L48 20 L4 24 Z" fill="url(#oaCash)" stroke="#1f6b3d" stroke-width=".6"/>' +
        '<path d="M0 6 L44 2 L48 14 L4 18 Z" fill="url(#oaCash)" stroke="#1f6b3d" stroke-width=".6"/>' +
        '<ellipse cx="24" cy="10" rx="6" ry="3.2" fill="none" stroke="#e8f8ec" stroke-width="1.2"/>' +
        '<path d="M20 4.2 L25 3.7 L29 15.7 L24 16.2 Z" fill="#f3c64a"/>' +
      "</g>" +
      "</svg>",
    insurance:
      '<svg viewBox="0 0 120 90" aria-hidden="true" focusable="false">' + DEFS +
      '<path d="M40 6 L70 14 L70 40 Q70 62 40 76 Q10 62 10 40 L10 14 Z" fill="url(#oaShield)"/>' +
      '<path d="M40 10 L66 17 L66 40 Q66 59 40 71 Z" fill="#ffffff" opacity=".08"/>' +
      '<path d="M26 42 L28 35 Q29 32 32 32 L48 32 Q51 32 52 35 L54 42 Q56 43 56 46 L56 52 L24 52 L24 46 Q24 43 26 42 Z M29 41 L51 41 L49 35 L31 35 Z" fill="#ffffff" fill-rule="evenodd"/>' +
      '<circle cx="30" cy="53" r="3.6" fill="#ffffff"/><circle cx="50" cy="53" r="3.6" fill="#ffffff"/>' +
      car(52, 54, 1.0) +
      "</svg>",
  };

  var api = { ART: ART };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_OFFER_ART = api;
})(this);
