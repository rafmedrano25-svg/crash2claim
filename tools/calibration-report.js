#!/usr/bin/env node
/**
 * Calibration report for the Damage Repair Estimator.
 *
 *   node tools/calibration-report.js feedback.csv [--json]
 *
 * Reads a CSV export of the feedback sheet (columns written by
 * netlify/functions/estimate-feedback.js) and measures how well the
 * shown ranges match real quotes:
 *   coverage  share of quotes that fell inside the range shown
 *   ratio     quote ÷ range midpoint (median; above 1 = we estimate low)
 * grouped overall, by damage type, by part (single-area estimates
 * only, so each quote maps to one part) and by pricing version.
 *
 * It changes nothing. Use the ratios to adjust ranges in
 * estimator/pricing.config.js once a group has enough quotes
 * (MIN_N); smaller groups are listed but marked "too few".
 */
"use strict";

const fs = require("fs");
const path = require("path");
const PRICING = require("../estimator/pricing.config.js");

const MIN_N = 10;

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "")) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
}

function median(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function analyze(records) {
  const usable = records.map((r) => ({
    total: Number(r.quote_total), lo: Number(r.predicted_low), hi: Number(r.predicted_high),
    damage: r.damage, zones: String(r.zones || "").split(",").filter(Boolean), version: r.config_version || "unknown",
  })).filter((r) => r.total > 0 && r.hi > 0 && r.hi >= r.lo);

  const groups = {};
  function put(key, r) { (groups[key] = groups[key] || []).push(r); }
  usable.forEach((r) => {
    put("all", r);
    put("damage:" + r.damage, r);
    put("version:" + r.version, r);
    if (r.zones.length === 1) put("part:" + (PRICING.zones[r.zones[0]] || r.zones[0]) + ":" + r.damage, r);
  });
  const out = Object.keys(groups).sort().map((k) => {
    const g = groups[k];
    const inside = g.filter((r) => r.total >= r.lo && r.total <= r.hi).length;
    const below = g.filter((r) => r.total < r.lo).length;
    const ratios = g.map((r) => r.total / ((r.lo + r.hi) / 2));
    return {
      group: k, n: g.length, enough: g.length >= MIN_N,
      coverage: inside / g.length, below: below / g.length, above: (g.length - inside - below) / g.length,
      medianRatio: median(ratios),
    };
  });
  return { records: records.length, usable: usable.length, minN: MIN_N, groups: out };
}

function pct(x) { return Math.round(x * 100) + "%"; }
function format(rep) {
  const lines = ["Calibration report: " + rep.usable + " usable of " + rep.records + " rows (groups need " + rep.minN + "+)", ""];
  lines.push(["group".padEnd(34), "n".padStart(4), "in range".padStart(9), "below".padStart(6), "above".padStart(6), "ratio".padStart(6), ""].join(" "));
  rep.groups.forEach((g) => {
    lines.push([g.group.padEnd(34), String(g.n).padStart(4), pct(g.coverage).padStart(9), pct(g.below).padStart(6), pct(g.above).padStart(6),
      (g.medianRatio == null ? "-" : g.medianRatio.toFixed(2)).padStart(6), g.enough ? "" : "too few"].join(" "));
  });
  return lines.join("\n");
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error("Usage: node tools/calibration-report.js feedback.csv [--json]"); process.exit(1); }
  const rep = analyze(parseCsv(fs.readFileSync(path.resolve(file), "utf8")));
  console.log(process.argv.includes("--json") ? JSON.stringify(rep, null, 2) : format(rep));
}

module.exports = { parseCsv, analyze, format, median };
