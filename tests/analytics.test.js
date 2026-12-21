// Run: node tests/analytics.test.js
// analytics.js: allowlist, PII exclusion, consent gating, intake
// pages, one GTM container, no gtag.js. Runs analytics.js in a
// minimal fake browser (no network).
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "analytics.js"), "utf8");
const SITE = require("../site.config.js");
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

function browser(opts) {
  opts = opts || {};
  const url = new URL(opts.url || "https://crash2claim.com/");
  const store = Object.assign({}, opts.storage || {});
  const appended = [];
  const listeners = {};
  const win = {
    location: { search: url.search, pathname: url.pathname, href: url.href, hostname: url.hostname, origin: url.origin },
    C2C_SITE: { analytics: Object.assign({}, SITE.analytics, opts.cfg || {}) },
  };
  win.window = win;
  const body = { attrs: { "data-page": "page" in opts ? opts.page : "home" }, getAttribute(k) { return this.attrs[k] || null; }, appendChild(el) { appended.push(el); }, children: appended };
  const doc = {
    body, readyState: "complete", referrer: opts.referrer || "", cookie: "",
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    querySelector: () => null,
    createElement(tag) { return { tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {}, querySelector: () => null }; },
    head: { appendChild(el) { appended.push(el); } },
    documentElement: {},
  };
  const ctx = {
    window: win, document: doc, URL, console,
    navigator: { globalPrivacyControl: !!opts.gpc },
    sessionStorage: { getItem: () => null, setItem() {} },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
  };
  vm.runInNewContext(SRC, ctx);
  const scripts = () => appended.filter((e) => e.tag === "script" && /googletagmanager\.com\/gtm\.js/.test(e.src || ""));
  const banner = () => appended.find((e) => e.className === "c2c-consent");
  const events = () => win.dataLayer.filter((m) => m && typeof m.event === "string" && !/^gtm\./.test(m.event));
  return { win, dl: win.dataLayer, scripts, banner, events, store, listeners };
}
const b0 = () => browser({});
const consent = (v, m) => ({ c2c_consent: JSON.stringify({ analytics: v, marketing: m || "denied", version: String(SITE.analytics.consentVersion) }) });

// ---------------------------------------------------------------
t("config: GTM container GTM-KKBLNW5L, no gtag.js or GA4 ID on the page", () => {
  assert.strictEqual(SITE.analytics.gtmId, "GTM-KKBLNW5L");
  const files = ["index.html", "stories.html", "apply.html", "privacy.html", "tools/repair-estimator.html", "resources/legal.html"]
    .concat(fs.readdirSync(path.join(ROOT, "story-pages")).map((f) => "story-pages/" + f));
  for (const f of files) {
    const html = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert(!/gtag\/js|googletagmanager\.com|G-WN35YGRGPP|GTM-/.test(html), f + ": no static tag snippet");
    assert.strictEqual((html.match(/\/analytics\.js\?/g) || []).length, 1, f + ": analytics.js once");
  }
  assert(!/GTM-KXP9NDBX/.test(SRC + fs.readFileSync(path.join(ROOT, "site.config.js"), "utf8")));
});

t("every event the site fires is allowlisted", () => {
  const files = ["analytics.js", "story-cards.js", "newsletter.js", "apply-app.js", "estimator/app.js", "leads/lead-form.js"];
  const b = browser();
  const allowed = b.win.C2C_ANALYTICS.events;
  const names = new Set();
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const m of s.matchAll(/(?:track|C2C_TRACK)\(\s*"([a-z_]+)"/g)) names.add(m[1]);
    for (const m of s.matchAll(/event:\s*"([a-z_]+_click)"/g)) names.add(m[1]);
  }
  for (const m of SRC.matchAll(/(\w+_click): "/g)) names.add(m[1]);
  assert(names.size > 30);
  names.forEach((e) => assert(allowed.includes(e), e + " is not allowlisted"));
});

t("allowlist: unknown parameters and PII never reach the dataLayer", () => {
  const b = browser({ page: "tool-repair-estimator" });
  b.win.C2C_TRACK("estimate_completed", {
    vehicle_type: "sedan", zone_count: 2, damage_bucket: "1k_5k",
    first_name: "Max", name: "Max Smith", email: "max@example.com", phone: "555-123-4567", address: "1 Main St",
    zip: "33301", make: "Toyota", model: "Camry", injuries: "neck pain", story: "I was rear-ended at 5 pm",
    attorney: "yes", claim_value: 25000, estimate_low: 400, answers: { a: 1 },
  });
  b.win.C2C_TRACK("story_card_click", { story: "max@example.com", placement: "555 123 4567 x" });
  const [e1, e2] = b.events();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(e1)), { event: "estimate_completed", vehicle_type: "sedan", zone_count: 2, damage_bucket: "1k_5k", page_path: "/", page_type: "tool-repair-estimator" });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(e2)), { event: "story_card_click", page_path: "/", page_type: "tool-repair-estimator" });
  // Absent parameters are reset so GTM never reuses an earlier value.
  assert(Object.prototype.hasOwnProperty.call(e2, "vehicle_type") && e2.vehicle_type === undefined);
});

t("allowlist: free text, long values and bad types are dropped", () => {
  const raw = browser().win.C2C_ANALYTICS.clean;
  const c = (o) => JSON.parse(JSON.stringify(raw(o)));
  assert.deepStrictEqual(c({ story: "has spaces in it", placement: "a".repeat(61), percent: "50", shared: "true", position: -1, zone_count: 3.4 }), { zone_count: 3 });
  assert.deepStrictEqual(c({ categories: "repair_shop,auto_insurance", nav_item: "/#about", traffic_source: "facebook" }), { categories: "repair_shop,auto_insurance", nav_item: "/#about", traffic_source: "facebook" });
  assert.deepStrictEqual(c({ nav_item: "https://evil.example/" }), {});
});

t("unknown events are dropped", () => {
  const b = browser();
  b.win.C2C_TRACK("form_answer", { story: "x" });
  assert.strictEqual(b.events().length, 0);
});

t("page_location / page_referrer are cleaned", () => {
  const c = browser().win.C2C_ANALYTICS;
  assert.strictEqual(c.cleanLocation("https://crash2claim.com/stories?q=my+name+is+max&utm_source=tiktok&email=a%40b.c&gclid=abc123#x"), "https://crash2claim.com/stories?utm_source=tiktok&gclid=abc123");
  assert.strictEqual(c.cleanLocation("https://crash2claim.com/tools/repair-estimator#v=sedan&z=33301"), "https://crash2claim.com/tools/repair-estimator");
  assert.strictEqual(c.cleanLocation("https://crash2claim.com/?utm_term=jane%40mail.com&utm_campaign=555-123-4567"), "https://crash2claim.com/");
  assert.strictEqual(c.cleanReferrer("https://www.google.com/search?q=max+smith+accident"), "https://www.google.com/");
  assert.strictEqual(c.cleanReferrer("https://crash2claim.com/stories?q=wisconsin"), "https://crash2claim.com/stories");
  assert.strictEqual(c.cleanReferrer("android-app://com.google"), "");
  const b = browser({ url: "https://crash2claim.com/stories?q=secret", referrer: "https://www.google.com/search?q=x" });
  const ctx = b.dl.find((m) => m.c2c_page_location);
  assert.strictEqual(ctx.c2c_page_location, "https://crash2claim.com/stories");
  assert.strictEqual(ctx.c2c_page_referrer, "https://www.google.com/");
});

t("no consent yet: GTM does not load, the banner shows, consent defaults to denied", () => {
  const b = browser();
  assert.strictEqual(b.scripts().length, 0);
  assert(b.banner(), "banner shown");
  const def = b.dl.find((m) => m && m[0] === "consent" && m[1] === "default");
  assert.strictEqual(def[2].analytics_storage, "denied");
  assert.strictEqual(def[2].ad_storage, "denied");
  assert.deepStrictEqual(Array.from(b.dl.find((m) => m["gtm.blocklist"])["gtm.blocklist"]), SITE.analytics.gtmBlocklist);
  for (const name of ["customScripts", "nonGoogleScripts", "nonGooglePixels", "ogt_auto_events", "ogt_1p_data_v2"]) {
    assert(SITE.analytics.gtmBlocklist.includes(name), "gtm.blocklist includes " + name);
  }
});

t("declined: GTM never loads, no banner", () => {
  const b = browser({ storage: consent("denied") });
  assert.strictEqual(b.scripts().length, 0);
  assert(!b.banner());
});

t("Global Privacy Control without a choice: GTM never loads", () => {
  const b = browser({ gpc: true });
  assert.strictEqual(b.scripts().length, 0);
  assert(!b.banner());
});

t("accepted: exactly one GTM container, after consent and page context", () => {
  const b = browser({ storage: consent("granted") });
  const s = b.scripts();
  assert.strictEqual(s.length, 1);
  assert.strictEqual(s[0].src, "https://www.googletagmanager.com/gtm.js?id=GTM-KKBLNW5L");
  const i = (pred) => b.dl.findIndex(pred);
  const ctx = i((m) => m.c2c_page_location), def = i((m) => m[1] === "default"), upd = i((m) => m[1] === "update"), start = i((m) => m.event === "gtm.js");
  assert(ctx < start && def < upd && upd < start, "order: context, default, update, gtm.js");
  assert.strictEqual(b.dl[upd][2].analytics_storage, "granted");
  assert(!b.dl.some((m) => m && m[1] === "update" && m[2].ad_storage === "granted"), "ads stay denied");
  assert.strictEqual(typeof b.win.gtag, "undefined", "no global gtag");
});

t("returning visitor who accepted: consent is granted before page-load events, sent once", () => {
  const b = browser({ storage: consent("granted"), page: "story" });
  b.win.C2C_TRACK("estimator_view", {}); // what a page script does right after analytics.js
  const i = (pred) => b.dl.findIndex(pred);
  const upd = i((m) => m[1] === "update"), story = i((m) => m.event === "story_page_view"), est = i((m) => m.event === "estimator_view");
  assert(upd > -1 && upd < story && upd < est, "consent update before story_page_view and estimator_view");
  assert.strictEqual(b.dl.filter((m) => m && m[1] === "update").length, 1, "one consent update");
  assert.strictEqual(b.scripts().length, 1, "one GTM container");
});

t("an earlier consent version keeps the analytics choice and asks about marketing", () => {
  let b = browser({ storage: { c2c_consent: JSON.stringify({ analytics: "granted", version: "1" }) } });
  assert.strictEqual(b.scripts().length, 1, "analytics choice kept (same wording)");
  assert(b.banner(), "asked about marketing");
  assert(!b.dl.some((m) => m && m[1] === "update" && m[2].ad_storage === "granted"), "ads stay denied");
  assert(!b.events().some((m) => m.event === "c2c_marketing_ready"));
  b = browser({ storage: { c2c_consent: JSON.stringify({ analytics: "denied", version: "1" }) } });
  assert.strictEqual(b.scripts().length, 0); assert(b.banner());
});

t("intake page /apply: GTM never loads, even with consent; events stay local", () => {
  ["https://crash2claim.com/apply", "https://crash2claim.com/apply.html", "https://crash2claim.com/apply?test=1"].forEach((u) => {
    const b = browser({ url: u, storage: consent("granted"), page: null });
    assert.strictEqual(b.scripts().length, 0, u);
    assert(!b.banner(), u);
    assert.strictEqual(b.dl.find((m) => "c2c_intake_page" in m).c2c_intake_page, true);
    b.win.C2C_TRACK("application_start", { first_name: "x" });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(b.events()[0])), { event: "application_start", page_path: new URL(u).pathname });
  });
});

t("Free Claim Calculator: an intake page; claim_* events and lead details never reach the dataLayer", () => {
  ["https://crash2claim.com/tools/claim-calculator", "https://www.crash2claim.com/tools/claim-calculator.html", "https://crash2claim.com/tools/claim-calculator/?utm_source=x"].forEach((u) => {
    const b = browser({ url: u, storage: consent("granted"), page: null });
    assert.strictEqual(b.scripts().length, 0, u + ": GTM must not load");
    assert(!b.banner(), u);
    assert.strictEqual(b.dl.find((m) => "c2c_intake_page" in m).c2c_intake_page, true, u);
  });
  // Even on a page where GTM runs, and even with the Claim Calculator's
  // own switch on, claim_* events are not allowlisted.
  const lead = { name: "Jane", email: "jane@example.com", phone: "305-555-0100", fault: "other_driver", treatment: "er", represented: "no", state: "FL", step: 3, step_id: "treatment", reason: "duplicate" };
  for (const cfg of [{}, { forwardClaimEvents: true }]) {
    const b = browser({ storage: consent("granted"), cfg });
    ["claim_calculator_start", "claim_step_completed", "claim_questionnaire_completed", "claim_contact_form_view", "claim_lead_submitted", "claim_lead_accepted", "claim_lead_rejected"].forEach((e) => b.win.C2C_TRACK(e, lead));
    assert.strictEqual(b.events().length, 0, JSON.stringify(cfg));
    assert(!/Jane|example\.com|555|other_driver|treatment|represented/.test(JSON.stringify(b.dl)));
  }
  const A = b0().win.C2C_ANALYTICS;
  assert(!A.events.some((e) => /^claim_/.test(e)), "no claim_* event is allowlisted");
  ["name", "first_name", "last_name", "email", "phone", "address", "zip", "state", "fault", "treatment", "medical_treatment", "injury", "represented", "representation", "attorney", "accident_type", "accident_date", "description", "claim_value", "amount", "step_id", "reason"].forEach((k) =>
    assert(!A.params.includes(k), "sensitive parameter allowlisted: " + k));
});

t("deploy previews and other hosts: no GTM unless GTM Preview is used", () => {
  assert.strictEqual(browser({ url: "https://deploy-preview-14--crash2claim.netlify.app/", storage: consent("granted") }).scripts().length, 0);
  assert.strictEqual(browser({ url: "https://deploy-preview-14--crash2claim.netlify.app/?gtm_debug=x", storage: consent("granted") }).scripts().length, 1);
});

t("disabled in config: nothing loads", () => {
  assert.strictEqual(browser({ storage: consent("granted"), cfg: { enabled: false } }).scripts().length, 0);
});

t("application events: no answers, only accepted new applications count", () => {
  const s = fs.readFileSync(path.join(ROOT, "apply-app.js"), "utf8");
  const calls = [...s.matchAll(/C2C_TRACK\("([a-z_]+)",\s*([^)]*)\)/g)].map((m) => [m[1], m[2].trim()]);
  assert.deepStrictEqual(calls, [["application_start", "{}"], ["application_submit_success", "{}"]]);
  assert(/result\.ok && !STATE\.isDuplicate && !STATE\.usVerificationFailed && !isTestMode/.test(s));
});

t("banner: separate Analytics and Ad measurement (marketing) choices, both unchecked; decline / save / accept all", () => {
  const h = browser().banner().innerHTML;
  assert(/data-consent-type="analytics">/.test(h) && /data-consent-type="marketing">/.test(h), "both unchecked by default");
  assert(/data-consent="denied">Decline all</.test(h) && /data-consent="save">Save choices</.test(h) && /data-consent="granted">Accept all</.test(h));
  assert(/Cookie preferences/.test(h) && /<span>Analytics<\/span>/.test(h) && /<span>Ad measurement<\/span>/.test(h) && /href="\/privacy#cookies"/.test(h), "copy and labels");
  assert(!/Google|Tag Manager|Meta|Pixel|Facebook|Instagram|Marketing/.test(h.replace(/data-consent-type="marketing"/g, "")), "no vendor names or Marketing label in the banner");
  const g = browser({ storage: consent("granted", "granted") });
  assert(!g.banner(), "decided: no banner");
  g.win.C2C_ANALYTICS.openConsent();
  assert(/data-consent-type="analytics" checked/.test(g.banner().innerHTML) && /data-consent-type="marketing" checked/.test(g.banner().innerHTML), "withdrawal: current choices shown");
  const gp = browser({ gpc: true, storage: consent("granted", "granted") });
  gp.win.C2C_ANALYTICS.openConsent();
  assert(/data-consent-type="marketing" disabled/.test(gp.banner().innerHTML), "GPC: marketing cannot be turned on");
});
t("allowlist: only Google tag types and sandboxed templates; blocklist unchanged", () => {
  const b = browser({ storage: consent("granted") });
  assert.deepStrictEqual(Array.from(b.dl.find((m) => m["gtm.allowlist"])["gtm.allowlist"]), ["google", "sandboxedScripts"]);
  assert(!b.dl.some((m) => m["gtm.blocklist"] && m["gtm.blocklist"].includes("googtag")), "analytics accepted: Google tag not blocked");
});
t("marketing accepted: ad consent granted before GTM; c2c_marketing_ready once, after gtm.js", () => {
  const b = browser({ storage: consent("granted", "granted"), page: "story" });
  const i = (pred) => b.dl.findIndex(pred);
  const upd = i((m) => m[1] === "update"), start = i((m) => m.event === "gtm.js"), ready = i((m) => m.event === "c2c_marketing_ready");
  assert.deepStrictEqual(Object.assign({}, b.dl[upd][2]), { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
  assert(upd < start && start < ready, "consent, then gtm.js, then the Pixel trigger");
  assert.strictEqual(b.events().filter((m) => m.event === "c2c_marketing_ready").length, 1);
  assert.deepStrictEqual(Object.keys(b.dl[ready]), ["event"], "the trigger event carries no data");
  assert.strictEqual(b.scripts().length, 1);
});
t("marketing only: GTM loads, Google tag types blocked, no analytics consent", () => {
  const b = browser({ storage: consent("denied", "granted") });
  assert.strictEqual(b.scripts().length, 1);
  const start = b.dl.findIndex((m) => m.event === "gtm.js");
  const bl = b.dl.slice(0, start).filter((m) => m["gtm.blocklist"]).pop()["gtm.blocklist"];
  ["googtag", "gaawc", "gaawe"].concat(SITE.analytics.gtmBlocklist).forEach((x) => assert(bl.includes(x), x));
  assert(!b.dl.some((m) => m && m[1] === "update" && m[2].analytics_storage === "granted"));
  assert(b.events().some((m) => m.event === "c2c_marketing_ready"));
});
t("analytics only, declined marketing, or GPC: no ad consent and no Pixel trigger", () => {
  for (const b of [browser({ storage: consent("granted", "denied") }), browser({ storage: consent("granted", "granted"), gpc: true }), browser({ storage: consent("denied", "denied") })]) {
    assert(!b.dl.some((m) => m && m[1] === "update" && m[2].ad_storage === "granted"));
    assert(!b.events().some((m) => m.event === "c2c_marketing_ready"));
  }
  assert.strictEqual(browser({ storage: consent("denied", "denied") }).scripts().length, 0, "both declined: no GTM");
});
t("intake pages: no GTM and no Pixel trigger even with marketing accepted", () => {
  ["/apply", "/apply?utm_source=facebook", "/tools/claim-calculator", "/legal-options?from=story"].forEach((u) => {
    const b = browser({ url: "https://crash2claim.com" + u, storage: consent("granted", "granted"), page: null });
    assert.strictEqual(b.scripts().length, 0, u);
    assert(!b.events().some((m) => m.event === "c2c_marketing_ready"), u);
    assert(!b.banner(), u);
  });
});
t("Pixel trigger only when the page URL and referrer are clean", () => {
  const ready = (url, referrer) => browser({ url, referrer, storage: consent("granted", "granted"), page: null }).events().some((m) => m.event === "c2c_marketing_ready");
  const fbclid = "IwAR1234567890123456789_abcDEF-xyz" + "9".repeat(80);
  [
    ["https://crash2claim.com/", ""],
    ["https://crash2claim.com/stories/rear-ended-at-a-crosswalk?utm_source=facebook&utm_medium=paid&utm_campaign=recruit_dec&fbclid=" + fbclid, "https://l.facebook.com/"],
    ["https://crash2claim.com/stories?topic=rear-end", "https://crash2claim.com/stories/hydroplaned-into-a-telephone-pole"],
    ["https://crash2claim.com/resources/legal", "https://www.google.com/"],
    ["https://crash2claim.com/?gtm_debug=1734645000000", "https://tagassistant.google.com/"],   // GTM Preview start
    ["https://crash2claim.com/stories", "https://crash2claim.com/?gtm_debug=1734645000000"],   // next page in Preview
  ].forEach(([u, r]) => assert.strictEqual(ready(u, r), true, u + " <- " + r));
  assert.strictEqual(ready("https://crash2claim.com/?gtm_debug=jane%40example.com", ""), false, "gtm_debug: digits only");
  assert.strictEqual(ready("https://crash2claim.com/?gtm_debug=1734645000000&q=neck", ""), false, "other parameters still checked");
  [
    ["https://crash2claim.com/stories?q=my+whiplash+claim", ""],                    // typed search text
    ["https://crash2claim.com/tools/repair-estimator#eyJ2IjozLCJ6aXAiOiIzMzEwMSJ9", ""], // estimator state (ZIP, vehicle)
    ["https://crash2claim.com/?email=jane%40example.com", ""],
    ["https://crash2claim.com/?utm_source=3055551234", ""],
    ["https://crash2claim.com/stories", "https://crash2claim.com/apply?utm_source=facebook"],   // came from an intake page
    ["https://crash2claim.com/", "https://crash2claim.com/legal-options?from=story"],
    ["https://crash2claim.com/", "https://crash2claim.com/tools/claim-calculator"],
    ["https://crash2claim.com/stories/x", "https://crash2claim.com/stories?q=neck+injury"],
  ].forEach(([u, r]) => assert.strictEqual(ready(u, r), false, u + " <- " + r));
});
// Meta ad URL template (attribution.js header): numeric IDs + sub1-sub5.
const META_QS = "utm_source=fb&utm_medium=paid_social&utm_campaign=120212345678901234&utm_content=120212345678905678&utm_term=120212345678909012" +
  "&sub1=120212345678901234&sub2=120212345678909012&sub3=120212345678905678&sub4=Facebook_Mobile_Feed&sub5=fb&fbclid=IwAR_abc-123";
t("Pixel trigger: the Meta URL template is accepted on the landing page and the next page", () => {
  const ready = (url, referrer) => browser({ url, referrer, storage: consent("granted", "granted"), page: null }).events().some((m) => m.event === "c2c_marketing_ready");
  assert.strictEqual(ready("https://crash2claim.com/?" + META_QS, "https://l.facebook.com/"), true, "landing page");
  assert.strictEqual(ready("https://crash2claim.com/stories/rear-ended-at-a-crosswalk?" + META_QS, "http://m.facebook.com/"), true, "story landing page");
  assert.strictEqual(ready("https://crash2claim.com/stories", "https://crash2claim.com/?" + META_QS), true, "next page, template in the referrer");
  ["sub4=Instagram_Stories", "sub5=ig", "sub5=msg", "sub5=an", "sub4=Facebook_Marketplace"].forEach((q) => assert.strictEqual(ready("https://crash2claim.com/?" + q, ""), true, q));
});
t("Meta numeric IDs: only 16-20 digits, only in ID parameters; phone numbers and emails still blocked", () => {
  const ready = (url) => browser({ url, storage: consent("granted", "granted"), page: null }).events().some((m) => m.event === "c2c_marketing_ready");
  [
    "utm_campaign=3055551234",          // 10-digit US phone
    "utm_campaign=13055551234",         // with country code
    "utm_content=%2B13055551234",       // +1...
    "utm_term=305-555-1234",
    "sub1=123456789012345",             // 15 digits: longest possible phone number (E.164)
    "sub2=(305)%20555-1234",
    "sub3=jane%40example.com",
    "sub4=3055551234",                  // placement is never an ID
    "sub5=3055551234",
    "utm_source=1202123456789012345",   // IDs only in the ID parameters
    "utm_campaign=120212345678901234567", // 21 digits
    "sub6=fb",                          // unknown parameter
    "utm_campaign=1202123456789012a4",
  ].forEach((q) => assert.strictEqual(ready("https://crash2claim.com/?" + q), false, q));
  ["utm_campaign=1202123456789012", "utm_campaign=12021234567890123456", "sub3=23851234567890123"].forEach((q) => assert.strictEqual(ready("https://crash2claim.com/?" + q), true, q));
  const c = b0().win.C2C_ANALYTICS;
  assert.strictEqual(c.cleanLocation("https://crash2claim.com/?" + META_QS + "&q=neck"),
    "https://crash2claim.com/?utm_source=fb&utm_medium=paid_social&utm_campaign=120212345678901234&utm_content=120212345678905678&utm_term=120212345678909012",
    "GA4: Meta IDs kept in utm_*, sub* / fbclid / search text removed");
  assert.strictEqual(c.cleanLocation("https://crash2claim.com/?utm_campaign=3055551234"), "https://crash2claim.com/", "phone still removed");
});
t("GA4 page address: a gtag set command carries the cleaned page_location and page_referrer, after the consent default and before GTM", () => {
  const b = browser({ url: "https://crash2claim.com/stories?q=whiplash+lawsuit&" + META_QS, referrer: "https://l.facebook.com/l.php?u=https%3A%2F%2Fcrash2claim.com", storage: consent("granted", "denied") });
  const i = (f) => b.dl.findIndex(f);
  const set = i((m) => m && m[0] === "set");
  assert(set > i((m) => m && m[0] === "consent" && m[1] === "default"), "after consent default");
  assert(set < i((m) => m && m.event === "gtm.js"), "before gtm.js");
  const v = b.dl[set][1];
  assert.strictEqual(v.page_referrer, "https://l.facebook.com/", "referrer reduced to its origin");
  assert(!/q=|whiplash|fbclid|sub\d/.test(v.page_location), v.page_location);
  assert(/utm_campaign=120212345678901234/.test(v.page_location));
  // refreshed before an event when the address changed (e.g. a search updates it)
  b.win.location.href = "https://crash2claim.com/stories?topic=rear-end&q=my+name";
  b.win.C2C_TRACK("category_filter_select", { topic: "rear-end" });
  const sets = b.dl.filter((m) => m && m[0] === "set");
  assert.strictEqual(sets.length, 2);
  assert.strictEqual(sets[1][1].page_location, "https://crash2claim.com/stories");
  b.win.C2C_TRACK("category_filter_select", { topic: "rear-end" });
  assert.strictEqual(b.dl.filter((m) => m && m[0] === "set").length, 2, "not repeated when unchanged");
});

t("GTM container export: GA4 ID, consent, intake exclusion, only allowlisted parameters", () => {
  const { container, allowlist } = require("../tools/make-gtm-container.js");
  const saved = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/analytics/gtm-container.json"), "utf8"));
  assert.deepStrictEqual(saved, container(), "docs/analytics/gtm-container.json is out of date: node tools/make-gtm-container.js");
  const cv = saved.containerVersion;
  assert.strictEqual(cv.container.publicId, "GTM-KKBLNW5L");
  const A = allowlist();
  for (const tag of cv.tag) {
    assert.strictEqual(tag.consentSettings.consentStatus, "NEEDED");
    const ids = tag.parameter.filter((p) => p.key === "tagId" || p.key === "measurementIdOverride").map((p) => p.value);
    assert.deepStrictEqual(ids, ["G-WN35YGRGPP"]);
    const rows = tag.parameter.filter((p) => p.type === "LIST").flatMap((l) => l.list.map((r) => r.map[0].value));
    rows.forEach((r) => assert(A.params.includes(r) || ["send_page_view", "page_location", "page_referrer", "allow_google_signals", "allow_ad_personalization_signals"].includes(r), r));
  }
  // Data Layer Variables: GTM's copyFromDataLayer() throws unless the
  // version is a number, so it must be INTEGER (TEMPLATE "2" made every
  // variable fail with "unknown error during execution").
  cv.variable.filter((v) => v.type === "v").forEach((v) => {
    const ver = v.parameter.find((p) => p.key === "dataLayerVersion");
    assert.deepStrictEqual([ver.type, ver.value], ["INTEGER", "2"], v.name);
    assert.strictEqual(v.parameter.find((p) => p.key === "name").type, "TEMPLATE", v.name);
  });
  assert(cv.builtInVariable.some((b) => b.type === "PAGE_PATH"), "Page Path enabled");
  // Intake exclusion fails closed: a variable that can't be read must not
  // let a tag fire on /apply.
  cv.trigger.forEach((tr) => {
    const f = tr.filter.map((c) => [c.type, c.parameter.map((p) => p.value).join(" ")]);
    assert(f.some(([t, v]) => t === "EQUALS" && v === "{{C2C DLV - c2c_intake_page}} false"), tr.name + ": intake flag");
    assert(f.some(([t, v]) => t === "MATCH_REGEX" && v === "{{C2C DLV - c2c_page_location}} ^https?://"), tr.name + ": needs a cleaned page_location");
    const neg = tr.filter.find((c) => c.parameter.some((p) => p.value === "{{Page Path}}"));
    assert(neg && neg.parameter.some((p) => p.key === "negate" && p.value === "true"), tr.name + ": Page Path not intake");
    const re = new RegExp(neg.parameter.find((p) => p.key === "arg1").value);
    ["/apply", "/apply.html", "/apply/", "/tools/claim-calculator", "/tools/claim-calculator.html", "/tools/claim-calculator/"].forEach((x) => assert(re.test(x), x));
    ["/", "/stories", "/applying", "/tools/repair-estimator", "/tools/claim-calculators"].forEach((x) => assert(!re.test(x), x));
  });
  const google = cv.tag.find((x) => x.type === "googtag");
  const cfg = Object.fromEntries(google.parameter.find((p) => p.key === "configSettingsTable").list.map((r) => [r.map[0].value, r.map[1].value]));
  assert.strictEqual(cfg.page_location, "{{C2C DLV - c2c_page_location}}");
  assert.strictEqual(cfg.allow_google_signals, "false");
});

console.log(`\n${n} tests passed`);
