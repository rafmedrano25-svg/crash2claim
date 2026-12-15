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
 *   headline        card title (default per category: "Repair your car",
 *                   "Sell your car as-is", "Compare insurance")
 *   description     one short line (default per category)
 *   sellingPoints   up to 3 short strings
 *   rating          optional, ONLY a verified rating:
 *                   { value: 4.8, count: 312, source: "Google", url: "https://..." }
 *   ctaText         button text (default: "Find Repair Shops",
 *                   "Get My Cash Offer", "Compare Rates")
 *   destinationUrl  advertiser landing page (used when no trackingUrl)
 *   trackingUrl     tracked link template (direct affiliate, Everflow,
 *                   network). Macros filled at click time:
 *                   {click_id}       unique id per click (UUID)
 *                   {advertiser_id} {campaign_id} {category}
 *                   {placement}      "estimator-results"
 *                   {position}       1, 2 or 3 (card order)
 *                   {vehicle_type}   sedan | suv | pickup | motorcycle
 *                   {damage_bucket}  under_1k | 1k_5k | 5k_10k | 10k_plus | not_priced
 *                   {traffic_source} utm_source of the visit, or "direct"
 *                   {state}          2-letter state (only if a ZIP was given)
 *                   Everflow: paste the tracking link from the offer and
 *                   put the macros in its sub IDs, e.g.
 *                   https://www.TRACKINGDOMAIN.com/ABCD123/XYZ987/?sub1={click_id}&sub2={placement}&sub3={traffic_source}&sub4={vehicle_type}&sub5={damage_bucket}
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
 *                   (server-side only; never sent to the page or analytics)
 *   campaignId      sent to analytics; letters and dashes only (long digit
 *                   runs are dropped by the analytics privacy filter)
 */
"use strict";

module.exports = {
  // Which category shows first, by the midpoint of the estimated range.
  // Advertising placement only: never presented as advice about whether
  // a vehicle is worth repairing. maxMid: null = no upper limit.
  placementRules: [
    { maxMid: 1000, order: ["repair", "insurance", "buyout"] },   // under $1,000
    { maxMid: 5000, order: ["repair", "buyout", "insurance"] },   // $1,000 – $5,000
    { maxMid: 10000, order: ["buyout", "repair", "insurance"] },  // $5,000 – $10,000
    { maxMid: null, order: ["buyout", "insurance", "repair"] },   // over $10,000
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
    // ---------- Sample cards (preview deploys only, never on crash2claim.com) ----------
    {
      id: "sample-repair", category: "repair", demo: true, active: true,
      name: "Sample advertiser", sellingPoints: [], targeting: {}, damage: {}, priority: 1,
      payout: { model: "CPC", amount: 0, currency: "USD" }, campaignId: "sample-repair",
    },
    {
      id: "sample-buyout", category: "buyout", demo: true, active: true,
      name: "Sample advertiser", sellingPoints: [], targeting: {}, damage: {}, priority: 1,
      payout: { model: "CPA", amount: 0, currency: "USD" }, campaignId: "sample-buyout",
    },
    {
      id: "sample-insurance", category: "insurance", demo: true, active: true,
      name: "Sample advertiser", sellingPoints: [], targeting: {}, damage: {}, priority: 1,
      payout: { model: "CPC", amount: 0, currency: "USD" }, campaignId: "sample-insurance",
    },

    // ---------- Live advertisers (inactive until filled in) ----------
    // Fill in name, trackingUrl, campaignId and payout, then set
    // active: true. Copy an entry to add more (unique id each).
    {
      id: "repair-partner-1", category: "repair", active: false, demo: false,
      name: "", headline: "", logo: "", description: "",
      ctaText: "Find Repair Shops",
      trackingUrl: "",
      targeting: { states: [], zipPrefixes: [], vehicleTypes: [] },
      damage: { min: null, max: null }, priority: 10,
      payout: { model: "CPC", amount: 0, currency: "USD" }, campaignId: "repair-partner-1",
    },
    {
      id: "buyout-partner-1", category: "buyout", active: false, demo: false,
      name: "", headline: "", logo: "", description: "",
      ctaText: "Get My Cash Offer",
      trackingUrl: "",
      targeting: { states: [], zipPrefixes: [], vehicleTypes: [] },
      damage: { min: null, max: null }, priority: 10,
      payout: { model: "CPA", amount: 0, currency: "USD" }, campaignId: "buyout-partner-1",
    },
    {
      id: "insurance-partner-1", category: "insurance", active: false, demo: false,
      name: "", headline: "", logo: "", description: "",
      ctaText: "Compare Rates",
      trackingUrl: "",
      targeting: { states: [], zipPrefixes: [], vehicleTypes: [] },
      damage: { min: null, max: null }, priority: 10,
      payout: { model: "CPC", amount: 0, currency: "USD" }, campaignId: "insurance-partner-1",
    },
  ],
};
