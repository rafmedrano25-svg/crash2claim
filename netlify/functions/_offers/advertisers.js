/**
 * Estimator advertisers: THE file to edit to add, replace or pause an
 * advertiser. Server-side only: read by netlify/functions/offers.js
 * and offer-click.js, never sent to the browser as-is. Payouts, caps,
 * tracking URLs and targeting stay here; the page receives only the
 * public card fields (see PUBLIC_FIELDS in engine.js).
 * (netlify.toml blocks the /netlify/ folder from being served.)
 *
 * Add an advertiser: copy an entry, give it a unique id, set
 * active: true and demo: false. No page changes are needed.
 *
 * Fields
 *   id              unique, letters/digits/dashes ("bayline-collision-ftl")
 *   category        "repair" | "buyout" | "insurance"
 *   name            brand name shown on the card
 *   logo            optional image path, e.g. "/images/advertisers/acme.png"
 *                   (without one the category illustration is shown)
 *   location        optional, e.g. "Fort Lauderdale" (local shops)
 *   description     one short line
 *   sellingPoints   up to 3 short strings
 *   rating          optional, ONLY a verified rating:
 *                   { value: 4.8, count: 312, source: "Google", url: "https://..." }
 *   ctaText         button text (defaults per category)
 *   destinationUrl  advertiser landing page (used when no trackingUrl)
 *   trackingUrl     tracked link template (direct affiliate, Everflow,
 *                   network). Macros filled at click time:
 *                   {click_id} {advertiser_id} {campaign_id} {category}
 *                   {placement} {vehicle_type} {damage_bucket}
 *                   {traffic_source} {state}
 *                   Everflow example:
 *                   https://www.TRACKINGDOMAIN.com/ABCD123/XYZ987/?sub1={click_id}&sub2={placement}&sub3={traffic_source}
 *   trackingParams  extra query parameters appended to the final link
 *   phone           optional tracked number (e.g. a Retreaver campaign
 *                   number): { display: "(555) 010-0000", tel: "+15550100000" }
 *   targeting       { states: ["FL"], zipPrefixes: ["333", "330"],
 *                     vehicleTypes: ["sedan", "suv", "pickup", "motorcycle"] }
 *                   empty or missing list = everywhere / every type
 *   damage          { min: 0, max: 10000 } estimate midpoint, USD
 *                   (null/missing = no limit). Estimates we can't price
 *                   only match advertisers without a min.
 *   priority        higher shows first within a category
 *   active          true/false
 *   demo            true = sample advertiser: shown only on preview
 *                   deploys and localhost, never on crash2claim.com, and
 *                   its button never leaves the page
 *   dailyClickCap   optional; best-effort per server instance (enforce
 *                   hard caps in the tracking platform as well)
 *   payout          { model: "CPC" | "CPA", amount: 0, currency: "USD" }
 *   campaignId      sent to analytics; letters and dashes only (long digit
 *                   runs are dropped by the analytics privacy filter)
 */
"use strict";

module.exports = {
  // Which category shows first, by the midpoint of the estimated range.
  // Advertising placement only: never presented as advice about whether
  // a vehicle is worth repairing. maxMid: null = no upper limit.
  placementRules: [
    { maxMid: 2000, order: ["repair", "insurance", "buyout"] },
    { maxMid: 5000, order: ["repair", "buyout", "insurance"] },
    { maxMid: 10000, order: ["buyout", "repair", "insurance"] },
    { maxMid: null, order: ["buyout", "insurance", "repair"] },
  ],
  // Used when the estimate has no price (e.g. inspection needed).
  defaultOrder: ["repair", "buyout", "insurance"],
  // Advertisers shown per category (cards). Start with one.
  maxPerCategory: 1,

  // Third-party feeds (e.g. an insurance CPC click feed). Each entry
  // names a provider registered in feeds.js; results are merged with
  // the advertisers below. None are active yet.
  feeds: [
    // { id: "insurance-feed", provider: "example", category: "insurance", active: false },
  ],

  advertisers: [
    // ---------- Sample advertisers (preview only) ----------
    {
      id: "sample-bayline-collision", category: "repair", demo: true, active: true,
      name: "Bayline Collision", location: "Fort Lauderdale",
      sellingPoints: [],
      ctaText: "View shop",
      targeting: {}, damage: {}, priority: 1,
      payout: { model: "CPC", amount: 0, currency: "USD" }, campaignId: "sample-repair",
    },
    {
      id: "sample-harbor-auto-buyers", category: "buyout", demo: true, active: true,
      name: "Harbor Auto Buyers",
      sellingPoints: [],
      ctaText: "Get cash offer",
      targeting: {}, damage: {}, priority: 1,
      payout: { model: "CPA", amount: 0, currency: "USD" }, campaignId: "sample-buyout",
    },
    {
      id: "sample-pine-coast-insurance", category: "insurance", demo: true, active: true,
      name: "Pine Coast Insurance",
      sellingPoints: [],
      ctaText: "Compare rates",
      targeting: {}, damage: {}, priority: 1,
      payout: { model: "CPC", amount: 0, currency: "USD" }, campaignId: "sample-insurance",
    },

    // ---------- Live advertisers ----------
    // {
    //   id: "acme-collision-miami", category: "repair", active: true, demo: false,
    //   name: "Acme Collision", location: "Miami", logo: "/images/advertisers/acme.png",
    //   description: "I-CAR Gold Class collision repair.",
    //   sellingPoints: ["Lifetime warranty", "Free estimates"],
    //   ctaText: "View shop",
    //   destinationUrl: "https://example.com/",
    //   trackingUrl: "https://www.TRACKINGDOMAIN.com/ABCD123/XYZ987/?sub1={click_id}&sub2={placement}",
    //   trackingParams: { utm_source: "crash2claim", utm_medium: "estimator" },
    //   phone: { display: "(305) 555-0100", tel: "+13055550100" },
    //   targeting: { states: ["FL"], zipPrefixes: ["330", "331", "332"], vehicleTypes: ["sedan", "suv", "pickup"] },
    //   damage: { min: 0, max: 15000 }, priority: 10, dailyClickCap: 50,
    //   payout: { model: "CPC", amount: 4.5, currency: "USD" }, campaignId: "acme-miami-repair",
    // },
  ],
};
