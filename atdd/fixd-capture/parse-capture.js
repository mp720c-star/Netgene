/**
 * Parse FIXD / BLE ATT capture exports into a normalized packet list.
 *
 * Supported inputs:
 * - ATDD JSONL: one JSON object per line with {dir|direction, hex|value, uuid?, ts?}
 * - ATDD JSON array of the same objects
 * - nRF Connect CSV (headers vary; looks for value/hex and write/notification columns)
 * - Wireshark JSON export (packet array with layers.btatt)
 */

function normalizeHex(value) {
  const text = String(value || "")
    .trim()
    .replace(/^0x/i, "")
    .replace(/[^0-9a-fA-F]/g, "");
  if (!text || text.length % 2) return "";
  return text.toUpperCase();
}

function hexToBytes(hex) {
  const clean = normalizeHex(hex);
  const out = [];
  for (let i = 0; i < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
  return out;
}

function bytesToAscii(bytes) {
  return bytes
    .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : "."))
    .join("");
}

function inferDirection(raw) {
  const text = String(raw || "").toLowerCase();
  if (/write|tx|host|central|phone|app|sent|request/.test(text)) return "write";
  if (/notif|indic|rx|peripheral|device|scanner|recv|response/.test(text)) return "notify";
  return "unknown";
}

function packetFromParts({ direction, hex, uuid, ts, source }) {
  const clean = normalizeHex(hex);
  if (!clean) return null;
  const bytes = hexToBytes(clean);
  return {
    direction: direction === "write" || direction === "notify" ? direction : inferDirection(direction),
    hex: clean,
    bytes,
    ascii: bytesToAscii(bytes),
    uuid: uuid ? String(uuid).toLowerCase() : "",
    ts: ts == null ? null : ts,
    source: source || "unknown",
  };
}

function parseJsonish(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    const arr = JSON.parse(trimmed);
    return (arr || []).map((row) =>
      packetFromParts({
        direction: row.dir || row.direction || row.opcode || row.type,
        hex: row.hex || row.value || row.payload || row.data,
        uuid: row.uuid || row.handle || row.characteristic,
        ts: row.ts || row.time || row.timestamp,
        source: "json",
      })
    ).filter(Boolean);
  }
  if (trimmed.startsWith("{") && !trimmed.includes("\n{")) {
    const row = JSON.parse(trimmed);
    const one = packetFromParts({
      direction: row.dir || row.direction || row.opcode || row.type,
      hex: row.hex || row.value || row.payload || row.data,
      uuid: row.uuid || row.handle || row.characteristic,
      ts: row.ts || row.time || row.timestamp,
      source: "json",
    });
    return one ? [one] : [];
  }
  const out = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith("#")) continue;
    try {
      const row = JSON.parse(s);
      const pkt = packetFromParts({
        direction: row.dir || row.direction || row.opcode || row.type,
        hex: row.hex || row.value || row.payload || row.data,
        uuid: row.uuid || row.handle || row.characteristic,
        ts: row.ts || row.time || row.timestamp,
        source: "jsonl",
      });
      if (pkt) out.push(pkt);
    } catch {
      /* skip non-json lines */
    }
  }
  return out;
}

function splitCsvLine(line) {
  const cols = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      cols.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  cols.push(cur);
  return cols;
}

function parseNrfCsv(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const header = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ""));
  const idx = (names) => header.findIndex((h) => names.some((n) => h.includes(n)));
  const valueIdx = idx(["value", "hex", "data", "payload"]);
  const typeIdx = idx(["type", "method", "properties", "operation", "opcode"]);
  const uuidIdx = idx(["uuid", "characteristic", "handle"]);
  const timeIdx = idx(["time", "timestamp"]);
  if (valueIdx < 0) return [];
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const cell = (n) => {
      if (n < 0 || n >= cols.length) return "";
      return String(cols[n] || "").replace(/^"|"$/g, "").trim();
    };
    const pkt = packetFromParts({
      direction: cell(typeIdx),
      hex: cell(valueIdx),
      uuid: cell(uuidIdx),
      ts: cell(timeIdx) || null,
      source: "nrf-csv",
    });
    if (pkt) out.push(pkt);
  }
  return out;
}

function parseWiresharkJson(text) {
  let packets;
  try {
    packets = JSON.parse(String(text || ""));
  } catch {
    return [];
  }
  if (!Array.isArray(packets)) return [];
  const out = [];
  for (const pkt of packets) {
    const layers = pkt._source?.layers || pkt.layers || {};
    const btatt = layers.btatt || {};
    const opcode = String(btatt["btatt.opcode"] || btatt.opcode || "");
    const value =
      btatt["btatt.value"] ||
      btatt.value ||
      (Array.isArray(btatt["btatt.value_raw"]) ? btatt["btatt.value_raw"].join("") : "");
    let direction = "unknown";
    if (/0x12|write/i.test(opcode) || /write/i.test(String(btatt["btatt.opcode_tree"] || ""))) {
      direction = "write";
    } else if (/0x1b|0x1d|notif|indic/i.test(opcode)) {
      direction = "notify";
    }
    const uuid =
      btatt["btatt.handle_tree"]?.["btatt.uuid128"] ||
      btatt["btatt.uuid128"] ||
      btatt["btatt.handle"] ||
      "";
    const one = packetFromParts({
      direction,
      hex: String(value).replace(/:/g, ""),
      uuid,
      ts: layers.frame?.["frame.time_relative"] || null,
      source: "wireshark-json",
    });
    if (one) out.push(one);
  }
  return out;
}

export function parseCaptureText(text, hint) {
  const raw = String(text || "");
  const kind = String(hint || "").toLowerCase();
  if (kind === "json" || kind === "jsonl") return parseJsonish(raw);
  if (kind === "nrf" || kind === "csv") return parseNrfCsv(raw);
  if (kind === "wireshark") return parseWiresharkJson(raw);

  const trimmed = raw.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{") || trimmed.includes("\n{")) {
    const jsonPackets = parseJsonish(raw);
    if (jsonPackets.length) return jsonPackets;
  }
  if (/btatt|frame\.time|_source/.test(raw)) {
    const ws = parseWiresharkJson(raw);
    if (ws.length) return ws;
  }
  if (/,/.test(raw.split(/\r?\n/, 1)[0] || "") && /value|hex|data/i.test(raw.split(/\r?\n/, 1)[0] || "")) {
    const csv = parseNrfCsv(raw);
    if (csv.length) return csv;
  }
  return parseJsonish(raw);
}

export function parseCaptureFile(filePath, fs, hint) {
  const text = fs.readFileSync(filePath, "utf8");
  const lower = String(filePath).toLowerCase();
  let auto = hint;
  if (!auto) {
    if (lower.endsWith(".csv")) auto = "csv";
    else if (lower.endsWith(".jsonl")) auto = "jsonl";
    else if (lower.endsWith(".json")) auto = rawLooksWireshark(text) ? "wireshark" : "json";
  }
  return parseCaptureText(text, auto);
}

function rawLooksWireshark(text) {
  return /"_source"\s*:|"layers"\s*:|"btatt"/.test(String(text || ""));
}

export const __test = {
  normalizeHex,
  hexToBytes,
  bytesToAscii,
  inferDirection,
  packetFromParts,
};
