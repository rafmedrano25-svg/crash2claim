#!/usr/bin/env node
/**
 * Renders the original procedural image plates in tools/plates/*.html to
 * assets/plates/<name>.jpg. Plates are deterministic (seeded), so the same
 * command always reproduces the same image.
 *
 *   node tools/render-plates.js              # all plates
 *   node tools/render-plates.js rain-night   # one plate
 *   node tools/render-plates.js rain-night --seed 23   # alternate take
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const PLATES = path.join(__dirname, "plates");
const OUT = path.join(ROOT, "assets", "plates");

(async () => {
  const args = process.argv.slice(2);
  const seedIx = args.indexOf("--seed");
  const seed = seedIx >= 0 ? args.splice(seedIx, 2)[1] : null;
  const names = args.length ? args : fs.readdirSync(PLATES).filter((f) => f.endsWith(".html")).map((f) => f.replace(/\.html$/, ""));
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
  for (const name of names) {
    const url = "file://" + path.join(PLATES, name + ".html") + (seed ? `?seed=${seed}` : "");
    await page.goto(url);
    await page.waitForFunction(() => window.PLATE_READY === true, null, { timeout: 180000 });
    const data = await page.evaluate(() => document.getElementById("c").toDataURL("image/jpeg", 0.93));
    const file = path.join(OUT, `${name}${seed ? "-s" + seed : ""}.jpg`);
    fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
    console.log("wrote", path.relative(ROOT, file));
  }
  await browser.close();
})();
