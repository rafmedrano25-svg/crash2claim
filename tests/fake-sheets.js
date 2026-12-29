/* An in-memory stand-in for the Google Sheets API (and the token, IPinfo
 * and proxycheck services), used by the repeat-applications tests. No
 * network. It copies the two Sheets behaviours that matter here: with
 * USER_ENTERED, dates become serial numbers, long digit runs become
 * numbers with 15 significant digits, and a leading apostrophe means
 * plain text; with RAW everything stays as sent. */
"use strict";

const colIndex = (l) => l.split("").reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function userEntered(v) {
  const s = String(v);
  if (s[0] === "'") return s.slice(1);
  if (s[0] === "=") return "#ERROR!";
  if (/^\d+$/.test(s) && !/^0\d/.test(s)) return Number(Number(s).toPrecision(15));
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2}) ([AP])M$/.exec(s);
  if (m) return Date.UTC(m[3], m[1] - 1, m[2], (m[4] % 12) + (m[6] === "P" ? 12 : 0), m[5]) / 86400000 + 25569;
  return s;
}

function fakeSheets() {
  const sheets = {}; // id -> rows (row 0 = header)
  const fail = { read: false, append: false, token: false };
  const calls = [];
  const rows = (id) => (sheets[id] = sheets[id] || []);
  const J = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  function range(id, a1) {
    const m = /!([A-Z]*)(\d*)(?::([A-Z]*)(\d*))?$/.exec(a1);
    const r0 = m[2] ? +m[2] - 1 : 0, r1 = m[4] ? +m[4] : Infinity;
    const c0 = m[1] ? colIndex(m[1]) : 0, c1 = m[3] ? colIndex(m[3]) + 1 : Infinity;
    const out = rows(id).slice(r0, r1).map((r) => {
      const cells = r.slice(c0, c1);
      while (cells.length && (cells[cells.length - 1] === "" || cells[cells.length - 1] == null)) cells.pop();
      return cells;
    });
    while (out.length && !out[out.length - 1].length) out.pop();
    return out.length ? { range: a1, values: out } : { range: a1 };
  }
  async function fetch(url, opts) {
    const u = new URL(String(url));
    calls.push(u.hostname + u.pathname);
    if (u.hostname === "oauth2.googleapis.com") return fail.token ? J(500, { error: "backend" }) : J(200, { access_token: "x", expires_in: 3600 });
    if (/ipinfo/.test(u.hostname)) return J(200, { country_code: "US" });
    if (/proxycheck/.test(u.hostname)) return J(200, { status: "ok" });
    if (u.hostname !== "sheets.googleapis.com") throw new Error("unexpected network call: " + u.hostname);
    const m = /^\/v4\/spreadsheets\/([^/]+)(\/values)?(.*)$/.exec(decodeURIComponent(u.pathname));
    const id = m[1], rest = m[3] || "";
    if (!m[2]) return J(200, { sheets: [{ properties: { title: "Leads" } }] });
    if (rest === ":batchUpdate") {
      JSON.parse(opts.body).data.forEach((d) => {
        const c = colIndex(/!([A-Z]+)1/.exec(d.range)[1]);
        const h = rows(id)[0] || (rows(id)[0] = []);
        d.values[0].forEach((v, i) => { h[c + i] = v; });
      });
      return J(200, {});
    }
    if (/:append$/.test(rest)) {
      if (fail.append) return J(500, { error: { message: "backend" } });
      const conv = u.searchParams.get("valueInputOption") === "USER_ENTERED" ? userEntered : String;
      JSON.parse(opts.body).values.forEach((r) => rows(id).push(r.map(conv)));
      return J(200, {});
    }
    // Header reads (row 1) keep working, so only the lookup fails.
    if (fail.read && !/!1:1$/.test(rest)) return J(503, { error: { message: "unavailable" } });
    if (rest === ":batchGet") return J(200, { valueRanges: u.searchParams.getAll("ranges").map((r) => range(id, r)) });
    return J(200, range(id, rest.slice(1)));
  }
  return { fetch, sheets, rows, fail, calls };
}

module.exports = { fakeSheets, userEntered };
