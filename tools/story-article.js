/**
 * Story articles: editorial content for story pages
 * -----------------------------------------------------------------
 * One file per story, separate from the page layout:
 *     story-articles/<slug>.md      (slug from story-library.js)
 * A story without a file keeps the short "About this story" block.
 * Never write an article without a real interview source (e.g. the
 * participant's Riverside newsletter): no invented details.
 *
 * FILE FORMAT
 *   ---
 *   seoTitle: <title tag, ~50-60 characters>
 *   metaDescription: <~140-160 characters>
 *   headline: <the page's single H1>
 *   subheadline: <one sentence under the headline>
 *   published: YYYY-MM-DD          (date the article was first published)
 *   updated: YYYY-MM-DD            (optional)
 *   ---
 *   ## Section heading             (becomes an H2)
 *   A paragraph. Blank lines separate paragraphs.
 *   Links: [Auto insurance guide](/resources/auto-insurance)
 *
 *   > A verified direct quote, word for word.     (orange-accent pull quote)
 *
 * Plain text only: HTML tags and leftover entities such as &#x20;
 * stop the build, so transcript artifacts never reach the page.
 * Used by tools/build.js.
 * -----------------------------------------------------------------
 */
"use strict";
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "story-articles");
const REQUIRED = ["seoTitle", "metaDescription", "headline", "subheadline", "published"];
const WPM = 225; // reading speed for the "min read" estimate

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Escape, then allow [text](/internal or https://...) links. Straight
// quotes and apostrophes are typeset as curly ones.
function inline(text) {
  const typo = String(text)
    .replace(/(^|[\s(\[—–-])"/g, "$1“").replace(/"/g, "”")
    .replace(/(^|[\s(\[—–-])'/g, "$1‘").replace(/'/g, "’");
  return esc(typo).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
    href = href.replace(/&amp;/g, "&");
    if (!/^(\/[^/]|https:\/\/)/.test(href)) throw new Error(`article link must be /internal or https://: ${href}`);
    const ext = href.startsWith("https://") && !href.startsWith("https://crash2claim.com");
    return `<a href="${esc(href)}"${ext ? ' rel="noopener" target="_blank"' : ""}>${label}</a>`;
  });
}

function idFor(heading) {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function parse(src, file) {
  if (/&#x?[0-9a-f]+;|&nbsp;|<\/?[a-z][^>]*>/i.test(src)) {
    throw new Error(`${file}: contains HTML or an HTML entity (e.g. &#x20;). Use plain text.`);
  }
  const m = src.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: missing the --- front matter --- block`);
  const meta = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (kv) meta[kv[1]] = kv[2].trim();
  }
  for (const k of REQUIRED) if (!meta[k]) throw new Error(`${file}: front matter needs "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.published)) throw new Error(`${file}: published must be YYYY-MM-DD`);

  const blocks = m[2].trim().split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const html = [];
  const plain = [];
  const headings = [];
  for (const b of blocks) {
    if (b.startsWith("## ")) {
      const h = b.slice(3).trim();
      headings.push(h);
      plain.push(h);
      html.push(`<h2 id="${idFor(h)}">${inline(h)}</h2>`);
    } else if (b.startsWith("#")) {
      throw new Error(`${file}: use "## " for section headings (the page already has its H1)`);
    } else if (b.startsWith(">")) {
      const q = b.split("\n").map((l) => l.replace(/^>\s?/, "")).join(" ").trim();
      plain.push(q);
      html.push(`<blockquote class="ui-pullquote"><p>${inline(q)}</p></blockquote>`);
    } else {
      const p = b.replace(/\s*\n\s*/g, " ");
      plain.push(p);
      html.push(`<p>${inline(p)}</p>`);
    }
  }
  const words = plain.join(" ").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").split(/\s+/).filter(Boolean).length;
  return {
    meta,
    html: html.join("\n        "),
    headings,
    words,
    minutes: Math.max(1, Math.round(words / WPM)),
  };
}

// The story's article, or null when it has none (fallback layout).
function load(slug) {
  const file = path.join(DIR, `${slug}.md`);
  if (!fs.existsSync(file)) return null;
  return parse(fs.readFileSync(file, "utf8"), `story-articles/${slug}.md`);
}

module.exports = { load, parse, inline };
