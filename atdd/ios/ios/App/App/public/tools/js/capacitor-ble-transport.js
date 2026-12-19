/**
 * Capacitor BLE transport for native iPhone/Android DUMMY DIAGNOSTICS.
 * Uses @capacitor-community/bluetooth-le when running inside the Capacitor shell.
 * Targets all compatible BLE OBD / ELM327-class adapters (not FIXD-only).
 * Brand protocol claims remain UNVERIFIED until field evidence exists.
 */

import { CANDIDATE_GATT_PROFILES } from "./fixd-protocol-probe.js";
import { classifyAdapterName, pickCharacteristics } from "./web-bluetooth-transport.js";
import { assertAllowedObdCommand } from "./obd-command-guard.js";
import { reassembleElmReply } from "./elm-reply.js";
import {
  REPAIR_SOL_2_GATT,
  createVciFrameParser,
  matchRepairSol2Gatt,
} from "./repair-sol-2-vci.js";

function getCapacitor() {
  return typeof window !== "undefined" ? window.Capacitor : null;
}

/**
 * The native BluetoothLe plugin is linked in the iOS/Android shell, but Capacitor
 * does not put it on `Capacitor.Plugins` until JS calls `registerPlugin`.
 * Looking only at `Plugins.BluetoothLe` made the installed app treat itself as a
 * web page and disable Connect Scanner.
 */
export function resolveNativeBlePlugin(cap, { register = true } = {}) {
  if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return null;
  if (cap.Plugins && cap.Plugins.BluetoothLe) return cap.Plugins.BluetoothLe;
  if (cap.Plugins && cap.Plugins.BleClient) return cap.Plugins.BleClient;
  // Do not register during cold launch probes — early registerPlugin has killed TestFlight boots.
  if (register && typeof cap.registerPlugin === "function") return cap.registerPlugin("BluetoothLe");
  return null;
}

export function capacitorBleAvailable() {
  // Availability check must stay side-effect free so app open cannot crash the process.
  return resolveNativeBlePlugin(getCapacitor(), { register: false }) != null
    || Boolean(getCapacitor() && typeof getCapacitor().isNativePlatform === "function" && getCapacitor().isNativePlatform());
}

function plugin() {
  const ble = resolveNativeBlePlugin(getCapacitor());
  if (!ble) {
    throw new Error(
      "Capacitor BluetoothLe plugin missing. Rebuild the native app with @capacitor-community/bluetooth-le.",
    );
  }
  return ble;
}

const BLE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Native iOS builds CBUUID(string:) and crashes the process on a bad UUID.
 * Reject here so the Connect screen can show the error.
 */
export function assertBleUuid(uuid, label) {
  const s = String(uuid || "").trim().toLowerCase();
  if (!BLE_UUID_RE.test(s)) {
    throw new Error(`${label || "UUID"} is not a 128-bit Bluetooth UUID.`);
  }
  return s;
}

/** Bluetooth-base UUIDs are shortened by CBUUID.uuidString, which the plugin uses in event names. */
export function shortBluetoothUuid(uuid) {
  const full = assertBleUuid(uuid, "UUID");
  const alias16 = full.match(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/);
  if (alias16) return alias16[1];
  const alias32 = full.match(/^([0-9a-f]{8})-0000-1000-8000-00805f9b34fb$/);
  if (alias32 && !alias32[1].startsWith("0000")) return alias32[1];
  return full;
}

export function notificationEventKeys(deviceId, service, characteristic) {
  const svc = assertBleUuid(service, "Service");
  const chr = assertBleUuid(characteristic, "Characteristic");
  const id = String(deviceId || "");
  const keys = [`notification|${id}|${svc}|${chr}`];
  const shortSvc = shortBluetoothUuid(svc);
  const shortChr = shortBluetoothUuid(chr);
  if (shortSvc !== svc || shortChr !== chr) {
    keys.push(`notification|${id}|${shortSvc}|${shortChr}`);
  }
  return keys;
}

/**
 * @capacitor-community/bluetooth-le native write parses a space-separated hex
 * string and force-unwraps each byte. Base64 (or any non-hex token) crashes iOS.
 */
export function textToBleHex(text) {
  const bytes = new TextEncoder().encode(String(text));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
}

/**
 * True when `value` is space-separated or contiguous hex from the BLE plugin.
 * @capacitor-community/bluetooth-le 6.1.0 writes use spaced hex ("41 54 5a 0d").
 * Native iOS notifications/reads use Data.toHexString(), which is contiguous
 * with no spaces ("41545a0d"). See Conversion.swift in 6.1.0 and BleClient.convertValue().
 */
export function isBleHexString(value) {
  const s = String(value || "").trim();
  if (!s) return false;
  if (/^(?:[0-9a-fA-F]{2})+$/.test(s)) return true;
  if (/^[0-9a-fA-F]{1,2}$/.test(s)) return true;
  if (/^(?:[0-9a-fA-F]{1,2})(?:\s+[0-9a-fA-F]{1,2})+$/.test(s)) return true;
  return false;
}

export function bleHexToBytes(hex) {
  const s = String(hex || "").trim();
  if (!isBleHexString(s)) {
    throw new Error("Adapter payload was not BLE hex.");
  }
  const compact = s.replace(/\s+/g, "");
  const even = compact.length % 2 === 0 ? compact : "0" + compact;
  const bytes = [];
  for (let i = 0; i < even.length; i += 2) {
    bytes.push(parseInt(even.slice(i, i + 2), 16));
  }
  return Uint8Array.from(bytes);
}

export function bleHexToText(hex) {
  return new TextDecoder().decode(bleHexToBytes(hex));
}

export function bytesToBleHex(bytes) {
  return Array.from(bytes || [], (b) => b.toString(16).padStart(2, "0")).join(" ");
}

export function formatBlePayloadDiagnostic(bytes, text) {
  const hex = bytes && bytes.length ? bytesToBleHex(bytes) : "(empty)";
  const ascii = String(text ?? "").replace(/[^\x20-\x7e\r\n\t]/g, ".");
  return "Raw adapter payload (hex): " + hex + "\nRaw adapter payload (ASCII): " + JSON.stringify(ascii);
}

function previewUnknownPayload(value) {
  if (typeof value === "string") {
    return "Received string (" + value.length + " chars): " + JSON.stringify(value.slice(0, 240));
  }
  const type = value === null ? "null" : typeof value;
  return "Received " + type + ".";
}

/**
 * Decode a notification or read value from the raw Capacitor BluetoothLe plugin
 * (not BleClient). 6.1.0 iOS delivers a contiguous hex string; the JS API of
 * BleClient would have converted that to a DataView. Arrays, DataViews, and
 * already-decoded ASCII ELM text are also accepted. Never invents bytes.
 */
export function decodeBleNotification(value) {
  if (value == null) {
    throw new Error("Adapter payload was empty. " + previewUnknownPayload(value));
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (isBleHexString(trimmed)) {
      const bytes = bleHexToBytes(trimmed);
      return { bytes, text: new TextDecoder().decode(bytes), encoding: "ble-hex" };
    }
    // Defensive: some wrappers may already surface ASCII ELM text.
    if (/[>]|SEARCHING|NO DATA|UNABLE TO CONNECT|BUS INIT/.test(value) && /[^0-9a-fA-F\s]/.test(value)) {
      const bytes = new TextEncoder().encode(value);
      return { bytes, text: value, encoding: "ascii" };
    }
    throw new Error("Adapter payload was not BLE hex. " + previewUnknownPayload(value));
  }
  let bytes = null;
  if (value instanceof ArrayBuffer) {
    bytes = new Uint8Array(value);
  } else if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(value)) {
    bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  } else if (value && value.buffer instanceof ArrayBuffer) {
    bytes = new Uint8Array(value.buffer, value.byteOffset || 0, value.byteLength || value.buffer.byteLength);
  } else if (Array.isArray(value) && value.every((n) => Number.isInteger(n))) {
    bytes = Uint8Array.from(value);
  } else if (value && typeof value.value === "string") {
    return decodeBleNotification(value.value);
  }
  if (!bytes) {
    throw new Error("Unexpected Bluetooth notification. " + previewUnknownPayload(value));
  }
  return { bytes, text: new TextDecoder().decode(bytes), encoding: "bytes" };
}

/**
 * Scan every nearby device. Do not pass `services: undefined` — the iOS plugin
 * turns a present-but-empty service list into CBUUID values and can crash while
 * showing the picker. One request per tap; a second requestDevice while the
 * first alert is still up also crashes.
 */
export function buildRequestDeviceOptions() {
  return {};
}

/**
 * Innova 3020RS / Repair Sol 2 advertised names.
 * FixAssist is the product page name. CodeReader* is the Apple BLE name
 * captured on Build 73 (session diag-mxoosnlo: CodeReader3AF).
 */
export function isInnovaAdvertisedName(name) {
  return /innova|3020\s*rs|fixassist|codereader/i.test(String(name || ""));
}

/**
 * One advertising Innova is connected directly. One other known scanner is
 * connected directly. Several names, or none, open the iPhone list.
 */
export function chooseScannerFromSurvey(devices) {
  const named = (devices || []).filter((device) => device && device.id && String(device.name || "").trim());
  // Ignore TVs / headphones / other named BLE — only known OBD + Innova count
  // toward auto-connect vs chooser. FIXD + Innova still opens the picker.
  const known = named.filter(
    (device) => device.knownObd === true || isInnovaAdvertisedName(device.name)
  );
  const innova = known.filter((device) => isInnovaAdvertisedName(device.name));
  if (innova.length === 1 && known.length === 1) {
    return { action: "connect", device: innova[0], reason: "innova" };
  }
  if (innova.length > 1) return { action: "picker", reason: "multiple-innova" };
  if (innova.length === 1 && known.length > 1) {
    return { action: "picker", reason: "choose" };
  }
  if (known.length === 1 && known[0].knownObd) {
    return { action: "connect", device: known[0], reason: "single-known" };
  }
  return { action: "picker", reason: known.length || named.length ? "choose" : "none" };
}

export function dataViewToText(value) {
  let bytes = null;
  if (value instanceof DataView) bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
  else if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(value)) {
    bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (!bytes || !bytes.length) return "";
  return new TextDecoder().decode(bytes).replace(/\0/g, "").trim();
}

/**
 * Live multi-brand BLE OBD transport via Capacitor Bluetooth LE (iOS/Android).
 */
export function createCapacitorBleTransport({ onDisconnect, onRawPayload, requireKnownProfile = false } = {}) {
  let deviceId = null;
  let deviceName = null;
  let write = null;
  let notify = null;
  let buffer = "";
  let pending = null;
  let connected = false;
  let commandChain = Promise.resolve();
  let lastServices = [];
  let writeMode = "writeWithoutResponse";
  let notifyHandles = [];
  let channelMode = "none";
  let vciParser = createVciFrameParser();
  const vciListeners = new Set();
  // After a prompt, wait this long for another row before accepting a short reply.
  const PROMPT_SETTLE_MS = 1200;

  function finish(error, reply) {
    if (!pending) return;
    const command = pending;
    pending = null;
    buffer = "";
    clearTimeout(command.timeout);
    clearTimeout(command.settle);
    if (error) command.reject(error);
    else command.resolve(reply);
  }

  function armPromptSettle(command) {
    clearTimeout(command.settle);
    command.settle = setTimeout(() => {
      if (pending !== command) return;
      const settled = reassembleElmReply(buffer, command.command, { acceptPartial: true });
      if (settled) finish(null, settled);
    }, PROMPT_SETTLE_MS);
  }

  function onValue(value) {
    try {
      const decoded = decodeBleNotification(value);
      if (typeof onRawPayload === "function") {
        try { onRawPayload(decoded); } catch { /* UI logging must not break the read */ }
      }
      if (channelMode === "repair-sol-2") {
        const frames = vciParser.push(decoded.bytes || []);
        for (const frame of frames) {
          for (const listener of vciListeners) {
            try { listener(frame); } catch { /* UI logging must not break the stream */ }
          }
          if (pending && pending.mode === "vci") {
            pending.frames.push(frame);
            const expect = pending.expectResponseId;
            if (expect == null || frame.responseId === expect || frame.kind === "status") {
              const collected = pending.frames.slice();
              finish(null, collected);
            }
          }
        }
        return;
      }
      if (!pending) return;
      buffer += decoded.text;
      if (buffer.length > 32768) throw new Error("Scanner reply exceeded the receive buffer.");
      // Do not stop on the first ">". Multiline Mode 03 replies often prompt
      // after each row; later notifications still belong to this command.
      clearTimeout(pending.settle);
      const reply = reassembleElmReply(buffer, pending.command);
      if (reply) finish(null, reply);
      else if (buffer.includes(">")) armPromptSettle(pending);
    } catch (error) {
      if (pending) finish(error);
    }
  }

  async function discover(ble) {
    const inspected = [];
    const services = await ble.getServices({ deviceId });
    const serviceList = services?.services || services || [];
    for (const svc of serviceList) {
      const uuid = svc.uuid || svc;
      let characteristics = svc.characteristics || [];
      if (!characteristics.length) {
        try {
          const got = await ble.getCharacteristics({ deviceId, service: uuid });
          characteristics = got?.characteristics || got || [];
        } catch {
          characteristics = [];
        }
      }
      inspected.push({
        uuid,
        characteristics: characteristics.map((c) => ({
          uuid: c.uuid || c,
          properties: c.properties || {},
        })),
      });
      const profile = CANDIDATE_GATT_PROFILES.find((item) => item.service === String(uuid).toLowerCase());
      if (requireKnownProfile && !profile) continue;
      let picked;
      if (profile) {
        const channels = characteristics.filter((c) =>
          [profile.write, profile.notify].includes(String(c.uuid).toLowerCase()));
        picked = pickCharacteristics(channels);
      }
      if ((!picked?.write || !picked.notify) && !requireKnownProfile) {
        picked = pickCharacteristics(characteristics);
      }
      if (picked?.write && picked.notify) {
        return {
          write: { service: uuid, characteristic: picked.write.uuid, properties: picked.write.properties },
          notify: { service: uuid, characteristic: picked.notify.uuid, properties: picked.notify.properties },
          inspected,
        };
      }
    }
    return { write: null, notify: null, inspected };
  }

  return {
    kind: "capacitor-ble",
    async ensureBluetooth() {
      const ble = plugin();
      await ble.initialize({ androidNeverForLocation: true });
      if (typeof ble.isEnabled === "function") {
        const enabled = await ble.isEnabled();
        if (enabled && enabled.value === false) {
          throw new Error("Bluetooth is off. Turn Bluetooth on, then tap Connect Scanner again.");
        }
      }
      return ble;
    },
    /**
     * Names from advertisements and from peripherals iOS already has connected.
     * The system chooser skips connected peripherals and can show "Unknown"
     * when the name is only in the advertisement.
     */
    async survey(timeoutMs = 6000) {
      const ble = await this.ensureBluetooth();
      const found = new Map();
      const add = (id, name, source) => {
        const label = String(name || "").trim();
        if (!id || !label || /^unknown$/i.test(label)) return;
        const prev = found.get(id);
        if (prev && isInnovaAdvertisedName(prev.name) && !isInnovaAdvertisedName(label)) return;
        const classified = classifyAdapterName(label);
        found.set(id, {
          id,
          name: label,
          source,
          ...classified,
          knownObd: classified.isKnownObdName || isInnovaAdvertisedName(label),
        });
      };
      if (typeof ble.getConnectedDevices === "function") {
        try {
          const connected = await ble.getConnectedDevices([
            "00001800-0000-1000-8000-00805f9b34fb",
            "0000180a-0000-1000-8000-00805f9b34fb",
          ]);
          for (const device of connected || []) add(device.deviceId || device.id, device.name, "connected");
        } catch {
          /* A missing connected-device list still leaves the advertisement scan. */
        }
      }
      let scanned = false;
      if (typeof ble.requestLEScan === "function") {
        try {
          await ble.requestLEScan({}, (result) => {
            const device = result && result.device;
            const id = device && (device.deviceId || device.id);
            const name = (result && result.localName) || (device && device.name) || "";
            add(id, name, "advertisement");
          });
          scanned = true;
          await new Promise((resolve) => setTimeout(resolve, timeoutMs));
        } catch {
          scanned = false;
        } finally {
          if (scanned && typeof ble.stopLEScan === "function") {
            try { await ble.stopLEScan(); } catch { /* the chooser can still open */ }
          }
        }
      }
      return [...found.values()];
    },
    /** Standard GATT Device Name, Manufacturer Name, and Model Number. Not a vehicle command. */
    async readGattIdentity() {
      const ble = plugin();
      if (!connected || !deviceId || typeof ble.read !== "function") return "";
      const targets = [
        ["00001800-0000-1000-8000-00805f9b34fb", "00002a00-0000-1000-8000-00805f9b34fb"],
        ["0000180a-0000-1000-8000-00805f9b34fb", "00002a29-0000-1000-8000-00805f9b34fb"],
        ["0000180a-0000-1000-8000-00805f9b34fb", "00002a24-0000-1000-8000-00805f9b34fb"],
      ];
      const parts = [];
      for (const [service, characteristic] of targets) {
        try {
          const value = await ble.read(deviceId, service, characteristic);
          const text = dataViewToText(value);
          if (text) parts.push(text);
        } catch {
          /* This characteristic is absent. The other names can still identify the tool. */
        }
      }
      const joined = parts.join(" ").trim();
      if (isInnovaAdvertisedName(joined)) deviceName = joined;
      else if (joined && (!deviceName || deviceName === "BLE adapter" || /^unknown$/i.test(deviceName))) deviceName = joined;
      return joined;
    },
    async scan() {
      const ble = await this.ensureBluetooth();
      const device = await ble.requestDevice(buildRequestDeviceOptions());
      deviceId = device.deviceId || device.device?.deviceId || device.id;
      deviceName = device.name || device.device?.name || "BLE adapter";
      if (!deviceId) throw new Error("Capacitor BLE chooser returned no deviceId");
      return [{ id: deviceId, name: deviceName, ...classifyAdapterName(deviceName) }];
    },
    async connect(id, meta) {
      const ble = plugin();
      const options = meta && typeof meta === "object" ? meta : {};
      deviceId = id || deviceId;
      if (options.name) deviceName = options.name;
      if (!deviceId) throw new Error("No device selected — tap Connect Scanner first.");
      let recovering = false;
      const handle = await ble.addListener("disconnected|" + deviceId, async () => {
        connected = false;
        if (recovering) return;
        recovering = true;
        try {
          // Connection-state recovery: one automatic reconnect attempt.
          await ble.connect({ deviceId, timeout: 15000 });
          connected = true;
          recovering = false;
          return;
        } catch (_) {
          recovering = false;
          finish(new Error("Scanner disconnected before the vehicle reply was complete."));
          onDisconnect?.();
        }
      });
      notifyHandles.push(handle);
      // Prefer CoreBluetooth auto-reconnect when the plugin forwards the option (iOS 17+).
      try {
        await ble.connect({
          deviceId,
          timeout: 20000,
          options: { enableAutoReconnect: true }
        });
      } catch (_) {
        await ble.connect({ deviceId, timeout: 20000 });
      }
      connected = true;
      const found = await discover(ble);
      lastServices = found.inspected || [];
      this._lastServices = lastServices;
      if (options.discoverOnly) {
        write = found.write || null;
        notify = found.notify || null;
        return { services: lastServices, write: !!write, notify: !!notify };
      }
      if (!found.write || !found.notify) {
        const seen = lastServices.map((s) => s.uuid).join(", ") || "(none)";
        throw new Error(
          `Native BLE connected to ${deviceName || deviceId}, but no supported OBD data channel was found. Services: ${seen}`,
        );
      }
      write = {
        service: assertBleUuid(found.write.service, "Write service"),
        characteristic: assertBleUuid(found.write.characteristic, "Write characteristic"),
      };
      notify = {
        service: assertBleUuid(found.notify.service, "Notify service"),
        characteristic: assertBleUuid(found.notify.characteristic, "Notify characteristic"),
      };
      const writeProps = found.write.properties || {};
      const notifyProps = found.notify.properties || {};
      if (writeProps.writeWithoutResponse) writeMode = "writeWithoutResponse";
      else if (writeProps.write) writeMode = "write";
      else {
        throw new Error("Write characteristic does not allow write or write-without-response.");
      }
      if (!notifyProps.notify && !notifyProps.indicate) {
        throw new Error("Notify characteristic does not support notifications.");
      }
      if (typeof ble.addListener === "function") {
        for (const key of notificationEventKeys(deviceId, notify.service, notify.characteristic)) {
          const handle = await ble.addListener(key, (event) => {
            onValue(event?.value ?? event);
          });
          if (handle) notifyHandles.push(handle);
        }
      }
      await ble.startNotifications({
        deviceId,
        service: notify.service,
        characteristic: notify.characteristic,
      });
    },
    async enableElmChannel() {
      const ble = plugin();
      if (!connected || !deviceId) {
        throw new Error("DUMMY DIAGNOSTICS: Bluetooth link is not open, so no ELM327 channel was started.");
      }
      if (!write || !notify) {
        const seen = lastServices.map((s) => s.uuid).join(", ") || "(none)";
        throw new Error(
          "DUMMY DIAGNOSTICS: Bluetooth link is open to " +
            (deviceName || deviceId) +
            ", but no ELM327 write/notify channel was found. Services: " +
            seen +
            ". No diagnostic command was sent.",
        );
      }
      const writeProps = write.properties || {};
      const notifyProps = notify.properties || {};
      if (writeProps.writeWithoutResponse) writeMode = "writeWithoutResponse";
      else if (writeProps.write) writeMode = "write";
      else {
        throw new Error(
          "DUMMY DIAGNOSTICS: a write characteristic was found, but it does not allow write or write-without-response. No diagnostic command was sent.",
        );
      }
      if (!notifyProps.notify && !notifyProps.indicate) {
        throw new Error(
          "DUMMY DIAGNOSTICS: a notify characteristic was found, but it does not support notifications. No diagnostic command was sent.",
        );
      }
      write = {
        service: assertBleUuid(write.service, "Write service"),
        characteristic: assertBleUuid(write.characteristic, "Write characteristic"),
      };
      notify = {
        service: assertBleUuid(notify.service, "Notify service"),
        characteristic: assertBleUuid(notify.characteristic, "Notify characteristic"),
      };
      if (typeof ble.addListener === "function") {
        for (const key of notificationEventKeys(deviceId, notify.service, notify.characteristic)) {
          const handle = await ble.addListener(key, (event) => {
            onValue(event?.value ?? event);
          });
          if (handle) notifyHandles.push(handle);
        }
      }
      await ble.startNotifications({
        deviceId,
        service: notify.service,
        characteristic: notify.characteristic,
      });
      channelMode = "elm-at";
    },
    /**
     * Open Innova Repair Sol 2 / VCI notify+write on FFE0/FFE4/FFE9 when present.
     * Does not send a command by itself.
     */
    async enableRepairSol2Channel() {
      const ble = plugin();
      if (!connected || !deviceId) {
        throw new Error(
          "DUMMY DIAGNOSTICS: Bluetooth link is not open, so Repair Sol 2 was not started.",
        );
      }
      const matched = matchRepairSol2Gatt(lastServices);
      if (!matched.found) {
        const seen = lastServices.map((s) => s.uuid).join(", ") || "(none)";
        throw new Error(
          "DUMMY DIAGNOSTICS: Bluetooth link is open to " +
            (deviceName || deviceId) +
            ", but the Repair Sol 2 GATT channel (FFE0 / FFE4 / FFE9) was not found. Services: " +
            seen +
            ". No Repair Sol 2 command was sent.",
        );
      }
      write = {
        service: assertBleUuid(REPAIR_SOL_2_GATT.service, "Repair Sol 2 service"),
        characteristic: assertBleUuid(REPAIR_SOL_2_GATT.write, "Repair Sol 2 write"),
        properties: { writeWithoutResponse: true, write: true },
      };
      notify = {
        service: assertBleUuid(REPAIR_SOL_2_GATT.service, "Repair Sol 2 service"),
        characteristic: assertBleUuid(REPAIR_SOL_2_GATT.notify, "Repair Sol 2 notify"),
        properties: { notify: true },
      };
      writeMode = "writeWithoutResponse";
      vciParser.reset();
      if (typeof ble.addListener === "function") {
        for (const key of notificationEventKeys(deviceId, notify.service, notify.characteristic)) {
          const handle = await ble.addListener(key, (event) => {
            onValue(event?.value ?? event);
          });
          if (handle) notifyHandles.push(handle);
        }
      }
      await ble.startNotifications({
        deviceId,
        service: notify.service,
        characteristic: notify.characteristic,
      });
      channelMode = "repair-sol-2";
      return { service: notify.service, notify: notify.characteristic, write: write.characteristic };
    },
    onVciFrame(listener) {
      if (typeof listener !== "function") return () => {};
      vciListeners.add(listener);
      return () => vciListeners.delete(listener);
    },
    async sendVci(bytes, options = {}) {
      if (channelMode !== "repair-sol-2") {
        throw new Error("DUMMY DIAGNOSTICS: Repair Sol 2 channel is not open.");
      }
      const payload = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes || []);
      if (!payload.length) throw new Error("Repair Sol 2 request was empty.");
      const target = deviceId;
      const ble = plugin();
      const value = bytesToBleHex(payload);
      const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 8000;
      const expectResponseId =
        options.expectResponseId != null
          ? options.expectResponseId
          : (payload[1] + 1) & 0xff;
      const run = () =>
        new Promise((resolve, reject) => {
          if (!connected || !write || !target || target !== deviceId) {
            reject(new Error("Scanner disconnected."));
            return;
          }
          const command = {
            resolve,
            reject,
            mode: "vci",
            frames: [],
            expectResponseId,
          };
          pending = command;
          command.timeout = setTimeout(() => {
            if (pending === command) {
              if (command.frames.length) finish(null, command.frames.slice());
              else {
                finish(
                  new Error(
                    "Timed out waiting for a Repair Sol 2 reply. No complete VCI frame arrived.",
                  ),
                );
              }
            }
          }, timeoutMs);
          Promise.resolve()
            .then(() =>
              ble[writeMode]({
                deviceId: target,
                service: write.service,
                characteristic: write.characteristic,
                value,
              }),
            )
            .catch((error) => {
              if (pending === command) finish(error);
            });
        });
      commandChain = commandChain.then(run, run);
      return commandChain;
    },
    channelMode() {
      return channelMode;
    },
    async inspectServices() {
      return lastServices;
    },
    async send(cmd, options = {}) {
      const allowed = assertAllowedObdCommand(cmd);
      const target = deviceId;
      const ble = plugin();
      const value = textToBleHex(allowed + "\r");
      const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 12000;
      const run = () => new Promise((resolve, reject) => {
        if (!connected || !write || !target || target !== deviceId) {
          reject(new Error("Scanner disconnected."));
          return;
        }
        const command = { resolve, reject, command: allowed };
        pending = command;
        buffer = "";
        command.timeout = setTimeout(() => {
          if (pending === command) {
            const settled = reassembleElmReply(buffer, command.command, { acceptPartial: true, final: true });
            if (settled) {
              finish(null, settled);
              return;
            }
            const partial = buffer;
            const extra = partial
              ? " Partial reply:\n" + formatBlePayloadDiagnostic(new TextEncoder().encode(partial), partial)
              : " No bytes were received.";
            finish(new Error("Timed out waiting for a complete scanner reply." + extra));
          }
        }, timeoutMs);
        Promise.resolve().then(() => ble[writeMode]({
          deviceId: target, service: write.service, characteristic: write.characteristic, value,
        })).catch((error) => {
          if (pending === command) finish(error);
        });
      });
      commandChain = commandChain.then(run, run);
      return commandChain;
    },
    async disconnect() {
      connected = false;
      finish(new Error("Scanner disconnected."));
      try {
        const ble = plugin();
        for (const handle of notifyHandles) {
          try {
            await handle?.remove?.();
          } catch {
            /* listener already gone */
          }
        }
        notifyHandles = [];
        if (deviceId && notify) {
          await ble.stopNotifications({
            deviceId,
            service: notify.service,
            characteristic: notify.characteristic,
          }).catch(() => {});
        }
        if (deviceId) await ble.disconnect({ deviceId }).catch(() => {});
      } finally {
        deviceId = null;
        write = null;
        notify = null;
        writeMode = "writeWithoutResponse";
        lastServices = [];
        channelMode = "none";
        vciParser.reset();
        vciListeners.clear();
      }
    },
  };
}
