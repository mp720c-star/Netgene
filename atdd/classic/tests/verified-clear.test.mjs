/**
 * Regression: verified module clears (build-58 defects).
 *
 * Build 58 / pre-fix Probe-only path claimed clears off, then:
 * - treated missing gates as clears allowed (fail-open)
 * - counted a clear-accept from any module as success for the target
 * - re-read only Mode 03/07 after ABS/BCM clear (never the cleared module)
 * - treated silent post-clear replies as "no faults remain"
 * - sent UDS $14 first on GMLAN BCM/EBCM instead of GMW3110 $04
 *
 * These tests fail against that scanner shape and pass on the verified-clear tip.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iosScanner = path.resolve(classic, "../ios/scanner/iphone-scanner.js");
const iosWwwScanner = path.resolve(classic, "../ios/www/scanner/iphone-scanner.js");

function load(filePath, extras) {
  const ctx = { window: {}, globalThis: null, console };
  Object.assign(ctx.window, extras || {});
  ctx.globalThis = ctx.window;
  runInNewContext(fs.readFileSync(filePath, "utf8"), ctx);
  return ctx.window;
}

const verified = load(path.join(classic, "verifiedClear.js")).ATDDVerifiedClear;
assert.ok(verified, "verifiedClear.js must export ATDDVerifiedClear");

// --- Gate fail-closed ---
assert.equal(verified.vehicleWritesAllowedFromGates(null), false);
assert.equal(verified.vehicleWritesAllowedFromGates(undefined), false);
assert.equal(verified.vehicleWritesAllowedFromGates({}), false, "missing gates → clears OFF");
assert.equal(
  verified.vehicleWritesAllowedFromGates({
    channel: "testflight-probe-only",
    allow_unverified_vehicle_writes: false,
  }),
  false
);
assert.equal(
  verified.vehicleWritesAllowedFromGates({
    channel: "testflight-probe-only",
    allow_unverified_vehicle_writes: true,
  }),
  true
);
assert.equal(
  verified.vehicleWritesAllowedFromGates({
    channel: "testflight-field",
    allow_unverified_vehicle_writes: false,
  }),
  false
);
assert.equal(
  verified.vehicleWritesAllowedFromGates({
    channel: "testflight-field",
    allow_unverified_vehicle_writes: true,
  }),
  true,
  "testflight-field with writes flag → clears ON"
);
assert.equal(
  verified.vehicleWritesAllowedFromGates({ channel: "mystery-channel" }),
  false,
  "unknown channel without flag → fail closed"
);
console.log("verified-clear: gates fail closed when missing or probe-only");

// --- evaluateVerifiedClear statuses ---
{
  const noAccept = verified.evaluateVerifiedClear({
    moduleLabel: "EBCM",
    accepted: false,
    afterCodes: [],
    reReadOk: true,
  });
  assert.equal(noAccept.ok, false);
  assert.equal(noAccept.status, "no-accept");

  const silent = verified.evaluateVerifiedClear({
    moduleLabel: "EBCM",
    accepted: true,
    afterCodes: [],
    reReadOk: false,
  });
  assert.equal(silent.ok, false);
  assert.equal(silent.status, "unverifiable");
  assert.match(silent.message, /not answer|re-read/i);

  const returned = verified.evaluateVerifiedClear({
    moduleLabel: "EBCM",
    accepted: true,
    beforeCodes: ["C0035"],
    afterCodes: ["C0035", "C0561"],
    reReadOk: true,
  });
  assert.equal(returned.ok, false);
  assert.equal(returned.status, "returned");
  assert.deepEqual(Array.from(returned.returnedCodes), ["C0035", "C0561"]);
  assert.match(returned.message, /returned|repair/i);

  const cleared = verified.evaluateVerifiedClear({
    moduleLabel: "EBCM",
    accepted: true,
    beforeCodes: ["C0035"],
    afterCodes: [],
    reReadOk: true,
  });
  assert.equal(cleared.ok, true);
  assert.equal(cleared.status, "cleared");
}
console.log("verified-clear: evaluateVerifiedClear covers no-accept / unverifiable / returned / cleared");

// --- Attribution via clearAcceptFrames ---
const scanWin = load(path.join(classic, "obdVehicleScan.js"));
const scan = scanWin.ATDDVehicleScan;
assert.ok(scan.clearAcceptedForNode);
assert.equal(scan.clearAccepted("643 01 54\r>", "643"), true);
assert.equal(scan.clearAccepted("7E8 01 44\r>", "643"), false, "ECM accept must not count for EBCM");
assert.equal(
  scan.clearAcceptedForNode("643 01 54\r>", { request: "243", response: "643" }),
  true
);
assert.equal(
  scan.clearAcceptedForNode("7E8 01 44\r>", { request: "243", response: "643" }),
  false
);
assert.equal(
  verified.attributedClearAccepted(scan, "641 01 44\r>", { request: "241", response: "641" }),
  true
);
assert.equal(
  verified.attributedClearAccepted(scan, "643 01 54\r>", { request: "241", response: "641" }),
  false,
  "EBCM accept must not count for BCM"
);
console.log("verified-clear: clear accepts are attributed to the target module ID");

// --- GMW3110 $04 first for CAN BCM/EBCM ---
assert.equal(scan.GMLAN_CLEAR_COMMANDS[0], "04");
assert.deepEqual(scan.ebcmClearCommandsFor({ request: "243", response: "643", bus: "can" })[0], "04");
assert.deepEqual(scan.ebcmClearCommandsFor({ request: "241", response: "641", bus: "can" })[0], "04");
assert.ok(scan.ebcmClearCommandsFor({ request: "243", bus: "can" }).includes("14FFFFFF"));
assert.deepEqual(scan.ebcmClearCommandsFor({ request: "6C29F1", bus: "j1850" })[0], "14");
console.log("verified-clear: GMW3110 $04 is first CAN clear for BCM/EBCM");

// --- Scanner source contracts (catch build-58 shape) ---
const scannerSrc = fs.readFileSync(iosScanner, "utf8");
const scannerWww = fs.readFileSync(iosWwwScanner, "utf8");
assert.equal(scannerSrc, scannerWww, "ios/scanner and ios/www/scanner copies must stay mirrored");

assert.match(scannerSrc, /ATDDVerifiedClear/);
assert.match(scannerSrc, /evaluateVerifiedClear|evaluateModuleClearVerdict/);
assert.match(scannerSrc, /verifyAcceptedClears/);
assert.match(scannerSrc, /readModuleCodesForVerifiedClear/);
assert.match(scannerSrc, /Missing gates file: fail closed/);
assert.match(scannerSrc, /return false;\n\}/);
assert.doesNotMatch(
  scannerSrc,
  /Missing gates file: keep clears available/,
  "build-58 fail-open comment must be gone"
);
assert.match(scannerSrc, /Vehicle-changing commands are disabled \(ATDD_RELEASE_GATES\)\. No Clear ABS/);
assert.match(scannerSrc, /clear-returned|codes returned/);
assert.match(scannerSrc, /Silence is not success/);
assert.match(scannerSrc, /GMW3110 \$04/);
// ABS clear success must not rest on Mode 03/07 emissions rescan alone.
assert.doesNotMatch(
  scannerSrc,
  /Clear ABS \/ EBCM path accepted\.\s*\n\s*if \(typeof api\.postClearBrakeLampHint/,
  "must not claim ABS clear success before module re-read"
);
assert.match(scannerSrc, /re-reading EBCM \(not Mode 03\/07 alone\)/);

const bluetooth = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
assert.match(bluetooth, /ATDDVerifiedClear|vehicleWritesAllowedFromGates/);
assert.match(bluetooth, /Missing gates file: fail closed/);
assert.match(bluetooth, /clearedCount/);
assert.match(bluetooth, /attributed/);

const html = fs.readFileSync(path.join(classic, "index.html"), "utf8");
assert.match(html, /src="\.\/verifiedClear\.js"/);
assert.ok(
  html.indexOf('src="./verifiedClear.js"') < html.indexOf('src="./bluetooth.js"'),
  "verifiedClear.js must load before bluetooth.js"
);
const iosHtml = fs.readFileSync(path.join(classic, "../ios/www/index.html"), "utf8");
assert.match(iosHtml, /src="\.\/verifiedClear\.js"/);
assert.ok(
  iosHtml.indexOf('src="./verifiedClear.js"') < iosHtml.indexOf('src="./scanner/iphone-scanner.js"')
);

const gatesTest = fs.readFileSync(path.join(classic, "tests/release-gates.test.mjs"), "utf8");
assert.ok(gatesTest.length > 0);

console.log("verified-clear: scanner/bluetooth source contracts catch build-58 defects");
console.log("verified-clear.test.mjs passed");
