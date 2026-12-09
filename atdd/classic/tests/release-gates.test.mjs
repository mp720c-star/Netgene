import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iosScanner = path.resolve(classic, "../ios/scanner/iphone-scanner.js");

const gatesSrc = fs.readFileSync(path.join(classic, "data/release-gates.js"), "utf8");
const gatesCtx = { window: {} };
runInNewContext(gatesSrc, gatesCtx);
const gates = gatesCtx.window.ATDD_RELEASE_GATES;
assert.ok(gates, "release-gates.js must set window.ATDD_RELEASE_GATES");
assert.equal(gates.channel, "testflight-field");
assert.equal(gates.allow_unverified_vehicle_writes, true);
assert.equal(gates.allow_mode_04_clear, true);
assert.equal(gates.allow_module_clears, true);
assert.equal(gates.allow_case_relearn, false);
console.log("release-gates: testflight-field keeps CASE relearn off and enables verified clears");

const bluetooth = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
assert.match(
  bluetooth,
  /channel === "app-store-candidate" \|\| gates\.channel === "testflight-probe-only"/,
);
console.log("release-gates: classic bluetooth still fail-closes probe-only");

const scanner = fs.readFileSync(iosScanner, "utf8");
assert.match(
  scanner,
  /channel === "app-store-candidate" \|\| gates\.channel === "testflight-probe-only"/,
  "iphone-scanner must fail-close on testflight-probe-only (match classic bluetooth)",
);
assert.match(scanner, /Missing gates file: fail closed|vehicleWritesAllowedFromGates/);
assert.doesNotMatch(scanner, /Missing gates file: keep clears available/);
console.log("release-gates: iPhone scanner fail-closes probe-only");
console.log("release-gates: missing gates fail closed (no build-58 fail-open)");

const html = fs.readFileSync(path.join(classic, "index.html"), "utf8");
assert.match(html, /src="\.\/data\/release-gates\.js"/);
assert.ok(
  html.indexOf('src="./data/release-gates.js"') < html.indexOf('src="./bluetooth.js"'),
);
console.log("release-gates: classic index loads gates before bluetooth");

console.log("release-gates.test.mjs passed");
