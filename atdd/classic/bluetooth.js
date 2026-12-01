/**
 * ATDD classic Bluetooth · any ELM327-style BLE OBD-II reader
 * Non-module bridge for the v1.2.0 shell (CSP script-src 'self').
 *
 * A failed live connect does not invent codes.
 * FIXD protocol claim stays UNVERIFIED until a live Mode 03 round-trip succeeds.
 */
(function (global) {
  "use strict";

  const FIXD_CLAIM = "UNVERIFIED";
  const OPTIONAL_SERVICES = [
    0xfff0,
    "0000fff0-0000-1000-8000-00805f9b34fb",
    "0000ffe0-0000-1000-8000-00805f9b34fb",
    "000018f0-0000-1000-8000-00805f9b34fb",
    "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
    "0000ffe5-0000-1000-8000-00805f9b34fb",
    "0000fff0-0000-1000-8000-00805f9b34fb",
  ];
  const WRITE_HINTS = ["fff2", "ffe1", "ffe9", "2af1", "6e400002", "fff2"];
  const NOTIFY_HINTS = ["fff1", "ffe1", "ffe4", "2af0", "6e400003", "fff1"];
  const ELM_PROBE = ["ATZ", "ATI", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0", "ATDP", "0100"];
  const NAME_FILTERS = [
    { namePrefix: "FIXD" },
    { namePrefix: "fixd" },
    { namePrefix: "OBD" },
    { namePrefix: "ELM" },
    { namePrefix: "VEEPEAK" },
    { namePrefix: "Veepeak" },
    { namePrefix: "Vgate" },
    { namePrefix: "VGATE" },
    { namePrefix: "OBDLink" },
    { namePrefix: "OBDLINK" },
    { namePrefix: "OBDII" },
    { namePrefix: "OBD2" },
    { namePrefix: "Kiwi" },
    { namePrefix: "BAFX" },
    { namePrefix: "Carista" },
    { namePrefix: "LELink" },
    { namePrefix: "iCar" },
    { namePrefix: "ICAR" },
    { namePrefix: "vLinker" },
    { namePrefix: "VLinker" },
    { namePrefix: "Scan" },
    { namePrefix: "Android-Vlink" },
    { namePrefix: "IOS-Vlink" },
    { namePrefix: "V-Link" },
    { namePrefix: "CN100" },
    { namePrefix: "DUN" },
    { namePrefix: "Konnwei" },
    { namePrefix: "KONNWEI" },
  ];

  let device = null;
  let server = null;
  let writeChar = null;
  let notifyChar = null;
  let replyBuffer = "";
  let busy = false;
  let answeredNodes = [];
  let adapterProfile = null;
  let adapterIdentity = "";

  function byId(id) {
    return document.getElementById(id);
  }

  function log(msg) {
    const el = byId("btLog");
    if (!el) return;
    const line = String(msg);
    el.textContent = el.textContent && el.textContent !== "Idle. Tap Connect, with the adapter powered in the OBD port."
      ? el.textContent + "\n" + line
      : line;
    el.scrollTop = el.scrollHeight;
  }

  function setBusy(next) {
    busy = next;
    const connect = byId("btnBtConnect");
    const scanAll = byId("btnBtScanAll");
    const read = byId("btnBtReadCodes");
    const probeAbs = byId("btnBtProbeAbs");
    const clear = byId("btnBtClearVehicle");
    const clearEcm = byId("btnBtClearEcm");
    const clearBcm = byId("btnBtClearBcm");
    const clearDic = byId("btnBtClearDicDash");
    const relearn = byId("btnBtCamCrankRelearn");
    const disc = byId("btnBtDisconnect");
    const webOk = webBluetoothAvailable();
    if (connect) connect.disabled = busy || !webOk;
    if (scanAll) scanAll.disabled = busy || !webOk;
    if (read) read.disabled = busy || !writeChar;
    if (probeAbs) probeAbs.disabled = busy || !writeChar;
    if (clear) clear.disabled = busy || !writeChar;
    if (clearEcm) clearEcm.disabled = busy || !writeChar;
    if (clearBcm) clearBcm.disabled = busy || !writeChar;
    if (clearDic) clearDic.disabled = busy || !writeChar;
    if (relearn) relearn.disabled = busy || !writeChar;
    if (disc) disc.disabled = busy || !device;
  }

  function webBluetoothAvailable() {
    return typeof navigator !== "undefined" && !!navigator.bluetooth && typeof navigator.bluetooth.requestDevice === "function";
  }

  function webBluetoothBlockReason() {
    const isiOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (isiOS) {
      return "iPhone Safari / Home Screen PWA has no Web Bluetooth. Live OBD-II scanning needs the native DUMMY DIAGNOSTICS TestFlight app (any ELM327-style BLE adapter).";
    }
    if (!window.isSecureContext) {
      return "Web Bluetooth requires HTTPS (or localhost).";
    }
    return "This browser does not support Web Bluetooth. Use Chrome or Edge on Android/desktop.";
  }

  function primaryVehicleLabel() {
    const scan = global.ATDDVehicleScan;
    return (scan && scan.PRIMARY_VEHICLE && scan.PRIMARY_VEHICLE.label) ||
      "2008 GMC Sierra 1500 SLT flex-fuel (GMT900)";
  }

  function confirmScannerAction(options) {
    const opts = options || {};
    const title = opts.title || "Confirm scanner action?";
    const body =
      opts.body ||
      ("Run this scanner action on " + primaryVehicleLabel() + "? Park, key on, engine off.");
    const note = opts.note || "Nothing is sent until you confirm.";
    const confirmLabel = opts.confirmLabel || "Confirm";
    const dialog = byId("clearCodesDialog");
    if (!dialog || typeof dialog.showModal !== "function") {
      return Promise.resolve(window.confirm(title + "\n\n" + body));
    }
    const titleEl = byId("clearCodesDialogTitle");
    const bodyEl = byId("clearCodesDialogBody");
    const noteEl = byId("clearCodesDialogNote");
    const confirmBtn = byId("btnClearVehicleConfirm");
    if (titleEl) titleEl.textContent = title;
    if (bodyEl) bodyEl.textContent = body;
    if (noteEl) noteEl.textContent = note;
    if (confirmBtn) confirmBtn.textContent = confirmLabel;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        dialog.close();
        resolve(value);
      };
      const form = byId("clearCodesForm");
      const cancel = byId("btnClearVehicleCancel");
      if (form) {
        form.addEventListener(
          "submit",
          (event) => {
            event.preventDefault();
            finish(true);
          },
          { once: true }
        );
      }
      if (cancel) cancel.addEventListener("click", () => finish(false), { once: true });
      dialog.addEventListener("cancel", () => finish(false), { once: true });
      dialog.showModal();
    });
  }

  function confirmClear(kind) {
    const vehicle = primaryVehicleLabel();
    if (kind === "ecm") {
      return confirmScannerAction({
        title: "Clear ECM codes?",
        body:
          "Sends Mode 04 (standard OBD clear) to the engine computer on " +
          vehicle +
          ". Check-engine / emissions codes clear only if the ECM accepts. Park, key on, engine off.",
        note: "This is Clear ECM only — it does not clear BCM or ABS / EBCM.",
        confirmLabel: "Clear ECM",
      });
    }
    if (kind === "bcm") {
      return confirmScannerAction({
        title: "Clear BCM codes?",
        body:
          "Sends a module clear to BCM targets (J1850 6C40F1 / CAN 244) on " +
          vehicle +
          ". Body codes clear only if the BCM answers. Park, key on, engine off.",
        note: "This is Clear BCM only — it does not clear ECM or ABS / EBCM.",
        confirmLabel: "Clear BCM",
      });
    }
    if (kind === "relearn") {
      return confirmScannerAction({
        title: "Run cam / crank relearn?",
        body:
          "Starts the scanner CASE / CKP variation learn on " +
          vehicle +
          ". Warm engine, clear area, block wheels, hold the brake, then a smooth pull to about 4000 rpm until fuel cut. Keep people clear of the front of the vehicle.",
        note: "DUMMY DIAGNOSTICS keeps GM Mode AE CASE enable alive while you do the pull, then you Clear ECM and re-read. Abort if the engine is cold or the battery is weak.",
        confirmLabel: "Cam / crank relearn",
      });
    }
    if (kind === "dic") {
      return confirmScannerAction({
        title: "Clear DIC / dash messages + ABS?",
        body:
          "Clears BCM (Driver Information Center / body messages) then ABS / EBCM on " +
          vehicle +
          " so Service Stabilitrak, Traction Control Off, and ABS / brake lamps can drop. You do not need to finish the DIY repair first — codes may return until the fault is fixed. Park, key on, engine off.",
        note:
          "After clear-accept, use StabiliTrak / Traction → Turn ON (key off → door → 60s → drive >10 mph). TPMS is not cleared. Red BRAKE alone can be fluid or parking brake.",
        confirmLabel: "Clear DIC / dash + ABS",
      });
    }
    return confirmScannerAction({
      title: "Clear ABS / EBCM codes?",
      body:
        "Sends ABS / EBCM module clear over J1850 VPW and CAN on " +
        vehicle +
        ". Brake, ABS, Stabilitrak, and Traction Control Off warnings drop only if EBCM returns clear-accept (54) — then key off, open the driver door, wait 60s, drive above 10 mph.",
      note:
        "TPMS tire-pressure light is not cleared by this scanner. Red BRAKE can stay on for fluid or parking-brake faults. Clear ECM / Clear BCM are separate buttons.",
      confirmLabel: "Clear ABS / EBCM",
    });
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function normalizeUuid(uuid) {
    return String(uuid).toLowerCase().replace(/-/g, "");
  }

  function pickCharacteristics(characteristics) {
    let write = null;
    let notify = null;
    for (const ch of characteristics) {
      const id = normalizeUuid(ch.uuid);
      const props = ch.properties || {};
      if (!write && WRITE_HINTS.some((h) => id.includes(h)) && (props.write || props.writeWithoutResponse)) {
        write = ch;
      }
      if (!notify && NOTIFY_HINTS.some((h) => id.includes(h)) && (props.notify || props.indicate)) {
        notify = ch;
      }
    }
    if (!write) {
      write = characteristics.find((c) => c.properties && (c.properties.write || c.properties.writeWithoutResponse)) || null;
    }
    if (!notify) {
      notify = characteristics.find((c) => c.properties && (c.properties.notify || c.properties.indicate)) || null;
    }
    return { write, notify };
  }

  function decodeDtcPair(a, b) {
    if ((a === 0 && b === 0) || a == null || b == null) return null;
    const typeBits = (a & 0xc0) >> 6;
    const type = ["P", "C", "B", "U"][typeBits];
    const firstDigit = (a & 0x30) >> 4;
    const secondDigit = a & 0x0f;
    const thirdDigit = (b & 0xf0) >> 4;
    const fourthDigit = b & 0x0f;
    return (
      type +
      firstDigit +
      secondDigit.toString(16).toUpperCase() +
      thirdDigit.toString(16).toUpperCase() +
      fourthDigit.toString(16).toUpperCase()
    );
  }

  function parseMode03Response(text) {
    const cleaned = String(text)
      .replace(/\r/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l) => !/^SEARCHING/i.test(l) && l !== ">" && !/^OK$/i.test(l) && !/^AT/i.test(l));

    const hexChunks = [];
    for (const line of cleaned) {
      const noSpaces = line.replace(/\s+/g, "").toUpperCase();
      if (!/^[0-9A-F]+$/.test(noSpaces)) continue;
      hexChunks.push(noSpaces);
    }

    const joined = hexChunks.join("");
    let payload = joined;
    const idx = joined.indexOf("43");
    if (idx >= 0) payload = joined.slice(idx + 2);

    const bytes = [];
    for (let i = 0; i + 1 < payload.length; i += 2) {
      bytes.push(parseInt(payload.slice(i, i + 2), 16));
    }

    let start = 0;
    if (bytes.length && bytes[0] <= 16 && bytes.length === 1 + bytes[0] * 2) {
      start = 1;
    }

    const codes = [];
    for (let i = start; i + 1 < bytes.length; i += 2) {
      const code = decodeDtcPair(bytes[i], bytes[i + 1]);
      if (code) codes.push(code);
    }
    return [...new Set(codes)];
  }

  function encoder() {
    return new TextEncoder();
  }

  function decoder() {
    return new TextDecoder();
  }

  function onNotify(ev) {
    try {
      const value = ev.target.value;
      replyBuffer += decoder().decode(value.buffer ? value.buffer : value);
    } catch (err) {
      log("Notify decode error: " + (err && err.message ? err.message : err));
    }
  }

  async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function sendCommand(cmd, waitMs) {
    if (!writeChar) throw new Error("Not connected");
    replyBuffer = "";
    const payload = encoder().encode(cmd + "\r");
    if (writeChar.properties.writeWithoutResponse) {
      await writeChar.writeValueWithoutResponse(payload);
    } else {
      await writeChar.writeValue(payload);
    }
    await sleep(waitMs || 600);
    return replyBuffer;
  }

  async function disconnect() {
    try {
      if (notifyChar) {
        try {
          notifyChar.removeEventListener("characteristicvaluechanged", onNotify);
          await notifyChar.stopNotifications();
        } catch (_) {
          /* ignore */
        }
      }
      if (device && device.gatt && device.gatt.connected) {
        device.gatt.disconnect();
      }
    } finally {
      device = null;
      server = null;
      writeChar = null;
      notifyChar = null;
      replyBuffer = "";
      answeredNodes = [];
      adapterProfile = null;
      adapterIdentity = "";
      setBusy(false);
      log("Disconnected.");
    }
  }

  function refreshAdapterProfile() {
    const scan = global.ATDDVehicleScan;
    if (scan && typeof scan.classifyAdapter === "function") {
      adapterProfile = scan.classifyAdapter(device && device.name, adapterIdentity);
    } else {
      adapterProfile = { id: "generic", label: "generic ELM-class", absCapable: true };
    }
    return adapterProfile;
  }

  function absNoAnswerMessage(profile) {
    const scan = global.ATDDVehicleScan;
    if (scan && typeof scan.absNoAnswerMessage === "function") {
      return scan.absNoAnswerMessage(profile);
    }
    return "DUMMY DIAGNOSTICS tried J1850 VPW + CAN EBCM on this adapter with no ABS answer.";
  }

  async function connectLive(options) {
    const scanAll = !!(options && options.scanAll);
    if (!webBluetoothAvailable()) {
      throw new Error(webBluetoothBlockReason());
    }
    log(
      scanAll
        ? "Requesting any Bluetooth device (picker)…"
        : "Requesting Bluetooth device (OBDLink / Vgate / FIXD / ELM-class)…"
    );
    device = await navigator.bluetooth.requestDevice(
      scanAll
        ? { acceptAllDevices: true, optionalServices: OPTIONAL_SERVICES }
        : {
            acceptAllDevices: false,
            filters: NAME_FILTERS,
            optionalServices: OPTIONAL_SERVICES,
          }
    );
    device.addEventListener("gattserverdisconnected", () => {
      log("GATT disconnected.");
      writeChar = null;
      notifyChar = null;
      setBusy(false);
    });
    log("Connecting to " + (device.name || "adapter") + "…");
    server = await device.gatt.connect();
    const services = await server.getPrimaryServices();
    let picked = null;
    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      const { write, notify } = pickCharacteristics(chars);
      if (write && notify) {
        picked = { write, notify, service: svc.uuid };
        break;
      }
    }
    if (!picked) {
      throw new Error("No writable/notify UART characteristics found. FIXD claim remains " + FIXD_CLAIM + ".");
    }
    writeChar = picked.write;
    notifyChar = picked.notify;
    await notifyChar.startNotifications();
    notifyChar.addEventListener("characteristicvaluechanged", onNotify);
    log("Linked GATT service " + picked.service + ". Running ELM probe (does not prove FIXD brand)…");
    adapterIdentity = "";
    for (const cmd of ELM_PROBE) {
      const reply = await sendCommand(cmd, cmd === "ATZ" ? 1200 : 700);
      log("> " + cmd + "\n" + (reply || "(no reply)"));
      if (cmd === "ATI" || cmd === "ATDP") {
        adapterIdentity += " " + (reply || "");
      }
    }
    const profile = refreshAdapterProfile();
    log(
      "Probe finished. Adapter profile: " +
        profile.label +
        ". FIXD brand claim: " +
        FIXD_CLAIM +
        ". Tap Read codes for emissions; Probe ABS / Clear run ATDD's ABS path (J1850 + CAN) — beyond the FIXD app on FIXD hardware."
    );
    setBusy(false);
  }

  async function sendOptional(cmd, waitMs) {
    try {
      return await sendCommand(cmd, waitMs);
    } catch (err) {
      log("Optional command skipped: " + cmd + " (" + (err && err.message ? err.message : err) + ")");
      return "";
    }
  }

  async function probeClearNodes() {
    const scan = global.ATDDVehicleScan;
    if (!scan) return [];
    const found = [];
    const nodes = [].concat(scan.PHYSICAL_NODES || [], scan.EXTRA_NODES || []);
    for (const node of nodes) {
      for (const command of scan.adapterHeader(node)) {
        await sendOptional(command, 400);
      }
      const reply = await sendOptional("03", 1200);
      if (scan.replyHasVehicleData(reply)) found.push(node);
    }
    for (const command of scan.RESTORE_HEADER || []) await sendOptional(command, 400);
    return found;
  }

  function applyCodesToScanner(codes) {
    const field = byId("codes");
    if (!field) return;
    const next = codes.join("\n");
    field.value = next;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    log("Live codes written to scanner field: " + (codes.join(", ") || "(none returned)"));
    field.scrollIntoView({ behavior: "smooth", block: "center" });
    field.focus();
  }

  function showLiveScanReadout(reply, codes, ok) {
    const api = global.ATDDScanReadout;
    if (!api) return;
    api.showScanReadout({ ok: !!ok, codes: codes || [], reply });
  }

  /** Default Read: emissions only. Long module thrash upset key-on GMT900 trucks mid-scan. */
  async function readCodesLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const scan = global.ATDDVehicleScan;
    log("Quick emissions read for " + primaryVehicleLabel() + ". Key on, engine off. ABS is a separate button.");
    if (!scan) {
      log("Reading Mode 03 DTCs…");
      const reply = await sendCommand("03", 1500);
      log(reply || "(empty Mode 03 reply)");
      const codes = parseMode03Response(reply);
      applyCodesToScanner(codes);
      showLiveScanReadout(reply, codes, /43/i.test(String(reply)));
      return;
    }
    const sections = [];
    const quick = [
      { command: "03", timeoutMs: 12000, label: "stored codes" },
      { command: "07", timeoutMs: 10000, label: "pending codes" },
      { command: "0A", timeoutMs: 8000, label: "permanent codes" },
      { command: "0101", timeoutMs: 6000, label: "check-engine light and code count" },
    ];
    for (const step of quick) {
      log("Requesting " + step.label + ".");
      const reply = await sendCommand(step.command, Math.min(step.timeoutMs, 4000));
      log(reply || "(no reply)");
      sections.push({ label: step.label, raw: reply });
    }
    for (const command of scan.RESTORE_HEADER || []) await sendOptional(command, 350);
    log("Emissions read finished. Truck bus left at functional OBD address — no deep module sweep.");
    const report = scan.buildReport(sections);
    applyCodesToScanner(report.uniqueCodes);
    const reply = sections.map((section) => section.raw).join("\n");
    const api = global.ATDDScanReadout;
    if (api) api.showScanReadout({ ok: true, codes: report.uniqueCodes, reply, report });
    if (!report.uniqueCodes.length) {
      log(
        "No engine codes returned. If the brake / ABS light is on, tap Probe ABS / EBCM, then Clear (DUMMY DIAGNOSTICS uses J1850 + CAN on FIXD)."
      );
    } else {
      log("Tap Clear ECM for Mode 04, Clear BCM for body codes, or Clear ABS / EBCM for brake / traction.");
    }
  }

  async function probeAbsShortLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const scan = global.ATDDVehicleScan;
    if (!scan) {
      log("ABS probe needs the vehicle scan parser in this build.");
      return;
    }
    const profile = adapterProfile || refreshAdapterProfile();
    const protocols =
      (typeof scan.ebcmProtocolsFor === "function" && scan.ebcmProtocolsFor(profile)) ||
      scan.FIXD_EBCM_PROTOCOLS ||
      scan.CHASSIS_EBCM_PROTOCOLS ||
      [{ command: "ATSP0", label: "adapter auto protocol", bus: "can" }];
    const setup =
      (typeof scan.ebcmSetupFor === "function" && scan.ebcmSetupFor(profile)) ||
      (profile && profile.id === "fixd"
        ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF0"]
        : ["ATH1", "ATAL", "ATCAF0", "ATSTFF"]);
    const looksAbs =
      typeof scan.replyLooksLikeAbs === "function" ? scan.replyLooksLikeAbs : scan.replyHasVehicleData;
    const sections = [];
    const answered = [];
    const seenAnswer = new Set();
    const silent =
      typeof scan.isSilentBusReply === "function"
        ? scan.isSilentBusReply
        : (reply) => !String(reply || "").trim() || /\bNO DATA\b|\bUNABLE TO CONNECT\b|\b\?\b/i.test(String(reply));
    const budgetMs = scan.ABS_PROBE_BUDGET_MS || 60000;
    const silentLimit = scan.ABS_SILENT_NODE_LIMIT || 3;
    const deadline = Date.now() + budgetMs;
    let timedOut = false;
    log(
      "ABS/EBCM path (" +
        profile.label +
        ") for " +
        primaryVehicleLabel() +
        " — " +
        protocols.length +
        " protocols (J1850 VPW + CAN), capped at " +
        Math.round(budgetMs / 1000) +
        "s. Beyond FIXD-app ABS. TPMS is not probed here."
    );
    for (const command of setup) await sendOptional(command, command === "ATH1" || command === "ATSTFF" ? 900 : 450);
    protocolLoop: for (let p = 0; p < protocols.length; p++) {
      if (scan.budgetExceeded ? scan.budgetExceeded(deadline) : Date.now() >= deadline) {
        timedOut = true;
        break;
      }
      const protocol = protocols[p];
      const nodes =
        (typeof scan.ebcmNodesFor === "function" && scan.ebcmNodesFor(protocol, profile)) ||
        scan.SIERRA_ABS_PROBE_NODES ||
        scan.GM_CANDIDATE_NODES ||
        [];
      log("Protocol " + protocol.command + " (" + protocol.label + ") — " + nodes.length + " targets.");
      await sendOptional(protocol.command, 1400);
      let consecutiveSilent = 0;
      for (let index = 0; index < nodes.length; index++) {
        if (scan.budgetExceeded ? scan.budgetExceeded(deadline) : Date.now() >= deadline) {
          timedOut = true;
          break protocolLoop;
        }
        const node = nodes[index];
        const attempts =
          typeof scan.ebcmHeaderAttempts === "function"
            ? scan.ebcmHeaderAttempts(node, profile)
            : [{ label: "soft ATSH", commands: ["ATSH" + node.request] }];
        let nodeAnswered = false;
        let nodeSilent = true;
        for (let a = 0; a < attempts.length; a++) {
          const attempt = attempts[a];
          log(
            "ABS/EBCM " +
              (node.label || node.request) +
              " via " +
              attempt.label +
              " (" +
              (index + 1) +
              "/" +
              nodes.length +
              ")."
          );
          for (const command of attempt.commands || []) await sendOptional(command, 450);
          const steps =
            (typeof scan.ebcmReadsFor === "function" && scan.ebcmReadsFor(node)) ||
            scan.MODULE_READS_SAFE || [
              { command: "03", timeoutMs: 2500, label: "stored codes" },
              { command: "07", timeoutMs: 2500, label: "pending codes" },
            ];
          let attemptSilent = true;
          for (const step of steps) {
            const reply = await sendOptional(step.command, Math.min(step.timeoutMs || 2500, 4500));
            if (reply) {
              sections.push({
                label: protocol.command + " " + (node.label || node.request) + " " + step.label,
                raw: reply,
              });
              log((node.label || node.request) + " " + step.label + ": " + reply);
            }
            if (looksAbs(reply)) {
              nodeAnswered = true;
              attemptSilent = false;
              nodeSilent = false;
            } else if (!silent(reply)) {
              attemptSilent = false;
              nodeSilent = false;
            }
          }
          if (nodeAnswered) break;
          if (attemptSilent && a === 0 && attempts.length > 1) {
            log("Silent bus on " + attempt.label + " — skipping remaining header attempts for this node.");
            break;
          }
        }
        if (nodeAnswered) {
          consecutiveSilent = 0;
          const key = String(node.request || "").toUpperCase();
          if (!seenAnswer.has(key)) {
            seenAnswer.add(key);
            answered.push(node);
          }
        } else if (nodeSilent) {
          consecutiveSilent++;
          if (consecutiveSilent >= silentLimit) {
            log(
              "No ABS answer on " +
                silentLimit +
                " targets under " +
                protocol.command +
                " — skipping remaining nodes on this protocol."
            );
            break;
          }
        } else consecutiveSilent = 0;
      }
      if (answered.length) {
        log("EBCM/ABS answered under " + protocol.command + " — skipping remaining protocols.");
        break;
      }
    }
    answeredNodes = answered;
    for (const command of scan.RESTORE_HEADER || []) await sendOptional(command, 350);
    await sendOptional("ATH0", 400);
    const report = scan.buildReport(sections);
    if (report.uniqueCodes.length) {
      const field = byId("codes");
      const existing = String(field && field.value || "")
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const merged = Array.from(new Set(existing.concat(report.uniqueCodes)));
      applyCodesToScanner(merged);
    }
    if (report.chassisCodes && report.chassisCodes.length) {
      log(
        "ABS codes clear targets: " +
          report.chassisCodes.join(", ") +
          ". Tap Clear ABS / EBCM (and Clear ECM / Clear BCM if those modules need it)."
      );
      const api = global.ATDDScanReadout;
      if (api) {
        api.showScanReadout({
          ok: true,
          codes: report.uniqueCodes,
          reply: sections.map((section) => section.raw).join("\n"),
          report,
        });
      }
    } else if (answered.length) {
      log("ABS/EBCM answered but returned no C-codes. Clear can still try module erase.");
    } else if (timedOut) {
      log(
        typeof scan.absBudgetMessage === "function"
          ? scan.absBudgetMessage("probe")
          : absNoAnswerMessage(profile)
      );
    } else {
      log(absNoAnswerMessage(profile));
    }
  }

  function clearAcceptFn(scan) {
    return scan && typeof scan.clearAccepted === "function"
      ? scan.clearAccepted
      : (reply) => {
          const text = String(reply || "").toUpperCase();
          return (
            !!text.trim() &&
            !/\bNO DATA\b|\b\?\b/.test(text) &&
            (/\bOK\b|44|54/.test(text) || /[0-9A-F]/.test(text))
          );
        };
  }

  async function resetFunctionalAddressing(scan) {
    for (const command of ["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]) {
      await sendOptional(command, command === "ATZ" ? 2000 : 800);
    }
    if (scan && scan.RESTORE_HEADER) {
      for (const command of scan.RESTORE_HEADER) await sendOptional(command, 500);
    }
  }

  async function clearModuleTargetsLive(options) {
    const opts = options || {};
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    const accept = clearAcceptFn(scan);
    const nodes = [];
    const seen = new Set();
    function addNode(node) {
      const key = String(node?.request || "").toUpperCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      nodes.push(node);
    }
    (opts.seedNodes || []).forEach(addNode);
    (opts.targets || []).forEach(addNode);
    if (!nodes.length) return 0;
    const protocols =
      opts.protocols ||
      (typeof scan.ebcmProtocolsFor === "function" && scan.ebcmProtocolsFor(profile)) ||
      scan.FIXD_EBCM_PROTOCOLS ||
      scan.CHASSIS_EBCM_PROTOCOLS ||
      [{ command: "ATSP0", label: "adapter auto protocol", bus: "can" }];
    const setup =
      opts.setup ||
      (typeof scan.ebcmSetupFor === "function" && scan.ebcmSetupFor(profile)) ||
      (profile && profile.id === "fixd"
        ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF0"]
        : ["ATH1", "ATAL", "ATCAF0", "ATSTFF"]);
    const budgetMs = opts.budgetMs || scan.ABS_CLEAR_BUDGET_MS || 90000;
    const silentLimit = scan.ABS_SILENT_NODE_LIMIT || 3;
    const silent =
      typeof scan.isSilentBusReply === "function"
        ? scan.isSilentBusReply
        : (reply) => !String(reply || "").trim() || /\bNO DATA\b|\bUNABLE TO CONNECT\b|\b\?\b/i.test(String(reply));
    const deadline = Date.now() + budgetMs;
    log(
      (opts.banner || ("Clearing modules via " + profile.label + ".")) +
        " Cap " +
        Math.round(budgetMs / 1000) +
        "s."
    );
    for (const command of setup) await sendOptional(command, command === "ATH1" || command === "ATSTFF" ? 900 : 450);
    let clearedCount = 0;
    let timedOut = false;
    outer: for (const protocol of protocols) {
      if (scan.budgetExceeded ? scan.budgetExceeded(deadline) : Date.now() >= deadline) {
        timedOut = true;
        break;
      }
      const protocolNodes =
        opts.useProtocolFilter === false
          ? nodes
          : (typeof scan.ebcmNodesFor === "function" && scan.ebcmNodesFor(protocol, profile)) || nodes;
      const targets = protocolNodes.filter((node) =>
        nodes.some((n) => String(n.request).toUpperCase() === String(node.request).toUpperCase())
      );
      const useNodes = targets.length ? targets : nodes;
      log("Clear protocol " + protocol.command + " (" + protocol.label + ") — " + useNodes.length + " targets.");
      await sendOptional(protocol.command, 1400);
      let consecutiveSilent = 0;
      for (const node of useNodes) {
        if (scan.budgetExceeded ? scan.budgetExceeded(deadline) : Date.now() >= deadline) {
          timedOut = true;
          break outer;
        }
        const attempts =
          typeof scan.ebcmHeaderAttempts === "function"
            ? scan.ebcmHeaderAttempts(node, profile)
            : [{ label: "soft ATSH", commands: scan.adapterHeaderSoft ? scan.adapterHeaderSoft(node) : ["ATSH" + node.request] }];
        const clearCmds =
          (typeof scan.ebcmClearCommandsFor === "function" && scan.ebcmClearCommandsFor(node)) ||
          [scan.CLEAR_MODULE || "14FFFFFF"];
        const preReads = (typeof scan.ebcmReadsFor === "function" && scan.ebcmReadsFor(node)) || [];
        let nodeAccepted = false;
        let nodeSilent = true;
        for (let a = 0; a < attempts.length; a++) {
          const attempt = attempts[a];
          for (const command of attempt.commands || []) await sendOptional(command, 450);
          for (const step of preReads) {
            const pre = await sendOptional(step.command, Math.min(step.timeoutMs || 3000, 4500));
            if (!silent(pre)) nodeSilent = false;
          }
          await sendOptional("3E00", 600);
          for (const clearCmd of clearCmds) {
            const cleared = await sendOptional(clearCmd, 2800);
            log(
              "Module clear " +
                node.request +
                " " +
                clearCmd +
                " (" +
                attempt.label +
                "): " +
                (cleared || "(no reply)")
            );
            if (!silent(cleared)) nodeSilent = false;
            if (accept(cleared)) {
              nodeAccepted = true;
              clearedCount++;
              log(
                (opts.successLabel || "Module clear") +
                  " accepted at " +
                  (node.label || node.request) +
                  " with " +
                  clearCmd +
                  " under " +
                  protocol.command +
                  "."
              );
              if (opts.stopOnFirstAccept !== false) break outer;
            }
          }
          if (opts.alsoPhysical04) {
            const physical04 = await sendOptional(scan.CLEAR_EMISSIONS, 2000);
            log("Physical Mode 04 at " + node.request + ": " + (physical04 || "(no reply)"));
            if (accept(physical04)) {
              clearedCount++;
              log("Physical Mode 04 accepted at " + (node.label || node.request) + ".");
              if (opts.stopOnFirstAccept !== false) break outer;
            }
          }
          if (nodeAccepted) break;
          if (nodeSilent && a === 0 && attempts.length > 1) break;
        }
        if (nodeAccepted) consecutiveSilent = 0;
        else if (nodeSilent) {
          consecutiveSilent++;
          if (consecutiveSilent >= silentLimit) {
            log(
              "No clear accept on " +
                silentLimit +
                " silent targets under " +
                protocol.command +
                " — skipping remaining nodes on this protocol."
            );
            break;
          }
        } else consecutiveSilent = 0;
      }
    }
    for (const command of scan.RESTORE_HEADER || []) await sendOptional(command, 400);
    await sendOptional("ATH0", 400);
    if (timedOut && !clearedCount) {
      log(
        typeof scan.absBudgetMessage === "function"
          ? scan.absBudgetMessage("clear")
          : "Clear ABS timed out with no accept."
      );
    }
    return clearedCount;
  }

  async function clearEcmLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const accepted = await confirmClear("ecm");
    if (!accepted) {
      log("Clear ECM cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const accept = clearAcceptFn(scan);
    log("Clear ECM for " + primaryVehicleLabel() + " — Mode 04 only.");
    await resetFunctionalAddressing(scan);
    const emissions = await sendCommand(scan ? scan.CLEAR_EMISSIONS : "04", 2500);
    log(emissions || "(no Mode 04 reply)");
    if (accept(emissions)) log("Clear ECM accepted (Mode 04).");
    else log("Clear ECM inconclusive — Mode 04 did not return a clear accept.");
    log("Rescanning emissions after Clear ECM.");
    await readCodesLive();
  }

  async function clearBcmLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const accepted = await confirmClear("bcm");
    if (!accepted) {
      log("Clear BCM cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    log("Clear BCM for " + primaryVehicleLabel() + " via " + profile.label + ".");
    await resetFunctionalAddressing(scan);
    const targets =
      (scan && typeof scan.allBcmClearTargets === "function" && scan.allBcmClearTargets()) ||
      (scan && scan.GM_BCM_NODES) ||
      [];
    const cleared = await clearModuleTargetsLive({
      targets,
      seedNodes: (answeredNodes || []).filter((node) => scan && scan.isBcmNode && scan.isBcmNode(node)),
      banner: "Clearing BCM via " + profile.label + " — J1850 6C40F1 and CAN 244.",
      successLabel: "Clear BCM",
      alsoPhysical04: false,
      useProtocolFilter: false,
    });
    if (!cleared) log("Clear BCM: no BCM accept on this adapter pass.");
    else log("Clear BCM path accepted.");
    log("Rescanning emissions after Clear BCM.");
    await readCodesLive();
  }

  async function clearVehicleLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const accepted = await confirmClear("abs");
    if (!accepted) {
      log("Clear ABS / EBCM cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    log("Clear ABS / EBCM for " + primaryVehicleLabel() + " via " + profile.label + ".");
    await resetFunctionalAddressing(scan);
    const nodes = [];
    const seen = new Set();
    function addNode(node) {
      const key = String(node?.request || "").toUpperCase();
      if (!key || seen.has(key)) return;
      if (scan && scan.isBcmNode && scan.isBcmNode(node)) return;
      seen.add(key);
      nodes.push(node);
    }
    (answeredNodes || []).forEach(addNode);
    if (scan && typeof scan.allAbsClearTargets === "function") {
      scan.allAbsClearTargets().forEach(addNode);
    } else if (scan && typeof scan.chassisAbsCandidates === "function") {
      scan.chassisAbsCandidates().forEach(addNode);
    } else if (scan && scan.SIERRA_ABS_PROBE_NODES) {
      scan.SIERRA_ABS_PROBE_NODES.forEach(addNode);
    } else if (!nodes.length) {
      (await probeClearNodes()).forEach(addNode);
    }
    answeredNodes = nodes;
    const absCleared = await clearModuleTargetsLive({
      targets: nodes,
      banner:
        "Clearing ABS / EBCM via " +
        profile.label +
        " — J1850 + CAN, read-before-clear (beyond FIXD app). Targets brake, ABS, Stabilitrak, and Traction Control Off warnings. Not TPMS.",
      successLabel: "Clear ABS / EBCM",
      alsoPhysical04: false,
    });
    if (!absCleared) {
      log(absNoAnswerMessage(profile) + " Clear ABS / EBCM did not accept on this pass.");
      showStabilitrakPanel({
        reason: "clear-miss",
        body:
          "Clear ABS did not return clear-accept (54). ABS / BRAKE / Stabilitrak lamps usually stay on until EBCM accepts a clear. Tap Lamps still on for the checklist, or Probe ABS / EBCM and try Clear again.",
      });
    } else {
      log("Clear ABS / EBCM path accepted.");
      if (scan && typeof scan.postClearBrakeLampHint === "function") {
        log(scan.postClearBrakeLampHint());
      }
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "Clear accepted. If ABS / BRAKE / Stabilitrak / Traction Control Off are still lit, they will not drop until you finish the lamp reset (key off → door → 60s → drive >10 mph). Tap Lamps still on — start reset.",
        autoStartReset: true,
      });
    }
    log("Rescanning emissions after Clear ABS / EBCM.");
    await readCodesLive();
  }

  async function runBcmClearCore(scan, profile) {
    const targets =
      (scan && typeof scan.allBcmClearTargets === "function" && scan.allBcmClearTargets()) ||
      (scan && scan.GM_BCM_NODES) ||
      [];
    return clearModuleTargetsLive({
      targets,
      seedNodes: (answeredNodes || []).filter((node) => scan && scan.isBcmNode && scan.isBcmNode(node)),
      banner: "Clearing BCM (DIC / body messages) via " + profile.label + " — J1850 6C40F1 and CAN 244.",
      successLabel: "Clear BCM",
      alsoPhysical04: false,
      useProtocolFilter: false,
    });
  }

  async function runAbsClearCore(scan, profile) {
    const nodes = [];
    const seen = new Set();
    function addNode(node) {
      const key = String(node?.request || "").toUpperCase();
      if (!key || seen.has(key)) return;
      if (scan && scan.isBcmNode && scan.isBcmNode(node)) return;
      seen.add(key);
      nodes.push(node);
    }
    (answeredNodes || []).forEach(addNode);
    if (scan && typeof scan.allAbsClearTargets === "function") {
      scan.allAbsClearTargets().forEach(addNode);
    } else if (scan && typeof scan.chassisAbsCandidates === "function") {
      scan.chassisAbsCandidates().forEach(addNode);
    } else if (scan && scan.SIERRA_ABS_PROBE_NODES) {
      scan.SIERRA_ABS_PROBE_NODES.forEach(addNode);
    } else if (!nodes.length) {
      (await probeClearNodes()).forEach(addNode);
    }
    answeredNodes = nodes;
    return clearModuleTargetsLive({
      targets: nodes,
      banner:
        "Clearing ABS / EBCM via " +
        profile.label +
        " — J1850 + CAN, read-before-clear. Targets brake, ABS, Stabilitrak, Traction Control Off, and related DIC messages. Not TPMS.",
      successLabel: "Clear ABS / EBCM",
      alsoPhysical04: false,
    });
  }

  async function clearDicDashLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const accepted = await confirmClear("dic");
    if (!accepted) {
      log("Clear DIC / dash + ABS cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    if (scan && typeof scan.dicDashClearHint === "function") log(scan.dicDashClearHint());
    log(
      "Clear DIC / dash + ABS for " +
        primaryVehicleLabel() +
        " via " +
        profile.label +
        " — repair does not need to be finished first."
    );
    await resetFunctionalAddressing(scan);
    const bcmCleared = await runBcmClearCore(scan, profile);
    if (!bcmCleared) log("Clear BCM (DIC): no BCM accept on this adapter pass.");
    else log("Clear BCM (DIC / body messages) path accepted.");
    const absCleared = await runAbsClearCore(scan, profile);
    if (!absCleared) {
      log(absNoAnswerMessage(profile) + " Clear ABS / EBCM did not accept on this pass.");
      showStabilitrakPanel({
        reason: "clear-miss",
        body:
          "DIC / ABS clear did not get EBCM clear-accept (54). Message-center and Stabilitrak lamps usually stay on until EBCM accepts. Probe ABS / EBCM and try again, or use StabiliTrak / Traction → Lamps still on.",
      });
    } else {
      log("Clear ABS / EBCM path accepted after DIC clear.");
      if (scan && typeof scan.postClearBrakeLampHint === "function") log(scan.postClearBrakeLampHint());
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "DIC / dash + ABS clear accepted. Tap Turn ON / re-enable to finish Stabilitrak / Traction (key off → door → 60s → drive >10 mph). Codes may return if the DIY repair is still open — that is expected.",
        autoStartReset: true,
      });
    }
    log("Rescanning emissions after Clear DIC / dash + ABS.");
    await readCodesLive();
  }

  async function camCrankRelearnLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const accepted = await confirmClear("relearn");
    if (!accepted) {
      log("Cam / crank relearn cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    const accept = clearAcceptFn(scan);
    const enable = (scan && scan.CASE_LEARN_ENABLE) || "AE04040400000000";
    const keepMs = (scan && scan.CASE_LEARN_KEEPALIVE_MS) || 1800;
    const keepCount = (scan && scan.CASE_LEARN_KEEPALIVE_COUNT) || 45;
    log(
      "Cam / crank relearn for " +
        primaryVehicleLabel() +
        " via " +
        profile.label +
        " — GM Mode AE CASE / CKP variation learn on the scanner."
    );
    await resetFunctionalAddressing(scan);
    log("Reading codes before relearn.");
    await readCodesLive();
    const setup = (scan && typeof scan.caseLearnSetup === "function" && scan.caseLearnSetup()) || [
      "ATD",
      "ATAL",
      "ATS1",
      "ATH1",
      "ATSTFF",
    ];
    const protocols =
      (scan && typeof scan.caseLearnProtocols === "function" && scan.caseLearnProtocols()) || [
        { command: "ATTP2", label: "try J1850 VPW for CASE learn", bus: "j1850" },
        { command: "ATSP2", label: "force J1850 VPW for CASE learn", bus: "j1850" },
      ];
    for (const command of setup) await sendOptional(command, 900);
    let enableAccepted = 0;
    for (const protocol of protocols) {
      log("Relearn protocol " + protocol.command + " (" + protocol.label + ").");
      await sendOptional(protocol.command, 1400);
      if (protocol.bus === "j1850" || /AT(?:TP|SP)2/i.test(protocol.command)) {
        await sendOptional("ATSH6C10F1", 500);
        log("Holding CASE enable (" + enable + ") alive ~" + Math.round((keepCount * keepMs) / 1000) + "s. Warm idle, brake held, then smooth pull to ~4000 rpm until fuel cut — release immediately.");
        for (let i = 0; i < keepCount; i++) {
          const reply = await sendOptional(enable, 1200);
          if (i === 0 || i === keepCount - 1 || i % 10 === 0) {
            log("CASE enable #" + (i + 1) + "/" + keepCount + ": " + (reply || "(no reply)"));
          }
          if (accept(reply) || /\bOK\b|AE|6C/i.test(String(reply || ""))) enableAccepted++;
          await sleep(keepMs);
        }
      } else {
        await sendOptional("ATSH7E0", 500);
        const emissions = await sendOptional(scan ? scan.CLEAR_EMISSIONS : "04", 2500);
        log("CAN assist Clear ECM during relearn: " + (emissions || "(no reply)"));
      }
    }
    for (const command of (scan && scan.RESTORE_HEADER) || []) await sendOptional(command, 400);
    await sendOptional("ATH0", 400);
    if (enableAccepted) {
      log("CASE enable frames were accepted at least once (" + enableAccepted + "). Key off 30s+, then tap Clear ECM and Read codes.");
    } else {
      log(
        "CASE enable got no clear accept on this adapter pass. Still finish the WOT pull if the truck allowed it, key off 30s+, Clear ECM, and re-read. If P0315 remains, retry warm with a charged battery."
      );
    }
    if (scan && typeof scan.postCamCrankRelearnHint === "function") log(scan.postCamCrankRelearnHint());
    log("Rescanning emissions after cam / crank relearn.");
    await readCodesLive();
  }

  function showBluetoothPanel() {
    const card = byId("bluetoothCard");
    if (!card) return;
    if (typeof window.showAtddTab === "function") window.showAtddTab("scan", { scroll: false });
    card.hidden = false;
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  let lampResetTimer = null;
  let lampResetDeadline = 0;

  function stopLampResetTimer() {
    if (lampResetTimer) {
      clearInterval(lampResetTimer);
      lampResetTimer = null;
    }
    lampResetDeadline = 0;
  }

  function renderLampResetSteps(listEl) {
    const scan = global.ATDDVehicleScan;
    const steps =
      (scan && typeof scan.stabilitrakLampResetSteps === "function" && scan.stabilitrakLampResetSteps()) ||
      [];
    if (!listEl) return steps;
    listEl.innerHTML = steps.map((step) => "<li>" + String(step).replace(/</g, "&lt;") + "</li>").join("");
    listEl.hidden = !steps.length;
    return steps;
  }

  function showStabilitrakPanel(options) {
    const opts = options || {};
    const panel = byId("stabilitrakPanel");
    if (!panel) return;
    const body = byId("stabilitrakPanelBody");
    const timer = byId("stabilitrakTimer");
    panel.hidden = false;
    if (body) {
      body.textContent =
        opts.body ||
        "Use Turn ON / re-enable after a stuck Stabilitrak or Traction Off lamp. Use Turn Traction OFF for the intentional dash-button path. Use Lamps still on when ABS / BRAKE stay lit after Clear.";
    }
    if (timer && !opts.autoStartReset) {
      timer.hidden = true;
      timer.textContent = "";
    }
    if (opts.autoStartReset) startLampResetGuide({ skipConfirm: true });
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function hideStabilitrakPanel() {
    stopLampResetTimer();
    const panel = byId("stabilitrakPanel");
    const steps = byId("stabilitrakSteps");
    const timer = byId("stabilitrakTimer");
    if (panel) panel.hidden = true;
    if (steps) {
      steps.hidden = true;
      steps.innerHTML = "";
    }
    if (timer) {
      timer.hidden = true;
      timer.textContent = "";
    }
  }

  async function startLampResetGuide(options) {
    const opts = options || {};
    const scan = global.ATDDVehicleScan;
    if (!opts.skipConfirm) {
      const accepted = await confirmScannerAction({
        title: "Start Stabilitrak / lamp reset?",
        body:
          "ABS and BRAKE often stay lit after Clear until the EBCM power-down self-test finishes on " +
          primaryVehicleLabel() +
          ". This starts the guided key-off / door / 60s / >10 mph checklist. Nothing new is written to the truck until you tap Clear ABS again.",
        note: "If Clear never returned 54, finish Probe ABS + Clear ABS first. Red BRAKE alone can be fluid or parking brake.",
        confirmLabel: "Start lamp reset",
      });
      if (!accepted) {
        log("Stabilitrak lamp reset cancelled.");
        return;
      }
    }
    showStabilitrakPanel({
      body:
        "Lamp reset running. Follow the steps. Clearing codes alone does not drop ABS / Stabilitrak / Traction Control Off telltales.",
    });
    const steps = renderLampResetSteps(byId("stabilitrakSteps"));
    steps.forEach((step, index) => log("Lamp reset " + (index + 1) + "/" + steps.length + ": " + step));
    if (scan && typeof scan.postClearBrakeLampHint === "function") log(scan.postClearBrakeLampHint());
    stopLampResetTimer();
    const waitMs =
      (scan && scan.STABILITRAK_LAMP_WAIT_MS) || 60000;
    lampResetDeadline = Date.now() + waitMs;
    const timer = byId("stabilitrakTimer");
    if (timer) {
      timer.hidden = false;
      const tick = () => {
        const left = Math.max(0, lampResetDeadline - Date.now());
        const sec = Math.ceil(left / 1000);
        timer.textContent =
          sec > 0
            ? "Door / retained-power wait: " + sec + "s left (step 3). Stay key-off with the driver door cycled."
            : "60s wait done. Key ON, start, drive above ~10 mph, then watch the lamps.";
        if (sec <= 0) stopLampResetTimer();
      };
      tick();
      lampResetTimer = setInterval(tick, 500);
    }
    log("Stabilitrak lamp reset guide started (" + Math.round(waitMs / 1000) + "s door wait).");
  }

  async function stabilitrakTurnOn() {
    const scan = global.ATDDVehicleScan;
    const hint =
      (scan && typeof scan.stabilitrakOnHint === "function" && scan.stabilitrakOnHint()) ||
      "Press the dash Traction button again, or finish the lamp reset after Clear ABS accept.";
    const accepted = await confirmScannerAction({
      title: "Turn Stabilitrak / Traction ON?",
      body: hint,
      note: "If ABS / BRAKE are still lit after Clear, continue into the lamp reset guide next.",
      confirmLabel: "Continue — lamp reset",
    });
    if (!accepted) {
      log("Stabilitrak / Traction ON cancelled.");
      return;
    }
    log("Stabilitrak / Traction ON: " + hint);
    await startLampResetGuide({ skipConfirm: true });
  }

  async function stabilitrakTurnOff() {
    const scan = global.ATDDVehicleScan;
    const hint =
      (scan && typeof scan.stabilitrakOffHint === "function" && scan.stabilitrakOffHint()) ||
      "Use the dash Stabilitrak / Traction button for intentional Off.";
    const accepted = await confirmScannerAction({
      title: "Turn Traction Control OFF?",
      body: hint,
      note: "No unverified Mode AE Off write is sent. Confirm after you press the dash button once.",
      confirmLabel: "I pressed the dash button",
    });
    if (!accepted) {
      log("Traction Control OFF cancelled. Nothing was sent.");
      return;
    }
    showStabilitrakPanel({
      body: "Traction Off requested via dash button. Traction Off lamp should be on. Press the same dash button again (or Turn ON) to re-enable.",
    });
    log("Traction Control OFF: " + hint);
  }

  function bindStabilitrakUi() {
    const openBtn = byId("btnBtStabilitrak");
    const onBtn = byId("btnStabilitrakOn");
    const offBtn = byId("btnStabilitrakOff");
    const resetBtn = byId("btnStabilitrakLampReset");
    const hideBtn = byId("btnStabilitrakHide");
    if (openBtn) {
      openBtn.onclick = () => {
        showStabilitrakPanel({});
        log("Opened StabiliTrak / Traction controls for " + primaryVehicleLabel() + ".");
      };
    }
    if (onBtn) onBtn.onclick = () => void stabilitrakTurnOn();
    if (offBtn) offBtn.onclick = () => void stabilitrakTurnOff();
    if (resetBtn) resetBtn.onclick = () => void startLampResetGuide({});
    if (hideBtn) hideBtn.onclick = () => hideStabilitrakPanel();
  }

  function refreshSupportUi() {
    const support = byId("btSupport");
    const gate = byId("btIphoneGate");
    const connect = byId("btnBtConnect");
    const ok = webBluetoothAvailable();
    if (support) {
      support.textContent = ok
        ? "Web Bluetooth ready. Tap Connect (or Scan any BLE device), pick your adapter, then Read codes. On FIXD, Probe/Clear use ATDD's J1850 + CAN ABS path (beyond the FIXD app)."
        : webBluetoothBlockReason();
    }
    if (gate) {
      const isiOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
      if (!ok && isiOS) {
        gate.hidden = false;
        gate.textContent =
          "iPhone web shell cannot use Bluetooth. Keep using Diagnose / Listen / Look / Code here. Live scanning of any ELM327-style BLE OBD-II adapter needs the native DUMMY DIAGNOSTICS TestFlight app — or use Chrome/Edge on Android/desktop for Web Bluetooth.";
      } else {
        gate.hidden = true;
      }
    }
    if (connect) connect.disabled = !ok;
  }

  function bindBluetoothUi() {
    const connect = byId("btnBtConnect");
    const read = byId("btnBtReadCodes");
    const disc = byId("btnBtDisconnect");

    async function startConnect(scanAll) {
      if (busy) return;
      showBluetoothPanel();
      setBusy(true);
      try {
        await connectLive({ scanAll: !!scanAll });
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        log(
          "OBD-II live connect failed:\n" +
            msg +
            "\n\nNo codes were invented. Fix Bluetooth, then tap Connect again — or use Scan any BLE device for adapters with odd names."
        );
        await disconnect();
      } finally {
        setBusy(false);
      }
    }

    if (connect) {
      connect.onclick = () => startConnect(false);
    }
    const scanAllBtn = byId("btnBtScanAll");
    if (scanAllBtn) {
      scanAllBtn.onclick = () => startConnect(true);
    }

    if (read) {
      read.onclick = async () => {
        if (busy) return;
        setBusy(true);
        try {
          await readCodesLive();
        } catch (err) {
          log("Read codes failed: " + (err && err.message ? err.message : err));
        } finally {
          setBusy(false);
        }
      };
    }
    const probeAbs = byId("btnBtProbeAbs");
    if (probeAbs) {
      probeAbs.onclick = async () => {
        if (busy) return;
        setBusy(true);
        try {
          await probeAbsShortLive();
        } catch (err) {
          log("Probe ABS failed: " + (err && err.message ? err.message : err));
        } finally {
          setBusy(false);
        }
      };
    }
    function bindClear(buttonId, runner, label) {
      const button = byId(buttonId);
      if (!button) return;
      button.onclick = async () => {
        if (busy) return;
        setBusy(true);
        try {
          await runner();
        } catch (err) {
          log(label + " failed: " + (err && err.message ? err.message : err));
        } finally {
          setBusy(false);
        }
      };
    }
    bindClear("btnBtClearEcm", clearEcmLive, "Clear ECM");
    bindClear("btnBtClearBcm", clearBcmLive, "Clear BCM");
    bindClear("btnBtClearVehicle", clearVehicleLive, "Clear ABS / EBCM");
    bindClear("btnBtClearDicDash", clearDicDashLive, "Clear DIC / dash + ABS");
    bindClear("btnBtCamCrankRelearn", camCrankRelearnLive, "Cam / crank relearn");
    bindStabilitrakUi();

    if (disc) {
      disc.onclick = async () => {
        setBusy(true);
        await disconnect();
      };
    }

    refreshSupportUi();
    setBusy(false);
  }

  global.ATDDBluetooth = {
    bind: bindBluetoothUi,
    show: showBluetoothPanel,
    claim: FIXD_CLAIM,
    parseMode03Response,
    decodeDtcPair,
    resetSession: disconnect,
  };
})(window);
