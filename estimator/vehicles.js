/**
 * Damage Repair Estimator — vehicle data
 * -----------------------------------------------------------------
 * Makes: a bundled list of common U.S. makes (instant, no network).
 * Models: NHTSA's public vPIC API (free, no key) for the chosen make
 * and model year, with each model's body class (car, SUV/MPV, truck). If it can't be reached, the model field accepts
 * free text, so the estimator never gets stuck.
 * -----------------------------------------------------------------
 */
(function (root) {
  "use strict";

  var MAKES = [
    "Acura", "Alfa Romeo", "Audi", "BMW", "Buick", "Cadillac", "Chevrolet", "Chrysler", "Dodge", "Fiat",
    "Ford", "Genesis", "GMC", "Honda", "Hyundai", "Infiniti", "Jaguar", "Jeep", "Kia", "Land Rover",
    "Lexus", "Lincoln", "Maserati", "Mazda", "Mercedes-Benz", "Mini", "Mitsubishi", "Nissan", "Polestar",
    "Porsche", "Ram", "Rivian", "Subaru", "Tesla", "Toyota", "Volkswagen", "Volvo",
  ];

  var MOTO_MAKES = [
    "Aprilia", "BMW", "Can-Am", "Ducati", "Harley-Davidson", "Honda", "Husqvarna", "Indian", "Kawasaki", "KTM",
    "Moto Guzzi", "Royal Enfield", "Suzuki", "Triumph", "Yamaha", "Zero",
  ];
  function makesFor(type) { return type === "motorcycle" ? MOTO_MAKES : MAKES; }

  var FIRST_YEAR = 1995;
  function years() {
    var out = [];
    for (var y = new Date().getFullYear() + 1; y >= FIRST_YEAR; y--) out.push(String(y));
    return out;
  }

  // Car body class from vPIC: each model is looked up in the three
  // vPIC vehicle types we price, so picking a model can correct the
  // vehicle type (e.g. an Alfa Romeo Stelvio is an SUV, not a sedan).
  var VPIC = "https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/";
  var CAR_CLASSES = [["sedan", "passenger car"], ["suv", "multipurpose passenger vehicle"], ["pickup", "truck"]];
  var cache = {}, classes = {};
  function norm(s) { return String(s || "").trim().toLowerCase(); }
  function getNames(make, year, vtype) {
    var url = VPIC + encodeURIComponent(make) + "/modelyear/" + encodeURIComponent(year) +
      (vtype ? "/vehicletype/" + encodeURIComponent(vtype) : "") + "?format=json";
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 5000);
    return fetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error("vpic " + r.status); return r.json(); })
      .then(function (d) {
        clearTimeout(timer);
        var names = {};
        (d.Results || []).forEach(function (x) { if (x.Model_Name) names[String(x.Model_Name).trim()] = 1; });
        return Object.keys(names);
      })
      .catch(function () { clearTimeout(timer); return null; });
  }
  function sorted(names) { return names.sort(function (a, b) { return a.localeCompare(b); }); }
  function fetchModels(make, year, type) {
    var moto = type === "motorcycle";
    var key = make + "|" + year + "|" + (moto ? "m" : "");
    if (cache[key]) return Promise.resolve(cache[key]);
    if (moto) {
      return getNames(make, year, "motorcycle").then(function (n) {
        if (!n || !n.length) return null;
        return (cache[key] = sorted(n));
      });
    }
    return Promise.all(CAR_CLASSES.map(function (c) { return getNames(make, year, c[1]); })).then(function (lists) {
      var found = {}, all = {};
      lists.forEach(function (names, i) {
        (names || []).forEach(function (n) {
          all[n] = 1;
          var k = norm(n);
          found[k] = found[k] && found[k] !== CAR_CLASSES[i][0] ? "mixed" : CAR_CLASSES[i][0];
        });
      });
      var cls = {};
      Object.keys(found).forEach(function (k) { if (found[k] !== "mixed") cls[k] = found[k]; });
      classes[make + "|" + year] = cls;
      var names = Object.keys(all);
      if (names.length) return (cache[key] = sorted(names));
      // Typed lookups failed or came back empty: fall back to every model.
      return getNames(make, year, "").then(function (n) { return n && n.length ? (cache[key] = sorted(n)) : null; });
    });
  }
  // "sedan" | "suv" | "pickup" for a model vPIC lists in exactly one of
  // those types; null when unknown (typed by hand, or ambiguous).
  function classOf(make, year, model) {
    var cls = classes[make + "|" + year];
    return (cls && cls[norm(model)]) || null;
  }

  var api = { MAKES: MAKES, MOTO_MAKES: MOTO_MAKES, makesFor: makesFor, years: years, fetchModels: fetchModels, classOf: classOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_VEHICLES = api;
})(this);
