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
assert.equal(scan.clearAccepted("OK"), false);

const adapterOnly = scan.classifyCommPhase({
  adapterConnected: true,
  commandSent: false
});
assert.equal(adapterOnly.phase, "ADAPTER_CONNECTED");
assert.equal(adapterOnly.success, false);

const okPhase = scan.classifyCommPhase({
  adapterConnected: true,
  commandSent: true,
  reply: "OK"
});
assert.equal(okPhase.phase, "COMMAND_TRANSMITTED");
assert.equal(okPhase.success, false);

const failClass = scan.assertNoFalseSuccess(
  scan.classifyDiagnosticFailure({
    profile: { id: "fixd" },
    clearAccepted: false,
    replies: ["NO DATA"],
    attemptedClear: true
  })
);
assert.equal(failClass.success, false);
assert.equal(failClass.classId, "ADAPTER_LIMITATION");

const activeClass = scan.assertNoFalseSuccess(
  scan.classifyDiagnosticFailure({
    profile: { id: "fixd" },
    clearAccepted: true,
    chassisCodesAfter: ["C0035"],
    replies: ["54"]
  })
);
assert.equal(activeClass.success, false);
assert.equal(activeClass.classId, "ACTIVE_VEHICLE_FAULT");

const acceptOnly = scan.assertNoFalseSuccess(
  scan.classifyDiagnosticFailure({
    profile: { id: "chassis" },
    clearAccepted: true,
    chassisCodesAfter: [],
    replies: ["54"]
  })
);
assert.equal(acceptOnly.success, false);
assert.equal(acceptOnly.classId, "CLEAR_ACCEPT_SEEN");

const okClass = scan.assertNoFalseSuccess(
  scan.classifyDiagnosticFailure({
    profile: { id: "chassis" },
    clearAccepted: true,
    postClearVerified: true,
    chassisCodesAfter: [],
    replies: ["54", "43 00"]
  })
);
assert.equal(okClass.success, true);
assert.equal(okClass.classId, "CLEAR_ACCEPT_VERIFIED");

const fixdAdapter = scan.classifyAdapter("FIXD", "ELM327 v1.5");
assert.equal(fixdAdapter.absCapable, "partial");
assert.equal(fixdAdapter.ebcmReach, "partial");
assert.match(scan.scannerCapabilityMatrix(fixdAdapter).ebcmClaim, /PARTIAL/i);

const eol = scan.parseMode03StyleCodes("43 01 33 00 00");
assert.ok(eol.codes.includes("P0133") || eol.codes.length >= 1);
assert.ok(!eol.codes.includes("P0000"));

assert.equal(scan.moduleRoleForNode({ request: "7E0", role: "ecm" }), "ecm");
assert.equal(scan.moduleRoleForNode({ request: "241", role: "ebcm" }), "ebcm");
assert.equal(scan.moduleRoleForNode(scan.GM_TCM_NODES[0]), "tcm");
assert.equal(scan.GM_TCM_NODES[0].verifiedFor2008Sierra, false);
assert.ok(Array.isArray(scan.discoveryNodesForRole("ecm")));
assert.ok(scan.discoveryNodesForRole("ecm").length > 0);
assert.ok(Array.isArray(scan.discoveryProtocolsForRole("bcm", { id: "fixd" })));
assert.ok(scan.discoveryProtocolsForRole("bcm", { id: "fixd" }).length > 0);
assert.ok(Array.isArray(scan.MODULE_DISCOVERY_READS));
assert.ok(scan.MODULE_DISCOVERY_READS.some((step) => step.command === "090A"));

session.logFieldExchange({
  mode: "probe",
  protocol: "ATSP6",
  role: "ebcm",
  requestId: "241",
  responseId: "641",
  phase: "UNSUPPORTED_OR_NO_DATA",
  raw: "NO DATA",
  parsedCodes: []
});
const fieldText = session.toText();
assert.match(fieldText, /Field exchanges/);
assert.match(fieldText, /role=ebcm/);
assert.match(fieldText, /NO DATA/);
const probeText = session.toProbeOnlyText();
assert.match(probeText, /probe-only diagnostic report/i);
assert.match(probeText, /Probe field exchanges/);
assert.match(probeText, /no automatic clear\/relearn\/module writes executed in this export/i);

console.log("chassis-tpms-session: helpers + honesty checks passed");
