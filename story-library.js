/**
 * Crash2Claim — Story library (real interviews)
 * -----------------------------------------------------------------
 * Single source of truth for the desktop/tablet homepage story grid
 * ("/") and the individual story pages ("/stories/<slug>").
 * Search and the category filters read this list. To add an
 * interview, copy one entry and fill in the fields.
 *
 * FIELDS
 *   slug          URL of the story page: /stories/<slug>. Lowercase,
 *                 hyphens only, never change once published.
 *   name          Participant's first name, as they agreed to be shown.
 *   state         U.S. state.
 *   title         Card / page headline.
 *   accidentType  Short label shown above the headline (and searched).
 *   categories    Filter keys from CATEGORIES below. Only add a
 *                 category the interview actually covers.
 *   status        "published" or "scheduled".
 *   publishDate   "YYYY-MM-DD". For scheduled stories the card shows
 *                 "Coming <date>". Optional for published stories
 *                 (used for "Most recent" sorting).
 *   youtubeUrl    The real YouTube link. Leave null until it exists.
 *                 Playback and the story-page link are ONLY enabled
 *                 when this is set AND the story is published (or its
 *                 publishDate has arrived).
 *   thumbnail     Real interview still (16:9). If null and youtubeUrl
 *                 is set, the YouTube thumbnail is used. If both are
 *                 null, a plain Crash2Claim placeholder tile is shown.
 *   duration      Real video length "m:ss". Leave null until known.
 *   summary       Optional short description for the story page.
 *
 * Never add a story, quote, duration or link that isn't real.
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  var CATEGORIES = [
    { key: "rear-end", label: "Rear-End" },
    { key: "weather-related", label: "Weather Related" },
    { key: "insurance", label: "Insurance" },
    { key: "total-loss", label: "Total Loss" },
    { key: "recovery", label: "Recovery" },
  ];

  var STORIES = [
    {
      slug: "taylor-hydroplaned-into-a-telephone-pole",
      name: "Taylor",
      state: "Wisconsin",
      title: "I Hydroplaned Into a Telephone Pole",
      accidentType: "Weather related",
      categories: ["weather-related"],
      status: "published",
      publishDate: null,
      youtubeUrl: null, // TODO: add Taylor's real YouTube link to enable playback + story page
      thumbnail: null,
      duration: null,
      summary: null,
    },
    {
      slug: "max-rear-ended-at-a-crosswalk",
      name: "Max",
      state: "Massachusetts",
      title: "Rear-Ended at a Crosswalk",
      accidentType: "Rear-end collision",
      categories: ["rear-end"],
      status: "scheduled",
      publishDate: "2026-12-14",
      youtubeUrl: null,
      thumbnail: "/images/interviews/max-story.jpg",
      duration: null,
      summary: null,
    },
    {
      slug: "auriel-car-totaled-after-minor-damage",
      name: "Auriel",
      state: "Illinois",
      title: "Car Totaled After Minor Damage",
      accidentType: "Total loss",
      categories: ["total-loss"],
      status: "scheduled",
      publishDate: "2026-12-16",
      youtubeUrl: null,
      thumbnail: null,
      duration: null,
      summary: null,
    },
  ];

  window.C2C_LIBRARY = { categories: CATEGORIES, stories: STORIES };
})();
