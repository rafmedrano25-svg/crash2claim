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
 *     images/stories/<slug>-photo.jpg, so the website can rebuild the
 *     branding in HTML (story-cards.js thumbMedia) without showing the
 *     baked-in logo twice, and
 *   - reads the verified YouTube title, and, when the YOUTUBE_API_KEY
 *     environment variable is set, the duration (YouTube Data API v3,
 *     free quota), and
 *   - records the video's real first public publication time
 *     (uploadDate, ISO 8601 with time zone) for its VideoObject. In
 *     order: a verified value already saved in story-status.json
 *     (the first one found is kept for good), a verified uploadDate
 *     typed in story-library.js, the YouTube Data API (publishedAt),
 *     or the channel's public YouTube feed (<published>, the same
 *     value; no key needed, but it only lists the 15 newest uploads).
 *     There is no other fallback: without one of these, uploadDate
 *     stays null and the page has no VideoObject (tools/video-schema.js).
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
const { isIsoWithTimeZone } = require("./video-schema.js");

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

// Image files are named after the story's slug (its name-free ID and
// URL), because image URLs are public too (og:image, structured data).
function imgName(story) { return story.slug; }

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

// Channel feed: { videoId: "2026-12-14T21:00:17+00:00" } (publication
// time of the channel's 15 newest public videos). {} if unavailable.
function parseFeed(xml) {
  const out = {};
  for (const e of String(xml || "").match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    const id = (e.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/) || [])[1];
    const pub = (e.match(/<published>([^<]+)<\/published>/) || [])[1];
    if (id && isIsoWithTimeZone(pub)) out[id] = pub;
  }
  return out;
}

async function channelFeed(channelId, log) {
  if (!channelId) return {};
  try {
    const res = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`);
    if (!res.ok) { log(`  YouTube channel feed answered ${res.status}`); return {}; }
    return parseFeed(await res.text());
  } catch (e) {
    log(`  YouTube channel feed unreachable (${e.message})`);
    return {};
  }
}

async function resolveStatus(lib, site, prev, log) {
  log = log || console.log;
  const today = todayIn(site.timeZone);
  const apiKey = process.env.YOUTUBE_API_KEY || "";
  const out = { generatedAt: new Date().toISOString(), today, stories: {} };
  let feed = null; // fetched once, only if a public video still needs its date

  for (const s of lib.stories) {
    const before = (prev && prev.stories && prev.stories[s.slug]) || {};
    const st = {
      live: false,
      videoPublic: before.videoPublic === true,
      videoTitle: before.videoTitle || null,
      // Only a verified ISO 8601 time with time zone is ever kept.
      uploadDate: isIsoWithTimeZone(before.uploadDate) ? before.uploadDate : null,
      uploadDateSource: isIsoWithTimeZone(before.uploadDate) ? before.uploadDateSource || null : null,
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
            const pub = item.snippet && item.snippet.publishedAt;
            if (!st.uploadDate && isIsoWithTimeZone(pub)) { st.uploadDate = pub; st.uploadDateSource = "youtube-data-api"; }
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

    // Real first public publication time (see the header). Never a
    // guess: no today's date, deploy date or publishDate fallback.
    if (st.videoPublic && !st.uploadDate) {
      if (isIsoWithTimeZone(s.uploadDate)) {
        st.uploadDate = s.uploadDate; st.uploadDateSource = "story-library";
      } else {
        if (!feed) feed = await channelFeed(site.youtubeChannelId, log);
        if (feed[s.youtubeId]) { st.uploadDate = feed[s.youtubeId]; st.uploadDateSource = "youtube-channel-feed"; }
        else log(`  ${s.slug}: publication time not found yet (no VideoObject until it is)`);
      }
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

module.exports = { resolveStatus, savePhoto, todayIn, fromIsoDuration, parseFeed };
