import { assembleIsoTp, decodeDtcPair } from "../tools/js/obd-protocol-v3-frame-aware.js";

function bytes(text) {
  const hex = text.replace(/\s/g, "");
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) throw new Error("Invalid bytes in the vehicle reply.");
  return hex.match(/../g).map((pair) => Number.parseInt(pair, 16));
}

const MODE_REPLY = { "03": 0x43, "07": 0x47, "0A": 0x4A };

function expectedReplyByte(mode) {
  if (mode == null || mode === "") return null;
  const key = String(mode).trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(MODE_REPLY, key)) {
    throw new Error("Unknown stored-code mode.");
  }
  return MODE_REPLY[key];
}

function replyMatchesMode(payload, expected) {
  if (expected == null) return true;
  return payload.length > 0 && payload[0] === expected;
}

// A SEARCHING reply can end before every declared byte arrives. Decode the
// complete code pairs that are present. Do not invent the missing ones, and
// do not fail the scan.
function readPartialPayload(payload, codes, expected) {
  if (!payload.length) return;
  if (!replyMatchesMode(payload, expected)) {
    throw new Error("The vehicle reply does not match the requested code mode.");
  }
  if (payload[0] !== 0x43 && payload[0] !== 0x47 && payload[0] !== 0x4A) return;
  const data = payload.slice(1);
  if (!data.length) return;
  let body = data;
  let limit = Math.floor(data.length / 2);
  if (data.length % 2 === 1) {
    limit = Math.min(data[0], Math.floor((data.length - 1) / 2));
    body = data.slice(1);
  }
  for (let i = 0; i < limit; i++) {
    const code = decodeDtcPair(body[i * 2], body[i * 2 + 1]);
    if (code) codes.add(code);
  }
}

function readPayload(payload, codes, expected) {
  if (payload[0] === 0x7f) throw new Error("The vehicle rejected the stored-code request.");
  // 0x43 = Mode 03 stored, 0x47 = Mode 07 pending, 0x4A = Mode 0A permanent.
  if (!replyMatchesMode(payload, expected)) {
    throw new Error("The vehicle reply does not match the requested code mode.");
  }
  if ((payload[0] !== 0x43 && payload[0] !== 0x47 && payload[0] !== 0x4A) || payload.length < 2) {
    throw new Error("Missing a complete stored-code response.");
  }
  let data = payload.slice(1);
  const counted = data.length % 2 === 1;
  if (counted) {
    const count = data.shift();
    const length = count * 2;
    if (data.length < length || data.slice(length).some((b) => b !== 0)) {
      throw new Error("The vehicle's code count does not match its reply.");
    }
    data = data.slice(0, length);
  }
  let padding = false;
  for (let i = 0; i < data.length; i += 2) {
    const code = decodeDtcPair(data[i], data[i + 1]);
    if (!code) {
      if (counted) throw new Error("The vehicle's reply is missing a reported code.");
      padding = true;
    } else {
      if (padding) throw new Error("Unexpected data after the end of the code list.");
      codes.add(code);
    }
  }
}

// With headers off, ELM may return plain 43 payloads or a byte count and numbered
// rows. Some adapters retain CAN headers. Finish every ECU before reporting a result.
export function storedCodes(reply, mode) {
  const expected = expectedReplyByte(mode);
  const response = String(reply).trim().toUpperCase();
  if (!/^[^>]*>$/.test(response)) throw new Error("The scanner reply is incomplete.");
  const lines = response.slice(0, -1).split(/[\r\n]+/)
    .map((line) => line.trim().replace(/^SEARCHING\.{3}\s*/, ""))
    .filter((line) => line && line !== "03" && line !== "07" && line !== "0A");
  if (lines.length === 0) throw new Error("The vehicle did not reply.");
  const codes = new Set();
  const framed = new Map();
  let messages = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^[0-9A-F]{3}$/.test(line)) {
      const length = Number.parseInt(line, 16);
      const data = [];
      let row = 0;
      while (i + 1 < lines.length && /^[0-9A-F]:/.test(lines[i + 1])) {
        const [label, values] = lines[++i].split(":");
        if (Number.parseInt(label, 16) !== (row++ % 16)) throw new Error("A scanner response row is missing.");
        data.push(...bytes(values));
      }
      // ELM's three-digit count is the payload size. Later rows may pad with
      // zeros. A short row list after SEARCHING still holds the codes that arrived.
      if (!row) throw new Error("Incomplete multiline vehicle response.");
      if (data.length < length) readPartialPayload(data, codes, expected);
      else readPayload(data.slice(0, length), codes, expected);
      messages++;
      continue;
    }
    const can = line.match(/^([0-9A-F]{3}|[0-9A-F]{8})\s+(.+)$/);
    if (can) {
      const frames = framed.get(can[1]) || [];
      frames.push(bytes(can[2]));
      framed.set(can[1], frames);
    } else {
      if (!/^[0-9A-F\s]+$/.test(line)) throw new Error("Scanner reported " + line.slice(0, 100) + ".");
      readPayload(bytes(line), codes, expected);
      messages++;
    }
  }
  for (const frames of framed.values()) {
    if (frames[0][0] < 0x10 && frames.length !== 1) throw new Error("Unexpected extra vehicle frames.");
    const result = assembleIsoTp(frames);
    if (!result.ok) throw new Error("Incomplete vehicle frames (" + result.reason + ").");
    readPayload(result.payload, codes, expected);
    messages++;
  }
  if (!messages) throw new Error("The vehicle did not return stored-code data.");
  return [...codes];
}
