#!/usr/bin/env node
/**
 * Site build — runs on every Netlify deploy (netlify.toml) and locally:
 *     node tools/build.js
 * (Locally behind a proxy, run with NODE_USE_ENV_PROXY=1.)
 * -----------------------------------------------------------------
 * 1. Scheduled publishing: asks YouTube which stories are public
 *    (tools/story-status.js) -> story-status.json + story-data.js
 * 2. Story pages: story-pages/<slug>.html (served at /stories/<slug>).
 *    A story with story-articles/<slug>.md gets the full editorial
 *    article (tools/story-article.js); others keep "About this story".
 *    Slugs never contain the participant's name (checked below).
 *    Live stories: embed, VideoObject data (once YouTube's real
 *    publication time is known: tools/video-schema.js), indexable.
 *    Upcoming stories: placeholder + date, noindex, no embed.
 * 3. sitemap.xml (live stories + public pages only)
 * 4. Shared blocks in hand-written pages, between markers:
 *      <!-- build:NAME [arg] --> ... <!-- /build:NAME -->
 *    header, footer, chips, cards, topics, home-topics, guides, cta,
 *    newsletter <variant> <form-id>, partner-cta <partner>,
 *    related <guide>
 *
 * No dependencies. Never fails the deploy because YouTube is
 * unreachable: the previous story-status.json is kept.
 * -----------------------------------------------------------------
 */
"use strict";
const fs = require("fs");
const path = require("path");
const SITE = require("../site.config.js");
const PARTNERS = require("../partners.config.js");
const TOPICS = require("../topics.config.js");
const UI = require("../story-cards.js");
const { resolveStatus } = require("./story-status.js");
const ARTICLE = require("./story-article.js");
const VIDEO = require("./video-schema.js");

const ROOT = path.join(__dirname, "..");
const LIB = UI.library;
const esc = UI.esc;
const V = "20261226-1"; // asset cache-busting version
// Netlify sets CONTEXT; only deploy previews show scheduled articles.
const PREVIEW = process.env.CONTEXT === "deploy-preview";
const ART_V = "20261215-1"; // styles-article.css (story pages with an article only)
const NL = SITE.newsletter;
const NL_ON = !!(NL && NL.enabled);

const PAGES = [
  "index.html",
  "apply.html",
  "stories.html",
  "contact.html",
  "privacy.html",
  "terms.html",
  "consumer-health-data.html",
  "newsletter.html",
  "newsletter-confirmed.html",
  "resources/legal.html",
  "resources/auto-insurance.html",
  "tools/repair-estimator.html",
  "tools/claim-calculator.html",
  "legal-options.html",
];
const SITEMAP_PAGES = ["/", "/stories", "/tools/repair-estimator", "/tools/claim-calculator", "/resources/legal", "/resources/auto-insurance", ...(NL_ON ? ["/newsletter"] : []), "/contact", "/privacy", "/terms", "/consumer-health-data"];

const GUIDES = {
  legal: { url: "/resources/legal", title: "Legal Resources", label: "Guide", text: "When people consider speaking with an attorney, what to document and what to ask." },
  "auto-insurance": { url: "/resources/auto-insurance", title: "Auto Insurance Resources", label: "Guide", text: "Understanding claims, reviewing coverage and comparing insurers after an accident." },
};

// ---------------------------------------------------------------
// Shared partials
// ---------------------------------------------------------------
const SOCIAL_ICONS = {
  facebook: ["Facebook", '<path fill="currentColor" stroke="none" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.87.25-1.46 1.5-1.46h1.6V4.46A21 21 0 0 0 14.27 4.3c-2.3 0-3.87 1.4-3.87 3.98v2.22H7.8v3h2.6V21z"></path>'],
  instagram: ["Instagram", '<rect x="3.5" y="3.5" width="17" height="17" rx="5"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none"></circle>'],
  tiktok: ["TikTok", '<path fill="currentColor" stroke="none" d="M16.6 3h-3.1v12.2a2.7 2.7 0 1 1-2.7-2.7c.28 0 .55.04.8.12V9.45a5.8 5.8 0 1 0 5 5.75V8.97A7.3 7.3 0 0 0 21 10.4V7.3a4.3 4.3 0 0 1-4.4-4.3z"></path>'],
  youtube: ["YouTube", '<path fill="currentColor" stroke="none" d="M21.6 7.2a2.5 2.5 0 0 0-1.77-1.77C18.27 5 12 5 12 5s-6.27 0-7.83.43A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.77 1.77C5.73 19 12 19 12 19s6.27 0 7.83-.43a2.5 2.5 0 0 0 1.77-1.77A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3z"></path>'],
};

function wordmark() {
  return `<a class="ui-wordmark" href="/" aria-label="${esc(SITE.name)} home">${UI.wordmarkHtml()}</a>`;
}

function socialLinks() {
  return Object.keys(SOCIAL_ICONS)
    .filter((k) => SITE.social[k])
    .map((k) => `<a href="${esc(SITE.social[k])}" target="_blank" rel="noopener noreferrer" data-track="social_click" data-track-value="${esc(k)}" aria-label="${esc(SITE.name)} on ${SOCIAL_ICONS[k][0]} (opens in a new tab)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${SOCIAL_ICONS[k][1]}</svg></a>`)
    .join("\n          ");
}

function header() {
  const links = '<a href="/#stories">Stories</a><a href="/tools/repair-estimator">Repair Calculator</a><a href="/tools/claim-calculator">Claim Check</a><a href="/#resources">Resources</a><a href="/#about">About</a>';
  return `<header class="ui-nav">
  <div class="ui-wrap ui-nav-inner">
    ${wordmark()}
    <nav class="ui-nav-links" aria-label="Primary">
      ${links}
      <a class="ui-btn ui-btn--sm" href="/apply">Share Your Story</a>
    </nav>
    <button class="ui-menu-btn" id="uiMenuBtn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="uiMenu"><span></span></button>
  </div>
  <nav class="ui-wrap ui-menu" id="uiMenu" aria-label="Menu" hidden>
    ${links}
    ${NL_ON ? '<a href="/newsletter">Newsletter</a>' : ""}
    <a href="/contact">Contact</a>
    <a class="ui-btn" href="/apply">Share Your Story</a>
  </nav>
</header>`;
}

function newsletterForm(id, opts) {
  opts = opts || {};
  return `<form class="nl-form${opts.dark ? " nl-form--dark" : ""}" data-form="${esc(id)}" novalidate>
          <div class="nl-row">
            <label class="ui-sr" for="nl-${esc(id)}-email">Email address</label>
            <input class="nl-input" id="nl-${esc(id)}-email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="254" placeholder="Your email address" required>
            <button class="ui-btn nl-btn" type="submit">${esc(NL.cta)}</button>
          </div>
          <label class="nl-consent"><input type="checkbox" name="consent" value="yes" required> <span>${esc(NL.consentText)} <a href="/privacy#newsletter">Privacy Policy</a></span></label>
          <div class="nl-hp" aria-hidden="true"><label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label></div>
          <p class="nl-msg" role="status" aria-live="polite" hidden></p>
          <noscript><p class="nl-msg nl-msg--error">Please enable JavaScript to subscribe.</p></noscript>
        </form>`;
}

function newsletter(variant, id) {
  if (!NL_ON) return "";
  if (variant === "feature") {
    return `<section class="ui-section" id="newsletter" aria-labelledby="nlHead-${esc(id)}" data-placement="newsletter-${esc(id)}">
    <div class="ui-wrap">
      <div class="nl nl--feature">
        <div class="nl-intro">
          <p class="nl-kicker">The ${esc(SITE.name)} newsletter</p>
          <h2 class="nl-title" id="nlHead-${esc(id)}">${esc(NL.headline)}</h2>
          <p class="nl-copy">${esc(NL.copy)}</p>
        </div>
        ${newsletterForm(id, { dark: true })}
      </div>
    </div>
  </section>`;
  }
  // compact (story + resource pages)
  return `<section class="ui-section ui-section--tight" aria-labelledby="nlHead-${esc(id)}" data-placement="newsletter-${esc(id)}">
    <div class="ui-wrap">
      <div class="nl nl--compact">
        <div class="nl-intro">
          <h2 class="nl-title" id="nlHead-${esc(id)}">${esc(NL.headline)}</h2>
          <p class="nl-copy">${esc(NL.copy)}</p>
        </div>
        ${newsletterForm(id)}
      </div>
    </div>
  </section>`;
}

function footer() {
  return `<footer class="ui-footer">
  <div class="ui-wrap">
    <div class="ui-footer-top${NL_ON ? "" : " ui-footer-top--no-nl"}">
      <div class="ui-footer-brand">
        ${wordmark()}
        <p>${esc(SITE.tagline)}</p>
        <div class="ui-social">
          ${socialLinks()}
        </div>
      </div>
      <nav class="ui-footer-links" aria-label="Footer">
        <div>
          <h2>Explore</h2>
          <a href="/stories">Stories</a>
          ${NL_ON ? '<a href="/newsletter">Newsletter</a>' : ""}
          <a href="/#about">About</a>
          <a href="/apply">Share Your Story</a>
          <a href="/contact">Contact</a>
        </div>
        <div>
          <h2>Resources</h2>
          <a href="/tools/repair-estimator">Repair Cost Calculator</a>
          <a href="/tools/claim-calculator">Claim Check</a>
          <a href="/resources/legal">Legal Resources</a>
          <a href="/resources/auto-insurance">Auto Insurance</a>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Use</a>
          <a href="/consumer-health-data">Consumer Health Data</a>
          ${SITE.analytics && SITE.analytics.enabled && SITE.analytics.gtmId ? '<button type="button" class="ui-footer-linkbtn" data-consent-open>Cookie settings</button>' : ""}
        </div>
      </nav>
      ${NL_ON ? `<div class="ui-footer-nl" data-placement="newsletter-footer">
        <h2>${esc(NL.name)}</h2>
        <p>${esc(NL.copy)}</p>
        ${newsletterForm("footer", { dark: true })}
      </div>` : ""}
    </div>
    <div class="ui-footer-bottom">
      <p class="ui-footer-legal">${esc(SITE.disclaimer)}</p>
    </div>
  </div>
</footer>`;
}

function ctaBlock() {
  return `<section class="ui-section ui-section--cta" aria-labelledby="ctaHead" data-placement="share-cta">
    <div class="ui-wrap">
      <div class="ui-cta">
        <h2 id="ctaHead">Share Your Experience. Help Others.</h2>
        <p>Your experience could help someone facing a similar situation. Share your accident story and help others better understand what to expect after a crash.</p>
        <a class="ui-btn" href="/apply">Share Your Story</a>
      </div>
    </div>
  </section>`;
}

// Claim Check promo card (homepage and story pages). The homepage
// passes its own supporting line; story pages keep the default.
function evaluatorCta(sub) {
  return `<section class="ui-eval" aria-labelledby="evalHead" data-placement="evaluator-cta">
      <p class="ui-eval-eyebrow">Car Accident Claim Check</p>
      <h2 class="ui-eval-title" id="evalHead">Claim Check</h2>
      <p class="ui-eval-sub">${sub || "Explore your legal options in minutes."}</p>
      <a class="ui-eval-btn" href="/tools/claim-calculator" data-track="hero_cta_click" data-track-value="case_evaluator">Check My Claim <span aria-hidden="true">&rarr;</span></a>
    </section>`;
}

function chips() {
  return (
    '<button type="button" class="ui-chip" data-topic="" aria-pressed="true">All Stories</button>' +
    UI.usedCategories().map((c) => `<button type="button" class="ui-chip" data-topic="${esc(c.key)}" aria-pressed="false">${esc(c.label)}</button>`).join("")
  );
}

// Explore by Topic (homepage): topics.config.js. Only topics with a
// destination are shown; a story-filter topic also needs a story in
// its category. Every link must resolve to a real page (and #anchor).
function topicTarget(href) {
  const [pathPart, hash] = href.split("#");
  const route = pathPart.split("?")[0].replace(/^\//, "");
  const candidates = route === "" ? ["index.html"] : [`${route}.html`, `${route}/index.html`];
  const file = candidates.map((f) => path.join(ROOT, f)).find((f) => fs.existsSync(f));
  if (!file) throw new Error(`topics.config.js: no page for ${href}`);
  if (hash && !new RegExp(`id="${hash}"`).test(fs.readFileSync(file, "utf8"))) {
    throw new Error(`topics.config.js: ${href} has no #${hash} on the page`);
  }
}

function visibleTopics() {
  const keys = new Set();
  return TOPICS.filter((t) => {
    if (!/^[a-z0-9-]+$/.test(t.key) || keys.has(t.key)) throw new Error(`topics.config.js: bad or duplicate key "${t.key}"`);
    keys.add(t.key);
    if (t.category && !UI.category(t.category)) throw new Error(`topics.config.js: unknown category "${t.category}"`);
    if (!t.href) return false;
    if (!t.href.startsWith("/")) throw new Error(`topics.config.js: ${t.key} must link to a page on this site`);
    topicTarget(t.href);
    if (t.homepage === false) return false;
    return !t.category || UI.countFor(t.category) > 0;
  });
}

function homeTopics() {
  return visibleTopics().map((t) => `<li><a class="hp-topic" href="${esc(t.href)}" data-track="topic_click" data-track-value="${esc(t.key)}">
          <svg class="hp-topic-icon" viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${t.icon}</svg>
          <span>${esc(t.label)}</span><span class="hp-arrow" aria-hidden="true">&rarr;</span></a></li>`).join("\n        ");
}

function cards(list) {
  return list.map((s) => `<li>${UI.storyCard(s)}</li>`).join("\n        ");
}

function guideCard(key) {
  const g = GUIDES[key];
  const icon = key === "legal"
    ? '<path d="M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z"/>'
    : '<path d="M12 3.2l7 2.8v5.6c0 4.3-2.9 7.8-7 9.2-4.1-1.4-7-4.9-7-9.2V6z"/><path d="M9 12l2 2 4-4"/>';
  return `<a class="ui-guide" href="${g.url}">
          <span class="ui-guide-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span>
          <span class="ui-guide-label">${esc(g.label)}</span>
          <span class="ui-guide-title">${esc(g.title)}</span>
          <span class="ui-guide-text">${esc(g.text)}</span>
          <span class="ui-guide-more">Read the guide <span aria-hidden="true">&rarr;</span></span>
        </a>`;
}

function guides(keys) {
  return (keys || Object.keys(GUIDES)).map(guideCard).join("\n        ");
}

// Related live stories for a resource page (by category guide).
function relatedForGuide(key) {
  const live = UI.sortStories(UI.liveStories(), "recent");
  const match = live.filter((s) => (s.categories || []).some((c) => (UI.category(c) || {}).guide === key));
  const list = match.concat(live.filter((s) => !match.includes(s))).slice(0, 3);
  return list.length ? `<ul class="ui-grid">\n        ${cards(list)}\n      </ul>` : "";
}

function partnerUrl(p, page) {
  const u = new URL(p.url);
  Object.entries(p.params || {}).forEach(([k, v]) => u.searchParams.set(k, v));
  if (p.subIdParam) u.searchParams.set(p.subIdParam, page);
  return u.toString();
}

function partnerCta(key) {
  const p = PARTNERS[key];
  if (!p) throw new Error(`partners.config.js: no partner "${key}"`);
  const ready = p.enabled && p.legalReviewApproved && /^https:\/\//.test(p.url || "") && p.partnerName && p.disclosure;
  if (p.enabled && p.type === "inquiry") {
    console.warn(`partner ${key}: "inquiry" integrations are not supported yet — CTA not rendered`);
    return `<!-- partner "${key}": inquiry integrations need consent, form and legal review first -->`;
  }
  if (!ready) {
    if (p.enabled) console.warn(`partner ${key}: enabled but missing url/partnerName/disclosure/legalReviewApproved — CTA not rendered`);
    return `<!-- partner "${key}": inactive (see partners.config.js) -->`;
  }
  const page = `resources-${key}`;
  return `<aside class="ui-partner" data-placement="${esc(page)}" aria-label="Advertisement">
        <p class="ui-partner-ad">Advertisement</p>
        <p class="ui-partner-text">${esc(p.ctaText)}</p>
        <a class="ui-btn" href="${esc(partnerUrl(p, page))}" target="_blank" rel="sponsored noopener" data-track="commercial_cta_click" data-partner="${esc(key)}">${esc(p.ctaLabel)}</a>
        <p class="ui-partner-disclosure">${esc(p.disclosure)} Provided by ${esc(p.partnerName)}.</p>
      </aside>`;
}

function jsonLd(obj) {
  return `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
}

function scripts(extra) {
  return [
    `<script src="/site.config.js?v=${V}"></script>`,
    `<script src="/analytics.js?v=${V}"></script>`,
    // Every page captures the ad click's parameters and starts the
    // first-party session (attribution.js), whatever page it enters on.
    `<script src="/attribution.js?v=${V}"></script>`,
    ...(extra || []),
    ...(NL_ON ? [`<script src="/newsletter.js?v=${V}"></script>`] : []),
    `<script src="/site.js?v=${V}"></script>`,
  ].join("\n");
}

// ---------------------------------------------------------------
// Story page
// ---------------------------------------------------------------
function relatedFor(story) {
  const others = UI.sortStories(LIB.stories.filter((s) => s !== story), "recent");
  const shares = (s) => (s.categories || []).some((c) => (story.categories || []).includes(c));
  return others.filter(shares).concat(others.filter((s) => !shares(s))).slice(0, 3);
}

function storyPage(s) {
  const v = UI.view(s);
  const url = SITE.url + UI.storyUrl(s);
  // Editorial article, or null. Always parsed (so mistakes stop the
  // build early) but shown only once the story is live: an article for
  // a scheduled video stays unpublished until YouTube makes it public.
  const artFile = ARTICLE.load(s.slug);
  // Netlify deploy previews also show it, so it can be reviewed early
  // (the page stays noindex while the story is upcoming).
  const art = artFile && (v.live || PREVIEW) ? artFile : null;
  // state is optional: only shown when the participant agreed to it.
  const who = s.state ? `${s.name}, ${s.state}` : s.name;
  const pageTitle = art ? art.meta.seoTitle : `${s.title} — ${who} | ${SITE.name}`;
  const desc = art ? art.meta.metaDescription : s.summary || `${s.name}${s.state ? " from " + s.state : ""} shares their accident story.`;
  const socialTitle = art ? art.meta.headline : `${s.title} — ${who}`;
  const absImg = v.thumbnail ? SITE.url + v.thumbnail : SITE.url + SITE.ogImage;
  const cats = (s.categories || []).map(UI.category).filter(Boolean);
  const guideKeys = [...new Set(cats.map((c) => c.guide).filter(Boolean).concat(Object.keys(GUIDES)))];

  const ld = [];
  // VideoObject only for live stories, and only with every required
  // field filled from real data (tools/video-schema.js). Without the
  // video's real YouTube publication time there is no VideoObject.
  const vo = VIDEO.videoObject({
    live: v.live,
    url,
    name: v.videoTitle,
    description: desc,
    thumbnailUrl: v.thumbnail ? SITE.url + v.thumbnail : null,
    youtubeId: s.youtubeId,
    uploadDate: v.uploadDate,
    duration: UI.isoDuration(v.duration),
    publisher: { "@type": "Organization", name: SITE.name, url: SITE.url, logo: { "@type": "ImageObject", url: SITE.url + SITE.ogImage } },
  });
  if (vo.video) ld.push(vo.video);
  else if (v.live) console.warn(`  ${s.slug}: no VideoObject yet (missing ${vo.missing.join(", ")}); a later build adds it`);
  if (art) {
    const publisher = { "@type": "Organization", name: SITE.name, url: SITE.url, logo: { "@type": "ImageObject", url: SITE.url + SITE.ogImage } };
    const article = {
      "@context": "https://schema.org",
      "@type": "Article",
      "@id": url + "#article",
      headline: art.meta.headline,
      description: art.meta.metaDescription,
      image: [absImg],
      datePublished: art.meta.published,
      dateModified: art.meta.updated || art.meta.published,
      author: { "@type": "Organization", name: SITE.name, url: SITE.url },
      publisher,
      mainEntityOfPage: url,
      wordCount: art.words,
      articleSection: s.accidentType,
      about: s.state ? { "@type": "Person", name: s.name, homeLocation: { "@type": "State", name: s.state } } : { "@type": "Person", name: s.name },
    };
    if (vo.video) article.video = { "@id": url + "#video" }; // the VideoObject above, not a copy
    ld.push(article);
  }
  ld.push({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE.url + "/" },
      { "@type": "ListItem", position: 2, name: "Stories", item: SITE.url + "/stories" },
      { "@type": "ListItem", position: 3, name: s.title, item: url },
    ],
  });

  const media = v.live
    ? `<div class="ui-player">
      <iframe src="https://www.youtube-nocookie.com/embed/${esc(s.youtubeId)}?rel=0&amp;enablejsapi=1" title="${esc(v.videoTitle)}" data-video-track="${esc(s.slug)}" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
    </div>`
    : `<div class="ui-player ui-player--soon">
      ${UI.thumbMedia(s)}
      <p class="ui-premiere">${UI.esc(v.premiere ? "Premieres " + v.premiere : "Coming soon")}</p>
    </div>`;

  const related = relatedFor(s);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- Generated by tools/build.js from story-library.js — edit those, not this file. -->
<title>${esc(pageTitle)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${v.live ? "index, follow" : "noindex, follow"}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${v.live && !art ? "video.other" : "article"}">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:title" content="${esc(socialTitle)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(absImg)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(socialTitle)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(absImg)}">
<link rel="preload" href="/fonts/inter-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles-site.css?v=${V}">
${art ? `<link rel="stylesheet" href="/styles-article.css?v=${ART_V}">\n` : ""}${ld.map(jsonLd).join("\n")}
</head>
<body class="ui-page" data-page="story" data-story="${esc(s.slug)}" data-story-status="${v.live ? "live" : "upcoming"}">
<a class="ui-skip" href="#main">Skip to content</a>
${header()}
<main id="main">
  <article class="ui-wrap ui-story">
    <nav class="ui-crumbs" aria-label="Breadcrumb">
      <a href="/">Home</a><span aria-hidden="true">/</span><a href="/stories">Stories</a><span aria-hidden="true">/</span><span aria-current="page">${esc(s.name)}&rsquo;s story</span>
    </nav>
    <header class="ui-story-head">
      <p class="ui-card-type">${esc(s.accidentType)}</p>
      <h1 class="ui-story-title">${art ? ARTICLE.inline(art.meta.headline) : esc(s.title)}</h1>
      ${art ? `<p class="ui-article-dek">${ARTICLE.inline(art.meta.subheadline)}</p>\n      ` : ""}<p class="ui-story-meta">${esc(s.name)}${s.state ? ` &middot; ${esc(s.state)}` : ""}${v.duration ? ` &middot; <span class="ui-sr">Video length </span>${esc(v.duration)}${art ? " video" : ""}` : ""}${art ? ` &middot; ${art.minutes} min read` : ""}${v.live ? "" : ` &middot; <span class="ui-soon-text">${esc(v.upcomingLabel)}</span>`}</p>
    </header>
    ${media}
    <div class="ui-story-body${art ? " ui-article" : ""}">
${art ? `      <p class="ui-article-byline">As told to ${esc(SITE.name)}</p>
      <div class="ui-article-body">
        ${art.html}
      </div>` : `      <h2>About this story</h2>
      <p>${esc(desc)}</p>`}
      ${v.live ? "" : `<p class="ui-story-note">This interview will be available here ${v.premiere ? "on " + esc(v.premiere) : "soon"}. ${NL_ON ? `Subscribe to ${esc(NL.name)} below to hear about new stories.` : ""}</p>`}
      <ul class="ui-story-tags" aria-label="Categories">
        ${cats.map((c) => `<li><a class="ui-chip" href="/?topic=${esc(c.key)}#stories">${esc(c.label)}</a></li>`).join("")}
      </ul>
      ${v.live ? `<p class="ui-story-yt"><a href="https://www.youtube.com/watch?v=${esc(s.youtubeId)}" rel="noopener" target="_blank">Watch on YouTube</a></p>` : ""}
    </div>
  </article>

  <div class="ui-wrap ui-eval-wrap">
    ${evaluatorCta()}
  </div>

  ${newsletter("compact", "story")}
${related.length ? `
  <section class="ui-section ui-section--tight" aria-labelledby="relatedHead">
    <div class="ui-wrap">
      <div class="ui-section-head">
        <h2 class="ui-h2" id="relatedHead">More Accident Stories</h2>
        <a class="ui-link" href="/stories">View all stories</a>
      </div>
      <ul class="ui-grid">
        ${cards(related)}
      </ul>
    </div>
  </section>
` : ""}
  <section class="ui-section ui-section--tight" aria-labelledby="guidesHead">
    <div class="ui-wrap">
      <h2 class="ui-h2" id="guidesHead">Helpful Resources</h2>
      <div class="ui-guides">
        ${guides(guideKeys)}
      </div>
    </div>
  </section>

  ${ctaBlock()}
</main>
${footer()}
${scripts()}
</body>
</html>
`;
}

// ---------------------------------------------------------------
// Marker replacement in hand-written pages
// ---------------------------------------------------------------
function block(name, arg) {
  const [a1, a2] = (arg || "").split(/\s+/).filter(Boolean);
  switch (name) {
    case "header": return header();
    case "footer": return footer();
    case "chips": return chips();
    case "cards": return cards(UI.sortStories(LIB.stories, "recent").slice(0, a1 ? Number(a1) : undefined));
    case "topics": return UI.usedCategories().map((c) => UI.topicCard(c, UI.countFor(c.key))).join("\n        ");
    case "home-topics": return homeTopics();
    case "guides": return guides();
    case "cta": return ctaBlock();
    case "evaluator-cta": return evaluatorCta("Have an open accident case? Use our Claim Check to explore your legal options.");
    case "newsletter": return newsletter(a1, a2);
    case "partner-cta": return partnerCta(a1);
    case "related": return relatedForGuide(a1);
    case "scripts": return scripts(a1 === "library" ? [`<script src="/story-library.js?v=${V}"></script>`, `<script src="/story-data.js?v=${V}"></script>`, `<script src="/story-cards.js?v=${V}"></script>`] : []);
    default: throw new Error(`unknown build block "${name}"`);
  }
}

function fill(file) {
  const p = path.join(ROOT, file);
  let html = fs.readFileSync(p, "utf8");
  const re = /<!-- build:([a-z-]+)((?: [\w-]+)*) -->[\s\S]*?<!-- \/build:\1 -->/g;
  let n = 0;
  html = html.replace(re, (m, name, arg) => {
    n++;
    return `<!-- build:${name}${arg} -->\n${block(name, arg.trim())}\n<!-- /build:${name} -->`;
  });
  fs.writeFileSync(p, html);
  console.log(`updated ${file} (${n} blocks)`);
}

function sitemap() {
  const urls = SITEMAP_PAGES.concat(UI.liveStories().map(UI.storyUrl));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generated by tools/build.js: public pages + published stories only -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE.url}${u}</loc></url>`).join("\n")}
</urlset>
`;
}

// ---------------------------------------------------------------
// Build
// ---------------------------------------------------------------
// Functions cannot read CONTEXT at run time, so the build hands it to
// them (netlify/functions/_shared/deploy.js). Only on Netlify builds:
// local builds leave the committed (empty) file alone.
if (process.env.NETLIFY === "true") {
  fs.writeFileSync(path.join(ROOT, "netlify/functions/_shared/deploy-context.json"),
    JSON.stringify({ context: process.env.CONTEXT || "", note: "Written by tools/build.js for this deploy." }, null, 2) + "\n");
  console.log("deploy context for functions: " + (process.env.CONTEXT || "(none)"));
}

(async () => {
  const statusFile = path.join(ROOT, "story-status.json");
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(statusFile, "utf8")); } catch (e) {}

  console.log("Checking story publication status:");
  const status = await resolveStatus(LIB, SITE, prev);
  status.timeZone = SITE.timeZone;
  status.youtubeChannelId = SITE.youtubeChannelId || null;
  for (const s of LIB.stories) Object.assign(status.stories[s.slug], { youtubeId: s.youtubeId, publishDate: s.publishDate });
  UI.setStatus(status);

  fs.writeFileSync(statusFile, JSON.stringify(status, null, 2) + "\n");
  const browserStatus = { stories: {} };
  for (const [slug, st] of Object.entries(status.stories)) {
    browserStatus.stories[slug] = { live: st.live, thumbnail: st.thumbnail, photo: st.photo || null, duration: st.duration, videoTitle: st.videoTitle, uploadDate: st.uploadDate || null };
  }
  fs.writeFileSync(path.join(ROOT, "story-data.js"), `/* Generated by tools/build.js — publication status for story-cards.js. Do not edit. */\nwindow.C2C_STATUS = ${JSON.stringify(browserStatus)};\n`);

  const outDir = path.join(ROOT, "story-pages");
  fs.mkdirSync(outDir, { recursive: true });
  const keep = new Set(LIB.stories.map((s) => `${s.slug}.html`));
  for (const f of fs.readdirSync(outDir)) if (f.endsWith(".html") && !keep.has(f)) fs.unlinkSync(path.join(outDir, f));
  for (const s of LIB.stories) {
    if (!/^[a-z0-9-]+$/.test(s.slug)) throw new Error(`bad slug: ${s.slug}`);
    if (!/^[\w-]{11}$/.test(s.youtubeId || "")) throw new Error(`${s.slug}: youtubeId missing`);
    // Privacy standard: no participant name in any story ID or URL.
    if (s.slug.split("-").includes(String(s.name).toLowerCase())) {
      throw new Error(`${s.slug}: the slug contains the participant's name. Use a name-free slug (story-library.js).`);
    }
    fs.writeFileSync(path.join(outDir, `${s.slug}.html`), storyPage(s));
  }
  console.log(`wrote ${LIB.stories.length} story pages`);
  const artDir = path.join(ROOT, "story-articles");
  if (fs.existsSync(artDir)) {
    for (const f of fs.readdirSync(artDir)) {
      if (f.endsWith(".md") && f !== "README.md" && !keep.has(f.replace(/\.md$/, ".html"))) {
        throw new Error(`story-articles/${f}: no story with that slug in story-library.js`);
      }
    }
  }

  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap());
  // While the newsletter is disabled, its pages redirect to the homepage
  // (Netlify reads _redirects before netlify.toml; "!" forces it even
  // though the HTML files exist).
  const redirectsFile = path.join(ROOT, "_redirects");
  if (NL_ON) { if (fs.existsSync(redirectsFile)) fs.unlinkSync(redirectsFile); }
  else fs.writeFileSync(redirectsFile, "# Generated by tools/build.js: newsletter disabled in site.config.js\n/newsletter            /  302!\n/newsletter.html       /  302!\n/newsletter-confirmed  /  302!\n/newsletter-confirmed.html  /  302!\n");
  console.log("wrote sitemap.xml");
  PAGES.forEach(fill);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
