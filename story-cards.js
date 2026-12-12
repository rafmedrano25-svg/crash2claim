/**
 * Crash2Claim — Story card component + story library pages
 * -----------------------------------------------------------------
 * Reads window.C2C_LIBRARY (story-library.js).
 *
 *   C2C.storyCard(story)  -> HTML for one reusable story card
 *   Homepage (#dLibrary): search, category filters, sort, card grid,
 *                         resource cards that apply a filter
 *   Story page (#dStory): /stories/<slug> (rewritten to story.html)
 *
 * A story is playable (play button, duration, link to its story page)
 * only when it has a real youtubeUrl AND is published or its
 * publishDate has arrived. Nothing else is ever linked or played.
 * No lead logic, form submission or network calls live here.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var LIB = window.C2C_LIBRARY || { categories: [], stories: [] };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function formatDate(iso) {
    var p = String(iso || "").split("-");
    if (p.length !== 3) return "";
    return MONTHS[parseInt(p[1], 10) - 1] + " " + parseInt(p[2], 10);
  }

  function youtubeId(url) {
    if (!url) return null;
    var m = String(url).match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
    return m ? m[1] : null;
  }

  function isLive(s) {
    return s.status === "published" || (!!s.publishDate && s.publishDate <= todayISO());
  }

  function isPlayable(s) {
    return isLive(s) && !!youtubeId(s.youtubeUrl);
  }

  function thumbSrc(s) {
    if (s.thumbnail) return s.thumbnail;
    var id = youtubeId(s.youtubeUrl);
    return id && isLive(s) ? "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" : null;
  }

  function storyUrl(s) {
    return "/stories/" + s.slug;
  }

  function categoryLabel(key) {
    for (var i = 0; i < LIB.categories.length; i++) {
      if (LIB.categories[i].key === key) return LIB.categories[i].label;
    }
    return key;
  }

  function statusText(s) {
    if (isPlayable(s)) return "Watch story";
    if (!isLive(s) && s.publishDate) return "Coming " + formatDate(s.publishDate);
    if (!isLive(s)) return "Coming soon";
    return "";
  }

  var PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.6-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z"/></svg>';

  function thumbMarkup(s) {
    var src = thumbSrc(s);
    var playable = isPlayable(s);
    return (
      '<div class="d-thumb' + (src ? "" : " d-thumb--placeholder") + '">' +
        (src
          ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async">'
          : '<span class="d-thumb-brand" aria-hidden="true">Crash<span class="d-thumb-badge">2</span>Claim</span>') +
        (playable ? '<span class="d-thumb-play" aria-hidden="true">' + PLAY_SVG + "</span>" : "") +
        (playable && s.duration ? '<span class="d-thumb-duration">' + esc(s.duration) + "</span>" : "") +
      "</div>"
    );
  }

  // ---------------------------------------------------------------
  // Reusable story card
  // ---------------------------------------------------------------
  function storyCard(s) {
    var playable = isPlayable(s);
    var status = statusText(s);
    var body =
      thumbMarkup(s) +
      '<div class="d-card-body">' +
        '<p class="d-card-type">' + esc(s.accidentType) + "</p>" +
        '<h3 class="d-card-title">' + esc(s.title) + "</h3>" +
        '<p class="d-card-meta">' + esc(s.name) + " &middot; " + esc(s.state) + "</p>" +
        (status
          ? '<p class="d-card-status' + (playable ? " d-card-status--watch" : "") + '">' + esc(status) + (playable ? " &rarr;" : "") + "</p>"
          : "") +
      "</div>";
    return playable
      ? '<a class="d-card d-card--link" href="' + esc(storyUrl(s)) + '" aria-label="Watch ' + esc(s.name) + "’s story: " + esc(s.title) + '">' + body + "</a>"
      : '<article class="d-card">' + body + "</article>";
  }

  function searchText(s) {
    return [s.title, s.name, s.state, s.accidentType]
      .concat((s.categories || []).map(categoryLabel))
      .concat(s.categories || [])
      .join(" ")
      .toLowerCase();
  }

  // Most recent: available stories first (newest first), then upcoming
  // stories (soonest first). Ties keep the order in story-library.js.
  function sortStories(list, mode) {
    var arr = list.map(function (s, i) { return { s: s, i: i }; });
    arr.sort(function (a, b) {
      if (mode === "name") return a.s.name.localeCompare(b.s.name) || a.i - b.i;
      var la = isLive(a.s), lb = isLive(b.s);
      if (la !== lb) return la ? -1 : 1;
      var da = a.s.publishDate || "", db = b.s.publishDate || "";
      if (da !== db) {
        if (!da) return 1; // undated stories go last within their group
        if (!db) return -1;
        return la ? (da < db ? 1 : -1) : (da < db ? -1 : 1);
      }
      return a.i - b.i;
    });
    return arr.map(function (x) { return x.s; });
  }

  // ---------------------------------------------------------------
  // Homepage library: search, filters, sort
  // ---------------------------------------------------------------
  function initLibrary() {
    var root = document.getElementById("dLibrary");
    if (!root) return;

    var grid = document.getElementById("dStoryGrid");
    var input = document.getElementById("dSearch");
    var filters = document.getElementById("dFilters");
    var sortSel = document.getElementById("dSort");
    var empty = document.getElementById("dEmpty");
    var status = document.getElementById("dStatus");
    var heading = document.getElementById("dLibraryHead");

    var params = new URLSearchParams(window.location.search);
    var state = {
      q: params.get("q") || "",
      topic: params.get("topic") || "",
      sort: params.get("sort") === "name" ? "name" : "recent",
    };
    if (state.topic && !LIB.categories.some(function (c) { return c.key === state.topic; })) state.topic = "";

    filters.innerHTML =
      '<button type="button" class="d-chip" data-topic="">All Stories</button>' +
      LIB.categories
        .map(function (c) {
          return '<button type="button" class="d-chip" data-topic="' + esc(c.key) + '">' + esc(c.label) + "</button>";
        })
        .join("");

    input.value = state.q;
    sortSel.value = state.sort;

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
      empty.hidden = results.length !== 0;

      filters.querySelectorAll(".d-chip").forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-topic") === state.topic ? "true" : "false");
      });

      heading.textContent = state.topic ? categoryLabel(state.topic) + " Stories" : "Latest Accident Stories";
      status.textContent = results.length + (results.length === 1 ? " story" : " stories") +
        (state.q.trim() ? " matching “" + state.q.trim() + "”" : "");
      syncUrl();
    }

    function setTopic(t) {
      state.topic = t || "";
      render();
    }

    input.addEventListener("input", function () {
      state.q = input.value;
      render();
    });
    input.form.addEventListener("submit", function (e) {
      e.preventDefault();
      state.q = input.value;
      render();
      document.getElementById("stories").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    filters.addEventListener("click", function (e) {
      var b = e.target.closest(".d-chip");
      if (b) setTopic(b.getAttribute("data-topic"));
    });
    sortSel.addEventListener("change", function () {
      state.sort = sortSel.value;
      render();
    });

    // Resource / topic cards elsewhere on the page apply a filter.
    document.querySelectorAll("[data-apply-topic]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        state.q = "";
        input.value = "";
        setTopic(a.getAttribute("data-apply-topic"));
        document.getElementById("stories").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    render();
  }

  // ---------------------------------------------------------------
  // Story page: /stories/<slug>
  // ---------------------------------------------------------------
  function initStoryPage() {
    var root = document.getElementById("dStory");
    if (!root) return;

    var m = window.location.pathname.match(/^\/stories\/([a-z0-9-]+)\/?$/);
    var slug = m ? m[1] : new URLSearchParams(window.location.search).get("id");
    var story = null;
    LIB.stories.forEach(function (s) { if (s.slug === slug) story = s; });

    function setRobots(v) {
      var tag = document.querySelector('meta[name="robots"]');
      if (!tag) {
        tag = document.createElement("meta");
        tag.name = "robots";
        document.head.appendChild(tag);
      }
      tag.content = v;
    }

    if (!story) {
      setRobots("noindex");
      document.title = "Story not found | Crash2Claim";
      root.innerHTML =
        '<div class="d-story-missing"><h1 class="d-story-title">Story not found</h1>' +
        '<p>This story doesn’t exist or hasn’t been published yet.</p>' +
        '<a class="hp-btn hp-btn-primary" href="/#stories">Browse all stories</a></div>';
      return;
    }

    var playable = isPlayable(story);
    var id = youtubeId(story.youtubeUrl);
    var pageTitle = story.title + " — " + story.name + ", " + story.state + " | Crash2Claim";
    var desc = story.summary || story.name + " from " + story.state + " shares their story: " + story.title + ".";
    document.title = pageTitle;
    var md = document.querySelector('meta[name="description"]');
    if (md) md.content = desc;
    var canon = document.querySelector('link[rel="canonical"]');
    if (canon) canon.href = "https://crash2claim.com" + storyUrl(story);
    if (!playable) setRobots("noindex");

    var media = playable
      ? '<div class="d-story-player"><iframe src="https://www.youtube-nocookie.com/embed/' + esc(id) + '?rel=0" title="' + esc(story.title) +
        '" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>'
      : '<div class="d-story-player d-story-player--pending">' + thumbMarkup(story) +
        '<p class="d-story-pending">' + esc(statusText(story) || "Video coming soon") + "</p></div>";

    var others = sortStories(LIB.stories.filter(function (s) { return s !== story; }), "recent");

    root.innerHTML =
      '<nav class="d-crumbs" aria-label="Breadcrumb"><a href="/#stories">Stories</a> <span aria-hidden="true">/</span> <span>' + esc(story.name) + "</span></nav>" +
      media +
      '<div class="d-story-head">' +
        '<p class="d-card-type">' + esc(story.accidentType) + "</p>" +
        '<h1 class="d-story-title">' + esc(story.title) + "</h1>" +
        '<p class="d-story-meta">' + esc(story.name) + " &middot; " + esc(story.state) +
          (playable && story.duration ? " &middot; " + esc(story.duration) : "") + "</p>" +
        (story.summary ? '<p class="d-story-summary">' + esc(story.summary) + "</p>" : "") +
        '<ul class="d-story-tags">' + (story.categories || []).map(function (c) {
          return '<li><a class="d-chip" href="/?topic=' + esc(c) + '#stories">' + esc(categoryLabel(c)) + "</a></li>";
        }).join("") + "</ul>" +
      "</div>" +
      (others.length
        ? '<section class="d-story-more" aria-labelledby="dMoreHead"><h2 class="d-h2" id="dMoreHead">More stories</h2>' +
          '<ul class="d-grid">' + others.map(function (s) { return "<li>" + storyCard(s) + "</li>"; }).join("") + "</ul></section>"
        : "");
  }

  window.C2C = { storyCard: storyCard, isPlayable: isPlayable, isLive: isLive, youtubeId: youtubeId };

  document.addEventListener("DOMContentLoaded", function () {
    initLibrary();
    initStoryPage();
  });
})();
