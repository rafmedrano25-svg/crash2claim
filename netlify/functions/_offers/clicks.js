/**
 * Daily click counts per advertiser, kept in memory by each server
 * instance (best effort: instances restart and run in parallel). Use
 * the tracking platform's own caps for hard limits.
 */
"use strict";

let day = "";
let counts = {};
function rollover() {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== day) { day = d; counts = {}; }
}
function today() { rollover(); return counts; }
function add(id) { rollover(); counts[id] = (counts[id] || 0) + 1; return counts[id]; }
module.exports = { today, add };
