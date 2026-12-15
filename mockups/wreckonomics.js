/**
 * Wreckonomics: reusable repair-cost donut chart
 * -----------------------------------------------------------------
 * Markup: any element with [data-wreckonomics] that contains
 *   .wk-tabs, svg.wk-donut, .wk-center-value, .wk-center-label,
 *   .wk-legend, #wkSummary (.ui-sr), .wk-note and the JSON written by
 *   the build (<script type="application/json" class="wk-data">).
 * The JSON comes from estimator/pricing.config.js, the same sourced
 * figures the Repair Calculator uses. Each slice is the midpoint of a
 * published low–high range; hovering or focusing a slice or legend row
 * shows that range. No dependencies.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var COMPONENTS = [
    { key: "parts", label: "Parts", color: "#102940" },
    { key: "labor", label: "Labor", color: "#0b8f8e" },
    { key: "paint", label: "Paint & materials", color: "#ff5a36" },
  ];
  var R = 74, SW = 30, C = 2 * Math.PI * R, GAP = 3;
  var NS = "http://www.w3.org/2000/svg";

  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function init(root) {
    var json = root.querySelector(".wk-data");
    if (!json) return;
    var data = JSON.parse(json.textContent);
    var tabs = root.querySelector(".wk-tabs");
    var svg = root.querySelector(".wk-donut");
    var cVal = root.querySelector(".wk-center-value");
    var cLab = root.querySelector(".wk-center-label");
    var legend = root.querySelector(".wk-legend");
    var summary = root.querySelector("#wkSummary");
    var note = root.querySelector(".wk-note");
    var cur = 0, rows = [], total = 0;

    tabs.innerHTML = data.examples.map(function (e, i) {
      return '<button type="button" class="wk-tab" data-i="' + i + '" aria-pressed="' + (i === 0) + '">' + esc(e.label) + "</button>";
    }).join("");

    function showTotal() {
      cVal.textContent = money(total);
      cLab.textContent = "Typical total";
      root.classList.remove("wk--focus");
      rows.forEach(function (r) { r.arc.classList.remove("is-on"); r.li.classList.remove("is-on"); });
    }

    function focus(i) {
      var r = rows[i];
      cVal.textContent = money(r.mid);
      cLab.textContent = r.label + " · " + r.pct + "%";
      root.classList.add("wk--focus");
      rows.forEach(function (x, j) { x.arc.classList.toggle("is-on", j === i); x.li.classList.toggle("is-on", j === i); });
    }

    function render() {
      var ex = data.examples[cur];
      rows = COMPONENTS.map(function (c) {
        var lo = ex[c.key][0], hi = ex[c.key][1];
        return { key: c.key, label: c.label, color: c.color, lo: lo, hi: hi, mid: (lo + hi) / 2 };
      });
      total = rows.reduce(function (s, r) { return s + r.mid; }, 0);
      var used = 0;
      rows.forEach(function (r, i) {
        r.pct = i < rows.length - 1 ? Math.round((r.mid / total) * 100) : 100 - used;
        used += r.pct;
      });

      while (svg.firstChild) svg.removeChild(svg.firstChild);
      var track = document.createElementNS(NS, "circle");
      track.setAttribute("cx", 100); track.setAttribute("cy", 100); track.setAttribute("r", R);
      track.setAttribute("class", "wk-track");
      svg.appendChild(track);
      var offset = 0;
      rows.forEach(function (r, i) {
        var len = (r.mid / total) * C;
        var arc = document.createElementNS(NS, "circle");
        arc.setAttribute("cx", 100); arc.setAttribute("cy", 100); arc.setAttribute("r", R);
        arc.setAttribute("class", "wk-arc");
        arc.setAttribute("stroke", r.color);
        arc.setAttribute("stroke-width", SW);
        arc.setAttribute("stroke-dasharray", Math.max(len - GAP, 0.1) + " " + C);
        arc.setAttribute("stroke-dashoffset", -offset);
        arc.setAttribute("transform", "rotate(-90 100 100)");
        arc.addEventListener("mouseenter", function () { focus(i); });
        arc.addEventListener("mouseleave", showTotal);
        svg.appendChild(arc);
        r.arc = arc;
        offset += len;
      });

      legend.innerHTML = rows.map(function (r, i) {
        return '<li tabindex="0" data-i="' + i + '"><span class="wk-swatch" style="background:' + r.color + '"></span>' +
          '<span class="wk-l-name">' + esc(r.label) + '</span><span class="wk-l-pct">' + r.pct + "%</span>" +
          '<span class="wk-l-range">' + money(r.lo) + "–" + money(r.hi) + "</span></li>";
      }).join("");
      Array.prototype.forEach.call(legend.children, function (li, i) {
        rows[i].li = li;
        li.addEventListener("mouseenter", function () { focus(i); });
        li.addEventListener("mouseleave", showTotal);
        li.addEventListener("focus", function () { focus(i); });
        li.addEventListener("blur", showTotal);
      });

      summary.textContent = ex.label + " replacement, typical total " + money(total) + ": " +
        rows.map(function (r) { return r.label + " " + r.pct + "% (" + money(r.lo) + " to " + money(r.hi) + ")"; }).join(", ") + ".";

      var src = ex.sources.map(function (s) {
        return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.publisher) + ", “" + esc(s.title) + "”</a> (" + esc(s.date) + ")";
      }).join("; ");
      note.innerHTML = "<strong>" + esc(ex.label) + " replacement on a mainstream car.</strong> Each slice is the midpoint of a published national price range, not a quote; local prices vary. " +
        (ex.derived ? esc(ex.derived) + " " : "") + "Source: " + src + ".";

      showTotal();
    }

    tabs.addEventListener("click", function (e) {
      var b = e.target.closest(".wk-tab");
      if (!b) return;
      cur = Number(b.getAttribute("data-i"));
      Array.prototype.forEach.call(tabs.children, function (t) { t.setAttribute("aria-pressed", t === b ? "true" : "false"); });
      render();
      if (typeof window.C2C_TRACK === "function") window.C2C_TRACK("wreckonomics_example_view", { example: data.examples[cur].label });
    });

    render();
  }

  function start() { Array.prototype.forEach.call(document.querySelectorAll("[data-wreckonomics]"), init); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
