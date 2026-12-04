import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = {
  window: {},
  console,
  Date,
  Set,
  Map,
  Object,
  Array,
  String,
  Number,
  Boolean,
  Math,
  JSON
};
context.globalThis = context.window;

runInNewContext(
  fs.readFileSync(path.join(classic, "vehicle-transport-registry.js"), "utf8"),
  context
);
runInNewContext(
  fs.readFileSync(path.join(classic, "stereo-diag-feasibility.js"), "utf8"),
  context
);

const registry = context.window.ATDDVehicleTransportRegistry;
const stereo = context.window.ATDDStereoDiagFeasibility;
assert.ok(registry && stereo);

assert.ok(registry.TRANSPORTS.length >= 7);
assert.equal(registry.byId("ble-obd").status, "PRODUCTION");
assert.equal(registry.byId("ble-obd").readOnlyFeasible, true);
assert.equal(registry.byId("stereo-bluetooth-direct").readOnlyFeasible, false);
assert.equal(registry.byId("stereo-maestro").readOnlyFeasible, false);
assert.equal(registry.byId("carplay-aa").readOnlyFeasible, false);
assert.equal(registry.byId("direct-vehicle-bt").status, "NOT_ON_2008_SIERRA");
assert.equal(registry.productionTransports().length, 1);
assert.ok(registry.readOnlyCandidates().every((t) => t.readOnlyFeasible === true));

assert.equal(stereo.classifyDeviceName("FIXD Sensor").classId, "ble-obd");
assert.equal(stereo.classifyDeviceName("Veepeak OBDCheck").classId, "ble-obd");
assert.equal(stereo.classifyDeviceName("Maestro RR2").classId, "maestro-flash");
assert.equal(stereo.classifyDeviceName("Pioneer AVH-2550NEX").classId, "stereo-audio");
assert.equal(stereo.classifyDeviceName("Random Watch").classId, "unknown-ble");

const gatt = stereo.classifyGattServices(["fff0", "1800"]);
assert.ok(gatt.hints.includes("uart-like-obd-candidate"));
assert.ok(gatt.hints.includes("generic-gap-gatt"));

const verdict = stereo.documentedVerdict();
assert.equal(verdict.stereoToPhoneDtcStream, false);
assert.ok(verdict.nextLegitimatePaths.length >= 3);

const report = stereo.buildFeasibilityReport({
  discoveries: [
    { name: "FIXD", id: "1", services: ["fff0"] },
    { name: "Pioneer AVH", id: "2", services: [] },
    { name: "ADS-MRR2", id: "3", services: [] }
  ]
});
assert.equal(report.fabricated, false);
assert.equal(report.stereoSourcedDtcsClaimed, 0);
assert.equal(report.obdAdapterCandidates, 1);
assert.equal(report.verdict.stereoToPhoneDtcStream, false);
assert.equal(report.maestro.ownerInstallConfirmed, false);
assert.equal(report.stereo.phoneDiagApiDocumented, false);
assert.match(report.vehicle.dlc.pin6_14, /High-speed GMLAN/);
assert.ok(report.transports.some((t) => t.id === "wifi-obd"));

const text = stereo.reportToText(report);
assert.match(text, /stereoToPhoneDtcStream=false/);
assert.match(text, /stereoSourcedDtcsClaimed=0/);
assert.match(text, /Pioneer AVH-2550NEX/);
assert.match(text, /FIXD/);
assert.doesNotMatch(text, /FABRICATED DTC/);

const bluetoothSrc = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
assert.match(bluetoothSrc, /stereoSourcedDtcsClaimed=/);

const sample = fs.readFileSync(
  path.join(classic, "tests/fixtures/stereo-feasibility-log.sample.txt"),
  "utf8"
);
assert.match(sample, /STEREO_BT/);
assert.match(sample, /FIXD_OBD/);
assert.match(sample, /stereoToPhoneDtcStream=false/);
assert.match(sample, /never emit/i);

const html = fs.readFileSync(path.join(classic, "index.html"), "utf8");
assert.match(html, /id="btnBtStereoFeasibility"/);
assert.match(html, /id="stereoFeasibilityPanel"/);
assert.match(html, /id="btnStereoDocAssessment"/);
assert.match(html, /id="btnStereoClassifyBle"/);
assert.match(html, /id="btnStereoCopyReport"/);
assert.match(html, /src="\.\/vehicle-transport-registry\.js"/);
assert.match(html, /src="\.\/stereo-diag-feasibility\.js"/);

const bluetooth = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
assert.match(bluetooth, /bindStereoFeasibilityUi/);
assert.match(bluetooth, /stereoSourcedDtcsClaimed/);
assert.doesNotMatch(bluetooth, /claimSuccessFromStereo/);

console.log("stereo-diag-feasibility tests passed", {
  transports: registry.TRANSPORTS.length,
  obdCandidates: report.obdAdapterCandidates,
  stereoDtcs: report.stereoSourcedDtcsClaimed
});
