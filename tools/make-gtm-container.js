#!/usr/bin/env node
/**
 * Writes docs/analytics/gtm-container.json: a Google Tag Manager
 * container export to IMPORT (Admin > Import Container > Merge >
 * "Rename conflicting tags, triggers and variables"), so nothing
 * already in the container is overwritten. Run:
 *     node tools/make-gtm-container.js
 *
 * Built from analytics.js itself (its event and parameter allowlist),
 * so the container can never map a parameter the site doesn't send.
 * Contents:
 *   - Google tag G-WN35YGRGPP on Initialization (not on intake pages),
 *     page_location / page_referrer from the site's cleaned values,
 *     Google signals and ad personalization off.
 *   - One GA4 event tag: event name = the dataLayer event, for every
 *     allowlisted event (not on intake pages), with every allowlisted
 *     parameter mapped from a Data Layer Variable.
 *   - Both tags require analytics_storage consent.
 *   - Triggers fail closed: they need c2c_intake_page = false, a valid
 *     cleaned page_location AND a Page Path outside the intake paths.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const SITE = require("../site.config.js");
const GA4_ID = "G-WN35YGRGPP";

// Load analytics.js in a minimal sandbox to read its allowlist.
function allowlist() {
  const win = { location: { search: "", pathname: "/", href: "https://crash2claim.com/", hostname: "example.invalid", origin: "https://crash2claim.com" }, C2C_SITE: { analytics: {} } };
  win.window = win;
  const doc = { body: { getAttribute: () => null }, readyState: "complete", referrer: "", cookie: "", addEventListener() {}, querySelector: () => null, head: { appendChild() {} } };
  const ctx = { window: win, document: doc, navigator: {}, URL, sessionStorage: { getItem: () => null, setItem() {} }, localStorage: { getItem: () => null, setItem() {} }, console };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "analytics.js"), "utf8"), ctx);
  return win.C2C_ANALYTICS;
}

function container() {
  const A = allowlist();
  const params = A.params.filter((p) => p !== "page_path"); // page_location covers it
  const tmpl = (key, value) => ({ type: "TEMPLATE", key, value: String(value) });
  const bool = (key, value) => ({ type: "BOOLEAN", key, value: String(value) });
  // GTM's Data Layer Variable passes this straight to copyFromDataLayer(),
  // which throws unless it is a number: it MUST be INTEGER, not TEMPLATE.
  const int = (key, value) => ({ type: "INTEGER", key, value: String(value) });
  const row = (k, v) => ({ type: "MAP", map: [tmpl("parameter", k), tmpl("parameterValue", v)] });
  const consent = { consentStatus: "NEEDED", consentType: { type: "LIST", list: [{ type: "TEMPLATE", value: "analytics_storage" }] } };
  const base = { accountId: "0", containerId: "0" };

  let vid = 1;
  const variable = [];
  const dlv = (name) => {
    variable.push({ ...base, variableId: String(vid++), name: `C2C DLV - ${name}`, type: "v", parameter: [int("dataLayerVersion", 2), bool("setDefaultValue", false), tmpl("name", name)] });
    return `{{C2C DLV - ${name}}}`;
  };
  const loc = dlv("c2c_page_location");
  const ref = dlv("c2c_page_referrer");
  const intake = dlv("c2c_intake_page");
  const pageType = dlv("c2c_page_type");
  const paramVars = Object.fromEntries(params.map((p) => [p, dlv(p)]));

  // Fails closed: all three must hold, so a variable that can't be read
  // (returns false/undefined) never lets a tag fire on an intake page.
  const intakePath = "^(" + SITE.analytics.intakePaths.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(\\.html)?(/|$)";
  const notIntake = [
    { type: "EQUALS", parameter: [tmpl("arg0", intake), tmpl("arg1", "false")] },
    { type: "MATCH_REGEX", parameter: [tmpl("arg0", loc), tmpl("arg1", "^https?://")] },
    { type: "MATCH_REGEX", parameter: [tmpl("arg0", "{{Page Path}}"), tmpl("arg1", intakePath), bool("negate", true)] },
  ];
  const eventRegex = "^(" + A.events.join("|") + ")$";
  const trigger = [
    { ...base, triggerId: "1", name: "C2C - Initialization (not intake pages)", type: "INIT", filter: notIntake },
    {
      ...base, triggerId: "2", name: "C2C - Allowlisted site events (not intake pages)", type: "CUSTOM_EVENT",
      customEventFilter: [{ type: "MATCH_REGEX", parameter: [tmpl("arg0", "{{_event}}"), tmpl("arg1", eventRegex)] }],
      filter: notIntake,
    },
  ];

  const tag = [
    {
      ...base, tagId: "1", name: "C2C - Google tag (GA4)", type: "googtag",
      parameter: [
        tmpl("tagId", GA4_ID),
        { type: "LIST", key: "configSettingsTable", list: [
          row("send_page_view", "true"),
          row("page_location", loc),
          row("page_referrer", ref),
          row("allow_google_signals", "false"),
          row("allow_ad_personalization_signals", "false"),
        ] },
        { type: "LIST", key: "eventSettingsTable", list: [row("page_type", pageType)] },
      ],
      firingTriggerId: ["1"], tagFiringOption: "ONCE_PER_EVENT", consentSettings: consent,
    },
    {
      ...base, tagId: "2", name: "C2C - GA4 event (allowlisted dataLayer events)", type: "gaawe",
      parameter: [
        tmpl("eventName", "{{Event}}"),
        tmpl("measurementIdOverride", GA4_ID),
        bool("sendEcommerceData", false),
        { type: "LIST", key: "eventSettingsTable", list: [
          row("page_location", loc),
          row("page_referrer", ref),
          ...params.map((p) => row(p, paramVars[p])),
        ] },
      ],
      firingTriggerId: ["2"], tagFiringOption: "ONCE_PER_EVENT", consentSettings: consent,
    },
  ];

  return {
    exportFormatVersion: 2,
    exportTime: "2026-12-16 12:00:00",
    containerVersion: {
      ...base, containerVersionId: "0",
      container: { ...base, name: "crash2claim.com", publicId: SITE.analytics.gtmId, usageContext: ["WEB"] },
      tag, trigger, variable,
      builtInVariable: [{ ...base, type: "EVENT", name: "Event" }, { ...base, type: "PAGE_PATH", name: "Page Path" }],
    },
  };
}

if (require.main === module) {
  const out = path.join(ROOT, "docs", "analytics", "gtm-container.json");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(container(), null, 2) + "\n");
  console.log("wrote", path.relative(ROOT, out));
}
module.exports = { container, allowlist };
