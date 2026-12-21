// Run: node tests/attribution.test.js
// Paid-traffic attribution: attribution.js on every page, Meta sub IDs,
// one set per ad click, first-party session ID, and the join keys on
// funnel events and both lead records. No network.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const ATTR_SRC = read("attribution.js");
let n = 0;
const cases = [];
const t = (name, fn) => cases.push([name, fn]);

// A minimal browser tab: one sessionStorage shared across "page loads".
function tab() {
  const store = {};
  const ss = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  return {
    store,
    load(url, opts) {
      const u = new URL(url);
      const win = { location: { search: u.search, pathname: u.pathname, href: u.href } };
      const ctx = { window: win, sessionStorage: (opts && opts.noStorage) ? { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } : ss, URLSearchParams, crypto: require("crypto").webcrypto };
      vm.runInNewContext(ATTR_SRC, ctx);
      if (opts && opts.twice) vm.runInNewContext(ATTR_SRC, ctx);
      return ctx;
    },
  };
}
const META = "utm_source=fb&utm_medium=paid_social&utm_campaign=120212345678901234&utm_content=120212345678905678&utm_term=120212345678909012" +
  "&sub1=120212345678901234&sub2=120212345678909012&sub3=120212345678905678&sub4=Facebook_Mobile_Feed&sub5=fb&fbclid=IwAR_abc";

// ---------------------------------------------------------------
t("every page loads attribution.js exactly once, after the site config and before any script that reads it", () => {
  const pages = ["index.html", "stories.html", "contact.html", "privacy.html", "terms.html", "apply.html", "legal-options.html",
    "resources/legal.html", "resources/auto-insurance.html", "tools/repair-estimator.html", "tools/claim-calculator.html"]
    .concat(fs.readdirSync(path.join(ROOT, "story-pages")).map((f) => "story-pages/" + f));
  for (const f of pages) {
    const html = read(f);
    const at = html.indexOf("/attribution.js?");
    assert.strictEqual((html.match(/\/attribution\.js\?/g) || []).length, 1, f + ": attribution.js once");
    assert(at > html.indexOf("/site.config.js?"), f + ": after site.config.js");
    ["/legal-call.js?", "/claim/app.js?", "/apply-app.js?", "/apply-payload.js?", "/estimator/app.js?"].forEach((s) => {
      const i = html.indexOf(s);
      assert(i === -1 || i > at, f + ": " + s + " after attribution.js");
    });
  }
  assert(/attribution\.js\?v=\$\{V\}/.test(read("tools/build.js")), "in the shared script block");
});

t("Meta ad URL: every utm_*, sub1-sub5 and fbclid kept, with the entry page, through internal navigation and refresh", () => {
  const b = tab();
  b.load("https://crash2claim.com/stories/rear-ended-at-a-crosswalk?" + META);
  b.load("https://crash2claim.com/stories");                // internal navigation
  b.load("https://crash2claim.com/apply");                  // a funnel
  const ctx = b.load("https://crash2claim.com/apply");      // refresh
  const a = ctx.getAttribution();
  const want = Object.fromEntries(new URLSearchParams(META));
  Object.keys(want).forEach((k) => assert.strictEqual(a[k], want[k], k));
  assert.strictEqual(a.landing_page, "/stories/rear-ended-at-a-crosswalk");
});

t("a new ad click replaces the whole set (no mixing of two clicks' IDs); a URL without campaign keys changes nothing", () => {
  const b = tab();
  b.load("https://crash2claim.com/?" + META);
  b.load("https://crash2claim.com/tools/claim-calculator?utm_source=google&utm_medium=cpc&gclid=Cj0x");
  const a = b.load("https://crash2claim.com/tools/claim-calculator?from=claim&state=AZ&preview=x").getAttribution();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), { utm_source: "google", utm_medium: "cpc", gclid: "Cj0x", landing_page: "/tools/claim-calculator" });
});

t("values: emails never stored; long values capped; control characters removed", () => {
  const a = tab().load("https://crash2claim.com/?utm_source=fb&utm_term=jane%40example.com&sub4=" + "x".repeat(500) + "&sub5=f%0Ab").getAttribution();
  assert.strictEqual(a.utm_term, undefined);
  assert.strictEqual(a.sub4.length, 200);
  assert.strictEqual(a.sub5, "fb");
});

t("session ID: a UUID v4, the same for the whole tab, new for a new tab; safe if the file loads twice", () => {
  const b = tab();
  const s1 = b.load("https://crash2claim.com/?" + META).getSessionId();
  const s2 = b.load("https://crash2claim.com/apply", { twice: true }).getSessionId();
  assert.match(s1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.strictEqual(s1, s2);
  assert.notStrictEqual(tab().load("https://crash2claim.com/").getSessionId(), s1);
  const blocked = tab().load("https://crash2claim.com/?utm_source=fb", { noStorage: true });
  assert.strictEqual(blocked.getAttribution().utm_source, "fb", "works for the page without storage");
  assert.strictEqual(blocked.getSessionId(), blocked.getSessionId(), "stable within the page");
});

t("session ID and attribution are never sent to Google or Meta (not in analytics.js)", () => {
  const an = read("analytics.js");
  assert(!/getSessionId|c2c_session_id|getAttribution|c2c_attribution/.test(an));
});

// ---------------- funnel events ----------------
const funnel = require("../netlify/functions/funnel-event.js");
const legalRecords = require("../netlify/functions/_legal/records.js");
const H = { host: "crash2claim.com" };
const SID = "3b241101-e2bb-4255-8caf-4136c566a962";

t("funnel events: evaluator and story page views, starts, steps and completion are accepted", () => {
  ["evaluator_page_viewed", "evaluator_started", "evaluator_step_completed", "evaluator_completed", "evaluator_submit_result", "story_page_viewed", "story_step_completed"]
    .forEach((e) => assert(funnel.buildRecord({ event: e }, H).record, e));
  const r = funnel.buildRecord({ event: "evaluator_step_completed", step: 9, step_id: "injured", session_id: SID }, H).record;
  assert.strictEqual(r.step, "9"); assert.strictEqual(r.step_id, "injured"); assert.strictEqual(r.session_id, SID);
});

t("funnel events: step fields carry IDs only, never answers, tier or qualification", () => {
  const r = funnel.buildRecord({
    event: "evaluator_step_completed", step: 9, step_id: "yes", answer: "yes", injured: "yes", tier: 1, qualified: true,
    potential_legal_candidate: "Yes", result: "accepted", session_id: SID,
  }, H).record;
  assert.strictEqual(r.step_id, "", "an answer is not a step ID");
  assert.strictEqual(r.result, "", "result only on evaluator_submit_result");
  const json = JSON.stringify(r);
  ["tier", "qualified", "candidate", "answer", "injured"].forEach((s) => assert(!json.includes(s), s));
  assert.strictEqual(funnel.buildRecord({ event: "evaluator_step_completed", step: 99 }, H).record.step, "");
  assert.strictEqual(funnel.buildRecord({ event: "evaluator_step_completed", step: "3" }, H).record.step, "");
  assert.strictEqual(funnel.buildRecord({ event: "evaluator_submit_result", result: "accepted" }, H).record.result, "accepted");
  assert.strictEqual(funnel.buildRecord({ event: "evaluator_submit_result", result: "Sam Rivera" }, H).record.result, "");
  assert(!legalRecords.COLUMNS.some((c) => /tier|qualif|candidate|injur|treat|attorney|answer/.test(c)), "no such column");
});

t("funnel events: one lead ID format per funnel, both accepted; session and click IDs must be UUIDs", () => {
  const rec = (o) => funnel.buildRecord(Object.assign({ event: "legal_call_initiated" }, o), H).record;
  assert.strictEqual(rec({ applicant_id: "C2C-MVA-1A2B3C4D-5E6F7A8B" }).applicant_id, "C2C-MVA-1A2B3C4D-5E6F7A8B");
  assert.strictEqual(rec({ applicant_id: "APP-mbx1-abc123" }).applicant_id, "APP-mbx1-abc123");
  assert.strictEqual(rec({ applicant_id: "C2C-MVA-sam" }).applicant_id, "");
  assert.strictEqual(rec({ session_id: "sam@example.com" }).session_id, "");
  assert.strictEqual(rec({ click_id: SID }).click_id, SID);
  assert.strictEqual(funnel.buildRecord({ event: "legal_offer_displayed", click_id: SID }, H).record.click_id, "", "click_id only on a call tap");
});

t("funnel events: Meta sub IDs and the entry page are kept; emails and URLs are not", () => {
  const a = Object.fromEntries(new URLSearchParams(META));
  const r = funnel.buildRecord({ event: "legal_call_initiated", attribution: Object.assign({}, a, { landing_page: "/stories/x" }), session_id: SID }, H).record;
  ["utm_campaign", "utm_content", "utm_term", "sub1", "sub2", "sub3", "sub4", "sub5", "fbclid"].forEach((k) => assert.strictEqual(r[k], a[k], k));
  assert.strictEqual(r.landing_page, "/stories/x");
  const bad = funnel.buildRecord({ event: "legal_call_initiated", attribution: { sub4: "a@b.co", landing_page: "https://x.example/?q=1" } }, H).record;
  assert.strictEqual(bad.sub4, ""); assert.strictEqual(bad.landing_page, "");
});

t("funnel-events Sheet: new columns appended at the end only; step events can go to their own Sheet", () => {
  const OLD = ["received_at", "event", "test", "demo", "host", "page", "source", "applicant_id", "campaign_id", "advertiser_id",
    "consent_version", "consent_text", "consent_recipient", "consent_at", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
    "subid", "subid2", "gclid", "fbclid", "msclkid", "ttclid", "referrer_host"];
  assert.deepStrictEqual(legalRecords.COLUMNS.slice(0, OLD.length), OLD, "existing columns unchanged");
  const rec = funnel.buildRecord({ event: "legal_call_initiated", click_id: SID, session_id: SID }, H).record;
  assert.deepStrictEqual(Object.keys(rec).filter((k) => !legalRecords.COLUMNS.includes(k)), [], "every field has a column");
  const shared = { FUNNEL_EVENTS_SHEET_ID: "MAIN", GOOGLE_SERVICE_ACCOUNT_EMAIL: "leads@x", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "k" };
  const steps = Object.assign({}, shared, { FUNNEL_STEPS_SHEET_ID: "STEPS", FUNNEL_STEPS_SERVICE_ACCOUNT_EMAIL: "steps@x", FUNNEL_STEPS_SERVICE_ACCOUNT_PRIVATE_KEY: "k2" });
  // Step events: own Sheet AND own service account, never the shared (lead) account's quota.
  assert.strictEqual(legalRecords.sheetIdFor(steps, "evaluator_step_completed"), "STEPS");
  assert.strictEqual(legalRecords.target(steps, "story_page_viewed").email, "steps@x");
  assert.strictEqual(legalRecords.enabled(shared, "evaluator_started"), false, "no steps account: function log only");
  assert.strictEqual(legalRecords.enabled(Object.assign({}, shared, { FUNNEL_STEPS_SHEET_ID: "STEPS" }), "evaluator_started"), false, "steps Sheet without its own account: log only");
  // Existing events: unchanged Sheet and account.
  assert.strictEqual(legalRecords.sheetIdFor(steps, "legal_call_initiated"), "MAIN");
  assert.strictEqual(legalRecords.target(steps, "story_application_completed").email, "leads@x");
  assert.strictEqual(legalRecords.enabled({}, "legal_consent_captured"), false);
});

t("funnel-events Sheet: after the first write, each event costs one Sheets request (the append)", async () => {
    const realFetch = global.fetch; const calls = [];
    const crypto = require("crypto");
    const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 1024 });
    const env = { FUNNEL_EVENTS_SHEET_ID: "MAINX", GOOGLE_SERVICE_ACCOUNT_EMAIL: "leads@x", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }) };
    global.fetch = async (url, opts) => {
      calls.push(String(url));
      const j = (o) => ({ ok: true, status: 200, json: async () => o });
      if (/oauth2/.test(url)) return j({ access_token: "T" });
      if (/fields=/.test(url)) return j({ sheets: [{ properties: { title: "Events" } }] });
      if (/!1%3A1|!1:1/.test(decodeURIComponent(url)) && !(opts && opts.method)) return j({ values: [legalRecords.COLUMNS] });
      return j({});
    };
    try {
      legalRecords._sheetCache.clear();
      await legalRecords.append(env, { event: "legal_call_initiated" });
      const sheetsCalls = () => calls.filter((u) => /sheets\.googleapis/.test(u)).length;
      assert.strictEqual(sheetsCalls(), 3, "first write: meta + header + append");
      await legalRecords.append(env, { event: "legal_offer_displayed" });
      assert.strictEqual(sheetsCalls(), 4, "second write: append only");
      calls.length = 0;
      await legalRecords.append(env, { event: "evaluator_step_completed" });
      assert.strictEqual(calls.length, 0, "step event without its own account: no Sheets request at all");
    } finally { global.fetch = realFetch; }
});

t("first-party measurement follows the visitor's privacy choices (Decline / GPC); leads, consent and calls do not depend on it", () => {
  const run = (consent, gpc) => {
    const ls = { getItem: (k) => (k === "c2c_consent" && consent ? JSON.stringify(consent) : null) };
    const ctx = { window: { location: { search: "", pathname: "/", href: "https://crash2claim.com/" } }, sessionStorage: { getItem: () => null, setItem() {} },
      localStorage: ls, navigator: { globalPrivacyControl: gpc }, URLSearchParams, crypto: require("crypto").webcrypto };
    vm.runInNewContext(ATTR_SRC, ctx);
    return ctx.measurementAllowed();
  };
  assert.strictEqual(run(null, false), true, "no choice, no GPC");
  assert.strictEqual(run(null, true), false, "GPC, no choice");
  assert.strictEqual(run({ analytics: "denied", marketing: "denied", version: "2" }, false), false, "Decline");
  assert.strictEqual(run({ analytics: "granted", marketing: "denied", version: "2" }, true), true, "GPC but analytics explicitly allowed (policy: off unless you allow it)");
  const ev = read("claim/app.js");
  ["evaluator_page_viewed", "evaluator_started", "evaluator_step_completed", "evaluator_completed", "evaluator_submit_result"].forEach((e) => {
    assert(!new RegExp('legalEvent\\("' + e + '"').test(ev), e + " goes through the privacy check");
    assert(new RegExp('stepEvent\\("' + e + '"').test(ev), e);
  });
  assert(/legalEvent\("legal_consent_captured"|"legal_consent_captured"/.test(ev + read("legal-call.js")), "consent records unchanged");
  const ap = read("apply-app.js");
  assert(/stepEvent\("story_page_viewed"\)/.test(ap) && /stepEvent\("story_step_completed"/.test(ap));
  assert(/sendEvent\("story_application_started"|sendEvent\("story_application_completed"/.test(ap), "existing story events unchanged");
});

t("legal-call.js: every first-party event carries the session ID; a call tap carries a click ID; call tags are IDs only", () => {
  const src = read("legal-call.js");
  assert(/session_id: sessionId\(\)/.test(src));
  assert(/"legal_call_initiated", \{ campaign_id: c\.id, demo: !!c\.demo, click_id: uuid\(\) \}/.test(src));
  const fn = src.slice(src.indexOf("var CALL_TAG_KEYS"), src.indexOf("function sendEvent"));
  assert(!/answers|firstName|phone:|email|state|injur|treat|attorney/.test(fn), "no answers or contact details in call tags");
  assert(/function resolveNumber\(campaign, tags\)[\s\S]{0,200}campaign\.phone\.tel/.test(src), "static number still used (Retreaver not connected)");
  const ev = read("claim/app.js");
  ["evaluator_page_viewed", "evaluator_started", "evaluator_step_completed", "evaluator_completed", "evaluator_submit_result"].forEach((e) => assert(ev.includes('"' + e + '"'), e));
  assert(/legal_call_initiated", \{ campaign_id: cp\.id, demo: !!cp\.demo, click_id:/.test(ev));
  assert(/"legal_offer_selected", \{ campaign_id: cp\.id/.test(ev), "evaluator records the attorney connection selection");
  assert(/sessionId: sessionId\(\)/.test(ev));
  const ap = read("apply-app.js");
  assert(/"story_step_completed", \{ step: STATE\.step, step_id: done \}/.test(ap) && /stepEvent\("story_page_viewed"\)/.test(ap));
});

// ---------------- Share Your Story record ----------------
const story = require("../netlify/functions/submit-story-application.js");
t("Story Sheet: sub1-sub5, entry page and session ID appended at the end and cleaned", () => {
  const C = story.COLUMNS;
  assert.deepStrictEqual(C.slice(-7), ["sub1", "sub2", "sub3", "sub4", "sub5", "landing_page", "session_id"]);
  assert.strictEqual(C.indexOf("commercial_eligibility"), C.length - 8, "earlier columns unmoved");
  const row = story.buildRow({ sub1: "120212345678901234", sub4: "Facebook_Mobile_Feed", sub5: "x@y.com", landing_page: "/stories/x", session_id: SID.toUpperCase() }, "SRV", new Date().toISOString());
  const v = (k) => row[C.indexOf(k)];
  assert.strictEqual(v("sub1"), "120212345678901234"); assert.strictEqual(v("sub4"), "Facebook_Mobile_Feed");
  assert.strictEqual(v("sub5"), ""); assert.strictEqual(v("landing_page"), "/stories/x"); assert.strictEqual(v("session_id"), SID);
  const bad = story.buildRow({ landing_page: "https://evil.example/", session_id: "123" }, "SRV", new Date().toISOString());
  assert.strictEqual(bad[C.indexOf("landing_page")], ""); assert.strictEqual(bad[C.indexOf("session_id")], "");
  const pay = read("apply-payload.js");
  ["sub1", "sub2", "sub3", "sub4", "sub5", "landing_page", "session_id"].forEach((k) => assert(new RegExp("\\b" + k + ":").test(pay), k));
});

(async () => {
  let failed = 0;
  for (const [name, fn] of cases) {
    try { await fn(); n++; console.log("ok -", name); } catch (e) { failed++; console.log("FAIL -", name, "\n ", e.message); }
  }
  console.log(`\n${n}/${cases.length} passed`);
  if (failed) process.exit(1);
})();
