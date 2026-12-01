import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCaptureText, parseCaptureFile } from "../parse-capture.js";
import { analyzeFixdCapture, buildProprietaryProfileStub, __test } from "../decode-payloads.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

{
  const packets = parseCaptureFile(path.join(root, "fixtures/plaintext-elm.jsonl"), fs, "jsonl");
  assert.equal(packets.length, 6);
  assert.equal(packets[0].direction, "write");
  assert.equal(packets[0].ascii.startsWith("ATZ"), true);
  const analysis = analyzeFixdCapture(packets);
  assert.equal(analysis.summary.dialect, "plaintext-elm");
  assert.ok(analysis.profile.elmCommands.includes("ATZ"));
  assert.ok(analysis.profile.elmCommands.includes("03"));
  assert.equal(analysis.profile.absPathObserved, false);
  console.log("fixd-capture: plaintext ELM fixture parsed");
}

{
  const packets = parseCaptureFile(path.join(root, "fixtures/xor-abs-session.jsonl"), fs, "jsonl");
  assert.equal(packets.length, 5);
  const analysis = analyzeFixdCapture(packets);
  assert.equal(analysis.summary.xorKey, 0x26);
  assert.ok(["xor-elm", "vendor-framed"].includes(analysis.summary.dialect));
  assert.ok(analysis.profile.absPathObserved, "ATSH241 / 14FFFFFF should mark ABS path");
  assert.ok(analysis.profile.absRelatedCommands.some((c) => /ATSH241|14FFFFFF/.test(c)));
  const stub = buildProprietaryProfileStub(analysis);
  assert.equal(stub.status, "capture-present");
  assert.ok(stub.absWrites.length >= 1);
  console.log("fixd-capture: XOR ABS session fixture decoded (key 0x26)");
}

{
  const csv = [
    "Time,Type,Value,UUID",
    '1,Write Request,"41 54 5A 0D",0000fff2-0000-1000-8000-00805f9b34fb',
    '2,Notification,"4F 4B 0D 3E",0000fff1-0000-1000-8000-00805f9b34fb',
  ].join("\n");
  const packets = parseCaptureText(csv, "csv");
  assert.equal(packets.length, 2);
  assert.equal(packets[0].direction, "write");
  assert.equal(packets[1].direction, "notify");
  console.log("fixd-capture: nRF-style CSV parsed");
}

{
  const encoded = __test.xorBytes(Buffer.from("ATSP6\r", "utf8"), 0x26, true);
  const decoded = __test.bestXorDecode(encoded);
  assert.equal(decoded.key, 0x26);
  assert.match(decoded.ascii, /ATSP6/);
  console.log("fixd-capture: XOR helper round-trip");
}

console.log("fixd-capture/tests/analyze-capture.test.mjs passed");
