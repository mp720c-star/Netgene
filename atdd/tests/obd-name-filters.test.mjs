import assert from "node:assert/strict";
import {
  KNOWN_OBD_NAME_PREFIXES,
  classifyAdapterName,
  knownObdNameFilters,
} from "../web/js/web-bluetooth-transport.js";

assert.ok(KNOWN_OBD_NAME_PREFIXES.includes("FIXD"));
assert.ok(KNOWN_OBD_NAME_PREFIXES.includes("VEEPEAK"));
assert.ok(KNOWN_OBD_NAME_PREFIXES.includes("VGATE") || KNOWN_OBD_NAME_PREFIXES.includes("Vgate"));
assert.ok(KNOWN_OBD_NAME_PREFIXES.includes("OBDLINK") || KNOWN_OBD_NAME_PREFIXES.includes("OBDLink"));
assert.ok(KNOWN_OBD_NAME_PREFIXES.includes("ELM"));
assert.ok(KNOWN_OBD_NAME_PREFIXES.length >= 12);

const filters = knownObdNameFilters();
assert.equal(filters.length, KNOWN_OBD_NAME_PREFIXES.length);
assert.ok(filters.every((f) => typeof f.namePrefix === "string" && f.namePrefix.length > 0));

assert.deepEqual(classifyAdapterName("FIXD-ABC"), { isFixdName: true, isKnownObdName: true });
assert.equal(classifyAdapterName("Veepeak OBDCheck").isKnownObdName, true);
assert.equal(classifyAdapterName("Veepeak OBDCheck").isFixdName, false);
assert.equal(classifyAdapterName("OBDLink CX").isKnownObdName, true);
assert.equal(classifyAdapterName("Vgate iCar Pro").isKnownObdName, true);
assert.equal(classifyAdapterName("ELM327 BLE").isKnownObdName, true);
assert.equal(classifyAdapterName("Random Headphones").isKnownObdName, false);
assert.equal(classifyAdapterName("Random Headphones").isFixdName, false);

console.log("obd-name-filters.test.mjs passed");
