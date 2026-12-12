/**
 * Repair Sol 2 / Innova VCI wire protocol helpers.
 *
 * Frame layout and read-only command IDs come from public reverse-engineering
 * of Innova's RepairSolutions2 VCI codec (sibling handheld family, e.g. 5310).
 * The 3020RS is the same companion-app family, but every field claim stays
 * experimental until a physical 3020RS probe records matching GATT + replies.
 *
 * Encrypted HHT report blocks are logged as encrypted. This module never
 * invents decoded DTCs, VINs, or clear results from ciphertext.
 */

export const REPAIR_SOL_2_GATT = Object.freeze({
  id: "innova-repair-sol-2",
  service: "0000ffe0-0000-1000-8000-00805f9b34fb",
  notify: "0000ffe4-0000-1000-8000-00805f9b34fb",
  write: "0000ffe9-0000-1000-8000-00805f9b34fb",
});

/** Read-only / listen commands verified on sibling Innova HHT tools. */
export const VCI_CMD = Object.freeze({
  GET_VEHICLE_DATA: 0x01,
  GET_DTCS: 0x3f,
  GET_VIN: 0x40,
  GET_SUPPORTED_PIDS: 0x41,
  GET_VEHICLE_V5_DATA: 0x80,
  GET_STORED_VEHICLES: 0x81,
  REGISTER_NOTIFICATION_QFREE: 0xce,
  GET_TOOL_SETTINGS: 0xe1,
  GET_GUID: 0xe5,
  GET_USB_PRODUCT_ID: 0xe7,
});

/** Bitmask used by RS2 to request vehicle-data push from handheld tools. */
export const VEHICLE_DATA_NOTIFICATION_MASK = Object.freeze([0x00, 0x01, 0x00, 0x00]);

export function bytesToHex(bytes) {
  return Array.from(bytes || [], (b) => Number(b).toString(16).padStart(2, "0")).join(" ");
}

export function encodeVciRequest(commandId, payloadBytes = []) {
  const payload = Uint8Array.from(payloadBytes || []);
  const head = [0xad, commandId & 0xff];
  if (payload.length <= 127) {
    head.push(payload.length & 0xff);
  } else {
    head.push((payload.length & 0xff) | 0x80, (payload.length >> 8) & 0xff);
  }
  const body = new Uint8Array(head.length + payload.length + 1);
  body.set(head, 0);
  body.set(payload, head.length);
  let sum = 0;
  for (let i = 0; i < body.length - 1; i += 1) sum = (sum + body[i]) & 0xff;
  body[body.length - 1] = sum;
  return body;
}

function checksumOk(frame) {
  if (!frame || frame.length < 2) return false;
  let sum = 0;
  for (let i = 0; i < frame.length - 1; i += 1) sum = (sum + frame[i]) & 0xff;
  return sum === frame[frame.length - 1];
}

/**
 * Streaming parser for DA/DD response frames.
 * Response: [header] [response_id] [len_lo] [len_hi] [payload...] [checksum]
 * where total length = payload_len + 5.
 */
export function createVciFrameParser() {
  let buffer = new Uint8Array(0);

  function append(chunk) {
    const next = chunk instanceof Uint8Array ? chunk : Uint8Array.from(chunk || []);
    if (!next.length) return [];
    const merged = new Uint8Array(buffer.length + next.length);
    merged.set(buffer, 0);
    merged.set(next, buffer.length);
    buffer = merged;
    const frames = [];
    while (buffer.length >= 5) {
      let start = -1;
      for (let i = 0; i < buffer.length; i += 1) {
        if (buffer[i] === 0xda || buffer[i] === 0xdd) {
          start = i;
          break;
        }
      }
      if (start < 0) {
        buffer = new Uint8Array(0);
        break;
      }
      if (start > 0) buffer = buffer.slice(start);
      if (buffer.length < 5) break;
      const payloadLen = buffer[2] | (buffer[3] << 8);
      const total = payloadLen + 5;
      if (total < 5 || total > 65540) {
        buffer = buffer.slice(1);
        continue;
      }
      if (buffer.length < total) break;
      const frame = buffer.slice(0, total);
      buffer = buffer.slice(total);
      const header = frame[0];
      const responseId = frame[1];
      const payload = frame.slice(4, total - 1);
      frames.push({
        header,
        kind: header === 0xda ? "data" : "status",
        responseId,
        payload,
        checksumOk: checksumOk(frame),
        raw: frame,
        hex: bytesToHex(frame),
      });
    }
    return frames;
  }

  return {
    push: append,
    reset() {
      buffer = new Uint8Array(0);
    },
    pendingBytes() {
      return buffer.length;
    },
  };
}

export function describeVciFrame(frame) {
  if (!frame) return "(no frame)";
  const kind = frame.kind || "?";
  const id = "0x" + Number(frame.responseId).toString(16).padStart(2, "0");
  const sum = frame.checksumOk ? "checksum-ok" : "checksum-bad";
  const payloadHex = bytesToHex(frame.payload || []);
  const ascii = Array.from(frame.payload || [])
    .map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : "."))
    .join("");
  return kind + " id=" + id + " " + sum + " payload=" + (payloadHex || "(empty)") + (ascii.trim() ? ' ascii="' + ascii + '"' : "");
}

export function matchRepairSol2Gatt(services) {
  const want = REPAIR_SOL_2_GATT;
  const list = services || [];
  for (const svc of list) {
    const su = String(svc.uuid || svc).toLowerCase();
    if (su !== want.service && !su.includes("ffe0")) continue;
    const chars = svc.characteristics || [];
    const notify = chars.find((c) => {
      const u = String(c.uuid || c).toLowerCase();
      return u === want.notify || u.includes("ffe4");
    });
    const write = chars.find((c) => {
      const u = String(c.uuid || c).toLowerCase();
      return u === want.write || u.includes("ffe9");
    });
    if (notify && write) {
      return {
        service: want.service,
        notify: want.notify,
        write: want.write,
        found: true,
      };
    }
  }
  return { found: false, service: want.service, notify: want.notify, write: want.write };
}

/** Build the standard read-only probe sequence for a first link. */
export function repairSol2ProbeRequests() {
  return [
    { name: "GET_USB_PRODUCT_ID", bytes: encodeVciRequest(VCI_CMD.GET_USB_PRODUCT_ID) },
    { name: "GET_GUID", bytes: encodeVciRequest(VCI_CMD.GET_GUID) },
    { name: "GET_TOOL_SETTINGS", bytes: encodeVciRequest(VCI_CMD.GET_TOOL_SETTINGS) },
    {
      name: "REGISTER_NOTIFICATION_QFREE",
      bytes: encodeVciRequest(VCI_CMD.REGISTER_NOTIFICATION_QFREE, VEHICLE_DATA_NOTIFICATION_MASK),
    },
  ];
}
