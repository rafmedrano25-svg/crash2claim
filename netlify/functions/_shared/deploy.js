/**
 * Which kind of deploy is answering this request?
 * -----------------------------------------------------------------
 * Netlify only gives the deploy context (CONTEXT) to the build, not to
 * functions at run time, and it does not document the Host header a
 * function receives. tools/build.js therefore writes the build's
 * CONTEXT into deploy-context.json, which Netlify bundles with each
 * function that requires it. That file is the authority:
 *
 *   "production"                      never a preview (fails closed)
 *   "deploy-preview" / "branch-deploy"  always a preview
 *   "" (local runs, tests)            decided by the request host:
 *                                     localhost and *--crash2claim.netlify.app
 *
 * crash2claim.com is never a preview, whatever the file says.
 * -----------------------------------------------------------------
 */
"use strict";

let FILE = {};
try { FILE = require("./deploy-context.json"); } catch (e) { FILE = {}; }

const PRODUCTION_HOSTS = /^(www\.)?crash2claim\.com$/i;
const PREVIEW_HOSTS = /--crash2claim\.netlify\.app$|^localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/i;
const PREVIEW_CONTEXTS = ["deploy-preview", "branch-deploy"];

function header(headers, name) {
  const h = headers || {};
  const want = name.toLowerCase();
  for (const k of Object.keys(h)) if (k.toLowerCase() === want) return String(h[k] || "");
  return "";
}

function requestHost(headers) { return header(headers, "host").toLowerCase(); }

/** @param {Object} headers  request headers  @param {string} [context]  override (tests) */
function isPreview(headers, context) {
  const ctx = context !== undefined ? context : String(FILE.context || "");
  const host = requestHost(headers);
  if (PRODUCTION_HOSTS.test(host)) return false;
  if (ctx === "production") return false;
  if (PREVIEW_CONTEXTS.indexOf(ctx) !== -1) return true;
  return PREVIEW_HOSTS.test(host);
}

function context() { return String(FILE.context || ""); }

module.exports = { isPreview, context, requestHost, PRODUCTION_HOSTS, PREVIEW_HOSTS };
