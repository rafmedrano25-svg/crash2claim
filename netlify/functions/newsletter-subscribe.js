/**
 * Newsletter signup ("Beyond the Crash") — Brevo double opt-in
 * -----------------------------------------------------------------
 * Server-side ONLY. Completely separate from the interview
 * application (submit-story-application.js) and its Google Sheet:
 * applicants are never subscribed, and subscribers never become
 * applicants or leads.
 *
 * Flow: validate -> spam checks -> duplicate check -> Brevo sends a
 * confirmation email -> the contact joins the list only after they
 * click it (double opt-in). Brevo keeps the contact, its consent
 * attributes and its unsubscribe (blocklist) status.
 *
 * Environment variables (Netlify > Site configuration > Environment
 * variables). None are ever sent to the browser.
 *   BREVO_API_KEY                 Brevo API v3 key (required)
 *   BREVO_NEWSLETTER_LIST_ID      numeric list ID (required)
 *   BREVO_DOI_TEMPLATE_ID         numeric ID of the double opt-in
 *                                 confirmation template (required)
 *   NEWSLETTER_CONFIRMED_URL      optional; page shown after the
 *                                 confirmation click. Defaults to
 *                                 <site URL>/newsletter-confirmed
 *
 * Contact attributes written (create them in Brevo as Text):
 *   NL_SIGNUP_AT, NL_CONSENT_VERSION, NL_CONSENT_TEXT, NL_SOURCE_PAGE,
 *   NL_FORM, UTM_SOURCE, UTM_MEDIUM, UTM_CAMPAIGN, UTM_TERM, UTM_CONTENT
 *
 * Responses: 200 {status:"confirm_sent"|"already_subscribed"}
 *            4xx/5xx {error:"invalid_email"|"consent_required"|
 *                     "rate_limited"|"not_configured"|"error"}
 * Email addresses are never logged.
 * -----------------------------------------------------------------
 */

const BREVO = "https://api.brevo.com/v3";

// Consent wording accepted by the server, by version. Must match
// site.config.js (newsletter.consentVersion / consentText). Keep old
// versions here so records stay interpretable.
const CONSENT = {
  "nl-consent-v1-2026-12-13":
    "Yes, email me the Beyond the Crash newsletter from Crash2Claim. I can unsubscribe at any time. Crash2Claim won't share my email with law firms, insurers or other partners.",
  "nl-consent-v2-2026-12-13":
    "Yes, send me the Beyond the Crash newsletter. Unsubscribe anytime. We never share your email with partners.",
};

const ALLOWED_HOSTS = [/^crash2claim\.com$/, /^www\.crash2claim\.com$/, /--crash2claim\.netlify\.app$/, /^crash2claim\.netlify\.app$/, /^localhost(:\d+)?$/];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_FILL_MS = 1500;

// Best-effort rate limit per IP (per warm function instance).
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 6;
}

function reply(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    body: JSON.stringify(body),
  };
}

function originOk(event) {
  const h = event.headers || {};
  const origin = h.origin || h.Origin || h.referer || h.Referer || "";
  if (!origin) return false;
  try {
    return ALLOWED_HOSTS.some((re) => re.test(new URL(origin).host));
  } catch (e) {
    return false;
  }
}

function text(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

async function brevo(path, opts) {
  const res = await fetch(BREVO + path, {
    method: (opts && opts.method) || "GET",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: opts && opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (e) { /* 204 etc. */ }
  return { status: res.status, data };
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return reply(405, { error: "error" });
  if (!originOk(event)) return reply(403, { error: "error" });
  if ((event.body || "").length > 4000) return reply(413, { error: "error" });

  let input;
  try {
    input = JSON.parse(event.body || "{}");
  } catch (e) {
    return reply(400, { error: "error" });
  }

  // Spam: hidden honeypot field filled, or submitted impossibly fast.
  // Answer like a success so bots learn nothing; nothing is stored.
  if (text(input.company, 200)) return reply(200, { status: "confirm_sent" });
  if (typeof input.elapsedMs === "number" && input.elapsedMs < MIN_FILL_MS) return reply(200, { status: "confirm_sent" });

  const ip = (event.headers && (event.headers["x-nf-client-connection-ip"] || event.headers["x-forwarded-for"])) || "unknown";
  if (rateLimited(String(ip).split(",")[0].trim())) return reply(429, { error: "rate_limited" });

  const email = text(input.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) return reply(400, { error: "invalid_email" });
  const consentText = CONSENT[input.consentVersion];
  if (input.consent !== true || !consentText) return reply(400, { error: "consent_required" });

  const listId = parseInt(process.env.BREVO_NEWSLETTER_LIST_ID, 10);
  const templateId = parseInt(process.env.BREVO_DOI_TEMPLATE_ID, 10);
  if (!process.env.BREVO_API_KEY || !listId || !templateId) {
    console.error("newsletter-subscribe: Brevo environment variables are not set");
    return reply(503, { error: "not_configured" });
  }

  const site = process.env.URL || "https://crash2claim.com";
  const utm = input.utm && typeof input.utm === "object" ? input.utm : {};
  const attributes = {
    NL_SIGNUP_AT: new Date().toISOString(),
    NL_CONSENT_VERSION: input.consentVersion,
    NL_CONSENT_TEXT: consentText,
    NL_SOURCE_PAGE: text(input.sourcePage, 200),
    NL_FORM: text(input.form, 50),
    UTM_SOURCE: text(utm.utm_source, 100),
    UTM_MEDIUM: text(utm.utm_medium, 100),
    UTM_CAMPAIGN: text(utm.utm_campaign, 100),
    UTM_TERM: text(utm.utm_term, 100),
    UTM_CONTENT: text(utm.utm_content, 100),
  };
  Object.keys(attributes).forEach((k) => { if (!attributes[k]) delete attributes[k]; });

  try {
    // Duplicate handling: already confirmed on the list and not
    // unsubscribed -> don't send another confirmation email.
    const existing = await brevo(`/contacts/${encodeURIComponent(email)}`);
    if (existing.status === 200 && existing.data) {
      const onList = (existing.data.listIds || []).includes(listId);
      if (onList && !existing.data.emailBlacklisted) return reply(200, { status: "already_subscribed" });
    } else if (existing.status !== 404) {
      console.error("newsletter-subscribe: contact lookup failed", existing.status);
      return reply(502, { error: "error" });
    }

    const res = await brevo("/contacts/doubleOptinConfirmation", {
      method: "POST",
      body: {
        email,
        includeListIds: [listId],
        templateId,
        redirectionUrl: process.env.NEWSLETTER_CONFIRMED_URL || `${site}/newsletter-confirmed`,
        attributes,
      },
    });
    if (res.status === 201 || res.status === 204) return reply(200, { status: "confirm_sent" });
    console.error("newsletter-subscribe: Brevo double opt-in failed", res.status, res.data && res.data.code, res.data && res.data.message);
    return reply(502, { error: "error" });
  } catch (e) {
    console.error("newsletter-subscribe: request failed", e.message);
    return reply(502, { error: "error" });
  }
};
