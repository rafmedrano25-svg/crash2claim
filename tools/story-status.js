/**
 * Scheduled publishing: decides which stories are live.
 * -----------------------------------------------------------------
 * A story is live only when BOTH are true:
 *   - its publishDate (if any) has arrived in SITE.timeZone, and
 *   - YouTube confirms the video is public (oEmbed answers 200; it
 *     refuses private and scheduled videos).
 *
 * For live stories it also:
 *   - saves the video's OWN YouTube thumbnail to images/stories/
 *     (never any other image),
 *   - crops the participant photo out of that same thumbnail (the
 *     right-hand 45% of the branded 1280x720 template) to
 *     images/stories/<url>-photo.jpg, so the website can rebuild the
 *     branding in HTML (story-cards.js thumbMedia) without showing the
 *     baked-in logo twice, and
 *   - reads the verified YouTube title, and, when the YOUTUBE_API_KEY
 *     environment variable is set, the verified publication date and
 *     duration (YouTube Data API v3, free quota).
 *
 * If YouTube can't be reached, the previous result (story-status.json)
 * is kept, so a network hiccup never unpublishes or publishes a story.
 * Used by tools/build.js. No dependencies (Node 18+ global fetch).
 * -----------------------------------------------------------------
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const IMG_DIR = path.join(ROOT, "images", "stories");

function todayIn(timeZone) {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

async function get(url, opts) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, Object.assign({ signal: ctrl.signal }, opts || {}));
    return res;
  } finally {
    clearTimeout(t);
  }
}

// "PT4M43S" -> "4:43"
function fromIsoDuration(iso) {
  const m = String(iso || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  const h = +(m[1] || 0), min = +(m[2] || 0), s = +(m[3] || 0);
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(min).padStart(2, "0")}:${ss}` : `${min}:${ss}`;
}

// Image files are named after the story's public URL (urlSlug), never
// a name-bearing internal ID, because image URLs are public too
// (og:image, structured data). Same as slug when no urlSlug is set.
function imgName(story) { return story.urlSlug || story.slug; }

function haveConvert() {
  try { execFileSync("convert", ["-version"], { stdio: "ignore" }); return true; } catch (e) { return false; }
}

async function saveThumbnail(story, log) {
  const big = path.join(IMG_DIR, `${imgName(story)}.jpg`);
  const small = path.join(IMG_DIR, `${imgName(story)}-640.jpg`);
  if (fs.existsSync(big) && fs.existsSync(small)) return true;
  fs.mkdirSync(IMG_DIR, { recursive: true });
  let res = await get(`https://i.ytimg.com/vi/${story.youtubeId}/maxresdefault.jpg`);
  if (!res.ok) res = await get(`https://i.ytimg.com/vi/${story.youtubeId}/sddefault.jpg`);
  if (!res.ok) { log(`  ${story.slug}: YouTube thumbnail not available yet`); return false; }
  const buf = Buffer.from(await res.arrayBuffer());
  if (haveConvert()) {
    const tmp = big + ".src";
    fs.writeFileSync(tmp, buf);
    execFileSync("convert", [tmp, "-resize", "1280x720^", "-gravity", "center", "-extent", "1280x720", "-strip", "-quality", "82", big]);
    execFileSync("convert", [tmp, "-resize", "640x360^", "-gravity", "center", "-extent", "640x360", "-strip", "-quality", "80", small]);
    fs.unlinkSync(tmp);
  } else {
    fs.writeFileSync(big, buf);
    fs.writeFileSync(small, buf);
  }
  log(`  ${story.slug}: saved its own YouTube thumbnail`);
  return true;
}

// The participant photo is the right-hand 45% of the branded YouTube
// thumbnail (Taylor's thumbnail is the master template: navy panel
// 0-704px, photo 704-1280px). Set thumbnailPhoto: false on a story in
// story-library.js if its thumbnail doesn't follow that template.
const PHOTO_CROP = "576x720+704+0";

function savePhoto(story, log) {
  const big = path.join(IMG_DIR, `${imgName(story)}.jpg`);
  const photo = path.join(IMG_DIR, `${imgName(story)}-photo.jpg`);
  const small = path.join(IMG_DIR, `${imgName(story)}-photo-320.jpg`);
  if (fs.existsSync(photo) && fs.existsSync(small)) return true;
  if (!fs.existsSync(big) || !haveConvert()) return false;
  execFileSync("convert", [big, "-crop", PHOTO_CROP, "+repage", "-strip", "-quality", "82", photo]);
  execFileSync("convert", [photo, "-resize", "320x400", "-strip", "-quality", "80", small]);
  log(`  ${story.slug}: cropped participant photo from its own thumbnail`);
  return true;
}

async function resolveStatus(lib, site, prev, log) {
  log = log || console.log;
  const today = todayIn(site.timeZone);
  const apiKey = process.env.YOUTUBE_API_KEY || "";
  const out = { generatedAt: new Date().toISOString(), today, stories: {} };

  for (const s of lib.stories) {
    const before = (prev && prev.stories && prev.stories[s.slug]) || {};
    const st = {
      live: false,
      videoPublic: before.videoPublic === true,
      videoTitle: before.videoTitle || null,
      uploadDate: before.uploadDate || null,
      duration: before.duration || null,
      thumbnail: null,
      photo: null,
    };
    const dateReached = !s.publishDate || s.publishDate <= today;

    if (dateReached) {
      try {
        const res = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + s.youtubeId)}`);
        if (res.ok) {
          const j = await res.json();
          st.videoPublic = true;
          if (s.useYouTubeTitle !== false) st.videoTitle = j.title || st.videoTitle;
        } else if ([401, 403, 404].includes(res.status)) {
          st.videoPublic = false; // private, scheduled or removed
        } else {
          log(`  ${s.slug}: YouTube answered ${res.status}; keeping previous status`);
        }
      } catch (e) {
        log(`  ${s.slug}: YouTube unreachable (${e.message}); keeping previous status`);
      }

      if (st.videoPublic && apiKey) {
        try {
          const res = await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${s.youtubeId}`, { headers: { "X-Goog-Api-Key": apiKey } });
          const j = res.ok ? await res.json() : null;
          const item = j && j.items && j.items[0];
          if (item) {
            st.uploadDate = item.snippet && item.snippet.publishedAt ? item.snippet.publishedAt : st.uploadDate;
            st.duration = fromIsoDuration(item.contentDetails && item.contentDetails.duration) || st.duration;
            if (s.useYouTubeTitle !== false) st.videoTitle = (item.snippet && item.snippet.title) || st.videoTitle;
          } else if (!res.ok) {
            log(`  ${s.slug}: YouTube Data API answered ${res.status}`);
          }
        } catch (e) {
          log(`  ${s.slug}: YouTube Data API unreachable (${e.message})`);
        }
      }
    } else {
      st.videoPublic = false;
    }

    // Website-only metadata: never keep a YouTube title for this story
    // (story-status.json is public).
    if (s.useYouTubeTitle === false) st.videoTitle = null;

    st.live = dateReached && st.videoPublic;
    if (st.live) {
      let has = fs.existsSync(path.join(IMG_DIR, `${imgName(s)}.jpg`));
      if (!has) {
        try { has = await saveThumbnail(s, log); } catch (e) { log(`  ${s.slug}: thumbnail error ${e.message}`); }
      }
      if (has) st.thumbnail = `/images/stories/${imgName(s)}.jpg`;
      if (has && s.thumbnailPhoto !== false) {
        let photo = false;
        try { photo = savePhoto(s, log); } catch (e) { log(`  ${s.slug}: photo crop error ${e.message}`); }
        if (photo) st.photo = `/images/stories/${imgName(s)}-photo.jpg`;
      }
    }
    log(`  ${s.slug}: ${st.live ? "LIVE" : "upcoming"}${s.publishDate ? " (date " + s.publishDate + ")" : ""}${st.uploadDate ? ", published " + st.uploadDate : ""}`);
    out.stories[s.slug] = st;
  }
  return out;
}

module.exports = { resolveStatus, savePhoto, todayIn, fromIsoDuration };
