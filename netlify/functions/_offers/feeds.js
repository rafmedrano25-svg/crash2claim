/**
 * Third-party offer feeds (e.g. insurance CPC click feeds).
 *
 * A provider is an async function (feed, ctx) -> advertisers in the same
 * shape as advertisers.js entries (category, name, trackingUrl, payout,
 * ...). Register it below, then add { provider: "<name>", active: true }
 * to `feeds` in advertisers.js. Keys go in Netlify environment
 * variables, never in this file. Feeds that fail or time out are
 * skipped so the results page never waits on them.
 */
"use strict";

const PROVIDERS = {
  // example: async (feed, ctx) => {
  //   const res = await fetch("https://feed.example.com/v1/ads?state=" + ctx.state, { headers: { Authorization: "Bearer " + process.env.EXAMPLE_FEED_KEY } });
  //   const body = await res.json();
  //   return body.ads.map((ad, i) => ({ id: "feed-" + ad.id, category: "insurance", active: true, name: ad.brand,
  //     description: ad.headline, trackingUrl: ad.click_url, payout: { model: "CPC", amount: ad.cpc }, campaignId: feed.id, priority: 5 - i, directClick: true }));
  // },
};

async function fromFeeds(feeds, ctx, timeoutMs) {
  const active = (feeds || []).filter((f) => f && f.active && PROVIDERS[f.provider]);
  const results = await Promise.all(active.map((f) => Promise.race([
    PROVIDERS[f.provider](f, ctx).catch(() => []),
    new Promise((resolve) => setTimeout(() => resolve([]), timeoutMs || 1500)),
  ])));
  return [].concat.apply([], results);
}

module.exports = { PROVIDERS, fromFeeds };
