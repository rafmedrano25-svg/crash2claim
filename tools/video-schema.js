/**
 * VideoObject structured data for story pages
 * -----------------------------------------------------------------
 * Google requires name, thumbnailUrl and uploadDate on every
 * VideoObject ("Missing field uploadDate" in Search Console).
 *
 * uploadDate is the video's real first public publication time as
 * YouTube reports it (tools/story-status.js), ISO 8601 with a time
 * zone. There is NO fallback: never today's date, the deploy date,
 * the story's publishDate or any other guess. If the real time isn't
 * known yet, videoObject() returns null and the page carries no
 * VideoObject at all (the embed and the rest of the page are
 * unchanged) until a later build finds the date.
 *
 * Scheduled / unpublished stories never get a VideoObject.
 * -----------------------------------------------------------------
 */
"use strict";

// 2026-12-14T21:00:17+00:00, 2026-12-14T21:00:17Z, 2026-12-14T16:00:17.5-05:00
const ISO_WITH_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function isIsoWithTimeZone(s) {
  return typeof s === "string" && ISO_WITH_TZ.test(s) && !Number.isNaN(Date.parse(s));
}

const REQUIRED = ["name", "thumbnailUrl", "uploadDate"];

// Returns the names of required fields that are missing or invalid.
function problems(video) {
  const out = [];
  if (!video || video["@type"] !== "VideoObject") return ["@type"];
  if (typeof video.name !== "string" || !video.name.trim()) out.push("name");
  const thumbs = Array.isArray(video.thumbnailUrl) ? video.thumbnailUrl : [video.thumbnailUrl];
  if (!thumbs.length || !thumbs.every((u) => typeof u === "string" && /^https:\/\/\S+$/.test(u))) out.push("thumbnailUrl");
  if (!isIsoWithTimeZone(video.uploadDate)) out.push("uploadDate");
  return out;
}

/**
 * opts: { live, url, name, description, thumbnailUrl (absolute, or
 * null), youtubeId, uploadDate, duration (ISO 8601 or null), publisher }
 * Returns { video, missing }: video is null when the story isn't live
 * or a required field can't be filled with real data.
 */
function videoObject(opts) {
  if (!opts || !opts.live) return { video: null, missing: [] };
  const video = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    "@id": opts.url + "#video",
    name: opts.name,
    description: opts.description,
    // The site's copy of the video's own YouTube thumbnail, else
    // YouTube's thumbnail for the same video. Never a generic image.
    thumbnailUrl: [opts.thumbnailUrl || `https://i.ytimg.com/vi/${opts.youtubeId}/hqdefault.jpg`],
    uploadDate: opts.uploadDate || undefined,
    embedUrl: `https://www.youtube.com/embed/${opts.youtubeId}`,
    url: opts.url,
    publisher: opts.publisher,
  };
  if (opts.duration) video.duration = opts.duration;
  const missing = problems(video);
  return missing.length ? { video: null, missing } : { video, missing };
}

module.exports = { videoObject, problems, isIsoWithTimeZone, REQUIRED };
