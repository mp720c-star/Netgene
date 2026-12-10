import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(classic, "index.html"), "utf8");
const css = fs.readFileSync(path.join(classic, "styles.css"), "utf8");
const app = fs.readFileSync(path.join(classic, "app.js"), "utf8");

assert.match(css, /--font:\s*"Nunito Sans","Avenir Next","Segoe UI",sans-serif/);
assert.match(css, /--font-display:\s*"Outfit","Nunito Sans","Avenir Next",sans-serif/);
assert.match(css, /--text-body:\s*1\.0625rem/);
assert.match(css, /--lh:\s*1\.55/);
assert.match(css, /--h1:\s*1\.55rem/);
assert.match(css, /--h2:\s*1\.28rem/);
assert.match(css, /--h3:\s*1\.08rem/);
assert.match(css, /--tap:\s*44px/);
assert.match(css, /--bg:\s*#141820/);
assert.match(css, /--heading:\s*#f0d6a4/);
const fontsCss = fs.readFileSync(path.join(classic, "fonts.css"), "utf8");
assert.match(fontsCss, /font-family:\s*"Nunito Sans"/);
assert.match(fontsCss, /font-family:\s*"Outfit"/);
assert.match(html, /href="\.\/fonts\.css"/);
const h1 = parseFloat(css.match(/--h1:\s*([0-9.]+)rem/)[1]);
const h2 = parseFloat(css.match(/--h2:\s*([0-9.]+)rem/)[1]);
const h3 = parseFloat(css.match(/--h3:\s*([0-9.]+)rem/)[1]);
assert.ok(h1 > h2 && h2 > h3, `type scale should be h1 > h2 > h3, got ${h1}, ${h2}, ${h3}`);
console.log("classic-ui: Outfit/Nunito fonts and h1 > h2 > h3 type scale");

for (const tab of ["scan", "vehicle", "symptoms", "results", "more"]) {
  assert.match(html, new RegExp(`data-tab="${tab}"`));
}
assert.match(html, /class="tabbar"/);
assert.match(html, />Scan<\/button>/);
assert.match(html, />Vehicle<\/button>/);
assert.match(html, />Symptoms<\/button>/);
assert.match(html, />Results<\/button>/);
assert.match(html, />More<\/button>/);
assert.match(html, /id="howtoHubCard"/);
assert.match(html, /id="howtoHubCats"/);
assert.match(html, /id="howtoHubArticles"/);
assert.match(html, /class="hub-topic-grid"/);
assert.match(html, /id="btnGuidesTop"/);
assert.match(html, /data-open-hub="scanners"/);
assert.match(html, /Listen, look, or enter a code, then diagnose\./);
assert.match(html, /id="btnConnectScanner"/);
assert.match(html, />Connect Scanner<\/button>/);
assert.match(html, />Connect OBD-II Scanner<\/button>/);
assert.match(html, />Start Audio Recording<\/button>/);
assert.match(html, /id="codeStep"/);
assert.match(html, /id="evidenceDetails"/);
assert.match(html, /src="\.\/data\/howto-hub\.js"/);
assert.match(html, /id="jobsCard"/);
assert.match(html, /id="rebuildCard"/);
assert.match(app, /function renderHowtoHub/);
assert.match(app, /function openHowtoHub/);
assert.match(app, /function openEvidencePanel/);
assert.match(app, /function wireHowtoHub/);
assert.match(app, /HOWTO_HUB_DATA/);
assert.match(app, /hub-topic/);
assert.match(app, /howto-hub-section/);
assert.match(html, /id="computerCard"/);
assert.match(html, /id="fluidCard"/);
assert.match(html, /id="privacyCard"/);
assert.match(html, />Diagnose<\/button>/);
assert.match(html, />Listen<\/button>/);
assert.match(html, />Look<\/button>/);
assert.match(html, />Code<\/button>/);
assert.match(html, />Guides<\/button>/);
assert.doesNotMatch(html, /id="btnBluetoothTop"/);
assert.match(html, /id="btnBtConnect"/);
assert.match(html, /id="btnBtReadCodes"/);
assert.match(html, /id="btnBtClearEcm"/);
assert.match(html, /id="btnBtClearBcm"/);
assert.match(html, /id="btnBtCamCrankRelearn"/);
assert.match(html, /id="btnBtStabilitrak"/);
assert.match(html, /id="btnBtResetAbs"/);
assert.match(html, /id="btnBtResetTraction"/);
assert.match(html, /id="btnBtResetStabilitrak"/);
assert.match(html, /id="btnBtTpmsRelearn"/);
assert.match(html, /id="btnBtAdapterReach"/);
assert.match(html, /id="adapterReachPanel"/);
assert.match(html, /id="tpmsPanel"/);
assert.match(html, /id="btnBtDiagReport"/);
assert.match(html, /id="btnBtExportDiagReport"/);
assert.match(html, /id="btnBtProbeReport"/);
assert.match(html, /id="btnBtExportProbeReport"/);
assert.match(html, /src="\.\/data\/release-gates\.js"/);
assert.match(html, /src="\.\/verifiedClear\.js"/);
assert.match(html, /src="\.\/diagnostic-session\.js"/);
assert.match(html, /src="\.\/tpms-relearn\.js"/);
assert.ok(
  html.indexOf('src="./data/release-gates.js"') < html.indexOf('src="./bluetooth.js"'),
  "release-gates.js must load before bluetooth.js so ATDD_RELEASE_GATES is defined",
);
{
  const gatesSrc = fs.readFileSync(path.join(classic, "data/release-gates.js"), "utf8");
  assert.match(gatesSrc, /ATDD_RELEASE_GATES/);
  assert.match(gatesSrc, /allow_unverified_vehicle_writes/);
}
assert.match(html, /id="stabilitrakPanel"/);
assert.match(html, /id="bluetoothCard"/);
assert.ok(
  html.indexOf('id="btnConnectScanner"') < html.indexOf('id="lookupCard"'),
  "Connect Scanner sits above the Scan card"
);
assert.ok(
  html.indexOf('id="lookupCard"') < html.indexOf('id="bluetoothCard"'),
  "Listen/Look/Code card sits above the scanner log"
);
assert.ok(
  html.indexOf('id="bluetoothCard"') < html.indexOf('id="scanReadoutCard"'),
  "scan readout stays below the scanner card"
);
assert.match(html, /id="btnNewScanTop"/);
assert.match(html, /id="btnClearCodes"/);
assert.doesNotMatch(html, /id="btnClearCase"/);
assert.doesNotMatch(html, /id="btnNewScanVehicle"/);
assert.doesNotMatch(html, /id="btnNewScanResults"/);
console.log("classic-ui: tab bar and compact top bar are present");

assert.match(app, /function showTab/);
assert.match(app, /hasIntent/);
assert.match(app, /No list yet\. Type a symptom or pick a system above/);
assert.match(app, /SYMPTOM_GROUPS/);
assert.match(app, /function dedupeEvidence/);
assert.match(app, /resultDetails\('Tests and fixes'/);
assert.match(app, /Unknown code – not in database/);
assert.match(app, /No data – not enough information/);
assert.match(app, /General guidance – not a diagnosis for this exact vehicle/);
console.log("classic-ui: symptom list waits for search, results stay honest");

console.log("classic-ui.test.mjs passed");
