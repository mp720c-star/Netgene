import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const atdd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const plist = fs.readFileSync(path.join(atdd, "ios/ios/App/App/Info.plist"), "utf8");
const css = fs.readFileSync(path.join(atdd, "classic/styles.css"), "utf8");
const html = fs.readFileSync(path.join(atdd, "ios/www/index.html"), "utf8");
const phone = plist.match(/<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/);
assert.ok(phone, "iPhone orientation list is present");
const orientations = [...phone[1].matchAll(/<string>([^<]+)<\/string>/g)].map((match) => match[1]);
assert.deepEqual(orientations, ["UIInterfaceOrientationPortrait"], "the iPhone stays portrait");
const ipad = plist.match(/<key>UISupportedInterfaceOrientations~ipad<\/key>\s*<array>([\s\S]*?)<\/array>/);
assert.ok(ipad, "iPad orientation list is present");
const ipadOrientations = [...ipad[1].matchAll(/<string>([^<]+)<\/string>/g)].map((match) => match[1]);
assert.deepEqual(ipadOrientations, ["UIInterfaceOrientationPortrait"]);
assert.match(plist, /<key>UIRequiresFullScreen<\/key>\s*<true\/>/);

const swift = ["AppDelegate.swift", "SceneDelegate.swift"]
  .map((name) => fs.readFileSync(path.join(atdd, "ios/ios/App/App", name), "utf8"))
  .join("\n");
assert.match(swift, /class PortraitBridgeViewController: CAPBridgeViewController/);
assert.match(swift, /supportedInterfaceOrientations: UIInterfaceOrientationMask \{ \.portrait \}/);
assert.doesNotMatch(swift, /requestGeometryUpdate\s*\(/, "a geometry update breaks taps inside the web view on iOS 26+");
const storyboard = fs.readFileSync(path.join(atdd, "ios/ios/App/App/Base.lproj/Main.storyboard"), "utf8");
assert.match(storyboard, /customClass="PortraitBridgeViewController"/);
assert.doesNotMatch(css, /screen\.orientation\.lock|orientation:\s*landscape/);
assert.match(css, /overflow-x:clip/);
assert.match(css, /minmax\(min\(100%, 280px\),1fr\)/);
assert.match(css, /@media \(max-width:1100px\)/);
const phoneLayout = css.slice(css.indexOf("@media (max-width:1100px)"));
assert.match(phoneLayout, /\.g2,\.g3,\.capture-grid,\.hub-topic-grid\{grid-template-columns:1fr\}/);
assert.match(phoneLayout, /\.tabbar\{[\s\S]*position:fixed/);

for (const id of ["tab-scan", "tab-vehicle", "tab-symptoms", "tab-results", "tab-more", "bluetoothCard"]) {
  assert.match(html, new RegExp('id="' + id + '"'), id);
}
assert.match(html, /DUMMY DIAGNOSTICS/);
assert.equal(css, fs.readFileSync(path.join(atdd, "ios/www/styles.css"), "utf8"));

console.log("portrait-layout.test.mjs passed");
