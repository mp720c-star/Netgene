/**
 * Optional NHTSA vPIC VIN decode (authoritative US DecodeVinValues).
 * Missing fields stay null — never invent engine/transmission/specs.
 * Network failures return ok:false; callers keep local WMI/year decode.
 */
(function (root) {
  "use strict";

  var ENDPOINT =
    "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/";

  function pick(row, key) {
    var v = row && row[key];
    if (v == null) return null;
    var s = String(v).trim();
    if (!s || /^not applicable$/i.test(s)) return null;
    return s;
  }

  function mapResult(row, vin) {
    if (!row) {
      return {
        ok: false,
        source: "nhtsa-vpic",
        vin: vin || null,
        reason: "empty NHTSA result",
      };
    }
    var err = pick(row, "ErrorCode");
    var clean = err === "0" || (err && String(err).charAt(0) === "0");
    var year = pick(row, "ModelYear");
    var yearNum = year && /^\d{4}$/.test(year) ? Number(year) : null;
    var displacementL = pick(row, "DisplacementL");
    var cylinders = pick(row, "EngineCylinders");
    var config = pick(row, "EngineConfiguration");
    var engineModel = pick(row, "EngineModel");
    var engineBits = [];
    if (displacementL) engineBits.push(displacementL + "L");
    if (cylinders) engineBits.push(cylinders + " cyl");
    if (config) engineBits.push(config);
    if (engineModel) engineBits.push(engineModel);
    var engine =
      engineBits.length || pick(row, "EngineManufacturer")
        ? engineBits.join(" ") || null
        : null;
    var transmission =
      pick(row, "TransmissionStyle") ||
      pick(row, "TransmissionSpeeds") ||
      null;
    return {
      ok: !!clean || !!(pick(row, "Make") && yearNum),
      source: "nhtsa-vpic",
      vin: vin || pick(row, "VIN") || null,
      year: yearNum,
      make: pick(row, "Make"),
      model: pick(row, "Model"),
      trim: pick(row, "Trim") || pick(row, "Series"),
      bodyClass: pick(row, "BodyClass"),
      driveType: pick(row, "DriveType"),
      fuel: pick(row, "FuelTypePrimary"),
      engine: engine,
      engineDisplacementL: displacementL ? Number(displacementL) : null,
      engineCylinders: cylinders ? Number(cylinders) : null,
      engineModel: engineModel,
      engineManufacturer: pick(row, "EngineManufacturer"),
      transmission: transmission,
      gvwr: pick(row, "GVWR"),
      plantCity: pick(row, "PlantCity"),
      plantCountry: pick(row, "PlantCountry"),
      manufacturer: pick(row, "Manufacturer"),
      errorText: pick(row, "ErrorText"),
      rawKeysPresent: Object.keys(row || {}).filter(function (k) {
        return pick(row, k);
      }).length,
    };
  }

  async function decodeVin(vinRaw, fetchImpl) {
    var vin = String(vinRaw || "")
      .toUpperCase()
      .replace(/[^A-HJ-NPR-Z0-9]/g, "");
    if (vin.length !== 17) {
      return { ok: false, source: "nhtsa-vpic", reason: "VIN must be 17 characters", vin: vin || null };
    }
    var fetchFn = fetchImpl || (typeof fetch === "function" ? fetch : null);
    if (!fetchFn) {
      return { ok: false, source: "nhtsa-vpic", reason: "fetch unavailable", vin: vin };
    }
    try {
      var url = ENDPOINT + encodeURIComponent(vin) + "?format=json";
      var res = await fetchFn(url, { method: "GET" });
      if (!res || !res.ok) {
        return {
          ok: false,
          source: "nhtsa-vpic",
          reason: "HTTP " + (res && res.status),
          vin: vin,
        };
      }
      var json = await res.json();
      var row = json && json.Results && json.Results[0];
      return mapResult(row, vin);
    } catch (err) {
      return {
        ok: false,
        source: "nhtsa-vpic",
        reason: (err && err.message) || String(err),
        vin: vin,
      };
    }
  }

  function mergeIntoVehicle(base, nhtsa) {
    var b = Object.assign({}, base || {});
    if (!nhtsa || !nhtsa.ok) return b;
    if (nhtsa.year && !b.year) b.year = nhtsa.year;
    if (nhtsa.make && !b.make) b.make = nhtsa.make;
    if (nhtsa.model && !b.model) b.model = nhtsa.model;
    if (nhtsa.trim) b.trim = nhtsa.trim;
    if (nhtsa.fuel) b.fuel = nhtsa.fuel;
    if (nhtsa.engine) b.engine = nhtsa.engine;
    if (nhtsa.transmission) b.transmission = nhtsa.transmission;
    if (nhtsa.bodyClass) b.bodyClass = nhtsa.bodyClass;
    if (nhtsa.driveType) b.driveType = nhtsa.driveType;
    if (nhtsa.gvwr) b.gvwr = nhtsa.gvwr;
    b.nhtsa = {
      source: "nhtsa-vpic",
      manufacturer: nhtsa.manufacturer || null,
      engineModel: nhtsa.engineModel || null,
      engineManufacturer: nhtsa.engineManufacturer || null,
      plantCountry: nhtsa.plantCountry || null,
    };
    if (!b.label || /unknown vehicle/i.test(String(b.label))) {
      b.label = [b.year, b.make, b.model, b.engine].filter(Boolean).join(" ");
    } else if (b.engine && String(b.label).indexOf(String(b.engine)) === -1) {
      b.label = String(b.label) + " · " + b.engine;
    }
    if (b.source === "vin") b.source = "vin+nhtsa";
    else if (b.source === "vin+catalog") b.source = "vin+catalog+nhtsa";
    else if (!b.source) b.source = "nhtsa";
    if (b.confidence === "vin-only" || b.confidence === "make-year") {
      b.confidence = b.model ? "ymm+nhtsa" : "make-year+nhtsa";
    }
    return b;
  }

  var api = {
    ENDPOINT: ENDPOINT,
    decodeVin: decodeVin,
    mapResult: mapResult,
    mergeIntoVehicle: mergeIntoVehicle,
  };

  root.ATDDNhtsaVin = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
