/**
 * Crash2Claim — Attribution Capture + first-party session ID
 * -----------------------------------------------------------------
 * Loaded on EVERY page (the shared script block in tools/build.js,
 * and directly on /apply), so a visitor who enters on any page keeps
 * the ad click's parameters through the whole visit.
 *
 * On page load it reads the campaign parameters below from the URL
 * and keeps them in sessionStorage (this tab only) so they survive
 * internal navigation, multi-step questionnaires and page refreshes.
 *
 * Touches: a URL that carries ANY of the keys below is a new ad click
 * (a new "touch"): the stored set is REPLACED, so IDs from two
 * different clicks are never mixed. A URL with none of the keys
 * (ordinary internal navigation) changes nothing.
 *
 * Also recorded with each touch: landing_page, the path (no query,
 * no #fragment) of the page the touch arrived on.
 *
 * Session ID: getSessionId() returns a random first-party UUID kept in
 * sessionStorage (this tab only; never a cookie, never sent to Google,
 * Meta or any advertiser). It joins the visit's funnel events, the
 * lead row and, later, call-tracking records. It carries no personal
 * data.
 *
 * Values: at most 200 characters; a value containing "@" (an email
 * address pasted into a campaign tag) is never stored.
 *
 * Meta URL parameters this site expects:
 *   utm_source={{site_source_name}}&utm_medium=paid_social&
 *   utm_campaign={{campaign.id}}&utm_content={{ad.id}}&
 *   utm_term={{adset.id}}&sub1={{campaign.id}}&sub2={{adset.id}}&
 *   sub3={{ad.id}}&sub4={{placement}}&sub5={{site_source_name}}
 * -----------------------------------------------------------------
 */

// var (not const): safe if a page ever includes this file twice.
var ATTRIBUTION_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "subid",
  "subid2",
  "fbclid",
  "gclid",
  "msclkid", // Microsoft/Bing Ads click ID
  "ttclid", // TikTok Ads click ID
  "campaign_id",
  "source_id",
  "sub1", // Meta: campaign ID
  "sub2", // Meta: ad set ID
  "sub3", // Meta: ad ID
  "sub4", // Meta: placement
  "sub5", // Meta: site source name
];

var ATTRIBUTION_STORAGE_KEY = "c2c_attribution";
var SESSION_STORAGE_KEY = "c2c_session_id";
var ATTRIBUTION_MAX_LEN = 200;
var SESSION_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function attributionValue(v) {
  var s = String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, ATTRIBUTION_MAX_LEN);
  return s && s.indexOf("@") === -1 ? s : "";
}

function readAttribution() {
  try {
    var o = JSON.parse(sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY) || "{}");
    return o && typeof o === "object" ? o : {};
  } catch (e) {
    return {};
  }
}

/**
 * Reads the campaign parameters on the current URL. If there are any,
 * they replace the stored set (a new touch); otherwise the stored set
 * is kept as it is. Returns the current set.
 * @returns {Object}
 */
function captureAttribution() {
  var params = new URLSearchParams(window.location.search);
  var fresh = {};
  var found = false;
  ATTRIBUTION_KEYS.forEach(function (key) {
    var value = attributionValue(params.get(key));
    if (value) { fresh[key] = value; found = true; }
  });
  if (!found) return readAttribution();
  fresh.landing_page = String(window.location.pathname || "/").replace(/\.html$/, "").slice(0, 120) || "/";
  try {
    sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(fresh));
  } catch (e) {
    // sessionStorage unavailable: the values still work for this page.
    captureAttribution._memory = fresh;
  }
  return fresh;
}

/**
 * The current attribution set, without re-reading the URL.
 * @returns {Object}
 */
function getAttribution() {
  var a = readAttribution();
  if (!Object.keys(a).length && captureAttribution._memory) a = captureAttribution._memory;
  return a;
}

function newSessionId() {
  var c = typeof crypto !== "undefined" ? crypto : null;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  var b = new Uint8Array(16);
  if (c && c.getRandomValues) c.getRandomValues(b);
  else for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
  return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
}

/**
 * This tab's first-party session ID (created on first use).
 * @returns {string}
 */
function getSessionId() {
  var id = "";
  try { id = sessionStorage.getItem(SESSION_STORAGE_KEY) || ""; } catch (e) {}
  if (SESSION_ID_RE.test(id)) return id;
  if (getSessionId._memory) return getSessionId._memory;
  id = newSessionId();
  try { sessionStorage.setItem(SESSION_STORAGE_KEY, id); } catch (e) {}
  getSessionId._memory = id;
  return id;
}

/**
 * Whether first-party funnel MEASUREMENT events (page views and steps)
 * may be sent. Follows the visitor's existing privacy choices: an
 * explicit analytics choice wins ("granted" yes, "denied" no); with no
 * choice, a Global Privacy Control signal means no. Lead submissions,
 * consent records and call events are not measurement and do not use
 * this check.
 * @returns {boolean}
 */
function measurementAllowed() {
  var c = null;
  try { c = JSON.parse(localStorage.getItem("c2c_consent") || "null"); } catch (e) { c = null; }
  if (c && c.analytics === "granted") return true;
  if (c && c.analytics === "denied") return false;
  try { if (navigator.globalPrivacyControl === true) return false; } catch (e) {}
  return true;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ATTRIBUTION_KEYS: ATTRIBUTION_KEYS,
    SESSION_ID_RE: SESSION_ID_RE,
    attributionValue: attributionValue,
    captureAttribution: captureAttribution,
    getAttribution: getAttribution,
    getSessionId: getSessionId,
    measurementAllowed: measurementAllowed,
  };
} else if (typeof window !== "undefined") {
  // Every page: capture this page's parameters and start the session.
  try { captureAttribution(); getSessionId(); } catch (e) {}
}
