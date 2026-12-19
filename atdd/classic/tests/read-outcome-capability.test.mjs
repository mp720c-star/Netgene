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
assert.ok(scan && typeof scan.classifyReadOutcome === "function");
assert.ok(typeof scan.featureAvailability === "function");

{
  const codes = scan.classifyReadOutcome({
    codes: ["P0300"],
    reply: "43 01 03 00",
    moduleResponded: true,
  });
  assert.equal(codes.kind, "CODES_PRESENT");
  assert.equal(codes.ok, true);
}

{
  const zero = scan.classifyReadOutcome({
    codes: [],
    reply: "43 00",
    moduleResponded: true,
    endOfListSeen: true,
  });
  assert.equal(zero.kind, "GENUINE_ZERO_CODES");
  assert.equal(zero.ok, true);
}

{
  const fail = scan.classifyReadOutcome({
    codes: [],
    reply: "UNABLE TO CONNECT",
    commandSent: true,
  });
  assert.equal(fail.kind, "COMM_FAILURE");
  assert.equal(fail.ok, false);
  assert.match(fail.summary, /Not a genuine zero-code/);
}

{
  const nodata = scan.classifyReadOutcome({
    codes: [],
    reply: "NO DATA",
    commandSent: true,
  });
  assert.equal(nodata.kind, "UNSUPPORTED_OR_NO_DATA");
  assert.equal(nodata.ok, false);
}

{
  const field = scan.featureAvailability({
    gates: {
      channel: "testflight-field",
      allow_unverified_vehicle_writes: true,
      allow_case_relearn: false,
    },
    profile: { id: "fixd" },
    vehicleLabel: "2008 GMC Sierra 1500",
  });
  assert.equal(field.vehicleWrites, true);
  assert.equal(field.caseRelearn.available, false);
  assert.equal(field.caseRelearn.gateEnabled, false);
  assert.equal(field.tpms.elmSensorProgramming, false);
  assert.match(field.tpms.reason, /key-fob|DIC/i);
}

{
  const gated = scan.featureAvailability({
    gates: {},
    profile: { id: "fixd" },
    vehicleLabel: "2008 GMC Sierra",
  });
  assert.equal(gated.vehicleWrites, false);
}

// UI wiring: Stop scan control + restore/cancel helpers present
const iosScanner = fs.readFileSync(path.join(atdd, "ios/scanner/iphone-scanner.js"), "utf8");
assert.match(iosScanner, /btnBtCancelScan/);
assert.match(iosScanner, /function requestScanCancel/);
assert.match(iosScanner, /function recoverScannerSession/);
assert.match(iosScanner, /classifyReadOutcome/);
assert.match(iosScanner, /featureAvailability/);
assert.match(iosScanner, /await restoreFunctional\(scanner\)/);

const classicBt = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
assert.match(classicBt, /btnBtCancelScan/);
assert.match(classicBt, /throwIfScanCancelled/);
assert.match(classicBt, /restoreAfterOperation/);
assert.match(classicBt, /verifyAcceptedClearsLive/);
assert.match(classicBt, /caseRelearn/);
assert.match(classicBt, /Clear ECM Mode 04 accept seen — verifying/);
assert.equal(
  JSON.stringify(Array.from(scan.RESTORE_HEADER || [])),
  JSON.stringify(["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", "ATSP6"])
);
assert.equal(
  JSON.stringify(Array.from(scan.RESTORE_BETWEEN_NODES || [])),
  JSON.stringify(["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF"])
);

const wwwHtml = fs.readFileSync(path.join(atdd, "ios/www/index.html"), "utf8");
assert.match(wwwHtml, /id="btnBtCancelScan"/);

const classicHtml = fs.readFileSync(path.join(classic, "index.html"), "utf8");
assert.match(classicHtml, /id="btnBtCancelScan"/);

// Mirrors stay in sync for TF www package
assert.equal(
  fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/obdVehicleScan.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(atdd, "ios/scanner/iphone-scanner.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/scanner/iphone-scanner.js"), "utf8")
);
assert.equal(
  fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/bluetooth.js"), "utf8")
);

console.log("read-outcome-capability.test.mjs passed");
