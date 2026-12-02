import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const atdd = path.resolve(classic, "..");
const repoRoot = path.resolve(atdd, "..");
const archive = path.join(atdd, "archive/cdi-genius");

function sha256File(filePath) {
  return createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function loadWindow(filePath) {
  const ctx = { window: {} };
  runInNewContext(fs.readFileSync(filePath, "utf8"), ctx);
  return ctx.window;
}

const EXPECTED_DTC = "ed75aeb0a429ae920969bf65d324b2b006a252a4c15da42a1f2c75778070a923";
const EXPECTED_JOBS = "24213f866429b4c2b0498a3e7bdeb20a623644b28a9ddb99b5348249d8cac03b";
const EXPECTED_SAMPLE = "7df7c0858b3d7bf6e323cc30d73fd4ba2a9971b1a548c50ce68371d0c6ed39ee";
const EXPECTED_SOURCE = "b01eee6cd36be89a57eec5888a0aead379379c2e21a636efff8c249838da5a2c";

assert.equal(sha256File(path.join(classic, "data/dtc-db.js")), EXPECTED_DTC);
assert.equal(sha256File(path.join(classic, "data/common-jobs.js")), EXPECTED_JOBS);

// CDI Genius preserved in archive (not deleted)
assert.equal(
  sha256File(path.join(archive, "trees/cdi-genius/src/data/sample-models.json")),
  EXPECTED_SAMPLE
);
assert.equal(
  sha256File(path.join(archive, "trees/source-import-cdi-genius/src/data/sample-models.json")),
  EXPECTED_SAMPLE
);

const archivedPinout = loadWindow(
  path.join(archive, "active-export/pinout-db-complete-71/cdi-pinout-db.js")
).CDI_PINOUT_DB;
assert.equal(archivedPinout.source_app_js_sha256, EXPECTED_SOURCE);
assert.equal(archivedPinout.profile_count, 71);
assert.equal(Object.keys(archivedPinout.profiles).length, 71);
assert.equal(archivedPinout.slot_count, 448);

// Active app must NOT ship CDI pinout DB
assert.equal(fs.existsSync(path.join(classic, "data/cdi-pinout-db.js")), false);
assert.equal(fs.existsSync(path.join(classic, "data/cdi-pinout-db.json")), false);

const indexWin = loadWindow(path.join(classic, "data/vehicle-index.js"));
const catalogWin = { window: { VEHICLE_INDEX_DATA: indexWin.VEHICLE_INDEX_DATA } };
runInNewContext(fs.readFileSync(path.join(classic, "vehicleCatalog.js"), "utf8"), catalogWin);
const Catalog = catalogWin.window.VehicleCatalog;
const counts = Catalog.data().counts;

assert.equal(counts.entries, 12097);
assert.equal(counts.cdi_profiles_represented, 0);
assert.equal(counts.cdi_separated, true);
assert.equal(counts.by_type.car_truck, 12097);
assert.equal(counts.by_type.dirt_bike, undefined);
assert.equal(counts.by_type.atv, undefined);
assert.equal(counts.by_workflow.generic_automotive, 12097);
assert.equal(counts.by_workflow.cdi_pinout, undefined);

const sourceKinds = new Set();
for (const entry of Catalog.data().entries) {
  for (const s of entry.sources || []) sourceKinds.add(s.kind);
}
assert.deepEqual([...sourceKinds].sort(), ["catalog", "vehicle_genius"]);

const trucks = Catalog.search({ type: "car_truck", make: "Ford", query: "F-150" });
assert.ok(trucks.length > 0);
assert.ok(trucks.every((e) => e.workflow === "generic_automotive" && !e.has_cdi_pinout));
assert.equal(Catalog.pinoutsFor(trucks[0]).length, 0);

const modernMakes = ["Acura", "Genesis", "Infiniti", "Volvo", "Porsche", "Mitsubishi", "MINI", "Rivian"];
for (const make of modernMakes) {
  const hits = Catalog.search({ type: "car_truck", make });
  assert.ok(hits.length > 0, "expected car/truck rows for " + make);
  assert.ok(hits.some((e) => e.year_start >= 2012), make + " should include last-15-year coverage");
}

const sleds = Catalog.search({ type: "snowmobile", query: "Ski-Doo" });
assert.equal(sleds.length, 0);

const html = fs.readFileSync(path.join(classic, "index.html"), "utf8");
assert.doesNotMatch(html, /cdi-pinout-db/);
assert.doesNotMatch(html, /cdiPinoutView/);
assert.doesNotMatch(html, /CDI pinouts/);

console.log(
  JSON.stringify(
    {
      ok: true,
      active_entries: counts.entries,
      archived_cdi_profiles: archivedPinout.profile_count,
      archived_cdi_slots: archivedPinout.slot_count
    },
    null,
    2
  )
);
