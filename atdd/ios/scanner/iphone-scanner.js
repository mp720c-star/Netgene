import { capacitorBleAvailable, createCapacitorBleTransport, formatBlePayloadDiagnostic } from "../tools/js/capacitor-ble-transport.js";
import { FIXD_COMPATIBILITY } from "../tools/js/obd-command-guard.js";
import { storedCodes } from "./stored-codes.js";

// Proven FIXD / ELM327-class setup from the last working TestFlight Mode 03 path.
// Do not flip ATH0→ATH1 or enable ATL1/ATCAF1 here — that broke code reads on FIXD.
const ELM_ADAPTER_INIT = Object.freeze(["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]);

const el = (id) => document.getElementById(id);
const panel = el("bluetoothCard");
const field = el("codes");
const connect = el("btnBtConnect");
const read = el("btnBtReadCodes");
const probeAbsBtn = el("btnBtProbeAbs");
const clear = el("btnBtClearVehicle");
const clearEcmBtn = el("btnBtClearEcm");
const clearBcmBtn = el("btnBtClearBcm");
const clearDicBtn = el("btnBtClearDicDash");
const relearnBtn = el("btnBtCamCrankRelearn");
const disconnect = el("btnBtDisconnect");
const scanAll = el("btnBtScanAll");
const output = el("btLog");
let active;
let ready = false;
let adapterReady = false;
let busy = false;
let available = false;
let answeredNodes = [];
let lastMilOn = false;
let adapterProfile = null;
let adapterIdentity = "";
let adapterDeviceName = "";

function scanApi() {
  const api = window.ATDDVehicleScan;
  if (!api) throw new Error("Vehicle scan parser is missing from this build.");
  return api;
}

function primaryVehicleLabel() {
  try {
    const v = window.ATDDVehicleScan && window.ATDDVehicleScan.PRIMARY_VEHICLE;
    if (v && v.label) return v.label;
  } catch (_) {
    /* launch must not die if the scan parser is late or incomplete */
  }
  return "2008 GMC Sierra 1500 SLT flex-fuel (GMT900)";
}

function setText(node, value) {
  if (node) node.textContent = value;
}

function readout() {
  return typeof window !== "undefined" ? window.ATDDScanReadout : null;
}

function releaseGates() {
  return (typeof window !== "undefined" && window.ATDD_RELEASE_GATES) || {};
}

function vehicleWritesAllowed() {
  const gates = releaseGates();
  // Explicit App Store candidate: fail closed unless writes are flipped on.
  if (gates.channel === "app-store-candidate") {
    return gates.allow_unverified_vehicle_writes === true;
  }
  // TestFlight / missing gates: keep clears available (build 50 behavior).
  if (Object.prototype.hasOwnProperty.call(gates, "allow_unverified_vehicle_writes")) {
    return gates.allow_unverified_vehicle_writes === true;
  }
  return true;
}

function buttons() {
  const writes = vehicleWritesAllowed();
  if (connect) connect.disabled = busy || !available || Boolean(active);
  if (scanAll) scanAll.disabled = busy || !available || Boolean(active);
  if (read) read.disabled = busy || !ready;
  if (probeAbsBtn) probeAbsBtn.disabled = busy || !ready;
  if (clear) clear.disabled = busy || !ready || !writes;
  if (clearEcmBtn) clearEcmBtn.disabled = busy || !ready || !writes;
  if (clearBcmBtn) clearBcmBtn.disabled = busy || !ready || !writes;
  if (clearDicBtn) clearDicBtn.disabled = busy || !ready || !writes;
  if (relearnBtn) relearnBtn.disabled = busy || !ready || !writes;
  if (disconnect) disconnect.disabled = busy || !ready;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function refreshAdapterProfile() {
  try {
    const api = window.ATDDVehicleScan;
    if (api && typeof api.classifyAdapter === "function") {
      adapterProfile = api.classifyAdapter(adapterDeviceName, adapterIdentity);
      return adapterProfile;
    }
  } catch (_) {
    /* cold start */
  }
  adapterProfile = { id: "generic", label: "generic ELM-class", absCapable: true };
  return adapterProfile;
}

function absNoAnswerMessage(profile) {
  try {
    const api = window.ATDDVehicleScan;
    if (api && typeof api.absNoAnswerMessage === "function") {
      return api.absNoAnswerMessage(profile);
    }
  } catch (_) {
    /* cold start */
  }
  return "DUMMY DIAGNOSTICS tried J1850 VPW + CAN EBCM on this adapter with no ABS answer.";
}

function log(message) {
  if (!output) return;
  output.textContent += (output.textContent ? "\n" : "") + message;
  output.scrollTop = output.scrollHeight;
}

async function release(scanner) {
  if (active === scanner) {
    active = undefined;
    ready = false;
    adapterReady = false;
    answeredNodes = [];
    lastMilOn = false;
    adapterProfile = null;
    adapterIdentity = "";
    adapterDeviceName = "";
  }
  if (scanner) await scanner.disconnect();
}

async function perform(action) {
  if (busy) return;
  busy = true;
  buttons();
  try {
    await action();
  } catch (error) {
    log(error?.message || String(error));
    await release(active);
  } finally {
    busy = false;
    buttons();
  }
}

async function sendLogged(scanner, command, timeoutMs) {
  log("> " + command);
  const reply = await scanner.send(command, { timeoutMs });
  log(String(reply).trim());
  if (active !== scanner) throw new Error("Scanner disconnected.");
  return reply;
}

async function sendOptional(scanner, command, timeoutMs) {
  try {
    return await sendLogged(scanner, command, timeoutMs);
  } catch (error) {
    log(command + " failed: " + (error?.message || error) + ". Continuing.");
    if (active !== scanner) throw new Error("Scanner disconnected.");
    return "";
  }
}

async function prepareAdapter(scanner) {
  log("Sending ELM adapter setup (ATZ, ATE0, ATL0, ATS0, ATH0, ATSP0). Dongle only — not Mode 04.");
  for (const cmd of ELM_ADAPTER_INIT) {
    await sendOptional(scanner, cmd, cmd === "ATZ" ? 8000 : 4000);
  }
  adapterReady = true;
}

async function restoreFunctional(scanner) {
  const api = scanApi();
  for (const command of api.RESTORE_HEADER) await sendOptional(scanner, command, 2500);
  await sendOptional(scanner, "ATH0", 2500);
}

function showCodes(codes, reply, label) {
  const list = Array.from(new Set((codes || []).filter(Boolean)));
  field.value = list.join("\n");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  const api = readout();
  if (api) api.showScanReadout({ ok: true, codes: list, reply });
  if (list.length) {
    log((label || "Codes") + " from the vehicle: " + list.join(", ") + ".");
  } else {
    log((label || "The vehicle") + " reported no fault codes.");
  }
  return list;
}

function mergeUnique(target, more) {
  for (const code of more || []) {
    if (code && !target.includes(code)) target.push(code);
  }
  return target;
}

function rememberNode(node) {
  if (!node?.request) return;
  if (answeredNodes.some((item) => item.request === node.request)) return;
  answeredNodes.push({
    request: node.request,
    response: node.response,
    label: node.label || "",
  });
}

async function readModeFamily(scanner, command, label, timeoutMs) {
  log("Requesting " + label + " (" + command + ").");
  const reply = await sendOptional(scanner, command, timeoutMs || 12000);
  if (!reply) return { codes: [], reply: "" };
  try {
    const codes = storedCodes(reply);
    return { codes, reply };
  } catch (error) {
    log(label + " parse: " + (error?.message || error));
    const api = readout();
    if (api && command === "03") {
      api.showScanReadout({ ok: false, reply, error: error?.message || String(error) });
    }
    return { codes: [], reply, error };
  }
}

async function readModuleStepsSafe(scanner, node, sections, prefix) {
  const api = scanApi();
  const steps = api.MODULE_READS_SAFE || [
    { command: "03", timeoutMs: 2500, label: "stored codes" },
    { command: "07", timeoutMs: 2500, label: "pending codes" },
  ];
  let nodeAnswered = false;
  for (const step of steps) {
    // No 1902FF / 1003 here — extended session and long UDS probes upset some GMT900 trucks mid-scan.
    const reply = await sendOptional(scanner, step.command, step.timeoutMs || 2500);
    sections.push({
      label: (prefix ? prefix + " " : "") + (node.label || node.response) + " " + step.label,
      raw: reply,
    });
    if (api.replyHasVehicleData(reply)) nodeAnswered = true;
  }
  return nodeAnswered;
}

/** ABS/EBCM path: J1850 VPW + CAN. Beyond FIXD-app ABS on the same adapter. */
async function probeAbsShort(scanner, sections) {
  const api = scanApi();
  const profile = adapterProfile || refreshAdapterProfile();
  const protocols =
    (typeof api.ebcmProtocolsFor === "function" && api.ebcmProtocolsFor(profile)) ||
    api.FIXD_EBCM_PROTOCOLS ||
    api.CHASSIS_EBCM_PROTOCOLS ||
    [{ command: "ATSP0", label: "adapter auto protocol", bus: "can" }];
  const setup =
    (typeof api.ebcmSetupFor === "function" && api.ebcmSetupFor(profile)) ||
    (profile && profile.id === "fixd"
      ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF0"]
      : ["ATH1", "ATAL", "ATCAF0", "ATSTFF"]);
  const looksAbs =
    typeof api.replyLooksLikeAbs === "function" ? api.replyLooksLikeAbs : api.replyHasVehicleData;
  const silent =
    typeof api.isSilentBusReply === "function"
      ? api.isSilentBusReply
      : (reply) => !String(reply || "").trim() || /\bNO DATA\b|\bUNABLE TO CONNECT\b|\b\?\b/i.test(String(reply));
  const budgetMs = api.ABS_PROBE_BUDGET_MS || 60000;
  const silentLimit = api.ABS_SILENT_NODE_LIMIT || 3;
  const deadline = Date.now() + budgetMs;
  const answered = [];
  const seen = new Set();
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
  for (const command of setup) await sendOptional(scanner, command, 2000);
  protocolLoop: for (let p = 0; p < protocols.length; p++) {
    if (api.budgetExceeded ? api.budgetExceeded(deadline) : Date.now() >= deadline) {
      timedOut = true;
      break;
    }
    const protocol = protocols[p];
    const nodes =
      (typeof api.ebcmNodesFor === "function" && api.ebcmNodesFor(protocol, profile)) ||
      api.SIERRA_ABS_PROBE_NODES ||
      api.GM_CANDIDATE_NODES ||
      [];
    log("Protocol " + protocol.command + " (" + protocol.label + ") — " + nodes.length + " targets.");
    await sendOptional(scanner, protocol.command, 4000);
    let consecutiveSilent = 0;
    for (let index = 0; index < nodes.length; index++) {
      if (api.budgetExceeded ? api.budgetExceeded(deadline) : Date.now() >= deadline) {
        timedOut = true;
        break protocolLoop;
      }
      const node = nodes[index];
      const attempts =
        typeof api.ebcmHeaderAttempts === "function"
          ? api.ebcmHeaderAttempts(node, profile)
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
        for (const command of attempt.commands || []) {
          await sendOptional(scanner, command, 2000);
        }
        const steps =
          (typeof api.ebcmReadsFor === "function" && api.ebcmReadsFor(node)) ||
          api.MODULE_READS_SAFE ||
          [];
        let attemptSilent = true;
        for (const step of steps) {
          const reply = await sendOptional(scanner, step.command, Math.min(step.timeoutMs || 2500, 5000));
          sections.push({
            label: (protocol.command + " " + (node.label || node.request) + " " + step.label).trim(),
            raw: reply,
          });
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
        // CRA already proved the bus is silent — skip soft ATSH duplicate.
        if (attemptSilent && a === 0 && attempts.length > 1) {
          log("Silent bus on " + attempt.label + " — skipping remaining header attempts for this node.");
          break;
        }
      }
      if (nodeAnswered) {
        consecutiveSilent = 0;
        const key = String(node.request || "").toUpperCase();
        if (!seen.has(key)) {
          seen.add(key);
          answered.push({
            request: node.request,
            response: node.response,
            label: node.label || "",
            bus: node.bus || "",
          });
          rememberNode(node);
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
      } else {
        consecutiveSilent = 0;
      }
    }
    if (answered.length) {
      log("EBCM/ABS answered under " + protocol.command + " — skipping remaining protocols.");
      break;
    }
  }
  await restoreFunctional(scanner);
  if (timedOut && !answered.length) {
    log(typeof api.absBudgetMessage === "function" ? api.absBudgetMessage("probe") : absNoAnswerMessage(profile));
  }
  return answered;
}

/** Default Read codes: emissions only. Stops before the bus thrash that was cranking/upsetting the truck. */
async function readVehicle() {
  if (!ready) return;
  await perform(async () => {
    const scanner = active;
    log("Quick emissions read for " + primaryVehicleLabel() + ". Key on, engine off. ABS is a separate button.");
    await prepareAdapter(scanner);

    const stored = await readModeFamily(scanner, "03", "stored codes", 12000);
    if (stored.error && !stored.codes.length && /incomplete|did not reply|rejected/i.test(stored.error.message || stored.error)) {
      throw new Error(stored.error.message || String(stored.error));
    }
    let codes = showCodes(stored.codes, stored.reply, "Stored codes");

    const pending = await readModeFamily(scanner, "07", "pending codes", 10000);
    codes = showCodes(mergeUnique(codes, pending.codes), [stored.reply, pending.reply].filter(Boolean).join("\n"), "Stored/pending codes");

    const permanent = await readModeFamily(scanner, "0A", "permanent codes", 8000);
    codes = showCodes(
      mergeUnique(codes, permanent.codes),
      [stored.reply, pending.reply, permanent.reply].filter(Boolean).join("\n"),
      "Codes"
    );

    const statusReply = await sendOptional(scanner, "0101", 6000);
    lastMilOn = /41\s*01\s*[8-9A-F]/i.test(String(statusReply).replace(/\s+/g, ""));
    if (statusReply) {
      log(
        lastMilOn
          ? "Engine / MIL status: on (at least one computer)."
          : "Engine / MIL status: off on answering computers."
      );
    }

    await restoreFunctional(scanner);
    log("Emissions read finished. Truck bus left at functional OBD address — no deep module sweep.");

    if (!codes.length) {
      if (!lastMilOn) {
        log(
          "No engine codes and MIL off — Clear ECM will not change a check-engine light that is already off. " +
            "If the brake / ABS light is on, tap Probe ABS / EBCM, then Clear ABS / EBCM (DUMMY DIAGNOSTICS uses J1850 + CAN on FIXD)."
        );
      } else {
        log("MIL looks on but Mode 03/07 returned no codes.");
      }
    } else {
      log("Tap Clear ECM for Mode 04, Clear BCM for body codes, or Clear ABS / EBCM for brake / traction.");
    }
  });
}

async function probeAbsOnly() {
  if (!ready) return;
  await perform(async () => {
    const scanner = active;
    await prepareAdapter(scanner);
    const sections = [];
    const hits = await probeAbsShort(scanner, sections);
    const report = scanApi().buildReport(sections);
    if (report.uniqueCodes.length) {
      const existing = field.value.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      showCodes(mergeUnique(existing, report.uniqueCodes), sections.map((s) => s.raw).join("\n"), "Codes incl. ABS");
    }
    const api = readout();
    if (api && (report.chassisCodes.length || report.answered)) {
      api.showScanReadout({
        ok: true,
        codes: report.uniqueCodes,
        reply: sections.map((s) => s.raw).join("\n"),
        report,
      });
    }
    const profile = adapterProfile || refreshAdapterProfile();
    if (report.chassisCodes.length) {
      log(
        "ABS codes clear targets: " +
          report.chassisCodes.join(", ") +
          ". Tap Clear ABS / EBCM."
      );
    } else if (hits.length) {
      log("ABS/EBCM answered but returned no C-codes. Clear can still try module erase.");
    } else {
      log(absNoAnswerMessage(profile));
    }
  });
}

function confirmScannerAction(options) {
  const opts = options || {};
  const title = opts.title || "Confirm scanner action?";
  const body =
    opts.body ||
    ("Run this scanner action on " + primaryVehicleLabel() + "? Park, key on, engine off.");
  const note = opts.note || "Nothing is sent until you confirm.";
  const confirmLabel = opts.confirmLabel || "Confirm";
  const dialog = el("clearCodesDialog");
  const confirmBtn = el("btnClearVehicleConfirm");
  const cancelBtn = el("btnClearVehicleCancel");
  const titleEl = el("clearCodesDialogTitle");
  const bodyEl = el("clearCodesDialogBody");
  const noteEl = el("clearCodesDialogNote");
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.textContent = body;
  if (noteEl) noteEl.textContent = note;
  if (confirmBtn) setText(confirmBtn, confirmLabel);
  if (!dialog || typeof dialog.showModal !== "function" || !confirmBtn) {
    return Promise.resolve(window.confirm(title + "\n\n" + body));
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      confirmBtn.removeEventListener("click", onConfirm);
      if (cancelBtn) cancelBtn.removeEventListener("click", onCancel);
      dialog.removeEventListener("cancel", onCancel);
      if (dialog.open) dialog.close();
      resolve(value);
    };
    const onConfirm = (event) => {
      event.preventDefault();
      finish(true);
    };
    const onCancel = () => finish(false);
    confirmBtn.addEventListener("click", onConfirm);
    if (cancelBtn) cancelBtn.addEventListener("click", onCancel);
    dialog.addEventListener("cancel", onCancel);
    dialog.showModal();
  });
}

function confirmClear(kind) {
  if (!vehicleWritesAllowed()) {
    log(
      "Vehicle-changing commands are disabled on this App Store candidate until Michael records physical verification and re-enables ATDD_RELEASE_GATES.allow_unverified_vehicle_writes."
    );
    return Promise.resolve(false);
  }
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
  if (kind === "relearn") {
    return confirmScannerAction({
      title: "Run cam / crank relearn?",
      body:
        "Starts the scanner CASE / CKP variation learn on " +
        vehicle +
        ". Warm engine, clear area, block wheels, hold the brake, then a smooth pull to about 4000 rpm until fuel cut. Keep people clear of the front of the vehicle.",
      note: "DUMMY DIAGNOSTICS keeps GM Mode AE CASE enable alive while you do the pull, then you Clear ECM and re-read.",
      confirmLabel: "Cam / crank relearn",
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

function clearAccepted(reply) {
  const api = typeof window !== "undefined" ? window.ATDDVehicleScan : null;
  if (api && typeof api.clearAccepted === "function") return api.clearAccepted(reply);
  const text = String(reply || "").toUpperCase();
  if (!text.trim()) return false;
  if (/\bNO DATA\b|\bUNABLE TO CONNECT\b|\bCAN ERROR\b|\b\?\b/.test(text)) return false;
  const compact = text.replace(/[^0-9A-F]/g, "");
  if (/7F14|7F04/.test(compact)) return false;
  if (/44|54/.test(compact)) return true;
  return /\bOK\b/.test(text) && !/7F/.test(compact);
}

async function clearModuleTargets(scanner, api, profile, options) {
  const opts = options || {};
  const clearTargets = [];
  const seen = new Set();
  function addTarget(node) {
    const key = String(node.request || "").toUpperCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    clearTargets.push(node);
  }
  (opts.seedNodes || []).forEach(addTarget);
  (opts.targets || []).forEach(addTarget);
  if (!clearTargets.length) return 0;
  const protocols =
    opts.protocols ||
    (typeof api.ebcmProtocolsFor === "function" && api.ebcmProtocolsFor(profile)) ||
    api.FIXD_EBCM_PROTOCOLS ||
    api.CHASSIS_EBCM_PROTOCOLS ||
    [{ command: "ATSP0", label: "adapter auto protocol", bus: "can" }];
  const setup =
    opts.setup ||
    (typeof api.ebcmSetupFor === "function" && api.ebcmSetupFor(profile)) ||
    (profile && profile.id === "fixd"
      ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF0"]
      : ["ATH1", "ATAL", "ATCAF0", "ATSTFF"]);
  const budgetMs = opts.budgetMs || api.ABS_CLEAR_BUDGET_MS || 90000;
  const silentLimit = api.ABS_SILENT_NODE_LIMIT || 3;
  const silent =
    typeof api.isSilentBusReply === "function"
      ? api.isSilentBusReply
      : (reply) => !String(reply || "").trim() || /\bNO DATA\b|\bUNABLE TO CONNECT\b|\b\?\b/i.test(String(reply));
  const deadline = Date.now() + budgetMs;
  log(
    (opts.banner || ("Clearing modules via " + profile.label + ".")) +
      " Cap " +
      Math.round(budgetMs / 1000) +
      "s."
  );
  let clearedCount = 0;
  let timedOut = false;
  for (const command of setup) await sendOptional(scanner, command, 2000);
  outer: for (const protocol of protocols) {
    if (api.budgetExceeded ? api.budgetExceeded(deadline) : Date.now() >= deadline) {
      timedOut = true;
      break;
    }
    const protocolNodes =
      opts.useProtocolFilter === false
        ? clearTargets
        : (typeof api.ebcmNodesFor === "function" && api.ebcmNodesFor(protocol, profile)) || clearTargets;
    const targets = protocolNodes.filter((node) =>
      clearTargets.some((n) => String(n.request).toUpperCase() === String(node.request).toUpperCase())
    );
    const useNodes = targets.length ? targets : clearTargets;
    log("Clear protocol " + protocol.command + " (" + protocol.label + ") — " + useNodes.length + " targets.");
    await sendOptional(scanner, protocol.command, 4000);
    let consecutiveSilent = 0;
    for (const node of useNodes) {
      if (api.budgetExceeded ? api.budgetExceeded(deadline) : Date.now() >= deadline) {
        timedOut = true;
        break outer;
      }
      const attempts =
        typeof api.ebcmHeaderAttempts === "function"
          ? api.ebcmHeaderAttempts(node, profile)
          : [{ label: "soft ATSH", commands: ["ATSH" + node.request] }];
      const clearCmds =
        (typeof api.ebcmClearCommandsFor === "function" && api.ebcmClearCommandsFor(node)) ||
        [api.CLEAR_MODULE || "14FFFFFF"];
      const preReads = (typeof api.ebcmReadsFor === "function" && api.ebcmReadsFor(node)) || [];
      let nodeAccepted = false;
      let nodeSilent = true;
      for (let a = 0; a < attempts.length; a++) {
        const attempt = attempts[a];
        for (const command of attempt.commands || []) await sendOptional(scanner, command, 2000);
        for (const step of preReads) {
          const pre = await sendOptional(scanner, step.command, Math.min(step.timeoutMs || 3000, 5000));
          if (!silent(pre)) nodeSilent = false;
        }
        await sendOptional(scanner, "3E00", 1500);
        for (const clearCmd of clearCmds) {
          const cleared = await sendOptional(scanner, clearCmd, 5000);
          if (!silent(cleared)) nodeSilent = false;
          if (clearAccepted(cleared)) {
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
        // Mode 04 belongs on Clear ECM only — do not spray it at every ABS node.
        if (opts.alsoPhysical04) {
          const physical04 = await sendOptional(scanner, api.CLEAR_EMISSIONS, 4000);
          if (clearAccepted(physical04)) {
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
  await restoreFunctional(scanner);
  if (timedOut && !clearedCount) {
    log(typeof api.absBudgetMessage === "function" ? api.absBudgetMessage("clear") : "Clear ABS timed out with no accept.");
  }
  return clearedCount;
}

async function clearEcm() {
  if (!ready) return;
  const accepted = await confirmClear("ecm");
  if (!accepted) {
    log("Clear ECM cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    log("Clear ECM for " + primaryVehicleLabel() + " — Mode 04 only.");
    await prepareAdapter(scanner);
    await restoreFunctional(scanner);
    let emissions = await sendOptional(scanner, api.CLEAR_EMISSIONS, 8000);
    if (!clearAccepted(emissions)) {
      await prepareAdapter(scanner);
      await restoreFunctional(scanner);
      emissions = await sendLogged(scanner, api.CLEAR_EMISSIONS, 8000);
    }
    if (clearAccepted(emissions)) log("Clear ECM accepted (Mode 04).");
    else log("Clear ECM inconclusive.");
    log("Rescanning emissions after Clear ECM.");
    await prepareAdapter(scanner);
    const afterStored = await readModeFamily(scanner, "03", "stored codes after clear", 10000);
    const afterPending = await readModeFamily(scanner, "07", "pending codes after clear", 8000);
    showCodes(
      mergeUnique(afterStored.codes.slice(), afterPending.codes),
      [afterStored.reply, afterPending.reply].filter(Boolean).join("\n"),
      "After Clear ECM"
    );
  });
}

async function clearBcm() {
  if (!ready) return;
  const accepted = await confirmClear("bcm");
  if (!accepted) {
    log("Clear BCM cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const profile = adapterProfile || refreshAdapterProfile();
    log("Clear BCM for " + primaryVehicleLabel() + " via " + profile.label + ".");
    await prepareAdapter(scanner);
    const targets =
      (typeof api.allBcmClearTargets === "function" && api.allBcmClearTargets()) || api.GM_BCM_NODES || [];
    const cleared = await clearModuleTargets(scanner, api, profile, {
      targets,
      seedNodes: answeredNodes.filter((node) => api.isBcmNode && api.isBcmNode(node)),
      banner: "Clearing BCM via " + profile.label + " — J1850 6C40F1 and CAN 244.",
      successLabel: "Clear BCM",
      alsoPhysical04: false,
      useProtocolFilter: false,
    });
    if (!cleared) log("Clear BCM: no BCM accept on this adapter pass.");
    else log("Clear BCM path accepted.");
  });
}

async function clearVehicle() {
  if (!ready) return;
  const accepted = await confirmClear("abs");
  if (!accepted) {
    log("Clear ABS / EBCM cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const profile = adapterProfile || refreshAdapterProfile();
    log("Clear ABS / EBCM for " + primaryVehicleLabel() + " via " + profile.label + ".");

    await prepareAdapter(scanner);
    await restoreFunctional(scanner);

    const clearTargets = [];
    const seen = new Set();
    function addTarget(node) {
      const key = String(node.request || "").toUpperCase();
      if (!key || seen.has(key)) return;
      if (api.isBcmNode && api.isBcmNode(node)) return;
      seen.add(key);
      clearTargets.push(node);
    }
    answeredNodes.forEach(addTarget);
    if (typeof api.allAbsClearTargets === "function") {
      api.allAbsClearTargets().forEach(addTarget);
    } else {
      (api.SIERRA_ABS_PROBE_NODES || api.GM_CANDIDATE_NODES || []).forEach(addTarget);
      (api.GM_J1850_NODES || []).forEach(addTarget);
    }

    const absCleared = await clearModuleTargets(scanner, api, profile, {
      targets: clearTargets,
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
      if (typeof api.postClearBrakeLampHint === "function") log(api.postClearBrakeLampHint());
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "Clear accepted. If ABS / BRAKE / Stabilitrak / Traction Control Off are still lit, they will not drop until you finish the lamp reset (key off → door → 60s → drive >10 mph). Tap Lamps still on — start reset.",
        autoStartReset: true,
      });
    }

    log("Rescanning emissions after Clear ABS / EBCM.");
    await prepareAdapter(scanner);
    const afterStored = await readModeFamily(scanner, "03", "stored codes after clear", 10000);
    const afterPending = await readModeFamily(scanner, "07", "pending codes after clear", 8000);
    showCodes(
      mergeUnique(afterStored.codes.slice(), afterPending.codes),
      [afterStored.reply, afterPending.reply].filter(Boolean).join("\n"),
      "After Clear ABS / EBCM"
    );
  });
}

async function clearDicDash() {
  if (!ready) return;
  const accepted = await confirmClear("dic");
  if (!accepted) {
    log("Clear DIC / dash + ABS cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const profile = adapterProfile || refreshAdapterProfile();
    if (typeof api.dicDashClearHint === "function") log(api.dicDashClearHint());
    log(
      "Clear DIC / dash + ABS for " +
        primaryVehicleLabel() +
        " via " +
        profile.label +
        " — repair does not need to be finished first."
    );
    await prepareAdapter(scanner);
    const bcmTargets =
      (typeof api.allBcmClearTargets === "function" && api.allBcmClearTargets()) || api.GM_BCM_NODES || [];
    const bcmCleared = await clearModuleTargets(scanner, api, profile, {
      targets: bcmTargets,
      seedNodes: answeredNodes.filter((node) => api.isBcmNode && api.isBcmNode(node)),
      banner: "Clearing BCM (DIC / body messages) via " + profile.label + " — J1850 6C40F1 and CAN 244.",
      successLabel: "Clear BCM",
      alsoPhysical04: false,
      useProtocolFilter: false,
    });
    if (!bcmCleared) log("Clear BCM (DIC): no BCM accept on this adapter pass.");
    else log("Clear BCM (DIC / body messages) path accepted.");

    const clearTargets = [];
    const seen = new Set();
    function addTarget(node) {
      const key = String(node.request || "").toUpperCase();
      if (!key || seen.has(key)) return;
      if (api.isBcmNode && api.isBcmNode(node)) return;
      seen.add(key);
      clearTargets.push(node);
    }
    answeredNodes.forEach(addTarget);
    if (typeof api.allAbsClearTargets === "function") {
      api.allAbsClearTargets().forEach(addTarget);
    } else {
      (api.SIERRA_ABS_PROBE_NODES || api.GM_CANDIDATE_NODES || []).forEach(addTarget);
      (api.GM_J1850_NODES || []).forEach(addTarget);
    }
    const absCleared = await clearModuleTargets(scanner, api, profile, {
      targets: clearTargets,
      banner:
        "Clearing ABS / EBCM via " +
        profile.label +
        " — J1850 + CAN, read-before-clear. Targets brake, ABS, Stabilitrak, Traction Control Off, and related DIC messages. Not TPMS.",
      successLabel: "Clear ABS / EBCM",
      alsoPhysical04: false,
    });
    if (!absCleared) {
      log(absNoAnswerMessage(profile) + " Clear ABS / EBCM did not accept on this pass.");
      showStabilitrakPanel({
        reason: "clear-miss",
        body:
          "DIC / ABS clear did not get EBCM clear-accept (54). Message-center and Stabilitrak lamps usually stay on until EBCM accepts. Probe ABS / EBCM and try again, or use StabiliTrak / Traction → Lamps still on.",
      });
    } else {
      log("Clear ABS / EBCM path accepted after DIC clear.");
      if (typeof api.postClearBrakeLampHint === "function") log(api.postClearBrakeLampHint());
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "DIC / dash + ABS clear accepted. Tap Turn ON / re-enable to finish Stabilitrak / Traction (key off → door → 60s → drive >10 mph). Codes may return if the DIY repair is still open — that is expected.",
        autoStartReset: true,
      });
    }
    log("Rescanning emissions after Clear DIC / dash + ABS.");
    await prepareAdapter(scanner);
    const afterStored = await readModeFamily(scanner, "03", "stored codes after DIC clear", 10000);
    const afterPending = await readModeFamily(scanner, "07", "pending codes after DIC clear", 8000);
    showCodes(
      mergeUnique(afterStored.codes.slice(), afterPending.codes),
      [afterStored.reply, afterPending.reply].filter(Boolean).join("\n"),
      "After Clear DIC / dash + ABS"
    );
  });
}

async function camCrankRelearn() {
  if (!ready) return;
  const accepted = await confirmClear("relearn");
  if (!accepted) {
    log("Cam / crank relearn cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const profile = adapterProfile || refreshAdapterProfile();
    const enable = api.CASE_LEARN_ENABLE || "AE04040400000000";
    const keepMs = api.CASE_LEARN_KEEPALIVE_MS || 1800;
    const keepCount = api.CASE_LEARN_KEEPALIVE_COUNT || 45;
    log(
      "Cam / crank relearn for " +
        primaryVehicleLabel() +
        " via " +
        profile.label +
        " — GM Mode AE CASE / CKP variation learn on the scanner."
    );
    await prepareAdapter(scanner);
    log("Reading codes before relearn.");
    const beforeStored = await readModeFamily(scanner, "03", "stored codes before relearn", 10000);
    const beforePending = await readModeFamily(scanner, "07", "pending codes before relearn", 8000);
    showCodes(
      mergeUnique(beforeStored.codes.slice(), beforePending.codes),
      [beforeStored.reply, beforePending.reply].filter(Boolean).join("\n"),
      "Before relearn"
    );
    const setup = (typeof api.caseLearnSetup === "function" && api.caseLearnSetup()) || [
      "ATD",
      "ATAL",
      "ATS1",
      "ATH1",
      "ATSTFF",
    ];
    const protocols =
      (typeof api.caseLearnProtocols === "function" && api.caseLearnProtocols()) || [
        { command: "ATTP2", label: "try J1850 VPW for CASE learn", bus: "j1850" },
        { command: "ATSP2", label: "force J1850 VPW for CASE learn", bus: "j1850" },
      ];
    for (const command of setup) await sendOptional(scanner, command, 2000);
    let enableAccepted = 0;
    for (const protocol of protocols) {
      log("Relearn protocol " + protocol.command + " (" + protocol.label + ").");
      await sendOptional(scanner, protocol.command, 4000);
      if (protocol.bus === "j1850" || /AT(?:TP|SP)2/i.test(protocol.command)) {
        await sendOptional(scanner, "ATSH6C10F1", 2000);
        log(
          "Holding CASE enable (" +
            enable +
            ") alive ~" +
            Math.round((keepCount * keepMs) / 1000) +
            "s. Warm idle, brake held, then smooth pull to ~4000 rpm until fuel cut — release immediately."
        );
        let protocolHits = 0;
        for (let i = 0; i < keepCount; i++) {
          const reply = await sendOptional(scanner, enable, 2000);
          if (i === 0 || i === keepCount - 1 || i % 10 === 0) {
            log("CASE enable #" + (i + 1) + "/" + keepCount + ": " + (reply || "(no reply)"));
          }
          if (clearAccepted(reply) || /\bOK\b|AE|6C/i.test(String(reply || ""))) {
            enableAccepted++;
            protocolHits++;
          }
          await sleep(keepMs);
        }
        // First J1850 protocol that kept CASE alive is enough — do not run a second full keepalive.
        if (protocolHits > 0) {
          log("CASE enable accepted under " + protocol.command + " — skipping remaining relearn protocols.");
          break;
        }
      } else {
        await sendOptional(scanner, "ATSH7E0", 2000);
        const emissions = await sendOptional(scanner, api.CLEAR_EMISSIONS, 8000);
        log("CAN assist Clear ECM during relearn: " + (emissions || "(no reply)"));
      }
    }
    await restoreFunctional(scanner);
    if (enableAccepted) {
      log(
        "CASE enable frames were accepted at least once (" +
          enableAccepted +
          "). Key off 30s+, then tap Clear ECM and Read codes."
      );
    } else {
      log(
        "CASE enable got no clear accept on this adapter pass. Still finish the WOT pull if the truck allowed it, key off 30s+, Clear ECM, and re-read. If P0315 remains, retry warm with a charged battery."
      );
    }
    if (typeof api.postCamCrankRelearnHint === "function") log(api.postCamCrankRelearnHint());
    log("Rescanning emissions after cam / crank relearn.");
    await prepareAdapter(scanner);
    const afterStored = await readModeFamily(scanner, "03", "stored codes after relearn", 10000);
    const afterPending = await readModeFamily(scanner, "07", "pending codes after relearn", 8000);
    showCodes(
      mergeUnique(afterStored.codes.slice(), afterPending.codes),
      [afterStored.reply, afterPending.reply].filter(Boolean).join("\n"),
      "After relearn"
    );
  });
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
  let steps = [];
  try {
    const api = scanApi();
    if (api && typeof api.stabilitrakLampResetSteps === "function") steps = api.stabilitrakLampResetSteps() || [];
  } catch (_) {
    steps = [];
  }
  if (!listEl) return steps;
  listEl.innerHTML = steps.map((step) => "<li>" + String(step).replace(/</g, "&lt;") + "</li>").join("");
  listEl.hidden = !steps.length;
  return steps;
}

function showStabilitrakPanel(options) {
  const opts = options || {};
  const panelEl = el("stabilitrakPanel");
  if (!panelEl) return;
  const body = el("stabilitrakPanelBody");
  const timer = el("stabilitrakTimer");
  panelEl.hidden = false;
  if (body) {
    body.textContent =
      opts.body ||
      "Use Turn ON / re-enable after a stuck Stabilitrak or Traction Off lamp. Use Turn Traction OFF for the intentional dash-button path. Use Lamps still on when ABS / BRAKE stay lit after Clear.";
  }
  if (timer && !opts.autoStartReset) {
    timer.hidden = true;
    timer.textContent = "";
  }
  if (opts.autoStartReset) void startLampResetGuide({ skipConfirm: true });
  panelEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function hideStabilitrakPanel() {
  stopLampResetTimer();
  const panelEl = el("stabilitrakPanel");
  const steps = el("stabilitrakSteps");
  const timer = el("stabilitrakTimer");
  if (panelEl) panelEl.hidden = true;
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
  let waitMs = 60000;
  let hint = "";
  try {
    const api = scanApi();
    if (api && api.STABILITRAK_LAMP_WAIT_MS) waitMs = api.STABILITRAK_LAMP_WAIT_MS;
    if (api && typeof api.postClearBrakeLampHint === "function") hint = api.postClearBrakeLampHint();
  } catch (_) {
    /* keep defaults */
  }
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
  const steps = renderLampResetSteps(el("stabilitrakSteps"));
  steps.forEach((step, index) => log("Lamp reset " + (index + 1) + "/" + steps.length + ": " + step));
  if (hint) log(hint);
  stopLampResetTimer();
  lampResetDeadline = Date.now() + waitMs;
  const timer = el("stabilitrakTimer");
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
  let hint =
    "Press the dash Traction button again, or finish the lamp reset after Clear ABS accept.";
  try {
    const api = scanApi();
    if (api && typeof api.stabilitrakOnHint === "function") hint = api.stabilitrakOnHint();
  } catch (_) {
    /* keep default */
  }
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
  let hint = "Use the dash Stabilitrak / Traction button for intentional Off.";
  try {
    const api = scanApi();
    if (api && typeof api.stabilitrakOffHint === "function") hint = api.stabilitrakOffHint();
  } catch (_) {
    /* keep default */
  }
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
  const openBtn = el("btnBtStabilitrak");
  const onBtn = el("btnStabilitrakOn");
  const offBtn = el("btnStabilitrakOff");
  const resetBtn = el("btnStabilitrakLampReset");
  const hideBtn = el("btnStabilitrakHide");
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

function wireScannerUi() {
  if (!panel) return;
  const lead = panel.querySelector(".lead");
  const heading = panel.querySelector("h2");
  const help = panel.querySelector("p.small.mt-8");
  // Keep launch text simple — do not call scanApi() during cold start.
  setText(
    lead,
    "Pair any compatible Bluetooth OBD-II / ELM327-class BLE reader (FIXD, Veepeak, Vgate, OBDLink, generic ELM, and similar). Probe/Clear use DUMMY DIAGNOSTICS J1850 + CAN ABS path. Tuned for " +
      primaryVehicleLabel() +
      ". FIXD claim is " +
      FIXD_COMPATIBILITY +
      " (other brands: ELM AT + profile detection)."
  );
  setText(heading, "Bluetooth · OBD-II Scanner");
  const writes = vehicleWritesAllowed();
  setText(
    help,
    writes
      ? "Read codes is emissions (Mode 03/07/0A). Clear ECM is Mode 04. Clear BCM and Clear ABS / EBCM use J1850 + CAN. Clear DIC / dash + ABS clears message-center and ABS codes even if DIY repair is unfinished, then opens Stabilitrak / Traction ON. Cam / crank relearn runs CASE / CKP on the scanner. No simulated data."
      : "Read codes is emissions (Mode 03/07/0A). Vehicle-changing clears and relearn are DISABLED on this App Store candidate until field-verified. Probe ABS remains available for read-only probing. No simulated data."
  );
  setText(connect, "Connect");
  if (clearEcmBtn) {
    setText(clearEcmBtn, writes ? "Clear ECM" : "Clear ECM (disabled)");
    clearEcmBtn.hidden = !writes;
  }
  if (clearBcmBtn) {
    setText(clearBcmBtn, writes ? "Clear BCM" : "Clear BCM (disabled)");
    clearBcmBtn.hidden = !writes;
  }
  if (clear) {
    setText(clear, writes ? "Clear ABS / EBCM" : "Clear ABS / EBCM (disabled)");
    clear.hidden = !writes;
  }
  if (clearDicBtn) {
    setText(clearDicBtn, writes ? "Clear DIC / dash + ABS" : "Clear DIC / dash + ABS (disabled)");
    clearDicBtn.hidden = !writes;
  }
  if (relearnBtn) {
    setText(relearnBtn, writes ? "Cam / crank relearn" : "Cam / crank relearn (disabled)");
    relearnBtn.hidden = !writes;
  }
  if (probeAbsBtn) setText(probeAbsBtn, "Probe ABS / EBCM");
  const stabilitrakBtn = el("btnBtStabilitrak");
  if (stabilitrakBtn) setText(stabilitrakBtn, "StabiliTrak / Traction");
  if (scanAll) scanAll.hidden = false;
  const demoBtn = el("btnBtDemo");
  if (demoBtn) demoBtn.remove();
  const gate = el("btIphoneGate");
  if (gate) {
    if (!writes) {
      gate.hidden = false;
      gate.textContent =
        "App Store candidate: Mode 04 / module clear / CASE relearn are disabled until physical vehicle verification is recorded and Michael re-enables writes.";
    } else {
      gate.hidden = true;
    }
  }
  try {
    available = capacitorBleAvailable();
  } catch (_) {
    available = false;
  }
  setText(
    el("btSupport"),
    available
      ? "iPhone Bluetooth ready. Tuned for " +
          primaryVehicleLabel() +
          ". ABS/brake clear prefers OBDLink MX+/CX or Vgate iCar Pro. FIXD claim " +
          FIXD_COMPATIBILITY +
          "."
      : "The native Bluetooth connection is unavailable in this copy."
  );
  if (connect) connect.onclick = () => choose();
  if (scanAll) scanAll.onclick = () => choose();
  if (read) read.onclick = readVehicle;
  if (probeAbsBtn) probeAbsBtn.onclick = probeAbsOnly;
  if (clearEcmBtn) clearEcmBtn.onclick = clearEcm;
  if (clearBcmBtn) clearBcmBtn.onclick = clearBcm;
  if (clear) clear.onclick = clearVehicle;
  if (clearDicBtn) clearDicBtn.onclick = clearDicDash;
  if (relearnBtn) relearnBtn.onclick = camCrankRelearn;
  bindStabilitrakUi();
  if (disconnect) {
    disconnect.onclick = () =>
      perform(async () => {
        await release(active);
        log("Disconnected.");
      });
  }
  buttons();
}

async function choose() {
  if (panel) {
    panel.hidden = false;
    panel.scrollIntoView({ block: "start" });
  }
  if (active || !available) return;
  await perform(async () => {
    if (output) output.textContent = "";
    const scanner = createCapacitorBleTransport({
      requireKnownProfile: false,
      onRawPayload(decoded) {
        log(formatBlePayloadDiagnostic(decoded.bytes, decoded.text));
      },
      onDisconnect() {
        if (active !== scanner) return;
        log("Scanner disconnected.");
        void release(scanner).finally(buttons);
      },
    });
    active = scanner;
    log(
      "Choose OBDLink / Vgate / FIXD / ELM327-style BLE adapter. Primary truck: " +
        primaryVehicleLabel() +
        "."
    );
    log("FIXD compatibility is " + FIXD_COMPATIBILITY + ".");
    const [device] = await scanner.scan();
    await scanner.connect(device.id);
    if (active !== scanner) throw new Error("Scanner disconnected.");
    ready = true;
    adapterReady = false;
    answeredNodes = [];
    adapterDeviceName = device.name || "BLE adapter";
    adapterIdentity = "";
    try {
      const ati = await sendOptional(scanner, "ATI", 4000);
      const atdp = await sendOptional(scanner, "ATDP", 4000);
      adapterIdentity = (ati || "") + " " + (atdp || "");
    } catch (_) {
      adapterIdentity = "";
    }
    const profile = refreshAdapterProfile();
    const nameNote = device.isFixdName
      ? " (FIXD-named device)"
      : device.isKnownObdName
        ? " (known OBD/ELM-class name)"
        : "";
    log(
      "Connected to " +
        adapterDeviceName +
        nameNote +
        ". Adapter profile: " +
        profile.label +
        ". Tap Read codes (emissions). Probe ABS / Clear run DUMMY DIAGNOSTICS J1850 + CAN ABS path (beyond the FIXD app on FIXD hardware)."
    );
  });
}

window.ATDDIphoneScanner = {
  async resetSession() {
    await release(active);
    if (output) output.textContent = "Idle. Tap Connect, with the adapter powered in the OBD port.";
  },
  ELM_ADAPTER_INIT,
};

try {
  wireScannerUi();
} catch (error) {
  // Never let scanner wiring abort the Capacitor shell before the UI opens.
  try {
    const support = el("btSupport");
    if (support) support.textContent = "Scanner UI failed to start: " + (error && error.message ? error.message : error);
  } catch (_) {
    /* ignore */
  }
}
