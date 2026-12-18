/**
 * Legal assistance routing: campaign matching (pure, testable)
 * -----------------------------------------------------------------
 * select(config, ctx) picks the campaign a visitor of /legal-options
 * may see, or explains why none matched. It never sees personal data:
 * only the acquisition source, the accident state, answer categories
 * from the server-issued eligibility pass (_legal/eligibility.js),
 * the time and the host type.
 *
 * Live (non-demo) campaigns are served ONLY when:
 *   - the visitor holds a valid eligibility pass issued by the server
 *     for the same acquisition source (server-side qualification and
 *     source verification); source, state and answers come from the
 *     pass, never from the browser
 *   - the accident state passes the commercial state policy:
 *       never Florida or New York (BLOCKED_STATES, hard-coded)
 *       never a state in config.heldStates
 *       only a state listed in config.approvedStates (empty = none)
 *       and the campaign's own states / excludeStates
 *   - the campaign's own qualification requirements (if any) pass
 *   - the phone provider is "static" (an advertiser-supplied tracking
 *     number) and the sponsor disclosure (responsible attorney and
 *     office) is filled in
 * Daily call caps are enforced by the advertiser's call-tracking
 * platform on the tracking number, not here.
 * -----------------------------------------------------------------
 */
"use strict";

const CLAIM = require("../../../claim/claim.config.js");

const SOURCES = ["c2c_story_referral", "c2c_claim_direct", "c2c_organic"];
const SUPPORTED_TYPES = ["call", "clickout"]; // "lead" is not built
// Never routed commercially, whatever the configuration says.
const BLOCKED_STATES = ["FL", "NY"];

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

/** Commercial state policy for live campaigns ("" = allowed). */
function statePolicyReason(st, config) {
  if (!st) return "state_needed";
  if (BLOCKED_STATES.indexOf(st) !== -1) return "state";
  if (Array.isArray(config.heldStates) && config.heldStates.indexOf(st) !== -1) return "state";
  if (!Array.isArray(config.approvedStates) || config.approvedStates.indexOf(st) === -1) return "state";
  return "";
}

/** Campaign-specific qualification: every listed key must match. */
function qualificationReason(c, pass) {
  const q = c.qualification;
  if (!q || typeof q !== "object") return "";
  const qa = (pass && pass.qa) || {};
  for (const k of Object.keys(q)) {
    if (!Array.isArray(q[k]) || !q[k].length) continue;
    if (q[k].indexOf(qa[k]) === -1) return "qualification";
  }
  return "";
}

/** Why a campaign cannot serve this visitor ("" = it can). */
function rejectReason(c, ctx) {
  if (!c || c.active !== true || c.status !== "active") return "inactive";
  if (SUPPORTED_TYPES.indexOf(c.type) === -1) return "unsupported_type";
  const live = !c.demo;
  if (c.demo) {
    if (!ctx.allowDemo) return "demo_not_allowed";
  } else {
    if (!ctx.routingEnabled) return "routing_disabled";
    if (!c.approvals || c.approvals.advertiserApprovedTrafficModel !== true || c.approvals.complianceReviewed !== true) return "not_approved";
    if (!ctx.pass) return "unverified";
    if (c.type === "call" && (c.phone || {}).provider !== "static") return "unsupported_provider";
    const adv = c.advertiser || {};
    if (!adv.name || !adv.responsibleAttorney || !adv.office) return "no_disclosure";
  }
  if (c.type === "call" && !(c.phone && /^\+1\d{10}$/.test(c.phone.tel || ""))) return "no_phone";
  if (c.type === "clickout" && !/^https:\/\//.test(c.clickoutUrl || "")) return "no_url";
  if (!Array.isArray(c.acceptedSources) || c.acceptedSources.indexOf(ctx.source) === -1) return "source";
  if (c.requiresCandidate && ctx.source === "c2c_story_referral" && ctx.candidate !== true) return "not_candidate";
  const st = stateCode(ctx.state);
  if (live) {
    const sp = statePolicyReason(st, ctx.config || {});
    if (sp) return sp;
  }
  if (Array.isArray(c.states) && c.states.length) {
    if (!st) return "state_needed";
    if (c.states.indexOf(st) === -1) return "state";
  }
  if (st && Array.isArray(c.excludeStates) && c.excludeStates.indexOf(st) !== -1) return "state";
  if (ctx.pass) {
    const qr = qualificationReason(c, ctx.pass);
    if (qr) return qr;
  }
  if (!isOpen(c.hours, ctx.now || new Date())) return "closed";
  return "";
}

/** What the page may know about a campaign (no rules, no secrets). */
function publicView(c) {
  const name = (c.advertiser && c.advertiser.name) || "";
  return {
    id: c.id,
    type: c.type,
    demo: !!c.demo,
    advertiser: {
      id: (c.advertiser && c.advertiser.id) || "", name,
      description: (c.advertiser && c.advertiser.description) || "",
      privacyUrl: (c.advertiser && c.advertiser.privacyUrl) || "",
      responsibleAttorney: (c.advertiser && c.advertiser.responsibleAttorney) || "",
      office: (c.advertiser && c.advertiser.office) || "",
    },
    phone: c.type === "call" ? { provider: "static", tel: c.phone.tel, display: c.phone.display || c.phone.tel } : null,
    hoursLabel: c.hoursLabel || "",
    image: c.image && /^(\/|https:\/\/)/.test(c.image.src || "") ? { src: c.image.src, alt: c.image.alt || "" } : null,
    // Reached only while open (closed campaigns are not served).
    availableNow: c.availabilityConfirmed === true && !!c.hours,
    benefits: c.benefitsVerified === true && Array.isArray(c.benefits) ? c.benefits.slice(0, 4) : [],
    clickoutUrl: c.type === "clickout" ? c.clickoutUrl : "",
    consent: c.consent && c.consent.required ? { required: true, version: c.consent.version, text: String(c.consent.text || "").replace(/\{advertiser\}/g, name) } : { required: false },
  };
}

/**
 * @param {Object} config  campaigns.js
 * @param {Object} ctx  { source, state, candidate, pass, now, allowDemo,
 *   envEnabled }. pass = the verified eligibility pass (or null); when
 *   present its source and state replace the browser's.
 * @returns {{available: boolean, campaign?: Object, reason?: string, fallback: string}}
 */
function select(config, ctx) {
  const pass = ctx.pass || null;
  let source = SOURCES.indexOf(ctx.source) !== -1 ? ctx.source : "c2c_organic";
  // A pass only counts for the source it was issued for.
  const validPass = pass && pass.src === source ? pass : null;
  const c2 = Object.assign({}, ctx, {
    source,
    pass: validPass,
    state: validPass ? validPass.st : ctx.state,
    candidate: validPass ? true : ctx.candidate,
    config,
    routingEnabled: config.routingEnabled === true && ctx.envEnabled === true,
  });
  const list = (config.campaigns || []).slice().sort((a, b) => (b.priority || 0) - (a.priority || 0));
  let reason = "none";
  let fallback = config.defaultFallback || "resources";
  for (const c of list) {
    const r = rejectReason(c, c2);
    if (!r) return { available: true, campaign: publicView(c), fallback: c.fallback || fallback };
    // Report the most useful reason from a campaign that got furthest.
    if (["state_needed", "closed", "state", "not_candidate", "qualification"].indexOf(r) !== -1) { reason = r; fallback = c.fallback || fallback; }
  }
  return { available: false, reason, fallback };
}

module.exports = { SOURCES, BLOCKED_STATES, select, rejectReason, statePolicyReason, qualificationReason, isOpen, stateCode, publicView };
