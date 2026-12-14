/**
 * Damage Repair Estimator — vehicle data
 * -----------------------------------------------------------------
 * Makes: a bundled list of common U.S. makes (instant, no network).
 * Models: NHTSA's public vPIC API (free, no key) for the chosen make
 * and model year. If it can't be reached, the model field accepts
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

  var cache = {};
  function fetchModels(make, year, type) {
    var moto = type === "motorcycle";
    var key = make + "|" + year + "|" + (moto ? "m" : "");
    if (cache[key]) return Promise.resolve(cache[key]);
    var url = "https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/" +
      encodeURIComponent(make) + "/modelyear/" + encodeURIComponent(year) + (moto ? "/vehicletype/motorcycle" : "") + "?format=json";
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 5000);
    return fetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error("vpic " + r.status); return r.json(); })
      .then(function (d) {
        clearTimeout(timer);
        var names = {};
        (d.Results || []).forEach(function (x) { if (x.Model_Name) names[String(x.Model_Name).trim()] = 1; });
        var list = Object.keys(names).sort(function (a, b) { return a.localeCompare(b); });
        if (!list.length) return null;
        cache[key] = list;
        return list;
      })
      .catch(function () { clearTimeout(timer); return null; });
  }

  var api = { MAKES: MAKES, MOTO_MAKES: MOTO_MAKES, makesFor: makesFor, years: years, fetchModels: fetchModels };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.C2C_VEHICLES = api;
})(this);
