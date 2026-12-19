// GMLAN EBCM/BCM read ($A9) and clear ($04) — regression for the 2026-12-05
// field log (2008 Sierra 1500 + FIXD). Adapter replies are SYNTHETIC, shaped on
// what that log showed: 241/243 answer on 641/643, short ($A9 4-byte) frames
// got silence, and with ATCAF0 the old flow sent "04"/"14FFFFFF" with no PCI.
// Hardware NOT_TESTED.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const atdd = path.resolve(classic, "..");
const context = { window: {} };
context.globalThis = context.window;
runInNewContext(fs.readFileSync(path.join(classic, "gmlanModules.js"), "utf8"), context);
runInNewContext(fs.readFileSync(path.join(classic, "obdVehicleScan.js"), "utf8"), context);
const G = context.window.ATDDGmlan;
const S = context.window.ATDDVehicleScan;
const plain = (v) => JSON.parse(JSON.stringify(v));
const ebcm = G.candidateFor("ebcm");
const bcm = G.candidateFor("bcm");

// ---------- shared scan config no longer breaks ISO-TP framing ----------
for (const list of [S.FIXD_EBCM_SETUP, S.CHASSIS_EBCM_SETUP]) {
  assert.ok(!plain(list).includes("ATCAF0"), "global EBCM setup must keep CAN auto-format on");
  assert.ok(plain(list).includes("ATCAF1"));
}
for (const list of [S.FIXD_EBCM_PROTOCOLS, S.CHASSIS_EBCM_PROTOCOLS]) {
  assert.ok(!plain(list).some((p) => p.command === "ATSP0"), "no auto-search with a physical ABS header");
}
const sp6 = plain(S.ebcmNodesFor({ command: "ATSP6", bus: "can" }));
const sp7 = plain(S.ebcmNodesFor({ command: "ATSP7", bus: "can" }));
assert.ok(sp6.length && sp6.every((n) => n.request.length === 3), "ATSP6 → 11-bit IDs only");
assert.ok(sp6.some((n) => n.request === "243"), "EBCM 243 probed under ATSP6");
assert.ok(sp7.length && sp7.every((n) => n.request.length === 8), "ATSP7 → 29-bit IDs only");

assert.equal(G.isGmlanA9Node({ request: "243" }), true);
assert.equal(G.isGmlanA9Node({ request: "241" }), true);
assert.equal(G.isGmlanA9Node({ request: "7E0" }), false);
assert.equal(G.isGmlanA9Node({ request: "18DA28F1" }), false);

// ---------- frames ----------
assert.equal(G.A9_REQUEST_PADDED, "03A98112AAAAAAAA");
assert.equal(G.CLEAR_REQUEST_PADDED, "0104AAAAAAAAAAAA");
assert.equal(G.isAllowedDiscoveryCommand("03A98112AAAAAAAA"), true);
assert.equal(G.isAllowedDiscoveryCommand("0104AAAAAAAAAAAA"), false, "read path can never send a clear");
assert.equal(G.isAllowedClearCommand("0104AAAAAAAAAAAA"), true);
assert.equal(G.isAllowedClearCommand("14FFFFFF"), false, "UDS $14 is not a GMLAN service");

const guard = await import(path.join(atdd, "web/js/obd-command-guard.js"));
assert.equal(guard.assertAllowedObdCommand("03A98112AAAAAAAA"), "03A98112AAAAAAAA");
assert.equal(guard.assertAllowedObdCommand("0104AAAAAAAAAAAA"), "0104AAAAAAAAAAAA");
const iosGuard = await import(path.join(atdd, "ios/www/tools/js/obd-command-guard.js"));
assert.equal(iosGuard.assertAllowedObdCommand("03A98112AAAAAAAA"), "03A98112AAAAAAAA");
assert.equal(iosGuard.assertAllowedObdCommand("0104AAAAAAAAAAAA"), "0104AAAAAAAAAAAA");

// ---------- fake truck: modules only honour DLC-8 frames (what the field log suggests) ----------
function fakeTruck(opts = {}) {
  const sent = [];
  let header = "7DF";
  let filter = null;
  let caf = 1;
  let ebcmCodes = opts.ebcmCodes || ["81 40 35 00 0A", "81 45 61 71 AF"]; // C0035, C0561-71
  const reply = (id, bytes) => (filter === null || filter === id ? id + " " + bytes + "\r" : "");
  const send = async (cmd) => {
    sent.push({ header, filter, caf, cmd });
    if (cmd.startsWith("ATSH")) { header = cmd.slice(4); return "OK\r\r>"; }
    if (cmd.startsWith("ATCRA")) { filter = cmd.slice(5) || null; return "OK\r\r>"; }
    if (cmd === "ATAR") { filter = null; return "OK\r\r>"; }
    if (cmd === "ATCAF0") { caf = 0; return "OK\r\r>"; }
    if (cmd === "ATCAF1") { caf = 1; return "OK\r\r>"; }
    if (cmd.startsWith("AT")) return "OK\r\r>";
    const node = header === "243" ? ebcm : header === "241" ? bcm : null;
    if (!node || caf !== 0) return "NO DATA\r\r>";
    if (cmd.length < 16 && !opts.acceptShortFrames) return "NO DATA\r\r>"; // DLC < 8 ignored
    if (cmd.startsWith("03A981")) {
      const codes = node === ebcm ? ebcmCodes : [];
      const out = codes.map((c) => reply(node.uudtResponse, c)).join("") + reply(node.uudtResponse, "81 00 00 00 FF");
      return (out || "NO DATA\r") + "\r>";
    }
    if (cmd.startsWith("0104")) {
      if (opts.clearNegative) return (reply(node.usdtResponse, "03 7F 04 " + opts.clearNegative) || "NO DATA\r") + "\r>";
      if (opts.foreignAccept) return (reply("641", "01 44 AA AA AA AA AA AA") || "NO DATA\r") + "\r>";
      if (!opts.codesSurviveClear && node === ebcm) ebcmCodes = [];
      return (reply(node.usdtResponse, "01 44 AA AA AA AA AA AA") || "NO DATA\r") + "\r>";
    }
    return "NO DATA\r\r>";
  };
  return { send, sent };
}
const now = () => "2026-12-05T22:00:00.000Z";

// 1) read: short frame silent (field log), padded frame returns the list
{
  const t = fakeTruck();
  const r = await G.readModule(t.send, { request: "243" }, { now });
  assert.equal(r.state, G.STATES.CONFIRMED);
  assert.equal(r.present, true);
  assert.equal(r.complete, true);
  assert.deepEqual(plain(r.codes.map((c) => c.code)), ["C0035", "C0561"]);
  assert.equal(r.codes[1].failureType, 0x71);
  assert.equal(r.requestUsed, "03A98112AAAAAAAA");
  assert.equal(t.sent[0].cmd, "ATSP6", "HS-GMLAN pinned before the physical header");
  const a9 = t.sent.find((s) => s.cmd === "03A98112AAAAAAAA");
  assert.equal(a9.caf, 0, "raw frame sent with auto-format off");
  assert.equal(a9.header, "243");
  assert.ok(t.sent.every((s) => G.isAllowedDiscoveryCommand(s.cmd)), "read path stays read-only");
  assert.equal(t.sent.at(-1).cmd, "ATSH7DF");
  assert.equal(r.headersClean, true);
  assert.match(r.rawLog.toText(), /03A98112AAAAAAAA/);
}

// 2) read still works for modules that accept short frames (unchanged first try)
{
  const t = fakeTruck({ acceptShortFrames: true });
  const r = await G.readModule(t.send, { request: "243" }, { now });
  assert.equal(r.requestUsed, "03A98112");
  assert.ok(!t.sent.some((s) => s.cmd === "03A98112AAAAAAAA"), "no extra padded request when the short one answered");
}

// 3) clear: $44 on 643 → accepted, then $A9 re-read proves the list is empty
{
  const t = fakeTruck();
  const res = await G.clearModule(t.send, { request: "243" }, { now });
  assert.deepEqual(plain(res.before.codes.map((c) => c.code)), ["C0035", "C0561"]);
  assert.equal(res.accepted, true);
  assert.equal(res.requestUsed, "0104AAAAAAAAAAAA");
  assert.equal(res.after.complete, true);
  assert.deepEqual(plain(res.after.codes), []);
  assert.equal(res.verifiedClear, true);
  const clr = t.sent.find((s) => s.cmd === "0104AAAAAAAAAAAA");
  assert.equal(clr.caf, 0);
  assert.equal(clr.filter, "643", "accept is read on the EBCM's own USDT ID");
  assert.ok(t.sent.every((s) => G.isAllowedClearCommand(s.cmd)));
  assert.ok(!t.sent.some((s) => /^(14|04$|3E00|03$|07$)/.test(s.cmd)), "no UDS $14, no unframed bytes");
}

// 4) clear accepted but an active fault comes straight back → not verified
{
  const t = fakeTruck({ codesSurviveClear: true });
  const res = await G.clearModule(t.send, { request: "243" }, { now });
  assert.equal(res.accepted, true);
  assert.equal(res.verifiedClear, false);
  assert.deepEqual(plain(res.after.codes.map((c) => c.code)), ["C0035", "C0561"]);
}

// 5) module refuses (engine running / moving) → negative, never accepted
{
  const t = fakeTruck({ clearNegative: "22" });
  const res = await G.clearModule(t.send, { request: "243" }, { now });
  assert.equal(res.accepted, false);
  assert.equal(res.negative.meaning, "conditionsNotCorrect");
  assert.equal(res.after, null);
}

// 6) a $44 from another module is not the EBCM's accept
{
  const t = fakeTruck({ foreignAccept: true });
  const res = await G.clearModule(t.send, { request: "243" }, { now });
  assert.equal(res.accepted, false);
}

// 7) clear refuses anything but BCM / EBCM
await assert.rejects(() => G.clearModule(fakeTruck().send, { request: "7E0", role: "ecm" }), /limited to the BCM \/ EBCM/);

// 8) discovery marks a node that only sent a 7F on its own ID as present (clear allowed), not confirmed
{
  const sendNeg = async (cmd) => (cmd.startsWith("03A981") ? "643 03 7F A9 12\r\r>" : cmd.startsWith("AT") ? "OK\r\r>" : "NO DATA\r\r>");
  const out = await G.discoverModules(sendNeg, { now, nodes: [ebcm] });
  assert.equal(out.results[0].state, G.STATES.NEGATIVE);
  assert.equal(out.results[0].confirmedThisSession, false);
  assert.equal(out.results[0].presentThisSession, true);
}

// 9) discovery now falls back to the padded frame (field log: short frame silent)
{
  const t = fakeTruck();
  const out = await G.discoverModules(t.send, { now, nodes: [bcm, ebcm] });
  const r = Object.fromEntries(out.results.map((x) => [x.role, x]));
  assert.equal(r.bcm.state, G.STATES.CONFIRMED);
  assert.equal(r.ebcm.state, G.STATES.CONFIRMED);
  assert.deepEqual(plain(r.ebcm.codes), ["C0035", "C0561"]);
  assert.equal(r.ebcm.requestUsed, "03A98112AAAAAAAA");
  assert.equal(t.sent[0].cmd, "ATSP6", "discovery pins HS-GMLAN before physical headers");
}

// 9b) bus-search failure aborts remaining $A9 frame-shape retries
{
  let a9 = 0;
  const send = async (cmd) => {
    if (cmd.startsWith("03A981")) {
      a9 += 1;
      return "SEARCHING...\rUNABLE TO CONNECT\r\r>";
    }
    return "OK\r\r>";
  };
  const out = await G.discoverModules(send, { now, nodes: [ebcm] });
  assert.equal(out.results[0].state, G.STATES.NO_RESPONSE);
  assert.equal(a9, 1, "do not burn 4× retries under UNABLE TO CONNECT");
  assert.equal(G.isBusSearchFailure("UNABLE TO CONNECT"), true);
}

// 10) iPhone build routes GMLAN nodes through these helpers and records engine codes in the report
{
  const src = fs.readFileSync(path.join(atdd, "ios/www/scanner/iphone-scanner.js"), "utf8");
  assert.match(src, /g\.clearModule\(/, "Clear ABS uses GMLAN $04 helper");
  assert.match(src, /g\.readModule\(/, "Probe ABS uses GMLAN $A9 helper");
  assert.match(src, /gmlan\.isGmlanA9Node\(node\)/, "verified-clear A9 path gated on GMLAN nodes only");
  assert.match(src, /Never leave ATCAF0 sticky/, "verified-clear restores ATCAF1 after A9");
  assert.match(src, /recordEngineCodesIntoSession\(mergeUnique\(beforeStored/, "Clear ECM writes codes before into the report");
  const clearEcm = src.slice(src.indexOf("async function clearEcm()"), src.indexOf("async function clearEcm()") + 1800);
  assert.equal((clearEcm.match(/CLEAR_EMISSIONS/g) || []).length, 1, "Clear ECM sends Mode 04 once");
  assert.match(clearEcm, /Not sending 04 again/, "Clear ECM does not auto-resend Mode 04");
  assert.match(src, /recordEngineCodesIntoSession\(codes\)/, "Read codes writes codes into the report");
  assert.ok(!/ATCAF0"\s*\]/.test(src) && !/ATCAF0", "ATSTFF"/.test(src), "iPhone EBCM fallbacks must not force ATCAF0");
  assert.deepEqual(
    plain(S.RESTORE_HEADER),
    ["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", "ATSP6"],
    "RESTORE_HEADER must re-pin ATSP6 after ATSP0 bus-search sticky state"
  );
  assert.deepEqual(
    plain(S.RESTORE_BETWEEN_NODES),
    ["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF"],
    "RESTORE_BETWEEN_NODES must keep ATCAF1 between physical nodes"
  );
  const classicBt = fs.readFileSync(path.join(classic, "bluetooth.js"), "utf8");
  assert.match(classicBt, /async function readCodesLive[\s\S]*?await resetFunctionalAddressing\(scan\)/, "classic Code scan ATZ-resets before Mode 03");
  assert.match(classicBt, /verifyAcceptedClearsLive/, "classic Clear paths require verified re-read");
  assert.match(classicBt, /UNSUPPORTED_OR_NO_DATA/, "classic moduleState maps UNSUPPORTED_OR_NO_DATA");
  for (const f of ["obdVehicleScan.js", "gmlanModules.js", "bluetooth.js"]) {
    assert.equal(
      fs.readFileSync(path.join(atdd, "ios/www", f), "utf8"),
      fs.readFileSync(path.join(classic, f), "utf8"),
      f + " iOS copy matches classic"
    );
  }
}

console.log("gmlan-read-clear tests passed — synthetic fixtures from the 2026-12-05 field log; hardware NOT_TESTED");
