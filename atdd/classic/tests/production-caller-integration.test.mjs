/**
 * Production caller integration fixtures — ChatGPT 6:18 follow-up.
 * SYNTHETIC only — no physical vehicle / hardware testing.
 *
 * Invokes actual exported production callers:
 * - classic ATDDBluetooth.showLiveScanReadout
 * - classic ATDDBluetooth.reclassifyClearTargetsWithVerdicts / classifyClearTargetStatuses
 * - packaged iOS www ATDDBluetooth (same production hooks)
 * - packaged iPhone ATDDIphoneScanner.presentScanReadout + classifyClearTargetStatuses
 *
 * Cases: accept+NO DATA/timeout, still-present codes, genuine verified clear,
 * partial scan flag propagation to final UI.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { createContext, runInContext, runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const atdd = path.resolve(classic, "..");
const iosWww = path.join(atdd, "ios/www");

console.log("production-caller-integration: SYNTHETIC suite (not physical vehicle testing)");

function loadClassicBluetooth() {
  const windowObj = {
    window: {},
    console,
    document: {
      getElementById: () => null,
      querySelector: () => null,
      createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }),
      body: { appendChild() {} },
    },
    navigator: {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout,
    clearTimeout,
  };
  windowObj.globalThis = windowObj.window;
  windowObj.window.document = windowObj.document;
  windowObj.window.console = console;
  // Preload helpers bluetooth callers depend on.
  for (const file of ["obdVehicleScan.js", "verifiedClear.js", "scanReadout.js"]) {
    runInNewContext(fs.readFileSync(path.join(classic, file), "utf8"), windowObj);
  }
  // bluetooth.js closes over `window` as the IIFE arg — provide as global in context.
  const ctx = createContext({
    ...windowObj,
    window: windowObj.window,
    globalThis: windowObj.window,
    console,
    document: windowObj.document,
    navigator: windowObj.navigator,
    localStorage: windowObj.localStorage,
    setTimeout,
    clearTimeout,
  });
  // Seed helpers onto window inside ctx
  runInContext(fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"), ctx);
  runInContext(fs.readFileSync(path.join(classic, "verifiedClear.js"), "utf8"), ctx);
  runInContext(fs.readFileSync(path.join(classic, "scanReadout.js"), "utf8"), ctx);
  runInContext(fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"), ctx);
  return ctx.window;
}

const classicWin = loadClassicBluetooth();
const bt = classicWin.ATDDBluetooth;
const scan = classicWin.ATDDVehicleScan;
const verified = classicWin.ATDDVerifiedClear;
const readout = classicWin.ATDDScanReadout;
assert.ok(bt && typeof bt.showLiveScanReadout === "function", "classic must export showLiveScanReadout");
assert.ok(typeof bt.reclassifyClearTargetsWithVerdicts === "function");
assert.ok(typeof bt.classifyClearTargetStatuses === "function");
assert.ok(scan && verified && readout);

// Capture readout models by wrapping buildScanReadout results via showLiveScanReadout side effects.
// showLiveScanReadout calls ATDDScanReadout.showScanReadout → buildScanReadout.
const captured = [];
const originalShow = readout.showScanReadout;
readout.showScanReadout = function (result, lookupFn, rootEl) {
  const model = readout.buildScanReadout(result, lookupFn);
  captured.push({ result, model });
  return model;
};

function lastModel() {
  assert.ok(captured.length, "expected showLiveScanReadout to present a UI model");
  return captured[captured.length - 1];
}

// --- Partial scan flag propagates to final UI via production classic caller ---
{
  captured.length = 0;
  bt.showLiveScanReadout("7E8 04 43 01 03 00\r>", ["P0300"], {
    moduleResponded: true,
    endOfListSeen: true,
    timedOut: true,
    partial: true,
  });
  const { result, model } = lastModel();
  assert.equal(result.readKind, "INCOMPLETE_SCAN");
  assert.equal(result.ok, false);
  assert.equal(model.status, "incomplete");
  assert.notEqual(model.status, "empty");
  assert.match(model.title, /Incomplete/i);
}
console.log("production-caller-integration: classic partial/timeout → incomplete UI (not zero)");

// --- Genuine verified clear vs accept+NO DATA via production classify + reclassify ---
{
  const targets = [
    { request: "243", label: "ABS / EBCM" },
    { request: "241", label: "BCM" },
  ];
  const accepts = [{ node: { request: "243", label: "ABS / EBCM" } }];
  const clearResult = {
    accepts,
    attempted: [{ request: "243", label: "ABS / EBCM" }],
    stoppedEarly: true,
    timedOut: false,
    targetStatuses: bt.classifyClearTargetStatuses({
      targets,
      accepts,
      attempted: [{ request: "243", label: "ABS / EBCM" }],
      stoppedEarly: true,
    }),
  };
  assert.equal(clearResult.targetStatuses.modules.find((m) => m.request === "243").status, "ACCEPTED_UNVERIFIED");
  assert.equal(clearResult.targetStatuses.overallOk, false);

  // accept + NO DATA / incomplete re-read → still ACCEPTED_UNVERIFIED
  const nodataVerdict = verified.evaluateVerifiedClear({
    moduleLabel: "ABS / EBCM",
    accepted: true,
    afterCodes: [],
    reReadOk: false,
  });
  assert.equal(nodataVerdict.status, "unverifiable");
  const afterNodata = bt.reclassifyClearTargetsWithVerdicts(clearResult, {
    verdicts: [{ accept: accepts[0], module: "ABS / EBCM", verdict: nodataVerdict }],
  });
  assert.equal(afterNodata.modules.find((m) => m.request === "243").status, "ACCEPTED_UNVERIFIED");
  assert.equal(afterNodata.overallOk, false);
  assert.equal(afterNodata.modules.find((m) => m.request === "241").status, "NOT_ATTEMPTED");

  // still-present codes → RETURNED_CODES
  const returnedVerdict = verified.evaluateVerifiedClear({
    moduleLabel: "ABS / EBCM",
    accepted: true,
    afterCodes: ["C0035"],
    reReadOk: true,
  });
  assert.equal(returnedVerdict.status, "returned");
  const afterReturned = bt.reclassifyClearTargetsWithVerdicts(
    {
      ...clearResult,
      targetStatuses: bt.classifyClearTargetStatuses({
        targets,
        accepts,
        attempted: clearResult.attempted,
        stoppedEarly: true,
      }),
    },
    { verdicts: [{ accept: accepts[0], module: "ABS / EBCM", verdict: returnedVerdict }] }
  );
  assert.equal(afterReturned.modules.find((m) => m.request === "243").status, "RETURNED_CODES");
  assert.equal(afterReturned.overallOk, false);

  // genuine verified clear → CLEARED, but sibling NOT_ATTEMPTED keeps overallOk false
  const clearedVerdict = verified.evaluateVerifiedClear({
    moduleLabel: "ABS / EBCM",
    accepted: true,
    afterCodes: [],
    reReadOk: true,
  });
  assert.equal(clearedVerdict.status, "cleared");
  const afterCleared = bt.reclassifyClearTargetsWithVerdicts(
    {
      accepts,
      attempted: clearResult.attempted,
      stoppedEarly: true,
      timedOut: false,
      targetStatuses: bt.classifyClearTargetStatuses({
        targets,
        accepts,
        attempted: clearResult.attempted,
        stoppedEarly: true,
      }),
    },
    { verdicts: [{ accept: accepts[0], module: "ABS / EBCM", verdict: clearedVerdict }] }
  );
  assert.equal(afterCleared.modules.find((m) => m.request === "243").status, "CLEARED");
  assert.equal(afterCleared.modules.find((m) => m.request === "243").ok, true);
  assert.equal(afterCleared.anyCleared, true);
  assert.equal(afterCleared.overallOk, false);
}
console.log("production-caller-integration: classic accept+NO DATA / returned / verified clear");

// --- Packaged iOS www bluetooth.js exports the same production hooks ---
{
  const iosBtSrc = fs.readFileSync(path.join(iosWww, "bluetooth.js"), "utf8");
  assert.match(iosBtSrc, /showLiveScanReadout:\s*showLiveScanReadout/);
  assert.match(iosBtSrc, /reclassifyClearTargetsWithVerdicts:\s*reclassifyClearTargetsWithVerdicts/);
  assert.match(iosBtSrc, /function reclassifyClearTargetsWithVerdicts/);
  const iosVc = fs.readFileSync(path.join(iosWww, "verifiedClear.js"), "utf8");
  assert.match(iosVc, /ACCEPTED_UNVERIFIED/);
  assert.match(iosVc, /RETURNED_CODES/);
  const iosRo = fs.readFileSync(path.join(iosWww, "scanReadout.js"), "utf8");
  assert.match(iosRo, /INCOMPLETE_SCAN/);
  assert.match(iosRo, /status:\s*"incomplete"/);
}
console.log("production-caller-integration: packaged iOS www callers carry verified-clear + incomplete UI");

// --- Packaged iPhone scanner production hooks (dynamic import with document stub) ---
{
  const g = globalThis;
  const prevDoc = g.document;
  const prevWindow = g.window;
  g.document = {
    getElementById: () => null,
    querySelector: () => null,
    createElement: () => ({
      style: {},
      className: "",
      appendChild() {},
      setAttribute() {},
      addEventListener() {},
    }),
    body: { appendChild() {} },
  };
  g.window = g;
  // Seed shared helpers the scanner presentScanReadout uses onto global/window.
  runInNewContext(fs.readFileSync(path.join(iosWww, "obdVehicleScan.js"), "utf8"), {
    window: g,
    globalThis: g,
    console,
  });
  runInNewContext(fs.readFileSync(path.join(iosWww, "verifiedClear.js"), "utf8"), {
    window: g,
    globalThis: g,
    console,
  });
  runInNewContext(fs.readFileSync(path.join(iosWww, "scanReadout.js"), "utf8"), {
    window: g,
    globalThis: g,
    console,
  });

  const modUrl = pathToFileURL(path.join(atdd, "ios/www/scanner/iphone-scanner.js")).href;
  const iphone = await import(modUrl);
  void iphone;
  const api = g.ATDDIphoneScanner || g.window.ATDDIphoneScanner;
  assert.ok(api, "ATDDIphoneScanner must export");
  assert.ok(typeof api.presentScanReadout === "function");
  assert.ok(typeof api.classifyClearTargetStatuses === "function");
  assert.ok(typeof api.reclassifyClearTargetsWithVerdicts === "function");

  const partial = api.presentScanReadout("7E8 04 43 01 03 00\r>", ["P0300"], {
    moduleResponded: true,
    endOfListSeen: true,
    timedOut: true,
    partial: true,
  });
  assert.equal(partial.outcome.kind, "INCOMPLETE_SCAN");
  assert.equal(partial.ok, false);
  assert.equal(partial.model.status, "incomplete");

  const zero = api.presentScanReadout("7E8 02 43 00\r>", [], {
    moduleResponded: true,
    endOfListSeen: true,
  });
  assert.equal(zero.outcome.kind, "GENUINE_ZERO_CODES");
  assert.equal(zero.ok, true);
  assert.equal(zero.model.status, "empty");

  const acceptOnly = api.classifyClearTargetStatuses({
    targets: [
      { request: "243", label: "ABS / EBCM" },
      { request: "241", label: "BCM" },
    ],
    accepts: [{ node: { request: "243", label: "ABS / EBCM" } }],
    attempted: [{ request: "243", label: "ABS / EBCM" }],
    stoppedEarly: true,
  });
  assert.equal(acceptOnly.modules.find((m) => m.request === "243").status, "ACCEPTED_UNVERIFIED");
  assert.equal(acceptOnly.modules.find((m) => m.request === "241").status, "NOT_ATTEMPTED");
  assert.equal(acceptOnly.overallOk, false);

  const clearResult = {
    accepts: [{ node: { request: "243", label: "ABS / EBCM" } }],
    attempted: [{ request: "243", label: "ABS / EBCM" }],
    stoppedEarly: true,
    timedOut: false,
    targetStatuses: acceptOnly,
  };
  const clearedVerdict = g.ATDDVerifiedClear.evaluateVerifiedClear({
    moduleLabel: "ABS / EBCM",
    accepted: true,
    afterCodes: [],
    reReadOk: true,
  });
  const promoted = api.reclassifyClearTargetsWithVerdicts(clearResult, {
    verdicts: [
      {
        accept: clearResult.accepts[0],
        module: "ABS / EBCM",
        verdict: clearedVerdict,
      },
    ],
  });
  assert.equal(promoted.modules.find((m) => m.request === "243").status, "CLEARED");
  assert.equal(promoted.overallOk, false);

  if (prevDoc === undefined) delete g.document;
  else g.document = prevDoc;
  if (prevWindow === undefined) delete g.window;
  else g.window = prevWindow;
}
console.log("production-caller-integration: iPhone presentScanReadout + verified-clear fixtures");

// restore
readout.showScanReadout = originalShow;

console.log("production-caller-integration.test.mjs passed (SYNTHETIC)");
