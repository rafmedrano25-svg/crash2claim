/**
 * Damage Repair Estimator — pricing data (Phase 1)
 * -----------------------------------------------------------------
 * Every dollar range below comes from a published source listed in
 * `sources`, read on the date shown. Where a figure is derived from a
 * source (simple arithmetic) or borrowed from a similar part (a
 * "proxy"), the entry says so. Nothing here is a Crash2Claim survey or
 * a shop quote.
 *
 * What these numbers are: national, published planning ranges for a
 * mainstream passenger car, from consumer cost guides and industry
 * labor-rate surveys. They are NOT local quotes and are not yet
 * calibrated against real repair invoices; the feedback loop
 * (netlify/functions/estimate-feedback.js) collects real quotes for
 * that. Source quality varies; see each source's `quality` note.
 *
 * Status:
 *   "sample"       placeholder numbers (old preview)
 *   "sourced-beta" published ranges, national, not yet calibrated
 *   "calibrated"   adjusted with real quotes from the feedback loop
 *
 * The engine (estimator/pricing.js) reads only this file.
 * Units: USD; every range is [low, high].
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var READ_ON = "2026-12-14";

  var SOURCES = {
    nabr_oct2026: {
      publisher: "National Autobody Research (NABR) via Autobody News, Labor Rate Index",
      title: "Labor Rate Index: October Rates Hold Flat as Annual Gains Narrow",
      url: "https://www.autobodynews.com/regional/midwest-regional-news/labor-rate-index-october-rates-hold-flat-as-annual-gains-narrow",
      date: "October 2026 data", read: READ_ON,
      figures: "National average posted rates: body $85.58/hr, refinish $84.68/hr, frame $116.75/hr.",
      quality: "Industry index of rates shops post themselves (not insurer-negotiated).",
    },
    wpfw_2026: {
      publisher: "Collision Advice & CRASH Network via Autobody News",
      title: "“Who Pays for What?” Survey: Average Median Non-DRP Labor Rates Reach $68 Body, $93 Frame, and $127 Mechanical",
      url: "https://www.autobodynews.com/regional/midwest-regional-news/who-pays-for-what-survey-average-median-non-drp-labor-rates-reach-68-body-93-frame-and-127-mechanical",
      date: "Survey of 473 shops in 49 states, April 2026", read: READ_ON,
      figures: "Average median non-DRP body labor rate $68/hr.",
      quality: "Industry survey.",
    },
    pricer_rear_bumper: {
      publisher: "ThePricer", title: "Cost to Replace a Rear Bumper",
      url: "https://www.thepricer.org/cost-to-replace-a-rear-bumper/",
      date: "Updated August 31, 2026", read: READ_ON,
      figures: "Light cosmetic scuff work $150–$500; plastic repair and refinishing $450–$1,400; painted bumper-cover replacement $800–$2,500 when sensors can be reused.",
      quality: "Consumer cost guide that cites body-shop guides, Consumer Reports and AAA.",
    },
    pricer_bumper_dent: {
      publisher: "ThePricer", title: "How Much Does Rear Bumper Dent Repair Cost?",
      url: "https://www.thepricer.org/how-much-does-bumper-dent-repair-cost/",
      date: "Updated September 28, 2026", read: READ_ON,
      figures: "Citing a July 2026 collision-shop guide: bumper-cover repair $150–$600; refinishing $250–$600; painted replacement $800–$2,500+; ADAS or sensor recalibration $300–$800+ when required. AAA: $684 of ADAS-related work in an average $1,698 minor rear-collision estimate (three model-year 2023 vehicles).",
      quality: "Consumer cost guide summarising named sources.",
    },
    pricer_hood: {
      publisher: "ThePricer", title: "Car Hood Replacement Cost",
      url: "https://www.thepricer.org/car-hood-replacement-cost/",
      date: "Updated October 11, 2026", read: READ_ON,
      figures: "CAPA-certified aftermarket hoods listed at $318.99 (2019 Honda Civic) and $671.21 (2020 Toyota Camry); professional hood refinishing $300–$1,000; typical completed replacement $700–$2,000.",
      quality: "Consumer cost guide with retailer listings.",
    },
    pricer_fender_paint: {
      publisher: "ThePricer", title: "How Much Does It Cost to Paint a Fender?",
      url: "https://www.thepricer.org/how-much-does-it-cost-to-paint-a-fender/",
      date: "Updated September 19, 2026", read: READ_ON,
      figures: "Fender repair and refinish $300–$900; replacement around $700–$1,600 (Southern California guide); Hyundai Sonata guide: aftermarket fender $97.95–$113.95, OEM $220–$425, installation $100–$200, painting $300–$700.",
      quality: "Consumer cost guide summarising shop guides and listings.",
    },
    pricer_door_replace: {
      publisher: "ThePricer", title: "How Much Does It Cost to Replace a Car Door?",
      url: "https://www.thepricer.org/how-much-does-it-cost-to-replace-a-car-door",
      date: "Updated October 13, 2026", read: READ_ON,
      figures: "New replacement shell $400–$1,200+ (unpainted OEM or aftermarket); removal and installation $200–$600+; refinishing and paint blending $400–$1,000+.",
      quality: "Consumer cost guide; the page calls these illustrative budgets.",
    },
    pricer_door_repair: {
      publisher: "ThePricer", title: "Car Door Repair Cost",
      url: "https://www.thepricer.org/car-door-repair-cost/",
      date: "Updated October 16, 2026", read: READ_ON,
      figures: "Small door dings $75–$200; medium or difficult dent $250–$700; door bodywork and repainting $350–$1,000+.",
      quality: "Consumer cost guide.",
    },
    pricer_windshield: {
      publisher: "ThePricer", title: "How Much Does a Windshield Replacement Cost?",
      url: "https://www.thepricer.org/how-much-does-a-windshield-replacement-cost/",
      date: "Updated July 22, 2026", read: READ_ON,
      figures: "Standard vehicle replacement $500–$1,000 (January 2026 figures); luxury or specialty $1,500+; AAA 2023: $360 for windshield camera transfer and calibration.",
      quality: "Consumer cost guide summarising named sources.",
    },
    cih_scratch: {
      publisher: "Cost Insight Hub", title: "How Much Does It Cost to Fix a Car Scratch in 2026?",
      url: "https://costinsighthub.com/us/auto/how-much-does-it-cost-to-fix-a-car-scratch",
      date: "Updated May 7, 2026", read: READ_ON,
      figures: "Professional cost: clear-coat scratch $150–$400; paint scratch into the color layer $400–$1,000; deep scratch to bare metal $800–$2,500+. Deeper scratch repair typically takes 1–3 days including drying time.",
      quality: "Consumer cost guide (lower authority).",
    },
    cih_pdr: {
      publisher: "Cost Insight Hub", title: "How Much Does Paintless Dent Repair Cost in 2026?",
      url: "https://costinsighthub.com/us/auto/how-much-does-paintless-dent-repair-cost",
      date: "Updated May 7, 2026", read: READ_ON,
      figures: "Per panel (any dent count) $150–$500; single-dent repairs often take 30–90 minutes; same-day turnaround common for minor dings.",
      quality: "Consumer cost guide (lower authority).",
    },
    lemonade_mirror: {
      publisher: "Lemonade", title: "How Much Does A Side Mirror Replacement Cost?",
      url: "https://www.lemonade.com/car/explained/side-mirror-replacement-cost/",
      date: "Last updated March 18, 2026", read: READ_ON,
      figures: "Replacement typically $150–$500; targeted repairs for minor damage around $25–$100; professional installation 1–2 hours.",
      quality: "Insurer consumer guide.",
    },
    homegrail_headlight: {
      publisher: "HomeGrail", title: "How Much does it Cost to Replace a Headlight?",
      url: "https://homegrail.com/how-much-does-it-cost-to-replace-headlight/",
      date: "No date shown on page", read: READ_ON,
      figures: "Entire headlight assembly $100–$700 or more; labor to replace an entire assembly usually $250–$300.",
      quality: "Consumer cost guide; undated.",
    },
    testingautos_taillight: {
      publisher: "TestingAutos", title: "Broken Tail Light Repair Options and Costs",
      url: "https://www.testingautos.com/car_care/replace-taillight-assembly.html",
      date: "Updated September 5, 2022", read: READ_ON,
      figures: "OEM tail light assemblies $120–$800; new aftermarket example $57–$85; shops bill 0.5–1.0 hour of labor.",
      quality: "Older (2022) consumer guide.",
    },
  };

  // Body-panel ranges shared by metal panels without a panel-specific source.
  var PANEL_SCRATCH = { paint: [150, 1000], days: [0.5, 3], src: ["cih_scratch"],
    note: "Clear-coat to color-layer scratch. Scratches down to bare metal can cost more ($800–$2,500+)." };
  var PANEL_DENT = { combined: [150, 1000], days: [0.5, 3], src: ["cih_pdr", "pricer_door_repair"],
    note: "From paintless dent repair ($150–$500 per panel) to bodywork and repainting ($350–$1,000+)." };

  var KINDS = {
    bumper: {
      scratch: { paint: [150, 500], days: [0.5, 2], src: ["pricer_rear_bumper"] },
      dent: { labor: [150, 600], paint: [250, 600], days: [1, 3], src: ["pricer_bumper_dent"] },
      crack: { combined: [800, 2500], days: [2, 4], src: ["pricer_rear_bumper", "pricer_bumper_dent"], replace: true,
        note: "Painted bumper-cover replacement when sensors can be reused." },
      sensors: true,
    },
    hood: {
      scratch: PANEL_SCRATCH, dent: PANEL_DENT,
      crack: { parts: [319, 671], labor: [80, 330], paint: [300, 1000], days: [2, 4], src: ["pricer_hood"], replace: true,
        derived: "Labor is the source's $700–$2,000 completed total minus the listed part and refinishing ranges." },
    },
    trunk: {
      scratch: PANEL_SCRATCH, dent: PANEL_DENT,
      crack: { parts: [319, 671], labor: [80, 330], paint: [300, 1000], days: [2, 4], src: ["pricer_hood"], replace: true,
        proxy: "Priced with hood replacement figures (a similar bolt-on panel); no trunk-lid source verified yet." },
    },
    fender: {
      scratch: PANEL_SCRATCH,
      dent: { combined: [300, 900], days: [1, 3], src: ["pricer_fender_paint"] },
      crack: { parts: [98, 425], labor: [100, 200], paint: [300, 700], days: [2, 4], src: ["pricer_fender_paint"], replace: true },
    },
    door: {
      scratch: PANEL_SCRATCH,
      dent: { combined: [75, 1000], days: [0.5, 3], src: ["pricer_door_repair"] },
      crack: { parts: [400, 1200], labor: [200, 600], paint: [400, 1000], days: [2, 4], src: ["pricer_door_replace"], replace: true },
    },
    quarter: {
      scratch: PANEL_SCRATCH, dent: PANEL_DENT,
      crack: { unpriced: true, src: [], note: "Rear quarter panels are welded to the body; replacement needs an in-person inspection." },
    },
    roof: {
      scratch: PANEL_SCRATCH, dent: PANEL_DENT,
      crack: { unpriced: true, src: [], note: "Roof panel replacement is structural work and needs an in-person inspection." },
    },
    mirror: {
      scratch: { combined: [25, 100], days: [0.5, 1], src: ["lemonade_mirror"] },
      dent: { combined: [25, 100], days: [0.5, 1], src: ["lemonade_mirror"] },
      crack: { combined: [150, 500], days: [0.5, 1], src: ["lemonade_mirror"], replace: true },
      sensors: true,
    },
    headlight: {
      all: { parts: [100, 700], labor: [250, 300], days: [0.5, 1], src: ["homegrail_headlight"], replace: true,
        note: "One headlight assembly." },
    },
    taillight: {
      all: { parts: [57, 800], laborHours: [0.5, 1], days: [0.5, 1], src: ["testingautos_taillight"], replace: true,
        note: "One tail light assembly." },
    },
    windshield: {
      all: { combined: [500, 1000], days: [0.5, 1], src: ["pricer_windshield"], replace: true,
        note: "Standard vehicle. Small chips can often be repaired for less." },
      sensors: true,
    },
    rear_glass: {
      all: { combined: [500, 1000], days: [0.5, 1], src: ["pricer_windshield"], replace: true,
        proxy: "Priced with standard windshield figures; no rear-glass source verified yet." },
    },
    // SUV liftgate and pickup tailgate: scratch and dent repairs use the
    // generic body-panel ranges; replacement is not priced.
    gate: {
      scratch: PANEL_SCRATCH, dent: PANEL_DENT,
      crack: { unpriced: true, src: [], note: "Liftgate and tailgate replacement needs an in-person inspection." },
    },
    bed: {
      scratch: PANEL_SCRATCH, dent: PANEL_DENT,
      crack: { unpriced: true, src: [], note: "Truck bed side replacement needs an in-person inspection." },
    },
    // No verified motorcycle repair-cost source yet: never guessed.
    moto: {
      all: { unpriced: true, src: [], note: "We don’t have verified motorcycle repair prices yet. A motorcycle shop can quote after an inspection." },
    },
  };

  var CONFIG = {
    status: "sourced-beta",
    version: "2026-12-14.2",
    sources: SOURCES,

    // National reference body labor rate: CRASH Network median non-DRP
    // ($68) to NABR average posted rate ($85.58).
    laborRate: { range: [68, 86], src: ["wpfw_2026", "nabr_oct2026"] },

    // Regional labor index by state (1.00 = national). Empty until the
    // official BLS state wage file is loaded (tools/build-labor-index.js);
    // until then every ZIP uses national figures and says so.
    // build:labor-index (generated by tools/build-labor-index.js)
    laborIndex: { source: null, byState: {} },
    // /build:labor-index
    // Share of a "combined" (parts + labor + paint) range that the
    // regional labor index applies to. Derived from the door source:
    // installation and refinishing are about half of a replacement.
    combinedLaborShare: 0.5,

    kinds: KINDS,
    zones: {
      front_bumper: "bumper", rear_bumper: "bumper",
      hood: "hood", trunk: "trunk", roof: "roof",
      windshield: "windshield", rear_window: "rear_glass",
      headlights: "headlight", taillights: "taillight",
      left_front_fender: "fender", right_front_fender: "fender",
      left_front_door: "door", left_rear_door: "door", right_front_door: "door", right_rear_door: "door",
      left_rear_quarter: "quarter", right_rear_quarter: "quarter",
      left_mirror: "mirror", right_mirror: "mirror",
      liftgate: "gate", tailgate: "gate", left_bed_side: "bed", right_bed_side: "bed",
      moto_front_wheel: "moto", moto_front_fender: "moto", moto_fork: "moto", moto_headlight: "moto",
      moto_fairing: "moto", moto_handlebar: "moto", moto_tank: "moto", moto_seat: "moto",
      moto_side_cover: "moto", moto_exhaust: "moto", moto_rear_fender: "moto", moto_rear_wheel: "moto",
    },

    // Published figures are mostly for passenger cars. For these vehicle
    // types the range is shown with lower confidence and a note.
    largeVehicleTypes: ["suv", "pickup"],

    // Published figures are for mainstream cars. For these makes the
    // range is shown with lower confidence and a note (no multiplier:
    // no verified source for one yet).
    makeTiers: {
      premium: ["Acura", "Audi", "Buick", "Cadillac", "Genesis", "Infiniti", "Lexus", "Lincoln", "Volvo"],
      luxury: ["BMW", "Jaguar", "Land Rover", "Maserati", "Mercedes-Benz", "Porsche", "Tesla"],
    },

    // Costs listed separately, never added to the range.
    extras: {
      calibration: { range: [300, 800], src: ["pricer_bumper_dent"] },
      adasContext: { src: ["pricer_bumper_dent"], text: "In AAA testing, sensor and camera work made up $684 of an average $1,698 minor rear-collision repair." },
    },

    roundTo: 50,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = CONFIG;
  else root.C2C_PRICING = CONFIG;
})(this);
