/**
 * Claim Calculator: request helpers shared by claim-match and
 * claim-submit (origin check, rate limiting, host context).
 */
"use strict";

const ALLOWED_ORIGINS = [/^crash2claim\.com$/i, /^www\.crash2claim\.com$/i, /--crash2claim\.netlify\.app$/i, /^crash2claim\.netlify\.app$/i, /^localhost(:\d+)?$/, /^127\.0\.0\.1(:\d+)?$/];
const PRODUCTION_HOSTS = /^(www\.)?crash2claim\.com$/i;
const PREVIEW_HOSTS = /(^|--)crash2claim\.netlify\.app$|^localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/i;

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
    body: JSON.stringify(body),
  };
}

function header(headers, name) {
  const h = headers || {};
  return h[name] || h[name.toLowerCase()] || h[name.replace(/(^|-)([a-z])/g, (m, a, b) => a + b.toUpperCase())] || "";
}

function originOk(headers) {
  const o = header(headers, "origin") || header(headers, "referer");
  try { const h = new URL(o).host; return ALLOWED_ORIGINS.some((re) => re.test(h)); } catch (e) { return false; }
}

function host(headers) { return String(header(headers, "host")).toLowerCase(); }

/** Sample (demo) campaigns are matched only on previews and localhost. */
function allowDemo(headers) {
  const h = host(headers);
  return !PRODUCTION_HOSTS.test(h) && PREVIEW_HOSTS.test(h);
}

function clientIp(headers) {
  return String(header(headers, "x-nf-client-connection-ip") || header(headers, "x-forwarded-for") || "unknown").split(",")[0].trim();
}

/** Sliding-window limiter, per function instance. */
function limiter(max, windowMs) {
  const hits = new Map();
  return function limited(key) {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    return recent.length > max;
  };
}

function parse(event, maxBytes) {
  if ((event.body || "").length > maxBytes) return { error: json(413, { error: "too_large" }) };
  try { return { body: JSON.parse(event.body || "{}") || {} }; } catch (e) { return { error: json(400, { error: "invalid_json" }) }; }
}

function str(v, max) { return typeof v === "string" ? v.trim().slice(0, max) : ""; }

module.exports = { json, originOk, host, allowDemo, clientIp, limiter, parse, str, header };
