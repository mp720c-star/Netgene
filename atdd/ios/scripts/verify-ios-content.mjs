import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const ios = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(process.argv[2] || path.join(ios, "www"));
const classic = path.resolve(ios, "../classic");
const entry = fs.readFileSync(path.join(root, "index.html"), "utf8");

// Official product branding — keep these assertions enabled; do not weaken validation.
assert.match(entry, /<meta name="apple-mobile-web-app-title" content="DUMMY DIAGNOSTICS">/);
assert.match(entry, /<title>DUMMY DIAGNOSTICS — Auto &amp; Truck Repair Made Easy<\/title>/);
assert.match(entry, /<h1>ATDD <span class="ver"/);
assert.match(entry, /DUMMY DIAGNOSTICS <span id="footerVersion">/);
assert.match(
  entry,
  /class="brand-line"[^>]*>Auto &amp; Truck Repair Made Easy · Diagnose\. Troubleshoot\. Repair\. Maintain\./,
);
assert.match(entry, /dummydiagnostics\.com/);
assert.match(entry, /data-external-url="https:\/\/www\.dummydiagnostics\.com\/"/);
assert.doesNotMatch(entry, /Auto\/Truck Diagnostics for Dummies/);
assert.doesNotMatch(entry, /ATDD Connect/);
assert.doesNotMatch(entry, />ATDD</);
assert.doesNotMatch(entry, /ATDD\+/);
assert.doesNotMatch(entry, /Vehicle Genius|CDI Genius/);

const webManifest = fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8");
assert.match(webManifest, /"name":\s*"DUMMY DIAGNOSTICS"/);
assert.match(webManifest, /dummydiagnostics\.com/);
assert.doesNotMatch(webManifest, /Auto\/Truck Diagnostics for Dummies/);
assert.doesNotMatch(webManifest, /"short_name":\s*"ATDD"/);

const privacy = fs.readFileSync(path.join(root, "docs/privacy.html"), "utf8");
assert.match(privacy, /DUMMY DIAGNOSTICS/);
assert.match(privacy, /dummydiagnostics\.com/);
assert.doesNotMatch(privacy, /Auto\/Truck Diagnostics for Dummies/);
const support = fs.readFileSync(path.join(root, "docs/support.html"), "utf8");
assert.match(support, /DUMMY DIAGNOSTICS/);
assert.match(support, /Auto &amp; Truck Repair Made Easy/);
assert.match(support, /Diagnose\. Troubleshoot\. Repair\. Maintain\./);
assert.match(support, /dummydiagnostics\.com/);

const infoPlist = fs.readFileSync(path.join(ios, "ios/App/App/Info.plist"), "utf8");
assert.match(infoPlist, /<key>CFBundleDisplayName<\/key>\s*<string>DUMMY DIAGNOSTICS<\/string>/);
assert.match(infoPlist, /DUMMY DIAGNOSTICS uses Bluetooth/);
assert.doesNotMatch(infoPlist, /Auto\/Truck Diagnostics for Dummies/);

const capRoot = JSON.parse(fs.readFileSync(path.join(ios, "capacitor.config.json"), "utf8"));
assert.equal(capRoot.appId, "com.netgene.atdd.ble");
assert.equal(capRoot.appName, "DUMMY DIAGNOSTICS");
assert.match(capRoot.plugins.BluetoothLe.displayStrings.scanning, /OBD/);
assert.doesNotMatch(capRoot.plugins.BluetoothLe.displayStrings.scanning, /^Scanning for FIXD \/ OBD/);

const capApp = JSON.parse(fs.readFileSync(path.join(ios, "ios/App/App/capacitor.config.json"), "utf8"));
assert.equal(capApp.appId, "com.netgene.atdd.ble");
assert.equal(capApp.appName, "DUMMY DIAGNOSTICS");

const toolsIndex = fs.readFileSync(path.join(root, "tools/index.html"), "utf8");
assert.match(toolsIndex, /DUMMY DIAGNOSTICS/);
assert.doesNotMatch(toolsIndex, /ATDD Connect|ATDD\+|Auto\/Truck Diagnostics for Dummies/);
const toolsBuild = fs.readFileSync(path.join(root, "tools/js/build-info.js"), "utf8");
assert.match(toolsBuild, /DUMMY DIAGNOSTICS/);
assert.doesNotMatch(toolsBuild, /ATDD\+CDI|ATDD Connect/);
for (const label of ["Diagnose", "Listen", "Look", "Code"]) assert.ok(entry.includes(">" + label + "</button>"), label);
assert.ok(!entry.includes('id="btnBluetoothTop"'));
assert.ok(entry.includes('id="btnBtConnect"'));
assert.ok(entry.includes('id="btnBtReadCodes"'));
assert.ok(entry.includes('id="btnConnectScanner"'));
assert.ok(entry.indexOf('id="lookupCard"') < entry.indexOf('id="bluetoothCard"'));
assert.ok(entry.indexOf('id="bluetoothCard"') < entry.indexOf('id="scanReadoutCard"'));
assert.ok(entry.includes('id="bonusAppsCard"'));
assert.ok(entry.includes('id="btnBonusDummyDiagnostics"'));
assert.match(entry, /data-external-url="https:\/\/www\.dummydiagnostics\.com\/"/);
assert.ok(entry.includes('src="./scanner/iphone-scanner.js"'));
for (const file of ["app.js", "icon.png", "styles.css", "fonts.css", "fonts/NunitoSans.woff2", "fonts/Outfit.woff2", "diagnosticsEngine.js", "scanReadout.js", "vehicleCatalog.js", "sessionReset.js", "dtcGuidance.js", "symptomRepair.js", "data/dtc-db.js", "data/common-jobs.js", "data/howto-hub.js", "data/vehicle-index.js", "data/vehicle-index.json", "data/dtc-sae-generic-additions.js", "data/dtc-guidance-overlay.js", "data/dtc-guidance.manifest.json", "data/symptom-repair-db.js", "data/symptom-repair.manifest.json"]) {
  const packed = fs.readFileSync(path.join(root, file));
  assert.ok(packed.equals(fs.readFileSync(path.join(classic, file))), "Changed original " + file);
}
assert.equal(fs.existsSync(path.join(root, "data/cdi-pinout-db.js")), false);
assert.equal(fs.existsSync(path.join(root, "data/cdi-pinout-db.json")), false);
assert.doesNotMatch(entry, /cdi-pinout-db/);
assert.doesNotMatch(entry, /cdiPinoutView/);
assert.doesNotMatch(toolsIndex, /data-nav="cdi"|CDI Ignition/);
assert.match(entry, /id="vehicleSearchCard"/);
assert.match(entry, /src="\.\/data\/vehicle-index\.js"/);
assert.match(entry, /src="\.\/vehicleCatalog\.js"/);
assert.match(entry, /src="\.\/sessionReset\.js"/);
assert.match(entry, /id="btnNewScanTop"/);
assert.match(entry, /class="tabbar"/);
assert.match(entry, /data-tab="scan"/);
assert.match(fs.readFileSync(path.join(root, "styles.css"), "utf8"), /--font:\s*"Nunito Sans"/);
assert.match(fs.readFileSync(path.join(root, "styles.css"), "utf8"), /--font-display:\s*"Outfit"/);
assert.match(entry, /href="\.\/fonts\.css"/);
assert.match(entry, /id="newScanDialog"/);
assert.match(entry, /New scan \/ New vehicle/);
assert.match(entry, /src="\.\/data\/dtc-sae-generic-additions\.js"/);
assert.match(entry, /src="\.\/data\/dtc-guidance-overlay\.js"/);
assert.match(entry, /src="\.\/dtcGuidance\.js"/);
assert.match(entry, /src="\.\/data\/symptom-repair-db\.js"/);
assert.match(entry, /src="\.\/symptomRepair\.js"/);
assert.match(entry, /src="\.\/data\/howto-hub\.js"/);
assert.match(entry, /id="symptomRepairCard"/);
assert.match(entry, /id="howtoHubCard"/);
assert.match(entry, /id="btnGuidesTop"/);
assert.match(entry, /class="hub-topic-grid"/);
assert.match(entry, /id="codeStep"/);
const scanner = fs.readFileSync(path.join(root, "scanner/iphone-scanner.js"));
assert.ok(scanner.equals(fs.readFileSync(path.join(ios, "scanner/iphone-scanner.js"))));
const scannerText = scanner.toString("utf8");
assert.match(
  scannerText,
  /ELM_ADAPTER_INIT\s*=\s*Object\.freeze\(\[\s*"ATZ",\s*"ATE0",\s*"ATL0",\s*"ATS0",\s*"ATH0",\s*"ATSP0"\s*\]\)/,
  "FIXD-safe adapter init must stay ATZ/ATE0/ATL0/ATS0/ATH0/ATSP0"
);
assert.doesNotMatch(scannerText, /ELM_ADAPTER_INIT[\s\S]{0,220}"ATH1"/);
assert.doesNotMatch(scannerText, /ELM_ADAPTER_INIT[\s\S]{0,220}"ATL1"/);
assert.doesNotMatch(scannerText, /ELM_ADAPTER_INIT[\s\S]{0,220}"ATCAF1"/);
for (const allowed of ["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]) {
  assert.match(scannerText, new RegExp("\\b" + allowed + "\\b"), allowed);
}
// ATMA/ATPP stay banned. ATS1 is allowed only on the ABS/EBCM setup path (not ELM_ADAPTER_INIT).
assert.doesNotMatch(scannerText, /\bATMA\b|\bATPP\b|send\(["']04["']\)/);
assert.match(scannerText, /ATS1/);
assert.match(scannerText, /ATTP2|ATSP2|J1850/);
assert.match(scannerText, /FIXD_COMPATIBILITY/);
assert.match(scannerText, /ELM327|OBDLink|Vgate|FIXD/);
assert.match(scannerText, /DUMMY DIAGNOSTICS/);
assert.doesNotMatch(scannerText, /ATDD's|ATDD Connect/);
assert.match(scannerText, /from\s+"\.\/stored-codes\.js"/);
assert.match(scannerText, /from\s+"\.\/live-readings\.js"/);
assert.match(scannerText, /scanner\.send\("0100"|sendOptional\(scanner,\s*"0100"/);
assert.match(scannerText, /readModeFamily\(scanner,\s*"03"/);
assert.match(scannerText, /readModeFamily\(scanner,\s*"07"/);
assert.match(scannerText, /readModeFamily\(scanner,\s*"0A"/);
assert.match(scannerText, /storedCodes\(/);
assert.match(scannerText, /probeAbsShort/);
assert.match(scannerText, /SIERRA_ABS_PROBE_NODES|MODULE_READS_SAFE|ebcmReadsFor/);
assert.match(scannerText, /UNKNOWN_VEHICLE|identifyVehicleLive|Mode 09/);
assert.match(scannerText, /prepareAdapter\(scanner\)/);
assert.match(scannerText, /wireScannerUi/);
assert.match(scannerText, /currentUiFeatures|uiFeaturesForScanner/);
assert.doesNotMatch(scannerText, /probeRemainingModules/);
assert.match(
  scannerText,
  /channel === "app-store-candidate" \|\| gates\.channel === "testflight-probe-only"/,
  "iPhone scanner must fail-closed on probe-only channel",
);
assert.match(entry, /src="\.\/data\/release-gates\.js"/);
assert.match(entry, /src="\.\/verifiedClear\.js"/);
assert.ok(fs.existsSync(path.join(root, "data/release-gates.js")), "release-gates.js must ship in Cap public");
assert.ok(fs.existsSync(path.join(root, "verifiedClear.js")), "verifiedClear.js must ship in Cap public");
assert.ok(
  entry.indexOf('src="./verifiedClear.js"') < entry.indexOf('src="./scanner/iphone-scanner.js"'),
  "verifiedClear.js must load before iphone-scanner",
);
{
  const gatesCtx = { window: {} };
  runInNewContext(fs.readFileSync(path.join(root, "data/release-gates.js"), "utf8"), gatesCtx);
  const gates = gatesCtx.window.ATDD_RELEASE_GATES;
  assert.ok(gates, "ATDD_RELEASE_GATES must define on window");
  assert.equal(typeof gates.channel, "string");
  assert.equal(typeof gates.allow_unverified_vehicle_writes, "boolean");
  if (gates.channel === "testflight-probe-only" || gates.channel === "app-store-candidate") {
    assert.equal(
      gates.allow_unverified_vehicle_writes,
      false,
      "probe-only / App Store candidate must keep unverified writes off",
    );
  }
}
assert.match(entry, /id="btnBtProbeAbs"/);
assert.match(
  fs.readFileSync(path.join(root, "tools/js/capacitor-ble-transport.js"), "utf8"),
  /register:\s*false/,
);
const vehicleScan = fs.readFileSync(path.join(root, "obdVehicleScan.js"), "utf8");
assert.match(vehicleScan, /GM_CANDIDATE_NODES/);
assert.match(vehicleScan, /PRIMARY_VEHICLE/);
assert.match(vehicleScan, /UNKNOWN_VEHICLE/);
assert.match(vehicleScan, /identifyVehicleFromVin/);
assert.match(vehicleScan, /SIERRA_ABS_PROBE_NODES/);
assert.match(vehicleScan, /MODULE_READS_SAFE/);
assert.match(vehicleScan, /request:\s*"241"/);
assert.match(vehicleScan, /adapterHeaderSoft/);
assert.match(entry, /id="scanReadoutCard"/);
assert.match(entry, /id="scanReadout"/);
assert.match(entry, /id="liveReadoutCard"/);
assert.match(entry, /id="liveReadout"/);
assert.ok(
  fs.readFileSync(path.join(root, "scanner/live-readings.js")).equals(fs.readFileSync(path.join(ios, "scanner/live-readings.js"))),
  "www live-readings must match ios/scanner source",
);
assert.ok(
  fs.readFileSync(path.join(root, "tools/js/elm-reply.js")).equals(fs.readFileSync(path.join(ios, "../web/js/elm-reply.js"))),
  "www elm-reply must match web source",
);

for (const file of ["capacitor-ble-transport.js", "elm-reply.js", "fixd-protocol-probe.js", "obd-command-guard.js", "obd-protocol-v3-frame-aware.js", "web-bluetooth-transport.js"]) {
  assert.ok(fs.readFileSync(path.join(root, "tools/js", file)).equals(fs.readFileSync(path.join(ios, "../web/js", file))), file);
}
const data = fs.readFileSync(path.join(root, "data/dtc-db.js"));
const context = { window: {} };
runInNewContext(data.toString("utf8"), context);
assert.equal(context.window.DTC_DB_DATA.length, 4783);
assert.match(context.window.DTC_DB_DATA.find((row) => row.code === "P0300").description, /misfire/i);
assert.equal(createHash("sha256").update(data).digest("hex"), "ed75aeb0a429ae920969bf65d324b2b006a252a4c15da42a1f2c75778070a923");

const addCtx = { window: {} };
runInNewContext(fs.readFileSync(path.join(root, "data/dtc-sae-generic-additions.js"), "utf8"), addCtx);
const additions = addCtx.window.DTC_SAE_GENERIC_ADDITIONS;
assert.equal(additions.length, 7395);
const baselineCodes = new Set(context.window.DTC_DB_DATA.map((row) => row.code));
assert.ok(additions.every((row) => !baselineCodes.has(row.code)), "additions must not overwrite baseline codes");

const guideCtx = { window: { DTC_DB_DATA: context.window.DTC_DB_DATA, DTC_SAE_GENERIC_ADDITIONS: additions } };
runInNewContext(fs.readFileSync(path.join(root, "data/dtc-guidance-overlay.js"), "utf8"), guideCtx);
runInNewContext(fs.readFileSync(path.join(root, "dtcGuidance.js"), "utf8"), guideCtx);
const G = guideCtx.window.DtcGuidance;
assert.equal(G.allCodes().length, 4783 + 7395);
const sample = G.guidanceFor("P0420", context.window.DTC_DB_DATA.find((r) => r.code === "P0420"));
assert.equal(sample.tier, "detailed-existing");
assert.ok(sample.causes.length >= 1 && sample.causes.every((c) => c.tests.length && c.tests[0].spec === "per service manual"));

const symptomCtx = { window: {} };
runInNewContext(fs.readFileSync(path.join(root, "data/symptom-repair-db.js"), "utf8"), symptomCtx);
runInNewContext(fs.readFileSync(path.join(root, "symptomRepair.js"), "utf8"), { window: symptomCtx.window, globalThis: symptomCtx.window });
const SR = symptomCtx.window.SymptomRepair;
const symptomManifest = JSON.parse(fs.readFileSync(path.join(root, "data/symptom-repair.manifest.json"), "utf8"));
assert.equal(SR.allEntries().length, symptomManifest.entry_count);
assert.ok(SR.allEntries().length >= 200);
assert.ok(SR.allEntries().every((e) => e.causes.length && e.causes.every((c) => c.tests.length && c.tests[0].spec)));
assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /id="symptomRepairCard"/);

// CDI Genius sample models / pinout DB are archived — not packaged in Cap www.
assert.equal(fs.existsSync(path.join(root, "tools/data/cdi-models.json")), false);
assert.equal(fs.existsSync(path.join(root, "data/cdi-pinout-db.js")), false);
assert.equal(fs.existsSync(path.join(root, "data/cdi-pinout-db.json")), false);
assert.equal(fs.existsSync(path.join(root, "data/cdi-pinout-db.manifest.json")), false);
assert.doesNotMatch(entry, /id="btnBtDemo"/);
assert.doesNotMatch(entry, /Demo only/);

const archivePinoutPath = path.join(ios, "../archive/cdi-genius/active-export/pinout-db-complete-71/cdi-pinout-db.js");
const pinoutCtx = { window: {} };
runInNewContext(fs.readFileSync(archivePinoutPath, "utf8"), pinoutCtx);
const pinout = pinoutCtx.window.CDI_PINOUT_DB;
assert.equal(pinout.profile_count, 71);
assert.equal(Object.keys(pinout.profiles).length, 71);
assert.equal(pinout.slot_count, 448);
assert.equal(pinout.source_app_js_sha256, "b01eee6cd36be89a57eec5888a0aead379379c2e21a636efff8c249838da5a2c");

const indexCtx = { window: {} };
runInNewContext(fs.readFileSync(path.join(root, "data/vehicle-index.js"), "utf8"), indexCtx);
const index = indexCtx.window.VEHICLE_INDEX_DATA;
assert.equal(index.counts.entries, 12097);
assert.equal(index.counts.cdi_profiles_represented, 0);
assert.equal(index.counts.cdi_separated, true);
assert.equal(index.counts.by_type.car_truck, 12097);
assert.equal(index.counts.by_type.snowmobile, undefined);
assert.doesNotMatch(JSON.stringify(index), /P0300/);

console.log("DUMMY DIAGNOSTICS launch page, 4783 baseline DTCs plus 7395 SAE generic additions, symptom repair database, repair jobs, diagnostic engine and native scanner verified.");
console.log("Packaged DTC database SHA-256 " + createHash("sha256").update(data).digest("hex"));
console.log("Active vehicle index " + index.counts.entries + " car/truck entries; archived CDI pinoutDB " + pinout.profile_count + " profiles preserved.");
