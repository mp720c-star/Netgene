/**
 * Engineering-order honesty gates (Build 61 follow-up):
 * - classic chassis reset must verify re-read (no bare 54 success)
 * - FIXD absCapable is partial, not true
 * - iOS Clear/Reset require GMLAN module confirmation
 * - iOS showCodes forwards incomplete/timeout flags
 * - www mirrors stay in sync
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const atdd = path.resolve(classic, "..");

function loadScan() {
  const windowObj = { window: {}, console };
  windowObj.globalThis = windowObj.window;
  runInNewContext(fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"), windowObj);
  return windowObj.window.ATDDVehicleScan;
}

const scan = loadScan();

{
  const seen = scan.classifyDiagnosticFailure({
    profile: { id: "fixd" },
    clearAccepted: true,
    postClearVerified: false,
    chassisCodesAfter: [],
    replies: ["54"],
    attemptedClear: true,
  });
  assert.equal(seen.classId, "CLEAR_ACCEPT_SEEN");
  assert.equal(seen.success, false);
  assert.equal(scan.assertNoFalseSuccess(seen).success, false);
}

{
  const verified = scan.classifyDiagnosticFailure({
    profile: { id: "chassis" },
    clearAccepted: true,
    postClearVerified: true,
    chassisCodesAfter: [],
    replies: ["54", "43 00"],
    attemptedClear: true,
  });
  assert.equal(verified.classId, "CLEAR_ACCEPT_VERIFIED");
  assert.equal(verified.success, true);
}

{
  const incomplete = scan.classifyReadOutcome({
    codes: [],
    reply: "",
    incomplete: true,
    timedOut: true,
  });
  assert.equal(incomplete.kind, "INCOMPLETE_SCAN");
  assert.equal(incomplete.ok, false);
}

{
  const fixd = scan.classifyAdapter("FIXD Sensor", "ELM327");
  assert.equal(fixd.absCapable, "partial");
  assert.equal(fixd.ebcmReach, "partial");
  assert.match(scan.scannerCapabilityMatrix(fixd).ebcmClaim, /PARTIAL/);
}

const classicBt = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
assert.match(classicBt, /async function resetChassisAidLive/);
assert.match(classicBt, /verifyAcceptedClearsLive\(scan, absCleared\.accepts/);
assert.match(classicBt, /postClearVerified:/);
assert.match(classicBt, /CLEAR_ACCEPT_SEEN|reset-unverifiable/);
assert.match(classicBt, /ebcmClaim/);

const iosScanner = fs.readFileSync(path.join(atdd, "ios/scanner/iphone-scanner.js"), "utf8");
assert.match(iosScanner, /function moduleConfirmedThisSession/);
assert.match(iosScanner, /function refuseUnverifiedModuleAction/);
assert.match(iosScanner, /moduleConfirmedThisSession\("bcm"\)/);
assert.match(iosScanner, /moduleConfirmedThisSession\("ebcm"\)/);
assert.match(iosScanner, /incomplete: opts\.incomplete === true/);
assert.match(iosScanner, /timedOut: opts\.timedOut === true/);
assert.match(iosScanner, /cancelled: opts\.cancelled === true/);
assert.match(iosScanner, /absCapable: "partial"/);

assert.equal(
  fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/obdVehicleScan.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/bluetooth.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(atdd, "ios/scanner/iphone-scanner.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/scanner/iphone-scanner.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "diagnostic-session.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/diagnostic-session.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "ble-obd-adapters.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/ble-obd-adapters.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "vehicleCapabilities.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/vehicleCapabilities.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "nhtsaVinDecode.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/nhtsaVinDecode.js"), "utf8")
);
assert.match(iosScanner, /identifyVehicleLive|currentUiFeatures|ATDDNhtsaVin/);
assert.match(classicBt, /identifyVehicleLive|applyFeatureVisibility|compatibilityReport/);
assert.doesNotMatch(
  fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"),
  /PRIMARY_VEHICLE = GMT900|PRIMARY_VEHICLE = \{[\s\S]*Sierra/
);

console.log("eng-order-honesty.test.mjs passed");
