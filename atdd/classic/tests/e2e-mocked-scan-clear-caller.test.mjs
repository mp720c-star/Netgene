/**
 * End-to-end MOCKED scan/clear caller evidence (ChatGPT 5:18 follow-up).
 * SYNTHETIC only — no physical vehicle / hardware testing.
 *
 * Exercises the same caller contracts as classic bluetooth.js:
 * - showLiveScanReadout → classifyReadOutcome → ATDDScanReadout.buildScanReadout
 * - finishClearResult → classifyClearTargetStatuses
 *
 * Cases:
 * 1) Timeout after valid partial Mode 03 data ≠ zero-code success
 * 2) Complete positive zero-code module answer = GENUINE_ZERO
 * 3) Skipped clear siblings after stop-on-first-accept = NOT_ATTEMPTED
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function load(...files) {
  const windowObj = { window: {}, console };
  windowObj.globalThis = windowObj.window;
  for (const file of files) {
    runInNewContext(fs.readFileSync(path.join(classic, file), "utf8"), windowObj);
  }
  return windowObj.window;
}

const win = load("obdVehicleScan.js", "verifiedClear.js", "scanReadout.js");
const scan = win.ATDDVehicleScan;
const verified = win.ATDDVerifiedClear;
const readout = win.ATDDScanReadout;
assert.ok(scan && verified && readout);

console.log("e2e-mocked-scan-clear-caller: SYNTHETIC suite (not physical vehicle testing)");

/**
 * Mirrors classic/bluetooth.js showLiveScanReadout caller contract.
 */
function mockedShowLiveScanReadout(reply, codes, opts) {
  const options = opts || {};
  const list = codes || [];
  const outcome = scan.classifyReadOutcome({
    codes: list,
    reply,
    moduleResponded: options.moduleResponded === true,
    endOfListSeen: options.endOfListSeen === true,
    incomplete: options.incomplete === true,
    timedOut: options.timedOut === true,
    cancelled: options.cancelled === true,
    partial: options.partial === true,
    adapterConnected: true,
    commandSent: true,
  });
  const ok = outcome.ok === true;
  const model = readout.buildScanReadout({
    ok,
    codes: list,
    reply,
    readKind: outcome.kind,
    phase: outcome.phase,
  });
  return { outcome, ok, model };
}

/**
 * Mirrors classic/bluetooth.js finishClearResult caller contract.
 */
function mockedFinishClearResult(plannedTargets, accepts, attempted, stoppedEarly, timedOut) {
  return verified.classifyClearTargetStatuses({
    targets: plannedTargets,
    accepts,
    attempted,
    stoppedEarly: stoppedEarly === true,
    timedOut: timedOut === true,
  });
}

// --- 1) Timeout AFTER valid partial data must not present as zero-code success ---
{
  // Partial Mode 03 answered with real codes, then scan timed out before remaining steps.
  const partialReply = "7E8 04 43 01 03 00\r>";
  const partialCodes = Array.from(scan.parseMode03StyleCodes(partialReply).codes);
  assert.ok(partialCodes.length >= 1, "fixture must yield at least one real code before timeout");

  const caller = mockedShowLiveScanReadout(partialReply, partialCodes, {
    moduleResponded: true,
    endOfListSeen: true,
    timedOut: true,
    partial: true,
  });

  assert.equal(caller.outcome.kind, "INCOMPLETE_SCAN");
  assert.equal(caller.outcome.ok, false);
  assert.equal(caller.outcome.phase, "COMM_TIMEOUT");
  assert.notEqual(caller.outcome.kind, "GENUINE_ZERO_CODES");
  assert.equal(caller.ok, false);
  // Caller UI must not treat this as the empty "no stored codes" success path.
  assert.notEqual(caller.model.status, "empty");
  assert.equal(caller.model.status, "incomplete");
  assert.match(caller.outcome.summary, /Incomplete|timed-out/i);
}
console.log("e2e-mocked-scan-clear-caller: timeout-after-partial ≠ zero-code success");

// --- Also: timeout with empty code list after a partial empty frame still incomplete ---
{
  const emptyPartial = "7E8 02 43 00\r>";
  assert.equal(scan.isValidPostClearModuleRead(emptyPartial), true);
  const caller = mockedShowLiveScanReadout(emptyPartial, [], {
    moduleResponded: true,
    endOfListSeen: true,
    timedOut: true,
  });
  assert.equal(caller.outcome.kind, "INCOMPLETE_SCAN");
  assert.equal(caller.ok, false);
  assert.equal(caller.model.status, "incomplete");
  assert.notEqual(caller.model.status, "empty");
}
console.log("e2e-mocked-scan-clear-caller: timed-out empty frame still incomplete (not genuine zero)");

// --- 2) Complete positive zero-code module answer ---
{
  const zeroReply = "7E8 02 43 00\r>";
  assert.equal(scan.isValidPostClearModuleRead(zeroReply), true);
  const parsed = scan.parseMode03StyleCodes(zeroReply);
  assert.deepEqual(Array.from(parsed.codes), []);

  const caller = mockedShowLiveScanReadout(zeroReply, [], {
    moduleResponded: true,
    endOfListSeen: true,
    timedOut: false,
    incomplete: false,
    partial: false,
  });

  assert.equal(caller.outcome.kind, "GENUINE_ZERO_CODES");
  assert.equal(caller.outcome.ok, true);
  assert.equal(caller.ok, true);
  assert.equal(caller.model.status, "empty");
  assert.equal(caller.model.title, readout.NO_STORED_CODES);
}
console.log("e2e-mocked-scan-clear-caller: complete zero-code positive response = GENUINE_ZERO");

// --- 3) Skipped clear targets after stop-on-first-accept are NOT_ATTEMPTED ---
{
  const plannedTargets = [
    { request: "7E0", label: "ECM", response: "7E8" },
    { request: "241", label: "BCM" },
    { request: "243", label: "ABS / EBCM" },
  ];
  // Caller stopped early after ABS accepted; ECM/BCM never attempted.
  const accepts = [{ node: { request: "243", label: "ABS / EBCM" } }];
  const attempted = [{ request: "243", label: "ABS / EBCM" }];
  const statuses = mockedFinishClearResult(plannedTargets, accepts, attempted, true, false);

  // Bare accept without verified re-read is ACCEPTED_UNVERIFIED — not CLEARED.
  assert.equal(statuses.anyCleared, false);
  assert.equal(statuses.allCleared, false);
  assert.equal(statuses.overallOk, false);
  assert.equal(statuses.notAttemptedCount, 2);
  assert.equal(statuses.acceptedUnverifiedCount, 1);
  assert.equal(statuses.stoppedEarly, true);

  const byReq = Object.fromEntries(statuses.modules.map((m) => [m.request, m]));
  assert.equal(byReq["7E0"].status, "NOT_ATTEMPTED");
  assert.equal(byReq["7E0"].ok, false);
  assert.equal(byReq["241"].status, "NOT_ATTEMPTED");
  assert.equal(byReq["241"].ok, false);
  assert.equal(byReq["243"].status, "ACCEPTED_UNVERIFIED");
  assert.equal(byReq["243"].ok, false);
  assert.match(statuses.summary, /ECM: NOT_ATTEMPTED/);
  assert.match(statuses.summary, /BCM: NOT_ATTEMPTED/);
  assert.match(statuses.summary, /ABS \/ EBCM: ACCEPTED_UNVERIFIED/);

  // Promote to CLEARED only with evaluateVerifiedClear status "cleared".
  const clearedVerdict = verified.evaluateVerifiedClear({
    moduleLabel: "ABS / EBCM",
    accepted: true,
    beforeCodes: ["C0035"],
    afterCodes: [],
    reReadOk: true,
  });
  assert.equal(clearedVerdict.status, "cleared");
  assert.equal(clearedVerdict.ok, true);
  const promoted = verified.classifyClearTargetStatuses({
    targets: plannedTargets,
    accepts,
    attempted,
    stoppedEarly: true,
    verdicts: [{ accept: accepts[0], module: "ABS / EBCM", verdict: clearedVerdict }],
  });
  assert.equal(promoted.modules.find((m) => m.request === "243").status, "CLEARED");
  assert.equal(promoted.modules.find((m) => m.request === "243").ok, true);
  assert.equal(promoted.modules.find((m) => m.request === "7E0").status, "NOT_ATTEMPTED");
  assert.equal(promoted.overallOk, false);
  assert.equal(promoted.anyCleared, true);
}
console.log("e2e-mocked-scan-clear-caller: skipped clear targets are NOT_ATTEMPTED");

// --- Timeout path on clear: remaining targets NOT_ATTEMPTED, overall not ok ---
{
  const plannedTargets = [
    { request: "7E0", label: "ECM" },
    { request: "241", label: "BCM" },
  ];
  const statuses = mockedFinishClearResult(
    plannedTargets,
    [],
    [{ request: "7E0", label: "ECM" }],
    false,
    true
  );
  assert.equal(statuses.timedOut, true);
  assert.equal(statuses.overallOk, false);
  assert.equal(statuses.modules.find((m) => m.request === "241").status, "NOT_ATTEMPTED");
  assert.equal(statuses.modules.find((m) => m.request === "7E0").status, "FAILED_OR_NO_ACCEPT");
}
console.log("e2e-mocked-scan-clear-caller: clear timeout leaves siblings NOT_ATTEMPTED");

console.log("e2e-mocked-scan-clear-caller.test.mjs passed (SYNTHETIC)");
