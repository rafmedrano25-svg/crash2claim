/* Tests for the Claim Calculator server side (claim-submit, _claim/engine,
 * _claim/delivery, claim/consent). Run: node tests/claim-calculator.test.js
 * No network: fetch and the records store are replaced, and all contact
 * data is synthetic. */
"use strict";
const assert = require("assert");
const crypto = require("crypto");
const CLAIM = require("../claim/claim.config.js");
const CONSENT = require("../claim/consent.js");
const CAMPAIGNS = require("../netlify/functions/_claim/campaigns.js");
const engine = require("../netlify/functions/_claim/engine.js");
const delivery = require("../netlify/functions/_claim/delivery.js");
const records = require("../netlify/functions/_claim/records.js");
const storeMod = require("../netlify/functions/_claim/store.js");
const submit = require("../netlify/functions/claim-submit.js");

const cases = [];
function test(name, f) { cases.push([name, f]); }

const PREVIEW = { origin: "https://deploy-preview-14--crash2claim.netlify.app", host: "deploy-preview-14--crash2claim.netlify.app" };
const PROD = { origin: "https://crash2claim.com", host: "crash2claim.com" };
let ipN = 0;
let HOST = PREVIEW; // collecting() switches to PROD: only crash2claim.com stores
function ev(body, headers) {
  ipN++;
  return { httpMethod: "POST", headers: Object.assign({}, HOST, { "x-nf-client-connection-ip": "198.51.100." + (ipN % 250), "user-agent": "test" }, headers || {}), body: JSON.stringify(body) };
}
const Q = require("../questionnaire.js");
const ANSWERS = {
  accidentType: "car", dob: "1990-04-12", state: "FL", accidentAge: "3_6m", claimStatus: "ongoing", circumstance: "rear_end",
  fault: "other_party", injured: "yes", treatment: "yes_immediate", attorney: "looking",
};
let n = 0;
function uuid() { n++; return "00000000-0000-4000-8000-" + String(n).padStart(12, "0"); }
function body(over) {
  const id = uuid();
  return Object.assign({
    submissionId: id, answers: Object.assign({}, ANSWERS),
    contact: { firstName: "Testy", lastName: "Synthetic", phone: "305555" + String(1000 + n).slice(-4), email: "synthetic@example.com" },
    consent: { agreed: true, version: CONSENT.current, text: CONSENT.text(CONSENT.current), checkedAt: new Date().toISOString() },
    pageUrl: "https://deploy-preview-14--crash2claim.netlify.app/tools/claim-calculator?utm_source=test",
    attribution: { utm_source: "test", sub1: "abc", evil: "dropped" }, elapsedMs: 20000,
  }, over || {});
}
const parse = (r) => JSON.parse(r.body);
let fetchCalls = 0;
submit._test.setFetch(async () => { fetchCalls++; throw new Error("network must not be used"); });
let rows = [];
submit._test.setAppend(async (env, row) => { rows.push(row); });
// The sheet duplicate lookup reads the same fake rows.
submit._test.setLookup(async (env, leadId, phone, days) => records.findIn(rows.map((r) => records.COLUMNS.map((c) => r[c])), leadId, phone, days));

// What production collection needs: the switch, the sheet and the
// service account (the shipped consent version is approved), on
// crash2claim.com.
const COLLECT_ENV = { CLAIM_INQUIRY_COLLECTION: "enabled", CLAIM_LEADS_SHEET_ID: "x", GOOGLE_SERVICE_ACCOUNT_EMAIL: "x", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "x" };
async function collecting(f) {
  submit._test.setEnv(COLLECT_ENV); HOST = PROD;
  try { await f(); } finally { submit._test.setEnv(null); HOST = PREVIEW; }
}

function liveCampaign(over) {
  return Object.assign({
    id: "t-live", active: true, demo: false, priority: 5, deliveryApproved: true,
    advertiser: { id: "t-adv", name: "Test Firm LLP", privacyUrl: "https://example.com/privacy" },
    campaignId: "CMP-1", sourceId: "c2c", subId: "cc",
    rules: {}, caps: {}, delivery: { method: "http_post", url: "https://advertiser.example/leads", auth: { type: "bearer", tokenEnv: "T_TOKEN" },
      fieldMap: { "c.first": "contact.firstName" }, response: { acceptPath: "status", acceptValues: ["ok"], leadIdPath: "id", reasonPath: "reason" } },
  }, over || {});
}

// ---------------- config ----------------
test("flow order: the shared questionnaire (same as Share Your Story), name sent as contact", () => {
  assert.deepStrictEqual(CLAIM.questions.map((q) => q.id), ["accidentType", "dob", "state", "accidentAge", "claimStatus", "circumstance", "fault", "injured", "treatment", "attorney"]);
  assert.deepStrictEqual(Q.CORE.map((q) => q.id), ["accidentType", "name"].concat(CLAIM.questions.map((q) => q.id).slice(1)));
  assert.strictEqual(CLAIM.question("state").title, "What state did the accident happen in?");
  assert.strictEqual(CLAIM.optionValues("state").length, 52, "50 states, DC and Puerto Rico");
});
test("consent: v4 (Claim Check request) is current; no calls/texts wording; older versions keep their disclosures", () => {
  assert.strictEqual(CONSENT.current, "claim-consent-v4");
  const v4 = CONSENT.get("claim-consent-v4");
  assert.strictEqual(v4.text, "I want to submit my Claim Check request. I understand that Crash2Claim is not a law firm, doesn\u2019t provide legal advice and can\u2019t guarantee representation or compensation, and that submitting doesn\u2019t create an attorney-client relationship.");
  assert.ok(!/call|text messag|SMS|STOP|HELP|rates|frequency|carrier|autodial|prerecorded|independent legal professional/i.test(v4.text), "v4 must not mention outbound calls, SMS or an independent legal professional");
  assert.deepStrictEqual([v4.covers.calls, v4.covers.texts, v4.covers.automatedTechnology, v4.covers.shareWithThirdParties], [false, false, false, false]);
  assert.strictEqual(v4.scope, "claim_check_request");
  assert.strictEqual(CONSENT.get("claim-consent-v3").scope, "attorney_connection_service", "v3 kept for old records");
  assert.strictEqual(CONSENT.text("claim-consent-v2"), CONSENT.text("claim-consent-v2-draft"), "v2 wording = the reviewed draft");
  Object.entries(CONSENT.versions).forEach(([k, v]) => {
    assert.strictEqual(v.approved, ["claim-consent-v4", "claim-consent-v3", "claim-consent-v2"].indexOf(k) !== -1, k);
    assert.strictEqual(v.covers.shareWithThirdParties, false);
    if (k !== "claim-consent-v3" && k !== "claim-consent-v4") assert.ok(/from Crash2Claim/.test(v.text) && /Reply STOP/.test(v.text) && /not a condition of purchase/.test(v.text) && /data rates/.test(v.text), k);
  });
});
test("shipped campaigns: only the demo is active, nothing approved, no credential values", () => {
  assert.ok(CAMPAIGNS.campaigns.filter((c) => c.active).every((c) => c.demo));
  assert.ok(CAMPAIGNS.campaigns.every((c) => c.deliveryApproved !== true));
  (function walk(o, path) {
    Object.keys(o || {}).forEach((k) => {
      const v = o[k];
      if (v && typeof v === "object") return walk(v, path + "." + k);
      if (/token|secret|password|api_?key|authorization/i.test(k) && !/Env$/.test(k)) assert.fail("credential field: " + path + "." + k);
    });
  })(CAMPAIGNS, "campaigns");
});

// ---------------- engine ----------------
test("validateAnswers accepts configured options only", () => {
  assert.ok(!engine.validateAnswers(ANSWERS).error);
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { state: "ZZ" })).error, "invalid_state");
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { fault: "maybe" })).error, "invalid_fault");
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { dob: "2015-01-01" })).error, "invalid_dob", "under 18");
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { dob: "1990-02-30" })).error, "invalid_dob");
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { circumstanceDetails: "x" })).answers.circumstanceDetails, "", "details only with Other");
  assert.strictEqual(engine.validateAnswers(Object.assign({}, ANSWERS, { circumstance: "other", circumstanceDetails: " Parked " })).answers.circumstanceDetails, "Parked");
});
test("rules: states, exclusions, answer lists, caps, inactive, demo gating, priority", () => {
  const c = liveCampaign({ rules: { states: ["FL"], attorney: ["looking", "not_searching"], minAge: 18 }, caps: { daily: 2, monthly: 10 } });
  assert.deepStrictEqual(engine.reasons(c, ANSWERS, {}), []);
  assert.deepStrictEqual(engine.reasons(c, Object.assign({}, ANSWERS, { state: "TX" }), {}), ["state"]);
  assert.ok(engine.reasons(c, Object.assign({}, ANSWERS, { attorney: "represented" }), {}).includes("attorney"));
  assert.ok(engine.reasons(c, Object.assign({}, ANSWERS, { dob: "" }), {}).includes("age"));
  assert.deepStrictEqual(engine.reasons(liveCampaign({ rules: { excludeStates: ["FL"] } }), ANSWERS, {}), ["state_excluded"]);
  assert.ok(engine.reasons(c, ANSWERS, { counts: () => ({ day: 2, month: 2 }) }).includes("daily_cap"));
  assert.ok(engine.reasons(c, ANSWERS, { counts: () => ({ day: 0, month: 10 }) }).includes("monthly_cap"));
  assert.deepStrictEqual(engine.reasons(liveCampaign({ active: false }), ANSWERS, {}), ["inactive"]);
  assert.ok(engine.reasons(liveCampaign({ demo: true }), ANSWERS, { allowDemo: false }).includes("demo_not_allowed"));
  const list = [liveCampaign({ id: "a", priority: 1 }), liveCampaign({ id: "b", priority: 9 }), liveCampaign({ id: "c", priority: 9 })];
  assert.deepStrictEqual(engine.eligible(list, ANSWERS, {}).map((x) => x.id), ["b", "c", "a"]);
});

// ---------------- submit: collection off (as shipped) ----------------
test("preview, collection off: accepted as a dry run, nothing stored or sent", async () => {
  const r0 = rows.length, f0 = fetchCalls;
  const r = await submit.handler(ev(body()));
  const d = parse(r);
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(d.status, "accepted"); assert.strictEqual(d.dryRun, true);
  assert.ok(/^C2C-MVA-[0-9A-F]{8}-[0-9A-F]{8}$/.test(d.leadId));
  assert.strictEqual(rows.length, r0); assert.strictEqual(fetchCalls, f0);
});
test("production, collection off: 503 collection_disabled (never a false 'received')", async () => {
  const r = await submit.handler(ev(body(), PROD));
  assert.strictEqual(r.statusCode, 503); assert.strictEqual(parse(r).status, "collection_disabled");
});
test("not blocked when no advertiser matches (e.g. already represented)", async () => {
  const d = parse(await submit.handler(ev(body({ answers: Object.assign({}, ANSWERS, { attorney: "represented" }) }))));
  assert.strictEqual(d.status, "accepted");
});
test("collection gates: production host, switch, approved consent and records sheet all required", () => {
  const g = submit._test.collectionGates;
  assert.deepStrictEqual(g({}, "claim-consent-v2-draft", "deploy-preview-14--crash2claim.netlify.app"), ["not_production_host", "collection_switch_off", "consent_not_approved", "inquiry_records_not_configured"]);
  assert.deepStrictEqual(g(COLLECT_ENV, CONSENT.current, "crash2claim.com"), []);
  assert.deepStrictEqual(g(COLLECT_ENV, CONSENT.current, "www.crash2claim.com"), []);
  assert.deepStrictEqual(g(COLLECT_ENV, CONSENT.current, "deploy-preview-14--crash2claim.netlify.app"), ["not_production_host"], "previews never store, even with the site's env vars");
  assert.deepStrictEqual(g({}, CONSENT.current, "crash2claim.com"), ["collection_switch_off", "inquiry_records_not_configured"]);
});
test("preview with production env vars: still a dry run", async () => {
  submit._test.setEnv(COLLECT_ENV);
  try {
    const r0 = rows.length;
    const d = parse(await submit.handler(ev(body())));
    assert.strictEqual(d.dryRun, true); assert.strictEqual(rows.length, r0);
  } finally { submit._test.setEnv(null); }
});

// ---------------- submit: validation and abuse ----------------
test("contact: phone and email required and valid; names required", async () => {
  const bad = [[{ phone: "123" }, "invalid_phone"], [{ phone: "1234567890" }, "invalid_phone"], [{ email: "" }, "invalid_email"], [{ email: "nope" }, "invalid_email"], [{ firstName: "" }, "invalid_first_name"], [{ lastName: "<b>" }, "invalid_last_name"]];
  for (const [over, err] of bad) {
    const b = body(); Object.assign(b.contact, over);
    assert.strictEqual(parse(await submit.handler(ev(b))).error, err);
  }
});
test("consent must be agreed, the current version and the exact text", async () => {
  const b = body();
  for (const consent of [Object.assign({}, b.consent, { agreed: false }), Object.assign({}, b.consent, { version: "claim-consent-v2-automated-draft", text: CONSENT.text("claim-consent-v2-automated-draft") }), Object.assign({}, b.consent, { text: b.consent.text + " " })]) {
    const r = await submit.handler(ev(body({ consent })));
    assert.strictEqual(r.statusCode, 400); assert.strictEqual(parse(r).error, "consent_required");
  }
});
test("honeypot and too-fast submissions get a fake success", async () => {
  for (const over of [{ company: "Acme" }, { elapsedMs: 900 }]) {
    const d = parse(await submit.handler(ev(body(over))));
    assert.strictEqual(d.status, "accepted"); assert.strictEqual(d.leadId, "");
  }
});
test("rejects foreign origin, GET and bad answers", async () => {
  assert.strictEqual((await submit.handler(ev(body(), { origin: "https://evil.example" }))).statusCode, 403);
  assert.strictEqual((await submit.handler({ httpMethod: "GET", headers: PREVIEW })).statusCode, 405);
  assert.strictEqual((await submit.handler(ev(body({ answers: { state: "FL" } })))).statusCode, 400);
});
test("rate limited after 5 per 10 minutes per IP", async () => {
  const ip = { "x-nf-client-connection-ip": "203.0.113.77" };
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await submit.handler(ev(body(), ip))).statusCode);
  assert.ok(codes.slice(0, 5).every((c) => c !== 429)); assert.strictEqual(codes[6], 429);
});

// ---------------- submit: collection on (test-only approval) ----------------
test("collecting: ONE record holds answers, contact and consent evidence", () => collecting(async () => {
  rows = [];
  const b = body();
  const d = parse(await submit.handler(ev(b)));
  assert.strictEqual(d.status, "accepted"); assert.strictEqual(d.dryRun, false);
  assert.strictEqual(rows.length, 1);
  const row = rows[0];
  assert.deepStrictEqual(Object.keys(row).filter((k) => !records.COLUMNS.includes(k)), [], "row has a column the sheet doesn't");
  assert.strictEqual(row.first_name, "Testy"); assert.strictEqual(row.last_name, "Synthetic");
  assert.strictEqual(row.phone, b.contact.phone); assert.strictEqual(row.email, "synthetic@example.com");
  assert.strictEqual(row.accident_state, "FL"); assert.strictEqual(row.fault, "other_party"); assert.strictEqual(row.accident_type, "car");
  assert.strictEqual(row.represented, "unrepresented"); assert.strictEqual(row.attorney_answer, "looking"); assert.strictEqual(row.attorney_search_intent, "looking");
  assert.strictEqual(row.date_of_birth, "1990-04-12"); assert.strictEqual(row.claim_status, "ongoing"); assert.strictEqual(row.accident_circumstance, "rear_end");
  assert.strictEqual(row.injured, "yes"); assert.strictEqual(row.potential_legal_candidate, "yes"); assert.strictEqual(row.qualification_version, Q.VERSION);
  assert.deepStrictEqual(records.COLUMNS.slice(0, 24).concat(records.ATTRIBUTION_KEYS).length, records.COLUMNS.indexOf("date_of_birth"), "new columns appended after the existing ones");
  assert.strictEqual(row.consent_text, CONSENT.text(CONSENT.current)); assert.strictEqual(row.consent_version, CONSENT.current);
  assert.strictEqual(row.consent_scope, "claim_check_request"); assert.ok(row.consent_checked_at);
  assert.strictEqual(row.utm_source, "test"); assert.strictEqual(row.sub1, "abc"); assert.ok(!("evil" in row));
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(row.delete_after));
}));
test("collecting: Meta sub IDs, entry page and session ID are stored on the record (join keys)", () => collecting(async () => {
  rows = [];
  const sid = "3b241101-e2bb-4255-8caf-4136c566a962";
  const b = body({ sessionId: sid, attribution: { utm_source: "fb", utm_medium: "paid_social", utm_campaign: "120212345678901234", utm_content: "120212345678905678", utm_term: "120212345678909012",
    sub1: "120212345678901234", sub2: "120212345678909012", sub3: "120212345678905678", sub4: "Facebook_Mobile_Feed", sub5: "fb", fbclid: "IwAR_x", landing_page: "/stories/rear-ended-at-a-crosswalk" } });
  assert.strictEqual(parse(await submit.handler(ev(b))).status, "accepted");
  const row = rows[0];
  ["utm_campaign", "utm_content", "utm_term", "sub1", "sub2", "sub3", "sub4", "sub5", "fbclid"].forEach((k) => assert.strictEqual(row[k], b.attribution[k], k));
  assert.strictEqual(row.session_id, sid);
  assert.strictEqual(row.landing_page, "/stories/rear-ended-at-a-crosswalk");
  assert.deepStrictEqual(records.COLUMNS.slice(-2), ["session_id", "landing_page"], "appended at the end");
  rows = [];
  await submit.handler(ev(body({ sessionId: "not-a-uuid", attribution: { landing_page: "https://evil.example/x?y=1" } })));
  assert.strictEqual(rows[0].session_id, ""); assert.strictEqual(rows[0].landing_page, "");
}));
test("collecting: nothing is distributed (no real campaign; demo campaign never on production)", () => collecting(async () => {
  rows = []; const f0 = fetchCalls;
  await submit.handler(ev(body()));
  assert.strictEqual(rows[0].eligible_campaign, "");
  assert.strictEqual(rows[0].distribution, "no_eligible_campaign");
  assert.strictEqual(fetchCalls, f0);
}));
test("collecting: no IP address or browser data stored (privacy policy section 4)", () => collecting(async () => {
  rows = [];
  await submit.handler(ev(body()));
  assert.ok(!records.COLUMNS.some((c) => /ip$|user_agent/.test(c)));
  assert.ok(!JSON.stringify(rows[0]).includes("198.51.100."));
}));
test("collecting: idempotent (same submissionId = same answer, one record) and duplicates flagged", () => collecting(async () => {
  rows = [];
  const b = body();
  const a = parse(await submit.handler(ev(b)));
  assert.deepStrictEqual(parse(await submit.handler(ev(b))), a);
  assert.strictEqual(rows.length, 1);
  const b2 = body(); b2.contact.phone = b.contact.phone;
  assert.strictEqual(parse(await submit.handler(ev(b2))).status, "duplicate");
  assert.strictEqual(rows.length, 1, "a duplicate is not stored again");
}));
test("collecting: duplicates are caught across server instances (sheet lookup)", () => collecting(async () => {
  rows = [];
  const storeMod = require("../netlify/functions/_claim/store.js");
  const b = body();
  const a = parse(await submit.handler(ev(b)));
  storeMod.setStore(storeMod.memoryStore()); // another instance: empty memory
  assert.deepStrictEqual(parse(await submit.handler(ev(b))), a, "same submission: same answer");
  storeMod.setStore(storeMod.memoryStore());
  const b2 = body(); b2.contact.phone = b.contact.phone;
  assert.strictEqual(parse(await submit.handler(ev(b2))).status, "duplicate");
  assert.strictEqual(rows.length, 1);
  const old = records.findIn([["2026-01-01T00:00:00Z", "X", "", "", "", "", b.contact.phone.replace(/\D/g, "")]], "Y", b.contact.phone.replace(/\D/g, ""), 30, Date.parse("2026-03-01"));
  assert.strictEqual(old.recentPhone, false, "older than 30 days is not a duplicate");
}));
test("collecting: every state is accepted; commercial eligibility recorded per LEGAL_ALLOWED_STATES", () => collecting(async () => {
  const keep = process.env.LEGAL_ALLOWED_STATES;
  process.env.LEGAL_ALLOWED_STATES = "AK,AZ,CO,CT,MA,ND,NV,RI,UT,WA";
  try {
    const Qs = require("../questionnaire.js").STATES.map((x) => x[0]);
    for (const st of Qs) {
      for (const hot of [true, false]) {
        rows = [];
        const b = body({ answers: Object.assign({}, ANSWERS, { state: st, attorney: hot ? "looking" : "represented" }) });
        const d = parse(await submit.handler(ev(b)));
        assert(d.status === "accepted" || d.status === "duplicate", st);
        if (rows.length) {
          const want = !hot ? "not_hot_lead" : ["AK","AZ","CO","CT","MA","ND","NV","RI","UT","WA"].includes(st) ? "hot_lead_approved_state" : "hot_lead_outside_approved_states";
          assert.strictEqual(rows[0].commercial_eligibility, want, st + " " + hot);
        }
      }
    }
    delete process.env.LEGAL_ALLOWED_STATES; rows = [];
    parse(await submit.handler(ev(body({ answers: Object.assign({}, ANSWERS, { state: "AZ" }) }))));
    assert.strictEqual(rows[0].commercial_eligibility, "hot_lead_state_config_unavailable", "config missing: still stored");
  } finally { if (keep === undefined) delete process.env.LEGAL_ALLOWED_STATES; else process.env.LEGAL_ALLOWED_STATES = keep; }
}));
test("collecting: a storage failure is an error the person can retry", () => collecting(async () => {
  submit._test.setAppend(async () => { throw new Error("sheet down"); });
  try {
    const b = body();
    const r = await submit.handler(ev(b));
    assert.strictEqual(r.statusCode, 502);
    submit._test.setAppend(async (env, row) => { rows.push(row); });
    assert.strictEqual(parse(await submit.handler(ev(b))).status, "accepted");
  } finally { submit._test.setAppend(async (env, row) => { rows.push(row); }); }
}));
test("logs never contain names, phone numbers, emails or answers", () => collecting(async () => {
  const lines = []; const orig = console.log; console.log = (...a) => lines.push(a.join(" "));
  const b = body();
  try { await submit.handler(ev(b)); await submit.handler(ev(body(), PROD)); } finally { console.log = orig; }
  const text = lines.join("\n") + JSON.stringify(storeMod.get().logs);
  for (const s of ["Testy", "Synthetic", b.contact.phone, "example.com", "hospital", "rear_end"]) assert.ok(!text.includes(s), "log contains " + s);
}));

// ---------------- records (Google Sheets calls, fetch stubbed) ----------------
function sheetStub(initial) {
  const calls = []; const grid = initial.map((r) => r.slice());
  const fetchStub = async (url, opt) => {
    opt = opt || {}; calls.push([opt.method || "GET", url, opt.body]);
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (url.includes("oauth2")) return ok({ access_token: "tok" });
    if (url.includes("?fields=")) return ok({ sheets: [{ properties: { title: "Inquiries" } }] });
    if (url.includes(":append")) { grid.push(JSON.parse(opt.body).values[0]); return ok({}); }
    if (url.includes(":batchUpdate")) {
      const b = JSON.parse(opt.body);
      assert.strictEqual(b.valueInputOption, "RAW");
      b.data.forEach((d) => {
        const m = /!([A-Z]+)1:([A-Z]+)1$/.exec(d.range);
        const start = records.COLUMNS.findIndex((c, i) => records.colLetter(i) === m[1]);
        if (!grid[0]) grid[0] = [];
        d.values[0].forEach((v, k) => { assert.ok(!String(grid[0][start + k] || "").trim(), "overwrote a filled header cell"); grid[0][start + k] = v; });
      });
      return ok({});
    }
    if (decodeURIComponent(url).includes("!1:1")) return ok(grid[0] && grid[0].length ? { values: [grid[0]] } : {});
    return ok({});
  };
  return { calls, grid, fetchStub };
}
async function withSheet(initial, fn) {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = { CLAIM_LEADS_SHEET_ID: "SHEET", GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@example.iam.gserviceaccount.com", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }) };
  const st = sheetStub(initial); const orig = global.fetch; global.fetch = st.fetchStub;
  try { await fn(env, st); } finally { global.fetch = orig; }
  return st;
}
test("records: a new sheet gets the header row once, then rows are appended RAW", async () => {
  const outs = [];
  const { calls, grid } = await withSheet([], async (env) => {
    outs.push(await records.append(env, { lead_id: "A", first_name: "=HYPERLINK(1)" }));
    outs.push(await records.append(env, { lead_id: "B" }));
  });
  assert.deepStrictEqual(grid[0], records.COLUMNS, "header row first");
  assert.strictEqual(grid.length, 3, "header once + two rows");
  assert.strictEqual(calls.filter((c) => c[1].includes(":batchUpdate")).length, 1);
  assert.deepStrictEqual(outs.map((o) => o.header), ["header_written", "ok"]);
  assert.ok(calls.filter((c) => c[1].includes(":append")).every((c) => /valueInputOption=RAW/.test(c[1])), "never parsed as formulas");
});
test("records: header cells missing at the end (older sheet) are filled, nothing else written", async () => {
  const old = records.COLUMNS.slice(0, records.COLUMNS.indexOf("date_of_birth"));
  const lead = old.map((c) => "data-" + c);
  let out;
  const { grid, calls } = await withSheet([old, lead], async (env) => { out = await records.append(env, { lead_id: "N" }); });
  assert.deepStrictEqual(grid[0], records.COLUMNS);
  assert.deepStrictEqual(grid[1], lead, "existing lead row untouched");
  assert.strictEqual(out.header, "header_filled:AQ-BB");
  const w = JSON.parse(calls.find((c) => c[1].includes(":batchUpdate"))[2]).data;
  assert.deepStrictEqual(w.map((d) => d.range), ["Inquiries!AQ1:BB1"], "only the missing cells");
});
test("records: blank header cells in the middle are filled one run at a time", async () => {
  const h = records.COLUMNS.slice(); h[2] = ""; h[3] = " "; h[10] = "";
  let out;
  const { grid, calls } = await withSheet([h], async (env) => { out = await records.append(env, { lead_id: "N" }); });
  assert.deepStrictEqual(grid[0].map((v) => String(v).trim()), records.COLUMNS);
  assert.strictEqual(out.header, "header_filled:C-D,K");
  assert.deepStrictEqual(JSON.parse(calls.find((c) => c[1].includes(":batchUpdate"))[2]).data.map((d) => d.range), ["Inquiries!C1:D1", "Inquiries!K1:K1"]);
});
test("records: a renamed, moved or extra header column means no header write, but the lead is still stored", async () => {
  for (const h of [
    records.COLUMNS.slice(0, 30).map((c, i) => (i === 5 ? "Last Name (edited)" : c)),
    [records.COLUMNS[1], records.COLUMNS[0]].concat(records.COLUMNS.slice(2, 20)),
    records.COLUMNS.concat(["my_notes"]),
  ]) {
    let out;
    const before = h.slice();
    const { grid, calls } = await withSheet([h], async (env) => { out = await records.append(env, { lead_id: "N" }); });
    assert.ok(/^header_mismatch:/.test(out.header), out.header);
    assert.strictEqual(calls.filter((c) => c[1].includes(":batchUpdate")).length, 0, "nothing written to row 1");
    assert.deepStrictEqual(grid[0], before);
    assert.strictEqual(grid.length, 2, "lead row still appended");
  }
});
test("records: headers matching except for case or spaces count as matching; a complete header is left alone", async () => {
  assert.deepStrictEqual(records.headerPlan(records.COLUMNS.map((c) => " " + c.toUpperCase() + " ")), { action: "ok" });
  assert.deepStrictEqual(records.headerPlan(records.COLUMNS), { action: "ok" });
  assert.deepStrictEqual(records.headerPlan([]), { action: "write_all" });
  assert.deepStrictEqual(records.headerPlan(["", ""]), { action: "write_all" });
  assert.strictEqual(records.colLetter(0), "A"); assert.strictEqual(records.colLetter(26), "AA"); assert.strictEqual(records.colLetter(50), "AY");
});
test("records: a header check that fails never blocks the lead", async () => {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = { CLAIM_LEADS_SHEET_ID: "SHEET", GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@example.iam.gserviceaccount.com", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }) };
  const orig = global.fetch; let appended = 0;
  global.fetch = async (url, opt) => {
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (url.includes("oauth2")) return ok({ access_token: "tok" });
    if (url.includes("?fields=")) return ok({ sheets: [{ properties: { title: "Inquiries" } }] });
    if (url.includes(":append")) { appended++; return ok({}); }
    if (url.includes(":batchUpdate")) return { ok: false, status: 403, json: async () => ({}) };
    return ok({ values: [records.COLUMNS.slice(0, 10)] });
  };
  let out;
  try { out = await records.append(env, { lead_id: "N" }); } finally { global.fetch = orig; }
  assert.strictEqual(appended, 1); assert.strictEqual(out.header, "header_write_failed_403");
});

// ---------------- results tiers (claim/results.js) ----------------
const RESULTS = require("../claim/results.js");
const QA = { accidentType: "car", dob: "1990-04-12", state: "FL", accidentAge: "1_3m", claimStatus: "ongoing", circumstance: "rear_end", fault: "other_party", injured: "yes", treatment: "yes_immediate", attorney: "looking" };
const tier = (over) => RESULTS.tierFor(Object.assign({}, QA, over)).tier;
test("results: tier 1 = screening passed + other party at fault", () => {
  assert.strictEqual(tier({}), 1);
  assert.strictEqual(tier({ treatment: "yes_later", attorney: "not_searching" }), 1);
  assert.strictEqual(tier({ claimStatus: "not_filed" }), 1);
});
test("results: tier 2 = screening passed, fault shared or not sure", () => {
  for (const o of [{ fault: "both" }, { fault: "unsure" }, { fault: "both", treatment: "yes_later" }]) assert.strictEqual(tier(o), 2, JSON.stringify(o));
});
test("results: tier 3 = existing screening (classify) not passed", () => {
  for (const o of [{ accidentAge: "over_2y" }, { accidentAge: "unsure" }, { claimStatus: "settled" }, { claimStatus: "denied" }, { claimStatus: "unsure" }, { injured: "no" }, { attorney: "represented" }, { attorney: "switching" }, { attorney: "settled" }, { dob: "" }, { fault: "me" }, { fault: "undetermined" }, { treatment: "planning" }, { treatment: "no" }, { treatment: "prefer_not" }]) assert.strictEqual(tier(o), 3, JSON.stringify(o));
});
test("results: deterministic, personalized, no amounts, guarantees or 'no case' wording", () => {
  for (const over of [{}, { fault: "both" }, { attorney: "represented" }]) {
    const a = RESULTS.content(Object.assign({}, QA, over), "Maria"), b = RESULTS.content(Object.assign({}, QA, over), "Maria");
    assert.deepStrictEqual(a, b);
    const all = [a.headline, a.badge, a.next, a.footnote].concat(a.body).join(" ");
    assert.ok(/Maria/.test(all) && /car accident in Florida/.test(all), all);
    assert.ok(!/\$|\d+%|guarantee(?!.*representation)|you (do not|don\u2019t|don't) have a (valid )?case|not eligible|will win|qualify for compensation/i.test(all.replace("Not legal advice or a guarantee of representation", "")), all);
  }
  const c3 = RESULTS.content(Object.assign({}, QA, { attorney: "represented" }), "Maria");
  assert.strictEqual(c3.cta, "resources"); assert.ok(/isn\u2019t a legal opinion/.test(c3.body.join(" ")));
  assert.strictEqual(RESULTS.content(QA, "").body[0].slice(0, 4), "Your");
  assert.deepStrictEqual([1, 2, 3].map((t) => RESULTS.content(Object.assign({}, QA, t === 2 ? { fault: "both" } : t === 3 ? { injured: "no" } : {}), "x").badge), ["Preliminary Result", "Preliminary Result", "Preliminary Result"]);
  // cr-v2: no merits, eligibility, compensation or "attorney connection" wording on any tier.
  for (const over of [{}, { fault: "both" }, { injured: "no" }]) {
    const c = RESULTS.content(Object.assign({}, QA, over), "x");
    const all = [c.headline, c.badge, c.next, c.footnote].concat(c.body).join(" ");
    assert.ok(!/strong match|potential claim|compensation|case review|legal professional|eligib|consultation/i.test(all), all);
    if (c.cta === "call") assert.ok(/isn\u2019t legal advice or an evaluation of your claim/.test(all), all);
  }
});
test("results: the call is only offered to tiers 1-2 (the potential legal candidates)", () => {
  const Q = require("../questionnaire.js");
  for (const over of [{}, { fault: "both" }, { treatment: "no" }, { injured: "no" }, { attorney: "represented" }, { claimStatus: "denied" }]) {
    const a = Object.assign({}, QA, over);
    assert.strictEqual(RESULTS.content(a, "x").cta === "call", Q.classify(a).qualified, JSON.stringify(over));
  }
});

// ---------------- delivery ----------------
test("live gates: even with everything else approved, first-party consent blocks distribution", () => {
  const ok = { campaign: liveCampaign(), consentVersion: CONSENT.current, env: { CLAIM_LIVE_DELIVERY: "enabled" }, host: "crash2claim.com", store: { persistent: true }, recordsEnabled: true, test: false };
  assert.deepStrictEqual(delivery.liveGates(ok), ["consent_does_not_cover_attorney_sharing"]);
  const g = (over) => delivery.liveGates(Object.assign({}, ok, over));
  assert.ok(g({ env: {} }).includes("live_delivery_switch_off"));
  assert.ok(g({ host: "deploy-preview-1--crash2claim.netlify.app" }).includes("not_production_host"));
  assert.ok(g({ campaign: liveCampaign({ demo: true }) }).includes("demo_campaign"));
  assert.ok(g({ campaign: liveCampaign({ deliveryApproved: false }) }).includes("campaign_not_approved"));
  assert.ok(g({ store: { persistent: false } }).includes("store_not_persistent"));
  assert.ok(g({ recordsEnabled: false }).includes("lead_records_not_configured"));
  assert.ok(g({ test: true }).includes("test_lead"));
  assert.ok(g({ campaign: liveCampaign({ delivery: { method: "http_post", url: "http://insecure.example" } }) }).includes("no_delivery_url"));
});
test("field mapping: paths, constants, value maps, e164, nested keys, empties dropped", () => {
  const out = delivery.mapFields({ contact: { firstName: "Testy", phone: "3055550123", email: "" }, answers: { fault: "no" } },
    { "c.first": "contact.firstName", "c.phone": { path: "contact.phone", format: "e164" }, "c.email": "contact.email", src: { const: "c2c" }, fault: { path: "answers.fault", map: { no: "N" } } });
  assert.deepStrictEqual(out, { c: { first: "Testy", phone: "+13055550123" }, src: "c2c", fault: "N" });
});
test("adapter: auth + idempotency headers; accept / reject / errors", async () => {
  const c = liveCampaign();
  let seen;
  const mk = (status, data) => async (url, opts) => { seen = { url, opts }; return { status, json: async () => data }; };
  let r = await delivery.send(c, { a: 1 }, { T_TOKEN: "synthetic-token" }, "C2C-MVA-1", mk(200, { status: "ok", id: "ADV-9" }));
  assert.strictEqual(r.status, "accepted"); assert.strictEqual(r.advertiserLeadId, "ADV-9");
  assert.strictEqual(seen.opts.headers.Authorization, "Bearer synthetic-token");
  assert.strictEqual(seen.opts.headers["Idempotency-Key"], "C2C-MVA-1");
  assert.strictEqual((await delivery.send(c, {}, {}, "x", mk(200, { status: "dup", reason: "duplicate lead" }))).reason, "duplicate lead");
  assert.strictEqual((await delivery.send(c, {}, {}, "x", mk(503, {}))).status, "error");
  assert.strictEqual((await delivery.send(c, {}, {}, "x", async () => { throw new Error("down"); })).reason, "network_error");
});
test("webhook: HMAC signature of the exact body", () => {
  const h = delivery.headersFor({ method: "webhook", signingSecretEnv: "S" }, { S: "k" }, '{"a":1}', "id");
  assert.strictEqual(h["X-C2C-Signature"], "sha256=" + crypto.createHmac("sha256", "k").update('{"a":1}').digest("hex"));
});

(async () => {
  let passed = 0;
  const orig = console.log;
  for (const [name, f] of cases) {
    console.log = () => {}; // keep function logs out of the test output
    try { await f(); passed++; console.log = orig; console.log("ok -", name); }
    catch (e) { console.log = orig; console.error("FAIL -", name, "\n ", e && e.stack); process.exitCode = 1; }
  }
  console.log = orig;
  console.log(`${passed}/${cases.length} passed`);
})();
