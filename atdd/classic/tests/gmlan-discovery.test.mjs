// Regression tests for read-only GMLAN module discovery (gmlanModules.js).
// All adapter replies here are SYNTHETIC fixtures shaped per GMW3110 §8.18 and
// ELM327 header-on output. They test the app's logic, not the truck.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const classic = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const context = { window: {} };
context.globalThis = context.window;
runInNewContext(fs.readFileSync(path.join(classic, "gmlanModules.js"), "utf8"), context);
const G = context.window.ATDDGmlan;
const plain = (v) => JSON.parse(JSON.stringify(v));

// ---------- candidates are documented and never marked verified ----------
const byRole = Object.fromEntries(G.GMT900_CANDIDATES.map((n) => [n.role, n]));
assert.equal(byRole.ebcm.request, "243");
assert.equal(byRole.ebcm.usdtResponse, "643");
assert.equal(byRole.ebcm.uudtResponse, "543");
assert.equal(byRole.bcm.request, "241");
assert.equal(byRole.bcm.uudtResponse, "541");
assert.equal(byRole.tcm.request, "7E2");
assert.equal(byRole.ecm.request, "7E0");
assert.ok(G.GMT900_CANDIDATES.every((n) => n.verifiedFor2008Sierra === false), "2010 addresses stay candidates");
assert.ok(G.GMT900_CANDIDATES.every((n) => n.evidence.length > 0), "every address cites evidence");
assert.ok(!G.GMT900_CANDIDATES.some((n) => n.request === "24C"), "24C is the low-speed IPC, never ABS");
assert.ok(G.LOW_SPEED_ONLY_IDS["24C"]);

// ---------- read-only allowlist ----------
for (const ok of ["ATH1", "ATS1", "ATSH243", "ATCRA543", "ATCAF0", "ATCAF1", "ATAR", "ATSH7DF", "0100", "03A98112"]) {
  assert.equal(G.isAllowedDiscoveryCommand(ok), true, ok);
}
for (const bad of ["04", "14FFFFFF", "14", "1003", "1002", "2701", "3B90", "AE04040400000000", "A5", "ATMA", "ATPP"]) {
  assert.equal(G.isAllowedDiscoveryCommand(bad), false, bad);
}

// ---------- header acknowledgement (echo on / off / rejected) ----------
assert.equal(G.headerAcknowledged("OK\r\r>", "ATSH243"), true);
assert.equal(G.headerAcknowledged("ATSH243\rOK\r\r>", "ATSH243"), true, "echo (ATE1/ATD) tolerated");
assert.equal(G.headerAcknowledged("?\r>", "ATSH243"), false);
assert.equal(G.headerAcknowledged("ATSH243\r?\r>", "ATSH243"), false);
assert.equal(G.headerAcknowledged("", "ATSH243"), false, "silence is not an ack");

// ---------- DTC decode + A9 parsing ----------
assert.equal(G.decodeDtc(0x40, 0x35), "C0035");
assert.equal(G.decodeDtc(0x04, 0x55), "P0455");
assert.equal(G.decodeDtc(0xc1, 0x21), "U0121");
const a9 = G.parseA9Reply("543 81 40 35 00 0A\r543 81 C1 21 00 12\r543 81 00 00 00 FF\r\r>", byRole.ebcm);
assert.deepEqual(plain(a9.codes.map((c) => c.code)), ["C0035", "U0121"]);
assert.equal(a9.endMarker, true);
assert.equal(a9.codes[0].current, true);
assert.equal(a9.codes[1].history, true);
const nospace = G.parseA9Reply("543814035000A\r54381000000FF\r>", byRole.ebcm);
assert.deepEqual(plain(nospace.codes.map((c) => c.code)), ["C0035"], "ATS0 output parses");
assert.equal(nospace.endMarker, true);

// ---------- fake ELM327 adapter ----------
// script: { "<header>|<cmd>": reply } ; defaults: AT commands -> OK, reads -> NO DATA.
function fakeAdapter(script = {}, opts = {}) {
  const sent = [];
  let header = "7DF";
  const send = async (cmd) => {
    sent.push({ header, cmd });
    const key = header + "|" + cmd;
    if (key in script) {
      const reply = script[key];
      if (cmd.startsWith("ATSH") && /OK/.test(reply)) header = cmd.slice(4);
      return reply;
    }
    if (cmd in script) return script[cmd];
    if (cmd.startsWith("ATSH")) {
      if (opts.rejectHeaders && opts.rejectHeaders.includes(cmd.slice(4))) return "?\r>";
      header = cmd.slice(4);
      return "OK\r\r>";
    }
    if (cmd.startsWith("AT")) return "OK\r\r>";
    return "NO DATA\r\r>";
  };
  return { send, sent };
}
const fixedNow = () => "2026-12-04T23:00:00.000Z";

// 1) correct identification: each module answers on its own ID
{
  const a = fakeAdapter({
    "7E0|0100": "7E8 06 41 00 BE 3F A8 13\r\r>",
    "7E2|0100": "7EA 06 41 00 80 00 00 01\r\r>",
    "241|03A98112": "541 81 00 00 00 FF\r\r>",
    "243|03A98112": "543 81 40 35 00 0A\r543 81 00 00 00 FF\r\r>"
  });
  const out = await G.discoverModules(a.send, { now: fixedNow });
  const r = Object.fromEntries(out.results.map((x) => [x.role, x]));
  assert.equal(r.ecm.state, G.STATES.CONFIRMED);
  assert.equal(r.tcm.state, G.STATES.CONFIRMED);
  assert.equal(r.bcm.state, G.STATES.CONFIRMED);
  assert.deepEqual(plain(r.bcm.codes), []);
  assert.equal(r.ebcm.state, G.STATES.CONFIRMED);
  assert.deepEqual(plain(r.ebcm.codes), ["C0035"]);
  assert.equal(r.ebcm.confirmedThisSession, true);
  assert.equal(r.ebcm.verifiedFor2008Sierra, false, "a session reply never rewrites the source candidate flag");
  assert.equal(out.headersClean, true);
  // read-only: nothing outside the allowlist was ever sent
  assert.ok(a.sent.every((s) => G.isAllowedDiscoveryCommand(s.cmd)), "only allowlisted commands sent");
  assert.ok(!a.sent.some((s) => /^(04|14|10|27|2E|3B|31|34|36|A5|AE)/.test(s.cmd)), "no clear/session/write");
  assert.equal(a.sent[0].cmd, "ATSP6", "discovery pins HS-GMLAN before ATH1 / physical headers");
  // A9 was sent on the EBCM header with a filter on its UUDT ID and auto-format off
  const idx = a.sent.findIndex((s) => s.header === "243" && s.cmd === "03A98112");
  assert.ok(idx > 0);
  assert.ok(a.sent.slice(0, idx).some((s) => s.cmd === "ATCRA543"));
  assert.ok(a.sent.slice(0, idx).some((s) => s.cmd === "ATCAF0"));
  // raw log has every exchange with expected IDs
  assert.equal(out.rawLog.entries.length, a.sent.length);
  assert.match(out.rawLog.toText(), /EBCM req=243 expect=543 > 03A98112/);
}

// 2) wrong module replies (e.g. BCM frame while probing the EBCM header)
{
  const a = fakeAdapter({ "243|03A98112": "541 81 00 00 00 FF\r\r>", "7E0|0100": "7EA 06 41 00 80 00 00 01\r\r>" });
  const out = await G.discoverModules(a.send, { now: fixedNow });
  const r = Object.fromEntries(out.results.map((x) => [x.role, x]));
  assert.equal(r.ebcm.state, G.STATES.WRONG_MODULE);
  assert.deepEqual(plain(r.ebcm.codes), [], "codes from another ID are never attributed to ABS");
  assert.deepEqual(plain(r.ebcm.foreignIds), ["541"]);
  assert.equal(r.ebcm.confirmedThisSession, false);
  assert.equal(r.ecm.state, G.STATES.WRONG_MODULE, "a TCM reply is not an ECM reply");
}

// 3) stale header: header rejected -> no read on that node; restore fails -> rest skipped
{
  const a = fakeAdapter({ "7DF|ATSH7DF": "?\r>" }, { rejectHeaders: ["7E0"] });
  const out = await G.discoverModules(a.send, { now: fixedNow });
  assert.equal(out.results[0].state, G.STATES.HEADER_NOT_CONFIRMED);
  assert.ok(!a.sent.some((s) => s.cmd === "0100"), "no read sent after an unconfirmed header");
  assert.equal(out.headersClean, false);
  assert.ok(out.results.slice(1).every((r) => r.state === G.STATES.SKIPPED_DIRTY_HEADERS));
  assert.ok(!a.sent.some((s) => s.cmd === "03A98112"), "no A9 sent while headers are dirty");
}

// 4) filter rejected by a limited adapter (FIXD-class firmware that ignores ATCRA)
{
  const a = fakeAdapter({ ATCRA543: "?\r>" });
  const out = await G.discoverModules(a.send, { now: fixedNow });
  const ebcm = out.results.find((r) => r.role === "ebcm");
  assert.equal(ebcm.state, G.STATES.FILTER_REJECTED);
  assert.equal(ebcm.codes.length, 0);
}

// 5) missing response and incomplete list are never "no codes"
{
  const a = fakeAdapter({ "243|03A98112": "543 81 40 35 00 0A\r\r>" }); // no end marker
  const out = await G.discoverModules(a.send, { now: fixedNow });
  const r = Object.fromEntries(out.results.map((x) => [x.role, x]));
  assert.equal(r.ebcm.state, G.STATES.INCOMPLETE);
  assert.equal(r.ebcm.complete, false);
  assert.equal(r.ebcm.confirmedThisSession, false);
  assert.equal(r.bcm.state, G.STATES.NO_RESPONSE, "NO DATA is NO_RESPONSE, not clean");
  assert.equal(r.bcm.confirmedThisSession, false);
}

// 6) negative response and transport errors
{
  const a = fakeAdapter({ "243|03A98112": "643 03 7F A9 31\r\r>" });
  // filter is 543 in real life, but a USDT negative from the node must still be honoured if seen
  const out = await G.discoverModules(a.send, { now: fixedNow });
  const ebcm = out.results.find((r) => r.role === "ebcm");
  assert.equal(ebcm.state, G.STATES.NEGATIVE);
  assert.equal(ebcm.negative.meaning, "requestOutOfRange");
  const broken = await G.discoverModules(async () => {
    throw new Error("BLE write failed");
  }, { now: fixedNow });
  assert.ok(broken.results.every((r) => r.confirmedThisSession === false), "transport errors never confirm a module");
  assert.match(broken.rawLog.toText(), /BLE write failed/);
}


// 7) UUDT filter hides USDT negatives — discovery must retry on USDT ID and report NEGATIVE_RESPONSE
{
  const a = fakeAdapter({});
  const baseSend = a.send;
  const a9ByHeader = Object.create(null);
  a.send = async (cmd) => {
    // Track current header via the same ATSH side-effect as fakeAdapter.
    if (cmd.startsWith("ATSH") && !cmd.includes("7DF")) {
      // let baseSend update header tracking
    }
    const reply = await baseSend(cmd);
    if (cmd === "03A98112") {
      // Infer active header from last ATSH in sent list.
      const lastSh = [...a.sent].reverse().find((s) => s.cmd.startsWith("ATSH"));
      const header = lastSh ? lastSh.cmd.slice(4) : "?";
      a9ByHeader[header] = (a9ByHeader[header] || 0) + 1;
      if (header === "243") {
        // First A9 under ATCRA543 is filtered silence; second under ATCRA643 is USDT negative.
        if (a9ByHeader[header] === 1) return "NO DATA\r\r>";
        return "643 03 7F A9 31\r\r>";
      }
      // Other modules: empty end marker so discovery continues honestly.
      const uudt = header === "241" ? "541" : "543";
      return uudt + " 81 00 00 00 FF\r\r>";
    }
    return reply;
  };
  const out = await G.discoverModules(a.send, { now: fixedNow });
  const ebcm = out.results.find((r) => r.role === "ebcm");
  assert.equal(ebcm.state, G.STATES.NEGATIVE, "USDT negative after UUDT silence must surface");
  assert.equal(ebcm.negative.meaning, "requestOutOfRange");
  assert.ok(a.sent.some((s) => s.cmd === "ATCRA643"), "retry uses USDT receive filter");
  assert.ok((a9ByHeader["243"] || 0) >= 2, "A9 retried after silent UUDT pass");
}

console.log("gmlan-discovery tests passed — synthetic fixtures; hardware NOT_TESTED");
