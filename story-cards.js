/**
 * Story library components (shared by the browser and tools/build.js)
 * -----------------------------------------------------------------
 *   UI.view(story)        live/upcoming state, thumbnail, labels
 *   UI.storyCard(story)   one clickable story card
 *   UI.topicCard(cat, n)  one "Explore by Topic" card
 *   UI.initLibrary()      search + category filters + sort on any page
 *                         that has #libGrid (homepage, /stories)
 *
 * Live/upcoming state comes from story-status.json (written at build
 * time; window.C2C_STATUS in the browser via story-data.js). No lead
 * logic, form submission or network calls live here.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var isNode = typeof module !== "undefined" && module.exports;
  var LIB = isNode ? require("./story-library.js") : root.C2C_LIBRARY || { categories: [], stories: [] };
  var STATUS = (!isNode && root.C2C_STATUS) || { stories: {} };
  var TZ = (isNode ? require("./site.config.js") : root.C2C_SITE || {}).timeZone || "America/New_York";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // ---------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function today() {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function dateParts(iso) {
    var p = String(iso || "").split("-");
    return p.length === 3 ? { y: +p[0], m: +p[1] - 1, d: +p[2] } : null;
  }
  function shortDate(iso) { var p = dateParts(iso); return p ? MONTHS[p.m] + " " + p.d : ""; }
  function longDate(iso) { var p = dateParts(iso); return p ? MONTHS_LONG[p.m] + " " + p.d + ", " + p.y : ""; }

  function storyUrl(s) { return "/stories/" + s.slug; }

  function setStatus(st) { STATUS = st || { stories: {} }; }

  // Everything that depends on publication state, in one place.
  function view(s) {
    var st = (STATUS.stories && STATUS.stories[s.slug]) || {};
    var live = st.live === true;
    var upcomingLabel = "";
    if (!live) {
      upcomingLabel = s.publishDate && s.publishDate >= today() ? "Coming " + shortDate(s.publishDate) : "Coming soon";
    }
    return {
      live: live,
      upcomingLabel: upcomingLabel,
      premiere: !live && s.publishDate ? longDate(s.publishDate) : "",
      thumbnail: live && st.thumbnail ? st.thumbnail : null,
      photo: live && st.photo && s.thumbnailPhoto !== false ? st.photo : null,
      duration: st.duration || s.duration || null,
      // useYouTubeTitle: false -> always the website's own title.
      videoTitle: (s.useYouTubeTitle !== false && st.videoTitle) || s.title,
      uploadDate: st.uploadDate || null,
    };
  }

  function liveStories() { return LIB.stories.filter(function (s) { return view(s).live; }); }

  function category(key) {
    for (var i = 0; i < LIB.categories.length; i++) if (LIB.categories[i].key === key) return LIB.categories[i];
    return null;
  }
  function categoryLabel(key) { var c = category(key); return c ? c.label : key; }

  // Categories used by at least one story card (chips, topic cards).
  // Upcoming stories count: their cards are shown in the library too.
  function countFor(key) {
    return LIB.stories.filter(function (s) { return (s.categories || []).indexOf(key) !== -1; }).length;
  }
  function usedCategories() {
    return LIB.categories.filter(function (c) { return countFor(c.key) > 0; });
  }

  function firstSentence(text) {
    var m = String(text || "").match(/^.*?[.!?](\s|$)/);
    return m ? m[0].trim() : String(text || "");
  }

  // "4:43" -> "PT4M43S"
  function isoDuration(d) {
    var p = String(d || "").split(":").map(Number);
    if (p.length === 2) return "PT" + p[0] + "M" + p[1] + "S";
    if (p.length === 3) return "PT" + p[0] + "H" + p[1] + "M" + p[2] + "S";
    return null;
  }

  var PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.6v10.8a.7.7 0 0 0 1.07.6l8.4-5.4a.7.7 0 0 0 0-1.2l-8.4-5.4A.7.7 0 0 0 9 6.6z"/></svg>';
  var CAL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>';

  var ICONS = {
    rear: '<path d="M5.2 11l1.5-3.9A2 2 0 0 1 8.6 5.8h6.8a2 2 0 0 1 1.9 1.3l1.5 3.9"/><rect x="3" y="11" width="18" height="6.2" rx="2"/><path d="M6 17.2v2M18 17.2v2M1.5 9.5l2 1M22.5 9.5l-2 1"/>',
    weather: '<path d="M7 15a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 15z"/><path d="M8 18.5l-1 2M12 18.5l-1 2M16 18.5l-1 2"/>',
    insurance: '<path d="M12 3.2l7 2.8v5.6c0 4.3-2.9 7.8-7 9.2-4.1-1.4-7-4.9-7-9.2V6z"/><path d="M9 12l2 2 4-4"/>',
    car: '<path d="M5.2 11l1.5-3.9A2 2 0 0 1 8.6 5.8h6.8a2 2 0 0 1 1.9 1.3l1.5 3.9"/><rect x="3" y="11" width="18" height="6.2" rx="2"/><path d="M6 17.2v2M18 17.2v2"/>',
    recovery: '<path d="M12 20s-8-4.8-8-10.6A4.5 4.5 0 0 1 12 6.7a4.5 4.5 0 0 1 8 2.7C20 15.2 12 20 12 20z"/><path d="M5.2 12.3h3.4l1.5-2.6 2.6 5 1.5-2.4h4.6"/>',
  };

  // ---------------------------------------------------------------
  // Reusable components
  // ---------------------------------------------------------------
  // Branded 16:9 thumbnail — the ONE template every story uses
  // (cards, upcoming story pages). Taylor's YouTube thumbnail is the
  // master design: navy panel with the Crash2Claim logo, REAL ACCIDENT
  // STORIES tagline, orange accent line, uppercase headline, and the
  // participant's name with their state underneath; their photo on the
  // right when one exists. The branding is drawn in HTML/CSS (styles:
  // ".ui-tn" in styles-site.css), so it is identical on every card.
  // The photo is cropped from the story's own YouTube thumbnail
  // (tools/story-status.js), never the full branded image, so the logo
  // is never shown twice. No photo yet → navy panel only, no person.
  function thumbMedia(s, sizes) {
    var v = view(s);
    var photo = "";
    if (v.photo) {
      var small = v.photo.replace(/\.jpg$/, "-320.jpg");
      photo =
        '<img class="ui-tn-photo" src="' + esc(small) + '" srcset="' + esc(small) + " 320w, " + esc(v.photo) + ' 576w"' +
        ' sizes="' + (sizes || "(max-width: 640px) 45vw, (max-width: 1100px) 15vw, 175px") + '" width="576" height="720" alt="" loading="lazy" decoding="async">';
    }
    return (
      '<div class="ui-tn' + (photo ? " ui-tn--photo" : "") + '" aria-hidden="true">' +
        '<div class="ui-tn-panel">' +
          '<span class="ui-tn-logo">' + wordmarkHtml() + "</span>" +
          '<span class="ui-tn-tag">Real Accident Stories</span>' +
          '<span class="ui-tn-bar"></span>' +
          '<span class="ui-tn-title">' + esc(s.thumbTitle || s.title) + "</span>" +
          '<span class="ui-tn-name">' + esc(s.name) + "</span>" +
          (s.state ? '<span class="ui-tn-state">' + esc(s.state) + "</span>" : "") +
        "</div>" +
        photo +
      "</div>"
    );
  }

  function wordmarkHtml() {
    var w = (isNode ? require("./site.config.js") : root.C2C_SITE || {}).wordmark || ["Crash", "2", "Claim"];
    return esc(w[0]) + "<span>" + esc(w[1]) + "</span>" + esc(w[2]);
  }

  function storyCard(s, opts) {
    var h = (opts && opts.heading) || "h3";
    var v = view(s);
    var badge = v.live
      ? '<span class="ui-duration">' + PLAY_SVG + (v.duration ? '<span class="ui-sr">Video length </span>' + esc(v.duration) : "Watch") + "</span>"
      : '<span class="ui-duration ui-duration--soon">' + CAL_SVG + esc(v.upcomingLabel) + "</span>";
    return (
      '<a class="ui-card' + (v.live ? "" : " ui-card--soon") + '" href="' + esc(storyUrl(s)) + '" data-track="story_card_click" data-story="' + esc(s.slug) + '">' +
        '<div class="ui-thumb">' +
          thumbMedia(s) +
          (v.live ? '<span class="ui-play" aria-hidden="true">' + PLAY_SVG + "</span>" : "") +
          badge +
        "</div>" +
        '<div class="ui-card-body">' +
          '<p class="ui-card-type">' + esc(s.accidentType) + "</p>" +
          "<" + h + ' class="ui-card-title">' + esc(s.title) + "</" + h + ">" +
          '<p class="ui-card-meta">' + esc(s.name) + (s.state ? " &middot; " + esc(s.state) : "") + "</p>" +
          (s.summary ? '<p class="ui-card-desc">' + esc(firstSentence(s.summary)) + "</p>" : "") +
        "</div>" +
      "</a>"
    );
  }

  function topicCard(c, n) {
    return (
      '<a class="ui-topic" href="/?topic=' + esc(c.key) + '#stories" data-apply-topic="' + esc(c.key) + '">' +
        '<span class="ui-topic-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          (ICONS[c.icon] || ICONS.car) + "</svg></span>" +
        '<span class="ui-topic-text"><span class="ui-topic-title">' + esc(c.topic || c.label) + "</span>" +
        '<span class="ui-topic-count">' + n + (n === 1 ? " story" : " stories") + "</span></span>" +
      "</a>"
    );
  }

  function searchText(s) {
    return [s.title, s.name, s.state, s.accidentType, s.summary]
      .concat((s.categories || []).map(categoryLabel))
      .concat(s.categories || [])
      .join(" ")
      .toLowerCase();
  }

  // When a live story's video went public: YouTube's real publication
  // time (story-status.json), else its scheduled publishDate. "" if
  // neither is known.
  function publishedAt(s) {
    var v = view(s);
    return String(v.uploadDate || s.publishDate || "");
  }

  // "recent": live stories newest first (by publication date, so a new
  // story moves to the front by itself; stories with the same or no
  // known date keep their library order), then upcoming stories
  // soonest first. "oldest": the reverse. "name": A–Z.
  function sortStories(list, mode) {
    var order = function (s) { var i = LIB.stories.indexOf(s); return i === -1 ? list.indexOf(s) : i; };
    var live = list.filter(function (s) { return view(s).live; }).sort(function (a, b) {
      var da = publishedAt(a).slice(0, 10), db = publishedAt(b).slice(0, 10);
      if (da !== db) return da && db ? (da < db ? 1 : -1) : (da ? -1 : 1);
      var ta = publishedAt(a), tb = publishedAt(b);
      if (ta.length > 10 && tb.length > 10 && ta !== tb) return Date.parse(tb) - Date.parse(ta);
      return order(a) - order(b);
    });
    var soon = list.filter(function (s) { return !view(s).live; }).sort(function (a, b) {
      return String(a.publishDate || "9999").localeCompare(String(b.publishDate || "9999"));
    });
    if (mode === "name") return list.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (mode === "oldest") return live.slice().reverse().concat(soon);
    return live.concat(soon);
  }

  // ---------------------------------------------------------------
  // Browser: search, category filters, sort
  // ---------------------------------------------------------------
  function initLibrary() {
    var grid = document.getElementById("libGrid");
    if (!grid) return;

    var input = document.getElementById("libSearch");
    var filters = document.getElementById("libFilters");
    var sortSel = document.getElementById("libSort");
    var empty = document.getElementById("libEmpty");
    var status = document.getElementById("libStatus");
    var heading = document.getElementById("libHead");
    var defaultHeading = heading ? heading.textContent : "";
    var section = document.getElementById("stories");
    var cats = usedCategories();
    // Optional data-limit="3": show the newest N stories until a search
    // or category filter is applied; #libViewAll (if present) is then
    // shown only when the library holds more than N. Without a limit
    // (homepage carousel) every story is listed and #libViewAll stays
    // as written in the page.
    var limit = Number(grid.getAttribute("data-limit")) || 0;
    var viewAll = document.getElementById("libViewAll");
    if (viewAll && limit) viewAll.hidden = !(LIB.stories.length > limit);

    var params = new URLSearchParams(window.location.search);
    var state = {
      q: params.get("q") || "",
      topic: params.get("topic") || "",
      sort: ["name", "oldest"].indexOf(params.get("sort")) !== -1 ? params.get("sort") : "recent",
    };
    if (state.topic && !cats.some(function (c) { return c.key === state.topic; })) state.topic = "";

    if (filters) {
      filters.innerHTML =
        '<button type="button" class="ui-chip" data-topic="">All Stories</button>' +
        cats.map(function (c) {
          return '<button type="button" class="ui-chip" data-topic="' + esc(c.key) + '">' + esc(c.label) + "</button>";
        }).join("");
    }

    if (input) input.value = state.q;
    if (sortSel) sortSel.value = state.sort;

    function syncUrl() {
      var p = new URLSearchParams(window.location.search);
      ["q", "topic", "sort"].forEach(function (k) { p.delete(k); });
      if (state.q.trim()) p.set("q", state.q.trim());
      if (state.topic) p.set("topic", state.topic);
      if (state.sort !== "recent") p.set("sort", state.sort);
      var qs = p.toString();
      history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : "") + window.location.hash);
    }

    function render() {
      var terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      var results = LIB.stories.filter(function (s) {
        if (state.topic && (s.categories || []).indexOf(state.topic) === -1) return false;
        var text = searchText(s);
        return terms.every(function (t) { return text.indexOf(t) !== -1; });
      });
      results = sortStories(results, state.sort);
      if (limit && !state.topic && !terms.length) results = results.slice(0, limit);

      grid.innerHTML = results.map(function (s) { return "<li>" + storyCard(s) + "</li>"; }).join("");
      if (empty) empty.hidden = results.length !== 0;
      if (filters) {
        filters.querySelectorAll(".ui-chip").forEach(function (b) {
          b.setAttribute("aria-pressed", b.getAttribute("data-topic") === state.topic ? "true" : "false");
        });
      }
      if (heading) heading.textContent = state.topic ? categoryLabel(state.topic) + " Stories" : defaultHeading;
      if (status) {
        status.textContent = results.length + (results.length === 1 ? " story" : " stories") +
          (state.q.trim() ? " matching “" + state.q.trim() + "”" : "");
      }
      syncUrl();
    }

    function scrollToLibrary() {
      if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    if (input) {
      input.addEventListener("input", function () { state.q = input.value; render(); });
      if (input.form) {
        input.form.addEventListener("submit", function (e) {
          e.preventDefault();
          state.q = input.value;
          render();
          input.blur();
          scrollToLibrary();
        });
      }
    }
    if (filters) {
      filters.addEventListener("click", function (e) {
        var b = e.target.closest(".ui-chip");
        if (!b) return;
        state.topic = b.getAttribute("data-topic") || "";
        render();
        if (typeof root.C2C_TRACK === "function") root.C2C_TRACK("category_filter_select", { topic: state.topic || "all" });
      });
    }
    if (sortSel) {
      sortSel.addEventListener("change", function () { state.sort = sortSel.value; render(); });
    }

    // Topic cards apply a category filter in place.
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("[data-apply-topic]");
      if (!a) return;
      e.preventDefault();
      state.q = "";
      if (input) input.value = "";
      state.topic = a.getAttribute("data-apply-topic") || "";
      render();
      scrollToLibrary();
    });

    render();
  }

  var UI = {
    esc: esc,
    storyUrl: storyUrl,
    view: view,
    setStatus: setStatus,
    liveStories: liveStories,
    shortDate: shortDate,
    longDate: longDate,
    category: category,
    categoryLabel: categoryLabel,
    usedCategories: usedCategories,
    countFor: countFor,
    firstSentence: firstSentence,
    isoDuration: isoDuration,
    thumbMedia: thumbMedia,
    wordmarkHtml: wordmarkHtml,
    storyCard: storyCard,
    topicCard: topicCard,
    sortStories: sortStories,
    initLibrary: initLibrary,
    library: LIB,
  };

  if (isNode) {
    module.exports = UI;
  } else {
    root.C2C = UI;
    document.addEventListener("DOMContentLoaded", initLibrary);
  }
})(this);
