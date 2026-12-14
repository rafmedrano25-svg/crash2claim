#!/usr/bin/env node
/**
 * Scheduled publishing, GitHub side (.github/workflows/publish-stories.yml)
 * -----------------------------------------------------------------
 * Runs the normal site build (tools/build.js), which asks YouTube
 * which scheduled stories are public, and compares story-status.json
 * before and after. If any story went from upcoming to live, it
 * prints the slugs to $GITHUB_OUTPUT as "published=<slugs>" so the
 * workflow commits the rebuilt files to main; that push makes Netlify
 * deploy production. If nothing went live, it restores every file so
 * the workflow commits nothing.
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

function liveMap() {
  try {
    const s = JSON.parse(fs.readFileSync(STATUS, "utf8")).stories || {};
    return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.live === true]));
  } catch (e) {
    return {};
  }
}

const before = liveMap();
execFileSync(process.execPath, [path.join(__dirname, "build.js")], { cwd: ROOT, stdio: "inherit" });
const after = liveMap();

const published = Object.keys(after).filter((k) => after[k] && !before[k]);
const unpublished = Object.keys(before).filter((k) => before[k] && after[k] === false);

if (!published.length || unpublished.length) {
  // Nothing new, or YouTube answered oddly for a live story: change nothing.
  if (unpublished.length) console.log(`publish-ci: ${unpublished.join(", ")} would go offline; leaving the site unchanged`);
  execFileSync("git", ["checkout", "--", "."], { cwd: ROOT, stdio: "inherit" });
  execFileSync("git", ["clean", "-fdq", "--", "images/stories", "story-pages"], { cwd: ROOT, stdio: "inherit" });
  console.log("publish-ci: nothing to publish");
} else {
  console.log(`publish-ci: published ${published.join(", ")}`);
}

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `published=${unpublished.length ? "" : published.join(" ")}\n`);
}
