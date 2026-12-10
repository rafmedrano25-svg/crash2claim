/**
 * Crash2Claim — Story data (mobile redesign)
 * -----------------------------------------------------------------
 * Single source of truth for every story card on the mobile site:
 *   "/"        homepage — featured interview card + "More stories"
 *   "/stories" story search — searchable list + topic filters
 *
 * EDITING A STORY — every field below can be changed here only:
 *   title        Card headline.
 *   description  Short summary (shown in the /stories list; searched).
 *   accidentType Searched by the /stories search bar (e.g. "Rear-end").
 *   topics       Any of "insurance", "recovery", "car-repairs".
 *                Drives the topic tags and the topic filter buttons.
 *   thumbnail    Image URL. Use a landscape 16:9 image (1280x720
 *                recommended). It fills the frame edge to edge
 *                (object-fit: cover) and is never stretched.
 *   thumbnailPosition  Optional CSS object-position used to choose
 *                which part of the image stays visible when it is
 *                cropped to fit, e.g. "50% 50%" (center, default)
 *                or "50% 25%" (keep the upper part / faces).
 *   videoSrc     Video URL: an .mp4/.webm file, or a YouTube or Vimeo
 *                link. When set, the play button plays it in place.
 *                null = no video yet ("Video coming soon").
 *   duration     Real video length as "m:ss", shown on the thumbnail.
 *                Leave null until the real video exists.
 *   sample       true = placeholder content (disclosed at section
 *                level: "Sample stories"). Set to false for real,
 *                published interviews.
 *   placements   Where the story appears:
 *                  "featured" -> large featured card on "/" (use one)
 *                  "more"     -> "More stories" grid on "/"
 *                  "list"     -> default list on "/stories"
 *                Every story is searchable on "/stories" regardless.
 *
 * ALL STORIES BELOW ARE SAMPLES with AI-generated placeholder images,
 * not real interview footage. The pages disclose this at section level
 * ("Example stories with AI-generated images. Real interviews coming
 * soon.") — update that text in index.html / stories.html once real
 * interviews replace these.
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
      id: "car-totaled",
      sample: true,
      title: "My car was totaled. What now?",
      description:
        "A sample story about what happens after a car is declared a total loss.",
      accidentType: "Total loss",
      topics: ["insurance", "car-repairs"],
      thumbnail: "/images/interviews/homepageimage.webp",
      thumbnailPosition: "50% 15%",
      videoSrc: null,
      duration: null,
      placements: ["featured"],
    },
    {
      id: "road-to-recovery",
      sample: true,
      title: "The road to recovery: Getting back on my feet after the crash",
      description: "A sample story about physical recovery after a crash.",
      accidentType: "Injury crash",
      topics: ["recovery"],
      thumbnail: "/images/interviews/interview-sample-02.webp",
      thumbnailPosition: "50% 30%",
      videoSrc: null,
      duration: null,
      placements: ["more"],
    },
    {
      id: "dealing-with-insurance",
      sample: true,
      title: "Dealing with insurance: What I wish I knew sooner",
      description: "A sample story about lessons learned from an insurance claim.",
      accidentType: "Insurance claim",
      topics: ["insurance"],
      thumbnail: "/images/interviews/interview-sample-05.webp",
      thumbnailPosition: "50% 30%",
      videoSrc: null,
      duration: null,
      placements: ["more"],
    },
    {
      id: "insurance-process",
      sample: true,
      title: "How I dealt with the insurance process after my crash",
      description:
        "A sample story exploring insurance negotiations following a rear-end crash.",
      accidentType: "Rear-end crash",
      topics: ["insurance", "car-repairs"],
      thumbnail: "/images/interviews/storiesv1.webp",
      thumbnailPosition: "50% 50%",
      videoSrc: null,
      duration: null,
      placements: ["list"],
    },
    {
      id: "recovery-journey",
      sample: true,
      title: "My recovery journey after a serious crash",
      description:
        "A sample story exploring injuries, rehabilitation and returning to everyday life after an accident.",
      accidentType: "Serious crash",
      topics: ["recovery", "insurance"],
      thumbnail: "/images/interviews/interview-sample-04.webp",
      thumbnailPosition: "50% 30%",
      videoSrc: null,
      duration: null,
      placements: ["list"],
    },
  ];
})();
