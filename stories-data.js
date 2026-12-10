/**
 * Crash2Claim — Story data (mobile redesign, Phase 1)
 * -----------------------------------------------------------------
 * Single source of truth for the stories shown on the mobile
 * homepage ("/") and the Featured Interviews page ("/stories").
 * The homepage search and topic filters search this list.
 *
 * ALL ENTRIES BELOW ARE TEMPORARY SAMPLES (sample: true). Thumbnails
 * in /images/placeholders/ are placeholders, and none of these
 * stories has a video yet (videoSrc: null).
 *
 * To publish a real interview, edit or add an entry:
 *   - thumbnail: landscape 16:9 image (960x540 or larger)
 *   - videoSrc:  an .mp4/.webm URL, or a YouTube / Vimeo link.
 *                When set, the play button plays it in place.
 *   - duration:  "m:ss" shown on the thumbnail (optional)
 *   - topics:    any of "insurance", "recovery", "car-repairs"
 *   - placements: where the story appears:
 *       "home"     -> homepage "Sample stories" list
 *       "featured" -> large featured card on /stories (use one)
 *       "more"     -> "More stories" grid on /stories
 * -----------------------------------------------------------------
 */
(function () {
  "use strict";

  window.C2C_TOPICS = {
    insurance: "Insurance",
    recovery: "Recovery",
    "car-repairs": "Car repairs",
  };

  window.C2C_STORIES = [
    {
      id: "insurance-process",
      sample: true,
      title: "How I dealt with the insurance process after my crash",
      description:
        "A sample story exploring insurance negotiations following a rear-end crash.",
      accidentType: "Rear-end crash",
      topics: ["insurance", "car-repairs"],
      thumbnail: "/images/placeholders/story-insurance.webp",
      duration: "4:26",
      videoSrc: null,
      placements: ["home"],
    },
    {
      id: "recovery-journey",
      sample: true,
      title: "My recovery journey after a serious crash",
      description:
        "A sample story exploring injuries, rehabilitation and returning to everyday life after an accident.",
      accidentType: "Serious crash",
      topics: ["recovery", "insurance"],
      thumbnail: "/images/placeholders/story-recovery.webp",
      duration: "5:18",
      videoSrc: null,
      placements: ["home"],
    },
    {
      id: "car-totaled",
      sample: true,
      title: "My car was totaled. What now?",
      description:
        "A sample story about what happens after a car is declared a total loss.",
      accidentType: "Total loss",
      topics: ["insurance", "car-repairs"],
      thumbnail: "/images/placeholders/featured-totaled.webp",
      duration: null,
      videoSrc: null,
      placements: ["featured"],
    },
    {
      id: "road-to-recovery",
      sample: true,
      title: "The road to recovery: Getting back on my feet after the crash",
      description: "A sample story about physical recovery after a crash.",
      accidentType: "Injury crash",
      topics: ["recovery"],
      thumbnail: "/images/placeholders/story-road-to-recovery.webp",
      duration: null,
      videoSrc: null,
      placements: ["more"],
    },
    {
      id: "dealing-with-insurance",
      sample: true,
      title: "Dealing with insurance: What I wish I knew sooner",
      description: "A sample story about lessons learned from an insurance claim.",
      accidentType: "Insurance claim",
      topics: ["insurance"],
      thumbnail: "/images/placeholders/story-dealing-with-insurance.webp",
      duration: null,
      videoSrc: null,
      placements: ["more"],
    },
  ];
})();
