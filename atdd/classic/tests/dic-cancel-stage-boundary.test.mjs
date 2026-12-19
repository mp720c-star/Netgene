/**
 * DIC→ABS stage-boundary cancel fixture (CURSOR stage-boundary follow-up on #70/#71).
 * Hardware NOT_TESTED — no merge, TestFlight, charges, or gate expansion.
 *
 * Production clearDicDashLive / runSyntheticClearDicDash must:
 * - preserve Stop across BCM → ABS stages (clearModuleTargets must NOT reset cancel)
 * - send zero ABS-stage clear commands after Stop during BCM
 * - allow a fresh user-initiated op after syntheticResetCancel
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

console.log("dic-cancel-stage-boundary: SYNTHETIC suite (not physical vehicle testing)");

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
  const c = String(cmd || "");
  return c === "04" || c === "14FFFFFF" || c.startsWith("0104");
}

const win = loadClassicBluetooth();
const bt = win.ATDDBluetooth;
const scan = win.ATDDVehicleScan;
const G = win.ATDDGmlan;
assert.ok(bt && typeof bt.clearDicDashLive === "function");
assert.ok(typeof bt.syntheticRequestCancel === "function");
assert.ok(typeof bt.syntheticResetCancel === "function");
assert.ok(G && scan);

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
        (opts.omitA9EndMarker && node === ebcm ? "" : reply(node.uudtResponse, "81 00 00 00 FF"));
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

// --- Production classic clearDicDashLive: Stop after BCM accept → zero ABS clears ---
{
  bt.syntheticResetCancel();
  const base = fakeTruck({ skipAfterRead: true, codesSurviveClear: true });
  let armed = false;
  let absStageClearCount = 0;
  let sawBcmAccept = false;
  const send = async (cmd) => {
    const r = await base.send(cmd);
    if (!armed && String(cmd || "").startsWith("0104") && /\b44\b/.test(String(r || ""))) {
      // First GMLAN accept is BCM stage (241 before ABS targets).
      armed = true;
      sawBcmAccept = true;
      bt.syntheticRequestCancel();
    } else if (armed && isClearCmd(cmd)) {
      absStageClearCount += 1;
    }
    return r;
  };
  bt.syntheticUseSendOptional(send);
  const result = await bt.clearDicDashLive({ synthetic: true });
  bt.syntheticUseSendOptional(null);

  assert.equal(sawBcmAccept, true, "fixture must observe BCM clear-accept before Stop");
  assert.equal(result && result.cancelled, true, "production DIC caller must surface cancelled");
  assert.equal(result.absCleared, null, "ABS stage must not run after BCM cancel");
  assert.equal(absStageClearCount, 0, "zero ABS-stage clear commands after Stop");
  assert.ok(
    base.sent.some((row) => row.header === "241" && String(row.cmd).startsWith("0104")),
    "BCM stage must have attempted a clear write"
  );
  assert.ok(
    !base.sent.some((row) => row.header === "243" && isClearCmd(row.cmd)),
    "no EBCM clear writes after cancel"
  );
}
console.log(
  "dic-cancel-stage-boundary: classic clearDicDashLive Stop after BCM → cancelled, zero ABS clears"
);

// --- Fresh user-initiated op after cancel still clears ---
{
  bt.syntheticResetCancel();
  const base = fakeTruck({ skipAfterRead: true, codesSurviveClear: true });
  bt.syntheticUseSendOptional(base.send);
  const result = await bt.clearDicDashLive({ synthetic: true });
  bt.syntheticUseSendOptional(null);
  assert.ok(result, "fresh op must return a result");
  assert.equal(result.cancelled, false, "fresh op must not be cancelled");
  assert.ok(result.absCleared, "fresh op must enter ABS stage");
  assert.ok(
    base.sent.some((row) => row.header === "243" && isClearCmd(row.cmd)),
    "fresh op must send ABS/EBCM clear commands"
  );
}
console.log("dic-cancel-stage-boundary: classic fresh clearDicDashLive after reset still enters ABS");

// --- Packaged iPhone production DIC stage-boundary parity ---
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
  await import(modUrl + "?dic-cancel-stage-boundary=" + Date.now());
  const api = g.ATDDIphoneScanner;
  assert.ok(typeof api.runSyntheticClearDicDash === "function");
  assert.ok(typeof api.syntheticResetCancel === "function");
  g.ATDDGmlan = G;

  api.syntheticResetCancel();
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
  const iosResult = await api.runSyntheticClearDicDash(send);
  assert.equal(iosResult.cancelled, true);
  assert.equal(iosResult.absCleared, null);
  assert.equal(iosResult.absClearCommands, 0);
  assert.ok(!base.sent.some((row) => row.header === "243" && isClearCmd(row.cmd)));

  // Fresh op after reset.
  api.syntheticResetCancel();
  const base2 = fakeTruck({ skipAfterRead: true, codesSurviveClear: true });
  const iosFresh = await api.runSyntheticClearDicDash(base2.send);
  assert.equal(iosFresh.cancelled, false);
  assert.ok(iosFresh.absCleared);
  assert.ok(iosFresh.absClearCommands >= 1);

  if (prevDoc === undefined) delete g.document;
  else g.document = prevDoc;
}
console.log(
  "dic-cancel-stage-boundary: iPhone runSyntheticClearDicDash cancel + fresh-op parity"
);

// --- Source / packaged export parity ---
{
  const classicSrc = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
  assert.match(classicSrc, /syntheticResetCancel/);
  assert.match(classicSrc, /cancelled after BCM stage/);
  assert.match(classicSrc, /Do NOT clear opCancelRequested here/);
  const wwwBt = fs.readFileSync(path.join(iosWww, "bluetooth.js"), "utf8");
  assert.match(wwwBt, /syntheticResetCancel/);
  assert.match(wwwBt, /cancelled after BCM stage/);
  const wwwScanner = fs.readFileSync(path.join(iosWww, "scanner/iphone-scanner.js"), "utf8");
  assert.match(wwwScanner, /runSyntheticClearDicDash/);
  assert.match(wwwScanner, /syntheticResetCancel/);
}

console.log("dic-cancel-stage-boundary.test.mjs passed (SYNTHETIC)");
