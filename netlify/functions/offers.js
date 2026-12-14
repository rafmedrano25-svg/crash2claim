/**
 * Estimator offers: which sponsored cards to show on a result.
 *
 * GET /.netlify/functions/offers?zip=33301&vt=sedan&mid=5500
 *   zip  5-digit ZIP (targeting only; not stored or logged)
 *   vt   sedan | suv | pickup | motorcycle
 *   mid  midpoint of the estimated range in USD (empty = not priced)
 *
 * Returns { categories: [{ category, position, advertisers: [...] }], demo }
 * with public card fields only. Sample (demo) advertisers are returned
 * only on preview deploys and localhost, never on crash2claim.com.
 * Configuration: netlify/functions/_offers/advertisers.js
 */
"use strict";

const CONFIG = require("./_offers/advertisers.js");
const engine = require("./_offers/engine.js");
const { fromFeeds } = require("./_offers/feeds.js");
const { stateForZip } = require("../../estimator/zip-states.js");
const clicks = require("./_offers/clicks.js");

const PRODUCTION_HOSTS = /^(www\.)?crash2claim\.com$/i;
const PREVIEW_HOSTS = /(^|--)crash2claim\.netlify\.app$|^localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/i;

function json(statusCode, body) {
  return { statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) };
}

function context(params, headers) {
  const zip = /^\d{5}$/.test(params.zip || "") ? params.zip : "";
  const vt = engine.VEHICLE_TYPES.indexOf(params.vt) !== -1 ? params.vt : "sedan";
  const mid = params.mid === "" || params.mid == null ? null : Number(params.mid);
  const host = String(headers.host || headers.Host || "").toLowerCase();
  return {
    zip, state: zip ? stateForZip(zip) : null, vehicleType: vt,
    mid: mid != null && mid >= 0 && mid < 10000000 ? mid : null,
    allowDemo: !PRODUCTION_HOSTS.test(host) && PREVIEW_HOSTS.test(host),
  };
}

exports.handler = async function (event) {
  if (event.httpMethod !== "GET") return json(405, { error: "method_not_allowed" });
  const ctx = context(event.queryStringParameters || {}, event.headers || {});
  let extra = [];
  try { extra = await fromFeeds(CONFIG.feeds, ctx); } catch (e) { extra = []; }
  const categories = engine.select(CONFIG, ctx, extra, clicks.today());
  return json(200, {
    categories,
    demo: categories.some((c) => c.advertisers.some((a) => a.demo)),
    bucket: engine.damageBucket(ctx.mid),
  });
};

exports._test = { context };
