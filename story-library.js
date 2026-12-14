/**
 * Story library — the single source of truth for every interview
 * -----------------------------------------------------------------
 * Story cards, search, filters, topic cards, the static story pages
 * (/stories/<slug>), sitemap.xml and the scheduled-publishing check
 * are all built from this file.
 *
 * ADDING AN INTERVIEW
 *   1. Add an entry at the TOP of STORIES (newest first).
 *   2. If the YouTube video is scheduled, set publishDate to the day it
 *      goes public. Nothing else to do: the site shows a "Coming <date>"
 *      card until YouTube confirms the video is public, then the
 *      hourly publish check (netlify/functions/publish-check.js)
 *      rebuilds the site and the story goes live with its YouTube
 *      thumbnail, embed, sitemap entry and structured data.
 *   3. Commit and push. Netlify runs `node tools/build.js` on deploy.
 *
 * FIELDS
 *   slug         Internal ID (tracking, status, image file names) and,
 *                unless urlSlug is set, the URL /stories/<slug>.
 *                Lowercase + hyphens. Never change it once published.
 *                Story image files are named after the public URL.
 *   name         Participant's first name, as they agreed to be shown.
 *   state        U.S. state.
 *   title        Headline (card, page <h1>).
 *   accidentType Short label shown above the headline.
 *   categories   Keys from CATEGORIES. Only add a category the
 *                interview actually covers.
 *   youtubeId    The 11-character YouTube video ID.
 *   publishDate  "YYYY-MM-DD" the video is scheduled to go public, or
 *                null if it is already public. A story is only shown
 *                as available when this date has arrived AND YouTube
 *                confirms the video is public.
 *   duration     Real video length "m:ss".
 *   summary      Factual description. Only include what the interview
 *                actually says.
 *   urlSlug      Public URL /stories/<urlSlug>. NEVER include the
 *                participant's name in a story URL: for new stories
 *                make slug itself name-free (e.g. "rear-ended-at-a-
 *                crosswalk"). The build warns if a URL contains the
 *                name. Changing it later: set urlSlug and the old
 *                address is redirected automatically.
 *   useYouTubeTitle  Optional. false = the site always uses its own
 *                title and never imports or stores the YouTube video
 *                title (privacy: e.g. a display name differs).
 *   thumbTitle   Optional. Short headline for the branded thumbnail
 *                (shown in uppercase). Use the exact headline printed
 *                on the video's YouTube thumbnail. Defaults to title.
 *   thumbnailPhoto  Optional. Set to false if the YouTube thumbnail
 *                does not follow the branded template (photo on the
 *                right 45%); the card then shows the navy panel only.
 *
 * Filled in automatically by tools/build.js (story-status.json), never
 * typed by hand:
 *   - whether the video is public, its exact YouTube title
 *   - its YouTube publication date (needs YOUTUBE_API_KEY)
 *   - its thumbnail: ONLY the video's own YouTube thumbnail, saved to
 *     images/stories/<slug>.jpg. Never replace it with stock photos,
 *     AI images, images found online or photos of anyone else. Until
 *     it exists, a neutral placeholder with no person is shown.
 *
 * Never add a story, quote, duration, date or link that isn't real.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  // Category keys are used in URLs (/?topic=<key>). A category only
  // appears (filter chip, topic card) once a published story uses it.
  // "guide" links a category to a resource page (internal linking).
  var CATEGORIES = [
    { key: "rear-end", label: "Rear-End", topic: "Rear-End Collisions", icon: "rear", guide: "legal" },
    { key: "weather-related", label: "Weather Related", topic: "Weather & Road Conditions", icon: "weather", guide: "auto-insurance" },
    { key: "insurance", label: "Insurance", topic: "Insurance & Claims", icon: "insurance", guide: "auto-insurance" },
    { key: "total-loss", label: "Total Loss", topic: "Total Loss & Repairs", icon: "car", guide: "auto-insurance" },
    { key: "recovery", label: "Recovery", topic: "Injury & Recovery", icon: "recovery", guide: "legal" },
  ];

  var STORIES = [
    {
      slug: "auriel-car-totaled-after-minor-damage",
      name: "Auriel",
      state: "Illinois",
      title: "Car Totaled After Minor Damage",
      accidentType: "Total loss",
      categories: ["total-loss"],
      youtubeId: "iTfU25ix7K8",
      publishDate: "2026-12-16",
      duration: "4:02",
      summary: "Auriel, from Illinois, had a car declared a total loss after what looked like minor damage. In this full-length interview, Auriel tells the story in their own words.",
    },
    {
      slug: "max-rear-ended-at-a-crosswalk",
      name: "Mathew",
      urlSlug: "rear-ended-at-a-crosswalk",
      useYouTubeTitle: false,
      state: "Massachusetts",
      title: "Rear-Ended at a Crosswalk",
      accidentType: "Rear-end collision",
      categories: ["rear-end"],
      youtubeId: "wDv6n8mVzOA",
      publishDate: "2026-12-14",
      duration: "2:27",
      summary: "Mathew, from Massachusetts, was rear-ended at a crosswalk. In this full-length interview, Mathew tells the story in their own words.",
    },
    {
      slug: "taylor-hydroplaned-into-a-telephone-pole",
      name: "Taylor",
      state: "Wisconsin",
      title: "I Hydroplaned Into a Telephone Pole",
      accidentType: "Weather related",
      categories: ["weather-related"],
      youtubeId: "goRcD27cXiE",
      publishDate: null,
      duration: "4:43",
      thumbTitle: "Hydroplaned on Ice",
      summary: "Taylor, from Wisconsin, hydroplaned on ice and crashed into a telephone pole. In this full-length interview, Taylor tells the story in their own words.",
    },
  ];

  var LIBRARY = { categories: CATEGORIES, stories: STORIES };

  if (typeof module !== "undefined" && module.exports) module.exports = LIBRARY;
  else root.C2C_LIBRARY = LIBRARY;
})(this);
