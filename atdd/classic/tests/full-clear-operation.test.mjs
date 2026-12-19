/**
 * Full clear-operation SYNTHETIC evidence (ChatGPT 9:22 PM America/Chicago / CURSOR-2122-3158a76).
 * Hardware NOT_TESTED — no merge, TestFlight, charges, or gate expansion.
 *
 * Exercises production finishClearResult output for ECM + BCM + ABS/EBCM + DIC-labelled
 * targets via clearModuleTargetsLive / verifyAcceptedClearsLive / reclassifyClearTargetsWithVerdicts,
 * and packaged iPhone runSyntheticClearModuleTargets — not classifyClearTargetStatuses alone.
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

console.log("full-clear-operation: SYNTHETIC suite (not physical vehicle testing)");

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
  for (const file of ["obdVehicleScan.js", "verifiedClear.js", "gmlanModules.js", "scanReadout.js"]) {
    runInContext(fs.readFileSync(path.join(classic, file), "utf8"), ctx);
  }
  runInContext(fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8"), ctx);
  return ctx.window;
}

const win = loadClassicBluetooth();
const bt = win.ATDDBluetooth;
const scan = win.ATDDVehicleScan;
const verified = win.ATDDVerifiedClear;
const G = win.ATDDGmlan;
assert.ok(bt && typeof bt.clearModuleTargetsLive === "function");
assert.ok(typeof bt.verifyAcceptedClearsLive === "function");
assert.ok(typeof bt.syntheticUseSendOptional === "function");
assert.ok(G && scan && verified);

const ebcmNode = G.candidateFor({ request: "243" });
const bcmNode = G.candidateFor({ request: "241" });
const plain = (v) => JSON.parse(JSON.stringify(v));

function fakeTruck(opts = {}) {
  const sent = [];
  let header = "7DF";
  let filter = null;
  let caf = 1;
  let ebcmCodes = opts.ebcmCodes || ["81 40 35 00 0A", "81 45 61 71 AF"];
  const bcm = G.candidateFor({ request: "241" });
  const ebcm = G.candidateFor({ request: "243" });
  const reply = (id, bytes) => (filter === null || filter === id ? id + " " + bytes + "\r" : "");
  const send = async (cmd) => {
    sent.push({ header, filter, caf, cmd });
    if (cmd.startsWith("ATSH")) {
      header = cmd.slice(4);
      return "OK\r\r>";
    }
    if (cmd.startsWith("ATCRA")) {
      filter = cmd.slice(5) || null;
      return "OK\r\r>";
    }
    if (cmd === "ATAR") {
      filter = null;
      return "OK\r\r>";
    }
    if (cmd === "ATCAF0") {
      caf = 0;
      return "OK\r\r>";
    }
    if (cmd === "ATCAF1") {
      caf = 1;
      return "OK\r\r>";
    }
    if (cmd.startsWith("AT")) return "OK\r\r>";
    // ECM / J1850 DIC-path stubs: never invent a valid post-clear list from silence.
    if (header === "7E0") {
      if (cmd === "04" || cmd === "14FFFFFF") return "7E8 01 44\r>";
      if (cmd === "03" || cmd === "07") return opts.ecmAfterRead === "zero" ? "7E8 02 43 00\r>" : "NO DATA\r>";
      return "NO DATA\r>";
    }
    if (header === "6C40F1") return "NO DATA\r>";
    const node = header === "243" ? ebcm : header === "241" ? bcm : null;
    if (!node || caf !== 0) return "NO DATA\r\r>";
    if (cmd.length < 16 && !opts.acceptShortFrames) return "NO DATA\r\r>";
    if (cmd.startsWith("03A981")) {
      if (opts.skipAfterRead) return "NO DATA\r\r>";
      const codes = node === ebcm ? ebcmCodes : [];
      const out =
        codes.map((c) => reply(node.uudtResponse, c)).join("") +
        (opts.omitA9EndMarker && node === ebcm
          ? ""
          : reply(node.uudtResponse, "81 00 00 00 FF"));
      return (out || "NO DATA\r") + "\r>";
    }
    if (cmd.startsWith("0104")) {
      if (!opts.codesSurviveClear && node === ebcm) ebcmCodes = [];
      if (!opts.codesSurviveClear && node === bcm && opts.clearBcmToo) ebcmCodes = ebcmCodes;
      return (reply(node.usdtResponse, "01 44 AA AA AA AA AA AA") || "NO DATA\r") + "\r>";
    }
    return "NO DATA\r\r>";
  };
  return { send, sent };
}

const FOUR_MODULE_PLAN = [
  { request: "7E0", label: "ECM", response: "7E8" },
  { request: "241", label: "BCM" },
  { request: "243", label: "ABS / EBCM" },
  { request: "6C40F1", label: "DIC / dash (J1850 BCM path)" },
];

// --- 1) Production clearModuleTargetsLive emits four-target statuses (ECM/BCM/ABS/DIC labels) ---
{
  bt.syntheticUseSendOptional(null);
  const t = fakeTruck({ omitA9EndMarker: true, codesSurviveClear: true });
  bt.syntheticUseSendOptional(t.send);
  const clearResult = await bt.clearModuleTargetsLive({
    targets: FOUR_MODULE_PLAN.slice(),
    stopOnFirstAccept: false,
    useProtocolFilter: false,
    protocols: [{ command: "ATSP6", label: "HS-GMLAN", bus: "can" }],
    setup: ["ATH1", "ATCAF1"],
    budgetMs: 120000,
  });
  bt.syntheticUseSendOptional(null);
  assert.ok(clearResult.targetStatuses, "finishClearResult must attach targetStatuses");
  assert.equal(clearResult.targetStatuses.modules.length, 4);
  const byKey = Object.fromEntries(clearResult.targetStatuses.modules.map((m) => [m.request, m]));
  assert.equal(byKey["7E0"].module, "ECM");
  assert.equal(byKey["241"].module, "BCM");
  assert.equal(byKey["243"].module, "ABS / EBCM");
  assert.match(byKey["6C40F1"].module, /DIC/i);
  assert.equal(clearResult.targetStatuses.overallOk, false);
  assert.match(clearResult.targetStatuses.summary, /ECM:/);
  assert.match(clearResult.targetStatuses.summary, /BCM:/);
  assert.match(clearResult.targetStatuses.summary, /ABS \/ EBCM:/);
  assert.match(clearResult.targetStatuses.summary, /DIC/i);
  assert.ok(
    clearResult.accepts.some((a) => a.protocol === "GMLAN"),
    "GMLAN path must record accepts on production clear operation"
  );
}
console.log(
  "full-clear-operation: production clearModuleTargetsLive four-target ECM/BCM/ABS/DIC output"
);

// --- 2) GMLAN: clear-accept alone stays ACCEPTED_UNVERIFIED when after-read is missing (not []) ---
{
  const statuses = verified.classifyClearTargetStatuses({
    targets: [{ request: "243", label: "ABS / EBCM" }],
    accepts: [
      {
        node: { request: "243", label: "ABS / EBCM" },
        protocol: "GMLAN",
        gmlanResult: { accepted: true, after: null, verifiedClear: false },
      },
    ],
    attempted: [{ request: "243", label: "ABS / EBCM" }],
    stoppedEarly: false,
  });
  const row = statuses.modules[0];
  assert.equal(row.status, "ACCEPTED_UNVERIFIED");
  assert.equal(row.ok, false);
  assert.equal(statuses.overallOk, false);
  assert.equal(statuses.anyCleared, false);
}
console.log("full-clear-operation: GMLAN missing after-read never becomes CLEARED via empty codes");

// --- 3) GMLAN: incomplete $A9 (no end marker) / NO DATA after-read stays ACCEPTED_UNVERIFIED ---
{
  const incomplete = verified.classifyClearTargetStatuses({
    targets: [{ request: "243", label: "ABS / EBCM" }],
    accepts: [
      {
        node: { request: "243", label: "ABS / EBCM" },
        gmlanResult: {
          accepted: true,
          after: { complete: false, codes: [], state: "PARTIAL" },
        },
      },
    ],
    attempted: [{ request: "243" }],
  });
  assert.equal(incomplete.modules[0].status, "ACCEPTED_UNVERIFIED");
  assert.equal(incomplete.overallOk, false);

  bt.syntheticUseSendOptional(fakeTruck({ skipAfterRead: true }).send);
  const nodataClear = await bt.clearModuleTargetsLive({
    targets: [ebcmNode],
    stopOnFirstAccept: true,
    useProtocolFilter: false,
    protocols: [{ command: "ATSP6", label: "can", bus: "can" }],
    setup: ["ATH1"],
    budgetMs: 60000,
  });
  bt.syntheticUseSendOptional(null);
  const promotedNodata = bt.reclassifyClearTargetsWithVerdicts(nodataClear, await bt.verifyAcceptedClearsLive(scan, nodataClear.accepts, "ABS / EBCM"));
  assert.equal(promotedNodata.modules[0].status, "ACCEPTED_UNVERIFIED");
  assert.equal(promotedNodata.overallOk, false);
}
console.log("full-clear-operation: GMLAN incomplete/NO DATA after-read fail closed");

// --- 4) GMLAN: explicit zero-code $A9 end-marker promotes to CLEARED only after verify + reclassify ---
{
  bt.syntheticUseSendOptional(fakeTruck().send);
  const cleared = await bt.clearModuleTargetsLive({
    targets: [ebcmNode],
    stopOnFirstAccept: true,
    useProtocolFilter: false,
    protocols: [{ command: "ATSP6", label: "can", bus: "can" }],
    setup: ["ATH1"],
    budgetMs: 60000,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(cleared.accepts.length, 1);
  assert.ok(cleared.accepts[0].gmlanResult.after.complete, "explicit $A9 end-marker required");
  assert.deepEqual(plain(cleared.accepts[0].gmlanResult.after.codes), []);
  // Inline GMLAN after-read attribution promotes to CLEARED at finishClearResult output.
  assert.equal(cleared.targetStatuses.modules[0].status, "CLEARED");
  assert.equal(cleared.targetStatuses.modules[0].ok, true);
  const verifiedLive = await bt.verifyAcceptedClearsLive(scan, cleared.accepts, "ABS / EBCM");
  assert.equal(verifiedLive.verdicts[0].verdict.status, "cleared");
  const promoted = bt.reclassifyClearTargetsWithVerdicts(cleared, verifiedLive);
  assert.equal(promoted.modules[0].status, "CLEARED");
  assert.equal(promoted.overallOk, true);
  assert.equal(promoted.anyCleared, true);
}
console.log("full-clear-operation: GMLAN explicit zero $A9 frame → CLEARED with attributed after-read");

// --- 5) Mixed module outcomes: CLEARED + ACCEPTED_UNVERIFIED + NOT_ATTEMPTED → overallOk false ---
{
  const clearedVerdict = verified.evaluateVerifiedClear({
    moduleLabel: "ABS / EBCM",
    accepted: true,
    afterCodes: [],
    reReadOk: true,
  });
  const mixed = verified.classifyClearTargetStatuses({
    targets: FOUR_MODULE_PLAN,
    accepts: [{ node: { request: "243", label: "ABS / EBCM" } }],
    attempted: [
      { request: "243", label: "ABS / EBCM" },
      { request: "7E0", label: "ECM" },
    ],
    stoppedEarly: true,
    verdicts: [{ accept: { node: { request: "243" } }, module: "ABS / EBCM", verdict: clearedVerdict }],
  });
  assert.equal(mixed.modules.find((m) => m.request === "243").status, "CLEARED");
  assert.equal(mixed.modules.find((m) => m.request === "7E0").status, "FAILED_OR_NO_ACCEPT");
  assert.equal(mixed.modules.find((m) => m.request === "241").status, "NOT_ATTEMPTED");
  assert.equal(mixed.modules.find((m) => m.request === "6C40F1").status, "NOT_ATTEMPTED");
  assert.equal(mixed.anyCleared, true);
  assert.equal(mixed.overallOk, false);
}
console.log("full-clear-operation: mixed CLEARED + failures fail closed (overallOk false)");

// --- 6) Timeout / budget exhausted: siblings NOT_ATTEMPTED, overallOk false ---
{
  bt.syntheticUseSendOptional(async (cmd) => {
    if (cmd.startsWith("AT")) return "OK\r>";
    await new Promise((r) => setTimeout(r, 5));
    return "NO DATA\r>";
  });
  const timed = await bt.clearModuleTargetsLive({
    targets: FOUR_MODULE_PLAN.slice(),
    budgetMs: 1,
    setup: ["ATH1"],
    protocols: [{ command: "ATSP6", label: "can", bus: "can" }],
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(timed.timedOut, true);
  assert.equal(timed.targetStatuses.overallOk, false);
  assert.ok(timed.targetStatuses.notAttemptedCount >= 1);
  assert.ok(
    timed.targetStatuses.modules.every((m) => m.ok === false),
    "timeout/cancel path must not report any module cleared"
  );
  assert.ok(
    !timed.targetStatuses.anyCleared,
    "timed out clear operation must not set anyCleared"
  );
}
console.log("full-clear-operation: timeout leaves NOT_ATTEMPTED siblings, overallOk false");

// --- 7) Packaged iPhone production clearModuleTargets + verify (mirrored www/scanner) ---
{
  const g = globalThis;
  const prevDoc = g.document;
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
  runInNewContext(fs.readFileSync(path.join(iosWww, "obdVehicleScan.js"), "utf8"), { window: g, globalThis: g, console });
  runInNewContext(fs.readFileSync(path.join(iosWww, "verifiedClear.js"), "utf8"), { window: g, globalThis: g, console });
  runInNewContext(fs.readFileSync(path.join(iosWww, "gmlanModules.js"), "utf8"), { window: g, globalThis: g, console });
  runInNewContext(fs.readFileSync(path.join(iosWww, "scanReadout.js"), "utf8"), { window: g, globalThis: g, console });

  const modUrl = pathToFileURL(path.join(iosWww, "scanner/iphone-scanner.js")).href;
  await import(modUrl);
  const api = g.ATDDIphoneScanner;
  assert.ok(typeof api.runSyntheticClearModuleTargets === "function");
  assert.ok(typeof api.runSyntheticVerifyAcceptedClears === "function");

  const t = fakeTruck();
  g.ATDDGmlan = G;
  const iosClear = await api.runSyntheticClearModuleTargets(t.send, {
    targets: [ebcmNode],
    stopOnFirstAccept: true,
    useProtocolFilter: false,
    protocols: [{ command: "ATSP6", label: "can", bus: "can" }],
    setup: ["ATH1"],
    budgetMs: 60000,
  });
  assert.equal(iosClear.targetStatuses.modules[0].status, "CLEARED");
  const iosVerified = await api.runSyntheticVerifyAcceptedClears(t.send, iosClear.accepts, "ABS / EBCM");
  const iosPromoted = api.reclassifyClearTargetsWithVerdicts(iosClear, iosVerified);
  assert.equal(iosPromoted.modules[0].status, "CLEARED");
  assert.equal(iosPromoted.overallOk, true);

  if (prevDoc === undefined) delete g.document;
  else g.document = prevDoc;
}
console.log("full-clear-operation: packaged iPhone runSynthetic clear + verify chain");

// --- Packaged www/bluetooth.js exports production clear hooks (parity) ---
{
  const src = fs.readFileSync(path.join(iosWww, "bluetooth.js"), "utf8");
  assert.match(src, /clearModuleTargetsLive:\s*clearModuleTargetsLive/);
  assert.match(src, /verifyAcceptedClearsLive:\s*verifyAcceptedClearsLive/);
  assert.match(src, /syntheticUseSendOptional/);
}

console.log("full-clear-operation.test.mjs passed (SYNTHETIC)");