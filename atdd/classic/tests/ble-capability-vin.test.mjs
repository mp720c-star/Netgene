/**
 * Scanner capability gating + VIN-first vehicle identity.
 * UI must hide ABS/clear options the connected scanner class cannot do,
 * and must not default the session vehicle to GMC Sierra.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const atdd = path.resolve(classic, "..");

function load(scripts) {
  const windowObj = { window: {}, console };
  windowObj.globalThis = windowObj.window;
  for (const rel of scripts) {
    runInNewContext(fs.readFileSync(path.join(classic, rel), "utf8"), windowObj);
  }
  return windowObj.window;
}

const win = load(["ble-obd-adapters.js", "obdVehicleScan.js", "vehicleCatalog.js"]);
const ble = win.ATDDBleAdapters;
const scan = win.ATDDVehicleScan;
const catalog = win.VehicleCatalog;

assert.ok(ble && ble.CATALOG.length >= 30, "BLE catalog should cover a broad set of Bluetooth OBD tools");
assert.ok(ble.CATALOG.some((e) => e.id === "fixd"));
assert.ok(ble.CATALOG.some((e) => e.id === "obdlink"));
assert.ok(ble.CATALOG.some((e) => e.id === "bluedriver" && e.classId === "proprietary"));

{
  const fixd = ble.classify("FIXD Sensor", "ELM327 v1.5");
  assert.equal(fixd.id, "fixd");
  assert.equal(fixd.absCapable, "partial");
  const ui = ble.uiFeatures(fixd, { writesAllowed: true, vehicleIdentified: true });
  assert.equal(ui.clearEbcm, true);
  assert.equal(ui.probeAbs, true);
  const uiHidden = ble.uiFeatures(fixd, { writesAllowed: true, vehicleIdentified: false });
  assert.equal(uiHidden.clearEbcm, false);
  assert.equal(uiHidden.probeAbs, false);
}

{
  const chassis = ble.classify("OBDLink CX", "STN2120 v5.0");
  assert.equal(chassis.id, "chassis");
  assert.equal(chassis.absCapable, true);
  const ui = ble.uiFeatures(chassis, { writesAllowed: true, vehicleIdentified: true });
  assert.equal(ui.clearBcm, true);
  assert.equal(ui.clearEbcm, true);
}

{
  const prop = ble.classify("BlueDriver", "");
  assert.equal(prop.id, "proprietary");
  const ui = ble.uiFeatures(prop, { writesAllowed: true, vehicleIdentified: true });
  assert.equal(ui.readCodes, false);
  assert.equal(ui.clearEbcm, false);
  assert.equal(ui.elmAt, false);
}

{
  const emissions = ble.classify("Smart HUD", "OBDUI");
  assert.equal(emissions.id, "emissions");
  const ui = ble.uiFeatures(emissions, { writesAllowed: true, vehicleIdentified: true });
  assert.equal(ui.clearEbcm, false);
  assert.equal(ui.probeAbs, false);
}

assert.equal(scan.PRIMARY_VEHICLE.source, "unidentified");
assert.doesNotMatch(scan.PRIMARY_VEHICLE.label, /Sierra/);

{
  const good = scan.asVin("2GTEK133081152274");
  assert.equal(good, "2GTEK133081152274");
  const identified = scan.identifyVehicleFromVin(good, catalog);
  assert.ok(scan.vehicleIsIdentified(identified));
  assert.equal(identified.vin, good);
  assert.equal(identified.year, 2008);
  assert.ok(identified.make);
  assert.ok(identified.source === "vin" || identified.source === "vin+catalog");
}

{
  const failed = scan.identifyVehicleFromVin("NOTAVIN", catalog);
  assert.equal(scan.vehicleIsIdentified(failed), false);
}

{
  const uiNoVehicle = scan.uiFeaturesForScanner({ id: "chassis" }, {
    writesAllowed: true,
    vehicleIdentified: false,
  });
  assert.equal(uiNoVehicle.clearEbcm, false);
  const uiReady = scan.uiFeaturesForScanner({ id: "chassis" }, {
    writesAllowed: true,
    vehicleIdentified: true,
  });
  assert.equal(uiReady.clearEbcm, true);
}

{
  const innova = ble.classify("INNOVA 3020RS", "");
  assert.equal(ble.classify("FixAssist", "").catalogId, "innova-3020rs");
  assert.equal(ble.classify("3020RS", "").catalogId, "innova-3020rs");
  // Build 73 Apple field export (diag-mxoosnlo): Innova Repair Sol 2 advertises CodeReader3AF.
  assert.equal(ble.classify("CodeReader3AF", "").catalogId, "innova-3020rs");
  assert.equal(ble.classify("CodeReader3AF", "").driverId, "repair-sol-2");
  assert.match(ble.classify("CodeReader3AF", "").label, /Repair Sol 2/);
  assert.equal(ble.classify("INNOVA OBD", "").catalogId, "innova");
  assert.notEqual(ble.classify("INNOVA OBD", "").driverId, "elm-at");
  assert.equal(innova.catalogId, "innova-3020rs");
  assert.equal(innova.id, "investigate");
  assert.equal(innova.supportTier, "restricted");
  assert.equal(innova.driverId, "repair-sol-2");
  assert.equal(innova.verified, false);
  assert.equal(innova.firmware, null);
  assert.equal(innova.hardwareRevision, null);
  assert.equal(innova.serviceUuids.length, 1);
  assert.equal(innova.serviceUuids[0], "0000ffe0-0000-1000-8000-00805f9b34fb");
  assert.equal(innova.companionApp, "Repair Sol 2");
  assert.equal(innova.pairsWithCompanionApp, "owner-reported");
  assert.equal(innova.pairingMethod, "button to phone via Bluetooth");
  assert.equal(innova.bluetoothType, "Bluetooth");
  assert.equal(innova.verified, false);
  const ui = ble.uiFeatures(innova, { writesAllowed: true, vehicleIdentified: true });
  assert.equal(ui.readCodes, false);
  assert.equal(ui.clearEcm, false);
  assert.equal(ui.clearEbcm, false);
  assert.equal(ui.elmAt, false);
  assert.equal(ui.tpmsGuide, false);
  assert.equal(ui.adapterReach, false);
  const shown = scan.uiFeaturesForScanner(innova, { writesAllowed: true, vehicleIdentified: true });
  assert.equal(shown.readCodes, false);
  assert.equal(shown.tpmsGuide, false);
  assert.equal(shown.adapterReach, false);
  const fixdShown = scan.uiFeaturesForScanner({ id: "fixd" }, { writesAllowed: true, vehicleIdentified: true });
  assert.equal(fixdShown.readCodes, true);
  assert.equal(fixdShown.adapterReach, true);
  const other = ble.classify("INNOVA", "");
  assert.equal(other.id, "proprietary");
  assert.equal(other.driverId, "refuse");
  const unknown = ble.classify("Headphones", "");
  assert.equal(unknown.id, "investigate");
  assert.equal(unknown.driverId, "discover-only");
  assert.equal(unknown.elmAt, undefined);
  assert.equal(ble.uiFeatures(unknown, { writesAllowed: true, vehicleIdentified: true }).readCodes, false);
  const fixdTier = ble.classify("FIXD", "");
  assert.equal(fixdTier.supportTier, "experimental");
  assert.equal(fixdTier.verified, false);
  const ledger = ble.researchLedger();
  assert.equal(ledger.verifiedCompatibility, 0);
  assert.equal(ledger.modelRows, ble.CATALOG.length);
  assert.ok(ledger.restricted >= 1);
  assert.ok(ledger.rows.every((row) => row.verified === false));
  assert.ok(ledger.rows.every((row) => row.firmware == null && row.hardwareRevision == null));
  const memory = {
    data: {},
    getItem(key) { return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null; },
    setItem(key, value) { this.data[key] = value; },
  };
  ble.rememberScanner(memory, { id: "abc", name: "INNOVA 3020RS", catalogId: "innova-3020rs", supportTier: "restricted", driverId: "repair-sol-2" });
  const saved = ble.readRemembered(memory);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, "abc");
  ble.rememberScanner(memory, { id: "abc", name: "INNOVA 3020RS", catalogId: "innova-3020rs", supportTier: "restricted", driverId: "repair-sol-2" });
  assert.equal(ble.readRemembered(memory).length, 1);
}

{
  const iphone = fs.readFileSync(path.join(atdd, "ios/scanner/iphone-scanner.js"), "utf8");
  const guard = iphone.indexOf('const useElm = nameProfile.driverId === "elm-at" && hasChannel');
  const ati = iphone.indexOf('sendOptional(scanner, "ATI"');
  assert.ok(guard > 0 && ati > guard, "ELM commands run only after the scanner is classified and a write/notify channel exists");
  assert.match(iphone, /discoverOnly: true/);
  assert.match(iphone, /enableElmChannel/);
  assert.match(iphone, /enableRepairSol2Channel/);
  assert.match(iphone, /No diagnostic command was sent|No Repair Sol 2 command was sent/);
  assert.match(iphone, /DUMMY DIAGNOSTICS connection failed|explainConnectionFailure/);
  assert.match(iphone, /Repair Sol 2/);
  assert.doesNotMatch(iphone, /Connected to /);
  assert.match(fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"), /No diagnostic command was sent/);
  assert.doesNotMatch(fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"), /Connected to /);
}

// www mirrors must stay in sync for capability + VIN path.
assert.equal(
  fs.readFileSync(path.join(classic, "ble-obd-adapters.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/ble-obd-adapters.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "vehicleCatalog.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/vehicleCatalog.js"), "utf8")
);
assert.match(
  fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"),
  /identifyVehicleLive|uiFeaturesForScanner|applyFeatureVisibility/
);
assert.match(
  fs.readFileSync(path.join(atdd, "ios/scanner/iphone-scanner.js"), "utf8"),
  /identifyVehicleLive|currentUiFeatures|Mode 09/
);

console.log("ble-capability-vin.test.mjs passed");
