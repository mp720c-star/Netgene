import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packageIosIndex } from "./sync-www.mjs";

const ios = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const classicIndex = fs.readFileSync(path.join(ios, "../classic/index.html"), "utf8");
const shippedIndex = packageIosIndex(classicIndex);
const scanner = fs.readFileSync(path.join(ios, "scanner/iphone-scanner.js"));

const copies = [
  ["www/index.html", path.join(ios, "www/index.html"), shippedIndex],
  ["ios/App/App/public/index.html", path.join(ios, "ios/App/App/public/index.html"), shippedIndex],
];
for (const [label, file, expected] of copies) {
  assert.equal(fs.readFileSync(file, "utf8"), expected, label + " is not the page sync-www ships");
}
assert.ok(
  scanner.equals(fs.readFileSync(path.join(ios, "ios/App/App/public/scanner/iphone-scanner.js"))),
  "ios/App/App/public/scanner/iphone-scanner.js is not the scanner the build copies into the app"
);

console.log("shipped copies match sync-www: index.html and iphone-scanner.js");
