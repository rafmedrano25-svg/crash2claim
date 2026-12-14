/* Tests for the photo analysis function (netlify/functions/analyze-damage.js)
 * and the findings -> pricing mapping. No real API calls: the request the
 * SDK would send is captured with a stub fetch. Run: node tests/analyze-damage.test.js */
"use strict";
const assert = require("assert");
const fn = require("../netlify/functions/analyze-damage.js");
const ZONES = require("../estimator/zones.js");
const cfg = require("../estimator/pricing.config.js");
const { estimate, itemsFromFindings } = require("../estimator/pricing.js");
const T = fn._test;

const cases = [];
const test = (name, f) => cases.push([name, f]);

// A tiny but real JPEG header followed by padding (passes the size and type checks).
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 1)]).toString("base64");
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(4000, 1)]).toString("base64");
const body = (o) => JSON.stringify(Object.assign({ vehicle: { type: "sedan", year: "2019", make: "Honda", model: "Civic" }, photos: [{ type: "image/jpeg", data: jpeg }] }, o || {}));
const ev = (o) => Object.assign({ httpMethod: "POST", headers: { host: "deploy-preview-3--crash2claim.netlify.app", origin: "https://deploy-preview-3--crash2claim.netlify.app", "x-nf-client-connection-ip": "203.0.113." + Math.floor(Math.random() * 250) }, body: body() }, o || {});
const good = {
  photo_quality: "usable", retake_reason: "none", vehicle_visible: true, vehicle_type_seen: "sedan", matches_selected_vehicle: true,
  findings: [
    { part: "front_bumper", damage_type: "crack_or_broken", severity: "moderate", likely_action: "replace", photo_index: 1, note: "Cracked lower corner" },
    { part: "headlights", damage_type: "crack_or_broken", severity: "moderate", likely_action: "replace", photo_index: 1, note: "Broken lens" },
    { part: "front_bumper", damage_type: "dent", severity: "minor", likely_action: "repair", photo_index: 1, note: "duplicate" },
    { part: "liftgate", damage_type: "dent", severity: "minor", likely_action: "repair", photo_index: 1, note: "not a sedan part" },
    { part: "wheel_tire", damage_type: "unclear", severity: "moderate", likely_action: "inspect", photo_index: 1, note: "Wheel <b>scuffed</b>" },
  ],
  airbags_deployed: false, possible_structural_damage: false, likely_not_drivable: false, overall_confidence: "medium", summary: "Front corner damage.",
};
function stub(reply) {
  const calls = [];
  const client = { beta: { messages: { create: async (p) => { calls.push(p); return typeof reply === "function" ? reply(p) : reply; } } },
    messages: { create: async (p) => { calls.push(p); return typeof reply === "function" ? reply(p) : reply; } } };
  return { client, calls };
}
const msg = (obj, extra) => Object.assign({ model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 2000, output_tokens: 600 },
  content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(obj) }] }, extra || {});

test("not configured without ANTHROPIC_API_KEY, kill switch, method", async () => {
  delete process.env.ANTHROPIC_API_KEY; T.setClient(null);
  assert.strictEqual((await fn.handler(ev())).statusCode, 503);
  assert.strictEqual(JSON.parse((await fn.handler(ev())).body).error, "not_configured");
  assert.strictEqual((await fn.handler(ev({ httpMethod: "GET" }))).statusCode, 405);
  process.env.AI_ANALYSIS_ENABLED = "false";
  process.env.ANTHROPIC_API_KEY = "test";
  assert.strictEqual(JSON.parse((await fn.handler(ev())).body).error, "disabled");
  delete process.env.AI_ANALYSIS_ENABLED; delete process.env.ANTHROPIC_API_KEY;
});

test("upload validation: type, magic bytes, size, count, vehicle", () => {
  const ok = (o) => T.validate(JSON.parse(body(o)));
  assert(!ok().error);
  assert(!ok({ photos: [{ type: "image/png", data: png }] }).error);
  assert.strictEqual(ok({ photos: [{ type: "image/png", data: jpeg }] }).error, "invalid_photo", "declared type must match the bytes");
  assert.strictEqual(ok({ photos: [{ type: "image/gif", data: jpeg }] }).error, "invalid_photo");
  assert.strictEqual(ok({ photos: [{ type: "image/jpeg", data: "not base64!!" }] }).error, "invalid_photo");
  assert.strictEqual(ok({ photos: [] }).error, "no_photos");
  assert.strictEqual(ok({ photos: Array(5).fill({ type: "image/jpeg", data: jpeg }) }).error, "too_many_photos");
  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1.9 * 1024 * 1024)]).toString("base64");
  assert.strictEqual(ok({ photos: [{ type: "image/jpeg", data: big }] }).error, "photo_too_large");
  assert.strictEqual(ok({ vehicle: { type: "boat" } }).error, "invalid_vehicle_type");
  assert.strictEqual(ok({ vehicle: { type: "sedan", year: "2099" } }).error, "invalid_year");
  assert.strictEqual(ok({ vehicle: { type: "suv", make: "<script>Kia", model: "Sorento\u0000" } }).vehicle.make, "scriptKia");
});

test("cross-origin requests are refused", async () => {
  process.env.ANTHROPIC_API_KEY = "test";
  const r = await fn.handler(ev({ headers: { host: "crash2claim.com", origin: "https://evil.example" } }));
  assert.strictEqual(r.statusCode, 403);
  assert(T.originAllowed({ headers: { host: "crash2claim.com", origin: "https://crash2claim.com" } }));
  delete process.env.ANTHROPIC_API_KEY;
});

test("the request: model, structured output, effort, fallbacks, images, part list", async () => {
  const s = stub(msg(good)); T.setClient(s.client);
  const r = await fn.handler(ev({ body: body({ photos: [{ type: "image/jpeg", data: jpeg }, { type: "image/png", data: png }] }) }));
  assert.strictEqual(r.statusCode, 200, r.body);
  const p = s.calls[0];
  assert.strictEqual(p.model, "claude-opus-5-5");
  assert.strictEqual(p.output_config.effort, "low");
  assert.strictEqual(p.output_config.format.type, "json_schema");
  assert.deepStrictEqual(p.betas, ["server-side-fallback-2026-07-01"]);
  assert.strictEqual(p.fallbacks, "default");
  assert(!("thinking" in p) && !("temperature" in p) && !("tool_choice" in p));
  const imgs = p.messages[0].content.filter((b) => b.type === "image");
  assert.strictEqual(imgs.length, 2);
  assert.strictEqual(imgs[1].source.media_type, "image/png");
  const partEnum = p.output_config.format.schema.properties.findings.items.properties.part.enum;
  assert.deepStrictEqual(partEnum, ZONES.partsFor("sedan"));
  assert(partEnum.indexOf("liftgate") === -1 && partEnum.indexOf("trunk") !== -1);
  T.setClient(null);
});

test("model output is normalized: unknown parts and duplicates dropped, text cleaned", async () => {
  const s = stub(msg(good)); T.setClient(s.client);
  const a = JSON.parse((await fn.handler(ev())).body).analysis;
  assert.deepStrictEqual(a.findings.map((f) => f.part), ["front_bumper", "headlights", "wheel_tire"]);
  assert.strictEqual(a.findings[0].damageType, "crack_or_broken");
  assert.strictEqual(a.findings[2].note, "Wheel bscuffed/b");
  assert.strictEqual(a.photoQuality, "usable");
  T.setClient(null);
});

test("refusal, truncation, bad JSON, API errors never return made-up findings", async () => {
  const run = async (reply) => { const s = stub(reply); T.setClient(s.client); const r = await fn.handler(ev()); T.setClient(null); return r; };
  let r = await run(msg(good, { stop_reason: "refusal", content: [] }));
  assert.strictEqual(r.statusCode, 422);
  r = await run(msg(good, { stop_reason: "max_tokens" }));
  assert.strictEqual(r.statusCode, 502);
  r = await run(Object.assign(msg(good), { content: [{ type: "text", text: "{not json" }] }));
  assert.strictEqual(r.statusCode, 502);
  for (const [status, code] of [[429, 503], [529, 503], [401, 503], [500, 502]]) {
    r = await run(() => { const e = new Error("x"); e.status = status; throw e; });
    assert.strictEqual(r.statusCode, code, "status " + status);
    assert(!JSON.parse(r.body).analysis);
  }
});

test("rate limits: per visitor burst and the daily cap", () => {
  T.LIMITS.day = ""; process.env.AI_IP_LIMIT_10M = "2"; process.env.AI_DAILY_LIMIT = "3";
  const now = Date.now();
  assert.strictEqual(T.checkLimits("1.1.1.1", now), null);
  assert.strictEqual(T.checkLimits("1.1.1.1", now), null);
  assert.strictEqual(T.checkLimits("1.1.1.1", now), "ip_burst");
  assert.strictEqual(T.checkLimits("2.2.2.2", now), null);
  assert.strictEqual(T.checkLimits("3.3.3.3", now), "daily_limit");
  delete process.env.AI_IP_LIMIT_10M; delete process.env.AI_DAILY_LIMIT; T.LIMITS.day = "";
});

test("SDK sends the request as expected (captured fetch, no network)", async () => {
  const Anthropic = require("@anthropic-ai/sdk");
  let seen;
  const client = new Anthropic({ apiKey: "sk-test", maxRetries: 0, fetch: async (url, init) => {
    seen = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
    return new Response(JSON.stringify(Object.assign({ id: "msg_1", type: "message", role: "assistant" }, msg(good))), { status: 200, headers: { "content-type": "application/json" } });
  } });
  T.setClient(client);
  const r = await fn.handler(ev());
  T.setClient(null);
  assert.strictEqual(r.statusCode, 200, r.body);
  assert(/\/v1\/messages(\?beta=true)?$/.test(seen.url), seen.url);
  const h = new Headers(seen.headers);
  assert(/server-side-fallback-2026-07-01/.test(h.get("anthropic-beta")));
  assert.strictEqual(seen.body.fallbacks, "default");
  assert.strictEqual(seen.body.output_config.format.type, "json_schema");
  assert(!("betas" in seen.body));
});

test("findings map to sourced prices; unsupported parts are never priced", () => {
  const items = itemsFromFindings([
    { part: "front_bumper", damage_type: "crack_or_broken", severity: "moderate", likely_action: "replace" },
    { part: "left_front_door", damage_type: "dent", severity: "minor", likely_action: "repair" },
    { part: "hood", damage_type: "scratch", severity: "minor", likely_action: "repair" },
    { part: "left_front_fender", damage_type: "dent", severity: "severe", likely_action: "repair" },
    { part: "wheel_tire", damage_type: "unclear", severity: "moderate", likely_action: "inspect" },
  ]);
  assert.deepStrictEqual(items.map((i) => i.damage), ["crack", "dent", "scratch", "unsure", "unsure"]);
  const r = estimate({ items, vehicle: { type: "sedan", year: 2019, make: "Honda", model: "Civic" } }, cfg);
  const row = (z) => r.zones.filter((x) => x.zone === z)[0];
  assert.deepStrictEqual(row("front_bumper").combined, [800, 2500], "bumper replacement = sourced range");
  assert.deepStrictEqual(row("left_front_door").combined, [75, 1000], "door dent = sourced range");
  assert.deepStrictEqual(row("hood").paint, [150, 1000], "panel scratch = sourced range");
  assert(row("wheel_tire").unpriced, "wheels have no verified price");
  assert(r.unpriced.some((u) => u.zone === "wheel_tire"));
  assert(r.factors.indexOf("inspection_advised") !== -1 && r.factors.indexOf("unsure_damage") !== -1);
  // Headline total = sum of the displayed lines.
  const sum = Object.keys(r.lines).reduce((s, k) => [s[0] + r.lines[k][0], s[1] + r.lines[k][1]], [0, 0]);
  assert.deepStrictEqual(r.total, sum);
});

test("motorcycles: findings listed, nothing priced", () => {
  const items = itemsFromFindings([{ part: "moto_fairing", damage_type: "crack_or_broken", severity: "moderate", likely_action: "replace" }]);
  const r = estimate({ items, vehicle: { type: "motorcycle" } }, cfg);
  assert.deepStrictEqual(r.total, [0, 0]);
  assert.strictEqual(r.unpriced.length, 1);
});

test("every priced part id has a sourced kind in the pricing config", () => {
  ZONES.TYPE_IDS.forEach((t) => ZONES.TYPES[t].priced.forEach((z) => assert(cfg.zones[z], t + ": " + z)));
  ZONES.TYPE_IDS.forEach((t) => ZONES.TYPES[t].other.forEach((z) => assert(!cfg.zones[z], z + " must stay unpriced")));
  ZONES.TYPE_IDS.forEach((t) => ZONES.partsFor(t).forEach((z) => assert(ZONES.LABELS[z], "label " + z)));
});

test("structural damage or airbags lower confidence and add notes", () => {
  const items = [{ zone: "front_bumper", damage: "dent" }];
  const base = estimate({ items, vehicle: { type: "sedan", year: 2019, make: "Honda" } }, cfg);
  const major = estimate({ items, structural: true, vehicle: { type: "sedan", year: 2019, make: "Honda" } }, cfg);
  assert.strictEqual(base.confidence, "medium");
  assert.strictEqual(major.confidence, "low");
  assert(major.extras.some((x) => x.id === "structural"));
});

(async () => {
  let passed = 0;
  for (const [name, f] of cases) { await f(); passed++; console.log("ok -", name); }
  console.log(passed + " passed");
})().catch((e) => { console.error(e); process.exit(1); });
