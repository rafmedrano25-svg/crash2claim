/* Fills a template from window.AD (injected by tools/render.js).
   Copy markup: [[word]] -> orange accent, **word** -> bold, "\n" -> line break.
   Size override: "headline@9x16" beats "headline" for that size.
   data-if="key" removes the element when the key is empty.
   data-card="amazon" renders a gift card from AD.cards.amazon.
   data-fit="name" turns on overflow and 9:16 safe-zone checks (data-3d skips the width
   check for rotated/3D content, whose bounding box is still checked). */
(function () {
  const size = new URLSearchParams(location.search).get("size") || "1x1";
  document.body.classList.add("s-" + size);
  const AD = window.AD || {};
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[\[(.+?)\]\]/g, '<em class="accent">$1</em>').replace(/\\n|\n/g, "<br>");
  const val = (k) => { const c = AD.copy || {}; return c[k + "@" + size] ?? c[k] ?? AD[k] ?? ""; };

  document.querySelectorAll("[data-if]").forEach((el) => { if (!val(el.dataset.if)) el.remove(); });
  document.querySelectorAll("[data-copy]").forEach((el) => {
    const v = val(el.dataset.copy);
    if (Array.isArray(v)) {
      const tpl = el.querySelector("template");
      v.forEach((item, i) => {
        const n = tpl.content.firstElementChild.cloneNode(true);
        n.querySelectorAll("[data-item]").forEach((f) => {
          const k = f.dataset.item;
          f.innerHTML = k === "i" ? String(i + 1) : fmt(typeof item === "string" ? item : item[k] || "");
        });
        el.appendChild(n);
      });
    } else el.innerHTML = fmt(v);
  });
  document.querySelectorAll("[data-disclaimer]").forEach((el) => {
    el.innerHTML = fmt([val("disclosure"), AD.sponsor_note && AD.sponsor_note[el.dataset.disclaimer || "amazon"]].filter(Boolean).join(" "));
  });

  const ICONS = {
    fuel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15M3 20h12M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3M7 7h4"/></svg>'
  };
  document.querySelectorAll("[data-card]").forEach((el) => {
    const c = (AD.cards || {})[el.dataset.card] || {};
    el.classList.add("gc");
    if (c.image) { el.classList.add("gc--art"); if (c.ratio) el.style.setProperty("--ratio", c.ratio); }
    const face = c.image
      ? `<img src="${c.image}" alt="">`
      : `<span class="gc-top">${esc(c.label || "Gift Card")}</span><span class="gc-amt">${esc(c.amount || AD.amount || "$50")}</span><span class="gc-brand">${esc(c.name || "")}</span>${c.bar ? `<span class="gc-bar" style="background:${c.bar}"></span>` : ""}${c.icon ? `<span class="gc-icon">${ICONS[c.icon] || ""}</span>` : ""}`;
    el.innerHTML = `<div class="gc-face" style="background:${c.bg || "#111"};color:${c.fg || "#fff"}">${face}</div>`;
  });

  function fill() {
    document.querySelectorAll("[data-fill]").forEach((el) => {
      const max = parseFloat(getComputedStyle(el).getPropertyValue("--fill-max")) || 400;
      el.innerHTML = el.innerHTML.split(/<br\s*\/?>/i).map((l) => `<span class="fill-line" style="display:block;width:max-content;white-space:nowrap">${l}</span>`).join("");
      const width = el.clientWidth;
      el.querySelectorAll(".fill-line").forEach((ln) => { ln.style.fontSize = "100px"; ln.style.fontSize = Math.min(max, (100 * width) / ln.scrollWidth).toFixed(2) + "px"; });
    });
  }
  const imgs = [...document.images].map((im) => im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = r; }));
  Promise.all([document.fonts.ready, ...imgs]).then(() => requestAnimationFrame(() => {
    fill();
    const H = document.body.clientHeight, problems = [];
    document.querySelectorAll("[data-fit]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!el.hasAttribute("data-3d") && el.scrollWidth > el.clientWidth + 2) problems.push(el.dataset.fit + " is wider than its box");
      if (r.right > 1081 || r.bottom > H + 1 || r.left < -1 || r.top < -1) problems.push(el.dataset.fit + " leaves the canvas");
      if (size === "9x16" && (r.top < 250 || r.bottom > 1580)) problems.push(el.dataset.fit + " is outside the 9:16 safe zone");
    });
    // overlap check between marked blocks
    const boxes = [...document.querySelectorAll("[data-fit]")].map((el) => [el.dataset.fit, el.getBoundingClientRect()]);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const [a, A] = boxes[i], [b, B] = boxes[j];
      if (document.querySelector(`[data-fit="${a}"]`).contains(document.querySelector(`[data-fit="${b}"]`))) continue;
      const ox = Math.min(A.right, B.right) - Math.max(A.left, B.left), oy = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
      if (ox > 2 && oy > 2 && !(document.querySelector(`[data-fit="${a}"]`).dataset.overlapOk || document.querySelector(`[data-fit="${b}"]`).dataset.overlapOk)) problems.push(`${a} overlaps ${b}`);
    }
    window.AD_PROBLEMS = problems; window.AD_READY = true;
  }));
})();
