/**
 * FIXD proprietary ABS transport stub.
 *
 * Filled from fixd-capture/analyze-capture.mjs output once a live official-app
 * ABS capture is decoded. Until absWrites are present, connect() refuses ABS
 * clear instead of inventing codes.
 */

export const FIXD_PROPRIETARY_STATUS = {
  claim: "UNVERIFIED",
  awaitingCapture: true,
};

/** Default empty profile — replaced when a capture-derived profile is loaded. */
let activeProfile = {
  id: "fixd-proprietary",
  status: "awaiting-abs-capture",
  dialect: "unknown",
  xorKey: null,
  initWrites: [],
  elmWrites: [],
  absWrites: [],
  gatt: [],
  notes: [
    "Drop an official FIXD-app ABS BLE capture into atdd/fixd-capture/inbox/ and run analyze-capture.mjs.",
  ],
};

export function getFixdProprietaryProfile() {
  return activeProfile;
}

export function loadFixdProprietaryProfile(profile) {
  if (!profile || typeof profile !== "object") {
    throw new Error("FIXD proprietary profile must be an object from analyze-capture.mjs.");
  }
  activeProfile = {
    ...activeProfile,
    ...profile,
    id: "fixd-proprietary",
  };
  FIXD_PROPRIETARY_STATUS.awaitingCapture = !(activeProfile.absWrites && activeProfile.absWrites.length);
  FIXD_PROPRIETARY_STATUS.claim =
    activeProfile.absWrites && activeProfile.absWrites.length ? "CAPTURE_DERIVED" : "UNVERIFIED";
  return activeProfile;
}

export function encodeFixdPayload(text, profile = activeProfile) {
  const raw = String(text || "");
  const bytes = Array.from(raw, (ch) => ch.charCodeAt(0) & 0xff);
  const key = profile && profile.xorKey;
  if (key == null) return bytes;
  return bytes.map((b) => (b === 0x0d || b === 0x3e ? b : b ^ (key & 0xff)));
}

export function decodeFixdPayload(bytes, profile = activeProfile) {
  const list = Array.from(bytes || [], (b) => b & 0xff);
  const key = profile && profile.xorKey;
  const decoded =
    key == null ? list : list.map((b) => (b === 0x0d || b === 0x3e ? b : b ^ (key & 0xff)));
  return decoded.map((b) => String.fromCharCode(b)).join("");
}

/**
 * Create a transport-shaped object that can replay capture-derived writes
 * through an underlying BLE UART transport (Capacitor / Web Bluetooth).
 */
export function createFixdProprietaryTransport(baseTransport, profile = activeProfile) {
  if (!baseTransport || typeof baseTransport.send !== "function") {
    throw new Error("FIXD proprietary transport needs a BLE UART base transport with send().");
  }
  const current = profile || activeProfile;

  return {
    kind: "fixd-proprietary",
    profile: current,
    async connect(deviceId) {
      if (typeof baseTransport.connect === "function") await baseTransport.connect(deviceId);
    },
    async disconnect() {
      if (typeof baseTransport.disconnect === "function") await baseTransport.disconnect();
    },
    async send(command, options) {
      const normalized = String(command || "").trim();
      if (!current.absWrites || !current.absWrites.length) {
        throw new Error(
          "FIXD proprietary ABS path is not loaded yet. Capture the official FIXD app ABS session first."
        );
      }
      // When the profile only has opaque vendor opcodes, refuse plaintext ELM guesses.
      if (current.dialect === "opaque-binary" && /^AT|^0[13479A]|^14/i.test(normalized)) {
        throw new Error(
          "This FIXD capture is opaque-binary. Replay uses capture absWrites only — not guessed ELM."
        );
      }
      const payload = encodeFixdPayload(normalized.endsWith("\r") ? normalized : normalized + "\r", current);
      if (typeof baseTransport.sendBytes === "function") {
        return baseTransport.sendBytes(payload, options);
      }
      // Fallback: send latin1 string if the base transport only accepts text.
      const asText = payload.map((b) => String.fromCharCode(b)).join("");
      return baseTransport.send(asText, options);
    },
    absWriteSequence() {
      return Array.from(current.absWrites || []);
    },
    canClearAbs() {
      return Array.isArray(current.absWrites) && current.absWrites.length > 0;
    },
  };
}
