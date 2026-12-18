/**
 * Explore by Topic (homepage) — educational topics
 * -----------------------------------------------------------------
 * Accident TYPES are the story filter chips (CATEGORIES in
 * story-library.js). Explore by Topic helps visitors understand what
 * happens AFTER an accident: claims, repairs, legal steps, recovery.
 * The first three entries are the section's original topics.
 *
 * tools/build.js renders the visible topics into index.html
 * (<!-- build:home-topics -->) and checks every link: the build stops
 * if a destination page or #anchor does not exist.
 *
 * homepage: false keeps a topic (and its page) out of the homepage
 * row, which shows four topics in one even row.
 *
 * A topic is shown only when it has real content behind it:
 *   - href       its destination page (story filter, guide or tool).
 *                null = hidden until relevant content exists.
 *   - category   optional story category key: the topic is shown
 *                only while at least one story has that category.
 *
 * TO ACTIVATE A HIDDEN TOPIC: publish the guide, article or stories
 * that cover it, then set href to that page. Never point a topic at an
 * empty, placeholder or unrelated page.
 *
 * key is sent as the topic_click analytics value (lowercase-hyphens).
 * icon is the inner markup of a 32x24 line icon (stroke, no fill).
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var TOPICS = [
    {
      key: "rear-end",
      label: "Rear-End Collisions",
      href: "/stories?topic=rear-end",
      category: "rear-end",
      icon: '<path d="M3 15.5v-3.2l1.4-.6 2.4-4.2a1.6 1.6 0 0 1 1.4-.8h9.4a1.6 1.6 0 0 1 1.3.7l2.8 4.3 3.4.8a2 2 0 0 1 1.6 2v1z"/><path d="M3 15.5h2.2M10.8 15.5h7M23.6 15.5h3.1"/><circle cx="8" cy="16" r="2.3"/><circle cx="21" cy="16" r="2.3"/><path d="M7.8 11.3h12.4M13.6 7v4.3"/>',
    },
    {
      key: "weather-related",
      label: "Weather & Road Conditions",
      href: "/stories?topic=weather-related",
      category: "weather-related",
      icon: '<path d="M9.5 15.5a4.5 4.5 0 0 1-.4-9 6.2 6.2 0 0 1 11.9 1.4 3.8 3.8 0 0 1 .5 7.6z"/><path d="M11 18.6l-.9 2.2M15 18.6l-.9 2.2M19 18.6l-.9 2.2"/>',
    },
    {
      // Also covers "Total Loss & Valuation" (same stories, so not
      // listed twice).
      key: "total-loss",
      label: "Total Loss & Repairs",
      href: "/stories?topic=total-loss",
      category: "total-loss",
      icon: '<path d="M19.6 3.4a3.6 3.6 0 0 0-4.5 4.6L8.4 14.7l-.6-.2-2.3 2.3 1.9 1.9 2.3-2.3-.2-.6 6.7-6.7a3.6 3.6 0 0 0 4.6-4.5l-2 2-1.9-.4-.4-1.9z"/><path d="M8.6 3.6l-1.8 1.8 1.4 2.7 1.6.3 4.7 4.7M17 14.2l3.9 3.9a1.6 1.6 0 0 1-2.3 2.3l-3.9-3.9"/>',
    },
    {
      // Auto insurance guide: first/third-party claims, adjusters,
      // deductibles, total loss.
      key: "insurance-claims",
      label: "Insurance Claims",
      href: "/resources/auto-insurance#claims",
      icon: '<path d="M10 3.5h9l4 4v13h-13z"/><path d="M19 3.5v4h4M13 11.5h7M13 14.5h7M13 17.5h4"/>',
    },
    {
      // Off the homepage row: covered by Total Loss & Repairs.
      key: "repair-costs",
      homepage: false,
      label: "Repair Costs",
      href: "/tools/repair-estimator",
      icon: '<rect x="9" y="2.5" width="14" height="19" rx="2"/><path d="M11.5 5.5h9v3.5h-9z"/><path d="M12 12.5h.01M16 12.5h.01M20 12.5h.01M12 15.8h.01M16 15.8h.01M20 15.8h.01M12 19h.01M16 19h4"/>',
    },
    {
      // Legal guide: when people talk to an attorney, documentation,
      // consultation questions, navigating a claim.
      // Off the homepage row: covered by Helpful Resources.
      key: "legal-process",
      homepage: false,
      label: "Legal Process",
      href: "/resources/legal",
      icon: '<path d="M16 3.5v17M11 20.5h10M8.5 6.5h15"/><path d="M8.5 6.5l-3.5 7a3.5 3.5 0 0 0 7 0zM23.5 6.5l-3.5 7a3.5 3.5 0 0 0 7 0zM5 13.5h7M20 13.5h7"/>',
    },
    {
      // Every published story follows the driver from the crash to
      // getting back on the road (rentals, rides, replacing the car).
      key: "life-after-an-accident",
      homepage: false,
      label: "Life After an Accident",
      href: "/stories",
      icon: '<path d="M5 20.5l5-17M27 20.5l-5-17M16 4v2.5M16 10v3M16 16.5v4"/>',
    },

    // ---- Hidden until relevant content is published -----------------
    {
      // Needs a settlements guide. (The claim calculator deliberately
      // does not estimate settlements.)
      key: "settlements",
      label: "Settlements",
      href: null,
      icon: '<path d="M4 12.5l4.5-4.5 3.5 1.5 4-2.5 4 2.5 3.5-1.5 4.5 4.5"/><path d="M8.5 8l-4.5 7.5M23.5 8l4.5 7.5M12 15l2.5 2.5a1.5 1.5 0 0 0 2-2.1M14.5 13l3.5 3.5a1.5 1.5 0 0 0 2.1-2.1L16 10.2"/>',
    },
    {
      // Needs an injury/recovery guide or several stories about it.
      key: "injuries-recovery",
      label: "Injuries & Recovery",
      href: null,
      icon: '<path d="M16 20.5s-9-5.2-9-11.6A5 5 0 0 1 16 6a5 5 0 0 1 9 2.9c0 6.4-9 11.6-9 11.6z"/><path d="M8.6 12.5h3.8l1.6-2.8 2.8 5.4 1.6-2.6h5"/>',
    },
    {
      // Needs a lost-wages guide or several stories about it.
      key: "lost-wages",
      label: "Lost Wages",
      href: null,
      icon: '<rect x="5" y="7.5" width="22" height="13" rx="2"/><path d="M12 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h5a1.5 1.5 0 0 1 1.5 1.5v2M5 13h22"/>',
    },
  ];

  if (typeof module !== "undefined" && module.exports) module.exports = TOPICS;
  else root.C2C_TOPICS = TOPICS;
})(this);
