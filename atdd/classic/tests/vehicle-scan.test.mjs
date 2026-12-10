import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = { window: {}, globalThis: {} };
context.globalThis = context.window;
runInNewContext(fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"), context);
runInNewContext(fs.readFileSync(path.join(classic, "scanReadout.js"), "utf8"), context);
const scan = context.window.ATDDVehicleScan;
const readout = context.window.ATDDScanReadout;

function list(value) {
  return JSON.parse(JSON.stringify(value));
}

const sierra = scan.buildReport([{ raw: "0\r4300\r430200160325\r>" }]);
assert.deepEqual(list(sierra.uniqueCodes), ["P0016", "P0325"]);
assert.deepEqual(list(sierra.chassisCodes), []);
assert.equal(sierra.answered, true);
assert.equal(sierra.modules.length, 1);
assert.deepEqual(list(sierra.modules[0].stored), ["P0016", "P0325"]);
assert.deepEqual(list(sierra.modules[0].pending), []);
assert.deepEqual(list(sierra.modules[0].moduleCodes), []);

const split = scan.buildReport([{
  raw: "7E8 43 02 00 16 03 25\r7EA 43 00\r7E8 47 03 00 16 03 25 01 57\r>"
}]);
assert.deepEqual(list(split.modules.find((item) => item.id === "7E8").stored), ["P0016", "P0325"]);
assert.deepEqual(list(split.modules.find((item) => item.id === "7E8").pending), ["P0016", "P0325", "P0157"]);
assert.deepEqual(list(split.modules.find((item) => item.id === "7EA").stored), []);
assert.equal(split.modules.find((item) => item.id === "7EA").sawStored, true);

const vin = "2GTEK133081152274";
const vinBytes = Array.from(vin, (char) => char.charCodeAt(0).toString(16).toUpperCase()).join(" ");
const status = scan.buildReport([{
  raw: [
    "7E8 41 01 82 00 00 00",
    "7EA 41 01 00 00 00 00",
    "7E8 41 03 02 00",
    "7E8 41 30 02",
    "7E8 41 31 00 0C",
    "7EA 41 31 00 08",
    "7E8 41 21 00 06",
    "7EA 49 02 01 " + vinBytes,
    "7EC 59 02 FF 40 35 00 08 40 45 00 08",
    ">"
  ].join("\r")
}]);
const engine = status.modules.find((item) => item.id === "7E8");
const other = status.modules.find((item) => item.id === "7EA");
const chassis = status.modules.find((item) => item.id === "7EC");
assert.equal(engine.mil, true);
assert.equal(engine.dtcCount, 2);
assert.deepEqual(list(engine.loop), ["Closed loop"]);
assert.equal(engine.warmups, 2);
assert.equal(engine.distanceClearKm, 12);
assert.equal(scan.formatDistance(12), "12 km (7.5 mi)");
assert.equal(scan.formatDistance(8), "8 km (5.0 mi)");
assert.equal(other.mil, false);
assert.equal(other.dtcCount, 0);
assert.equal(other.distanceClearKm, 8);
assert.equal(other.vin, vin);
assert.equal(engine.distanceMilKm, 6);
assert.deepEqual(list(chassis.moduleCodes.map((row) => row.code)), ["C0035", "C0045"]);
assert.equal(chassis.moduleCodes[0].label, "confirmed");
assert.deepEqual(list(status.chassisCodes), ["C0035", "C0045"]);
assert.ok(!status.uniqueCodes.includes("P0300"));
assert.ok(!status.uniqueCodes.includes("P0573"));

const silent = scan.buildReport([{ raw: "NO DATA\r>" }, { raw: "CAN ERROR\r>" }]);
assert.equal(silent.answered, false);
assert.deepEqual(list(silent.uniqueCodes), []);
assert.deepEqual(list(silent.chassisCodes), []);
const rejected = scan.buildReport([{ raw: "7F 03 11\r>" }]);
assert.equal(rejected.answered, true);
assert.deepEqual(list(rejected.uniqueCodes), []);
assert.equal(scan.replyHasVehicleData("NO DATA\r>"), false);
assert.equal(scan.replyHasVehicleData("7EC 59 02 FF 40 35 00 08\r>"), true);
assert.equal(scan.needsExtendedSession("7F 19 7E\r>"), true);
assert.deepEqual(list(scan.adapterHeader({ request: "7E4", response: "7EC" }).slice(0, 2)), ["ATSH7E4", "ATCRA7EC"]);

const lookup = (code) => {
  if (code === "P0016") return { code, description: "Crankshaft Position-Camshaft Position Correlation", inDatabase: true };
  if (code === "C0035") return { code, description: "Right Front Wheel Speed Sensor", inDatabase: true };
  return { code, description: readout.UNKNOWN_CODE, inDatabase: false };
};
const view = readout.buildScanReadout({ ok: true, reply: "vehicle", report: status }, lookup);
assert.equal(view.status, "report");
assert.ok(view.items.some((item) => item.code === "C0035" && item.inDatabase));
assert.ok(!view.items.some((item) => item.code === "P0300"));
const missed = readout.buildScanReadout({ ok: true, reply: "NO DATA\r>", report: silent }, lookup);
assert.equal(missed.status, "no-reply");
assert.equal(missed.items.length, 0);

const html = fs.readFileSync(path.join(classic, "index.html"), "utf8");
assert.match(html, /id="btnBtClearVehicle"/);
assert.match(html, /id="btnBtClearEcm"/);
assert.match(html, /id="btnBtClearBcm"/);
assert.match(html, /id="btnBtClearDicDash"/);
assert.match(html, /id="btnBtCamCrankRelearn"/);
assert.match(html, /id="btnBtStabilitrak"/);
assert.match(html, /id="stabilitrakPanel"/);
assert.match(html, /id="btnStabilitrakLampReset"/);
assert.match(html, /id="clearCodesDialog"/);
assert.match(html, /Clear ABS \/ EBCM/);
assert.match(html, /Clear ECM/);
assert.match(html, /Clear BCM/);
assert.match(html, /Clear DIC \/ dash \+ ABS/);
assert.match(html, /Cam \/ crank relearn/);
assert.match(html, /StabiliTrak \/ Traction/);
assert.match(html, /Probe ABS \/ EBCM/);
assert.ok(scan.GM_ECM_NODES.some((node) => node.request === "7E0"));
assert.ok(scan.GM_BCM_NODES.some((node) => node.request === "6C40F1"));
assert.equal(scan.CASE_LEARN_ENABLE, "AE04040400000000");
assert.ok(typeof scan.allBcmClearTargets === "function");
// BCM 241/641 (2010 GMT900 capture; candidate for 2008). 244 had no documented source.
assert.ok(scan.allBcmClearTargets().some((node) => node.request === "241"));
assert.ok(!scan.allBcmClearTargets().some((node) => node.request === "244"));
assert.ok(scan.isBcmNode({ request: "6C40F1", role: "bcm" }));
assert.ok(scan.isEcmNode({ request: "7E0", role: "ecm" }));
assert.match(scan.postCamCrankRelearnHint(), /CASE|4000|Clear ECM/i);
assert.match(html, /src="\.\/obdVehicleScan\.js"/);
assert.match(html, /id="btnClearCodes"/);
assert.ok(scan.EXTRA_NODES.length >= 5);
assert.ok(scan.EXTRA_NODES.some((node) => node.request === "7B0"));
// EBCM 243/643, BCM 241/641. 24C/64C is the IPC on low-speed GMLAN and must not be probed as ABS.
assert.ok(scan.GM_CANDIDATE_NODES.some((node) => node.request === "243" && node.role === "ebcm"));
assert.ok(scan.GM_CANDIDATE_NODES.some((node) => node.request === "241" && node.role === "bcm"));
assert.ok(!scan.GM_CANDIDATE_NODES.some((node) => node.request === "24C"));
const probeOrder = scan.allProbeNodes().map((node) => node.request);
assert.equal(probeOrder[0], "243");
assert.ok(probeOrder.indexOf("243") < probeOrder.indexOf("7E0"));
assert.ok(scan.MODULE_READS.some((step) => step.command === "1902FF"));
assert.deepEqual(list(scan.adapterHeaderSoft({ request: "241", response: "641" })), ["ATSH241"]);
assert.ok(scan.chassisAbsCandidates().some((node) => node.request === "243"));
assert.ok(!scan.chassisAbsCandidates().some((node) => node.request === "241"));
assert.ok(scan.chassisAbsCandidates().some((node) => node.request === "6C29F1"));
assert.equal(scan.chassisAbsCandidates()[0].request, "6C29F1");
assert.equal(scan.PRIMARY_VEHICLE.source, "unidentified");
assert.match(scan.PRIMARY_VEHICLE.label, /Unknown vehicle|identify first/i);
assert.equal(scan.GMT900_REFERENCE_VEHICLE.year, 2008);
assert.match(scan.GMT900_REFERENCE_VEHICLE.label, /Sierra/);
assert.ok(scan.UNKNOWN_VEHICLE);
assert.equal(typeof scan.identifyVehicleFromVin, "function");
assert.equal(typeof scan.uiFeaturesForScanner, "function");
assert.ok(scan.SIERRA_ABS_PROBE_NODES.length <= 6);
assert.ok(scan.SIERRA_ABS_PROBE_NODES.some((node) => node.request === "18DA28F1"));
assert.ok(scan.FIXD_EBCM_PROTOCOLS.some((step) => step.command === "ATTP2"));
assert.ok(scan.FIXD_EBCM_PROTOCOLS.some((step) => step.command === "ATSP2"));
assert.ok(scan.FIXD_EBCM_PROTOCOLS.some((step) => step.command === "ATSP6"));
assert.ok(scan.FIXD_EBCM_PROTOCOLS.some((step) => step.command === "ATSP7"));
assert.ok(scan.CHASSIS_EBCM_PROTOCOLS.some((step) => step.command === "ATSP6"));
assert.ok(scan.GM_J1850_NODES.some((node) => node.request === "6C29F1"));
assert.deepEqual(list(scan.CHASSIS_EBCM_SETUP), ["ATH1", "ATAL", "ATCAF1", "ATSTFF"]);
assert.equal(scan.classifyAdapter("OBDLink CX", "STN2120").id, "chassis");
assert.equal(scan.classifyAdapter("Vgate iCar Pro", "").id, "chassis");
assert.equal(scan.classifyAdapter("FIXD", "ELM327").id, "fixd");
assert.equal(scan.classifyAdapter("FIXD", "ELM327").absCapable, "partial");
assert.equal(scan.classifyAdapter("FIXD", "ELM327").ebcmReach, "partial");
assert.equal(scan.classifyAdapter("VEEPEAK", "ELM327 v1.5").id, "generic");
assert.equal(scan.classifyAdapter("VEEPEAK", "ELM327 v1.5").absCapable, "partial");
assert.equal(scan.classifyAdapter("OBDLink CX", "STN2120").absCapable, true);
assert.deepEqual(
  list(scan.ebcmHeaderAttempts({ request: "241", response: "641" }, { id: "fixd" })[0].commands),
  ["ATSH241", "ATCRA641", "ATFCSH241", "ATFCSD300000", "ATFCSM1"]
);
assert.deepEqual(
  list(scan.ebcmHeaderAttempts({ request: "241", response: "641" }, { id: "fixd" })[1].commands),
  ["ATSH241"]
);
assert.deepEqual(
  list(scan.ebcmHeaderAttempts({ request: "6C29F1", response: null, bus: "j1850" }, { id: "fixd" })[0].commands),
  ["ATSH6C29F1"]
);
assert.deepEqual(
  list(scan.ebcmHeaderAttempts({ request: "241", response: "641" }, { id: "chassis" })[0].commands),
  ["ATSH241", "ATCRA641", "ATFCSH241", "ATFCSD300000", "ATFCSM1"]
);
assert.deepEqual(list(scan.ebcmSetupFor({ id: "chassis" })), ["ATH1", "ATAL", "ATCAF1", "ATSTFF"]);
assert.deepEqual(list(scan.ebcmSetupFor({ id: "fixd" })), ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF1"]);
assert.equal(scan.protocolBus({ command: "ATTP2" }), "j1850");
assert.equal(scan.ebcmNodesFor({ command: "ATSP2", bus: "j1850" })[0].request, "6C29F1");
assert.deepEqual(list(scan.ebcmClearCommandsFor({ request: "6C29F1", bus: "j1850" })), ["14", "14FFFF00", "14FFFFFF"]);
assert.equal(scan.ebcmClearCommandsFor({ request: "241", bus: "can" })[0], "04", "GMW3110 $04 first on CAN BCM");
assert.ok(scan.ebcmClearCommandsFor({ request: "241", bus: "can" }).includes("14FFFFFF"));
assert.equal(scan.clearAccepted("54\r>"), true);
assert.equal(scan.clearAccepted("6C F1 29 54\r>"), true);
assert.equal(scan.clearAccepted("NO DATA\r>"), false);
assert.equal(scan.clearAccepted("7F 14 11\r>"), false);
assert.equal(scan.clearAccepted("7F14\r>"), false);
// Bare adapter OK is COMMAND_TRANSMITTED only — never ECU clear success.
assert.equal(scan.clearAccepted("OK\r>"), false);
// False-success regressions: 44/54 must be the service byte of a reply frame.
assert.equal(scan.clearAccepted("644 02 41 00\r>"), false, "644 header is not a clear accept");
assert.equal(scan.clearAccepted("7E8 05 45 00 00 00 00\r>"), false, "05 45 data is not 54");
assert.equal(scan.clearAccepted("7E8 01 44\r>"), true);
assert.equal(scan.clearAccepted("643 01 54\r>"), true);
assert.equal(scan.clearAcceptFrames("7E8 01 44\r>", "643").length, 0, "accept from the ECM is not an EBCM accept");
assert.equal(scan.clearAcceptFrames("643 01 54\r>", "643").length, 1);
// Relearn: adapter OK / echoed AE command / 6C header are not device-control accepts.
assert.equal(scan.deviceControlAccepted("OK\r>"), false);
assert.equal(scan.deviceControlAccepted("AE04040400000000\rOK\r>"), false);
assert.equal(scan.deviceControlAccepted("6C F1 10 7F AE 12\r>"), false);
assert.equal(scan.deviceControlAccepted("6C F1 10 EE 04\r>"), true);
assert.equal(scan.ABS_PROBE_BUDGET_MS, 60000);
assert.equal(scan.ABS_CLEAR_BUDGET_MS, 90000);
assert.equal(scan.ABS_SILENT_NODE_LIMIT, 3);
assert.equal(scan.isSilentBusReply("NO DATA\r>"), true);
assert.equal(scan.isSilentBusReply(""), true);
assert.equal(scan.isSilentBusReply("6C F1 29 59 01 72 17\r>"), false);
assert.equal(scan.budgetExceeded(Date.now() - 1), true);
assert.equal(scan.budgetExceeded(Date.now() + 60000), false);
assert.match(scan.absBudgetMessage("probe"), /Probe ABS|TPMS|60s/i);
assert.match(scan.absBudgetMessage("clear"), /Clear ABS|TPMS|90s/i);
assert.match(scan.postClearBrakeLampHint(), /TPMS|parking-brake|fluid/i);
assert.equal(scan.replyLooksLikeAbs("6C F1 29 59 01 72 17\r>"), true);
assert.equal(scan.absCodeBadge("C0035"), "ABS");
assert.equal(scan.absCodeBadge("U0121"), "ABS link");
assert.match(scan.postClearBrakeLampHint(), /60s|10 mph|Traction Control Off|Stabilitrak|TPMS/i);
assert.equal(scan.STABILITRAK_LAMP_WAIT_MS, 60000);
assert.ok(scan.stabilitrakLampResetSteps().length >= 5);
assert.match(scan.stabilitrakOffHint(), /dash|Traction|UNVERIFIED/i);
assert.match(scan.stabilitrakOnHint(), /lamp reset|dash|10 mph/i);
assert.match(scan.dicDashClearHint(), /DIY repair is not finished|message-center|Stabilitrak/i);
assert.ok(scan.MODULE_READS_SAFE.every((step) => step.command !== "1902FF"));
assert.ok(!scan.MODULE_READS_SAFE.some((step) => step.command === "1003"));

const bluetooth = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
assert.match(bluetooth, /CLEAR_MODULE/);
assert.match(bluetooth, /acceptAllDevices:\s*true/);
assert.match(bluetooth, /NAME_FILTERS/);
assert.match(bluetooth, /SIERRA_ABS_PROBE_NODES|probeAbsShortLive/);
assert.match(bluetooth, /FIXD_EBCM_PROTOCOLS|ATSP6|CHASSIS_EBCM|classifyAdapter|ebcmProtocolsFor/);
assert.match(bluetooth, /MODULE_READS_SAFE|ebcmReadsFor/);
assert.match(bluetooth, /absNoAnswerMessage|J1850|beyond FIXD/);
assert.match(bluetooth, /restoreHeadersBetweenNodes|RESTORE_BETWEEN_NODES|ATAR/);
assert.match(bluetooth, /COMMAND_TRANSMITTED|CLEAR_ACCEPT_VERIFIED|logFieldExchange/);
assert.match(bluetooth, /ebcmClearCommandsFor|read-before-clear|3E00/);
assert.match(bluetooth, /clearEcmLive|btnBtClearEcm|Clear ECM/);
assert.match(bluetooth, /clearBcmLive|btnBtClearBcm|Clear BCM/);
assert.match(bluetooth, /clearDicDashLive|btnBtClearDicDash|Clear DIC \/ dash/);
assert.match(bluetooth, /camCrankRelearnLive|btnBtCamCrankRelearn|CASE_LEARN_ENABLE/);
assert.match(bluetooth, /bindStabilitrakUi|startLampResetGuide|btnBtStabilitrak/);
assert.match(bluetooth, /showStabilitrakPanel|stabilitrakTurnOn|stabilitrakTurnOff/);
assert.doesNotMatch(bluetooth, /btnBluetoothTop/);
assert.doesNotMatch(bluetooth, /allProbeNodes\(\)/);
assert.doesNotMatch(bluetooth, /EXTENDED_SESSION/);
assert.doesNotMatch(bluetooth, /absNeedsChassisAdapterMessage/);
assert.match(bluetooth, /ABS_PROBE_BUDGET_MS|isSilentBusReply|alsoPhysical04:\s*false/);
assert.doesNotMatch(bluetooth, /alsoPhysical04:\s*true/);
assert.match(bluetooth, /TPMS tire-pressure light is not cleared/);

console.log("vehicle-scan: live Mode 03 capture, per-module status, chassis codes, ECM/BCM/ABS clear, Stabilitrak/traction lamp reset, cam/crank relearn, and empty replies covered");
