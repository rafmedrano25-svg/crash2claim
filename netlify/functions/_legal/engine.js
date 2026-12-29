/**
 * Legal assistance routing: campaign matching (pure, testable)
 * -----------------------------------------------------------------
 * select(config, ctx) picks the campaign a visitor of /legal-options
 * may see, or explains why none matched. It never sees personal data:
 * only the acquisition source, the accident state, whether the story
 * application classified the visitor as a potential legal candidate,
 * the time and the host type.
 * -----------------------------------------------------------------
 */
"use strict";

const CLAIM = require("../../../claim/claim.config.js");

const SOURCES = ["c2c_story_referral", "c2c_claim_direct", "c2c_organic"];
const SUPPORTED_TYPES = ["call", "clickout"]; // "lead" is not built

const NAME_TO_CODE = {};
(CLAIM.states || []).forEach((s) => { NAME_TO_CODE[String(s[1]).toLowerCase()] = s[0]; NAME_TO_CODE[String(s[0]).toLowerCase()] = s[0]; });

function stateCode(v) { return NAME_TO_CODE[String(v || "").trim().toLowerCase()] || ""; }

/** Day of week (0 = Sunday) and "HH:MM" in a time zone. */
function localTime(now, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), hm: get("hour") + ":" + get("minute") };
}

function isOpen(hours, now) {
  if (!hours) return true;
  try {
    const t = localTime(now, hours.timeZone || "America/New_York");
    if (Array.isArray(hours.days) && hours.days.length && hours.days.indexOf(t.day) === -1) return false;
    return (!hours.open || t.hm >= hours.open) && (!hours.close || t.hm < hours.close);
  } catch (e) {
    return false; // a bad time zone never opens a campaign
  }
}

/** Why a campaign cannot serve this visitor ("" = it can). */
function rejectReason(c, ctx) {
  if (!c || c.active !== true || c.status !== "active") return "inactive";
  if (SUPPORTED_TYPES.indexOf(c.type) === -1) return "unsupported_type";
  if (c.demo) {
    if (!ctx.allowDemo) return "demo_not_allowed";
  } else if (c.previewTest === true && ctx.allowDemo) {
    // Testing on a preview/localhost before approval; crash2claim.com
    // (allowDemo false) still needs routing and both approvals.
  } else {
    if (!ctx.routingEnabled) return "routing_disabled";
    if (!c.approvals || c.approvals.advertiserApprovedTrafficModel !== true || c.approvals.complianceReviewed !== true) return "not_approved";
  }
  if (c.type === "call" && !(c.phone && /^\+1\d{10}$/.test(c.phone.tel || ""))) return "no_phone";
  if (c.type === "clickout" && !/^https:\/\//.test(c.clickoutUrl || "")) return "no_url";
  if (!Array.isArray(c.acceptedSources) || c.acceptedSources.indexOf(ctx.source) === -1) return "source";
  if (c.requiresCandidate && (ctx.source === "c2c_story_referral" || c.candidateForAllSources === true) && ctx.candidate !== true) return "not_candidate";
  const st = stateCode(ctx.state);
  if (Array.isArray(c.states) && c.states.length) {
    if (!st) return "state_needed";
    if (c.states.indexOf(st) === -1) return "state";
  }
  if (st && Array.isArray(c.excludeStates) && c.excludeStates.indexOf(st) !== -1) return "state";
  // Commercial state allowlist (LEGAL_ALLOWED_STATES, read by
  // legal-route.js via _legal/eligibility.js). legal-route always
  // passes it: null = missing or invalid configuration = no live call.
  // A campaign with openToAllStates skips it (a known state is still needed).
  if (c.openToAllStates === true) {
    if (!st) return "state_needed";
  } else if (!c.demo && Object.prototype.hasOwnProperty.call(ctx, "allowedStates")) {
    if (!Array.isArray(ctx.allowedStates)) return "state_config";
    if (!st) return "state_needed";
    if (ctx.allowedStates.indexOf(st) === -1) return "state";
  }
  // Legal review hold (campaigns.js legalReview): live campaigns only
  // in states counsel has approved. Demo campaigns and preview tests
  // on previews/localhost are exempt.
  if (!c.demo && !(c.previewTest === true && ctx.allowDemo) && ctx.legalReview && ctx.legalReview.hold !== false) {
    const ok = Array.isArray(ctx.legalReview.approvedStates) ? ctx.legalReview.approvedStates : [];
    if (!st || ok.indexOf(st) === -1) return "legal_review_hold";
  }
  if (!isOpen(c.hours, ctx.now || new Date())) return "closed";
  const cap = c.caps && c.caps.dailyCallClicks;
  if (cap && ctx.persistentStore && (ctx.dailyClicks || {})[c.id] >= cap) return "cap";
  return "";
}

/** What the page may know about a campaign (no rules, no secrets). */
function publicView(c) {
  const name = (c.advertiser && c.advertiser.name) || "";
  return {
    id: c.id,
    type: c.type,
    demo: !!c.demo,
    firstParty: c.firstParty === true,
    advertiser: { id: (c.advertiser && c.advertiser.id) || "", name, description: (c.advertiser && c.advertiser.description) || "", privacyUrl: (c.advertiser && c.advertiser.privacyUrl) || "" },
    phone: c.type === "call" ? { provider: c.phone.provider || "static", tel: c.phone.tel, display: c.phone.display || c.phone.tel, retreaverKey: (c.phone.retreaver && c.phone.retreaver.campaignKey) || "" } : null,
    hoursLabel: c.hoursLabel || "",
    image: c.image && /^(\/|https:\/\/)/.test(c.image.src || "") ? { src: c.image.src, alt: c.image.alt || "" } : null,
    // Reached only while open (closed campaigns are not served).
    availableNow: c.availabilityConfirmed === true && !!c.hours,
    benefits: c.benefitsVerified === true && Array.isArray(c.benefits) ? c.benefits.slice(0, 4) : [],
    clickoutUrl: c.type === "clickout" ? c.clickoutUrl : "",
    consent: c.consent && c.consent.required ? { required: true, version: c.consent.version, text: String(c.consent.text || "").replace(/\{advertiser\}/g, name), captureAt: c.consent.captureAt === "selection" ? "selection" : "call" } : { required: false },
  };
}

/**
 * @param {Object} config  campaigns.js
 * @param {Object} ctx  { source, state, candidate, now, allowDemo,
 *   envEnabled, persistentStore, dailyClicks }
 * @returns {{available: boolean, campaign?: Object, reason?: string, fallback: string}}
 */
function select(config, ctx) {
  const source = SOURCES.indexOf(ctx.source) !== -1 ? ctx.source : "c2c_organic";
  const c2 = Object.assign({}, ctx, { source, routingEnabled: config.routingEnabled === true && ctx.envEnabled === true, legalReview: config.legalReview || null });
  const list = (config.campaigns || []).slice().sort((a, b) => (b.priority || 0) - (a.priority || 0));
  let reason = "none";
  let fallback = config.defaultFallback || "resources";
  for (const c of list) {
    const r = rejectReason(c, c2);
    if (!r) return { available: true, campaign: publicView(c), fallback: c.fallback || fallback };
    // Report the most useful reason from a campaign that got furthest.
    if (["state_needed", "closed", "cap", "state", "not_candidate", "state_config", "legal_review_hold"].indexOf(r) !== -1) { reason = r; fallback = c.fallback || fallback; }
  }
  return { available: false, reason, fallback };
}

module.exports = { SOURCES, select, rejectReason, isOpen, stateCode, publicView };
