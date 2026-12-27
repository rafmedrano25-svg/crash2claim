// Run: node tests/home-filters-topics.test.js
// Homepage story filters (accident types) and Explore by Topic
// (educational topics): order, auto-activation, and no broken links.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const LIB = require("../story-library.js");
const UI = require("../story-cards.js");
const TOPICS = require("../topics.config.js");

const ROOT = path.join(__dirname, "..");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok - " + name); };

t("accident types are in the agreed display order", () => {
  assert.deepStrictEqual(LIB.categories.map((c) => c.label), [
    "Rear-End", "T-Bone", "Sideswipe", "Head-On", "Hit & Run", "Weather Related",
    "Total Loss", "Distracted Driving", "Multi-Vehicle", "Motorcycle",
  ]);
});

t("every story uses known categories, and at least one", () => {
  const keys = new Set(LIB.categories.map((c) => c.key));
  for (const s of LIB.stories) {
    assert.ok(s.categories && s.categories.length, s.slug + " has no category");
    for (const k of s.categories) assert.ok(keys.has(k), s.slug + ": unknown category " + k);
  }
});

t("only categories with stories are shown, in display order", () => {
  const used = UI.usedCategories().map((c) => c.key);
  const ordered = LIB.categories.map((c) => c.key).filter((k) => used.includes(k));
  assert.deepStrictEqual(used, ordered);
  for (const k of used) assert.ok(UI.countFor(k) > 0);
  assert.ok(!used.includes("motorcycle"));
});

t("a new story switches its category on automatically", () => {
  const extra = { slug: "test-motorcycle", name: "Test", state: "Ohio", title: "t", categories: ["motorcycle", "hit-and-run"] };
  LIB.stories.push(extra);
  try {
    const used = UI.usedCategories().map((c) => c.key);
    assert.ok(used.includes("motorcycle") && used.includes("hit-and-run"));
    assert.ok(used.indexOf("hit-and-run") < used.indexOf("weather-related"));
  } finally {
    LIB.stories.pop();
  }
});

t("topic keys are unique analytics slugs and categories exist", () => {
  const seen = new Set();
  for (const tp of TOPICS) {
    assert.ok(/^[a-z0-9-]+$/.test(tp.key) && !seen.has(tp.key), tp.key);
    seen.add(tp.key);
    if (tp.category) assert.ok(UI.category(tp.category), tp.key);
  }
});

t("homepage shows exactly the active topics, each linking to a real page", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const block = html.split("<!-- build:home-topics -->")[1].split("<!-- /build:home-topics -->")[0];
  const shown = [...block.matchAll(/href="([^"]+)" data-track="topic_click" data-track-value="([^"]+)"/g)].map((m) => [m[2], m[1]]);
  const expected = TOPICS.filter((tp) => tp.href && tp.homepage !== false && (!tp.category || UI.countFor(tp.category) > 0)).map((tp) => [tp.key, tp.href]);
  assert.deepStrictEqual(shown, expected);
  for (const [, href] of shown) {
    const [p, hash] = href.split("#");
    const route = p.split("?")[0].replace(/^\//, "");
    const file = [route + ".html", route + "/index.html", route === "" ? "index.html" : null]
      .filter(Boolean).map((f) => path.join(ROOT, f)).find((f) => fs.existsSync(f));
    assert.ok(file, "no page for " + href);
    if (hash) assert.ok(fs.readFileSync(file, "utf8").includes('id="' + hash + '"'), "missing #" + hash);
  }
  assert.strictEqual(shown.length, 4, "homepage shows one even row of four topics");
  // Topics waiting for content stay hidden.
  for (const tp of TOPICS.filter((x) => !x.href)) assert.ok(!block.includes(tp.label), tp.label + " should be hidden");
});

t("stories sort newest first by publication date, whatever their library order", () => {
  const status = JSON.parse(fs.readFileSync(path.join(ROOT, "story-status.json"), "utf8"));
  UI.setStatus(status);
  const order = UI.sortStories(LIB.stories.slice().reverse(), "recent").map((s) => s.name);
  assert.deepStrictEqual(order, ["Ann", "Richard", "Auriel", "Max", "Taylor"]);
  const extra = { slug: "test-newest", name: "Zed", state: "Ohio", title: "t", categories: ["rear-end"], publishDate: "2099-01-01" };
  LIB.stories.push(extra);
  status.stories[extra.slug] = { live: true, uploadDate: "2099-01-01T12:00:00+00:00" };
  try { assert.strictEqual(UI.sortStories(LIB.stories, "recent")[0].name, "Zed"); }
  finally { LIB.stories.pop(); delete status.stories[extra.slug]; }
});

t("homepage carousel lists every story (no fixed limit) and links to the full collection", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.ok(!/id="libGrid"[^>]*data-limit/.test(html), "no data-limit on the homepage rail");
  const block = html.split("<!-- build:cards -->")[1].split("<!-- /build:cards -->")[0];
  assert.strictEqual((block.match(/<a class="ui-card[" ]/g) || []).length, LIB.stories.length);
  assert.ok(/<a class="hp-viewall" id="libViewAll" href="\/stories"(?![^>]*hidden)/.test(html));
  const all = fs.readFileSync(path.join(ROOT, "stories.html"), "utf8").split("<!-- build:cards -->")[1].split("<!-- /build:cards -->")[0];
  assert.strictEqual((all.match(/<a class="ui-card[" ]/g) || []).length, LIB.stories.length);
});

console.log(n + " tests passed");
