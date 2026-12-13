/**
 * Crash2Claim — Story library (single source of truth)
 * -----------------------------------------------------------------
 * Every story card on the site, the story search on "/" and
 * "/stories", the topic cards, the static story pages
 * (/stories/<slug>) and sitemap.xml are built from this one file.
 *
 * ADDING AN INTERVIEW
 *   1. Copy one entry in STORIES (newest first: the order here is the
 *      "Most recent" order) and fill in the fields below.
 *   2. Save the YouTube thumbnail:  node tools/fetch-thumbnails.js
 *   3. Rebuild the story pages:     node tools/build-stories.js
 *   4. Commit everything (story-pages/, sitemap.xml, index.html,
 *      stories.html, images/stories/).
 *
 * FIELDS
 *   slug        URL: /stories/<slug>. Lowercase + hyphens. Never change
 *               it once published (it is the permanent page address).
 *   name        Participant's first name, as they agreed to be shown.
 *   state       U.S. state.
 *   title       Headline (card, page <h1>).
 *   videoTitle  Exact YouTube video title (structured data). null =
 *               the headline is used.
 *   accidentType  Short label shown above the headline.
 *   categories  Keys from CATEGORIES. Only add a category the
 *               interview actually covers.
 *   youtubeId   The 11-character YouTube video ID.
 *   duration    Real video length "m:ss".
 *   uploadDate  YouTube publish date "YYYY-MM-DD" (structured data).
 *               null = left out until known.
 *   summary     Factual description of the interview. Only include what
 *               the interview actually says.
 *   thumbnail   Path of the story's 16:9 thumbnail (1280x720 .jpg; a
 *               640px "-640.jpg" copy next to it is used on cards).
 *               ONLY the story's own YouTube thumbnail or a frame from
 *               its own interview video. Never stock photos, AI images,
 *               images found online or photos of anyone else.
 *               null = neutral Crash2Claim placeholder (no person).
 *               tools/fetch-thumbnails.js saves the YouTube thumbnail
 *               and prints the path to put here.
 *
 * Never add a story, quote, duration or link that isn't real.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  // Category keys are used in URLs (/?topic=<key>). A category only
  // appears (filter chip, topic card) once a story uses it.
  var CATEGORIES = [
    { key: "rear-end", label: "Rear-End", topic: "Rear-End Collisions", text: "Crashes where another driver hit from behind.", icon: "rear" },
    { key: "weather-related", label: "Weather Related", topic: "Weather & Road Conditions", text: "Rain, ice, snow and losing control of the car.", icon: "weather" },
    { key: "insurance", label: "Insurance", topic: "Insurance & Claims", text: "Adjusters, paperwork and how claims played out.", icon: "insurance" },
    { key: "total-loss", label: "Total Loss", topic: "Total Loss & Repairs", text: "When a car is totaled or repaired, and what happens next.", icon: "car" },
    { key: "recovery", label: "Recovery", topic: "Injury & Recovery", text: "Treatment, time off work and getting back to everyday life.", icon: "recovery" },
  ];

  var STORIES = [
    {
      slug: "taylor-hydroplaned-into-a-telephone-pole",
      name: "Taylor",
      state: "Wisconsin",
      title: "I Hydroplaned Into a Telephone Pole",
      videoTitle: "I Hydroplaned Into a Telephone Pole | Taylor's Story",
      accidentType: "Weather related",
      categories: ["weather-related"],
      youtubeId: "goRcD27cXiE",
      duration: "4:43",
      uploadDate: null,
      thumbnail: "/images/stories/taylor-hydroplaned-into-a-telephone-pole.jpg",
      summary: "Taylor, from Wisconsin, hydroplaned on ice and crashed into a telephone pole. In this full-length interview, Taylor tells the story in their own words.",
    },
    {
      slug: "max-rear-ended-at-a-crosswalk",
      name: "Max",
      state: "Massachusetts",
      title: "Rear-Ended at a Crosswalk",
      videoTitle: null, // video is private on YouTube; fill in once public
      accidentType: "Rear-end collision",
      categories: ["rear-end"],
      youtubeId: "wDv6n8mVzOA",
      duration: "2:27",
      uploadDate: null,
      thumbnail: null, // video is private on YouTube: no authentic thumbnail yet
      summary: "Max, from Massachusetts, was rear-ended at a crosswalk. In this full-length interview, Max tells the story in their own words.",
    },
    {
      slug: "auriel-car-totaled-after-minor-damage",
      name: "Auriel",
      state: "Illinois",
      title: "Car Totaled After Minor Damage",
      videoTitle: null, // video is private on YouTube; fill in once public
      accidentType: "Total loss",
      categories: ["total-loss"],
      youtubeId: "iTfU25ix7K8",
      duration: "4:02",
      uploadDate: null,
      thumbnail: null, // video is private on YouTube: no authentic thumbnail yet
      summary: "Auriel, from Illinois, had a car declared a total loss after what looked like minor damage. In this full-length interview, Auriel tells the story in their own words.",
    },
  ];

  var LIBRARY = { site: "https://crash2claim.com", categories: CATEGORIES, stories: STORIES };

  if (typeof module !== "undefined" && module.exports) module.exports = LIBRARY;
  else root.C2C_LIBRARY = LIBRARY;
})(this);
