/**
 * Crash2Claim — Mobile redesign interactivity (Phase 1)
 * -----------------------------------------------------------------
 * Drives the mobile homepage ("/": featured interview + More stories)
 * and the story search page ("/stories"). Reads story data from
 * stories-data.js.
 *
 *   - Mobile hamburger menu
 *   - Story card rendering (featured card, grid, search list)
 *   - /stories search + topic filters
 *   - Video player component: plays a story's videoSrc in place
 *
 * No lead logic, form submission or network calls live here; the
 * application flow stays entirely in /apply (apply-app.js).
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var STORIES = window.C2C_STORIES || [];
  var TOPICS = window.C2C_TOPICS || {};

  document.addEventListener("DOMContentLoaded", function () {
    initMenu();
    initFeatured();
    initSearch();
    initVideoPlayers(document);
  });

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

  function byPlacement(p) {
    return STORIES.filter(function (s) {
      return (s.placements || []).indexOf(p) !== -1;
    });
  }

  function playIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.6-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z"/></svg>';
  }

  // Thumbnail + play button. Becomes a player when videoSrc is set.
  function videoMarkup(story, variant) {
    return (
      '<div class="m-video m-video--' + variant + '" data-video-src="' + esc(story.videoSrc || "") + '">' +
        '<img class="m-video-img" src="' + esc(story.thumbnail) + '" alt=""' +
          (story.thumbnailPosition ? ' style="object-position:' + esc(story.thumbnailPosition) + '"' : "") +
          ' decoding="async">' +
        (story.sample ? '<span class="m-sample-badge">Sample</span>' : "") +
        (variant === "featured" ? '<span class="m-video-shade" aria-hidden="true"></span>' : "") +
        '<button type="button" class="m-play m-play--' + (variant === "list" ? "ghost" : "orange") + '" aria-label="Play video: ' + esc(story.title) + '">' + playIcon() + "</button>" +
        (story.duration ? '<span class="m-duration">' + esc(story.duration) + "</span>" : "") +
        (variant === "featured"
          ? '<div class="m-featured-caption"><h2 class="m-featured-title">' + esc(story.title) + '</h2><span class="m-accent-line" aria-hidden="true"></span></div>'
          : "") +
      "</div>"
    );
  }

  function tagsMarkup(story) {
    return (story.topics || [])
      .map(function (t) {
        return '<li class="m-tag">' + esc(TOPICS[t] || t) + "</li>";
      })
      .join("");
  }

  // ---------------------------------------------------------------
  // Mobile hamburger menu
  // ---------------------------------------------------------------
  function initMenu() {
    var btn = document.getElementById("mMenuBtn");
    var menu = document.getElementById("mMenu");
    if (!btn || !menu) return;

    function setOpen(open) {
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      btn.classList.toggle("is-open", open);
    }

    btn.addEventListener("click", function () {
      setOpen(menu.hidden);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) {
        setOpen(false);
        btn.focus();
      }
    });
    menu.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        setOpen(false);
      });
    });
  }

  // ---------------------------------------------------------------
  // /stories: story list, search and topic filters
  // ---------------------------------------------------------------
  function initSearch() {
    var list = document.getElementById("mStoryList");
    if (!list) return;

    var input = document.getElementById("mSearch");
    var empty = document.getElementById("mStoryEmpty");
    var status = document.getElementById("mStoryStatus");
    var chips = document.querySelectorAll(".m-topic");
    var activeTopic = null;

    function searchText(s) {
      return [s.title, s.description, s.accidentType]
        .concat((s.topics || []).map(function (t) { return TOPICS[t] || t; }))
        .concat(s.topics || [])
        .join(" ")
        .toLowerCase();
    }

    function render() {
      var q = (input && input.value ? input.value : "").trim().toLowerCase();
      var terms = q.split(/\s+/).filter(Boolean);
      var filtering = terms.length > 0 || activeTopic;

      // Default view = stories placed in "list". While searching or
      // filtering, search every story in the data file.
      var pool = filtering ? STORIES : byPlacement("list");
      var results = pool.filter(function (s) {
        if (activeTopic && (s.topics || []).indexOf(activeTopic) === -1) return false;
        var text = searchText(s);
        return terms.every(function (t) { return text.indexOf(t) !== -1; });
      });

      list.innerHTML = results
        .map(function (s) {
          return (
            '<li><article class="m-story-card">' +
              videoMarkup(s, "list") +
              '<div class="m-story-body">' +
                '<h3 class="m-story-title">' + esc(s.title) + "</h3>" +
                '<p class="m-story-desc">' + esc(s.description) + "</p>" +
                '<ul class="m-tags" aria-label="Topics">' + tagsMarkup(s) + "</ul>" +
              "</div>" +
            "</article></li>"
          );
        })
        .join("");

      if (empty) empty.hidden = results.length !== 0;
      if (status) {
        status.textContent = filtering
          ? results.length + (results.length === 1 ? " story found" : " stories found")
          : "";
      }
      initVideoPlayers(list);
    }

    if (input) {
      input.addEventListener("input", render);
      var form = input.form;
      if (form) {
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          render();
          input.blur();
        });
      }
    }

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        var topic = chip.getAttribute("data-topic");
        activeTopic = activeTopic === topic ? null : topic;
        chips.forEach(function (c) {
          c.setAttribute("aria-pressed", c.getAttribute("data-topic") === activeTopic ? "true" : "false");
        });
        render();
      });
    });

    render();
  }

  // ---------------------------------------------------------------
  // Homepage: featured card + "More stories" grid
  // ---------------------------------------------------------------
  function initFeatured() {
    var featured = document.getElementById("mFeatured");
    var grid = document.getElementById("mMoreGrid");

    if (featured) {
      var f = byPlacement("featured")[0];
      if (f) featured.innerHTML = videoMarkup(f, "featured");
    }

    if (grid) {
      grid.innerHTML = byPlacement("more")
        .map(function (s) {
          return (
            '<li><article class="m-grid-card">' +
              videoMarkup(s, "grid") +
              '<h3 class="m-grid-title">' + esc(s.title) + "</h3>" +
            "</article></li>"
          );
        })
        .join("");
    }
  }

  // ---------------------------------------------------------------
  // Video player component
  // ---------------------------------------------------------------
  // Each .m-video carries data-video-src. When a real interview URL
  // is added in stories-data.js, tapping play swaps the thumbnail for
  // an inline player (HTML5 <video> for files, an iframe for YouTube /
  // Vimeo). Until then the play button shows a brief notice.
  function embedUrl(src) {
    var m = src.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
    if (m) return "https://www.youtube-nocookie.com/embed/" + m[1] + "?autoplay=1&playsinline=1&rel=0";
    m = src.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (m) return "https://player.vimeo.com/video/" + m[1] + "?autoplay=1";
    return null;
  }

  function initVideoPlayers(root) {
    root.querySelectorAll(".m-video:not([data-ready])").forEach(function (box) {
      box.setAttribute("data-ready", "1");
      var btn = box.querySelector(".m-play");
      if (!btn) return;

      btn.addEventListener("click", function () {
        var src = box.getAttribute("data-video-src");
        if (!src) {
          showNotice(box);
          return;
        }
        var img = box.querySelector(".m-video-img");
        var embed = embedUrl(src);
        var player;
        if (embed) {
          player = document.createElement("iframe");
          player.src = embed;
          player.allow = "autoplay; fullscreen; picture-in-picture";
          player.allowFullscreen = true;
          player.title = btn.getAttribute("aria-label");
        } else {
          player = document.createElement("video");
          player.src = src;
          player.controls = true;
          player.autoplay = true;
          player.playsInline = true;
          if (img) player.poster = img.getAttribute("src");
        }
        player.className = "m-video-player";
        box.classList.add("is-playing");
        box.appendChild(player);
        if (player.play) {
          var p = player.play();
          if (p && p.catch) p.catch(function () {});
        }
      });
    });
  }

  function showNotice(box) {
    var n = box.querySelector(".m-video-notice");
    if (!n) {
      n = document.createElement("span");
      n.className = "m-video-notice";
      n.setAttribute("role", "status");
      n.textContent = "Video coming soon";
      box.appendChild(n);
    }
    n.classList.remove("is-visible");
    void n.offsetWidth;
    n.classList.add("is-visible");
    clearTimeout(n._t);
    n._t = setTimeout(function () {
      n.classList.remove("is-visible");
    }, 1800);
  }
})();
