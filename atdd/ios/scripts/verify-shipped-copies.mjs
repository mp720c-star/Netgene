import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packageIosIndex } from "./sync-www.mjs";

const ios = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const classic = path.join(ios, "../classic");
const classicIndex = fs.readFileSync(path.join(classic, "index.html"), "utf8");
const shippedIndex = packageIosIndex(classicIndex);
const scanner = fs.readFileSync(path.join(ios, "scanner/iphone-scanner.js"));
const bluetooth = fs.readFileSync(path.join(classic, "bluetooth.js"));

const copies = [
  ["www/index.html", path.join(ios, "www/index.html"), shippedIndex],
  ["ios/App/App/public/index.html", path.join(ios, "ios/App/App/public/index.html"), shippedIndex],
];
for (const [label, file, expected] of copies) {
  assert.equal(fs.readFileSync(file, "utf8"), expected, label + " is not the page sync-www ships");
}

assert.ok(
  scanner.equals(fs.readFileSync(path.join(ios, "www/scanner/iphone-scanner.js"))),
  "ios/www/scanner/iphone-scanner.js is not the scanner source"
);
assert.ok(
  scanner.equals(fs.readFileSync(path.join(ios, "ios/App/App/public/scanner/iphone-scanner.js"))),
  "ios/App/App/public/scanner/iphone-scanner.js is not the scanner the build copies into the app"
);

assert.ok(
  bluetooth.equals(fs.readFileSync(path.join(ios, "www/bluetooth.js"))),
  "ios/www/bluetooth.js is not classic/bluetooth.js (sync-www source)"
);
assert.ok(
  bluetooth.equals(fs.readFileSync(path.join(ios, "ios/App/App/public/bluetooth.js"))),
  "ios/App/App/public/bluetooth.js is not classic/bluetooth.js — Capacitor public must match the cancel latch shipped in www"
);

// Guard the known regression Claude Code flagged: old stage-entry cancel reset.
const publicBt = fs.readFileSync(path.join(ios, "ios/App/App/public/bluetooth.js"), "utf8");
assert.equal(
  publicBt.includes("Fresh cancel latch for this clear operation"),
  false,
  "public/bluetooth.js still has the old opCancelRequested reset at clearModuleTargetsLive entry"
);
assert.ok(
  publicBt.includes("Do NOT clear opCancelRequested here"),
  "public/bluetooth.js missing DIC→ABS cancel latch preservation"
);

console.log("shipped copies match sync-www: index.html, bluetooth.js, and iphone-scanner.js");
