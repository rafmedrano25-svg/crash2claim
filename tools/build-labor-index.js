#!/usr/bin/env node
/**
 * Regional labor index from official BLS wage data.
 *
 *   BLS_API_KEY=... node tools/build-labor-index.js [--dry-run]
 *
 * Source: U.S. Bureau of Labor Statistics, Occupational Employment and
 * Wage Statistics (OEWS), occupation 49-3021 "Automotive Body and
 * Related Repairers", median hourly wage, by state and national.
 * Index = state median ÷ national median, clamped to 0.80–1.30 and
 * rounded to 2 decimals. It is a proxy: it assumes shop labor rates
 * vary between states roughly as body-technician wages do.
 *
 * Writes the block between the build:labor-index markers in
 * estimator/pricing.config.js. Needs a free BLS API key (register at
 * https://data.bls.gov/registrationEngine/); unregistered requests
 * are limited and were refused from our build servers.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const OCC = "493021";
const DATATYPE = "08"; // hourly median wage
const CLAMP = [0.8, 1.3];
const STATES = {
  AL: "01", AK: "02", AZ: "04", AR: "05", CA: "06", CO: "08", CT: "09", DE: "10", DC: "11", FL: "12", GA: "13",
  HI: "15", ID: "16", IL: "17", IN: "18", IA: "19", KS: "20", KY: "21", LA: "22", ME: "23", MD: "24", MA: "25",
  MI: "26", MN: "27", MS: "28", MO: "29", MT: "30", NE: "31", NV: "32", NH: "33", NJ: "34", NM: "35", NY: "36",
  NC: "37", ND: "38", OH: "39", OK: "40", OR: "41", PA: "42", RI: "44", SC: "45", SD: "46", TN: "47", TX: "48",
  UT: "49", VT: "50", VA: "51", WA: "53", WV: "54", WI: "55", WY: "56", PR: "72",
};
// OEWS series: OEU + area type + area (7) + industry (6) + occupation (6) + data type (2)
const NATIONAL = "OEUN" + "0000000" + "000000" + OCC + DATATYPE;
function stateSeries(fips) { return "OEUS" + fips + "00000" + "000000" + OCC + DATATYPE; }

function computeIndex(national, byStateWage) {
  const out = {};
  if (!(national > 0)) throw new Error("national wage missing");
  Object.keys(byStateWage).sort().forEach((st) => {
    const w = byStateWage[st];
    if (!(w > 0)) return;
    const k = Math.min(CLAMP[1], Math.max(CLAMP[0], w / national));
    out[st] = Math.round(k * 100) / 100;
  });
  return out;
}

function writeConfig(file, source, byState) {
  const s = fs.readFileSync(file, "utf8");
  const re = /(\/\/ build:labor-index[^\n]*\n)[\s\S]*?(\s*\/\/ \/build:labor-index)/;
  if (!re.test(s)) throw new Error("labor-index markers not found in " + file);
  const block = "    laborIndex: {\n      source: " + JSON.stringify(source) + ",\n      byState: " + JSON.stringify(byState) + ",\n    },";
  fs.writeFileSync(file, s.replace(re, (m, a, b) => a + block + b));
}

async function fetchSeries(ids, key, year) {
  const res = await fetch("https://api.bls.gov/publicAPI/v2/timeseries/data/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ seriesid: ids, startyear: String(year - 1), endyear: String(year), registrationkey: key }),
  });
  const body = await res.json();
  if (body.status !== "REQUEST_SUCCEEDED") throw new Error("BLS: " + (body.message || []).join(" "));
  const out = {};
  body.Results.series.forEach((s) => {
    const latest = (s.data || []).filter((d) => d.value && d.value !== "-")[0];
    if (latest) out[s.seriesID] = { value: Number(latest.value), year: latest.year };
  });
  return out;
}

async function main() {
  const key = process.env.BLS_API_KEY;
  if (!key) { console.error("Set BLS_API_KEY (free registration at https://data.bls.gov/registrationEngine/)."); process.exit(1); }
  const year = new Date().getFullYear();
  const ids = [NATIONAL].concat(Object.values(STATES).map(stateSeries));
  const data = {};
  for (let i = 0; i < ids.length; i += 50) Object.assign(data, await fetchSeries(ids.slice(i, i + 50), key, year));
  const nat = data[NATIONAL];
  if (!nat) throw new Error("no national value returned");
  const wages = {};
  Object.entries(STATES).forEach(([st, f]) => { const d = data[stateSeries(f)]; if (d) wages[st] = d.value; });
  const byState = computeIndex(nat.value, wages);
  const source = "BLS OEWS " + nat.year + ", occupation 49-3021 median hourly wage, state ÷ national, clamped " + CLAMP.join("–");
  console.log(source + "\n" + Object.keys(byState).length + " states", byState);
  if (!process.argv.includes("--dry-run")) {
    writeConfig(path.join(__dirname, "..", "estimator", "pricing.config.js"), source, byState);
    console.log("Updated estimator/pricing.config.js. Bump its ?v= in tools/repair-estimator.html.");
  }
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { computeIndex, writeConfig, stateSeries, NATIONAL };
