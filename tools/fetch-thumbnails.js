#!/usr/bin/env node
/**
 * Saves each story's OWN YouTube thumbnail to images/stories/:
 *   <slug>.jpg      1280x720 (story page, social sharing, structured data)
 *   <slug>-640.jpg  640x360  (story cards)
 *
 * Only the thumbnail of the story's own video (youtubeId in
 * story-library.js) is ever downloaded. Never replace these files with
 * stock photos, AI images, images found online or photos of anyone
 * else. A private or missing video is skipped: the story keeps its
 * neutral placeholder.
 *
 * Usage: node tools/fetch-thumbnails.js   (needs ImageMagick "convert")
 * Then set thumbnail: "/images/stories/<slug>.jpg" in story-library.js
 * for each story it saved, check each image matches the participant,
 * and run node tools/build-stories.js.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const https = require("https");
const { execFileSync } = require("child_process");
const LIB = require("../story-library.js");

const OUT = path.join(__dirname, "..", "images", "stories");
fs.mkdirSync(OUT, { recursive: true });

function get(url) {
  return new Promise((resolve) => {
    https.get(url, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }).on("error", () => resolve({ status: 0, body: null }));
  });
}

(async () => {
  for (const s of LIB.stories) {
    if (!/^[\w-]{11}$/.test(s.youtubeId || "")) { console.log(`skip ${s.slug}: no youtubeId`); continue; }
    // oEmbed answers only for public/unlisted videos.
    const meta = await get(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${s.youtubeId}`);
    if (meta.status !== 200) { console.log(`skip ${s.slug}: video not public (HTTP ${meta.status})`); continue; }
    let img = await get(`https://i.ytimg.com/vi/${s.youtubeId}/maxresdefault.jpg`);
    if (img.status !== 200) img = await get(`https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg`);
    if (img.status !== 200) { console.log(`skip ${s.slug}: no thumbnail`); continue; }
    const tmp = path.join(OUT, `.${s.slug}.src.jpg`);
    fs.writeFileSync(tmp, img.body);
    const big = path.join(OUT, `${s.slug}.jpg`);
    const small = path.join(OUT, `${s.slug}-640.jpg`);
    execFileSync("convert", [tmp, "-resize", "1280x720^", "-gravity", "center", "-extent", "1280x720", "-strip", "-quality", "82", big]);
    execFileSync("convert", [tmp, "-resize", "640x360^", "-gravity", "center", "-extent", "640x360", "-strip", "-quality", "80", small]);
    fs.unlinkSync(tmp);
    console.log(`saved ${s.slug}: "${JSON.parse(meta.body).title}" -> /images/stories/${s.slug}.jpg`);
  }
})();
