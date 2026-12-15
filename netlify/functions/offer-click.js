/**
 * Tracked outbound click for an estimator advertiser.
 *
 * GET /.netlify/functions/offer-click?a=<advertiser id>&c=<category>&p=<position>
 *     &vt=<vehicle type>&b=<damage bucket>&st=<state>&src=<traffic source>
 *
 * Looks up the advertiser server-side, fills the tracking-link macros
 * (a fresh click_id, placement, source...) and redirects (302). Logs
 * one line per click without personal data. Only ever runs when the
 * person clicks a card: nothing redirects automatically.
 */
"use strict";

const crypto = require("crypto");
const CONFIG = require("./_offers/advertisers.js");
const engine = require("./_offers/engine.js");
const clicks = require("./_offers/clicks.js");

const SAFE = /^[\w.-]{0,60}$/;
function safe(v) { v = String(v || ""); return SAFE.test(v) ? v : ""; }
function notFound() {
  return { statusCode: 302, headers: { Location: "/tools/repair-estimator", "Cache-Control": "no-store" }, body: "" };
}

exports.handler = async function (event) {
  const q = event.queryStringParameters || {};
  const id = safe(q.a);
  const ad = (CONFIG.advertisers || []).find((x) => x.id === id);
  if (!ad || ad.active !== true || ad.demo) return notFound();
  const clickId = crypto.randomUUID();
  const macros = {
    click_id: clickId, advertiser_id: ad.id, campaign_id: ad.campaignId || "", category: ad.category,
    placement: "estimator-results", position: safe(q.p), vehicle_type: safe(q.vt), damage_bucket: safe(q.b), traffic_source: safe(q.src) || "direct", state: safe(q.st),
  };
  const link = engine.trackingLink(ad, macros);
  if (!link) return notFound();
  const n = clicks.add(ad.id);
  console.log("[offer-click]", JSON.stringify({ click_id: clickId, advertiser_id: ad.id, campaign_id: ad.campaignId, category: ad.category, position: macros.position, payout_model: (ad.payout && ad.payout.model) || "", source: macros.traffic_source, over_cap: !!(ad.dailyClickCap && n > ad.dailyClickCap) }));
  return { statusCode: 302, headers: { Location: link, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }, body: "" };
};
