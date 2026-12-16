#!/usr/bin/env node
/**
 * Builds the review boards in 07_Creative_Comparison from the rendered PNGs:
 *   C2C_Round01_Comparison_Control_vs_V2-V6_Square.png   control + five Amazon squares, side by side
 *   C2C_Round01_AllPlacements_Amazon_V2-V6.png           all 15 Amazon ads by placement
 *   C2C_Round01_Future_Challengers_Board.png             the five 1:1 challenger mockups
 *
 *   node tools/boards.js      (run tools/render.js first)
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const SRC = path.resolve(__dirname, "..");
const ROOT = path.resolve(SRC, "..");
const OUT = path.join(ROOT, "07_Creative_Comparison");
const cfgs = fs.readdirSync(path.join(SRC, "configs")).filter((f) => f.endsWith(".json") && f !== "campaign.json").sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(SRC, "configs", f), "utf8")));
const amazon = cfgs.filter((c) => c.id.startsWith("AMAZON"));
const challengers = cfgs.filter((c) => c.id.startsWith("CHALLENGER"));
const img = (c, w, h) => "file://" + path.join(ROOT, c.folder, `${c.file_name}_${w}x${h}.png`);
const control = fs.readdirSync(path.join(ROOT, "00_Original_Control")).find((f) => /\.(jpe?g|png)$/i.test(f));
const controlSrc = "file://" + path.join(ROOT, "00_Original_Control", control);

const css = `<meta charset="utf-8"><style>
@font-face { font-family: Inter; font-weight: 100 900; src: url("file://${path.join(SRC, "assets/fonts/inter-var.woff2")}"); }
* { margin: 0; box-sizing: border-box; } body { font-family: Inter, sans-serif; background: #0b1626; color: #fff; padding: 64px 72px 72px; width: max-content; }
header { display: flex; align-items: baseline; justify-content: space-between; gap: 60px; border-bottom: 2px solid rgba(255,255,255,0.15); padding-bottom: 22px; margin-bottom: 40px; }
h1 { font-size: 40px; font-weight: 800; letter-spacing: -0.02em; } h1 b { color: #ff5a36; } header p { font-size: 20px; color: #9fb2c8; }
.grid { display: flex; gap: 30px; align-items: flex-start; }
.tile img { display: block; border-radius: 8px; box-shadow: 0 16px 40px rgba(0,0,0,0.45); background: #fff; }
.n { font-size: 15px; font-weight: 700; letter-spacing: 0.14em; color: #ff5a36; text-transform: uppercase; margin-top: 16px; }
.t { font-size: 22px; font-weight: 700; margin-top: 4px; } .f { font-size: 15px; color: #9fb2c8; margin-top: 6px; line-height: 1.35; max-width: 380px; }
.pix { image-rendering: pixelated; }
.rows { display: grid; gap: 44px; } .row { display: flex; gap: 26px; align-items: flex-end; } .rowcap { width: 260px; align-self: center; }
.dim { font-size: 14px; color: #9fb2c8; margin-top: 8px; text-align: center; }
</style>`;

const tile = (src, n, t, f, cls = "") => `<div class="tile"><img class="${cls}" src="${src}" width="380" height="380"><div class="n">${n}</div><div class="t">${t}</div><div class="f">${f}</div></div>`;
const boards = {
  "C2C_Round01_Comparison_Control_vs_V2-V6_Square.png": `<header><h1>Crash<b>2</b>Claim · Round 01 · Control vs. five Amazon variations</h1><p>1080 × 1080 square feed shown</p></header><div class="grid">` +
    tile(controlSrc, "Control", "Amazon V1", "As received: a 46 × 46 px thumbnail, enlarged here without smoothing. Preserved unedited in 00_Original_Control.", "pix") +
    amazon.map((c) => tile(img(c, 1080, 1080), c.id, c.name, c.file_name)).join("") + `</div>`,
  "C2C_Round01_AllPlacements_Amazon_V2-V6.png": `<header><h1>Crash<b>2</b>Claim · Round 01 · All placements</h1><p>15 Amazon ads · 1:1 · 4:5 · 9:16</p></header><div class="rows">` +
    amazon.map((c) => {
      const im = (w, h) => `<div><img src="${img(c, w, h)}" width="340" height="${Math.round((340 * h) / w)}" style="display:block;border-radius:8px;box-shadow:0 12px 30px rgba(0,0,0,.45)"><div class="dim">${w} × ${h}</div></div>`;
      return `<div class="row"><div class="rowcap"><div class="n">${c.id}</div><div class="t">${c.name}</div><div class="f">${c.file_name}</div></div>${im(1080, 1080)}${im(1080, 1350)}${im(1080, 1920)}</div>`;
    }).join("") + `</div>`,
  "C2C_Round01_Future_Challengers_Board.png": `<header><h1>Crash<b>2</b>Claim · Future challengers (concept mockups)</h1><p>Not for launch · Walmart, Target and Choose Your Reward are pending business approval</p></header><div class="grid">` +
    challengers.map((c) => tile(img(c, 1080, 1080), c.id, c.name, c.status)).join("") + `</div>`,
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, body] of Object.entries(boards)) {
    const tmp = path.join(SRC, ".board.html");
    fs.writeFileSync(tmp, `<!DOCTYPE html><html><head>${css}</head><body>${body}</body></html>`);
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await page.goto("file://" + tmp);
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
    await page.screenshot({ path: path.join(OUT, name), fullPage: true });
    await page.close(); fs.unlinkSync(tmp);
    console.log("wrote 07_Creative_Comparison/" + name);
  }
  await browser.close();
})();
