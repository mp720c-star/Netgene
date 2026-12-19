/**
 * Vehicle specification lookup for DUMMY DIAGNOSTICS.
 * Returns only verified / bundled fields. Missing specs are NOT_IN_BUNDLE —
 * never fabricate fluids, torque, firing order, or wiring.
 */
(function (root) {
  "use strict";

  var NOT_IN_BUNDLE = "NOT_IN_BUNDLE";

  function coverageFromIndex() {
    var data = (root.VEHICLE_INDEX_DATA || {});
    var counts = data.counts || {};
    return {
      entries: counts.entries || (Array.isArray(data.entries) ? data.entries.length : 0),
      byType: counts.by_type || {},
      note:
        counts.note ||
        "Automotive/truck index only; CDI Genius powersports archived. Specs beyond YMM require authoritative sources.",
      fieldsBundled: Object.freeze([
        "make",
        "model",
        "year",
        "year_text",
        "display_name",
        "category",
        "type=car_truck",
      ]),
      fieldsNotBundled: Object.freeze([
        "engine_full_spec",
        "transmission_full_spec",
        "fluid_capacities",
        "torque_specs",
        "tire_specs",
        "maintenance_intervals",
        "firing_order",
        "module_map_verified",
        "wiring_diagrams",
        "repair_procedures_oem",
      ]),
    };
  }

  function specsForVehicle(vehicle) {
    var v = vehicle || {};
    var known = {};
    if (v.year != null) known.year = v.year;
    if (v.make) known.make = v.make;
    if (v.model) known.model = v.model;
    if (v.trim) known.trim = v.trim;
    if (v.engine) known.engine = v.engine;
    if (v.transmission) known.transmission = v.transmission;
    if (v.fuel) known.fuel = v.fuel;
    if (v.bodyClass) known.bodyClass = v.bodyClass;
    if (v.driveType) known.driveType = v.driveType;
    if (v.gvwr) known.gvwr = v.gvwr;
    if (v.vin) known.vin = v.vin;
    if (v.catalogId) known.catalogId = v.catalogId;
    if (v.nhtsa) known.nhtsa = v.nhtsa;

    var missing = {
      fluidCapacities: NOT_IN_BUNDLE,
      torqueSpecs: NOT_IN_BUNDLE,
      tireSpecs: NOT_IN_BUNDLE,
      maintenanceIntervals: NOT_IN_BUNDLE,
      firingOrder: NOT_IN_BUNDLE,
      wiringInformation: NOT_IN_BUNDLE,
      moduleMapVerified: NOT_IN_BUNDLE,
      oemRepairProcedures: NOT_IN_BUNDLE,
    };

    // Engine/transmission from NHTSA or manual entry only — never guessed.
    if (!known.engine) missing.engine = NOT_IN_BUNDLE;
    if (!known.transmission) missing.transmission = NOT_IN_BUNDLE;

    return Object.freeze({
      label: v.label || "Unknown vehicle",
      source: v.source || "unidentified",
      confidence: v.confidence || "none",
      known: Object.freeze(known),
      missing: Object.freeze(missing),
      rule: "Authoritative or licensed sources only — never fabricate missing specifications",
      coverage: coverageFromIndex(),
    });
  }

  var api = {
    NOT_IN_BUNDLE: NOT_IN_BUNDLE,
    coverageFromIndex: coverageFromIndex,
    specsForVehicle: specsForVehicle,
  };

  root.ATDDVehicleSpecs = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
