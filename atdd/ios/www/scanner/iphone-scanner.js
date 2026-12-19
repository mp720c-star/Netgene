import { capacitorBleAvailable, chooseScannerFromSurvey, createCapacitorBleTransport, formatBlePayloadDiagnostic, isInnovaAdvertisedName } from "../tools/js/capacitor-ble-transport.js";
import { FIXD_COMPATIBILITY } from "../tools/js/obd-command-guard.js";
import { describeVciFrame, repairSol2ProbeRequests } from "../tools/js/repair-sol-2-vci.js";
import { liveCommands, readingFromReply, supportBitmap, unsupportedSummary } from "./live-readings.js";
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
const resetAbsBtn = el("btnBtResetAbs");
const resetTractionBtn = el("btnBtResetTraction");
const resetStabilitrakBtn = el("btnBtResetStabilitrak");
const tpmsRelearnBtn = el("btnBtTpmsRelearn");
const diagReportBtn = el("btnBtDiagReport");
const exportDiagReportBtn = el("btnBtExportDiagReport");
const probeReportBtn = el("btnBtProbeReport");
const exportProbeReportBtn = el("btnBtExportProbeReport");
const relearnBtn = el("btnBtCamCrankRelearn");
const disconnect = el("btnBtDisconnect");
const scanAll = el("btnBtScanAll");
const output = el("btLog");
let active;
let ready = false;
let linkOpen = false;
let adapterReady = false;
let busy = false;
let available = false;
let answeredNodes = [];
let lastMilOn = false;
let adapterProfile = null;
let adapterIdentity = "";
let adapterDeviceName = "";
let gmlanConfirmedRoles = Object.create(null);
let liveAttempted = false;

function scanApi() {
  const api = window.ATDDVehicleScan;
  if (!api) throw new Error("Vehicle scan parser is missing from this build.");
  return api;
}

function diagSession() {
  return (typeof window !== "undefined" && window.ATDDDiagnosticSession) || null;
}

let sessionVehicle = null;

function primaryVehicleLabel() {
  if (sessionVehicle && sessionVehicle.label) return sessionVehicle.label;
  try {
    const scan = window.ATDDVehicleScan;
    if (scan && scan.UNKNOWN_VEHICLE && scan.UNKNOWN_VEHICLE.label) return scan.UNKNOWN_VEHICLE.label;
    const v = scan && scan.PRIMARY_VEHICLE;
    if (v && v.label) return v.label;
  } catch (_) {
    /* launch must not die if the scan parser is late or incomplete */
  }
  return "Unknown vehicle — connect and identify first";
}

function setSessionVehicle(vehicle) {
  const scan = typeof window !== "undefined" ? window.ATDDVehicleScan : null;
  sessionVehicle =
    vehicle ||
    (scan && scan.UNKNOWN_VEHICLE) || {
      label: "Unknown vehicle — connect and identify first",
      source: "unidentified",
      confidence: "none",
    };
  const session = diagSession();
  if (session && typeof session.setVehicle === "function") {
    session.setVehicle({
      label: sessionVehicle.label,
      year: sessionVehicle.year,
      make: sessionVehicle.make,
      model: sessionVehicle.model,
      vin: sessionVehicle.vin || "",
      notes: sessionVehicle.source || "",
    });
  }
  buttons();
  return sessionVehicle;
}

function vehicleIdentified() {
  const scan = scanApiSafe();
  if (scan && typeof scan.vehicleIsIdentified === "function") {
    return scan.vehicleIsIdentified(sessionVehicle);
  }
  return !!(sessionVehicle && sessionVehicle.vin);
}

function scanApiSafe() {
  try {
    return scanApi();
  } catch (_) {
    return typeof window !== "undefined" ? window.ATDDVehicleScan : null;
  }
}

function currentUiFeatures() {
  const scan = scanApiSafe();
  const profile = adapterProfile || { id: "generic" };
  if (scan && typeof scan.uiFeaturesForScanner === "function") {
    return scan.uiFeaturesForScanner(profile, {
      writesAllowed: vehicleWritesAllowed(),
      caseRelearnAllowed: caseRelearnAllowed(),
      vehicleIdentified: vehicleIdentified(),
      vehicle: sessionVehicle,
    });
  }
  return {
    readCodes: true,
    probeAbs: vehicleIdentified(),
    clearEcm: vehicleWritesAllowed(),
    clearBcm: false,
    clearEbcm: vehicleIdentified() && vehicleWritesAllowed(),
    clearDicDash: false,
    resetAbs: vehicleIdentified() && vehicleWritesAllowed(),
    resetTraction: vehicleIdentified() && vehicleWritesAllowed(),
    resetStabilitrak: vehicleIdentified() && vehicleWritesAllowed(),
    tpmsGuide: true,
    caseRelearn: false,
    elmAt: true,
    adapterReach: true,
    stabilitrakPanel: true,
  };
}

function setText(node, value) {
  if (node) node.textContent = value;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showLive(model) {
  const card = el("liveReadoutCard");
  const target = el("liveReadout");
  if (!card || !target) return;
  card.hidden = false;
  if (!model.ok) {
    target.innerHTML =
      '<p class="scan-readout-error">' + escapeHtml(model.message) + "</p>" +
      (model.raw ? '<pre class="scan-readout-raw">' + escapeHtml(model.raw) + "</pre>" : "");
    return;
  }
  if (!model.items.length) {
    target.innerHTML = '<p class="scan-readout-empty">' + escapeHtml(model.message) + "</p>";
    return;
  }
  target.innerHTML = model.items.map((item) =>
    '<div class="scan-code"><span class="code">' + escapeHtml(item.name) + '</span><span class="meta">' + escapeHtml(item.display) + "</span></div>"
  ).join("");
}

function clearLive() {
  const card = el("liveReadoutCard");
  const target = el("liveReadout");
  if (target) target.innerHTML = "";
  if (card) card.hidden = true;
}

function readout() {
  return typeof window !== "undefined" ? window.ATDDScanReadout : null;
}

function releaseGates() {
  return (typeof window !== "undefined" && window.ATDD_RELEASE_GATES) || {};
}

function vehicleWritesAllowed() {
  const gates = releaseGates();
  const api = typeof window !== "undefined" ? window.ATDDVerifiedClear : null;
  if (api && typeof api.vehicleWritesAllowedFromGates === "function") {
    return api.vehicleWritesAllowedFromGates(gates) === true;
  }
  // Probe-only and App Store candidates fail closed unless writes are flipped on.
  if (gates.channel === "app-store-candidate" || gates.channel === "testflight-probe-only") {
    return gates.allow_unverified_vehicle_writes === true;
  }
  // Explicit flag wins when present (testflight-field and other channels).
  if (Object.prototype.hasOwnProperty.call(gates, "allow_unverified_vehicle_writes")) {
    return gates.allow_unverified_vehicle_writes === true;
  }
  // Missing gates file: fail closed — never treat absent settings as "clears allowed".
  return false;
}

async function assertWritePrerequisites(scanner, api, label) {
  const session = diagSession();
  if (!api || typeof api.evaluateWritePrerequisites !== "function") {
    const summary = label + " blocked — write prerequisite checker is missing. No command was sent.";
    log(summary);
    if (session && typeof session.recordOutcome === "function") session.recordOutcome(label, false, summary);
    return { allowWrite: false, state: "PREREQUISITE_UNVERIFIED", summary };
  }
  await restoreFunctional(scanner);
  const speedReply = await sendOptional(scanner, "010D", 4000);
  const rpmReply = await sendOptional(scanner, "010C", 4000);
  const gate = api.evaluateWritePrerequisites({ speedReply, rpmReply, operation: label });
  log(label + " prerequisite " + gate.state + ": " + gate.summary);
  if (!gate.allowWrite && session && typeof session.recordOutcome === "function") {
    session.recordOutcome(label, false, gate.summary);
  }
  return gate;
}

function logOperationOutcome(api, label, fields) {
  if (!api || typeof api.classifyOperationOutcome !== "function") return null;
  const outcome = api.classifyOperationOutcome(fields || {});
  log(label + " outcome: " + outcome.state + " — " + outcome.summary);
  return outcome;
}

function caseRelearnAllowed() {
  const gates = releaseGates();
  if (!vehicleWritesAllowed()) return false;
  if (gates.allow_case_relearn !== true) return false;
  const scan = scanApi();
  if (scan && typeof scan.featureAvailability === "function") {
    const info = scan.featureAvailability({
      gates,
      profile: adapterProfile || { id: "generic" },
      vehicleLabel: primaryVehicleLabel(),
    });
    return info.caseRelearn && info.caseRelearn.available === true;
  }
  return false;
}

function buttons() {
  const feat = currentUiFeatures();
  const cancelScanBtn = el("btnBtCancelScan");
  if (connect) connect.disabled = busy || !available || Boolean(active);
  if (scanAll) scanAll.disabled = busy || !available || Boolean(active);
  function show(btn, visible, enabled) {
    if (!btn) return;
    btn.hidden = !visible;
    btn.disabled = !visible || busy || !enabled;
  }
  show(read, linkOpen && feat.readCodes, ready);
  show(probeAbsBtn, linkOpen && feat.probeAbs, ready);
  show(clearEcmBtn, linkOpen && feat.clearEcm, ready);
  show(clearBcmBtn, linkOpen && feat.clearBcm, ready);
  show(clear, linkOpen && feat.clearEbcm, ready);
  show(clearDicBtn, linkOpen && feat.clearDicDash, ready);
  show(resetAbsBtn, linkOpen && feat.resetAbs, ready);
  show(resetTractionBtn, linkOpen && feat.resetTraction, ready);
  show(resetStabilitrakBtn, linkOpen && feat.resetStabilitrak, ready);
  show(relearnBtn, linkOpen && feat.caseRelearn, ready);
  const tpmsBtn = el("btnBtTpmsRelearn");
  show(tpmsBtn, linkOpen && feat.tpmsGuide, true);
  const reachBtn = el("btnBtAdapterReach");
  show(reachBtn, linkOpen && feat.adapterReach, true);
  const stabBtn = el("btnBtStabilitrak");
  show(stabBtn, linkOpen && feat.stabilitrakPanel, true);
  if (cancelScanBtn) {
    cancelScanBtn.disabled = !busy;
    cancelScanBtn.hidden = !busy;
  }
  if (disconnect) disconnect.disabled = busy || !linkOpen;
  const vehicleLine = el("btVehicleIdentity");
  if (vehicleLine) {
    const bits = ["Vehicle: " + primaryVehicleLabel()];
    if (sessionVehicle && sessionVehicle.vin) bits.push("VIN " + sessionVehicle.vin);
    if (sessionVehicle && sessionVehicle.year) bits.push("year " + sessionVehicle.year);
    if (sessionVehicle && sessionVehicle.make) bits.push("make " + sessionVehicle.make);
    if (sessionVehicle && sessionVehicle.model) bits.push("model " + sessionVehicle.model);
    if (sessionVehicle && sessionVehicle.category) bits.push(sessionVehicle.category);
    vehicleLine.textContent = bits.join(" · ");
  }
  const scannerLine = el("btScannerCapability");
  if (scannerLine) {
    scannerLine.textContent = !linkOpen
      ? "DUMMY DIAGNOSTICS: scanner not connected"
      : adapterProfile && adapterProfile.driverId !== "elm-at"
        ? "DUMMY DIAGNOSTICS: Bluetooth link open. Diagnostics unavailable — " + (adapterProfile.label || "no ELM327 channel") + "."
        : adapterProfile
          ? "DUMMY DIAGNOSTICS scanner: " + (adapterProfile.label || adapterProfile.id)
          : "DUMMY DIAGNOSTICS: Bluetooth link open. Scanner not identified.";
  }
}

function refreshDiagReportSummary() {
  const summary = el("diagReportSummary");
  const session = diagSession();
  if (!summary || !session) return;
  const snap = session.get();
  summary.textContent =
    "Session " +
    snap.id +
    " · commands " +
    snap.commands.length +
    " · outcomes " +
    snap.outcomes.length +
    " · failures " +
    snap.failures.length +
    ". Tap Copy / Export for the full report.";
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
  adapterProfile = {
    id: "generic",
    label: "generic ELM-class",
    absCapable: "partial",
    ebcmReach: "partial",
  };
  return adapterProfile;
}

function moduleConfirmedThisSession(role) {
  return !!gmlanConfirmedRoles[String(role || "").toLowerCase()];
}

function refuseUnverifiedModuleAction(actionLabel, role) {
  const need = String(role || "module").toUpperCase();
  log(
    actionLabel +
      " blocked: " +
      need +
      " was not confirmed on its own response ID this session. Run Probe ABS / EBCM (GMLAN read-only discovery) first. No clear/relearn was sent."
  );
  const session = diagSession();
  if (session && typeof session.recordOutcome === "function") {
    session.recordOutcome(
      actionLabel,
      false,
      need + " unverified this session — clear/relearn disabled until RESPONDED_ON_EXPECTED_ID"
    );
  }
  return false;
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
  const line = String(message);
  output.textContent += (output.textContent ? "\n" : "") + line;
  output.scrollTop = output.scrollHeight;
  const session = diagSession();
  if (session && typeof session.logEvent === "function") {
    session.logEvent("log", line.slice(0, 500));
  }
  refreshDiagReportSummary();
}

async function release(scanner) {
  if (scanner && (active === scanner || busy)) latchDisconnectCancel();
  if (active === scanner) {
    active = undefined;
    ready = false;
    linkOpen = false;
    adapterReady = false;
    answeredNodes = [];
    lastMilOn = false;
    adapterProfile = null;
    adapterIdentity = "";
    adapterDeviceName = "";
    liveAttempted = false;
  }
  if (scanner) await scanner.disconnect();
}

let opCancelRequested = false;
let irretractableCommands = [];

function requestScanCancel() {
  if (!busy) return;
  opCancelRequested = true;
  log("Cancel requested — stopping after the current adapter command and restoring protocol.");
}

function latchDisconnectCancel() {
  const already = opCancelRequested;
  opCancelRequested = true;
  if (already) return;
  log(
    "Bluetooth disconnected — Stop latched. Any clear command already transmitted cannot be recalled. No further clear commands will be sent."
  );
}

function isDiagnosticClearCommand(cmd) {
  const c = String(cmd || "").replace(/\s+/g, "").toUpperCase();
  return c === "04" || c.startsWith("14") || c.startsWith("0104") || c.startsWith("AE");
}

function noteIrretractable(cmd) {
  const note =
    "COMMAND_TRANSMITTED " +
    cmd +
    " cannot be recalled — it already left the adapter. No further clear commands will be sent.";
  irretractableCommands.push({ command: String(cmd), note: note });
  log(note);
}

function scanCancelled() {
  return opCancelRequested === true;
}

function throwIfScanCancelled() {
  if (scanCancelled()) {
    const err = new Error("Scan cancelled — adapter protocol will be restored.");
    err.code = "ATDD_SCAN_CANCELLED";
    throw err;
  }
}

async function recoverScannerSession(scanner) {
  if (!scanner || active !== scanner) return;
  try {
    await prepareAdapter(scanner);
    await restoreFunctional(scanner);
  } catch (_) {
    /* reconnect still required if ATZ fails */
  }
}

async function perform(action) {
  if (busy) return;
  busy = true;
  opCancelRequested = false;
  buttons();
  const scanner = active;
  try {
    await action();
  } catch (error) {
    if (error && error.code === "ATDD_SCAN_CANCELLED") {
      log(error.message || "Scan cancelled.");
    } else {
      log(error?.message || String(error));
    }
    if (scanner && active === scanner) {
      await recoverScannerSession(scanner);
    } else {
      await release(active);
    }
  } finally {
    if (scanner && active === scanner) {
      try {
        await restoreFunctional(scanner);
      } catch (_) {
        /* best-effort restore after Probe/Read/Clear */
      }
    }
    opCancelRequested = false;
    busy = false;
    buttons();
  }
}

async function sendLogged(scanner, command, timeoutMs) {
  log("> " + command);
  const reply = await scanner.send(command, { timeoutMs });
  log(String(reply).trim());
  const session = diagSession();
  if (session && typeof session.logCommand === "function") {
    session.logCommand(command, reply || "");
  }
  if (active !== scanner) throw new Error("Scanner disconnected.");
  return reply;
}

async function sendOptional(scanner, command, timeoutMs) {
  const clearing = isDiagnosticClearCommand(command);
  if (clearing && opCancelRequested) {
    log("Stop is active — clear command " + command + " was not transmitted.");
    throwIfScanCancelled();
  }
  const armedBefore = opCancelRequested;
  try {
    const reply = await sendLogged(scanner, command, timeoutMs);
    if (clearing && !armedBefore && opCancelRequested) noteIrretractable(command);
    return reply;
  } catch (error) {
    if (error && error.code === "ATDD_SCAN_CANCELLED") throw error;
    const disconnected = active !== scanner || /disconnected/i.test(String(error && error.message ? error.message : error));
    if (disconnected) {
      if (!opCancelRequested) latchDisconnectCancel();
      else opCancelRequested = true;
      if (clearing && !armedBefore) noteIrretractable(command);
      const err = new Error("Scan cancelled — adapter protocol will be restored.");
      err.code = "ATDD_SCAN_CANCELLED";
      throw err;
    }
    log(command + " failed: " + (error?.message || error) + ". Continuing.");
    const session = diagSession();
    if (session && typeof session.logCommand === "function") {
      session.logCommand(command, "(error: " + (error?.message || error) + ")");
    }
    return "";
  }
}

function gmlanApi() {
  return typeof window !== "undefined" ? window.ATDDGmlan : null;
}

function isGmlanA9Node(node) {
  const g = gmlanApi();
  return !!(g && typeof g.isGmlanA9Node === "function" && g.isGmlanA9Node(node));
}

/** Engine (Mode 03/07) codes into the session report: before until a clear ran, after once one did. */
function recordEngineCodesIntoSession(codes, phase) {
  const session = diagSession();
  if (!session) return;
  const snap = session.get();
  const usePhase = phase || (snap.codesAfter.length || snap.chassisCodesAfter.length ? "after" : "before");
  if (usePhase === "before") {
    session.setCodesBefore(mergeUnique(snap.codesBefore.slice(), codes || []), snap.chassisCodesBefore);
  } else {
    session.setCodesAfter(mergeUnique([], codes || []), snap.chassisCodesAfter);
  }
  refreshDiagReportSummary();
}

/** buildReport + GMLAN $A9 codes, which never appear as Mode 03-style raw sections. */
function buildProbeReport(sections, hits) {
  const report = scanApi().buildReport(sections);
  const extra = (hits && hits.gmlanCodes) || [];
  if (!extra.length) return report;
  const unique = mergeUnique((report.uniqueCodes || []).slice(), extra.map((r) => r.code));
  const chassis = mergeUnique(
    (report.chassisCodes || []).slice(),
    extra.filter((r) => r.role === "ebcm" && /^C/.test(r.code)).map((r) => r.code)
  );
  return Object.assign({}, report, { uniqueCodes: unique, chassisCodes: chassis, answered: true });
}

function recordProbeIntoSession(report, hits, phase) {
  const session = diagSession();
  if (!session || !report) return;
  const chassis = report.chassisCodes || [];
  (hits || []).forEach(function (node) {
    if (typeof session.logModule === "function") {
      session.logModule({
        node: node.label || node.request,
        result: "answered",
        detail: "ABS/EBCM probe",
      });
    }
  });
  const snap = session.get();
  const usePhase =
    phase ||
    (!snap.chassisCodesBefore.length && !snap.codesAfter.length && !snap.chassisCodesAfter.length ? "before" : "after");
  if (usePhase === "before") {
    session.setCodesBefore(
      mergeUnique(snap.codesBefore.slice(), report.uniqueCodes || []),
      mergeUnique(snap.chassisCodesBefore.slice(), chassis)
    );
  } else {
    session.setCodesAfter(
      mergeUnique(snap.codesAfter.slice(), report.uniqueCodes || []),
      chassis
    );
  }
  refreshDiagReportSummary();
}

async function prepareAdapter(scanner) {
  log("Sending ELM adapter setup (ATZ, ATE0, ATL0, ATS0, ATH0, ATSP0). Dongle only — not Mode 04.");
  for (const cmd of ELM_ADAPTER_INIT) {
    await sendOptional(scanner, cmd, cmd === "ATZ" ? 8000 : 4000);
  }
  adapterReady = true;
}

function negotiatedProtocolLabel() {
  const session = diagSession();
  if (!session || typeof session.get !== "function") return "";
  try {
    return String((session.get() || {}).protocol || "").trim();
  } catch (_) {
    return "";
  }
}

async function restoreFunctional(scanner) {
  const api = scanApi();
  // Prefer negotiated ATDP/session protocol (J1850/ISO/CAN); default RESTORE_HEADER ends ATSP6.
  const cmds =
    api && typeof api.restoreHeaderCommands === "function"
      ? api.restoreHeaderCommands(negotiatedProtocolLabel())
      : api.RESTORE_HEADER;
  for (const command of cmds) await sendOptional(scanner, command, 2500);
  await sendOptional(scanner, "ATH0", 2500);
}

function showCodes(codes, reply, label, options) {
  const opts = options || {};
  const list = Array.from(new Set((codes || []).filter(Boolean)));
  field.value = list.join("\n");
  field.dispatchEvent(new Event("input", { bubbles: true }));
  const scan = scanApi();
  const outcome =
    scan && typeof scan.classifyReadOutcome === "function"
      ? scan.classifyReadOutcome({
          codes: list,
          reply: reply,
          moduleResponded: opts.moduleResponded === true,
          endOfListSeen: opts.endOfListSeen === true,
          incomplete: opts.incomplete === true,
          timedOut: opts.timedOut === true,
          cancelled: opts.cancelled === true,
          partial: opts.partial === true,
          adapterConnected: true,
          commandSent: true,
        })
      : null;
  const ok = outcome ? outcome.ok === true : list.length > 0 || opts.moduleResponded === true;
  const api = readout();
  if (api) {
    api.showScanReadout({
      ok: ok,
      codes: list,
      reply,
      readKind: outcome ? outcome.kind : undefined,
      phase: outcome ? outcome.phase : undefined,
    });
  }
  if (list.length) {
    log((label || "Codes") + " from the vehicle: " + list.join(", ") + ".");
  } else if (outcome && outcome.kind === "GENUINE_ZERO_CODES") {
    log((label || "The vehicle") + ": " + outcome.summary);
  } else if (outcome) {
    log((label || "Read") + ": " + outcome.summary);
  } else {
    log((label || "Read") + ": inconclusive — not reporting zero codes without a module answer.");
  }
  return list;
}

function logFeatureAvailability() {
  const scan = scanApi();
  if (!scan || typeof scan.featureAvailability !== "function") return;
  const info = scan.featureAvailability({
    gates: releaseGates(),
    profile: adapterProfile || refreshAdapterProfile(),
    vehicleLabel: primaryVehicleLabel(),
  });
  log(
    "Capability — writes=" +
      (info.vehicleWrites ? "ON" : "OFF") +
      "; CASE relearn=" +
      (info.caseRelearn.available ? "AVAILABLE" : "UNAVAILABLE") +
      " (" +
      info.caseRelearn.reason +
      "); TPMS=" +
      info.tpms.reason
  );
}

function vinFromElmReply(reply) {
  const scan = scanApiSafe();
  if (!scan || typeof scan.asVin !== "function") return null;
  const compact = String(reply || "")
    .toUpperCase()
    .replace(/[^A-HJ-NPR-Z0-9]/g, "");
  for (let i = 0; i + 17 <= compact.length; i++) {
    const ok = scan.asVin(compact.slice(i, i + 17));
    if (ok) return ok;
  }
  return null;
}

async function identifyVehicleLive(scanner) {
  const scan = scanApiSafe();
  log("Identifying vehicle first (Mode 09 VIN)…");
  await sendOptional(scanner, "ATSP0", 800);
  await sendOptional(scanner, "ATSH7DF", 400);
  const reply = await sendOptional(scanner, "0902", 12000);
  log("> 0902\n" + (reply || "(no reply)"));
  const vin = vinFromElmReply(reply);
  const catalog = typeof window !== "undefined" ? window.VehicleCatalog : null;
  const identified =
    scan && typeof scan.identifyVehicleFromVin === "function"
      ? scan.identifyVehicleFromVin(vin, catalog)
      : null;
  if (identified && scan.vehicleIsIdentified && scan.vehicleIsIdentified(identified)) {
    let merged = identified;
    const nhtsaApi = typeof window !== "undefined" ? window.ATDDNhtsaVin : null;
    if (nhtsaApi && typeof nhtsaApi.decodeVin === "function" && identified.vin) {
      log("Looking up VIN on NHTSA vPIC…");
      try {
        const nhtsa = await nhtsaApi.decodeVin(identified.vin);
        if (nhtsa && nhtsa.ok) {
          merged = nhtsaApi.mergeIntoVehicle(identified, nhtsa);
          log(
            "NHTSA: " +
              [nhtsa.year, nhtsa.make, nhtsa.model, nhtsa.engine, nhtsa.transmission]
                .filter(Boolean)
                .join(" · ")
          );
        } else {
          log(
            "NHTSA incomplete (" +
              ((nhtsa && nhtsa.reason) || "no data") +
              ") — not inventing specs."
          );
        }
      } catch (err) {
        log("NHTSA lookup failed: " + (err && err.message ? err.message : err));
      }
    }
    setSessionVehicle(merged);
    log(
      "Vehicle identified: " +
        merged.label +
        (merged.engine ? " · " + merged.engine : "") +
        (merged.transmission ? " · " + merged.transmission : "")
    );
    return merged;
  }
  setSessionVehicle((scan && scan.UNKNOWN_VEHICLE) || null);
  log(
    "Vehicle not identified from VIN. Chassis clear/reset stay hidden until VIN answers. Reply: " +
      (reply || "(empty)")
  );
  return sessionVehicle;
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
    const codes = storedCodes(reply, command);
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
async function probeAbsShort(scanner, sections, options) {
  const probeOpts = options || {};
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
      ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF1"]
      : ["ATH1", "ATAL", "ATCAF1", "ATSTFF"]);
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
  answered.gmlanCodes = [];
  const seen = new Set();
  const gmlanDone = new Set();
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
    throwIfScanCancelled();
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
      throwIfScanCancelled();
      if (api.budgetExceeded ? api.budgetExceeded(deadline) : Date.now() >= deadline) {
        timedOut = true;
        break protocolLoop;
      }
      const node = nodes[index];
      // GMLAN EBCM/BCM: GMW3110 $A9 $81 (UUDT reply), never OBD 03/07 raw bytes.
      if (isGmlanA9Node(node)) {
        const key = String(node.request).toUpperCase();
        if (gmlanDone.has(key)) continue;
        gmlanDone.add(key);
        const g = gmlanApi();
        const prior = (probeOpts.gmlanResults || []).find((r) => String(r.request).toUpperCase() === key);
        let read = null;
        if (prior && (prior.presentThisSession || prior.confirmedThisSession)) {
          read = { present: true, complete: !!prior.complete, codes: (prior.codes || []).map((c) => ({ code: c })), state: prior.state };
          log("ABS/EBCM " + (node.label || node.request) + " already read by GMLAN discovery → " + prior.state + ".");
        } else {
          log("ABS/EBCM " + (node.label || node.request) + " via GMLAN $A9 $81 (UUDT " + (g.candidateFor(node) || {}).uudtResponse + ").");
          read = await g.readModule((cmd, t) => sendOptional(scanner, cmd, t), node);
          log("GMLAN " + node.request + " → " + read.state + (read.codes.length ? " codes=" + read.codes.map((c) => c.code).join(",") : ""));
          const session = diagSession();
          if (session && typeof session.logEvent === "function") session.logEvent("gmlan-raw-log", read.rawLog.toText());
          if (read.present) gmlanConfirmedRoles[String((g.candidateFor(node) || {}).role || "ebcm")] = true;
        }
        const role = (g.candidateFor(node) || {}).role || "ebcm";
        read.codes.forEach((c) => answered.gmlanCodes.push({ code: c.code, role }));
        if (read.present) {
          consecutiveSilent = 0;
          if (!seen.has(key)) {
            seen.add(key);
            answered.push({ request: node.request, response: node.response, label: node.label || "", bus: node.bus || "can" });
            rememberNode(node);
          }
        } else {
          consecutiveSilent++;
        }
        continue;
      }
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

async function readLiveOnce(scanner) {
  if (liveAttempted || active !== scanner) return;
  liveAttempted = true;
  log("Requesting live data (Mode 01). Only PIDs the vehicle marks as supported are read. A missing reply is left blank.");
  let supportReply = "";
  try {
    supportReply = await sendOptional(scanner, "0100", 8000);
    if (!String(supportReply || "").trim()) {
      showLive({
        ok: false,
        message: "The vehicle did not reply to Mode 0100. " + unsupportedSummary(),
        raw: "",
      });
      return;
    }
    const supported = supportBitmap(supportReply, "00");
    const commands = liveCommands(supported);
    if (supported.includes("20") && active === scanner) {
      try {
        const mapReply = await sendOptional(scanner, "0140", 8000);
        if (String(mapReply || "").trim()) {
          for (const command of liveCommands(supportBitmap(mapReply, "40"))) {
            if (!commands.includes(command)) commands.push(command);
          }
        }
      } catch (error) {
        log("Mode 0140 was not read: " + (error?.message || error));
      }
    }
    const items = [];
    for (const command of commands) {
      if (active !== scanner) return;
      const pid = command.slice(2);
      try {
        const reply = await sendOptional(scanner, command, 8000);
        if (!String(reply || "").trim()) {
          log(command + " was not read: empty reply");
          continue;
        }
        const item = readingFromReply(pid, reply);
        items.push(item);
        log(command + " → " + item.display);
      } catch (error) {
        log(command + " was not read: " + (error?.message || error));
      }
    }
    showLive({
      ok: true,
      items,
      message: items.length
        ? ""
        : "The vehicle did not report any live data item this app can decode.",
    });
  } catch (error) {
    const message = (error?.message || String(error)) + " " + unsupportedSummary();
    showLive({ ok: false, message, raw: String(supportReply || "") });
    log(message);
  }
}

/** Default Read codes: emissions only. Stops before the bus thrash that was cranking/upsetting the truck. */
async function readVehicle() {
  if (!ready) return;
  liveAttempted = false;
  await perform(async () => {
    const scanner = active;
    log("Quick emissions read for " + primaryVehicleLabel() + ". Key on, engine off. ABS is a separate button.");
    await prepareAdapter(scanner);

    const stored = await readModeFamily(scanner, "03", "stored codes", 12000);
    if (stored.error && !stored.codes.length && /incomplete|did not reply|rejected/i.test(stored.error.message || stored.error)) {
      throw new Error(stored.error.message || String(stored.error));
    }
    let codes = showCodes(stored.codes, stored.reply, "Stored codes", {
      moduleResponded: Boolean(stored.reply && String(stored.reply).trim()),
    });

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

    await readLiveOnce(scanner);

    await restoreFunctional(scanner);
    log("Emissions read finished. Truck bus left at functional OBD address — no deep module sweep.");
    recordEngineCodesIntoSession(codes);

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

/**
 * Read-only GMLAN module discovery (ECM 7E0, TCM 7E2, BCM 241, EBCM 243 candidates).
 * Logs every raw exchange; a module is "confirmed" only for this session and
 * only when it answered on its own expected reply ID.
 */
async function runGmlanDiscovery(scanner) {
  const gmlan = typeof window !== "undefined" ? window.ATDDGmlan : null;
  if (!gmlan || typeof gmlan.discoverModules !== "function") return null;
  gmlanConfirmedRoles = Object.create(null);
  log("GMLAN read-only discovery: ECM 7E0, TCM 7E2, BCM 241, EBCM 243 (candidates — not confirmed for this truck).");
  const outcome = await gmlan.discoverModules((cmd, timeoutMs) => sendOptional(scanner, cmd, timeoutMs));
  const session = diagSession();
  outcome.results.forEach((r) => {
    if (r.confirmedThisSession || r.presentThisSession || r.state === "RESPONDED_ON_EXPECTED_ID") {
      gmlanConfirmedRoles[String(r.role || "").toLowerCase()] = true;
    }
    log(
      "GMLAN " + r.role.toUpperCase() + " req=" + r.request + " expect=" + r.expectedResponse + " → " + r.state +
        (r.codes.length ? " codes=" + r.codes.join(",") : "") +
        (r.foreignIds.length ? " otherIds=" + r.foreignIds.join(",") : "")
    );
    if (session && typeof session.logFieldExchange === "function") {
      session.logFieldExchange({
        mode: "probe",
        protocol: "GMLAN",
        role: r.role,
        requestId: r.request,
        responseId: r.expectedResponse,
        phase: r.state,
        raw: "",
        parsedCodes: r.codes,
      });
    }
  });
  if (session && typeof session.logEvent === "function") session.logEvent("gmlan-raw-log", outcome.rawLog.toText());
  if (!outcome.headersClean) {
    log("GMLAN discovery stopped: functional header could not be restored. Resetting adapter before further reads.");
    try {
      await prepareAdapter(scanner);
    } catch (_) {
      /* reconnect still required if ATZ fails */
    }
  }
  return outcome;
}

async function probeAbsOnly() {
  if (!ready) return;
  await perform(async () => {
    const scanner = active;
    await prepareAdapter(scanner);
    const discovery = await runGmlanDiscovery(scanner);
    await prepareAdapter(scanner);
    const sections = [];
    const hits = await probeAbsShort(scanner, sections, { gmlanResults: discovery ? discovery.results : [] });
    const report = buildProbeReport(sections, hits);
    recordProbeIntoSession(report, hits);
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
          ". Tap Clear ABS / EBCM or Reset ABS / Traction / StabiliTrak (and Clear ECM / Clear BCM if those modules need it)."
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
      "Vehicle-changing commands are disabled on this Probe-only / gated candidate (ATDD_RELEASE_GATES.allow_unverified_vehicle_writes=false). Run Probe ABS / EBCM for read-only GMLAN discovery and export the probe report. No clear/relearn was sent."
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
        "Sends a module clear to BCM targets (CAN 241 candidate / J1850 6C40F1) on " +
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

function clearAccepted(reply, nodeOrExpectedId) {
  const api = typeof window !== "undefined" ? window.ATDDVehicleScan : null;
  const verified = typeof window !== "undefined" ? window.ATDDVerifiedClear : null;
  if (verified && typeof verified.attributedClearAccepted === "function" && nodeOrExpectedId && typeof nodeOrExpectedId === "object") {
    return verified.attributedClearAccepted(api, reply, nodeOrExpectedId);
  }
  const expected =
    typeof nodeOrExpectedId === "string"
      ? nodeOrExpectedId
      : nodeOrExpectedId && (nodeOrExpectedId.response || nodeOrExpectedId.usdtResponse);
  if (api && typeof api.clearAccepted === "function") return api.clearAccepted(reply, expected || null);
  const text = String(reply || "").toUpperCase();
  if (!text.trim()) return false;
  if (api && typeof api.isNonDiagnosticAdapterReply === "function" && api.isNonDiagnosticAdapterReply(reply)) {
    return false;
  }
  if (/\bNO DATA\b|\bSTOPPED\b|\bUNABLE TO CONNECT\b|\bCAN ERROR\b|\bBUS INIT\b|\?/.test(text)) return false;
  if (api && typeof api.replyHasNegativeResponse === "function" && api.replyHasNegativeResponse(reply)) {
    return false;
  }
  const compact = text.replace(/[^0-9A-F]/g, "");
  if (/7F14|7F04|^7F/.test(compact)) return false;
  // Fallback without the shared API still requires a service-byte frame — never bare OK.
  if (api && typeof api.clearAcceptFrames === "function") {
    return api.clearAcceptFrames(text, expected || null).length > 0;
  }
  return false;
}

function verifiedClearApi() {
  return typeof window !== "undefined" ? window.ATDDVerifiedClear : null;
}

function evaluateModuleClearVerdict(opts) {
  const api = verifiedClearApi();
  if (api && typeof api.evaluateVerifiedClear === "function") {
    return api.evaluateVerifiedClear(opts);
  }
  return {
    ok: false,
    status: "unverifiable",
    message: "Verified-clear helper missing — not reporting success.",
    returnedCodes: (opts && opts.afterCodes) || [],
  };
}

/** Read DTCs from one cleared module (same node), not a functional Mode 03/07 spray. */
async function readModuleCodesForVerifiedClear(scanner, api, node) {
  const attempts =
    typeof api.ebcmHeaderAttempts === "function"
      ? api.ebcmHeaderAttempts(node, adapterProfile || refreshAdapterProfile())
      : [{ label: "soft ATSH", commands: ["ATSH" + node.request] }];
  const steps =
    (typeof api.ebcmReadsFor === "function" && api.ebcmReadsFor(node)) ||
    api.MODULE_READS_SAFE ||
    [
      { command: "03", timeoutMs: 2500, label: "stored codes" },
      { command: "07", timeoutMs: 2500, label: "pending codes" },
    ];
  const replies = [];
  let reReadOk = false;
  let negativeResponse = false;
  for (const attempt of attempts) {
    for (const command of attempt.commands || []) await sendOptional(scanner, command, 2000);
    for (const step of steps) {
      const reply = await sendOptional(scanner, step.command, Math.min(step.timeoutMs || 3000, 5000));
      replies.push(reply);
      if (typeof api.isValidPostClearModuleRead === "function") {
        if (api.isValidPostClearModuleRead(reply)) reReadOk = true;
      } else if (typeof api.replyHasPositiveDtcList === "function") {
        if (api.replyHasPositiveDtcList(reply)) reReadOk = true;
      }
      if (typeof api.replyHasNegativeResponse === "function" && api.replyHasNegativeResponse(reply)) {
        negativeResponse = true;
      }
    }
    if (reReadOk) break;
  }
  const helper = verifiedClearApi();
  const parsed =
    helper && typeof helper.codesFromClearReadReplies === "function"
      ? helper.codesFromClearReadReplies(api, replies)
      : { codes: [], sawData: reReadOk, sawNegative: negativeResponse, sawValidDtcList: reReadOk };
  if (parsed.sawValidDtcList) reReadOk = true;
  if (parsed.sawNegative) negativeResponse = true;
  // GMLAN $A9 path when the discovery helper is loaded (BCM/EBCM candidates).
  const gmlan = typeof window !== "undefined" ? window.ATDDGmlan : null;
  if (
    gmlan &&
    typeof gmlan.parseA9Reply === "function" &&
    typeof gmlan.isGmlanA9Node === "function" &&
    node &&
    gmlan.isGmlanA9Node(node)
  ) {
    try {
      const hdr = attempts[0] && attempts[0].commands ? attempts[0].commands : ["ATSH" + node.request];
      for (const command of hdr) await sendOptional(scanner, command, 2000);
      if (node.uudtResponse) await sendOptional(scanner, "ATCRA" + node.uudtResponse, 2000);
      await sendOptional(scanner, "ATCAF0", 1500);
      const a9 = await sendOptional(scanner, gmlan.A9_REQUEST_RAW || "03A98112", 3000);
      replies.push(a9);
      const a9Parsed = gmlan.parseA9Reply(a9, {
        request: node.request,
        usdtResponse: node.response || node.usdtResponse,
        uudtResponse: node.uudtResponse,
      });
      if (a9Parsed && (a9Parsed.ownFrames > 0 || a9Parsed.endMarker || (a9Parsed.codes && a9Parsed.codes.length))) {
        reReadOk = true;
        (a9Parsed.codes || []).forEach(function (row) {
          const code = row && row.code ? row.code : row;
          if (code && parsed.codes.indexOf(code) === -1) parsed.codes.push(code);
        });
      }
    } catch (_) {
      /* discovery helper optional */
    } finally {
      // Never leave ATCAF0 sticky — Mode 03/07 "scan" dies without the PCI byte.
      await sendOptional(scanner, "ATCAF1", 1500);
      await sendOptional(scanner, "ATAR", 1500);
      await sendOptional(scanner, "ATSH7DF", 2000);
    }
  }
  return {
    codes: parsed.codes.slice(),
    reReadOk: reReadOk && !negativeResponse,
    negativeResponse,
    replies,
  };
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
  const plannedTargets = clearTargets.slice();
  const emptyResult = {
    clearedCount: 0,
    accepts: [],
    attempted: [],
    stoppedEarly: false,
    timedOut: false,
    cancelled: false,
    targetStatuses: null,
  };
  if (!clearTargets.length) return emptyResult;
  // Do NOT clear opCancelRequested here — Clear DIC → ABS must preserve Stop
  // across stage boundaries. perform() / a fresh user action resets the latch.
  irretractableCommands = [];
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
      ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF1"]
      : ["ATH1", "ATAL", "ATCAF1", "ATSTFF"]);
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
      "s. Accepts must match the target module response ID."
  );
  let clearedCount = 0;
  const accepts = [];
  const attempted = [];
  function markAttempted(node) {
    const key = String(node?.request || "").toUpperCase();
    if (!key || attempted.some((n) => String(n.request || "").toUpperCase() === key)) return;
    attempted.push(node);
  }
  let timedOut = false;
  let stoppedEarly = false;
  let cancelled = false;
  let cancelReportLogged = false;
  function reportCancelRecall() {
    if (cancelReportLogged) return;
    cancelReportLogged = true;
    if (irretractableCommands.length) {
      log(
        "Already transmitted and cannot be recalled: " +
          irretractableCommands.map((row) => row.command).join(", ") +
          ". Stop does not undo a command the adapter already sent. No further clear commands will be sent."
      );
    } else {
      log("Stop caught this clear before a clear command was transmitted. Nothing from this stage needs recall.");
    }
  }
  function finishClearResult() {
    if (opCancelRequested) cancelled = true;
    if (cancelled) reportCancelRecall();
    const helper = verifiedClearApi();
    const targetStatuses =
      helper && typeof helper.classifyClearTargetStatuses === "function"
        ? helper.classifyClearTargetStatuses({
            targets: plannedTargets,
            accepts,
            attempted,
            stoppedEarly: stoppedEarly || cancelled,
            timedOut,
            cancelled,
          })
        : null;
    if (targetStatuses && targetStatuses.notAttemptedCount) {
      targetStatuses.notAttempted.forEach((row) => log(row.message));
    }
    if (targetStatuses && targetStatuses.summary) log("Clear target statuses — " + targetStatuses.summary);
    return {
      clearedCount,
      accepts,
      attempted,
      stoppedEarly: stoppedEarly || cancelled,
      timedOut,
      cancelled,
      irretractable: irretractableCommands.slice(),
      targetStatuses,
    };
  }
  try {
  throwIfScanCancelled();
  // GMLAN BCM/EBCM (241/243): GMW3110 $04 with explicit PCI, accept = $44 on the
  // node's own USDT ID, then $A9 re-read. The generic loop below would send
  // UDS $14 to a GMLAN module, which GMLAN does not define.
  const g = gmlanApi();
  if (g && typeof g.clearModule === "function") {
    const gmlanTargets = clearTargets.filter(isGmlanA9Node);
    for (const node of gmlanTargets) {
      throwIfScanCancelled();
      markAttempted(node);
      const idx = clearTargets.indexOf(node);
      if (idx >= 0) clearTargets.splice(idx, 1);
      log("GMLAN clear " + (node.label || node.request) + ": $04 to " + node.request + ", expecting $44 on " + (g.candidateFor(node) || {}).usdtResponse + ".");
      let res;
      try {
        res = await g.clearModule((cmd, t) => sendOptional(scanner, cmd, t), node);
      } catch (error) {
        if (error && error.code === "ATDD_SCAN_CANCELLED") throw error;
        log("GMLAN clear refused: " + (error?.message || error));
        continue;
      }
      const session = diagSession();
      if (session && typeof session.logEvent === "function") session.logEvent("gmlan-raw-log", res.rawLog.toText());
      if (session && typeof session.logFieldExchange === "function") {
        session.logFieldExchange({
          mode: "clear",
          protocol: "GMLAN",
          role: res.role,
          requestId: res.request,
          responseId: (g.candidateFor(node) || {}).usdtResponse,
          phase: res.accepted ? "TARGET_MODULE_RESPONDED_CLEAR_ACCEPT" : res.negative ? "NEGATIVE_RESPONSE" : "UNVERIFIED_RESULT",
          raw: res.negative ? res.negative.meaning : "",
          parsedCodes: res.after ? res.after.codes.map((c) => c.code) : [],
        });
      }
      if (res.negative) log("GMLAN clear at " + node.request + " refused by module: " + res.negative.meaning + " (engine off, vehicle stopped, key on).");
      if (res.accepted) {
        clearedCount++;
        accepts.push({
          node,
          clearCmd: res.requestUsed,
          reply: "",
          protocol: "GMLAN",
          beforeCodes: res.before ? res.before.codes.map((c) => c.code) : [],
          gmlanResult: res,
        });
        log((opts.successLabel || "Module clear") + " accepted at " + (node.label || node.request) + " ($44 on own ID).");
        if (opts.stopOnFirstAccept !== false) {
          stoppedEarly = true;
          await restoreFunctional(scanner);
          return finishClearResult();
        }
      } else if (!res.negative) {
        log("GMLAN clear at " + node.request + ": no $44 on its own ID.");
      }
    }
    if (!clearTargets.length) {
      await restoreFunctional(scanner);
      return finishClearResult();
    }
  }
  throwIfScanCancelled();
  for (const command of setup) await sendOptional(scanner, command, 2000);
  outer: for (const protocol of protocols) {
    throwIfScanCancelled();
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
      throwIfScanCancelled();
      if (api.budgetExceeded ? api.budgetExceeded(deadline) : Date.now() >= deadline) {
        timedOut = true;
        break outer;
      }
      markAttempted(node);
      const attempts =
        typeof api.ebcmHeaderAttempts === "function"
          ? api.ebcmHeaderAttempts(node, profile)
          : [{ label: "soft ATSH", commands: ["ATSH" + node.request] }];
      const clearCmds =
        (typeof api.ebcmClearCommandsFor === "function" && api.ebcmClearCommandsFor(node)) ||
        (api.GMLAN_CLEAR_COMMANDS || [api.CLEAR_MODULE || "14FFFFFF"]);
      const preReads = (typeof api.ebcmReadsFor === "function" && api.ebcmReadsFor(node)) || [];
      let nodeAccepted = false;
      let nodeSilent = true;
      const beforeReplies = [];
      for (let a = 0; a < attempts.length; a++) {
        const attempt = attempts[a];
        for (const command of attempt.commands || []) await sendOptional(scanner, command, 2000);
        for (const step of preReads) {
          const pre = await sendOptional(scanner, step.command, Math.min(step.timeoutMs || 3000, 5000));
          beforeReplies.push(pre);
          if (!silent(pre)) nodeSilent = false;
        }
        await sendOptional(scanner, "3E00", 1500);
        for (const clearCmd of clearCmds) {
          const cleared = await sendOptional(scanner, clearCmd, 5000);
          if (!silent(cleared)) nodeSilent = false;
          // Attribution: only this module's response ID counts as accept.
          if (clearAccepted(cleared, node)) {
            nodeAccepted = true;
            clearedCount++;
            const helper = verifiedClearApi();
            const beforeParsed =
              helper && typeof helper.codesFromClearReadReplies === "function"
                ? helper.codesFromClearReadReplies(api, beforeReplies)
                : { codes: [] };
            accepts.push({
              node,
              clearCmd,
              reply: cleared,
              protocol: protocol.command,
              beforeCodes: beforeParsed.codes.slice(),
            });
            log(
              (opts.successLabel || "Module clear") +
                " accepted at " +
                (node.label || node.request) +
                " with " +
                clearCmd +
                " under " +
                protocol.command +
                " (attributed to " +
                (node.response || node.usdtResponse || node.request) +
                ")."
            );
            if (opts.stopOnFirstAccept !== false) { stoppedEarly = true; break outer; }
          }
        }
        // alsoPhysical04 is legacy; GMW3110 $04 is already first in GMLAN_CLEAR_COMMANDS.
        if (opts.alsoPhysical04) {
          const physical04 = await sendOptional(scanner, api.CLEAR_EMISSIONS, 4000);
          if (clearAccepted(physical04, node)) {
            clearedCount++;
            accepts.push({
              node,
              clearCmd: api.CLEAR_EMISSIONS,
              reply: physical04,
              protocol: protocol.command,
              beforeCodes: [],
            });
            log("Physical Mode 04 accepted at " + (node.label || node.request) + ".");
            if (opts.stopOnFirstAccept !== false) { stoppedEarly = true; break outer; }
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
  return finishClearResult();
  } catch (error) {
    if (error && error.code === "ATDD_SCAN_CANCELLED") {
      cancelled = true;
      stoppedEarly = true;
      log(
        (error && error.message) ||
          "Clear cancelled — reporting attempted/accepted targets only; siblings stay NOT_ATTEMPTED."
      );
      try {
        await restoreFunctional(scanner);
      } catch (_) {
        /* best-effort */
      }
      return finishClearResult();
    }
    throw error;
  }
}

/** Post-clear: re-read each accepted module and only claim success when codes are gone. */
async function verifyAcceptedClears(scanner, api, accepts, label) {
  const verdicts = [];
  for (const acc of accepts || []) {
    const moduleLabel = (acc.node && (acc.node.label || acc.node.request)) || label || "module";
    const gr = acc.gmlanResult;
    const after = gr
      ? {
          codes: gr.after ? gr.after.codes.map((c) => c.code) : [],
          reReadOk: !!(gr.after && gr.after.complete),
          negativeResponse: !!(gr.after && gr.after.negative),
          replies: [],
        }
      : await readModuleCodesForVerifiedClear(scanner, api, acc.node);
    const verdict = evaluateModuleClearVerdict({
      moduleLabel,
      accepted: true,
      beforeCodes: acc.beforeCodes || [],
      afterCodes: after.codes,
      reReadOk: !!after.reReadOk && !after.negativeResponse,
      negativeResponse: !!after.negativeResponse,
    });
    log(verdict.message);
    verdicts.push({ accept: acc, module: moduleLabel, moduleLabel, verdict, after });
  }
  const helper = verifiedClearApi();
  const summary =
    helper && typeof helper.summarizeModuleClearResults === "function"
      ? helper.summarizeModuleClearResults(verdicts)
      : null;
  if (summary && summary.summary) log("Module clear results — " + summary.summary);
  const anyCleared = verdicts.some((v) => v.verdict.ok);
  const allCleared = verdicts.length > 0 && verdicts.every((v) => v.verdict.ok);
  const anyReturned = verdicts.some((v) => v.verdict.status === "returned");
  const anyUnverifiable = verdicts.some(
    (v) => v.verdict.status === "unverifiable" || v.verdict.status === "negative" || v.verdict.status === "no-accept"
  );
  return { verdicts, summary, anyCleared, allCleared, anyReturned, anyUnverifiable };
}

/**
 * After verifyAcceptedClears, promote ACCEPTED_UNVERIFIED → CLEARED only when
 * evaluateVerifiedClear reports status "cleared" (accept + zero-code re-read).
 */
function reclassifyClearTargetsWithVerdicts(clearResult, verified) {
  const helper = verifiedClearApi();
  if (!clearResult || !helper || typeof helper.classifyClearTargetStatuses !== "function") {
    return clearResult && clearResult.targetStatuses ? clearResult.targetStatuses : null;
  }
  const statuses = helper.classifyClearTargetStatuses({
    targets:
      (clearResult.targetStatuses &&
        clearResult.targetStatuses.modules &&
        clearResult.targetStatuses.modules.map((m) => ({
          request: m.request,
          label: m.module,
        }))) ||
      (clearResult.accepts || []).map((a) => a.node).filter(Boolean),
    accepts: clearResult.accepts || [],
    attempted: clearResult.attempted || [],
    stoppedEarly: !!clearResult.stoppedEarly,
    timedOut: !!clearResult.timedOut,
    verdicts: (verified && verified.verdicts) || [],
  });
  if (statuses && statuses.summary) log("Verified clear target statuses — " + statuses.summary);
  clearResult.targetStatuses = statuses;
  return statuses;
}

async function clearEcm() {
  if (!ready) return;
  if (!vehicleWritesAllowed()) {
    log(
      "Vehicle-changing commands are disabled (ATDD_RELEASE_GATES). No Clear ECM was sent."
    );
    return;
  }
  const accepted = await confirmClear("ecm");
  if (!accepted) {
    log("Clear ECM cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const gate = await assertWritePrerequisites(scanner, api, "Clear ECM");
    if (!gate.allowWrite) return;
    log("Clear ECM for " + primaryVehicleLabel() + " — Mode 04 only.");
    await prepareAdapter(scanner);
    await restoreFunctional(scanner);
    const beforeStored = await readModeFamily(scanner, "03", "stored codes before Clear ECM", 10000);
    const beforePending = await readModeFamily(scanner, "07", "pending codes before Clear ECM", 8000);
    // Send Mode 04 once. A second automatic 04 can clear again after the first
    // accept was missed, or after the vehicle already refused. Re-read 03/07 next.
    const emissions = await sendOptional(scanner, api.CLEAR_EMISSIONS, 8000);
    const ecmAccept = clearAccepted(emissions);
    if (ecmAccept) log("Clear ECM accepted (Mode 04).");
    else if (/7F\s*04/i.test(String(emissions || "")) || /7F04/i.test(String(emissions || "").replace(/[^0-9A-Fa-f]/g, ""))) {
      log("Clear ECM refused by the vehicle (Mode 04). Not sending 04 again.");
    } else {
      log("Clear ECM result unknown — no attributed Mode 04 accept. Not sending 04 again.");
    }
    log("Rescanning emissions after Clear ECM (same Mode 03/07 path).");
    await prepareAdapter(scanner);
    const afterStored = await readModeFamily(scanner, "03", "stored codes after clear", 10000);
    const afterPending = await readModeFamily(scanner, "07", "pending codes after clear", 8000);
    const helper = verifiedClearApi();
    const afterParsed =
      helper && typeof helper.codesFromClearReadReplies === "function"
        ? helper.codesFromClearReadReplies(api, [afterStored.reply, afterPending.reply])
        : {
            codes: mergeUnique(afterStored.codes.slice(), afterPending.codes),
            sawNegative: false,
            sawValidDtcList: false,
          };
    const afterCodes = afterParsed.codes.length
      ? afterParsed.codes.slice()
      : mergeUnique(afterStored.codes.slice(), afterPending.codes);
    const negativeResponse = !!(
      afterParsed.sawNegative ||
      (api &&
        typeof api.replyHasNegativeResponse === "function" &&
        (api.replyHasNegativeResponse(afterStored.reply) || api.replyHasNegativeResponse(afterPending.reply)))
    );
    const reReadOk = !!(
      afterParsed.sawValidDtcList ||
      (api &&
        typeof api.isValidPostClearModuleRead === "function" &&
        (api.isValidPostClearModuleRead(afterStored.reply) || api.isValidPostClearModuleRead(afterPending.reply)))
    );
    const verdict = evaluateModuleClearVerdict({
      moduleLabel: "ECM",
      accepted: ecmAccept,
      beforeCodes: mergeUnique(beforeStored.codes.slice(), beforePending.codes),
      afterCodes,
      reReadOk: reReadOk && !negativeResponse,
      negativeResponse,
    });
    log(verdict.message);
    logOperationOutcome(api, "Clear ECM", {
      commandSent: true,
      accepted: !!ecmAccept,
      rejected: !!negativeResponse,
      verified: verdict.ok === true,
      faultsRemain: verdict.ok !== true && !!reReadOk && afterCodes.length > 0,
      remainingCodes: afterCodes,
      reply: emissions,
    });
    recordEngineCodesIntoSession(mergeUnique(beforeStored.codes.slice(), beforePending.codes), "before");
    recordEngineCodesIntoSession(afterCodes, "after");
    showCodes(
      afterCodes,
      [afterStored.reply, afterPending.reply].filter(Boolean).join("\n"),
      verdict.ok ? "After Clear ECM (verified)" : "After Clear ECM (" + verdict.status + ")"
    );
  });
}

async function clearBcm() {
  if (!ready) return;
  if (!vehicleWritesAllowed()) {
    log("Vehicle-changing commands are disabled (ATDD_RELEASE_GATES). No Clear BCM was sent.");
    return;
  }
  if (!moduleConfirmedThisSession("bcm")) {
    refuseUnverifiedModuleAction("Clear BCM", "bcm");
    return;
  }
  const accepted = await confirmClear("bcm");
  if (!accepted) {
    log("Clear BCM cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const profile = adapterProfile || refreshAdapterProfile();
    const gate = await assertWritePrerequisites(scanner, api, "Clear BCM");
    if (!gate.allowWrite) return;
    log("Clear BCM for " + primaryVehicleLabel() + " via " + profile.label + ".");
    await prepareAdapter(scanner);
    const targets =
      (typeof api.allBcmClearTargets === "function" && api.allBcmClearTargets()) || api.GM_BCM_NODES || [];
    const cleared = await clearModuleTargets(scanner, api, profile, {
      targets,
      seedNodes: answeredNodes.filter((node) => api.isBcmNode && api.isBcmNode(node)),
      banner:
        "Clearing BCM via " +
        profile.label +
        " — GMW3110 $04 first on CAN 241, then UDS $14. J1850 6C40F1 fallback.",
      successLabel: "Clear BCM",
      alsoPhysical04: false,
      useProtocolFilter: false,
    });
    if (!cleared.clearedCount) {
      log("Clear BCM: no BCM accept on this adapter pass.");
      logOperationOutcome(api, "Clear BCM", { commandSent: true, accepted: false, unsupported: true });
      return;
    }
    log("Clear BCM accept(s) seen — verifying with BCM re-read (not Mode 03/07 alone).");
    const verified = await verifyAcceptedClears(scanner, api, cleared.accepts, "BCM");
    reclassifyClearTargetsWithVerdicts(cleared, verified);
    if (verified.anyCleared) log("Clear BCM verified clear.");
    else if (verified.anyReturned) log("Clear BCM: codes returned — repair active faults first.");
    else log("Clear BCM: accept not verified on module re-read.");
    logOperationOutcome(api, "Clear BCM", {
      commandSent: true,
      accepted: true,
      verified: !!verified.anyCleared,
      faultsRemain: !!verified.anyReturned,
    });
  });
}

async function clearVehicle() {
  if (!ready) return;
  if (!vehicleWritesAllowed()) {
    log("Vehicle-changing commands are disabled (ATDD_RELEASE_GATES). No Clear ABS / EBCM was sent.");
    return;
  }
  if (!moduleConfirmedThisSession("ebcm")) {
    refuseUnverifiedModuleAction("Clear ABS / EBCM", "ebcm");
    return;
  }
  const accepted = await confirmClear("abs");
  if (!accepted) {
    log("Clear ABS / EBCM cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const profile = adapterProfile || refreshAdapterProfile();
    const gate = await assertWritePrerequisites(scanner, api, "Clear ABS / EBCM");
    if (!gate.allowWrite) return;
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
        " — GMW3110 $04 first on CAN, UDS $14 fallback, J1850 service 14. Read-before-clear. Not TPMS.",
      successLabel: "Clear ABS / EBCM",
      alsoPhysical04: false,
    });

    if (!absCleared.clearedCount) {
      log(absNoAnswerMessage(profile) + " Clear ABS / EBCM did not accept on this pass.");
      logOperationOutcome(api, "Clear ABS / EBCM", {
        commandSent: true,
        accepted: false,
        unsupported: true,
        timedOut: !!absCleared.timedOut,
      });
      showStabilitrakPanel({
        reason: "clear-miss",
        body:
          "Clear ABS did not return an attributed clear-accept (44/54). ABS / BRAKE / Stabilitrak lamps usually stay on until EBCM accepts a clear. Tap Lamps still on for the checklist, or Probe ABS / EBCM and try Clear again.",
      });
      return;
    }

    log("Clear ABS / EBCM accept(s) seen — re-reading EBCM (not Mode 03/07 alone).");
    const verified = await verifyAcceptedClears(scanner, api, absCleared.accepts, "ABS / EBCM");
    reclassifyClearTargetsWithVerdicts(absCleared, verified);
    const returnedCodes = [];
    verified.verdicts.forEach((row) => {
      (row.verdict.returnedCodes || []).forEach((c) => {
        if (returnedCodes.indexOf(c) === -1) returnedCodes.push(c);
      });
    });
    if (returnedCodes.length) {
      showCodes(returnedCodes, "", "ABS / EBCM codes returned after clear");
    }

    if (verified.anyCleared) {
      log("Clear ABS / EBCM verified clear.");
      if (typeof api.postClearBrakeLampHint === "function") log(api.postClearBrakeLampHint());
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "Clear verified (accept + zero codes on EBCM re-read). If ABS / BRAKE / Stabilitrak / Traction Control Off are still lit, finish the lamp reset (key off → door → 60s → drive >10 mph). Tap Lamps still on — start reset.",
        autoStartReset: true,
      });
    } else if (verified.anyReturned) {
      log("Clear ABS / EBCM: codes returned — active faults (e.g. brake switch / C0561) need repair first.");
      showStabilitrakPanel({
        reason: "clear-returned",
        body:
          "EBCM accepted the clear, but chassis codes came straight back on re-read: " +
          returnedCodes.join(", ") +
          ". No scan tool can keep an active fault cleared. Repair the circuit, then Probe ABS and clear again.",
        autoStartReset: false,
      });
    } else {
      log("Clear ABS / EBCM: accept not verified on module re-read.");
      showStabilitrakPanel({
        reason: "clear-unverifiable",
        body:
          "A clear-accept was seen, but EBCM did not answer the post-clear re-read on its expected ID. Not reporting success. Probe ABS / EBCM and export the report.",
        autoStartReset: false,
      });
    }
    logOperationOutcome(api, "Clear ABS / EBCM", {
      commandSent: true,
      accepted: true,
      verified: !!verified.anyCleared,
      faultsRemain: !!verified.anyReturned,
      remainingCodes: returnedCodes,
    });
  });
}

async function clearDicDash() {
  if (!ready) return;
  if (!vehicleWritesAllowed()) {
    log("Vehicle-changing commands are disabled (ATDD_RELEASE_GATES). No Clear DIC / dash was sent.");
    return;
  }
  if (!moduleConfirmedThisSession("bcm") || !moduleConfirmedThisSession("ebcm")) {
    refuseUnverifiedModuleAction("Clear DIC / dash + ABS", "bcm+ebcm");
    return;
  }
  const accepted = await confirmClear("dic");
  if (!accepted) {
    log("Clear DIC / dash + ABS cancelled. Nothing was sent to the vehicle.");
    return;
  }
  await perform(async () => {
    const scanner = active;
    const api = scanApi();
    const profile = adapterProfile || refreshAdapterProfile();
    const gate = await assertWritePrerequisites(scanner, api, "Clear DIC / dash + ABS");
    if (!gate.allowWrite) return;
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
      banner:
        "Clearing BCM (DIC / body messages) via " +
        profile.label +
        " — GMW3110 $04 first on CAN 241, UDS $14 fallback, J1850 6C40F1.",
      successLabel: "Clear BCM",
      alsoPhysical04: false,
      useProtocolFilter: false,
    });
    function recallLine(stage) {
      const rows = stage && stage.irretractable;
      if (!rows || !rows.length) return "";
      return " Already transmitted and cannot be recalled: " + rows.map((row) => row.command).join(", ") + ".";
    }
    if (opCancelRequested || (bcmCleared && bcmCleared.cancelled)) {
      log(
        "Clear DIC / dash + ABS cancelled after BCM stage — ABS / EBCM clear not started. No further vehicle writes or reset/success prompts." +
          recallLine(bcmCleared)
      );
      showStabilitrakPanel({
        reason: "clear-cancelled",
        body:
          "Stop was pressed during Clear DIC / dash + ABS. The BCM stage stopped; ABS / EBCM clear was not started. Tap Clear DIC / dash + ABS again only for a fresh user-initiated clear of both modules.",
        autoStartReset: false,
      });
      return;
    }
    let bcmVerified = null;
    if (!bcmCleared.clearedCount) {
      log("Clear BCM (DIC): no BCM accept on this adapter pass. Reporting BCM failure separately.");
      bcmVerified = {
        anyCleared: false,
        allCleared: false,
        anyReturned: false,
        anyUnverifiable: true,
        verdicts: [{ module: "BCM", verdict: { ok: false, status: "no-accept", message: "BCM: no clear-accept." } }],
      };
    } else {
      log("Clear BCM (DIC) accept(s) — verifying BCM re-read.");
      bcmVerified = await verifyAcceptedClears(scanner, api, bcmCleared.accepts, "BCM");
      reclassifyClearTargetsWithVerdicts(bcmCleared, bcmVerified);
    }
    if (opCancelRequested) {
      log(
        "Clear DIC / dash + ABS cancelled after BCM verify — ABS / EBCM clear not started. No further vehicle writes or reset/success prompts." +
          recallLine(bcmCleared)
      );
      showStabilitrakPanel({
        reason: "clear-cancelled",
        body:
          "Stop was pressed during Clear DIC / dash + ABS. ABS / EBCM clear was not started. Tap Clear DIC / dash + ABS again only for a fresh user-initiated clear of both modules.",
        autoStartReset: false,
      });
      return;
    }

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
        " — GMW3110 $04 first, then UDS $14 / J1850. Not TPMS.",
      successLabel: "Clear ABS / EBCM",
      alsoPhysical04: false,
    });
    if (opCancelRequested || (absCleared && absCleared.cancelled)) {
      log(
        "Clear DIC / dash + ABS cancelled during ABS / EBCM stage — not reporting overall success; no reset/success prompts." +
          recallLine(bcmCleared) +
          recallLine(absCleared)
      );
      showStabilitrakPanel({
        reason: "clear-cancelled",
        body:
          "Stop was pressed during the ABS / EBCM stage of Clear DIC / dash + ABS. Not claiming overall success. Tap Clear DIC / dash + ABS again for a fresh operation.",
        autoStartReset: false,
      });
      return;
    }
    let absVerified = null;
    if (!absCleared.clearedCount) {
      log(absNoAnswerMessage(profile) + " Clear ABS / EBCM did not accept on this pass.");
      absVerified = {
        anyCleared: false,
        allCleared: false,
        anyReturned: false,
        anyUnverifiable: true,
        verdicts: [
          {
            module: "ABS / EBCM",
            verdict: { ok: false, status: "no-accept", message: "ABS / EBCM: no clear-accept." },
          },
        ],
      };
    } else {
      log("Clear ABS after DIC — verifying EBCM re-read (not Mode 03/07 alone).");
      absVerified = await verifyAcceptedClears(scanner, api, absCleared.accepts, "ABS / EBCM");
      reclassifyClearTargetsWithVerdicts(absCleared, absVerified);
    }
    const helper = verifiedClearApi();
    const combined =
      helper && typeof helper.summarizeModuleClearResults === "function"
        ? helper.summarizeModuleClearResults([
            ...(bcmVerified && bcmVerified.verdicts ? bcmVerified.verdicts : []),
            ...(absVerified && absVerified.verdicts ? absVerified.verdicts : []),
          ])
        : null;
    const bcmOk = !!(bcmVerified && bcmVerified.anyCleared);
    const absOk = !!(absVerified && absVerified.anyCleared);
    const moduleLine =
      (combined && combined.summary) ||
      ("BCM: " + (bcmOk ? "cleared" : "failed") + "; ABS/EBCM: " + (absOk ? "cleared" : "failed"));
    log("DIC individual module results — " + moduleLine);
    logOperationOutcome(api, "Clear DIC / dash + ABS", {
      commandSent: true,
      accepted: !!((bcmCleared && bcmCleared.clearedCount) || (absCleared && absCleared.clearedCount)),
      verified: bcmOk && absOk,
      faultsRemain: !!((absVerified && absVerified.anyReturned) || (bcmVerified && bcmVerified.anyReturned)),
      unsupported: !(bcmCleared && bcmCleared.clearedCount) && !(absCleared && absCleared.clearedCount),
    });
    if (bcmOk && absOk) {
      if (typeof api.postClearBrakeLampHint === "function") log(api.postClearBrakeLampHint());
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "DIC / dash + ABS verified on both BCM and EBCM (" +
          moduleLine +
          "). Tap Turn ON / re-enable to finish Stabilitrak / Traction (key off → door → 60s → drive >10 mph). Codes may return if the DIY repair is still open — that is expected.",
        autoStartReset: true,
      });
    } else if (absVerified && absVerified.anyReturned) {
      showStabilitrakPanel({
        reason: "clear-returned",
        body:
          "Individual results — " +
          moduleLine +
          ". Chassis codes returned on EBCM re-read. Repair the active fault first, then Probe ABS and clear again. One module success does not conceal another failure.",
        autoStartReset: false,
      });
    } else {
      showStabilitrakPanel({
        reason: bcmOk || absOk ? "clear-partial" : "clear-miss",
        body:
          "Individual results — " +
          moduleLine +
          ". Overall DIC clear is not success unless BCM and ABS / EBCM both verify. Probe the failed module and export the report.",
        autoStartReset: false,
      });
    }
  });
}

async function camCrankRelearn() {
  if (!ready) return;
  const avail =
    scanApi() && typeof scanApi().featureAvailability === "function"
      ? scanApi().featureAvailability({
          gates: releaseGates(),
          profile: adapterProfile || refreshAdapterProfile(),
          vehicleLabel: primaryVehicleLabel(),
        })
      : null;
  if (!avail || !avail.caseRelearn.available) {
    const reason =
      (avail && avail.caseRelearn && avail.caseRelearn.reason) ||
      "CASE / cam-crank relearn unavailable for this vehicle/scanner/gates combination.";
    log(reason + " No AE command was sent.");
    const session = diagSession();
    if (session && typeof session.recordOutcome === "function") {
      session.recordOutcome("Cam / crank relearn", false, reason);
    }
    return;
  }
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
          // Only a $EE positive response counts. Adapter OK / echoed AE command / 6C header are not accepts.
          const dcAccepted =
            api && typeof api.deviceControlAccepted === "function" ? api.deviceControlAccepted(reply) : false;
          if (dcAccepted) {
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

async function resetChassisAid(kind) {
  if (!ready) return;
  if (!vehicleWritesAllowed()) {
    log(
      "Vehicle-changing commands are disabled on this App Store candidate until Michael records physical verification and re-enables ATDD_RELEASE_GATES.allow_unverified_vehicle_writes."
    );
    return;
  }
  if (!moduleConfirmedThisSession("ebcm")) {
    refuseUnverifiedModuleAction("Reset " + String(kind || "chassis"), "ebcm");
    return;
  }
  let api;
  try {
    api = scanApi();
  } catch (error) {
    log(error?.message || String(error));
    return;
  }
  const session = diagSession();
  const label =
    (typeof api.chassisResetLabel === "function" && api.chassisResetLabel(kind)) || "Chassis reset";
  const explain =
    (typeof api.chassisResetExplain === "function" && api.chassisResetExplain(kind)) || "";
  const accepted = await confirmScannerAction({
    title: label + "?",
    body:
      explain +
      " This probes chassis codes first, clears EBCM over J1850 + CAN, then re-reads accepted modules. Success requires attributed accept + zero-code re-read (not bare 54).",
    note:
      "Mode 04 engine clear is not used. Lamps can stay lit until key-off / door / 60s / >10 mph even after a verified clear. Active wheel-speed faults block a lasting reset.",
    confirmLabel: label,
  });
  if (!accepted) {
    log(label + " cancelled. Nothing was sent to the vehicle.");
    return;
  }

  await perform(async () => {
    const scanner = active;
    const profile = adapterProfile || refreshAdapterProfile();
    if (session) {
      session.logEvent("reset-start", label + " via " + profile.label);
    }
    log(label + " for " + primaryVehicleLabel() + " via " + profile.label + ".");
    if (explain) log(explain);

    await prepareAdapter(scanner);

    const sensors =
      typeof api.chassisSensorCapability === "function" ? api.chassisSensorCapability(profile) : null;
    if (sensors && sensors.notes) {
      sensors.notes.forEach(function (note) {
        log("Sensor honesty: " + note);
      });
    }

    const gate = await assertWritePrerequisites(scanner, api, label);
    if (!gate.allowWrite) return;
    log(
      "Steering angle calibration write: unsupported on this scanner class (OEM/Tech2). No unverified SAS command sent."
    );

    log("Step 1/4 — Probe ABS / EBCM for active faults (before clear).");
    if (session) {
      session.setCodesBefore([], []);
    }
    const beforeSections = [];
    const beforeHits = await probeAbsShort(scanner, beforeSections);
    const beforeReport = buildProbeReport(beforeSections, beforeHits);
    recordProbeIntoSession(beforeReport, beforeHits, "before");
    if (beforeReport.uniqueCodes.length) {
      const existing = field.value.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      showCodes(
        mergeUnique(existing, beforeReport.uniqueCodes),
        beforeSections.map((s) => s.raw).join("\n"),
        "Codes before reset"
      );
    }
    const beforeChassis =
      (session && session.get().chassisCodesBefore) || beforeReport.chassisCodes || [];
    if (beforeChassis.length) {
      log("Chassis codes before reset: " + beforeChassis.join(", "));
    }

    const nodes = [];
    const seen = new Set();
    function addNode(node) {
      const key = String(node?.request || "").toUpperCase();
      if (!key || seen.has(key)) return;
      if (api.isBcmNode && api.isBcmNode(node)) return;
      seen.add(key);
      nodes.push(node);
    }
    answeredNodes.forEach(addNode);
    if (typeof api.allAbsClearTargets === "function") {
      api.allAbsClearTargets().forEach(addNode);
    } else if (typeof api.chassisAbsCandidates === "function") {
      api.chassisAbsCandidates().forEach(addNode);
    } else {
      (api.SIERRA_ABS_PROBE_NODES || api.GM_CANDIDATE_NODES || []).forEach(addNode);
    }
    answeredNodes = nodes;

    log("Step 2/4 — Clear ABS / EBCM (GMW3110 $04 / UDS $14 — not functional Mode 04 alone).");
    const absCleared = await clearModuleTargets(scanner, api, profile, {
      targets: nodes,
      banner:
        label +
        " clearing EBCM via " +
        profile.label +
        " — attributed accept + module re-read. Not TPMS.",
      successLabel: label,
      alsoPhysical04: false,
    });

    log("Step 3/4 — Re-read accepted EBCM modules after clear (silence is not success).");
    const verified = await verifyAcceptedClears(scanner, api, absCleared.accepts, label);
    reclassifyClearTargetsWithVerdicts(absCleared, verified);
    const afterSections = [];
    const afterHits = await probeAbsShort(scanner, afterSections);
    const afterReport = buildProbeReport(afterSections, afterHits);
    recordProbeIntoSession(afterReport, afterHits, "after");
    if (afterReport.uniqueCodes.length) {
      showCodes(
        afterReport.uniqueCodes,
        afterSections.map((s) => s.raw).join("\n"),
        "Codes after reset"
      );
    }

    let afterChassis = afterReport.chassisCodes || [];
    verified.verdicts.forEach((row) => {
      (row.verdict.returnedCodes || []).forEach((c) => {
        if (String(c).charAt(0) === "C" && afterChassis.indexOf(c) === -1) afterChassis.push(c);
      });
    });
    if (session) {
      const afterSnap = session.get();
      afterChassis = (afterSnap.chassisCodesAfter || afterSnap.chassisCodesBefore || afterChassis).slice();
    }
    const blockers =
      (typeof api.blockingChassisCodes === "function" && api.blockingChassisCodes(afterChassis)) || [];

    const failureActions =
      (typeof api.chassisResetFailureActions === "function" &&
        api.chassisResetFailureActions(kind, {
          noAccept: !absCleared.clearedCount,
          activeChassis: blockers.length ? blockers : afterChassis,
        })) ||
      [];

    if (!absCleared.clearedCount) {
      const explanation =
        absNoAnswerMessage(profile) +
        " " +
        label +
        " did not receive an attributed clear-accept (44/54). Reporting FAILURE — not a successful reset.";
      log(explanation);
      logOperationOutcome(api, label, {
        commandSent: true,
        accepted: false,
        unsupported: true,
        timedOut: !!absCleared.timedOut,
      });
      failureActions.forEach(function (step, i) {
        log("Troubleshoot " + (i + 1) + ": " + step);
      });
      if (session) {
        session.recordOutcome(label, false, explanation);
        session.addCorrectiveActions(failureActions);
        session.setCodesAfter([], afterChassis);
      }
      showStabilitrakPanel({
        reason: "reset-miss",
        body:
          label +
          " failed: no attributed EBCM clear-accept (44/54). Follow the auto troubleshooting in the log. FIXD cannot be reflashed — open Adapter reach for capture-teach or chassis adapter options.",
      });
      showAdapterReachPanel({ reason: "no-accept" });
      return;
    }

    // Empty / silent after-probe must not count as "no faults remain".
    if (!verified.anyCleared && (verified.anyUnverifiable || !afterReport.answered)) {
      const explanation =
        label +
        " got a clear-accept, but the EBCM post-clear re-read did not answer on the expected ID. Silence is not success — reporting FAILURE.";
      log(explanation);
      logOperationOutcome(api, label, { commandSent: true, accepted: true, verified: false });
      failureActions.forEach(function (step, i) {
        log("Troubleshoot " + (i + 1) + ": " + step);
      });
      if (session) {
        session.recordOutcome(label, false, explanation);
        session.addCorrectiveActions(failureActions);
        session.setCodesAfter([], afterChassis);
      }
      showStabilitrakPanel({
        reason: "reset-unverifiable",
        body: explanation + " Probe ABS / EBCM and export the report before retrying.",
        autoStartReset: false,
      });
      return;
    }

    if (blockers.length || verified.anyReturned) {
      const returned = blockers.length ? blockers : afterChassis;
      const explanation =
        label +
        " got clear-accept, but blocking chassis codes remain: " +
        returned.join(", ") +
        ". Lamps will return until those faults are repaired. Not reporting a clean success.";
      log(explanation);
      logOperationOutcome(api, label, {
        commandSent: true,
        accepted: true,
        faultsRemain: true,
        remainingCodes: returned,
      });
      failureActions.forEach(function (step, i) {
        log("Troubleshoot " + (i + 1) + ": " + step);
      });
      if (session) {
        session.recordOutcome(label, false, explanation);
        session.addCorrectiveActions(failureActions);
        session.setCodesAfter([], afterChassis);
      }
      showStabilitrakPanel({
        reason: "reset-faults-remain",
        body:
          explanation +
          " Tap Lamps still on after the repair, or finish the lamp self-test if codes are gone.",
        autoStartReset: false,
      });
      return;
    }

    if (!verified.anyCleared) {
      const explanation =
        label + " clear-accept was not verified by a zero-code EBCM re-read. Not reporting success.";
      log(explanation);
      logOperationOutcome(api, label, { commandSent: true, accepted: true, verified: false });
      if (session) {
        session.recordOutcome(label, false, explanation);
        session.setCodesAfter([], afterChassis);
      }
      showStabilitrakPanel({
        reason: "reset-unverifiable",
        body: explanation,
        autoStartReset: false,
      });
      return;
    }

    const successExplain =
      label +
      " clear verified (attributed accept + zero codes on EBCM re-read). Lamps may still stay lit until key-off → door → 60s → drive >10 mph. " +
      "Reporting clear success only — not inventing a lamp-off result.";
    log("Step 4/4 — " + successExplain);
    logOperationOutcome(api, label, { commandSent: true, accepted: true, verified: true, faultsRemain: false });
    if (typeof api.postClearBrakeLampHint === "function") {
      log(api.postClearBrakeLampHint());
    }
    if (session) {
      session.recordOutcome(label, true, successExplain);
      session.addCorrectiveActions([
        "Finish the EBCM lamp self-test: key off, door cycle, wait 60s, drive above ~10 mph.",
        "If lamps return with codes, Probe ABS and repair the active fault before clearing again.",
      ]);
      session.setCodesAfter([], afterChassis);
    }
    showStabilitrakPanel({
      reason: "reset-ok",
      body:
        label +
        " verified by EBCM. Complete the lamp reset now (key off → door → 60s → >10 mph). Tap Lamps still on if telltales remain.",
      autoStartReset: true,
    });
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

function tpmsProcedure(mode) {
  const pack = window.ATDDTpmsRelearn;
  const proc =
    (pack && typeof pack.procedureForVehicle === "function" && pack.procedureForVehicle(primaryVehicleLabel())) ||
    (pack && pack.SIERRA_2008) ||
    null;
  if (!proc) return null;
  return {
    proc: proc,
    steps: mode === "dic" ? proc.dicSteps : proc.keyFobSteps,
  };
}

function renderTpmsPanel(mode) {
  const pack = window.ATDDTpmsRelearn;
  const selected = tpmsProcedure(mode || "keyfob");
  if (!selected) return;
  const panelEl = el("tpmsPanel");
  const body = el("tpmsPanelBody");
  const distinction = el("tpmsDistinction");
  const stepsEl = el("tpmsSteps");
  const mapEl = el("tpmsTireMap");
  const scannerNote = el("tpmsScannerNote");
  const proc = selected.proc;
  if (panelEl) panelEl.hidden = false;
  if (body) {
    body.textContent =
      proc.label +
      " · " +
      proc.system +
      ". Use key fob or DIC to enter learn mode, then activate sensors LF → RF → RR → LR.";
  }
  if (distinction) {
    distinction.textContent =
      "Relearn existing: " + proc.distinction.relearn + " Program new: " + proc.distinction.program;
  }
  if (mapEl && pack && typeof pack.tireMapSvg === "function") {
    mapEl.innerHTML = pack.tireMapSvg();
  }
  if (stepsEl) {
    stepsEl.innerHTML = selected.steps
      .map(function (step) {
        return "<li>" + String(step).replace(/</g, "&lt;") + "</li>";
      })
      .join("");
  }
  if (scannerNote) {
    scannerNote.textContent =
      (proc.scannerAssisted && proc.scannerAssisted.whatAppDoes) ||
      "Manual relearn only on this adapter class.";
    if (proc.scannerAssisted && !proc.scannerAssisted.supported) {
      scannerNote.textContent += " Unsupported: " + proc.scannerAssisted.reason;
    }
  }
  if (panelEl) panelEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function showTpmsPanel() {
  renderTpmsPanel("keyfob");
  const session = diagSession();
  if (session) {
    session.addUnsupported("TPMS new-sensor programming over ELM327/FIXD");
    session.logEvent("tpms", "Opened TPMS relearn panel for " + primaryVehicleLabel());
  }
  log("Opened TPMS — Tire Pressure Sensor Relearn for " + primaryVehicleLabel() + ".");
  log("Relearn = existing sensors. Program new sensors = TPMS tool required (not this scanner).");
}

function hideTpmsPanel() {
  const panelEl = el("tpmsPanel");
  if (panelEl) panelEl.hidden = true;
}

function confirmTpmsSuccess() {
  const pack = window.ATDDTpmsRelearn;
  const proc =
    (pack && typeof pack.procedureForVehicle === "function" && pack.procedureForVehicle(primaryVehicleLabel())) ||
    null;
  const criteria = (proc && proc.successCriteria) || [];
  const session = diagSession();
  const explanation =
    "Owner tapped the TPMS check. Dummy Diagnostics did not receive a vehicle confirmation. No scanner-programmed sensor IDs were written.";
  log("Owner tapped the TPMS check. Dummy Diagnostics did not receive a vehicle confirmation, so this is not a successful relearn.");
  criteria.forEach(function (c, i) {
    log("TPMS check " + (i + 1) + ": " + c);
  });
  if (session) {
    session.recordOutcome("TPMS relearn", false, explanation);
    session.logEvent("tpms-success", explanation);
  }
  const body = el("tpmsPanelBody");
  if (body) body.textContent = "The app did not receive a vehicle confirmation. Check the horn chirp and the TPMS lamp on the truck.";
}

function showAdapterReachPanel(options) {
  const opts = options || {};
  const api = window.ATDDVehicleScan;
  const profile = adapterProfile || refreshAdapterProfile();
  const pack = api && typeof api.adapterReachPaths === "function" ? api.adapterReachPaths(profile) : null;
  const reachPanel = el("adapterReachPanel");
  const title = el("adapterReachTitle");
  const body = el("adapterReachBody");
  const steps = el("adapterReachSteps");
  if (!reachPanel || !pack) return;
  reachPanel.hidden = false;
  if (title) {
    title.innerHTML =
      "<strong>" + pack.title + "</strong> — " + (profile.label || profile.id || "adapter");
  }
  if (body) {
    body.textContent =
      (opts.reason === "no-accept" ? "No EBCM clear-accept on this pass. " : "") + pack.summary;
  }
  if (steps) {
    steps.innerHTML = (pack.paths || [])
      .map(function (path) {
        const mark = path.available ? "Available" : "Not available";
        return (
          "<li><strong>" +
          mark +
          " — " +
          String(path.label || "").replace(/</g, "&lt;") +
          ":</strong> " +
          String(path.detail || "").replace(/</g, "&lt;") +
          "</li>"
        );
      })
      .join("");
  }
  log("Adapter reach for " + (profile.label || profile.id) + ": " + pack.summary);
  (pack.paths || []).forEach(function (path) {
    log((path.available ? "PATH OK" : "PATH NO") + " — " + path.label + ": " + path.detail);
  });
  const session = diagSession();
  if (session) {
    session.logEvent("adapter-reach", pack.summary);
    session.addUnsupported("FIXD / app-locked dongle firmware reflash (no public bootloader)");
  }
  reachPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function hideAdapterReachPanel() {
  const reachPanel = el("adapterReachPanel");
  if (reachPanel) reachPanel.hidden = true;
}

function bindAdapterReachUi() {
  const openBtn = el("btnBtAdapterReach");
  const hideBtn = el("btnAdapterReachHide");
  if (openBtn) openBtn.onclick = () => showAdapterReachPanel({});
  if (hideBtn) hideBtn.onclick = () => hideAdapterReachPanel();
}

function bindTpmsUi() {
  const openBtn = tpmsRelearnBtn || el("btnBtTpmsRelearn");
  const keyFob = el("btnTpmsKeyFob");
  const dic = el("btnTpmsDic");
  const ok = el("btnTpmsConfirmSuccess");
  const hide = el("btnTpmsHide");
  if (openBtn) openBtn.onclick = () => showTpmsPanel();
  if (keyFob) {
    keyFob.onclick = () => {
      renderTpmsPanel("keyfob");
      log("Showing key-fob TPMS relearn steps.");
    };
  }
  if (dic) {
    dic.onclick = () => {
      renderTpmsPanel("dic");
      log("Showing DIC TPMS relearn steps.");
    };
  }
  if (ok) ok.onclick = () => confirmTpmsSuccess();
  if (hide) hide.onclick = () => hideTpmsPanel();
}

async function copyDiagnosticReport() {
  const session = diagSession();
  const text = session && typeof session.toText === "function" ? session.toText() : "";
  const reportPanel = el("diagReportPanel");
  const preview = el("diagReportPreview");
  if (reportPanel) reportPanel.hidden = false;
  if (preview) {
    preview.hidden = false;
    preview.textContent = text || "(empty report — connect and run a probe/reset first)";
  }
  if (!text) {
    log("Diagnostic report is empty.");
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      log("Diagnostic report copied to clipboard.");
      return;
    }
  } catch (_) {
    /* fall through */
  }
  log("Clipboard unavailable. Report is shown in the Diagnostic report panel — select and copy manually.");
}

function exportDiagnosticReport() {
  const session = diagSession();
  const text = session && typeof session.toText === "function" ? session.toText() : "";
  const reportPanel = el("diagReportPanel");
  const preview = el("diagReportPreview");
  if (reportPanel) reportPanel.hidden = false;
  if (preview) {
    preview.hidden = false;
    preview.textContent = text || "(empty report)";
  }
  if (!text) {
    log("Nothing to export yet.");
    return;
  }
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dummy-diagnostics-report-" + Date.now() + ".txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1000);
  log("Diagnostic report export started (" + a.download + ").");
}

async function copyProbeReport() {
  const session = diagSession();
  const text = session && typeof session.toProbeOnlyText === "function" ? session.toProbeOnlyText() : "";
  const reportPanel = el("diagReportPanel");
  const preview = el("diagReportPreview");
  if (reportPanel) reportPanel.hidden = false;
  if (preview) {
    preview.hidden = false;
    preview.textContent = text || "(empty probe report — run Probe ABS / EBCM first)";
  }
  if (!text) {
    log("Probe-only report is empty.");
    return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      log("Probe-only report copied to clipboard.");
      return;
    }
  } catch (_) {
    /* fall through */
  }
  log("Clipboard unavailable. Probe-only report is shown in the Diagnostic report panel.");
}

function exportProbeReport() {
  const session = diagSession();
  const text = session && typeof session.toProbeOnlyText === "function" ? session.toProbeOnlyText() : "";
  const reportPanel = el("diagReportPanel");
  const preview = el("diagReportPreview");
  if (reportPanel) reportPanel.hidden = false;
  if (preview) {
    preview.hidden = false;
    preview.textContent = text || "(empty probe report)";
  }
  if (!text) {
    log("Nothing to export from probe-only report yet.");
    return;
  }
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dummy-diagnostics-probe-report-" + Date.now() + ".txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () {
    URL.revokeObjectURL(url);
  }, 1000);
  log("Probe-only report export started (" + a.download + ").");
}

function refreshCompatibilityReport() {
  const panel = el("scannerCompatPanel");
  const body = el("scannerCompatBody");
  if (!body) return;
  const caps = typeof window !== "undefined" ? window.ATDDVehicleCapabilities : null;
  if (!caps || typeof caps.compatibilityReport !== "function") {
    body.textContent = "Compatibility helper not loaded.";
    return;
  }
  const report = caps.compatibilityReport(adapterProfile || { id: "generic", label: "not connected" }, sessionVehicle, {
    writesAllowed: vehicleWritesAllowed(),
    caseRelearnAllowed: caseRelearnAllowed(),
  });
  const lines = [
    report.rule,
    "Vehicle: " + report.vehicleLabel + " (identified=" + report.vehicleIdentified + ", family=" + report.makeFamily + ")",
    "Scanner: " + report.scannerLabel + (report.ebcmClaim ? " · " + report.ebcmClaim : ""),
    "Hidden controls: " + (report.hiddenControls.length ? report.hiddenControls.join(", ") : "(none)"),
    "Unavailable / not claimed:",
  ].concat((report.unavailable || []).map((u) => " • " + u));
  const specs = typeof window !== "undefined" ? window.ATDDVehicleSpecs : null;
  if (specs && typeof specs.specsForVehicle === "function") {
    const pack = specs.specsForVehicle(sessionVehicle);
    lines.push("Specs known: " + (Object.keys(pack.known).length ? Object.keys(pack.known).join(", ") : "(none)"));
    lines.push("Specs " + specs.NOT_IN_BUNDLE + ": " + Object.keys(pack.missing).join(", "));
  }
  body.textContent = lines.join("\n");
  if (panel) panel.hidden = false;
}

function applyManualVehicleFromFields() {
  const yearEl = el("year");
  const makeEl = el("make");
  const modelEl = el("model");
  const engineEl = el("engine");
  const transEl = el("trans");
  const fuelEl = el("fuel");
  const year = yearEl && yearEl.value ? Number(yearEl.value) : null;
  const make = makeEl && makeEl.value ? String(makeEl.value).trim() : "";
  const model = modelEl && modelEl.value ? String(modelEl.value).trim() : "";
  if (!make && !model && !(year && Number.isFinite(year))) {
    log("Manual identify needs year, make, or model.");
    return null;
  }
  const catalog = typeof window !== "undefined" ? window.VehicleCatalog : null;
  let entry = null;
  if (catalog && typeof catalog.matchYmm === "function") {
    entry = catalog.matchYmm(year, make || null, model || null);
  }
  if (entry) {
    const label =
      (catalog && typeof catalog.entryLabel === "function" && catalog.entryLabel(entry)) ||
      entry.display_name ||
      [entry.make, entry.model, entry.year_text || entry.year].filter(Boolean).join(" ");
    const applied = {
      year: entry.year || entry.year_start || null,
      make: entry.make || null,
      model: entry.model || null,
      engine: (engineEl && engineEl.value && String(engineEl.value).trim()) || null,
      transmission: (transEl && transEl.value && String(transEl.value).trim()) || null,
      fuel: (fuelEl && fuelEl.value && String(fuelEl.value).trim()) || null,
      vin: (sessionVehicle && sessionVehicle.vin) || null,
      catalogId: entry.id || null,
      label: label,
      source: "manual+catalog",
      confidence: "ymm-manual",
      addressingPolicy: "identify-before-module-writes",
      category: entry.category || "Car/Truck",
    };
    if (applied.engine) applied.label = applied.label + " · " + applied.engine;
    setSessionVehicle(applied);
    log("Manual vehicle applied from catalog: " + primaryVehicleLabel());
    refreshCompatibilityReport();
    return sessionVehicle;
  }
  const manual = {
    year: Number.isFinite(year) ? year : null,
    make: make || null,
    model: model || null,
    engine: (engineEl && engineEl.value && String(engineEl.value).trim()) || null,
    transmission: (transEl && transEl.value && String(transEl.value).trim()) || null,
    fuel: (fuelEl && fuelEl.value && String(fuelEl.value).trim()) || null,
    vin: (sessionVehicle && sessionVehicle.vin) || null,
    catalogId: null,
    label: [year, make, model].filter(Boolean).join(" ") || "Manual vehicle",
    source: "manual",
    confidence: make && model && year ? "ymm-manual" : "manual",
    addressingPolicy: "identify-before-module-writes",
    category: "Car/Truck",
  };
  setSessionVehicle(manual);
  log("Manual vehicle applied: " + primaryVehicleLabel());
  refreshCompatibilityReport();
  return sessionVehicle;
}

function wireScannerUi() {
  if (!panel) return;
  const lead = panel.querySelector(".lead");
  const heading = panel.querySelector("h2");
  const help = el("btHelp");
  // Keep launch text simple — do not call scanApi() during cold start.
  const writes = vehicleWritesAllowed();
  setText(
    lead,
    "(Mode 01/03 only). FIXD compatibility is " +
      FIXD_COMPATIBILITY +
      ". Connect opens a Bluetooth link. ELM327-class adapters, including FIXD, can run diagnostics after the adapter answers. Live data is Mode 01 and only appears when the vehicle replies. Innova 3020RS uses Repair Sol 2; this app opens that VCI channel experimentally and does not decode encrypted report blocks into DTCs."
    );
  setText(heading, "Scanner");
  setText(
    help,
    "A successful Mode 03 read lists decoded codes below this card. Live data is listed under that. Press the scanner pair button, then pick it in the iPhone list. Diagnostic buttons appear only for an ELM327 channel on an identified vehicle. " +
      (writes
        ? "Clears and resets stay off until that vehicle and scanner support them. No simulated data."
        : "Vehicle-changing writes are DISABLED on this App Store candidate until field-verified.")
  );
  setText(connect, "Connect OBD-II Scanner");
  if (probeAbsBtn) setText(probeAbsBtn, "Probe ABS / EBCM");
  if (tpmsRelearnBtn) setText(tpmsRelearnBtn, "TPMS — Tire Pressure Sensor Relearn");
  if (diagReportBtn) setText(diagReportBtn, "Copy diagnostic report");
  if (exportDiagReportBtn) setText(exportDiagReportBtn, "Export diagnostic report");
  if (probeReportBtn) setText(probeReportBtn, "Copy probe-only report");
  if (exportProbeReportBtn) setText(exportProbeReportBtn, "Export probe-only report");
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
        "App Store candidate: Mode 04 / module clear / CASE relearn / chassis resets are disabled until physical vehicle verification is recorded and Michael re-enables writes.";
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
      ? "iPhone Bluetooth is available. Identify the vehicle after Connect. FIXD compatibility is " + FIXD_COMPATIBILITY + "."
      : "The native Bluetooth connection is unavailable in this copy."
  );
  buttons();
  if (connect) connect.onclick = () => choose();
  if (scanAll) scanAll.onclick = () => choose();
  if (read) read.onclick = readVehicle;
  if (probeAbsBtn) probeAbsBtn.onclick = probeAbsOnly;
  if (clearEcmBtn) clearEcmBtn.onclick = clearEcm;
  if (clearBcmBtn) clearBcmBtn.onclick = clearBcm;
  if (clear) clear.onclick = clearVehicle;
  if (clearDicBtn) clearDicBtn.onclick = clearDicDash;
  if (resetAbsBtn) resetAbsBtn.onclick = () => void resetChassisAid("abs");
  if (resetTractionBtn) resetTractionBtn.onclick = () => void resetChassisAid("traction");
  if (resetStabilitrakBtn) resetStabilitrakBtn.onclick = () => void resetChassisAid("stabilitrak");
  if (relearnBtn) relearnBtn.onclick = camCrankRelearn;
  const cancelScanBtn = el("btnBtCancelScan");
  if (cancelScanBtn) cancelScanBtn.onclick = () => requestScanCancel();
  if (diagReportBtn) diagReportBtn.onclick = () => void copyDiagnosticReport();
  if (exportDiagReportBtn) exportDiagReportBtn.onclick = () => exportDiagnosticReport();
  if (probeReportBtn) probeReportBtn.onclick = () => void copyProbeReport();
  if (exportProbeReportBtn) exportProbeReportBtn.onclick = () => exportProbeReport();
  const manualBtn = el("btnBtIdentifyManual");
  if (manualBtn) {
    manualBtn.onclick = () => {
      const card = el("vehicleFieldsCard");
      if (card && typeof card.open !== "undefined") card.open = true;
      applyManualVehicleFromFields();
    };
  }
  const compatBtn = el("btnBtCompatReport");
  if (compatBtn) compatBtn.onclick = () => refreshCompatibilityReport();
  bindStabilitrakUi();
  bindTpmsUi();
  bindAdapterReachUi();
  const session = diagSession();
  if (session && typeof session.reset === "function") {
    session.reset({ vehicleLabel: primaryVehicleLabel() });
  }
  refreshDiagReportSummary();
  refreshCompatibilityReport();
  if (disconnect) {
    disconnect.onclick = () =>
      perform(async () => {
        await release(active);
        log("Disconnected.");
      });
  }
  buttons();
}

function explainConnectionFailure(error) {
  const msg = (error && error.message) || String(error || "unknown Bluetooth error");
  if (/^DUMMY DIAGNOSTICS/.test(msg)) return msg;
  if (/cancel/i.test(msg)) {
    return "DUMMY DIAGNOSTICS: no scanner was selected. The iPhone Bluetooth list was closed. No diagnostic command was sent.";
  }
  if (/timed out|timeout/i.test(msg)) {
    return "DUMMY DIAGNOSTICS: Bluetooth link failed. The phone did not finish connecting within 20 seconds. The scanner may be off, out of range, or paired only inside Repair Sol 2. No diagnostic command was sent. Detail: " + msg;
  }
  if (/Bluetooth is off/i.test(msg)) {
    return "DUMMY DIAGNOSTICS: " + msg + " No diagnostic command was sent.";
  }
  return "DUMMY DIAGNOSTICS connection failed. " + msg + " No diagnostic command was sent.";
}

function formatGattLog(services) {
  if (!services || !services.length) return "(no GATT services reported)";
  return services
    .map(function (svc) {
      const chars = (svc.characteristics || [])
        .map(function (item) {
          const props = item.properties || {};
          const names = Object.keys(props).filter(function (key) { return props[key]; });
          return (item.uuid || "?") + (names.length ? " [" + names.join(",") + "]" : "");
        })
        .join("; ");
      return (svc.uuid || "?") + (chars ? " characteristics " + chars : "");
    })
    .join(" | ");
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
        opCancelRequested = true;
        log(
          "Bluetooth disconnected — Stop latched. Any clear command already transmitted cannot be recalled. No further clear commands will be sent."
        );
        void release(scanner).finally(buttons);
      },
    });
    active = scanner;
    log("Choose a scanner. Vehicle identification runs only after an ELM-class adapter answers.");
    log("FIXD compatibility is " + FIXD_COMPATIBILITY + ".");
    log("Looking for an Innova 3020RS (Apple may show CodeReader…). Scan codes on the handheld first, close the Repair Sol 2 app, keep the tool in the vehicle, then Connect here. Pairing the tool in iPhone Settings hides it from this scan.");
    const adapters = window.ATDDBleAdapters;
    let store = null;
    try {
      store = localStorage;
    } catch (_) {
      store = null;
    }
    const remembered =
      adapters && typeof adapters.readRemembered === "function" ? adapters.readRemembered(store) : [];
    let device = null;
    let opened = null;
    let seen = [];
    try {
      seen = await scanner.survey(6000);
    } catch (err) {
      log(explainConnectionFailure(err));
      seen = [];
    }
    if (seen.length) {
      log(
        "Bluetooth names seen: " +
          seen
            .map(function (row) {
              return row.name + (row.source === "connected" ? " (already connected to the phone)" : "");
            })
            .join(", ") +
          "."
      );
    } else {
      log("No named Bluetooth scanner was advertising. The iPhone list will open.");
    }
    const choice = chooseScannerFromSurvey(seen);
    if (choice.action === "connect" && choice.device) {
      log(
        choice.reason === "innova"
          ? "Recognized " +
              choice.device.name +
              " as the Innova 3020RS. Opening Bluetooth, then the Repair Sol 2 VCI channel when FFE0/FFE4/FFE9 are present."
          : "One known scanner is advertising: " + choice.device.name + "."
      );
      try {
        opened = await scanner.connect(choice.device.id, { name: choice.device.name, discoverOnly: true });
        device = { id: choice.device.id, name: choice.device.name };
      } catch (err) {
        log("That scanner did not connect. Opening the chooser. " + explainConnectionFailure(err));
        device = null;
      }
    }
    if (!device && !seen.length && remembered.length === 1 && !isInnovaAdvertisedName(remembered[0].name)) {
      const row = remembered[0];
      log("No scanner is advertising. Trying remembered scanner " + row.name + ".");
      try {
        opened = await scanner.connect(row.id, { name: row.name, discoverOnly: true });
        device = { id: row.id, name: row.name };
      } catch (err) {
        log("Remembered scanner did not reconnect. Opening the chooser. " + explainConnectionFailure(err));
        device = null;
      }
    } else if (!device && remembered.length > 1 && !seen.length) {
      log("More than one remembered scanner. Choose the one to use.");
    }
    if (!device) {
      log("DUMMY DIAGNOSTICS uses Bluetooth Low Energy. Press the scanner button, then pick it in the iPhone list. A pairing inside Repair Sol 2 does not open a data channel here.");
      let picked;
      try {
        picked = await scanner.scan();
      } catch (err) {
        throw new Error(explainConnectionFailure(err));
      }
      device = picked && picked[0];
      if (!device || !device.id) {
        throw new Error("DUMMY DIAGNOSTICS: the iPhone list returned no scanner. No diagnostic command was sent.");
      }
      try {
        opened = await scanner.connect(device.id, { name: device.name, discoverOnly: true });
      } catch (err) {
        throw new Error(explainConnectionFailure(err));
      }
    }
    if (typeof scanner.readGattIdentity === "function") {
      const identityName = await scanner.readGattIdentity();
      if (identityName) {
        log("Bluetooth device name record: " + identityName + ". This read is not a vehicle diagnostic command.");
        if (isInnovaAdvertisedName(identityName)) device.name = identityName;
        else if (!device.name || device.name === "BLE adapter" || /^unknown$/i.test(device.name)) device.name = identityName;
      }
    }
    if (active !== scanner) throw new Error("Scanner disconnected.");
    linkOpen = true;
    ready = false;
    adapterReady = false;
    answeredNodes = [];
    adapterDeviceName = device.name || "BLE adapter";
    adapterIdentity = "";
    const nameProfile = refreshAdapterProfile();
    const hasChannel = !!(opened && opened.write && opened.notify);
    const useElm = nameProfile.driverId === "elm-at" && hasChannel;
    const useRepairSol2 =
      nameProfile.driverId === "repair-sol-2" ||
      /innova|3020|codereader/i.test(adapterDeviceName + " " + (nameProfile.catalogId || ""));
    const profile = refreshAdapterProfile();
    let caps = null;
    try {
      const scan = window.ATDDVehicleScan;
      caps =
        scan && typeof scan.scannerCapabilityMatrix === "function"
          ? scan.scannerCapabilityMatrix(profile)
          : null;
      const session = diagSession();
      if (session) {
        setSessionVehicle((scan && scan.UNKNOWN_VEHICLE) || null);
        session.setScanner({
          name: adapterDeviceName || "",
          identity: String(adapterIdentity || "").trim(),
          profileId: profile.id,
          profileLabel: profile.label,
          absCapable: profile.absCapable,
          ebcmReach: profile.ebcmReach || (profile.absCapable === true ? "best-effort" : "partial"),
          ebcmClaim: (caps && caps.ebcmClaim) || "",
        });
        if (caps && caps.unsupported) {
          caps.unsupported.forEach(function (item) {
            session.addUnsupported(item);
          });
        }
        if (caps && caps.ebcmClaim && useElm) {
          log("EBCM capability: " + caps.ebcmClaim);
        }
        const sensors =
          scan && typeof scan.chassisSensorCapability === "function"
            ? scan.chassisSensorCapability(profile)
            : null;
        if (sensors && sensors.notes) {
          sensors.notes.forEach(function (note) {
            session.addUnsupported(note);
          });
        }
        session.logEvent(
          "connect",
          (useElm
            ? "ELM channel open on "
            : useRepairSol2
              ? "Repair Sol 2 link open on "
              : "Bluetooth link open on ") +
            (adapterDeviceName || "adapter") +
            " as " +
            profile.label
        );
      }
    } catch (_) {
      /* session helpers optional */
    }
    const nameNote = device.isFixdName
      ? " (FIXD-named device)"
      : device.isKnownObdName
        ? " (known OBD/ELM-class name)"
        : "";
    log("DUMMY DIAGNOSTICS Bluetooth link is open to " + adapterDeviceName + nameNote + ".");
    log("GATT: " + formatGattLog(scanner._lastServices));
    log("Adapter profile: " + profile.label + ".");
    if (adapters && typeof adapters.rememberScanner === "function" && device && device.id) {
      adapters.rememberScanner(store, {
        id: device.id,
        name: adapterDeviceName,
        catalogId: profile.catalogId,
        supportTier: profile.supportTier,
        driverId: profile.driverId,
      });
    }
    if (useRepairSol2 && !useElm) {
      log(
        "INNOVA path: opening Repair Sol 2 VCI (FFE0 notify FFE4 / write FFE9). This is experimental. Encrypted handheld report blocks are logged as encrypted, not turned into DTCs."
      );
      try {
        await scanner.enableRepairSol2Channel();
      } catch (err) {
        log(explainConnectionFailure(err));
        log("No Repair Sol 2 command was sent. This is not a successful diagnostic scan.");
        setSessionVehicle((window.ATDDVehicleScan && window.ATDDVehicleScan.UNKNOWN_VEHICLE) || null);
        buttons();
        refreshDiagReportSummary();
        return;
      }
      if (typeof scanner.onVciFrame === "function") {
        scanner.onVciFrame(function (frame) {
          log("Repair Sol 2 RX: " + describeVciFrame(frame));
        });
      }
      const probes = repairSol2ProbeRequests();
      for (let i = 0; i < probes.length; i += 1) {
        const probe = probes[i];
        log("Repair Sol 2 TX: " + probe.name);
        try {
          const frames = await scanner.sendVci(probe.bytes, { timeoutMs: 8000 });
          (frames || []).forEach(function (frame) {
            log("Repair Sol 2 RX: " + describeVciFrame(frame));
          });
        } catch (err) {
          log("Repair Sol 2 probe " + probe.name + " failed: " + ((err && err.message) || err));
        }
      }
      log(
        "Repair Sol 2 listen window is open. If the handheld has a stored report, keep this link up and watch for push frames. Encrypted payloads are not decoded. This is not an ELM Mode 03 scan and not a clear."
      );
      adapterReady = false;
      ready = false;
      setSessionVehicle((window.ATDDVehicleScan && window.ATDDVehicleScan.UNKNOWN_VEHICLE) || null);
      buttons();
      refreshDiagReportSummary();
      return;
    }
    if (!useElm) {
      log(
        nameProfile.driverId !== "elm-at"
          ? "Reason: this scanner is classified as " +
              (profile.label || nameProfile.driverId) +
              ". Dummy Diagnostics does not send ELM327 commands to it."
          : "Reason: no ELM327 write/notify channel was found. Dummy Diagnostics does not guess a proprietary command."
      );
      log("No diagnostic command was sent. This is not a successful scan.");
      setSessionVehicle((window.ATDDVehicleScan && window.ATDDVehicleScan.UNKNOWN_VEHICLE) || null);
      buttons();
      refreshDiagReportSummary();
      return;
    }
    try {
      await scanner.enableElmChannel();
    } catch (err) {
      log(explainConnectionFailure(err));
      buttons();
      refreshDiagReportSummary();
      return;
    }
    ready = true;
    try {
      const ati = await sendOptional(scanner, "ATI", 4000);
      const atdp = await sendOptional(scanner, "ATDP", 4000);
      adapterIdentity = (ati || "") + " " + (atdp || "");
    } catch (_) {
      adapterIdentity = "";
    }
    refreshAdapterProfile();
    log(
      "ELM327 channel is open on " +
        adapterDeviceName +
        nameNote +
        ". Adapter profile: " +
        ((adapterProfile && adapterProfile.label) || profile.label) +
        ". Vehicle identification follows."
    );
    await identifyVehicleLive(scanner);
    log(
      "Probe finished. Adapter: " +
        profile.label +
        ". Vehicle: " +
        primaryVehicleLabel() +
        ". Only scanner-supported actions are shown. EBCM claim: " +
        ((caps && caps.ebcmClaim) || "BEST EFFORT") +
        "."
    );
    if (caps && caps.unsupported && caps.unsupported.length) {
      log("Unsupported on this scanner class: " + caps.unsupported.join("; "));
    }
    logFeatureAvailability();
    buttons();
    refreshDiagReportSummary();
  });
}

window.ATDDIphoneScanner = {
  async resetSession() {
    await release(active);
    clearLive();
    if (output) output.textContent = "Idle. DUMMY DIAGNOSTICS. Tap Connect with the scanner powered. Press the scanner pair button, then pick it in the iPhone list.";
  },
  ELM_ADAPTER_INIT,
  // Production caller hooks for SYNTHETIC integration fixtures (no hardware).
  reclassifyClearTargetsWithVerdicts,
  classifyClearTargetStatuses(options) {
    const helper = verifiedClearApi();
    return helper && typeof helper.classifyClearTargetStatuses === "function"
      ? helper.classifyClearTargetStatuses(options)
      : null;
  },
  async runSyntheticClearModuleTargets(sendFn, options) {
    const mockScanner = {
      send: (command, opts) =>
        Promise.resolve(typeof sendFn === "function" ? sendFn(command, (opts && opts.timeoutMs) || 3000) : ""),
    };
    const prev = active;
    active = mockScanner;
    const api = scanApi();
    const profile = { id: "chassis", label: "SYNTHETIC ATDD" };
    try {
      return await clearModuleTargets(mockScanner, api, profile, options || {});
    } finally {
      active = prev;
    }
  },
  /**
   * SYNTHETIC production Clear DIC caller: BCM stage then ABS stage with cancel
   * preserved across the boundary (same perform()/clearDicDash layout).
   */
  async runSyntheticClearDicDash(sendFn) {
    const mockScanner = {
      send: (command, opts) =>
        Promise.resolve(typeof sendFn === "function" ? sendFn(command, (opts && opts.timeoutMs) || 3000) : ""),
    };
    const prev = active;
    const prevAnswered = answeredNodes.slice();
    active = mockScanner;
    const api = scanApi();
    const profile = { id: "chassis", label: "SYNTHETIC ATDD" };
    try {
      answeredNodes = [
        ...(typeof api.allBcmClearTargets === "function" ? api.allBcmClearTargets() : api.GM_BCM_NODES || []),
        ...(typeof api.allAbsClearTargets === "function"
          ? api.allAbsClearTargets()
          : api.SIERRA_ABS_PROBE_NODES || api.GM_CANDIDATE_NODES || []),
      ];
      const bcmTargets =
        (typeof api.allBcmClearTargets === "function" && api.allBcmClearTargets()) || api.GM_BCM_NODES || [];
      const bcmCleared = await clearModuleTargets(mockScanner, api, profile, {
        targets: bcmTargets,
        seedNodes: answeredNodes.filter((node) => api.isBcmNode && api.isBcmNode(node)),
        banner: "Clearing BCM (DIC) SYNTHETIC",
        successLabel: "Clear BCM",
        alsoPhysical04: false,
        useProtocolFilter: false,
        stopOnFirstAccept: true,
        budgetMs: 120000,
      });
      if (opCancelRequested || (bcmCleared && bcmCleared.cancelled)) {
        return { cancelled: true, bcmCleared, absCleared: null, absClearCommands: 0 };
      }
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
      }
      const absClearCmdsBefore = { n: 0 };
      const wrapped = async (command, opts) => {
        const cmd = String(command || "");
        if (/^(0104|14FFFFFF|04)$/i.test(cmd) || cmd.startsWith("0104")) absClearCmdsBefore.n += 1;
        return typeof sendFn === "function" ? sendFn(command, (opts && opts.timeoutMs) || 3000) : "";
      };
      mockScanner.send = (command, opts) => Promise.resolve(wrapped(command, opts));
      const absCleared = await clearModuleTargets(mockScanner, api, profile, {
        targets: clearTargets,
        banner: "Clearing ABS / EBCM SYNTHETIC",
        successLabel: "Clear ABS / EBCM",
        alsoPhysical04: false,
        stopOnFirstAccept: true,
        budgetMs: 120000,
      });
      if (opCancelRequested || (absCleared && absCleared.cancelled)) {
        return {
          cancelled: true,
          bcmCleared,
          absCleared,
          absClearCommands: absClearCmdsBefore.n,
        };
      }
      return {
        cancelled: false,
        bcmCleared,
        absCleared,
        absClearCommands: absClearCmdsBefore.n,
      };
    } finally {
      active = prev;
      answeredNodes = prevAnswered;
    }
  },
  // SYNTHETIC / test: arm Stop without requiring busy UI (mirrors requestScanCancel).
  syntheticRequestCancel() {
    opCancelRequested = true;
  },
  // SYNTHETIC / test: clear cancel latch (mirrors perform() fresh-op reset).
  syntheticResetCancel() {
    opCancelRequested = false;
  },
  syntheticNotifyDisconnect() {
    latchDisconnectCancel();
  },
  async runSyntheticVerifyAcceptedClears(sendFn, accepts, label) {
    const mockScanner = {
      send: (command, opts) =>
        Promise.resolve(typeof sendFn === "function" ? sendFn(command, (opts && opts.timeoutMs) || 3000) : ""),
    };
    const prev = active;
    active = mockScanner;
    try {
      return await verifyAcceptedClears(mockScanner, scanApi(), accepts, label);
    } finally {
      active = prev;
    }
  },
  presentScanReadout(reply, codes, opts) {
    const scan = scanApi();
    const list = codes || [];
    const options = opts || {};
    let outcome = null;
    if (scan && typeof scan.classifyReadOutcome === "function") {
      outcome = scan.classifyReadOutcome({
        codes: list,
        reply,
        moduleResponded: options.moduleResponded === true,
        endOfListSeen: options.endOfListSeen === true,
        incomplete: options.incomplete === true,
        timedOut: options.timedOut === true,
        cancelled: options.cancelled === true,
        partial: options.partial === true,
        adapterConnected: true,
        commandSent: true,
      });
    }
    const ok = outcome ? outcome.ok === true : options.ok === true || list.length > 0;
    const readout = window.ATDDScanReadout;
    const model =
      readout && typeof readout.buildScanReadout === "function"
        ? readout.buildScanReadout({
            ok,
            codes: list,
            reply,
            readKind: outcome ? outcome.kind : undefined,
            phase: outcome ? outcome.phase : undefined,
          })
        : null;
    return { outcome, ok, model };
  },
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
