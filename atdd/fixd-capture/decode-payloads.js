/**
 * Decode FIXD BLE capture payloads: plaintext ELM vs XOR/vendor framing.
 * Does not invent ABS commands — only reports what the capture contains.
 */

import { __test as parseTest } from "./parse-capture.js";

const { bytesToAscii } = parseTest;

const COMMON_XOR_KEYS = Object.freeze([0x26, 0x55, 0xaa, 0x5a, 0xa5, 0xff, 0x12, 0x42]);

const ELM_LINE =
  /^(AT[A-Z0-9]+|[0-9A-F]{2,}|OK|NO DATA|\?|SEARCHING\.\.\.|BUS INIT|UNABLE TO CONNECT|STOPPED|>)$/i;

function xorBytes(bytes, key, passthroughCrPrompt = true) {
  return Array.from(bytes || [], (b) => {
    if (passthroughCrPrompt && (b === 0x0d || b === 0x3e)) return b;
    return (b & 0xff) ^ key;
  });
}

function scoreElmAscii(ascii) {
  const lines = String(ascii || "")
    .replace(/\r/g, "\n")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return 0;
  let hits = 0;
  for (const line of lines) {
    if (ELM_LINE.test(line.replace(/\s+/g, ""))) hits += 2;
    else if (/^[0-9A-F\s>]+$/i.test(line)) hits += 1;
  }
  return hits;
}

function bytesToLatin1(bytes) {
  return Array.from(bytes || [], (b) => String.fromCharCode(b & 0xff)).join("");
}

function bestXorDecode(bytes) {
  const plainText = bytesToLatin1(bytes);
  const plainScore = Math.max(
    scoreElmAscii(plainText),
    scoreElmAscii(bytesToAscii(bytes).replace(/\./g, ""))
  );
  let best = {
    key: null,
    ascii: plainText,
    score: plainScore,
    bytes,
  };

  for (const key of COMMON_XOR_KEYS) {
    for (const passthrough of [true, false]) {
      const decoded = xorBytes(bytes, key, passthrough);
      const text = bytesToLatin1(decoded);
      const score = scoreElmAscii(text) + (passthrough ? 0.05 : 0);
      // Prefer plaintext when it already looks like ELM; require a clear XOR win.
      const margin = best.key == null ? 0.75 : 0;
      if (score > best.score + margin) {
        best = { key, ascii: text, score, bytes: decoded, passthrough };
      }
    }
  }
  return best;
}

function extractCommandCandidates(ascii) {
  const text = String(ascii || "").replace(/\r/g, "\n");
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const commands = [];
  for (const line of lines) {
    const compact = line.replace(/\s+/g, "").replace(/>+$/g, "");
    if (!compact) continue;
    if (/^ELM327/i.test(compact) || /^(OK|STOPPED|SEARCHING)$/i.test(compact)) continue;
    if (/^AT[A-Z0-9]+$/i.test(compact) || /^[0-9A-F]{2,}$/i.test(compact)) {
      commands.push(compact.toUpperCase());
    } else if (/^[A-Z]{2,8}\d*[A-Z0-9]*$/i.test(compact) && compact.length <= 12) {
      // Possible vendor opcodes (e.g. BlueDriver LMI/LMD style).
      commands.push(compact.toUpperCase());
    }
  }
  return commands;
}

function looksLikeBinaryFrame(bytes) {
  const list = Array.from(bytes || []);
  if (!list.length) return false;
  const printable = list.filter((b) => b >= 32 && b <= 126).length;
  return printable / list.length < 0.55;
}

/**
 * Analyze normalized packets from parseCaptureText.
 * Returns a report used by the CLI and by the proprietary transport stub.
 */
export function analyzeFixdCapture(packets) {
  const list = Array.isArray(packets) ? packets : [];
  const writes = list.filter((p) => p.direction === "write");
  const notifies = list.filter((p) => p.direction === "notify");
  const uuids = Array.from(new Set(list.map((p) => p.uuid).filter(Boolean)));

  const decodedPackets = list.map((pkt) => {
    const decoded = bestXorDecode(pkt.bytes || []);
    return {
      ...pkt,
      decodeKey: decoded.key,
      decodedAscii: decoded.ascii,
      decodeScore: decoded.score,
      binaryLikely: looksLikeBinaryFrame(pkt.bytes || []),
      commands: extractCommandCandidates(decoded.ascii),
    };
  });

  const keyVotes = new Map();
  for (const pkt of decodedPackets) {
    if (pkt.decodeKey == null) continue;
    if (pkt.decodeScore < 1) continue;
    keyVotes.set(pkt.decodeKey, (keyVotes.get(pkt.decodeKey) || 0) + 1);
  }
  let xorKey = null;
  let xorVotes = 0;
  for (const [key, votes] of keyVotes) {
    if (votes > xorVotes) {
      xorKey = key;
      xorVotes = votes;
    }
  }

  const allCommands = [];
  const seenCmd = new Set();
  for (const pkt of decodedPackets) {
    for (const cmd of pkt.commands) {
      if (seenCmd.has(cmd)) continue;
      seenCmd.add(cmd);
      allCommands.push(cmd);
    }
  }

  const elmCommands = allCommands.filter(
    (c) => /^AT/i.test(c) || /^(01|03|04|07|0A|09|14|19|41|43|47|49|54)/i.test(c)
  );
  const vendorCommands = allCommands.filter((c) => !elmCommands.includes(c));
  const absHints = allCommands.filter((c) =>
    /241|24C|18DA28F1|7B0|740|14FFFFFF|1902FF|ATSH|ATCRA|ATSP6|ATSP7|ABS|EBCM/i.test(c)
  );

  let dialect = "unknown";
  if (elmCommands.length && xorKey != null) dialect = "xor-elm";
  else if (elmCommands.length && vendorCommands.length === 0) dialect = "plaintext-elm";
  else if (elmCommands.length && vendorCommands.length > 0 && vendorCommands.length <= elmCommands.length) {
    dialect = "plaintext-elm";
  } else if (vendorCommands.length) dialect = "vendor-framed";
  else if (decodedPackets.some((p) => p.binaryLikely)) dialect = "opaque-binary";

  const profile = {
    version: 1,
    source: "fixd-capture-analyze",
    dialect,
    xorKey,
    xorVotes,
    uuids,
    writeCount: writes.length,
    notifyCount: notifies.length,
    elmCommands,
    vendorCommands,
    absRelatedCommands: absHints,
    gattHints: uuids,
    absPathObserved: absHints.length > 0,
    notes: [],
  };

  if (!list.length) {
    profile.notes.push("No ATT payloads parsed. Export nRF CSV, Wireshark JSON, or ATDD JSONL.");
  } else if (!profile.absPathObserved) {
    profile.notes.push(
      "No ABS/EBCM-related commands seen yet. Capture while the official FIXD app reads ABS / clears brake lights on the Sierra."
    );
  } else {
    profile.notes.push(
      "ABS-related traffic present. Review elmCommands/vendorCommands and wire fixd-proprietary-transport.js to replay the write sequence."
    );
  }
  if (dialect === "opaque-binary") {
    profile.notes.push(
      "Payloads look binary/opaque. May need APK/HCI-level framing before ATDD can replay ABS."
    );
  }

  return {
    profile,
    packets: decodedPackets,
    summary: {
      packetCount: list.length,
      dialect,
      xorKey,
      elmCommandCount: elmCommands.length,
      vendorCommandCount: vendorCommands.length,
      absRelatedCommandCount: absHints.length,
      uuidCount: uuids.length,
    },
  };
}

export function buildProprietaryProfileStub(analysis) {
  const profile = analysis?.profile || analyzeFixdCapture([]).profile;
  return {
    id: "fixd-proprietary",
    status: profile.absPathObserved ? "capture-present" : "awaiting-abs-capture",
    dialect: profile.dialect,
    xorKey: profile.xorKey,
    initWrites: profile.vendorCommands.slice(0, 16),
    elmWrites: profile.elmCommands.slice(0, 32),
    absWrites: profile.absRelatedCommands.slice(0, 32),
    gatt: profile.gattHints,
    notes: profile.notes,
  };
}

export const __test = {
  xorBytes,
  scoreElmAscii,
  bestXorDecode,
  extractCommandCandidates,
  looksLikeBinaryFrame,
  COMMON_XOR_KEYS,
};
