#!/usr/bin/env node
/**
 * Crash2Claim — static story build
 * -----------------------------------------------------------------
 * Run after editing story-library.js:   node tools/build-stories.js
 *
 * Writes, from story-library.js + story-cards.js:
 *   story-pages/<slug>.html   one crawlable page per story, served at
 *                             /stories/<slug> (rewrite in netlify.toml)
 *   sitemap.xml               every public page + every story page
 *   index.html, stories.html  the shared header/footer and the static
 *                             card / filter / topic markup between the
 *                             <!-- build:NAME --> ... <!-- /build:NAME -->
 *                             markers (search engines and no-JS
 *                             visitors see real links; story-cards.js
 *                             takes over in the browser).
 *
 * No dependencies. Netlify serves the committed output as-is (there
 * is no build step on deploy), so commit the generated files.
 * -----------------------------------------------------------------
 */
"use strict";
const fs = require("fs");
const path = require("path");
const UI = require("../story-cards.js");

const ROOT = path.join(__dirname, "..");
const LIB = UI.library;
const SITE = LIB.site;
const esc = UI.esc;
const CSS = "/styles-site.css?v=20261213-1";
const FONT = "/fonts/inter-latin-var.woff2";

// ---------------------------------------------------------------
// Shared partials
// ---------------------------------------------------------------
function header() {
  const links =
    '<a href="/#stories">Stories</a>' +
    '<a href="/#resources">Resources</a>' +
    '<a href="/#about">About</a>';
  return `<header class="ui-nav">
  <div class="ui-wrap ui-nav-inner">
    <a class="ui-wordmark" href="/" aria-label="Crash2Claim home">Crash<span>2</span>Claim</a>
    <nav class="ui-nav-links" aria-label="Primary">
      ${links}
      <a class="ui-btn ui-btn--sm" href="/apply">Share Your Story</a>
    </nav>
    <button class="ui-menu-btn" id="uiMenuBtn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="uiMenu"><span></span></button>
  </div>
  <nav class="ui-wrap ui-menu" id="uiMenu" aria-label="Menu" hidden>
    ${links}
    <a href="/contact">Contact</a>
    <a class="ui-btn" href="/apply">Share Your Story</a>
  </nav>
</header>`;
}

function footer() {
  return `<footer class="ui-footer">
  <div class="ui-wrap">
    <div class="ui-footer-top">
      <div class="ui-footer-brand">
        <a class="ui-wordmark" href="/" aria-label="Crash2Claim home">Crash<span>2</span>Claim</a>
        <p>Real accident and claim stories, told by the people who lived them.</p>
        <div class="ui-social">
          <a href="#" aria-label="Crash2Claim on Instagram">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.5" cy="6.5" r="1"></circle></svg>
          </a>
          <a href="#" aria-label="Crash2Claim on TikTok">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5c.35 0 .69.04 1 .12"></path><path d="M14 3c0 3 2 5 5 5"></path></svg>
          </a>
          <a href="#" aria-label="Crash2Claim on YouTube">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="6" width="20" height="12" rx="4"></rect><path d="M10 9.5l5 2.5-5 2.5z" fill="currentColor" stroke="none"></path></svg>
          </a>
          <a href="#" aria-label="Crash2Claim on Facebook">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 3h-2a4 4 0 0 0-4 4v3H7v4h2v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg>
          </a>
        </div>
      </div>
      <div class="ui-footer-links">
        <div>
          <h2>Explore</h2>
          <a href="/stories">Stories</a>
          <a href="/#about">About</a>
          <a href="/apply">Share Your Story</a>
          <a href="/contact">Contact</a>
        </div>
        <div>
          <h2>Legal</h2>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Use</a>
        </div>
      </div>
    </div>
    <p class="ui-footer-legal">Crash2Claim is not a law firm and does not provide legal advice.</p>
  </div>
</footer>`;
}

function ctaBlock() {
  return `<section class="ui-section ui-section--cta" aria-labelledby="ctaHead">
    <div class="ui-wrap">
      <div class="ui-cta">
        <h2 id="ctaHead">What&rsquo;s Your Accident Story?</h2>
        <p>Your experience could help someone else.</p>
        <a class="ui-btn" href="/apply">Share Your Story</a>
      </div>
    </div>
  </section>`;
}

function cards(list) {
  return list.map((s) => `<li>${UI.storyCard(s)}</li>`).join("\n        ");
}

function chips() {
  return (
    '<button type="button" class="ui-chip" data-topic="" aria-pressed="true">All Stories</button>' +
    UI.usedCategories()
      .map((c) => `<button type="button" class="ui-chip" data-topic="${esc(c.key)}" aria-pressed="false">${esc(c.label)}</button>`)
      .join("")
  );
}

function topics() {
  return UI.usedCategories().map((c) => UI.topicCard(c, UI.countFor(c.key))).join("\n        ");
}

function jsonLd(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
}

// ---------------------------------------------------------------
// Story page
// ---------------------------------------------------------------
function relatedFor(story) {
  const others = LIB.stories.filter((s) => s !== story);
  const shares = (s) => (s.categories || []).some((c) => (story.categories || []).includes(c));
  return others.filter(shares).concat(others.filter((s) => !shares(s))).slice(0, 3);
}

function storyPage(s) {
  const url = SITE + UI.storyUrl(s);
  const pageTitle = `${s.title} — ${s.name}, ${s.state} | Crash2Claim`;
  const desc = s.summary || `${s.name} from ${s.state} shares their accident story.`;
  const img = UI.thumb(s);
  // The story's own YouTube thumbnail until a local copy is saved.
  const absImg = img ? SITE + img : `https://i.ytimg.com/vi/${s.youtubeId}/hqdefault.jpg`;
  const watch = `https://www.youtube.com/watch?v=${s.youtubeId}`;
  const cats = (s.categories || []).map(UI.category).filter(Boolean);

  const video = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: s.videoTitle || s.title,
    description: desc,
    thumbnailUrl: [absImg],
    embedUrl: `https://www.youtube.com/embed/${s.youtubeId}`,
    url: url,
    publisher: { "@type": "Organization", name: "Crash2Claim", url: SITE },
  };
  if (s.uploadDate) video.uploadDate = s.uploadDate;
  const dur = UI.isoDuration(s.duration);
  if (dur) video.duration = dur;

  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Stories", item: SITE + "/stories" },
      { "@type": "ListItem", position: 3, name: s.title, item: url },
    ],
  };

  const related = relatedFor(s);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- Generated by tools/build-stories.js from story-library.js — edit those, not this file. -->
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="video.other">
<meta property="og:site_name" content="Crash2Claim">
<meta property="og:title" content="${esc(s.title)} — ${esc(s.name)}, ${esc(s.state)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(absImg)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(s.title)} — ${esc(s.name)}, ${esc(s.state)}">
<meta name="twitter:description" content="${esc(desc)}">
<link rel="preload" href="${FONT}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${CSS}">
${jsonLd(video)}
${jsonLd(crumbs)}
</head>
<body class="ui-page">
<a class="ui-skip" href="#main">Skip to content</a>
${header()}
<main id="main">
  <article class="ui-wrap ui-story">
    <nav class="ui-crumbs" aria-label="Breadcrumb">
      <a href="/">Home</a><span aria-hidden="true">/</span><a href="/stories">Stories</a><span aria-hidden="true">/</span><span aria-current="page">${esc(s.name)}&rsquo;s story</span>
    </nav>
    <header class="ui-story-head">
      <p class="ui-card-type">${esc(s.accidentType)}</p>
      <h1 class="ui-story-title">${esc(s.title)}</h1>
      <p class="ui-story-meta">${esc(s.name)} &middot; ${esc(s.state)}${s.duration ? ` &middot; <span class="ui-sr">Video length </span>${esc(s.duration)}` : ""}</p>
    </header>
    <div class="ui-player">
      <iframe src="https://www.youtube-nocookie.com/embed/${esc(s.youtubeId)}?rel=0" title="${esc(s.videoTitle || s.title)}" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
    </div>
    <div class="ui-story-body">
      <h2>About this story</h2>
      <p>${esc(desc)}</p>
      <ul class="ui-story-tags" aria-label="Categories">
        ${cats.map((c) => `<li><a class="ui-chip" href="/?topic=${esc(c.key)}#stories">${esc(c.label)}</a></li>`).join("")}
      </ul>
      <p class="ui-story-yt"><a href="${esc(watch)}" rel="noopener" target="_blank">Watch on YouTube</a></p>
    </div>
  </article>
${related.length ? `
  <section class="ui-section ui-section--tight" aria-labelledby="relatedHead">
    <div class="ui-wrap">
      <div class="ui-section-head">
        <h2 class="ui-h2" id="relatedHead">More Accident Stories</h2>
        <a class="ui-link" href="/stories">View all stories</a>
      </div>
      <ul class="ui-grid">
        ${related.map((r) => `<li>${UI.storyCard(r)}</li>`).join("\n        ")}
      </ul>
    </div>
  </section>
` : ""}
  ${ctaBlock()}
</main>
${footer()}
<script src="/site.js?v=20261213-1"></script>
</body>
</html>
`;
}

// ---------------------------------------------------------------
// Marker replacement in hand-written pages
// ---------------------------------------------------------------
function fill(file, blocks) {
  const p = path.join(ROOT, file);
  let html = fs.readFileSync(p, "utf8");
  for (const [name, content] of Object.entries(blocks)) {
    const re = new RegExp(`(<!-- build:${name} -->)[\\s\\S]*?(<!-- /build:${name} -->)`);
    if (!re.test(html)) throw new Error(`${file}: missing <!-- build:${name} --> markers`);
    html = html.replace(re, (m, a, b) => `${a}\n${content}\n${b}`);
  }
  fs.writeFileSync(p, html);
  console.log(`updated ${file}`);
}

function sitemap() {
  const urls = ["/", "/stories"]
    .concat(LIB.stories.map(UI.storyUrl))
    .concat(["/contact", "/privacy", "/terms"]);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generated by tools/build-stories.js -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u === "/" ? "/" : u}</loc></url>`).join("\n")}
</urlset>
`;
}

// ---------------------------------------------------------------
// Build
// ---------------------------------------------------------------
const outDir = path.join(ROOT, "story-pages");
fs.mkdirSync(outDir, { recursive: true });
const keep = new Set(LIB.stories.map((s) => `${s.slug}.html`));
for (const f of fs.readdirSync(outDir)) if (f.endsWith(".html") && !keep.has(f)) fs.unlinkSync(path.join(outDir, f));
for (const s of LIB.stories) {
  if (!/^[a-z0-9-]+$/.test(s.slug)) throw new Error(`bad slug: ${s.slug}`);
  if (!/^[\w-]{11}$/.test(s.youtubeId || "")) throw new Error(`${s.slug}: youtubeId missing`);
  if (!s.uploadDate) console.warn(`note: ${s.slug} has no uploadDate (left out of VideoObject)`);
  fs.writeFileSync(path.join(outDir, `${s.slug}.html`), storyPage(s));
  console.log(`wrote story-pages/${s.slug}.html`);
}
fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap());
console.log("wrote sitemap.xml");

const shared = {
  header: header(),
  footer: footer(),
  chips: chips(),
  cards: cards(LIB.stories),
  topics: topics(),
  cta: ctaBlock(),
};
fill("index.html", shared);
fill("stories.html", { header: shared.header, footer: shared.footer, chips: shared.chips, cards: shared.cards, cta: shared.cta });
