/**
 * Live NHTSA vPIC VIN decode. Not part of `npm test`.
 * Run with: npm run test:nhtsa-live
 * Requires outbound HTTPS to vpic.nhtsa.dot.gov. A failure here is network
 * or service availability, not a local decode regression.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ctx = createContext({
  window: {},
  console,
  fetch,
});
ctx.window = ctx;
ctx.globalThis = ctx;
runInContext(fs.readFileSync(path.join(classic, "nhtsaVinDecode.js"), "utf8"), ctx);
const nhtsa = ctx.ATDDNhtsaVin || ctx.window.ATDDNhtsaVin;
assert.ok(nhtsa && typeof nhtsa.decodeVin === "function");

const live = await nhtsa.decodeVin("2GTEK133081152274");
assert.equal(live.ok, true, live.reason || "live NHTSA decode failed");
assert.equal(live.make, "GMC");
assert.ok(live.engine || live.engineModel);
console.log("nhtsa-live.integration.mjs passed (live vPIC)");
