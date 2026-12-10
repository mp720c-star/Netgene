/**
 * Behavioral regression for ChatGPT correction order (post-clear verification).
 * SYNTHETIC only — no physical vehicle / hardware testing.
 *
 * Covers:
 * - NO DATA / STOPPED / CAN ERROR / OK / echoes / malformed / negatives ≠ clear success
 * - Negative ECU responses never decode as DTCs
 * - Per-module results; one success cannot conceal another failure
 * - Zero codes vs unsupported vs comm failure vs incomplete
 * - Protocol restore contract (RESTORE_HEADER default ATSP6; restoreHeaderCommands uses negotiated ATDP)
 * - TPMS / CASE remain explicitly unsupported when gated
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

const win = load("obdVehicleScan.js", "verifiedClear.js");
const scan = win.ATDDVehicleScan;
const verified = win.ATDDVerifiedClear;
assert.ok(scan && verified);

console.log("post-clear-verification: SYNTHETIC suite (not physical vehicle testing)");

// --- Negative ECU responses must never become DTCs ---
{
  const negCan = scan.parseMode03StyleCodes("7E8 03 7F 04 22\r>");
  assert.deepEqual(Array.from(negCan.codes), []);
  assert.equal(negCan.sawNegative, true);

  const negUds = scan.parseMode03StyleCodes("643 03 7F 14 22\r>");
  assert.deepEqual(Array.from(negUds.codes), []);
  assert.equal(negUds.sawNegative, true);

  const fromHelper = verified.codesFromClearReadReplies(scan, ["7E8 03 7F 04 22\r>"]);
  assert.deepEqual(Array.from(fromHelper.codes), []);
  assert.equal(fromHelper.sawNegative, true);
  assert.equal(fromHelper.sawValidDtcList, false);
}
console.log("post-clear-verification: negatives are not decoded as trouble codes");

// --- Non-diagnostic adapter chatter never validates a post-clear re-read ---
{
  const bad = [
    "NO DATA\r>",
    "STOPPED\r>",
    "CAN ERROR\r>",
    "OK\r>",
    "?\r>",
    "BUS INIT ERROR\r>",
    "UNABLE TO CONNECT\r>",
    "SEARCHING...\r>",
    "ATSH7DF\r>",
    "",
    "7E8 01\r>", // malformed / truncated
  ];
  for (const reply of bad) {
    assert.equal(
      scan.isValidPostClearModuleRead(reply),
      false,
      "must reject post-clear read: " + JSON.stringify(reply)
    );
    assert.equal(scan.clearAccepted(reply), false, "must not clear-accept: " + JSON.stringify(reply));
  }
  assert.equal(scan.isNonDiagnosticAdapterReply("OK\r>"), true);
  assert.equal(scan.isNonDiagnosticAdapterReply("STOPPED\r>"), true);
  assert.equal(scan.isSilentBusReply("OK\r>"), true);
  assert.equal(scan.isSilentBusReply("?\r>"), true);
}
console.log("post-clear-verification: NO DATA/STOPPED/CAN ERROR/OK/echo/malformed rejected");

// --- Genuine empty DTC list is valid zero-code re-read ---
{
  assert.equal(scan.isValidPostClearModuleRead("7E8 02 43 00\r>"), true);
  assert.equal(scan.isValidPostClearModuleRead("43 00\r>"), true);
  const zero = scan.parseMode03StyleCodes("7E8 02 43 00\r>");
  assert.deepEqual(Array.from(zero.codes), []);
  const verdict = verified.evaluateVerifiedClear({
    moduleLabel: "ECM",
    accepted: true,
    beforeCodes: ["P0300"],
    afterCodes: [],
    reReadOk: true,
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.status, "cleared");
}
console.log("post-clear-verification: genuine zero-code list can verify a clear");

// --- Accept + NO DATA re-read is unverifiable (never success) ---
{
  const nodata = verified.evaluateVerifiedClear({
    moduleLabel: "ECM",
    accepted: true,
    afterCodes: [],
    reReadOk: scan.isValidPostClearModuleRead("NO DATA\r>"),
  });
  assert.equal(nodata.ok, false);
  assert.equal(nodata.status, "unverifiable");
}
console.log("post-clear-verification: accept + NO DATA re-read is unverifiable");

// --- Negative re-read after accept is not success ---
{
  const neg = verified.evaluateVerifiedClear({
    moduleLabel: "BCM",
    accepted: true,
    afterCodes: [],
    reReadOk: false,
    negativeResponse: true,
  });
  assert.equal(neg.ok, false);
  assert.equal(neg.status, "negative");
}
console.log("post-clear-verification: negative post-clear response is not success");

// --- Read taxonomy: codes / zero / unsupported / comm failure / incomplete ---
{
  assert.equal(
    scan.classifyReadOutcome({ codes: ["C0035"], reply: "43 01 30 35", moduleResponded: true }).kind,
    "CODES_PRESENT"
  );
  assert.equal(
    scan.classifyReadOutcome({
      codes: [],
      reply: "43 00",
      moduleResponded: true,
      endOfListSeen: true,
    }).kind,
    "GENUINE_ZERO_CODES"
  );
  assert.equal(
    scan.classifyReadOutcome({ codes: [], reply: "NO DATA", commandSent: true }).kind,
    "UNSUPPORTED_OR_NO_DATA"
  );
  assert.equal(
    scan.classifyReadOutcome({ codes: [], reply: "CAN ERROR", commandSent: true }).kind,
    "COMM_FAILURE"
  );
  assert.equal(
    scan.classifyReadOutcome({ codes: [], reply: "STOPPED", commandSent: true }).kind,
    "COMM_FAILURE"
  );
  assert.equal(
    scan.classifyReadOutcome({ codes: [], reply: "OK", commandSent: true }).kind,
    "COMM_FAILURE"
  );
  assert.equal(
    scan.classifyReadOutcome({ codes: [], reply: "", commandSent: true }).kind,
    "COMM_FAILURE"
  );
  assert.equal(
    scan.classifyReadOutcome({ codes: [], reply: "7E8 03 7F 03 11", commandSent: true }).kind,
    "UNSUPPORTED_OR_NO_DATA"
  );
}
console.log("post-clear-verification: read taxonomy distinguishes outcomes");

// --- One module success must not conceal another failure ---
{
  const summary = verified.summarizeModuleClearResults([
    {
      module: "BCM",
      verdict: verified.evaluateVerifiedClear({
        moduleLabel: "BCM",
        accepted: true,
        afterCodes: [],
        reReadOk: true,
      }),
    },
    {
      module: "ABS / EBCM",
      verdict: verified.evaluateVerifiedClear({
        moduleLabel: "ABS / EBCM",
        accepted: true,
        afterCodes: [],
        reReadOk: false,
      }),
    },
  ]);
  assert.equal(summary.anyCleared, true);
  assert.equal(summary.allCleared, false);
  assert.equal(summary.partial, true);
  assert.equal(summary.failures.length, 1);
  assert.match(summary.summary, /BCM: cleared/);
  assert.match(summary.summary, /ABS \/ EBCM: unverifiable/);
}
console.log("post-clear-verification: per-module summary exposes partial failure");

// --- Attribution: foreign-module accept is not success for target ---
{
  assert.equal(scan.clearAccepted("7E8 01 44\r>", "643"), false);
  assert.equal(scan.clearAccepted("643 01 54\r>", "643"), true);
  assert.equal(scan.clearAccepted("7E8 03 7F 04 22\r>", "7E8"), false);
  assert.equal(verified.attributedClearAccepted(scan, "643 01 54\r>", { response: "641" }), false);
}
console.log("post-clear-verification: clear accepts stay attributed to the target module");

// --- Protocol restore contract after operations / cancel / timeout paths ---
{
  assert.deepEqual(Array.from(scan.RESTORE_HEADER), ["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", "ATSP6"]);
  assert.ok(scan.RESTORE_HEADER.includes("ATSP6"), "negotiated HS-CAN protocol must be re-pinned");
  assert.deepEqual(Array.from(scan.RESTORE_BETWEEN_NODES), ["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF"]);
}
console.log("post-clear-verification: RESTORE_HEADER re-pins ATCAF1 + ATSP6");

// --- Negotiated protocol restore (older vehicles) + taxonomy spoof guard ---
{
  assert.equal(scan.protocolForceCommandFromLabel("ISO 15765-4 (CAN 11/500)"), "ATSP6");
  assert.equal(scan.protocolForceCommandFromLabel("SAE J1850 VPW"), "ATSP2");
  assert.equal(scan.protocolForceCommandFromLabel("ISO 9141-2"), "ATSP3");
  assert.equal(scan.protocolForceCommandFromLabel("ATSP7"), "ATSP7");
  assert.deepEqual(
    Array.from(scan.restoreHeaderCommands("SAE J1850 VPW")),
    ["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", "ATSP2"]
  );
  assert.deepEqual(
    Array.from(scan.restoreHeaderCommands("")),
    ["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", "ATSP6"]
  );
  // Spoofed moduleResponded + adapter OK must NOT become genuine zero.
  assert.equal(
    scan.classifyReadOutcome({ codes: [], reply: "OK", moduleResponded: true, commandSent: true }).kind,
    "COMM_FAILURE"
  );
  assert.equal(
    scan.classifyCommPhase({
      reply: "OK",
      codes: [],
      moduleResponded: true,
      commandSent: true,
      adapterConnected: true,
    }).phase,
    "COMMAND_TRANSMITTED"
  );
}
console.log("post-clear-verification: negotiated restore + OK/moduleResponded taxonomy guard");



// --- Interrupted / disconnect style replies stay non-success ---
{
  const interrupted = ["STOPPED\r>", "CAN ERROR\r>", "UNABLE TO CONNECT\r>", ""];
  for (const reply of interrupted) {
    const outcome = scan.classifyReadOutcome({ codes: [], reply, commandSent: true });
    assert.equal(outcome.ok, false);
    assert.notEqual(outcome.kind, "GENUINE_ZERO_CODES");
    assert.equal(scan.clearAccepted(reply), false);
    assert.equal(scan.isValidPostClearModuleRead(reply), false);
  }
}
console.log("post-clear-verification: interrupted / disconnect replies are failures");

// --- TPMS / CASE remain explicitly identified as unsupported when gated ---
{
  const avail = scan.featureAvailability({
    gates: {
      channel: "testflight-field",
      allow_unverified_vehicle_writes: true,
      allow_case_relearn: false,
    },
    profile: { id: "fixd" },
    vehicleLabel: "2008 GMC Sierra 1500",
  });
  assert.equal(avail.caseRelearn.available, false);
  assert.equal(avail.caseRelearn.gateEnabled, false);
  assert.equal(avail.tpms.elmSensorProgramming, false);
  assert.match(avail.tpms.reason, /cannot program|key-fob|DIC/i);
}
console.log("post-clear-verification: TPMS/CASE unsupported paths stay explicit");

// --- codesFromClearReadReplies ignores adapter OK / STOPPED mixed noise ---
{
  const parsed = verified.codesFromClearReadReplies(scan, [
    "OK\r>",
    "STOPPED\r>",
    "NO DATA\r>",
    "7E8 03 7F 14 11\r>",
    "7E8 04 43 01 33 00\r>",
  ]);
  assert.ok(parsed.codes.length >= 1, "positive Mode 03 frame must contribute at least one code");
  assert.equal(parsed.sawNegative, true);
  assert.equal(parsed.sawValidDtcList, true);
  // Ensure 7F did not invent C3Fxx fake codes
  for (const code of parsed.codes) {
    assert.doesNotMatch(String(code), /^C3F/);
  }
}
console.log("post-clear-verification: mixed replies keep real codes and drop negatives");

// --- Incomplete/timeout scans never present as genuine zero ---
{
  assert.equal(
    scan.classifyReadOutcome({
      codes: [],
      reply: "43 00",
      moduleResponded: true,
      endOfListSeen: true,
      timedOut: true,
    }).kind,
    "INCOMPLETE_SCAN"
  );
  assert.equal(
    scan.classifyReadOutcome({
      codes: [],
      reply: "43 00",
      moduleResponded: true,
      incomplete: true,
    }).kind,
    "INCOMPLETE_SCAN"
  );
  assert.equal(
    scan.classifyReadOutcome({
      codes: ["C0035"],
      reply: "43 01 30 35",
      timedOut: true,
    }).ok,
    false
  );
  assert.equal(
    scan.classifyReadOutcome({
      codes: ["C0035"],
      reply: "43 01 30 35",
      timedOut: true,
    }).kind,
    "INCOMPLETE_SCAN"
  );
}
console.log("post-clear-verification: incomplete/timeout never genuine-zero success");

// --- Skipped clear targets are NOT_ATTEMPTED; bare accept is ACCEPTED_UNVERIFIED ---
{
  const statuses = verified.classifyClearTargetStatuses({
    targets: [
      { request: "241", label: "BCM" },
      { request: "243", label: "ABS / EBCM" },
    ],
    accepts: [{ node: { request: "243", label: "ABS / EBCM" } }],
    attempted: [{ request: "243", label: "ABS / EBCM" }],
    stoppedEarly: true,
  });
  assert.equal(statuses.anyCleared, false);
  assert.equal(statuses.allCleared, false);
  assert.equal(statuses.overallOk, false);
  assert.equal(statuses.notAttemptedCount, 1);
  assert.equal(statuses.acceptedUnverifiedCount, 1);
  assert.equal(statuses.notAttempted[0].status, "NOT_ATTEMPTED");
  assert.equal(statuses.notAttempted[0].ok, false);
  assert.match(statuses.summary, /BCM: NOT_ATTEMPTED/);
  assert.match(statuses.summary, /ABS \/ EBCM: ACCEPTED_UNVERIFIED/);

  const clearedVerdict = verified.evaluateVerifiedClear({
    moduleLabel: "ABS / EBCM",
    accepted: true,
    afterCodes: [],
    reReadOk: true,
  });
  const promoted = verified.classifyClearTargetStatuses({
    targets: [
      { request: "241", label: "BCM" },
      { request: "243", label: "ABS / EBCM" },
    ],
    accepts: [{ node: { request: "243", label: "ABS / EBCM" } }],
    attempted: [{ request: "243", label: "ABS / EBCM" }],
    stoppedEarly: true,
    verdicts: [
      {
        accept: { node: { request: "243", label: "ABS / EBCM" } },
        module: "ABS / EBCM",
        verdict: clearedVerdict,
      },
    ],
  });
  assert.equal(promoted.anyCleared, true);
  assert.equal(promoted.overallOk, false);
  assert.match(promoted.summary, /ABS \/ EBCM: CLEARED/);
  assert.match(promoted.summary, /BCM: NOT_ATTEMPTED/);
}
console.log("post-clear-verification: skipped clear targets are NOT_ATTEMPTED");

console.log("post-clear-verification.test.mjs passed (SYNTHETIC)");
