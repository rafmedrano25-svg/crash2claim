/* Repeat applications and lead delivery, both funnels, through the real
 * handlers. Run: node tests/repeat-applications.test.js
 * Rule: every valid application is a new row with its own reference,
 * whoever applied before. Only a repeat send of the SAME submission
 * (double tap, retry) is not stored twice. No network; all contact data
 * is synthetic. */
"use strict";
const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { fakeSheets } = require("./fake-sheets.js");
const CONSENT = require("../claim/consent.js");
const story = require("../netlify/functions/submit-story-application.js");
const claim = require("../netlify/functions/claim-submit.js");
const route = require("../netlify/functions/legal-route.js");
const claimRecords = require("../netlify/functions/_claim/records.js");
const storeMod = require("../netlify/functions/_claim/store.js");

const cases = [];
const test = (name, f) => cases.push([name, f]);
const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const ENV = {
  IPINFO_TOKEN: "t", GOOGLE_SERVICE_ACCOUNT_EMAIL: "svc@example.iam.gserviceaccount.com",
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
  RECRUITMENT_SHEET_ID: "story", CLAIM_LEADS_SHEET_ID: "claim", CLAIM_INQUIRY_COLLECTION: "enabled",
  LEGAL_ROUTING_ENABLED: "true", LEGAL_ALLOWED_STATES: "AZ,CO",
};
const parse = (r) => Object.assign({ http: r.statusCode }, JSON.parse(r.body));
let n = 0, ip = 0;
const uuid = () => "00000000-0000-4000-8000-" + String(++n).padStart(12, "0");
const headers = (addr) => ({ host: "crash2claim.com", origin: "https://crash2claim.com", "x-nf-client-connection-ip": addr || "198.51.100." + (++ip % 250) });

// One adapter per funnel, so every scenario runs against both.
const FUNNELS = {
  story: {
    sheet: "story",
    send: async (o) => {
      const r = parse(await story.handler({ httpMethod: "POST", headers: headers(o.ip), body: JSON.stringify(Object.assign({
        applicant_id: o.id || "APP-" + uuid(), application_date: new Date().toISOString(), phone: o.phone, email: o.email, first_name: "Testy", last_name: "Synthetic",
        date_of_birth: "1990-04-12", age_18_confirmation: "Yes", state: "Florida", accident_timeframe: "3–6 months ago", consent_given: true,
      }, o.extra || {})) }));
      return { http: r.http, outcome: r.http !== 200 ? "error" : "accepted", ref: r.applicant_id, raw: r };
    },
    cell: (row, k) => row[story.COLUMNS.indexOf(k)],
  },
  claim: {
    sheet: "claim",
    send: async (o) => {
      const r = parse(await claim.handler({ httpMethod: "POST", headers: headers(o.ip), body: JSON.stringify(Object.assign({
        submissionId: o.id || uuid(), answers: { accidentType: "car", dob: "1990-04-12", state: "FL", accidentAge: "3_6m", claimStatus: "ongoing", circumstance: "rear_end", fault: "other_party", injured: "yes", treatment: "yes_immediate", attorney: "looking" },
        contact: { firstName: "Testy", lastName: "Synthetic", phone: o.phone, email: o.email },
        consent: { agreed: true, version: CONSENT.current, text: CONSENT.text(CONSENT.current), checkedAt: new Date().toISOString() }, elapsedMs: 20000,
      }, o.extra || {})) }));
      return { http: r.http, outcome: r.http !== 200 ? "error" : r.status, ref: r.leadId, raw: r };
    },
    cell: (row, k) => row[claimRecords.COLUMNS.indexOf(k)],
  },
};

async function run(f) {
  const g = fakeSheets(), keep = { fetch: global.fetch, env: process.env, log: console.log, err: console.error }, logs = [];
  storeMod.setStore(storeMod.memoryStore()); // a fresh function instance
  global.fetch = g.fetch; process.env = Object.assign({}, keep.env, ENV);
  ["PROXYCHECK_API_KEY", "TRUSTEDFORM_API_KEY", "STORY_PREVIEW_WRITES"].forEach((k) => delete process.env[k]);
  console.log = console.error = (...a) => logs.push(a.join(" "));
  try { await f(g, logs); } finally { global.fetch = keep.fetch; process.env = keep.env; console.log = keep.log; console.error = keep.err; }
}
const newInstance = () => storeMod.setStore(storeMod.memoryStore());
const A = { phone: "(305) 456-1299", email: "synthetic-a@example.com" };

for (const [name, F] of Object.entries(FUNNELS)) {
  const T = (t, f) => test(name + ": " + t, () => run(async (g, logs) => { await f(g, (o) => F.send(o), () => g.rows(F.sheet).slice(1), logs); }));
  T("new phone + new email -> accepted", async (g, send, rows) => {
    assert.strictEqual((await send(A)).outcome, "accepted");
    assert.strictEqual((await send({ phone: "3054561300", email: "synthetic-b@example.com" })).outcome, "accepted");
    assert.strictEqual(rows().length, 2);
  });
  T("new phone + previously used email, name and DOB -> accepted", async (g, send, rows) => {
    await send(A); newInstance();
    assert.strictEqual((await send({ phone: "3054561300", email: A.email })).outcome, "accepted");
    assert.strictEqual((await send({ phone: "3054561301", email: A.email.toUpperCase() })).outcome, "accepted");
    assert.strictEqual(rows().length, 3);
  });
  T("new phone + same IP address -> accepted", async (g, send, rows) => {
    for (let i = 0; i < 4; i++) assert.strictEqual((await send({ phone: "305456140" + i, email: "synthetic-" + i + "@example.com", ip: "203.0.113." + (name === "story" ? 7 : 8) })).outcome, "accepted");
    assert.strictEqual(rows().length, 4);
  });
  T("same phone and email again and again -> each one accepted, a new row and a new reference", async (g, send, rows) => {
    const refs = [];
    for (const p of [A.phone, A.phone, "3054561299", "+1 (305) 456-1299", "1.305.456.1299"]) {
      const r = await send({ phone: p, email: A.email });
      assert.strictEqual(r.outcome, "accepted", p); refs.push(r.ref);
      if (p === "3054561299") newInstance(); // same and different function instances
    }
    assert.strictEqual(rows().length, 5);
    assert.strictEqual(new Set(refs).size, 5, "every reference is different");
    const idCol = name === "story" ? "applicant_id" : "lead_id";
    assert.deepStrictEqual(rows().map((r) => F.cell(r, idCol)), refs, "the reference shown is the one in the Sheet");
    assert.deepStrictEqual([...new Set(rows().map((r) => String(F.cell(r, "phone"))))], ["3054561299"]);
  });
  T("the same submission sent again (double tap, retry) -> same answer, one row; the next application is a new row", async (g, send, rows) => {
    const id = name === "story" ? "APP-" + uuid() : uuid();
    const first = await send(Object.assign({ id }, A));
    assert.strictEqual((await send(Object.assign({ id }, A))).ref, first.ref); newInstance();
    assert.strictEqual((await send(Object.assign({ id }, A))).ref, first.ref);
    assert.strictEqual(rows().length, 1);
    assert.strictEqual((await send(A)).outcome, "accepted");
    assert.strictEqual(rows().length, 2);
  });
  T("the Sheet can't be read first -> still stored, and logged", async (g, send, rows, logs) => {
    g.fail.read = true;
    assert.strictEqual((await send(A)).outcome, "accepted");
    assert.strictEqual(rows().length, 1);
    assert(logs.some((l) => /Saved-submission check failed|lookup_failed/.test(l)));
  });
  T("storage or token fails -> explicit error; the retry is stored once", async (g, send, rows) => {
    const id = name === "story" ? "APP-" + uuid() : uuid();
    for (const k of ["append", "token"]) {
      g.fail[k] = true;
      const r = await send(Object.assign({ id }, A));
      assert.deepStrictEqual([r.outcome, r.http], ["error", 502], k);
      g.fail[k] = false;
    }
    assert.strictEqual((await send(Object.assign({ id }, A))).outcome, "accepted"); newInstance();
    assert.strictEqual((await send(Object.assign({ id }, A))).outcome, "accepted", "same submission again: the same answer");
    assert.strictEqual(rows().length, 1);
  });
  T("no personal data in the logs", async (g, send, rows, logs) => {
    await send(A); newInstance(); await send(A);
    assert(!/4561299|456-1299|synthetic-a|Testy/.test(logs.join("\n")));
  });
}

test("story: qualified applicant -> complete row and the call option", () => run(async (g) => {
  const Q = require("../questionnaire.js");
  const L = (k, v) => Q.labelFor(k, v);
  const attr = { utm_source: "ig", utm_medium: "paid_social", utm_campaign: "120212345678901234", utm_content: "120212345678901236", utm_term: "120212345678901235", sub1: "120212345678901234", sub2: "120212345678901235", sub3: "120212345678901236", sub4: "Instagram_Reels", sub5: "ig", fbclid: "IwAR0test", landing_page: "/apply", session_id: uuid() };
  const r = await FUNNELS.story.send(Object.assign({ extra: Object.assign({
    state: "Florida", accident_timeframe: L("accidentAge", "3_6m"), situation_status: L("claimStatus", "ongoing"), primary_fault: L("fault", "other_party"),
    injured: L("injured", "yes"), medical_treatment_timing: L("treatment", "yes_immediate"), has_hired_attorney: L("attorney", "looking"), accident_details: "=1+1 cars",
  }, attr) }, A));
  assert.strictEqual(r.outcome, "accepted");
  const row = g.rows("story")[1], cell = (k) => FUNNELS.story.cell(row, k);
  Object.entries(attr).forEach(([k, v]) => assert.strictEqual(cell(k), v, k + " is stored exactly"));
  assert.strictEqual(cell("accident_details"), "=1+1 cars", "text, never a formula");
  assert.strictEqual(String(cell("phone")), "3054561299");
  assert.strictEqual(typeof cell("server_received_at"), "number", "still a real date in the Sheet");
  assert.strictEqual(cell("potential_legal_candidate"), "Yes");
  assert.deepStrictEqual(g.rows("story")[0], story.COLUMNS);
  const c = parse(await route.handler({ httpMethod: "POST", headers: headers(), body: JSON.stringify({ source: "c2c_story_referral", token: r.raw.legal_token }) }));
  assert.deepStrictEqual([c.available, c.campaign.id], [true, "c2c-inbound-line"]);
}));

test("claim: attribution IDs are stored exactly", () => run(async (g) => {
  await FUNNELS.claim.send(Object.assign({ extra: { attribution: { sub1: "120212345678901234", sub3: "120212345678901236", fbclid: "IwAR0test" } } }, A));
  const row = g.rows("claim")[1];
  assert.deepStrictEqual(["sub1", "sub3", "fbclid"].map((k) => FUNNELS.claim.cell(row, k)), ["120212345678901234", "120212345678901236", "IwAR0test"]);
}));

test("repeat applicants: qualified ones get the call option every time, unqualified ones never", () => run(async (g) => {
  const Q = require("../questionnaire.js");
  const L = (k, v) => Q.labelFor(k, v);
  const sx = (attorney) => ({ accident_timeframe: L("accidentAge", "3_6m"), situation_status: L("claimStatus", "ongoing"), primary_fault: L("fault", "other_party"),
    injured: L("injured", "yes"), medical_treatment_timing: L("treatment", "yes_immediate"), has_hired_attorney: L("attorney", attorney) });
  const call = async (body) => parse(await route.handler({ httpMethod: "POST", headers: headers(), body: JSON.stringify(body) }));
  for (const [attorney, want] of [["looking", true], ["looking", true], ["represented", false], ["looking", true]]) {
    const r = await FUNNELS.story.send(Object.assign({ extra: sx(attorney) }, A));
    assert.strictEqual(r.outcome, "accepted");
    assert.strictEqual(!!r.raw.legal_token, want, "story " + attorney);
    if (want) assert.strictEqual((await call({ source: "c2c_story_referral", token: r.raw.legal_token })).available, true);
  }
  assert.strictEqual(g.rows("story").length - 1, 4, "all stored, qualified or not");
  assert.deepStrictEqual(g.rows("story").slice(1).map((r) => FUNNELS.story.cell(r, "potential_legal_candidate")), ["Yes", "Yes", "No", "Yes"]);
}));

test("no duplicate screen or duplicate outcome is left in either funnel", () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  for (const f of ["apply-app.js", "apply-payload.js", "claim/app.js", "netlify/functions/claim-submit.js", "netlify/functions/submit-story-application.js"]) {
    assert(!/isDuplicate|"duplicate"|duplicate:|already submitted an application|request is complete/.test(read(f)), f);
  }
  // Repeated taps on Submit are stopped on the page.
  assert(/if \(STATE\.isSubmitting \|\| STATE\.hasSubmitted\) return;/.test(read("apply-app.js")));
  assert(/if \(S\.sending\) return;/.test(read("claim/app.js")));
});

test("claim: the hidden bot field can't be mistaken for an address field by browser autofill, and drops are logged", () => run(async (g, logs) => {
  const src = fs.readFileSync(path.join(__dirname, "..", "claim", "app.js"), "utf8");
  const hp = /<div class="cc-hp"[^\n]*/.exec(src)[0];
  assert(!/company|organi[sz]ation|business|name="(name|address|city|zip|state|phone|email|website|url)"/i.test(hp), hp);
  await FUNNELS.claim.send(Object.assign({ extra: { company: "x" } }, A));
  assert.strictEqual(g.rows("claim").length, 0);
  assert(logs.some((l) => /bot_not_stored.*hidden_field/.test(l)));
}));

(async () => {
  let failed = 0;
  for (const [name, f] of cases) {
    try { await f(); console.log("ok - " + name); } catch (e) { failed++; console.log("FAIL - " + name + "\n  " + (e && e.stack)); }
  }
  console.log(`\n${cases.length - failed}/${cases.length} passed`);
  if (failed) process.exit(1);
})();
