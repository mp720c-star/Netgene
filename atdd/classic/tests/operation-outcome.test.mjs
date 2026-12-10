/**
 * Operation outcomes and stationary-vehicle write gate.
 * Synthetic replies only. Not a vehicle test.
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
  const transmitted = scan.classifyOperationOutcome({ commandSent: true, reply: "OK" });
  assert.equal(transmitted.state, "COMMAND_TRANSMITTED");
  assert.equal(transmitted.ok, false);
}

{
  const timeout = scan.classifyOperationOutcome({ commandSent: true, reply: "" });
  assert.equal(timeout.state, "COMMUNICATION_TIMEOUT");
  assert.equal(timeout.ok, false);
}

{
  const unsupported = scan.classifyOperationOutcome({ commandSent: true, reply: "NO DATA" });
  assert.equal(unsupported.state, "OPERATION_UNSUPPORTED");
  assert.equal(unsupported.ok, false);
}

{
  const rejected = scan.classifyOperationOutcome({ commandSent: true, rejected: true, reply: "7F 04 22" });
  assert.equal(rejected.state, "OPERATION_REJECTED");
  assert.equal(rejected.ok, false);
}

{
  const accepted = scan.classifyOperationOutcome({ commandSent: true, accepted: true, reply: "44" });
  assert.equal(accepted.state, "OPERATION_ACCEPTED");
  assert.equal(accepted.ok, false);
}

{
  const responded = scan.classifyOperationOutcome({ commandSent: true, moduleResponded: true, reply: "43 01 03 00" });
  assert.equal(responded.state, "MODULE_RESPONDED");
  assert.equal(responded.ok, false);
}

{
  const verified = scan.classifyOperationOutcome({
    commandSent: true,
    accepted: true,
    verified: true,
    faultsRemain: false,
  });
  assert.equal(verified.state, "OPERATION_INDEPENDENTLY_VERIFIED");
  assert.equal(verified.ok, true);
  assert.equal(verified.verifiedResult, "CLEARED");
}

{
  const remain = scan.classifyOperationOutcome({
    commandSent: true,
    accepted: true,
    verified: true,
    faultsRemain: true,
    remainingCodes: ["C0035"],
  });
  assert.equal(remain.state, "OPERATION_INDEPENDENTLY_VERIFIED");
  assert.equal(remain.ok, false);
  assert.equal(remain.verifiedResult, "FAULTS_REMAIN");
  assert.match(remain.summary, /C0035/);
}

{
  const phase = scan.classifyCommPhase({
    adapterConnected: true,
    commandSent: true,
    expectClear: true,
    reply: "44",
  });
  assert.equal(phase.phase, "TARGET_MODULE_RESPONDED_CLEAR_ACCEPT");
  assert.equal(phase.success, false);
  assert.equal(phase.operationState, "OPERATION_ACCEPTED");
}

{
  const moving = scan.evaluateWritePrerequisites({ speedReply: "41 0D 0C", rpmReply: "41 0C 0C 80" });
  assert.equal(moving.state, "VEHICLE_MOVING");
  assert.equal(moving.allowWrite, false);
  assert.equal(moving.speedKmh, 12);
  assert.equal(moving.commandSent, false);
}

{
  const parked = scan.evaluateWritePrerequisites({ speedReply: "41 0D 00", rpmReply: "41 0C 00 00" });
  assert.equal(parked.state, "STATIONARY_VERIFIED");
  assert.equal(parked.allowWrite, true);
  assert.equal(parked.rpm, 0);
}

{
  const running = scan.evaluateWritePrerequisites({ speedReply: "410D00", rpmReply: "410C0C80" });
  assert.equal(running.state, "ENGINE_RUNNING");
  assert.equal(running.allowWrite, false);
  assert.equal(running.rpm, 800);
}

{
  const noSpeed = scan.evaluateWritePrerequisites({ speedReply: "NO DATA", rpmReply: "41 0C 00 00" });
  assert.equal(noSpeed.state, "PREREQUISITE_UNVERIFIED");
  assert.equal(noSpeed.allowWrite, false);
}

{
  const noRpm = scan.evaluateWritePrerequisites({ speedReply: "41 0D 00", rpmReply: "NO DATA" });
  assert.equal(noRpm.allowWrite, false);
  assert.equal(noRpm.speedKmh, 0);
}

const classicBt = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
const iosScanner = fs.readFileSync(path.join(atdd, "ios/scanner/iphone-scanner.js"), "utf8");
for (const src of [classicBt, iosScanner]) {
  assert.match(src, /assertWritePrerequisites/);
  assert.match(src, /010C/);
  assert.match(src, /logOperationOutcome/);
  assert.match(src, /Clear ECM/);
  assert.match(src, /Clear ABS \/ EBCM/);
  assert.match(src, /Clear DIC \/ dash \+ ABS/);
}

assert.equal(
  fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"),
  fs.readFileSync(path.join(atdd, "ios/www/obdVehicleScan.js"), "utf8")
);

console.log("operation-outcome.test.mjs passed");
