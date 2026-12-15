// Run: node tests/video-structured-data.test.js
// Regression tests for VideoObject structured data (Search Console:
// "Missing field uploadDate"). No network: YouTube is mocked.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const VIDEO = require("../tools/video-schema.js");
const { resolveStatus, parseFeed } = require("../tools/story-status.js");
const LIB = require("../story-library.js");

const ROOT = path.join(__dirname, "..");
let n = 0;
const pending = [];
const t = (name, fn) => pending.push([name, fn]);

const PUB = { "@type": "Organization", name: "Crash2Claim", url: "https://crash2claim.com" };
const base = { live: true, url: "https://crash2claim.com/stories/x", name: "A video", description: "d", thumbnailUrl: "https://crash2claim.com/images/stories/x.jpg", youtubeId: "wDv6n8mVzOA", uploadDate: "2026-12-14T21:00:17+00:00", duration: "PT2M27S", publisher: PUB };

// ---------------------------------------------------------------
// uploadDate format
// ---------------------------------------------------------------
t("uploadDate must be ISO 8601 with a time zone", () => {
  ["2026-12-14T21:00:17+00:00", "2026-12-14T21:00:17Z", "2026-12-14T16:00:17-05:00", "2026-12-14T21:00:17.123Z"].forEach((d) => assert(VIDEO.isIsoWithTimeZone(d), d));
  ["2026-12-14", "2026-12-14T21:00:17", "Dec 14, 2026", "", null, undefined, "2026-13-45T99:00:00Z"].forEach((d) => assert(!VIDEO.isIsoWithTimeZone(d), String(d)));
});

// ---------------------------------------------------------------
// VideoObject builder
// ---------------------------------------------------------------
t("a live video with real data gets every required field", () => {
  const { video, missing } = VIDEO.videoObject(base);
  assert.deepStrictEqual(missing, []);
  assert.deepStrictEqual(VIDEO.problems(video), []);
  assert.strictEqual(video.uploadDate, "2026-12-14T21:00:17+00:00");
  assert.strictEqual(video.name, "A video");
  assert.deepStrictEqual(video.thumbnailUrl, ["https://crash2claim.com/images/stories/x.jpg"]);
  assert.strictEqual(video.embedUrl, "https://www.youtube.com/embed/wDv6n8mVzOA");
});
t("no VideoObject without the real publication time (no fallback date)", () => {
  [undefined, null, "", "2026-12-14", "2026-12-14T21:00:17"].forEach((d) => {
    const r = VIDEO.videoObject(Object.assign({}, base, { uploadDate: d }));
    assert.strictEqual(r.video, null, String(d));
    assert.deepStrictEqual(r.missing, ["uploadDate"]);
  });
});
t("scheduled or unpublished stories never get a VideoObject", () => {
  assert.strictEqual(VIDEO.videoObject(Object.assign({}, base, { live: false })).video, null);
});
t("no VideoObject without a name", () => {
  assert.deepStrictEqual(VIDEO.videoObject(Object.assign({}, base, { name: " " })).missing, ["name"]);
});
t("thumbnailUrl falls back only to the same video's YouTube thumbnail", () => {
  const { video } = VIDEO.videoObject(Object.assign({}, base, { thumbnailUrl: null }));
  assert.deepStrictEqual(video.thumbnailUrl, ["https://i.ytimg.com/vi/wDv6n8mVzOA/hqdefault.jpg"]);
});

// ---------------------------------------------------------------
// Publication time from YouTube (mocked)
// ---------------------------------------------------------------
const FEED = `<feed><entry><yt:videoId>wDv6n8mVzOA</yt:videoId><published>2026-12-14T21:00:17+00:00</published></entry>
<entry><yt:videoId>goRcD27cXiE</yt:videoId><published>2026-12-11T03:13:38+00:00</published></entry>
<entry><yt:videoId>BADDATE0000</yt:videoId><published>yesterday</published></entry></feed>`;

t("channel feed parser keeps only valid publication times", () => {
  assert.deepStrictEqual(parseFeed(FEED), { wDv6n8mVzOA: "2026-12-14T21:00:17+00:00", goRcD27cXiE: "2026-12-11T03:13:38+00:00" });
  assert.deepStrictEqual(parseFeed(""), {});
});

// Mock YouTube: oEmbed answers 200 for public ids, 403 otherwise;
// the channel feed returns `feed`; thumbnails 404.
function mockFetch(publicIds, feed) {
  const calls = [];
  global.fetch = async (url) => {
    url = String(url);
    calls.push(url);
    const resp = (status, body) => ({ ok: status === 200, status, json: async () => JSON.parse(body), text: async () => body, arrayBuffer: async () => new ArrayBuffer(0) });
    if (url.includes("/oembed")) {
      const id = decodeURIComponent(url).match(/v=([\w-]{11})/)[1];
      return publicIds.includes(id) ? resp(200, JSON.stringify({ title: "T " + id })) : resp(403, "");
    }
    if (url.includes("/feeds/videos.xml")) return feed === null ? resp(500, "") : resp(200, feed);
    return resp(404, "");
  };
  return calls;
}
// Real slugs (their images exist), so no thumbnail download is tried.
const story = (o) => Object.assign({ slug: "rear-ended-at-a-crosswalk", name: "Max", youtubeId: "wDv6n8mVzOA", publishDate: null }, o);
const SITE = { timeZone: "America/New_York", youtubeChannelId: "UCRQLdFCecoo-b_Uj_4CLCxA" };
const quiet = () => {};
const run = (stories, prev) => resolveStatus({ stories }, SITE, prev || null, quiet);

t("a public video gets its publication time from the channel feed", async () => {
  mockFetch(["wDv6n8mVzOA"], FEED);
  const st = (await run([story()])).stories["rear-ended-at-a-crosswalk"];
  assert.strictEqual(st.live, true);
  assert.strictEqual(st.uploadDate, "2026-12-14T21:00:17+00:00");
  assert.strictEqual(st.uploadDateSource, "youtube-channel-feed");
});
t("never today's or the deploy date when YouTube has no time yet", async () => {
  mockFetch(["wDv6n8mVzOA"], "<feed></feed>");
  const st = (await run([story()])).stories["rear-ended-at-a-crosswalk"];
  assert.strictEqual(st.live, true);
  assert.strictEqual(st.uploadDate, null);
  mockFetch(["wDv6n8mVzOA"], null); // feed down
  assert.strictEqual((await run([story()])).stories["rear-ended-at-a-crosswalk"].uploadDate, null);
});
t("a scheduled (private) video gets no publication time", async () => {
  const calls = mockFetch([], FEED);
  const st = (await run([story({ publishDate: "2026-12-14" })])).stories["rear-ended-at-a-crosswalk"];
  assert.strictEqual(st.live, false);
  assert.strictEqual(st.uploadDate, null);
  assert(!calls.some((u) => u.includes("/feeds/")), "feed not asked for a private video");
});
t("a future publishDate is not checked or dated", async () => {
  const calls = mockFetch(["wDv6n8mVzOA"], FEED);
  const st = (await run([story({ publishDate: "2999-01-01" })])).stories["rear-ended-at-a-crosswalk"];
  assert.strictEqual(st.live, false);
  assert.strictEqual(st.uploadDate, null);
  assert.strictEqual(calls.length, 0);
});
t("the first verified publication time is kept", async () => {
  mockFetch(["wDv6n8mVzOA"], FEED.replace("2026-12-14T21:00:17+00:00", "2027-01-01T00:00:00+00:00"));
  const prev = { stories: { "rear-ended-at-a-crosswalk": { videoPublic: true, uploadDate: "2026-12-14T21:00:17+00:00", uploadDateSource: "youtube-channel-feed" } } };
  const st = (await run([story()], prev)).stories["rear-ended-at-a-crosswalk"];
  assert.strictEqual(st.uploadDate, "2026-12-14T21:00:17+00:00");
});
t("an invalid saved date is dropped and re-read from YouTube", async () => {
  mockFetch(["wDv6n8mVzOA"], FEED);
  const prev = { stories: { "rear-ended-at-a-crosswalk": { videoPublic: true, uploadDate: "2026-12-14" } } };
  assert.strictEqual((await run([story()], prev)).stories["rear-ended-at-a-crosswalk"].uploadDate, "2026-12-14T21:00:17+00:00");
});
t("a verified uploadDate in story-library.js is used before the feed", async () => {
  mockFetch(["wDv6n8mVzOA"], "<feed></feed>");
  const st = (await run([story({ uploadDate: "2026-12-14T16:00:17-05:00" })])).stories["rear-ended-at-a-crosswalk"];
  assert.strictEqual(st.uploadDate, "2026-12-14T16:00:17-05:00");
  assert.strictEqual(st.uploadDateSource, "story-library");
});

// ---------------------------------------------------------------
// The built site (story-pages/*.html as generated by tools/build.js)
// ---------------------------------------------------------------
function ldBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}
function allTypes(node, type, out) {
  out = out || [];
  if (Array.isArray(node)) node.forEach((x) => allTypes(x, type, out));
  else if (node && typeof node === "object") {
    if (node["@type"] === type) out.push(node);
    Object.values(node).forEach((x) => allTypes(x, type, out));
  }
  return out;
}
function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name.startsWith(".") || d.name === "node_modules") return [];
    const p = path.join(dir, d.name);
    return d.isDirectory() ? htmlFiles(p) : d.name.endsWith(".html") ? [p] : [];
  });
}
const status = JSON.parse(fs.readFileSync(path.join(ROOT, "story-status.json"), "utf8"));

t("every VideoObject on the site has name, thumbnailUrl and a valid uploadDate", () => {
  let count = 0;
  for (const f of htmlFiles(ROOT)) {
    for (const v of allTypes(ldBlocks(fs.readFileSync(f, "utf8")), "VideoObject")) {
      count++;
      assert.deepStrictEqual(VIDEO.problems(v), [], path.relative(ROOT, f));
      assert(v.embedUrl && v.description, path.relative(ROOT, f) + ": embedUrl/description");
    }
  }
  assert(count > 0, "no VideoObject found at all");
});
t("story pages: VideoObject only for live stories, with the saved YouTube time", () => {
  for (const s of LIB.stories) {
    const html = fs.readFileSync(path.join(ROOT, "story-pages", s.slug + ".html"), "utf8");
    const ld = ldBlocks(html);
    const videos = allTypes(ld, "VideoObject");
    const st = status.stories[s.slug] || {};
    if (!st.live) {
      assert.strictEqual(videos.length, 0, s.slug + ": scheduled story exposes a VideoObject");
      assert(/<meta name="robots" content="noindex/.test(html), s.slug + ": scheduled story must be noindex");
      assert(!/youtube(-nocookie)?\.com\/embed\//.test(html), s.slug + ": scheduled story must not embed the video");
      continue;
    }
    if (!VIDEO.isIsoWithTimeZone(st.uploadDate)) { assert.strictEqual(videos.length, 0, s.slug); continue; }
    assert.strictEqual(videos.length, 1, s.slug + ": one VideoObject");
    assert.strictEqual(videos[0].uploadDate, st.uploadDate, s.slug);
    assert(videos[0].embedUrl.endsWith("/" + s.youtubeId), s.slug + ": embedUrl is this story's video");
    // An Article may point at the VideoObject only when it exists.
    allTypes(ld, "Article").forEach((a) => a.video && assert.strictEqual(a.video["@id"], videos[0]["@id"]));
  }
});
t("published stories currently on the site have their real publication time", () => {
  const live = LIB.stories.filter((s) => status.stories[s.slug] && status.stories[s.slug].live);
  assert(live.length > 0);
  live.forEach((s) => assert(VIDEO.isIsoWithTimeZone(status.stories[s.slug].uploadDate), s.slug + " has no uploadDate"));
});

(async () => {
  const realFetch = global.fetch;
  for (const [name, fn] of pending) { await fn(); n++; console.log("ok -", name); }
  global.fetch = realFetch;
  console.log(`\n${n} tests passed`);
})().catch((e) => { console.error(e); process.exit(1); });
