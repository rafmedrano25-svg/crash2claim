#!/usr/bin/env node
/**
 * Scheduled publishing, GitHub side (.github/workflows/publish-stories.yml)
 * -----------------------------------------------------------------
 * Runs the normal site build (tools/build.js), which asks YouTube
 * which scheduled stories are public, and compares story-status.json
 * before and after. If any story went from upcoming to live, it
 * prints the slugs to $GITHUB_OUTPUT as "published=<slugs>" so the
 * workflow commits the rebuilt files to main; that push makes Netlify
 * deploy production. It also commits when a live story's video gets
 * its real YouTube publication time (VideoObject uploadDate) for the
 * first time, so the date is saved for good even after the video has
 * left the channel feed. Otherwise it restores every file so the
 * workflow commits nothing.
 *
 * This is the second, independent trigger next to the hourly Netlify
 * function (netlify/functions/publish-check.js, which needs the
 * NETLIFY_BUILD_HOOK_URL setting). Either one is enough to publish.
 * It never unpublishes: a story that is live stays live.
 * -----------------------------------------------------------------
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const STATUS = path.join(ROOT, "story-status.json");

function readStatus() {
  try {
    return JSON.parse(fs.readFileSync(STATUS, "utf8")).stories || {};
  } catch (e) {
    return {};
  }
}
const live = (st, k) => !!(st[k] && st[k].live === true);
const dated = (st, k) => !!(st[k] && st[k].uploadDate);

const before = readStatus();
execFileSync(process.execPath, [path.join(__dirname, "build.js")], { cwd: ROOT, stdio: "inherit" });
const after = readStatus();

const published = Object.keys(after).filter((k) => live(after, k) && !live(before, k));
const unpublished = Object.keys(before).filter((k) => live(before, k) && after[k] && after[k].live === false);
// Live before and after, and the publication time was found just now.
const newlyDated = Object.keys(after).filter((k) => live(before, k) && live(after, k) && dated(after, k) && !dated(before, k));
const changed = published.concat(newlyDated);

if (!changed.length || unpublished.length) {
  // Nothing new, or YouTube answered oddly for a live story: change nothing.
  if (unpublished.length) console.log(`publish-ci: ${unpublished.join(", ")} would go offline; leaving the site unchanged`);
  execFileSync("git", ["checkout", "--", "."], { cwd: ROOT, stdio: "inherit" });
  execFileSync("git", ["clean", "-fdq", "--", "images/stories", "story-pages"], { cwd: ROOT, stdio: "inherit" });
  console.log("publish-ci: nothing to publish");
} else {
  if (published.length) console.log(`publish-ci: published ${published.join(", ")}`);
  if (newlyDated.length) console.log(`publish-ci: added the video publication time for ${newlyDated.join(", ")}`);
}

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `published=${unpublished.length ? "" : changed.join(" ")}\n`);
}
