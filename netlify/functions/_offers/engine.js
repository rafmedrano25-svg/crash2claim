/**
 * Estimator offers: selection and tracking (pure functions, no I/O).
 * Used by netlify/functions/offers.js (cards) and offer-click.js
 * (tracked redirect).
 */
"use strict";

const CATEGORIES = ["repair", "buyout", "insurance"];
const DEFAULT_CTA = { repair: "Find Repair Shops", buyout: "Get My Cash Offer", insurance: "Compare Rates" };
const VEHICLE_TYPES = ["sedan", "suv", "pickup", "motorcycle"];
// The only advertiser fields the page ever receives.
const PUBLIC_FIELDS = ["id", "category", "name", "headline", "logo", "location", "description", "sellingPoints", "rating", "ctaText", "phone", "campaignId", "demo"];

function damageBucket(mid) {
  if (mid == null || !(mid >= 0)) return "not_priced";
  if (mid < 1000) return "under_1k";
  if (mid < 5000) return "1k_5k";
  if (mid < 10000) return "5k_10k";
  return "10k_plus";
}

function categoryOrder(mid, cfg) {
  if (mid == null || !(mid >= 0)) return (cfg.defaultOrder || CATEGORIES).slice();
  const rule = (cfg.placementRules || []).find((r) => r.maxMid == null || mid < r.maxMid);
  return rule ? rule.order.slice() : (cfg.defaultOrder || CATEGORIES).slice();
}

function list(v) { return Array.isArray(v) ? v : []; }

function eligible(a, ctx, clicksToday) {
  if (!a || a.active !== true || CATEGORIES.indexOf(a.category) === -1) return false;
  if (a.demo && !ctx.allowDemo) return false;
  if (!a.demo && !(a.name && (a.trackingUrl || a.destinationUrl))) return false;
  const t = a.targeting || {};
  if (list(t.states).length && (!ctx.state || t.states.indexOf(ctx.state) === -1)) return false;
  if (list(t.zipPrefixes).length && (!ctx.zip || !t.zipPrefixes.some((p) => ctx.zip.indexOf(String(p)) === 0))) return false;
  if (list(t.vehicleTypes).length && t.vehicleTypes.indexOf(ctx.vehicleType) === -1) return false;
  const d = a.damage || {};
  if (ctx.mid == null) { if (d.min != null && d.min > 0) return false; }
  else {
    if (d.min != null && ctx.mid < d.min) return false;
    if (d.max != null && ctx.mid > d.max) return false;
  }
  if (a.dailyClickCap && clicksToday && (clicksToday[a.id] || 0) >= a.dailyClickCap) return false;
  return true;
}

function publicView(a, ctx) {
  const out = {};
  PUBLIC_FIELDS.forEach((k) => { if (a[k] != null) out[k] = a[k]; });
  out.sellingPoints = list(a.sellingPoints).slice(0, 3);
  out.ctaText = a.ctaText || DEFAULT_CTA[a.category];
  out.demo = !!a.demo;
  if (a.rating && !(a.rating.value > 0 && a.rating.source)) delete out.rating;
  if (a.phone && !(a.phone.tel && a.phone.display)) delete out.phone;
  if (a.directClick) {
    // Feed ads carry their own per-impression click link (the feed tracks it).
    out.clickUrl = trackingLink(a, { advertiser_id: a.id, campaign_id: a.campaignId, category: a.category, vehicle_type: ctx.vehicleType, damage_bucket: damageBucket(ctx.mid), state: ctx.state });
  } else if (!a.demo) {
    const q = new URLSearchParams({ a: a.id, c: a.category, vt: ctx.vehicleType || "", b: damageBucket(ctx.mid), st: ctx.state || "" });
    out.clickUrl = "/.netlify/functions/offer-click?" + q.toString();
  }
  return out;
}

// Ordered categories, each with its advertisers (public fields only).
// Categories without an eligible advertiser are left out.
function select(cfg, ctx, extra, clicksToday) {
  const pool = list(cfg.advertisers).concat(list(extra));
  const max = cfg.maxPerCategory || 1;
  const out = [];
  categoryOrder(ctx.mid, cfg).forEach((cat) => {
    const ads = pool.filter((a) => a.category === cat && eligible(a, ctx, clicksToday))
      .sort((x, y) => (y.priority || 0) - (x.priority || 0))
      .slice(0, max)
      .map((a) => publicView(a, ctx));
    if (ads.length) out.push({ category: cat, position: out.length + 1, advertisers: ads });
  });
  return out;
}

// The outbound link for a click: the tracking template with macros
// filled in, plus trackingParams. Only http(s) links are allowed.
function trackingLink(a, macros) {
  const base = a.trackingUrl || a.destinationUrl;
  if (!base) return null;
  const filled = String(base).replace(/\{(\w+)\}/g, (m, k) => (macros[k] != null ? encodeURIComponent(macros[k]) : ""));
  let url;
  try { url = new URL(filled); } catch (e) { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  Object.keys(a.trackingParams || {}).forEach((k) => {
    const v = String(a.trackingParams[k]).replace(/\{(\w+)\}/g, (m, key) => (macros[key] != null ? macros[key] : ""));
    url.searchParams.set(k, v);
  });
  return url.toString();
}

module.exports = { CATEGORIES, VEHICLE_TYPES, PUBLIC_FIELDS, damageBucket, categoryOrder, eligible, publicView, select, trackingLink };
