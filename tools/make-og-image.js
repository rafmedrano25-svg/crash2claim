#!/usr/bin/env node
/**
 * Renders the default social-sharing image (og-image.png, 1200x630)
 * from site.config.js with the site's Inter font. Run locally when the
 * brand changes (needs Playwright + Chromium):  node tools/make-og-image.js
 * No people, photos or stock imagery: type and brand colors only.
 */
"use strict";
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");
const SITE = require("../site.config.js");

const ROOT = path.join(__dirname, "..");
const font = fs.readFileSync(path.join(ROOT, "fonts", "inter-latin-var.woff2")).toString("base64");
const [a, b, c] = SITE.wordmark;

const html = `<!doctype html><html><head><style>
@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${font}) format("woff2")}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;font-family:Inter;background:#0f2540;color:#fff;position:relative;overflow:hidden;-webkit-font-smoothing:antialiased}
.glow{position:absolute;right:-180px;top:-220px;width:720px;height:720px;border-radius:50%;background:radial-gradient(circle,rgba(14,165,164,.22),rgba(14,165,164,0) 65%)}
.wrap{position:absolute;inset:0;padding:84px 92px;display:flex;flex-direction:column}
.mark{font-size:44px;font-weight:600;letter-spacing:-.02em}
.mark span{color:#ff5a36}
.bar{width:72px;height:5px;border-radius:3px;background:#ff5a36;margin:86px 0 30px}
h1{font-size:76px;font-weight:600;letter-spacing:-.03em;line-height:1.05}
p{margin-top:22px;font-size:28px;color:rgba(255,255,255,.75)}
.url{position:absolute;left:92px;bottom:64px;font-size:22px;font-weight:500;color:rgba(255,255,255,.55);letter-spacing:.01em}
</style></head><body><div class="glow"></div><div class="wrap">
<div class="mark">${a}<span>${b}</span>${c}</div><div class="bar"></div>
<h1>Every Accident Has a Story.</h1><p>Real accident stories, told by the people who lived them.</p></div>
<div class="url">${SITE.url.replace(/^https?:\/\//, "")}</div></body></html>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(ROOT, "og-image.png") });
  await browser.close();
  console.log("wrote og-image.png");
})();
