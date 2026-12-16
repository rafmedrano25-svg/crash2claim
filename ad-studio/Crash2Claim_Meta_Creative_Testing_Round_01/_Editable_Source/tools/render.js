#!/usr/bin/env node
/**
 * Renders the round-01 creatives to exact-size PNGs.
 *
 *   node tools/render.js                               # everything in configs/ (except campaign.json)
 *   node tools/render.js configs/amazon-v3-dark.json   # one creative
 *   node tools/render.js configs/amazon-v3-dark.json --sizes 9x16
 *   node tools/render.js configs/amazon-v2-control-optimization.json --set copy.cta="Apply Today" --out ../_tests
 *
 * Output: ../<folder>/<file_name>_<W>x<H>.png  (folder and file_name come from the config)
 * Each render checks for text overflow, overlapping blocks and the 9:16 safe zone,
 * prints "!!" on a problem and exits non-zero.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const SRC = path.resolve(__dirname, "..");
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const merge = (a, b) => {
  const o = JSON.parse(JSON.stringify(a));
  for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === "object" && !Array.isArray(v) && o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) ? merge(o[k], v) : JSON.parse(JSON.stringify(v));
  return o;
};
const DIMS = { "1x1": [1080, 1080], "4x5": [1080, 1350], "9x16": [1080, 1920] };

function load(file) {
  let cfg = read(file);
  if (cfg.extends) { const p = load(path.resolve(path.dirname(file), cfg.extends)); delete cfg.extends; return merge(p, cfg); }
  return merge(read(path.join(SRC, "configs", "campaign.json")), cfg);
}

(async () => {
  const args = process.argv.slice(2), files = [], opt = { sets: [] };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--sizes") opt.sizes = args[++i].split(",");
    else if (args[i] === "--out") opt.out = args[++i];
    else if (args[i] === "--set") opt.sets.push(args[++i]);
    else files.push(args[i]);
  }
  const targets = files.length ? files : fs.readdirSync(path.join(SRC, "configs")).filter((f) => f.endsWith(".json") && f !== "campaign.json").sort().map((f) => path.join(SRC, "configs", f));
  const browser = await chromium.launch();
  for (const f of targets) {
    const cfg = load(path.resolve(f));
    for (const s of opt.sets) { const [k, ...v] = s.split("="); let o = cfg; const ks = k.split("."); ks.slice(0, -1).forEach((x) => (o = o[x] = o[x] || {})); o[ks.at(-1)] = v.join("="); }
    // gift card artwork paths are relative to _Editable_Source
    for (const c of Object.values(cfg.cards || {})) if (c.image && !/^(file|data|https?):/.test(c.image)) c.image = "file://" + path.join(SRC, c.image);
    const outDir = opt.out ? path.resolve(SRC, opt.out) : path.resolve(SRC, "..", cfg.folder);
    fs.mkdirSync(outDir, { recursive: true });
    for (const size of opt.sizes || cfg.sizes) {
      const [w, h] = DIMS[size];
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      await page.addInitScript((ad) => { window.AD = ad; }, cfg);
      await page.goto("file://" + path.join(SRC, "templates", cfg.template) + "?size=" + size);
      await page.waitForFunction(() => window.AD_READY === true, null, { timeout: 60000 });
      const problems = await page.evaluate(() => window.AD_PROBLEMS || []);
      const out = path.join(outDir, `${cfg.file_name}_${w}x${h}.png`);
      await page.screenshot({ path: out, clip: { x: 0, y: 0, width: w, height: h } });
      await page.close();
      console.log(`${problems.length ? "!!" : "ok"}  ${path.relative(path.resolve(SRC, ".."), out)}${problems.length ? "   " + problems.join("; ") : ""}`);
      if (problems.length) process.exitCode = 1;
    }
  }
  await browser.close();
})();
