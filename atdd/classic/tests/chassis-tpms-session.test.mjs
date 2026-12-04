import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = { window: {}, console, Date, Set, Map, Object, Array, String, Number, Boolean, Math, JSON };
context.globalThis = context.window;

runInNewContext(fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"), context);
runInNewContext(fs.readFileSync(path.join(classic, "diagnostic-session.js"), "utf8"), context);
runInNewContext(fs.readFileSync(path.join(classic, "tpms-relearn.js"), "utf8"), context);

const scan = context.window.ATDDVehicleScan;
const session = context.window.ATDDDiagnosticSession;
const tpms = context.window.ATDDTpmsRelearn;

assert.ok(scan && session && tpms);

assert.equal(
  scan.CHASSIS_RESET_KINDS.slice().sort().join(","),
  ["abs", "stabilitrak", "traction"].sort().join(",")
);
assert.match(scan.chassisResetLabel("abs"), /ABS/i);
assert.match(scan.chassisResetLabel("traction"), /Traction/i);
assert.match(scan.chassisResetLabel("stabilitrak"), /StabiliTrak/i);
assert.match(scan.chassisResetExplain("abs"), /Mode 04/i);
assert.ok(scan.chassisResetFailureActions("abs", { noAccept: true }).length >= 5);
assert.equal(
  scan.blockingChassisCodes(["P0300", "C0035", "U0121"]).join(","),
  "C0035,U0121"
);

const fixdCaps = scan.scannerCapabilityMatrix({ id: "fixd", label: "FIXD", absCapable: true });
assert.equal(fixdCaps.tpmsSensorProgramming, false);
assert.equal(fixdCaps.steeringAngleCalibration, false);
assert.equal(fixdCaps.firmwareReflash, false);
assert.ok(fixdCaps.unsupported.some((u) => /TPMS/i.test(u)));
assert.ok(fixdCaps.unsupported.some((u) => /reflash/i.test(u)));

const reach = scan.adapterReachPaths({ id: "fixd", label: "FIXD-class" });
assert.match(reach.summary, /cannot be user-reflashed|cannot be reflashed/i);
const reflash = reach.paths.find((p) => p.id === "fixd-firmware-reflash");
assert.ok(reflash && reflash.available === false);
const runtime = reach.paths.find((p) => p.id === "runtime-reconfig");
assert.ok(runtime && runtime.available === true);
const capture = reach.paths.find((p) => p.id === "fixd-capture-teach");
assert.ok(capture && capture.available === true);
const chassisPath = reach.paths.find((p) => p.id === "chassis-adapter");
assert.ok(chassisPath && chassisPath.available === true);

const stnReach = scan.adapterReachPaths({ id: "chassis", label: "OBDLink" });
assert.ok(stnReach.paths.find((p) => p.id === "stn-firmware" && p.available === true));
assert.ok(stnReach.paths.find((p) => p.id === "fixd-firmware-reflash" && p.available === false));

const sensors = scan.chassisSensorCapability({ id: "fixd" });
assert.equal(sensors.individualWheelSpeedPids, false);
assert.equal(sensors.steeringAngleCalibrationWrite, false);
assert.equal(sensors.vehicleSpeedPid010D, true);

const proc = tpms.procedureForVehicle("2008 GMC Sierra 1500 SLT");
assert.equal(proc.relearnExistingSupported, true);
assert.equal(proc.programNewSensorsWithElm, false);
assert.equal(proc.positions.length, 4);
assert.ok(proc.keyFobSteps.length >= 5);
assert.ok(proc.dicSteps.length >= 4);
assert.match(proc.distinction.program, /cannot program/i);
assert.match(tpms.tireMapSvg(), /1 LF/);

session.reset({ vehicleLabel: "2008 GMC Sierra 1500" });
session.setScanner({
  name: "FIXD",
  profileId: "fixd",
  profileLabel: "FIXD-class",
  absCapable: true
});
session.addUnsupported("TPMS new-sensor programming over ELM327/FIXD");
session.setCodesBefore(["C0035"], ["C0035"]);
session.logCommand("14", "NO DATA");
session.recordOutcome("ABS reset", false, "No clear-accept (54)");
session.addCorrectiveActions(["Probe ABS / EBCM again"]);
session.setCodesAfter(["C0035"], ["C0035"]);

const text = session.toText();
assert.match(text, /2008 GMC Sierra/);
assert.match(text, /FIXD/);
assert.match(text, /C0035/);
assert.match(text, /> 14/);
assert.match(text, /FAIL ABS reset/);
assert.match(text, /Probe ABS \/ EBCM again/);
assert.match(text, /No fabricated/);

const accept = scan.clearAccepted("6CF12854");
assert.equal(accept, true);
assert.equal(scan.clearAccepted("NO DATA"), false);
assert.equal(scan.clearAccepted("43 00"), false);

console.log("chassis-tpms-session: helpers + honesty checks passed");
