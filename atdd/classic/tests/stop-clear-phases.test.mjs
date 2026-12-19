/**
 * SYNTHETIC Stop coverage for clear commands. Not a physical Sierra / FIXD test.
 *
 * Phases: before transmission, during communication, between DIC and ABS,
 * after a stage timeout, and during Bluetooth disconnection.
 * A clear byte that already left the adapter is reported as irretractable.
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

console.log("stop-clear-phases: SYNTHETIC suite (not physical vehicle testing)");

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

function isClearCmd(cmd) {
  const c = String(cmd || "").replace(/\s+/g, "").toUpperCase();
  return c === "04" || c.startsWith("14") || c.startsWith("0104") || c.startsWith("AE");
}

const win = loadClassicBluetooth();
const bt = win.ATDDBluetooth;
const G = win.ATDDGmlan;
assert.ok(typeof bt.syntheticResetCancel === "function");
assert.ok(typeof bt.syntheticNotifyDisconnect === "function");
assert.ok(typeof bt.clearDicDashLive === "function");

const ebcm = G.candidateFor({ request: "243" });
const ecm = { request: "7E0", label: "ECM", response: "7E8" };

function recorder() {
  const sent = [];
  const send = async (cmd) => {
    sent.push(String(cmd));
    if (String(cmd).startsWith("AT")) return "OK\r\r>";
    if (String(cmd).startsWith("0104")) return "641 01 44 AA AA AA AA AA AA\r>";
    if (cmd === "04" || cmd === "14FFFFFF") return "7E8 01 44\r>";
    return "NO DATA\r>";
  };
  return { sent, send };
}

function clearCount(sent) {
  return sent.filter(isClearCmd).length;
}

// --- Before transmission: Stop already latched, zero clear bytes ---
{
  bt.syntheticResetCancel();
  bt.syntheticRequestCancel();
  const rec = recorder();
  bt.syntheticUseSendOptional(rec.send);
  const result = await bt.clearModuleTargetsLive({
    targets: [ebcm],
    stopOnFirstAccept: true,
    budgetMs: 120000,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(result.cancelled, true);
  assert.equal(clearCount(rec.sent), 0);
  assert.equal(result.irretractable.length, 0);
  assert.equal(result.accepts.length, 0);
}
console.log("stop-clear-phases: before transmission — zero clear commands");

// --- During communication: the in-flight clear byte cannot be recalled ---
{
  bt.syntheticResetCancel();
  const rec = recorder();
  const send = async (cmd) => {
    const reply = await rec.send(cmd);
    if (isClearCmd(cmd)) bt.syntheticRequestCancel();
    return reply;
  };
  bt.syntheticUseSendOptional(send);
  const result = await bt.clearModuleTargetsLive({
    targets: [ebcm],
    stopOnFirstAccept: false,
    useProtocolFilter: false,
    budgetMs: 120000,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(result.cancelled, true);
  assert.equal(clearCount(rec.sent), 1);
  assert.equal(result.irretractable.length, 1);
  assert.match(result.irretractable[0].note, /cannot be recalled/);
  assert.ok(isClearCmd(result.irretractable[0].command));
}
console.log("stop-clear-phases: during communication — one irretractable clear, no further clears");

// --- Between dashboard (BCM) and ABS. Header-aware so a BCM 0104 is not counted as ABS. ---
{
  bt.syntheticResetCancel();
  const sent = [];
  let header = "7DF";
  const send = async (cmd) => {
    sent.push({ header, cmd: String(cmd) });
    if (String(cmd).startsWith("ATSH")) {
      header = String(cmd).slice(4);
      return "OK\r>";
    }
    if (String(cmd).startsWith("AT")) return "OK\r>";
    if (String(cmd).startsWith("0104") && header === "241") {
      bt.syntheticRequestCancel();
      return "641 01 44 AA AA AA AA AA AA\r>";
    }
    return "NO DATA\r>";
  };
  bt.syntheticUseSendOptional(send);
  const result = await bt.clearDicDashLive({ synthetic: true });
  bt.syntheticUseSendOptional(null);
  assert.equal(result.cancelled, true);
  assert.equal(result.absCleared, null);
  assert.equal(
    sent.filter((row) => row.header === "243" && isClearCmd(row.cmd)).length,
    0
  );
  assert.ok(result.bcmCleared && result.bcmCleared.irretractable.length >= 1);
  assert.match(result.bcmCleared.irretractable[0].note, /cannot be recalled/);
}
console.log("stop-clear-phases: DIC→ABS header check — zero EBCM clear writes");

// --- After timeout: Stop stays latched into the next internal stage ---
{
  bt.syntheticResetCancel();
  const first = recorder();
  const slow = async (cmd) => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    return first.send(cmd);
  };
  bt.syntheticUseSendOptional(slow);
  const timed = await bt.clearModuleTargetsLive({
    targets: [ecm],
    protocols: [{ command: "ATSP6", label: "HS-CAN", bus: "can" }],
    setup: ["ATH1"],
    budgetMs: 1,
    useProtocolFilter: false,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(timed.timedOut, true);
  assert.equal(timed.cancelled, false);
  assert.equal(clearCount(first.sent), 0);
  bt.syntheticRequestCancel();
  const second = recorder();
  bt.syntheticUseSendOptional(second.send);
  const next = await bt.clearModuleTargetsLive({
    targets: [ecm],
    protocols: [{ command: "ATSP6", label: "HS-CAN", bus: "can" }],
    setup: ["ATH1"],
    budgetMs: 120000,
    useProtocolFilter: false,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(next.cancelled, true);
  assert.equal(clearCount(second.sent), 0);
  assert.equal(next.irretractable.length, 0);
}
console.log("stop-clear-phases: after timeout — next stage sends no clear");

// --- Bluetooth disconnection during a clear byte ---
{
  bt.syntheticResetCancel();
  const rec = recorder();
  const send = async (cmd) => {
    const reply = await rec.send(cmd);
    if (isClearCmd(cmd)) bt.syntheticNotifyDisconnect();
    return reply;
  };
  bt.syntheticUseSendOptional(send);
  const result = await bt.clearModuleTargetsLive({
    targets: [ebcm],
    stopOnFirstAccept: false,
    useProtocolFilter: false,
    budgetMs: 120000,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(result.cancelled, true);
  assert.equal(clearCount(rec.sent), 1);
  assert.match(result.irretractable[0].note, /cannot be recalled/);
  const follow = recorder();
  bt.syntheticUseSendOptional(follow.send);
  const blocked = await bt.clearModuleTargetsLive({
    targets: [ebcm],
    budgetMs: 120000,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(blocked.cancelled, true);
  assert.equal(clearCount(follow.sent), 0);
}
console.log("stop-clear-phases: Bluetooth disconnect — in-flight clear irretractable, next stage blocked");

// --- Fresh user operation after reset is allowed to transmit again ---
{
  bt.syntheticResetCancel();
  const rec = recorder();
  bt.syntheticUseSendOptional(rec.send);
  const result = await bt.clearModuleTargetsLive({
    targets: [ebcm],
    stopOnFirstAccept: true,
    budgetMs: 120000,
  });
  bt.syntheticUseSendOptional(null);
  assert.equal(result.cancelled, false);
  assert.ok(clearCount(rec.sent) >= 1);
}
console.log("stop-clear-phases: fresh operation after reset can transmit");

// --- iPhone production caller: before transmission and disconnect ---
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
  for (const file of ["obdVehicleScan.js", "verifiedClear.js", "gmlanModules.js", "scanReadout.js"]) {
    runInNewContext(fs.readFileSync(path.join(iosWww, file), "utf8"), {
      window: g,
      globalThis: g,
      console,
    });
  }
  const modUrl = pathToFileURL(path.join(iosWww, "scanner/iphone-scanner.js")).href;
  await import(modUrl + "?stop-clear-phases=" + Date.now());
  const api = g.ATDDIphoneScanner;
  g.ATDDGmlan = G;
  assert.ok(typeof api.syntheticResetCancel === "function");
  assert.ok(typeof api.syntheticNotifyDisconnect === "function");

  api.syntheticResetCancel();
  api.syntheticRequestCancel();
  const before = [];
  const beforeResult = await api.runSyntheticClearModuleTargets(async (cmd) => {
    before.push(String(cmd));
    return "OK\r>";
  }, { targets: [ebcm], budgetMs: 120000 });
  assert.equal(beforeResult.cancelled, true);
  assert.equal(before.filter(isClearCmd).length, 0);

  api.syntheticResetCancel();
  const during = [];
  const duringResult = await api.runSyntheticClearModuleTargets(async (cmd) => {
    during.push(String(cmd));
    if (isClearCmd(cmd)) api.syntheticNotifyDisconnect();
    if (String(cmd).startsWith("0104")) return "641 01 44 AA AA AA AA AA AA\r>";
    if (String(cmd).startsWith("AT")) return "OK\r>";
    return "NO DATA\r>";
  }, {
    targets: [ebcm],
    stopOnFirstAccept: false,
    useProtocolFilter: false,
    budgetMs: 120000,
  });
  assert.equal(duringResult.cancelled, true);
  assert.equal(during.filter(isClearCmd).length, 1);
  assert.ok(duringResult.irretractable.length >= 1);
  assert.match(duringResult.irretractable[0].note, /cannot be recalled/);

  if (prevDoc === undefined) delete g.document;
  else g.document = prevDoc;
}
console.log("stop-clear-phases: iPhone before-transmission and disconnect parity");

console.log("stop-clear-phases.test.mjs passed (SYNTHETIC)");
