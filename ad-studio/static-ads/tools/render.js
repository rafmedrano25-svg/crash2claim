#!/usr/bin/env node
/**
 * Crash2Claim static ad renderer.
 *
 * A concept = an HTML template (templates/) + a JSON config (concepts/).
 * Configs inherit campaign.json, can "extends" another config, and can be
 * overridden from the command line. Every render is exact-pixel PNG.
 *
 *   node tools/render.js                                   # all six concepts, all sizes
 *   node tools/render.js concepts/02-beyond-the-crash.json # one concept
 *   node tools/render.js variants/example-state.json       # a saved variation
 *   node tools/render.js concepts/04-case-review.json --state "Arizona"
 *   node tools/render.js concepts/04-case-review.json --sizes 9x16
 *   node tools/render.js concepts/04-case-review.json --set copy.cta="Start Here" --out exports-test
 *
 * Output: exports/<id>[-<state>]/<id>[-<state>]_<W>x<H>.png
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function merge(base, over) {
  const out = JSON.parse(JSON.stringify(base));
  for (const [k, v] of Object.entries(over || {})) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k]) ? merge(out[k], v) : JSON.parse(JSON.stringify(v));
  }
  return out;
}

function loadConfig(file) {
  let cfg = read(file);
  if (cfg.extends) {
    const parent = loadConfig(path.resolve(path.dirname(file), cfg.extends));
    delete cfg.extends;
    cfg = merge(parent, cfg);
  } else {
    cfg = merge(read(path.join(ROOT, "campaign.json")), cfg);
  }
  return cfg;
}

function setPath(obj, dotted, value) {
  const keys = dotted.split(".");
  let o = obj;
  keys.slice(0, -1).forEach((k) => { o[k] = o[k] && typeof o[k] === "object" ? o[k] : {}; o = o[k]; });
  o[keys.at(-1)] = value;
}

function parseArgs(argv) {
  const files = [], opt = { sets: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--state") opt.state = argv[++i];
    else if (a === "--sizes") opt.sizes = argv[++i].split(",");
    else if (a === "--out") opt.out = argv[++i];
    else if (a === "--set") opt.sets.push(argv[++i]);
    else files.push(a);
  }
  return { files, opt };
}

async function renderOne(browser, file, opt) {
  let cfg = loadConfig(path.resolve(file));
  if (opt.state != null) cfg.state = opt.state;
  for (const s of opt.sets) { const [k, ...v] = s.split("="); setPath(cfg, k, v.join("=")); }
  // state-specific copy only switches on when a state is set
  if (cfg.state && cfg.state_copy) cfg.copy = merge(cfg.copy, cfg.state_copy);

  const name = cfg.id + (cfg.state ? "-" + slug(cfg.state) : "");
  const outDir = path.resolve(ROOT, opt.out || "exports", name);
  fs.mkdirSync(outDir, { recursive: true });
  const template = path.join(ROOT, "templates", cfg.template);
  const results = [];
  for (const size of opt.sizes || cfg.sizes) {
    const [w, h] = cfg.dimensions[size];
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.addInitScript((ad) => { window.AD = ad; }, cfg);
    await page.goto("file://" + template + "?size=" + size);
    await page.waitForFunction(() => window.AD_READY === true, null, { timeout: 60000 });
    const problems = await page.evaluate(() => window.AD_PROBLEMS || []);
    const file = path.join(outDir, `${name}_${w}x${h}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: w, height: h } });
    await page.close();
    results.push(path.relative(ROOT, file));
    console.log(`${problems.length ? "!!" : "ok"}  ${path.relative(ROOT, file)}${problems.length ? "   " + problems.join("; ") : ""}`);
    if (problems.length) process.exitCode = 1;
  }
  return results;
}

(async () => {
  const { files, opt } = parseArgs(process.argv.slice(2));
  const targets = files.length ? files : fs.readdirSync(path.join(ROOT, "concepts")).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(ROOT, "concepts", f));
  const browser = await chromium.launch();
  for (const f of targets) await renderOne(browser, f, opt);
  await browser.close();
})();
