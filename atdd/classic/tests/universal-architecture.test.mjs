/**
 * Universal vehicle + scanner architecture gates (mandatory order).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const atdd = path.resolve(classic, "..");

function load(scripts) {
  const windowObj = { window: {}, console, fetch };
  windowObj.globalThis = windowObj.window;
  for (const rel of scripts) {
    runInNewContext(fs.readFileSync(path.join(classic, rel), "utf8"), windowObj);
  }
  return windowObj.window;
}

const win = load([
  "data/vehicle-index.js",
  "ble-obd-adapters.js",
  "vehicleCapabilities.js",
  "vehicleSpecs.js",
  "nhtsaVinDecode.js",
  "obdVehicleScan.js",
  "vehicleCatalog.js",
]);

const ble = win.ATDDBleAdapters;
const caps = win.ATDDVehicleCapabilities;
const specs = win.ATDDVehicleSpecs;
const nhtsa = win.ATDDNhtsaVin;
const scan = win.ATDDVehicleScan;

assert.ok(ble.CATALOG.some((e) => e.id === "carly" && e.classId === "proprietary"));
assert.ok(ble.CATALOG.some((e) => /FIXD|OBDLink|Veepeak|Vgate|BlueDriver|Carista|TOPDON|Launch|Autel/i.test(e.brand)));
assert.equal(ble.classify("Carly Adapter", "").id, "proprietary");
assert.ok(Array.isArray(ble.adapterCompatibilityMatrix()));
assert.ok(ble.adapterCompatibilityMatrix().length >= 40);

assert.equal(scan.PRIMARY_VEHICLE.source, "unidentified");
assert.doesNotMatch(scan.PRIMARY_VEHICLE.label, /Sierra/);

{
  const unknown = caps.featuresForVehicle(scan.UNKNOWN_VEHICLE);
  assert.equal(unknown.identified, false);
  assert.equal(unknown.features.probeAbs, false);
  assert.equal(unknown.features.resetStabilitrak, false);
}

{
  const gm = caps.featuresForVehicle({
    label: "2015 Chevrolet Silverado",
    make: "Chevrolet",
    model: "Silverado",
    year: 2015,
    vin: "1GCVKREC0FZ123456",
    source: "vin",
    confidence: "ymm",
  });
  assert.equal(gm.makeFamily, "gm");
  assert.equal(gm.features.resetStabilitrak, true);
  assert.equal(gm.features.srsAirbag, false);
}

{
  const ford = caps.featuresForVehicle({
    label: "2018 Ford F-150",
    make: "Ford",
    model: "F-150",
    year: 2018,
    vin: "1FTEW1E50JFA12345",
    source: "vin",
    confidence: "ymm",
  });
  assert.equal(ford.makeFamily, "generic");
  assert.equal(ford.features.resetStabilitrak, false);
  assert.equal(ford.features.probeAbs, true);
}

{
  const scannerUi = ble.uiFeatures(
    { id: "chassis", features: ble.CLASS.chassis },
    { writesAllowed: true, vehicleIdentified: true, vehicle: { make: "Ford", vin: "1FTEW1E50JFA12345", source: "vin", confidence: "ymm" } }
  );
  assert.equal(scannerUi.clearEbcm, true);
  assert.equal(scannerUi.resetStabilitrak, false);
  assert.equal(scannerUi.clearBcm, false);
}

{
  const pack = specs.specsForVehicle({ make: "GMC", model: "Sierra", year: 2008, vin: "2GTEK133081152274" });
  assert.equal(pack.missing.fluidCapacities, specs.NOT_IN_BUNDLE);
  assert.equal(pack.missing.torqueSpecs, specs.NOT_IN_BUNDLE);
  assert.ok(pack.coverage.entries >= 10000);
}

{
  const mapped = nhtsa.mapResult(
    {
      ErrorCode: "0",
      Make: "GMC",
      Model: "Sierra",
      ModelYear: "2008",
      DisplacementL: "5.3",
      EngineCylinders: "8",
      EngineConfiguration: "V-Shaped",
      EngineModel: "LC9",
      FuelTypePrimary: "Flexible Fuel Vehicle (FFV)",
      TransmissionStyle: "",
    },
    "2GTEK133081152274"
  );
  assert.equal(mapped.ok, true);
  assert.equal(mapped.make, "GMC");
  assert.match(mapped.engine, /5\.3/);
  const merged = nhtsa.mergeIntoVehicle(
    { vin: "2GTEK133081152274", make: "GMC", year: 2008, label: "2008 GMC", source: "vin", confidence: "make-year" },
    mapped
  );
  assert.ok(merged.engine);
  assert.match(merged.source, /nhtsa/);
}

{
  const stub = async (url) => {
    assert.match(String(url), /vpic\.nhtsa\.dot\.gov\/api\/vehicles\/DecodeVinValues\/2GTEK133081152274/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        Results: [
          {
            ErrorCode: "0",
            Make: "GMC",
            Model: "Sierra",
            ModelYear: "2008",
            DisplacementL: "5.3",
            EngineCylinders: "8",
            EngineModel: "LC9",
          },
        ],
      }),
    };
  };
  const decoded = await nhtsa.decodeVin("2GTEK133081152274", stub);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.make, "GMC");
  assert.ok(decoded.engine || decoded.engineModel);
}

const report = caps.compatibilityReport(
  ble.classify("FIXD", "ELM327"),
  scan.UNKNOWN_VEHICLE,
  { writesAllowed: true }
);
assert.equal(report.vehicleIdentified, false);
assert.ok(report.unavailable.length > 0);
assert.match(report.rule, /BOTH scanner support and vehicle support/i);

assert.equal(
  fs.readFileSync(path.join(classic, "vehicleCapabilities.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/vehicleCapabilities.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "vehicleSpecs.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/vehicleSpecs.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "nhtsaVinDecode.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/nhtsaVinDecode.js"), "utf8")
);

assert.match(fs.readFileSync(path.join(classic, "index.html"), "utf8"), /btnBtIdentifyManual|scannerCompatPanel|nhtsaVinDecode/);
assert.match(fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"), /applyManualVehicleFromFields|ATDDNhtsaVin|compatibilityReport/);

console.log("universal-architecture.test.mjs passed");
