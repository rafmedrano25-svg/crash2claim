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
 *      hourly publish checks (netlify/functions/publish-check.js
 *      and .github/workflows/publish-stories.yml) rebuild the site
 *      and the story goes live with its YouTube thumbnail, embed,
 *      sitemap entry and structured data.
 *   3. Commit and push. Netlify runs `node tools/build.js` on deploy.
 *
 * FIELDS
 *   slug         The story's permanent ID AND its URL: /stories/<slug>.
 *                Also used for tracking, status and image file names.
 *                Lowercase + hyphens, describing the accident, NEVER
 *                the participant's name (e.g. "rear-ended-at-a-
 *                crosswalk"). tools/build.js refuses to build if a slug
 *                contains the participant's name. Never change it once
 *                published; if you ever must, add 301 redirects for the
 *                old page and image addresses in netlify.toml.
 *   name         Participant's first name, as they agreed to be shown.
 *   state        U.S. state. Optional: leave it "" when the state isn't
 *                verified or the participant didn't agree to show it;
 *                cards and pages then show the first name only.
 *   title        Headline (card, page <h1>).
 *   accidentType Short label shown above the headline.
 *   categories   Keys from CATEGORIES (one or more). Only add a category the
 *                interview actually covers.
 *   youtubeId    The 11-character YouTube video ID.
 *   publishDate  "YYYY-MM-DD" the video is scheduled to go public, or
 *                null if it is already public. A story is only shown
 *                as available when this date has arrived AND YouTube
 *                confirms the video is public.
 *   duration     Real video length "m:ss".
 *   summary      Factual description. Only include what the interview
 *                actually says.
 *   useYouTubeTitle  Optional. false = the site always uses its own
 *                title and never imports or stores the YouTube video
 *                title (privacy: e.g. a display name differs).
 *   thumbTitle   Optional. Short headline for the branded thumbnail
 *                (shown in uppercase). Use the exact headline printed
 *                on the video's YouTube thumbnail. Defaults to title.
 *   uploadDate   Optional, normally left out: the build reads the
 *                video's publication time from YouTube by itself. Only
 *                for a video too old to be in the channel's feed, copy
 *                its exact YouTube publication time (ISO 8601 with time
 *                zone, e.g. "2026-12-14T21:00:17+00:00") from the
 *                YouTube Data API. Never type a guessed date.
 *   thumbnailPhoto  Optional. Set to false if the YouTube thumbnail
 *                does not follow the branded template (photo on the
 *                right 45%); the card then shows the navy panel only.
 *
 * Filled in automatically by tools/build.js (story-status.json), never
 * typed by hand:
 *   - whether the video is public, its exact YouTube title
 *   - its real YouTube publication time (VideoObject uploadDate), from
 *     the channel's public feed or the YouTube Data API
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

  // ACCIDENT TYPES: the story filter chips (homepage, /stories) and
  // the tags on each story page, in this display order. Keys are used
  // in URLs (/?topic=<key>). A category only appears once a published
  // story uses it, so types with no stories yet stay hidden and switch
  // on automatically when a story with that key is added below.
  // "guide" links a category to a resource page (internal linking).
  // Educational topics (insurance claims, legal process, ...) are NOT
  // categories: they live in topics.config.js (Explore by Topic).
  var CATEGORIES = [
    { key: "rear-end", label: "Rear-End", topic: "Rear-End Collisions", icon: "rear", guide: "legal" },
    { key: "t-bone", label: "T-Bone", topic: "T-Bone Collisions", icon: "car", guide: "legal" },
    { key: "sideswipe", label: "Sideswipe", topic: "Sideswipe Collisions", icon: "car", guide: "legal" },
    { key: "head-on", label: "Head-On", topic: "Head-On Collisions", icon: "car", guide: "legal" },
    { key: "hit-and-run", label: "Hit & Run", topic: "Hit & Run", icon: "car", guide: "auto-insurance" },
    { key: "weather-related", label: "Weather Related", topic: "Weather & Road Conditions", icon: "weather", guide: "auto-insurance" },
    { key: "total-loss", label: "Total Loss", topic: "Total Loss & Repairs", icon: "car", guide: "auto-insurance" },
    { key: "distracted-driving", label: "Distracted Driving", topic: "Distracted Driving", icon: "car", guide: "legal" },
    { key: "multi-vehicle", label: "Multi-Vehicle", topic: "Multi-Vehicle Crashes", icon: "car", guide: "legal" },
    { key: "motorcycle", label: "Motorcycle", topic: "Motorcycle Accidents", icon: "car", guide: "legal" },
  ];

  var STORIES = [
    {
      slug: "hit-by-a-pickup-with-four-grandkids-in-the-car",
      name: "Ann",
      state: "",
      title: "Hit by a Pickup With My 4 Grandkids in the Car",
      accidentType: "T-bone collision",
      categories: ["t-bone", "total-loss"],
      youtubeId: "hjWlhysFlIk",
      publishDate: null,
      duration: "3:39",
      thumbTitle: "Hit With 4 Grandkids in the Car",
      summary: "Ann was driving four grandkids home from soccer practice when a pickup truck hit the passenger side of the car. In this full-length interview, Ann describes the crash, the moments after it, and the fear, guilt and tears that came later.",
    },
    {
      slug: "sideswiped-into-an-asthma-attack",
      name: "Richard",
      state: "Georgia",
      title: "Sideswiped Into an Asthma Attack",
      accidentType: "Sideswipe collision",
      categories: ["sideswipe"],
      youtubeId: "7qNzADVLMsA",
      publishDate: null,
      duration: "3:43",
      thumbTitle: "The Crash Triggered My Asthma",
      summary: "Richard, from Georgia, was a passenger when a side impact on a two-lane bridge triggered an asthma attack. In this full-length interview, Richard talks about the crash, about months of chiropractic care and injections, and about a long claims process.",
    },
    {
      slug: "car-totaled-after-minor-damage",
      name: "Auriel",
      state: "Illinois",
      title: "Car Totaled After Minor Damage",
      accidentType: "Total loss",
      categories: ["weather-related", "total-loss"],
      youtubeId: "iTfU25ix7K8",
      publishDate: "2026-12-16",
      duration: "4:02",
      summary: "Auriel, from Illinois, had a car declared a total loss after what looked like minor damage. In this full-length interview, Auriel tells the story in their own words.",
    },
    {
      slug: "rear-ended-at-a-crosswalk",
      name: "Max",
      state: "Massachusetts",
      title: "Rear-Ended at a Crosswalk",
      accidentType: "Rear-end collision",
      categories: ["rear-end"],
      youtubeId: "wDv6n8mVzOA",
      publishDate: "2026-12-14",
      duration: "2:27",
      thumbTitle: "He Stopped. They Didn’t.",
      summary: "Max, from Massachusetts, was rear-ended at a crosswalk. In this full-length interview, Max tells the story in their own words.",
    },
    {
      slug: "hydroplaned-into-a-telephone-pole",
      name: "Taylor",
      state: "Wisconsin",
      title: "I Hydroplaned Into a Telephone Pole",
      accidentType: "Weather related",
      categories: ["weather-related", "total-loss"],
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
