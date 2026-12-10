/**
 * Standalone cancellation-after-acceptance fixture (CURSOR-2122-3158a76-CANCEL).
 * Hardware NOT_TESTED — no merge, TestFlight, charges, or gate expansion.
 *
 * Against production clearModuleTargetsLive / verifyAcceptedClearsLive /
 * reclassifyClearTargetsWithVerdicts (and iPhone runSynthetic* parity):
 * after a clear-accept, Stop/cancel must not invent CLEARED, untouched siblings
 * stay NOT_ATTEMPTED, and overallOk stays false.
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

console.log("cancel-after-acceptance: SYNTHETIC suite (not physical vehicle testing)");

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
const G = win.ATDDGmlan;
assert.ok(bt && typeof bt.clearModuleTargetsLive === "function");
assert.ok(typeof bt.verifyAcceptedClearsLive === "function");
assert.ok(typeof bt.syntheticUseSendOptional === "function");
assert.ok(typeof bt.syntheticRequestCancel === "function");
assert.ok(typeof bt.syntheticResetCancel === "function");
assert.ok(G && scan);
bt.syntheticResetCancel();

const ebcmNode = G.candidateFor({ request: "243" });
const bcmNode = G.candidateFor({ request: "241" });

const FOUR_MODULE_PLAN = [
  { request: "7E0", label: "ECM", response: "7E8" },
  { request: "241", label: "BCM" },
  { request: "243", label: "ABS / EBCM" },
  { request: "6C40F1", label: "DIC / dash (J1850 BCM path)" },
];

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
    if (header === "7E0") {
      if (cmd === "04" || cmd === "14FFFFFF") return "7E8 01 44\r>";
      if (cmd === "03" || cmd === "07") return "NO DATA\r>";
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
      return (reply(node.usdtResponse, "01 44 AA AA AA AA AA AA") || "NO DATA\r") + "\r>";
    }
    return "NO DATA\r\r>";
  };
  return { send, sent };
}

// --- Production classic: cancel after first clear-accept → no false CLEARED ---
{
  // skipAfterRead: accept is real, but post-clear $A9 is missing → never invent CLEARED.
  const base = fakeTruck({ skipAfterRead: true, codesSurviveClear: true });
  let armed = false;
  const send = async (cmd) => {
    const r = await base.send(cmd);
    // After GMLAN $44 accept is observed, arm Stop before the next target.
    if (!armed && String(cmd || "").startsWith("0104") && /\b44\b/.test(String(r || ""))) {
      armed = true;
      bt.syntheticRequestCancel();
    }
    return r;
  };
  bt.syntheticUseSendOptional(send);
  const clearResult = await bt.clearModuleTargetsLive({
    targets: FOUR_MODULE_PLAN.slice(),
    stopOnFirstAccept: false,
    useProtocolFilter: false,
    protocols: [{ command: "ATSP6", label: "HS-GMLAN", bus: "can" }],
    setup: ["ATH1", "ATCAF1"],
    budgetMs: 120000,
  });
  bt.syntheticUseSendOptional(null);

  assert.equal(clearResult.cancelled, true, "production clear must surface cancelled=true");
  assert.equal(clearResult.stoppedEarly, true);
  assert.ok(clearResult.accepts.length >= 1, "at least one clear-accept before cancel");
  assert.ok(clearResult.targetStatuses, "cancel must still finishClearResult with statuses");
  assert.equal(clearResult.targetStatuses.cancelled, true);
  assert.equal(clearResult.targetStatuses.overallOk, false);
  assert.equal(clearResult.targetStatuses.anyCleared, false, "missing after-read must not invent CLEARED");
  assert.ok(
    clearResult.targetStatuses.modules.every((m) => m.status !== "CLEARED"),
    "no false CLEARED after cancel-after-acceptance"
  );
  assert.ok(
    clearResult.targetStatuses.modules.some((m) => m.status === "ACCEPTED_UNVERIFIED"),
    "accepted module stays ACCEPTED_UNVERIFIED without verified zero re-read"
  );
  assert.ok(
    clearResult.targetStatuses.notAttemptedCount >= 1,
    "untouched siblings must be NOT_ATTEMPTED"
  );
  assert.ok(
    clearResult.targetStatuses.modules.some((m) => m.request === "7E0" && m.status === "NOT_ATTEMPTED")
  );
  assert.ok(
    clearResult.targetStatuses.modules.some((m) => m.request === "6C40F1" && m.status === "NOT_ATTEMPTED")
  );

  // Production verify path after cancel: still fail-closed, no CLEARED promotion.
  const verifiedLive = await bt.verifyAcceptedClearsLive(scan, clearResult.accepts, "cancel-after-accept");
  const promoted = bt.reclassifyClearTargetsWithVerdicts(clearResult, verifiedLive);
  assert.equal(promoted.overallOk, false);
  assert.ok(promoted.modules.every((m) => m.status !== "CLEARED"));
  assert.ok(promoted.notAttemptedCount >= 1);
}
console.log(
  "cancel-after-acceptance: classic clearModuleTargetsLive cancel-after-accept → no CLEARED, siblings NOT_ATTEMPTED, overallOk false"
);

// --- Packaged iPhone production clear path parity ---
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
  runInNewContext(fs.readFileSync(path.join(iosWww, "gmlanModules.js"), "utf8"), {
    window: g,
    globalThis: g,
    console,
  });
  runInNewContext(fs.readFileSync(path.join(iosWww, "scanReadout.js"), "utf8"), {
    window: g,
    globalThis: g,
    console,
  });

  const modUrl = pathToFileURL(path.join(iosWww, "scanner/iphone-scanner.js")).href;
  await import(modUrl + "?cancel-after-acceptance=" + Date.now());
  const api = g.ATDDIphoneScanner;
  assert.ok(typeof api.runSyntheticClearModuleTargets === "function");
  assert.ok(typeof api.syntheticRequestCancel === "function");
  g.ATDDGmlan = G;

  const base = fakeTruck({ skipAfterRead: true, codesSurviveClear: true });
  let armed = false;
  const send = async (cmd) => {
    const r = await base.send(cmd);
    if (!armed && String(cmd || "").startsWith("0104") && /\b44\b/.test(String(r || ""))) {
      armed = true;
      api.syntheticRequestCancel();
    }
    return r;
  };
  const iosClear = await api.runSyntheticClearModuleTargets(send, {
    targets: FOUR_MODULE_PLAN.slice(),
    stopOnFirstAccept: false,
    useProtocolFilter: false,
    protocols: [{ command: "ATSP6", label: "can", bus: "can" }],
    setup: ["ATH1"],
    budgetMs: 120000,
  });
  assert.equal(iosClear.cancelled, true);
  assert.equal(iosClear.targetStatuses.overallOk, false);
  assert.equal(iosClear.targetStatuses.anyCleared, false);
  assert.ok(iosClear.targetStatuses.notAttemptedCount >= 1);
  assert.ok(iosClear.targetStatuses.modules.every((m) => m.status !== "CLEARED"));

  const iosVerified = await api.runSyntheticVerifyAcceptedClears(send, iosClear.accepts, "cancel");
  const iosPromoted = api.reclassifyClearTargetsWithVerdicts(iosClear, iosVerified);
  assert.equal(iosPromoted.overallOk, false);
  assert.ok(iosPromoted.modules.every((m) => m.status !== "CLEARED"));

  if (prevDoc === undefined) delete g.document;
  else g.document = prevDoc;
}
console.log(
  "cancel-after-acceptance: iPhone runSynthetic cancel-after-accept parity → no CLEARED, siblings NOT_ATTEMPTED"
);

// --- Export parity on packaged www/bluetooth.js ---
{
  const src = fs.readFileSync(path.join(iosWww, "bluetooth.js"), "utf8");
  assert.match(src, /syntheticRequestCancel/);
  assert.match(src, /cancelled/);
}

console.log("cancel-after-acceptance.test.mjs passed (SYNTHETIC)");
