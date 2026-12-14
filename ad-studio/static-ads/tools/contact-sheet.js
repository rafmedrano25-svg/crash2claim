#!/usr/bin/env node
/**
 * Builds the review sheets from the rendered PNGs in exports/:
 *   contact-sheet.png        the six concepts side by side (4:5 portrait feed)
 *   contact-sheet-all.png    all 18 ads: one row per concept, 1:1 / 4:5 / 9:16
 *
 *   node tools/contact-sheet.js            (run tools/render.js first)
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const concepts = fs.readdirSync(path.join(ROOT, "concepts")).filter((f) => f.endsWith(".json")).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, "concepts", f), "utf8")));
const src = (c, w, h) => "file://" + path.join(ROOT, "exports", c.id, `${c.id}_${w}x${h}.png`);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const head = `<meta charset="utf-8"><style>
@font-face { font-family: Inter; font-weight: 100 900; src: url("file://${path.join(ROOT, "assets/fonts/inter-var.woff2")}"); }
* { margin: 0; box-sizing: border-box; } body { font-family: Inter, sans-serif; background: #0b1626; color: #fff; padding: 72px 80px 80px; width: max-content; }
header { display: flex; align-items: baseline; justify-content: space-between; border-bottom: 2px solid rgba(255,255,255,0.15); padding-bottom: 26px; margin-bottom: 48px; }
h1 { font-size: 44px; font-weight: 800; letter-spacing: -0.02em; } h1 b { color: #ff5a36; }
header p { font-size: 22px; color: #9fb2c8; }
.grid { display: flex; gap: 36px; align-items: flex-start; }
.card img { display: block; border-radius: 10px; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
.cap { margin-top: 20px; } .cap .n { font-size: 16px; font-weight: 700; letter-spacing: 0.14em; color: #ff5a36; text-transform: uppercase; }
.cap .t { font-size: 24px; font-weight: 700; margin-top: 6px; } .cap .f { font-size: 16px; color: #9fb2c8; margin-top: 6px; line-height: 1.35; max-width: 420px; }
.row { display: flex; gap: 28px; align-items: flex-end; } .rows { display: grid; gap: 56px; }
.rowcap { width: 300px; align-self: center; } .dim { font-size: 15px; color: #9fb2c8; margin-top: 10px; text-align: center; }
</style>`;

function primarySheet() {
  const cards = concepts.map((c) => {
    const [num, ...name] = c.concept.split(" — ");
    return `<div class="card"><img src="${src(c, 1080, 1350)}" width="420" height="525"><div class="cap"><div class="n">Concept ${esc(num)}</div><div class="t">${esc(name.join(" — "))}</div><div class="f">${esc(c.format)}</div></div></div>`;
  }).join("");
  return `<!DOCTYPE html><html><head>${head}</head><body><header><h1>Crash<b>2</b>Claim · Static Meta Ads</h1><p>Six concepts · 1080 × 1350 portrait feed shown · each also in 1080 × 1080 and 1080 × 1920</p></header><div class="grid">${cards}</div></body></html>`;
}

function fullSheet() {
  const rows = concepts.map((c) => {
    const [num, ...name] = c.concept.split(" — ");
    const im = (w, h, dw) => `<div><img src="${src(c, w, h)}" width="${dw}" height="${Math.round((dw * h) / w)}" style="display:block;border-radius:8px;box-shadow:0 14px 34px rgba(0,0,0,.45)"><div class="dim">${w} × ${h}</div></div>`;
    return `<div class="row"><div class="rowcap cap"><div class="n">Concept ${esc(num)}</div><div class="t">${esc(name.join(" — "))}</div><div class="f">${esc(c.format)}</div></div>${im(1080, 1080, 400)}${im(1080, 1350, 400)}${im(1080, 1920, 400)}</div>`;
  }).join("");
  return `<!DOCTYPE html><html><head>${head}</head><body><header><h1>Crash<b>2</b>Claim · Static Meta Ads · All placements</h1><p>&nbsp;&nbsp;18 finished ads</p></header><div class="rows">${rows}</div></body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, html] of [["contact-sheet.png", primarySheet()], ["contact-sheet-all.png", fullSheet()]]) {
    const tmp = path.join(ROOT, ".sheet.html");
    fs.writeFileSync(tmp, html);
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 });
    await page.goto("file://" + tmp);
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
    await page.screenshot({ path: path.join(ROOT, name), fullPage: true });
    await page.close();
    fs.unlinkSync(tmp);
    console.log("wrote", name);
  }
  await browser.close();
})();
