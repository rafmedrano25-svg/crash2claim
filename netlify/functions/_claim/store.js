/**
 * Claim Calculator: lead state (idempotency, duplicates, caps, logs)
 * -----------------------------------------------------------------
 * The default store keeps everything in the function's memory: fine
 * for deploy previews and tests, but NOT persistent (Netlify can run
 * several instances and restarts them). It therefore reports
 * `persistent: false`, and delivery.js refuses live delivery until a
 * persistent store with this same interface is plugged in with
 * setStore() (e.g. Netlify Blobs, included with Netlify at no extra
 * cost; needs approval and the @netlify/blobs package).
 *
 * Interface (all may return promises):
 *   persistent                     boolean
 *   getResult(submissionId)        cached final response or null
 *   saveResult(submissionId, res)
 *   seenWithin(fingerprint, days)  true if seen within `days`
 *   markSeen(fingerprint)
 *   counts(campaignId)             { day, month } accepted leads
 *   countAccepted(campaignId)
 *   log(entry)                     delivery log (no personal data)
 *
 * Fingerprints are SHA-256 hashes; phone numbers are never kept here.
 * Memory entries expire (results after 24 hours, fingerprints after
 * 180 days, logs keep the last 500 entries).
 * -----------------------------------------------------------------
 */
"use strict";

const DAY = 86400000;

function memoryStore(now) {
  now = now || Date.now;
  const results = new Map();
  const seen = new Map();
  const accepted = new Map();
  const logs = [];
  const dayKey = (t) => new Date(t).toISOString().slice(0, 10);
  const monthKey = (t) => new Date(t).toISOString().slice(0, 7);

  function prune() {
    const t = now();
    for (const [k, v] of results) if (t - v.at > DAY) results.delete(k);
    for (const [k, v] of seen) if (t - v > 180 * DAY) seen.delete(k);
  }

  return {
    persistent: false,
    getResult(id) { prune(); const r = results.get(id); return r ? r.res : null; },
    saveResult(id, res) { results.set(id, { at: now(), res }); },
    seenWithin(fp, days) { const t = seen.get(fp); return t != null && now() - t < (days || 30) * DAY; },
    markSeen(fp) { seen.set(fp, now()); },
    counts(id) {
      const a = accepted.get(id) || {};
      const t = now();
      return { day: a[dayKey(t)] || 0, month: a[monthKey(t)] || 0 };
    },
    countAccepted(id) {
      const t = now();
      const a = accepted.get(id) || {};
      a[dayKey(t)] = (a[dayKey(t)] || 0) + 1;
      a[monthKey(t)] = (a[monthKey(t)] || 0) + 1;
      accepted.set(id, a);
    },
    log(entry) { logs.push(entry); if (logs.length > 500) logs.shift(); },
    logs,
  };
}

let current = memoryStore();

module.exports = {
  memoryStore,
  get: () => current,
  setStore: (s) => { current = s; },
};
