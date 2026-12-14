/* Fills a template from window.AD (injected by tools/render.js, or the
   preview defaults in the template) and flags text that overflows.

   Copy markup:   [[word]] -> orange accent   |   "\n" -> line break
   Tokens:        {State} -> Arizona   {STATE} -> ARIZONA   (empty when no state)
   Size override: a key "headline@9x16" beats "headline" for that size.
   Optional:      elements with data-if="key" are removed when key is empty. */
(function () {
  const q = new URLSearchParams(location.search);
  const size = q.get("size") || "1x1";
  document.body.classList.add("s-" + size);
  const AD = window.AD || window.AD_PREVIEW || {};
  const state = AD.state || "";
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fmt = (s) => esc(String(s))
    .replace(/\{STATE\}/g, state.toUpperCase()).replace(/\{State\}/g, state)
    .replace(/\[\[(.+?)\]\]/g, '<em class="accent">$1</em>')
    .replace(/\\n|\n/g, "<br>");
  const val = (key) => {
    const copy = AD.copy || {};
    const v = copy[key + "@" + size] ?? copy[key] ?? AD[key];
    if (v == null) return "";
    if (typeof v === "string" && /\{State\}|\{STATE\}/.test(v) && !state) return "";
    return v;
  };
  document.querySelectorAll("[data-if]").forEach((el) => { if (!val(el.dataset.if)) el.remove(); });
  document.querySelectorAll("[data-copy]").forEach((el) => {
    const v = val(el.dataset.copy);
    if (Array.isArray(v)) {
      const tpl = el.querySelector("template");
      el.querySelectorAll(":scope > :not(template)").forEach((n) => n.remove());
      v.forEach((item, i) => {
        const n = tpl.content.firstElementChild.cloneNode(true);
        n.querySelectorAll("[data-item]").forEach((f) => {
          const k = f.dataset.item;
          f.innerHTML = k === "n" ? String(i + 1).padStart(2, "0") : k === "i" ? String(i + 1) : fmt(typeof item === "string" ? item : item[k] || "");
        });
        el.appendChild(n);
      });
    } else {
      el.innerHTML = fmt(v);
    }
  });
  // disclaimer: shared text + per-concept image note
  document.querySelectorAll("[data-disclaimer]").forEach((el) => {
    el.innerHTML = fmt([AD.disclaimer, AD.image_note].filter(Boolean).join(" "));
  });

  const imgs = [...document.images].map((im) => im.complete ? Promise.resolve() : new Promise((r) => { im.onload = im.onerror = r; }));
  // data-fill: each line of the element is sized to fill the element's width
  // (classic direct-response type lockup). Cap with CSS var --fill-max (px).
  function fill() {
    document.querySelectorAll("[data-fill]").forEach((el) => {
      const max = parseFloat(getComputedStyle(el).getPropertyValue("--fill-max")) || 400;
      const lines = el.innerHTML.split(/<br\s*\/?>/i);
      el.innerHTML = lines.map((l) => `<span class="fill-line" style="display:block;width:max-content;white-space:nowrap">${l}</span>`).join("");
      const width = el.clientWidth;
      el.querySelectorAll(".fill-line").forEach((ln) => {
        ln.style.fontSize = "100px";
        const w = ln.scrollWidth;
        ln.style.fontSize = Math.min(max, (100 * width) / w).toFixed(2) + "px";
      });
    });
  }

  Promise.all([document.fonts.ready, ...imgs]).then(() => requestAnimationFrame(() => {
    fill();
    // overflow check: anything marked data-fit must stay inside its box and the canvas
    const H = document.body.clientHeight, problems = [];
    document.querySelectorAll("[data-fit]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 2) problems.push(el.dataset.fit + " is wider than its box");
      if (r.right > 1081 || r.bottom > H + 1 || r.left < -1 || r.top < -1) problems.push(el.dataset.fit + " leaves the canvas");
      // 9:16 must keep text clear of the Stories/Reels interface (top 250px, bottom 340px)
      if (size === "9x16" && (r.top < 250 || r.bottom > 1580)) problems.push(el.dataset.fit + " is outside the 9:16 safe zone");
    });
    window.AD_PROBLEMS = problems;
    window.AD_READY = true;
  }));
})();
