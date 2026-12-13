/**
 * Crash2Claim — Story library components
 * -----------------------------------------------------------------
 * Shared by the browser (homepage "/" and "/stories") and by
 * tools/build-stories.js (static story pages, static card markup),
 * so a card looks identical wherever it is rendered.
 *
 *   UI.storyCard(story)   one clickable story card
 *   UI.topicCard(cat, n)  one "Explore by Topic" card
 *   UI.initLibrary()      search + category filters + sort on any page
 *                         that has #libGrid (homepage, /stories)
 *
 * Reads the story data from story-library.js. No lead logic, form
 * submission or network calls live here.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var LIB =
    typeof module !== "undefined" && module.exports
      ? require("./story-library.js")
      : root.C2C_LIBRARY || { categories: [], stories: [] };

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

  function storyUrl(s) {
    return "/stories/" + s.slug;
  }

  // Story thumbnail path, or null (-> neutral placeholder tile).
  function thumb(s, size) {
    if (!s.thumbnail) return null;
    return size === "small" ? s.thumbnail.replace(/\.jpg$/, "-640.jpg") : s.thumbnail;
  }

  // 16:9 media area: the story's own thumbnail, or a neutral branded
  // placeholder with no person in it.
  function thumbMedia(s, sizes) {
    var big = thumb(s), small = thumb(s, "small");
    if (!big) {
      return (
        '<div class="ui-ph" aria-hidden="true">' +
          '<span class="ui-ph-brand">Crash<span>2</span>Claim</span>' +
          '<span class="ui-ph-bar"></span>' +
          '<span class="ui-ph-title">' + esc(s.title) + "</span>" +
          '<span class="ui-ph-who">' + esc(s.name) + " &middot; " + esc(s.state) + "</span>" +
        "</div>"
      );
    }
    return (
      '<img src="' + esc(small) + '" srcset="' + esc(small) + " 640w, " + esc(big) + ' 1280w"' +
      ' sizes="' + (sizes || "(max-width: 640px) 100vw, (max-width: 1100px) 33vw, 380px") + '" width="640" height="360" alt="" loading="lazy" decoding="async">'
    );
  }

  function category(key) {
    for (var i = 0; i < LIB.categories.length; i++) {
      if (LIB.categories[i].key === key) return LIB.categories[i];
    }
    return null;
  }

  function categoryLabel(key) {
    var c = category(key);
    return c ? c.label : key;
  }

  // Categories that at least one story uses, in CATEGORIES order.
  function usedCategories() {
    return LIB.categories.filter(function (c) {
      return countFor(c.key) > 0;
    });
  }

  function countFor(key) {
    return LIB.stories.filter(function (s) {
      return (s.categories || []).indexOf(key) !== -1;
    }).length;
  }

  function firstSentence(text) {
    var m = String(text || "").match(/^.*?[.!?](\s|$)/);
    return m ? m[0].trim() : String(text || "");
  }

  // ISO 8601 duration for structured data: "4:43" -> "PT4M43S"
  function isoDuration(d) {
    var p = String(d || "").split(":").map(Number);
    if (p.length === 2) return "PT" + p[0] + "M" + p[1] + "S";
    if (p.length === 3) return "PT" + p[0] + "H" + p[1] + "M" + p[2] + "S";
    return null;
  }

  var PLAY_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.6v10.8a.7.7 0 0 0 1.07.6l8.4-5.4a.7.7 0 0 0 0-1.2l-8.4-5.4A.7.7 0 0 0 9 6.6z"/></svg>';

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
  function storyCard(s, opts) {
    var h = (opts && opts.heading) || "h3";
    return (
      '<a class="ui-card" href="' + esc(storyUrl(s)) + '">' +
        '<div class="ui-thumb">' +
          thumbMedia(s) +
          '<span class="ui-play" aria-hidden="true">' + PLAY_SVG + "</span>" +
          '<span class="ui-duration">' + PLAY_SVG + (s.duration ? '<span class="ui-sr">Video length </span>' + esc(s.duration) : "Watch") + "</span>" +
        "</div>" +
        '<div class="ui-card-body">' +
          '<p class="ui-card-type">' + esc(s.accidentType) + "</p>" +
          "<" + h + ' class="ui-card-title">' + esc(s.title) + "</" + h + ">" +
          '<p class="ui-card-meta">' + esc(s.name) + " &middot; " + esc(s.state) + "</p>" +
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

  // "recent": the order of story-library.js (newest first).
  function sortStories(list, mode) {
    var arr = list.slice();
    if (mode === "name") {
      arr.sort(function (a, b) {
        return a.name.localeCompare(b.name);
      });
    } else if (mode === "oldest") {
      arr.reverse();
    }
    return arr;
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

    var topics = document.getElementById("libTopics");
    if (topics) {
      topics.innerHTML = cats.map(function (c) { return topicCard(c, countFor(c.key)); }).join("");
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
      input.addEventListener("input", function () {
        state.q = input.value;
        render();
      });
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
      });
    }
    if (sortSel) {
      sortSel.addEventListener("change", function () {
        state.sort = sortSel.value;
        render();
      });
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
    thumb: thumb,
    thumbMedia: thumbMedia,
    category: category,
    categoryLabel: categoryLabel,
    usedCategories: usedCategories,
    countFor: countFor,
    firstSentence: firstSentence,
    isoDuration: isoDuration,
    storyCard: storyCard,
    topicCard: topicCard,
    sortStories: sortStories,
    initLibrary: initLibrary,
    library: LIB,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = UI;
  } else {
    root.C2C = UI;
    document.addEventListener("DOMContentLoaded", initLibrary);
  }
})(this);
