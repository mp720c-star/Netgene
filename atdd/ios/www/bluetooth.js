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
  const NAME_FILTERS =
    (global.ATDDBleAdapters && typeof global.ATDDBleAdapters.nameFilters === "function"
      ? global.ATDDBleAdapters.nameFilters()
      : null) || [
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
      { namePrefix: "ANCEL" },
      { namePrefix: "Autophix" },
      { namePrefix: "NEXAS" },
      { namePrefix: "MOTOPOWER" },
      { namePrefix: "Panlong" },
      { namePrefix: "BlueDriver" },
      { namePrefix: "Thinkdiag" },
      { namePrefix: "Autel" },
      { namePrefix: "LAUNCH" },
      { namePrefix: "Foxwell" },
      { namePrefix: "Innova" },
      { namePrefix: "Biafao" },
    ];

  let device = null;
  let server = null;
  let writeChar = null;
  let notifyChar = null;
  let replyBuffer = "";
  let busy = false;
  let opCancelRequested = false;
  let answeredNodes = [];
  let adapterProfile = null;
  let adapterIdentity = "";
  let sessionVehicle = null;
  /** Roles confirmed this session by GMLAN discovery (RESPONDED_ON_EXPECTED_ID). */
  let gmlanConfirmedRoles = Object.create(null);
  let commandChain = Promise.resolve();
  let pendingCommand = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function diagSession() {
    return global.ATDDDiagnosticSession || null;
  }

  function log(msg) {
    const el = byId("btLog");
    if (!el) return;
    const line = String(msg);
    el.textContent = el.textContent && el.textContent !== "Idle. DUMMY DIAGNOSTICS. Tap Connect with the scanner powered. Press the scanner pair button, then pick it in the iPhone list."
      ? el.textContent + "\n" + line
      : line;
    el.scrollTop = el.scrollHeight;
    const session = diagSession();
    if (session && typeof session.logEvent === "function") {
      session.logEvent("log", line.slice(0, 500));
    }
    refreshDiagReportSummary();
  }

  function refreshDiagReportSummary() {
    const summary = byId("diagReportSummary");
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

  function throwIfScanCancelled() {
    if (!opCancelRequested) return;
    const err = new Error("Scan cancelled — adapter protocol will be restored.");
    err.code = "ATDD_SCAN_CANCELLED";
    throw err;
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

  function restoreHeaderList(scan) {
    const label = negotiatedProtocolLabel();
    if (scan && typeof scan.restoreHeaderCommands === "function") {
      return scan.restoreHeaderCommands(label);
    }
    return (scan && scan.RESTORE_HEADER) || ["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", "ATSP6"];
  }

  async function restoreAfterOperation() {
    const scan = global.ATDDVehicleScan;
    try {
      const cmds = restoreHeaderList(scan);
      for (const command of cmds) await sendOptional(command, 500);
    } catch (_) {
      /* best-effort */
    }
  }

  function currentUiFeatures() {
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || { id: "generic" };
    const gates = releaseGates();
    const caseOk =
      gates.allow_case_relearn === true && gates.allow_unverified_vehicle_writes === true;
    const identified =
      scan && typeof scan.vehicleIsIdentified === "function"
        ? scan.vehicleIsIdentified(sessionVehicle)
        : !!(sessionVehicle && sessionVehicle.vin);
    if (scan && typeof scan.uiFeaturesForScanner === "function") {
      return scan.uiFeaturesForScanner(profile, {
        writesAllowed: vehicleWritesAllowed(),
        caseRelearnAllowed: caseOk,
        vehicleIdentified: identified,
        vehicle: sessionVehicle,
      });
    }
    return {
      readCodes: true,
      probeAbs: identified,
      clearEcm: vehicleWritesAllowed(),
      clearBcm: false,
      clearEbcm: identified && vehicleWritesAllowed(),
      clearDicDash: false,
      resetAbs: identified && vehicleWritesAllowed(),
      resetTraction: identified && vehicleWritesAllowed(),
      resetStabilitrak: identified && vehicleWritesAllowed(),
      tpmsGuide: true,
      caseRelearn: false,
      elmAt: true,
      adapterReach: true,
      stabilitrakPanel: true,
    };
  }

  function applyFeatureVisibility() {
    const feat = currentUiFeatures();
    const connected = !!writeChar;
    function show(id, visible, enabledWhenVisible) {
      const node = byId(id);
      if (!node) return;
      node.hidden = !visible;
      if (!visible) node.disabled = true;
      else node.disabled = busy || !enabledWhenVisible;
    }
    show("btnBtReadCodes", connected && feat.readCodes, connected);
    show("btnBtProbeAbs", connected && feat.probeAbs, connected);
    show("btnBtClearEcm", connected && feat.clearEcm, connected);
    show("btnBtClearBcm", connected && feat.clearBcm, connected);
    show("btnBtClearVehicle", connected && feat.clearEbcm, connected);
    show("btnBtClearDicDash", connected && feat.clearDicDash, connected);
    show("btnBtResetAbs", connected && feat.resetAbs, connected);
    show("btnBtResetTraction", connected && feat.resetTraction, connected);
    show("btnBtResetStabilitrak", connected && feat.resetStabilitrak, connected);
    show("btnBtCamCrankRelearn", connected && feat.caseRelearn, connected);
    show("btnBtTpmsRelearn", connected && feat.tpmsGuide, true);
    show("btnBtAdapterReach", connected && feat.adapterReach, true);
    show("btnBtStabilitrak", connected && feat.stabilitrakPanel, true);
    const vehicleLine = byId("btVehicleIdentity");
    if (vehicleLine) {
      const bits = ["Vehicle: " + primaryVehicleLabel()];
      if (sessionVehicle && sessionVehicle.vin) bits.push("VIN " + sessionVehicle.vin);
      if (sessionVehicle && sessionVehicle.year) bits.push("year " + sessionVehicle.year);
      if (sessionVehicle && sessionVehicle.make) bits.push("make " + sessionVehicle.make);
      if (sessionVehicle && sessionVehicle.model) bits.push("model " + sessionVehicle.model);
      if (sessionVehicle && sessionVehicle.category) bits.push(sessionVehicle.category);
      if (sessionVehicle && sessionVehicle.source) bits.push("source=" + sessionVehicle.source);
      vehicleLine.textContent = bits.join(" · ");
    }
    const scannerLine = byId("btScannerCapability");
    if (scannerLine && adapterProfile) {
      const caps =
        global.ATDDVehicleScan && typeof global.ATDDVehicleScan.scannerCapabilityMatrix === "function"
          ? global.ATDDVehicleScan.scannerCapabilityMatrix(adapterProfile)
          : null;
      scannerLine.textContent =
        "Scanner: " +
        (adapterProfile.label || adapterProfile.id) +
        (caps && caps.ebcmClaim ? " · " + caps.ebcmClaim : "");
    }
  }

  function setBusy(next, options) {
    busy = next;
    if (!next && !(options && options.preserveCancel)) opCancelRequested = false;
    const connect = byId("btnBtConnect");
    const scanAll = byId("btnBtScanAll");
    const cancelScan = byId("btnBtCancelScan");
    const disc = byId("btnBtDisconnect");
    const webOk = webBluetoothAvailable();
    if (connect) connect.disabled = busy || !webOk;
    if (scanAll) scanAll.disabled = busy || !webOk;
    if (cancelScan) {
      cancelScan.disabled = !busy;
      cancelScan.hidden = !busy;
    }
    if (disc) disc.disabled = busy || !device;
    applyFeatureVisibility();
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
    if (sessionVehicle && sessionVehicle.label) return sessionVehicle.label;
    const scan = global.ATDDVehicleScan;
    if (scan && scan.UNKNOWN_VEHICLE && scan.UNKNOWN_VEHICLE.label) return scan.UNKNOWN_VEHICLE.label;
    if (scan && scan.PRIMARY_VEHICLE && scan.PRIMARY_VEHICLE.label) return scan.PRIMARY_VEHICLE.label;
    return "Unknown vehicle — connect and identify first";
  }

  function setSessionVehicle(vehicle) {
    const scan = global.ATDDVehicleScan;
    sessionVehicle = vehicle || (scan && scan.UNKNOWN_VEHICLE) || {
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
        engine: sessionVehicle.engine || "",
        transmission: sessionVehicle.transmission || "",
      });
    }
    applyFeatureVisibility();
    refreshCompatibilityReport();
    return sessionVehicle;
  }

  function vinFromElmReply(reply) {
    const scan = global.ATDDVehicleScan;
    if (!scan || typeof scan.asVin !== "function") return null;
    const compact = String(reply || "").toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, "");
    for (let i = 0; i + 17 <= compact.length; i++) {
      const ok = scan.asVin(compact.slice(i, i + 17));
      if (ok) return ok;
    }
    return null;
  }

  async function identifyVehicleLive() {
    const scan = global.ATDDVehicleScan;
    log("Identifying vehicle first (Mode 09 VIN)…");
    await sendOptional("ATSP0", 800);
    await sendOptional("ATSH7DF", 400);
    const reply = await sendOptional("0902", 12000);
    log("> 0902\n" + (reply || "(no reply)"));
    const vin = vinFromElmReply(reply);
    const catalog = global.VehicleCatalog;
    let identified =
      scan && typeof scan.identifyVehicleFromVin === "function"
        ? scan.identifyVehicleFromVin(vin, catalog)
        : null;
    if (identified && scan.vehicleIsIdentified && scan.vehicleIsIdentified(identified)) {
      const nhtsaApi = global.ATDDNhtsaVin;
      if (nhtsaApi && typeof nhtsaApi.decodeVin === "function" && identified.vin) {
        log("Looking up VIN on NHTSA vPIC (authoritative DecodeVinValues)…");
        try {
          const nhtsa = await nhtsaApi.decodeVin(identified.vin);
          if (nhtsa && nhtsa.ok) {
            identified = nhtsaApi.mergeIntoVehicle(identified, nhtsa);
            log(
              "NHTSA: " +
                [nhtsa.year, nhtsa.make, nhtsa.model, nhtsa.engine, nhtsa.transmission]
                  .filter(Boolean)
                  .join(" · ")
            );
          } else {
            log(
              "NHTSA decode incomplete (" +
                ((nhtsa && nhtsa.reason) || (nhtsa && nhtsa.errorText) || "no data") +
                "). Keeping local VIN/catalog fields only — not inventing specs."
            );
          }
        } catch (err) {
          log("NHTSA lookup failed: " + (err && err.message ? err.message : err));
        }
      }
      setSessionVehicle(identified);
      const specs = global.ATDDVehicleSpecs;
      if (specs && typeof specs.specsForVehicle === "function") {
        const pack = specs.specsForVehicle(identified);
        log(
          "Vehicle identified: " +
            identified.label +
            ". Specs known: " +
            Object.keys(pack.known).join(", ") +
            ". Missing stay " +
            specs.NOT_IN_BUNDLE +
            " (never fabricated)."
        );
      } else {
        log("Vehicle identified: " + identified.label);
      }
      return identified;
    }
    setSessionVehicle((scan && scan.UNKNOWN_VEHICLE) || null);
    log(
      "Vehicle not identified from VIN. Chassis clear/reset stay hidden until VIN answers or you Identify manually (Vehicle tab / optional fields). Reply: " +
        (reply || "(empty)")
    );
    return sessionVehicle;
  }

  function applyManualVehicleFromFields() {
    const yearEl = byId("year");
    const makeEl = byId("make");
    const modelEl = byId("model");
    const engineEl = byId("engine");
    const transEl = byId("trans");
    const fuelEl = byId("fuel");
    const year = yearEl && yearEl.value ? Number(yearEl.value) : null;
    const make = makeEl && makeEl.value ? String(makeEl.value).trim() : "";
    const model = modelEl && modelEl.value ? String(modelEl.value).trim() : "";
    if (!make && !model && !(year && Number.isFinite(year))) {
      log("Manual identify needs year, make, or model. Open Vehicle tab or optional fields.");
      return null;
    }
    const catalog = global.VehicleCatalog;
    let entry = null;
    if (catalog && typeof catalog.matchYmm === "function") {
      entry = catalog.matchYmm(year, make || null, model || null);
    }
    if (entry && typeof applyCatalogVehicle === "function") {
      const applied = applyCatalogVehicle(entry);
      if (engineEl && engineEl.value) {
        applied.engine = String(engineEl.value).trim();
        applied.label = applied.label + " · " + applied.engine;
        setSessionVehicle(applied);
      }
      if (transEl && transEl.value) {
        applied.transmission = String(transEl.value).trim();
        setSessionVehicle(applied);
      }
      if (fuelEl && fuelEl.value) {
        applied.fuel = String(fuelEl.value).trim();
        setSessionVehicle(applied);
      }
      log("Manual vehicle applied from catalog: " + primaryVehicleLabel());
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
    log("Manual vehicle applied (not in index match): " + primaryVehicleLabel());
    return sessionVehicle;
  }

  function refreshCompatibilityReport() {
    const panel = byId("scannerCompatPanel");
    const body = byId("scannerCompatBody");
    if (!body) return;
    const caps = global.ATDDVehicleCapabilities;
    if (!caps || typeof caps.compatibilityReport !== "function") {
      body.textContent = "Compatibility helper not loaded.";
      return;
    }
    const report = caps.compatibilityReport(adapterProfile || { id: "generic", label: "not connected" }, sessionVehicle, {
      writesAllowed: vehicleWritesAllowed(),
      caseRelearnAllowed: releaseGates().allow_case_relearn === true,
    });
    const lines = [
      report.rule,
      "Vehicle: " + report.vehicleLabel + " (identified=" + report.vehicleIdentified + ", family=" + report.makeFamily + ")",
      "Scanner: " + report.scannerLabel + (report.ebcmClaim ? " · " + report.ebcmClaim : ""),
      "Hidden controls: " + (report.hiddenControls.length ? report.hiddenControls.join(", ") : "(none)"),
      "Unavailable / not claimed:",
    ].concat((report.unavailable || []).map(function (u) {
      return " • " + u;
    }));
    const specs = global.ATDDVehicleSpecs;
    if (specs && typeof specs.specsForVehicle === "function") {
      const pack = specs.specsForVehicle(sessionVehicle);
      lines.push(
        "Specs known: " +
          (Object.keys(pack.known).length ? Object.keys(pack.known).join(", ") : "(none)")
      );
      lines.push(
        "Specs " +
          specs.NOT_IN_BUNDLE +
          ": " +
          Object.keys(pack.missing)
            .map(function (k) {
              return k;
            })
            .join(", ")
      );
      lines.push(
        "Vehicle index coverage: " +
          pack.coverage.entries +
          " car/truck rows (YMM identity only in bundle)."
      );
    }
    body.textContent = lines.join("\n");
    if (panel) panel.hidden = false;
  }

  function releaseGates() {
    return global.ATDD_RELEASE_GATES || {};
  }

  function vehicleWritesAllowed() {
    const gates = releaseGates();
    const verified = global.ATDDVerifiedClear;
    if (verified && typeof verified.vehicleWritesAllowedFromGates === "function") {
      return verified.vehicleWritesAllowedFromGates(gates) === true;
    }
    if (gates.channel === "app-store-candidate" || gates.channel === "testflight-probe-only") {
      return gates.allow_unverified_vehicle_writes === true;
    }
    if (Object.prototype.hasOwnProperty.call(gates, "allow_unverified_vehicle_writes")) {
      return gates.allow_unverified_vehicle_writes === true;
    }
    // Missing gates file: fail closed — never treat absent settings as "clears allowed".
    return false;
  }

  async function assertWritePrerequisites(scan, label) {
    const session = diagSession();
    if (!scan || typeof scan.evaluateWritePrerequisites !== "function") {
      const summary = label + " blocked — write prerequisite checker is missing. No command was sent.";
      log(summary);
      if (session) session.recordOutcome(label, false, summary);
      return { allowWrite: false, state: "PREREQUISITE_UNVERIFIED", summary: summary };
    }
    await resetFunctionalAddressing(scan);
    const speedReply = await sendOptional("010D", 1500);
    const rpmReply = await sendOptional("010C", 1500);
    const gate = scan.evaluateWritePrerequisites({
      speedReply: speedReply,
      rpmReply: rpmReply,
      operation: label,
    });
    log(label + " prerequisite " + gate.state + ": " + gate.summary);
    if (!gate.allowWrite && session) session.recordOutcome(label, false, gate.summary);
    return gate;
  }

  function logOperationOutcome(scan, label, fields) {
    if (!scan || typeof scan.classifyOperationOutcome !== "function") return null;
    const outcome = scan.classifyOperationOutcome(fields || {});
    log(label + " outcome: " + outcome.state + " — " + outcome.summary);
    return outcome;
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
    if (!vehicleWritesAllowed()) {
      log(
        "Vehicle-changing commands are disabled on this Probe-only / gated candidate (ATDD_RELEASE_GATES.allow_unverified_vehicle_writes=false). Run Probe ABS / EBCM for read-only discovery and export the probe report. No clear/relearn was sent."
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
      // 00 00 is end-of-list / padding — never invent P0000.
      if (bytes[i] === 0 && bytes[i + 1] === 0) break;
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
      if (pendingCommand && replyBuffer.includes(">")) {
        const finish = pendingCommand;
        pendingCommand = null;
        clearTimeout(finish.timer);
        const out = replyBuffer;
        replyBuffer = "";
        finish.resolve(out);
      }
    } catch (err) {
      log("Notify decode error: " + (err && err.message ? err.message : err));
    }
  }

  async function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function sendCommand(cmd, waitMs) {
    if (!writeChar) throw new Error("Not connected");
    const timeoutMs = Math.max(Number(waitMs) || 600, 400);
    const run = () =>
      new Promise(async (resolve, reject) => {
        try {
          // Discard late bytes from a prior command so they cannot contaminate this reply.
          replyBuffer = "";
          const payload = encoder().encode(cmd + "\r");
          const command = { resolve, reject, timer: null };
          pendingCommand = command;
          command.timer = setTimeout(() => {
            if (pendingCommand !== command) return;
            pendingCommand = null;
            const partial = replyBuffer;
            replyBuffer = "";
            resolve(partial);
          }, timeoutMs);
          if (writeChar.properties.writeWithoutResponse) {
            await writeChar.writeValueWithoutResponse(payload);
          } else {
            await writeChar.writeValue(payload);
          }
        } catch (err) {
          if (pendingCommand) {
            clearTimeout(pendingCommand.timer);
            pendingCommand = null;
          }
          reject(err);
        }
      }).then((reply) => {
        const session = diagSession();
        if (session && typeof session.logCommand === "function") {
          session.logCommand(cmd, reply || "");
        }
        return reply || "";
      });
    commandChain = commandChain.then(run, run);
    return commandChain;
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

  async function disconnect() {
    latchDisconnectCancel();
    gmlanConfirmedRoles = Object.create(null);
    sessionVehicle = null;
    if (pendingCommand) {
      clearTimeout(pendingCommand.timer);
      pendingCommand.resolve(replyBuffer || "");
      pendingCommand = null;
    }
    replyBuffer = "";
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
      adapterProfile = {
        id: "generic",
        label: "generic ELM-class",
        absCapable: "partial",
        ebcmReach: "partial"
      };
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
      opCancelRequested = true;
      log(
        "Bluetooth disconnected — Stop latched. Any clear command already transmitted cannot be recalled. No further clear commands will be sent."
      );
      writeChar = null;
      notifyChar = null;
      setBusy(false, { preserveCancel: true });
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
    const previewScan = global.ATDDVehicleScan;
    const preview =
      previewScan && typeof previewScan.classifyAdapter === "function"
        ? previewScan.classifyAdapter(device && device.name, "")
        : null;
    const quiet =
      preview &&
      (preview.driverId === "discover-only" ||
        preview.driverId === "refuse" ||
        preview.id === "proprietary" ||
        preview.id === "investigate");
    if (quiet) {
      const seen = services.map((svc) => svc.uuid).join(", ") || "(none)";
      log("No diagnostic command was sent. GATT services: " + seen);
      if (preview.catalogId === "innova-3020rs") {
        log(
          "INNOVA 3020RS experimental discovery. Owner reports it pairs with a button to the phone via Bluetooth, using Repair Sol 2. This app is not Repair Sol 2. Pairing is not a verified scan and not a successful diagnostic."
        );
      }
      adapterIdentity = "";
      const profile = refreshAdapterProfile();
      const adapters = global.ATDDBleAdapters;
      if (adapters && device && device.id && typeof adapters.rememberScanner === "function") {
        try {
          adapters.rememberScanner(localStorage, {
            id: device.id,
            name: device.name || "",
            catalogId: profile.catalogId,
            supportTier: profile.supportTier,
            driverId: profile.driverId,
          });
        } catch (_) {
          /* storage unavailable */
        }
      }
      log(
        "DUMMY DIAGNOSTICS Bluetooth link is open to " +
          (device.name || "adapter") +
          ". Adapter profile: " +
          profile.label +
          ". This is not a successful scan."
      );
      log("Diagnostic buttons stay hidden. Support tier: " + (profile.supportTier || preview.id) + ".");
      setSessionVehicle((previewScan && previewScan.UNKNOWN_VEHICLE) || null);
      setBusy(false);
      return;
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
    let detectedProtocol = "";
    for (const cmd of ELM_PROBE) {
      const reply = await sendCommand(cmd, cmd === "ATZ" ? 1200 : 700);
      log("> " + cmd + "\n" + (reply || "(no reply)"));
      if (cmd === "ATI" || cmd === "ATDP") {
        adapterIdentity += " " + (reply || "");
        if (cmd === "ATDP") detectedProtocol = String(reply || "").trim();
      }
    }
    const profile = refreshAdapterProfile();
    const scan = global.ATDDVehicleScan;
    const caps =
      scan && typeof scan.scannerCapabilityMatrix === "function"
        ? scan.scannerCapabilityMatrix(profile)
        : null;
    const session = diagSession();
    if (session) {
      session.setScanner({
        name: (device && device.name) || "",
        identity: String(adapterIdentity || "").trim(),
        profileId: profile.id,
        profileLabel: profile.label,
        absCapable: profile.absCapable,
        ebcmReach: profile.ebcmReach || (profile.absCapable === true ? "best-effort" : "partial"),
        ebcmClaim: (caps && caps.ebcmClaim) || ""
      });
      if (caps && caps.unsupported) {
        caps.unsupported.forEach(function (item) {
          session.addUnsupported(item);
        });
      }
      if (caps && caps.ebcmClaim) {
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
      if (detectedProtocol && typeof session.setProtocol === "function") {
        session.setProtocol(detectedProtocol);
      }
      session.logEvent("connect", "Connected " + ((device && device.name) || "adapter") + " as " + profile.label);
    }
    if (profile.id === "proprietary") {
      log(
        "This adapter looks proprietary (not ELM AT). DUMMY DIAGNOSTICS cannot send OBD commands through it. Use an ELM327 / OBDLink / Vgate / FIXD-class BLE adapter, or Scan any BLE device only if it speaks ELM."
      );
      setSessionVehicle((scan && scan.UNKNOWN_VEHICLE) || null);
      setBusy(false);
      return;
    }
    await identifyVehicleLive();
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
    setBusy(false);
  }

  /** SYNTHETIC fixtures only — when set, routes clear/read probes without BLE hardware. */
  let syntheticSendOptional = null;
  /** Clear commands that already left the adapter after Stop. A later stage must not drop this list by resetting the latch. */
  let irretractableCommands = [];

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

  async function sendOptional(cmd, waitMs) {
    const clearing = isDiagnosticClearCommand(cmd);
    if (clearing && opCancelRequested) {
      log("Stop is active — clear command " + cmd + " was not transmitted.");
      throwIfScanCancelled();
    }
    const armedBefore = opCancelRequested;
    if (typeof syntheticSendOptional === "function") {
      try {
        const reply = await syntheticSendOptional(cmd, waitMs);
        if (clearing && !armedBefore && opCancelRequested) noteIrretractable(cmd);
        return reply;
      } catch (err) {
        if (err && err.code === "ATDD_SCAN_CANCELLED") throw err;
        log("Synthetic optional command skipped: " + cmd + " (" + (err && err.message ? err.message : err) + ")");
        return "";
      }
    }
    try {
      const reply = await sendCommand(cmd, waitMs);
      if (clearing && !armedBefore && opCancelRequested) noteIrretractable(cmd);
      return reply;
    } catch (err) {
      if (err && err.code === "ATDD_SCAN_CANCELLED") throw err;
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
    for (const command of restoreHeaderList(scan)) await sendOptional(command, 400);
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

  function showLiveScanReadout(reply, codes, opts) {
    const api = global.ATDDScanReadout;
    const scan = global.ATDDVehicleScan;
    const list = codes || [];
    const options = typeof opts === "boolean" ? { ok: opts } : opts || {};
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
    if (api) {
      api.showScanReadout({
        ok,
        codes: list,
        reply,
        readKind: outcome ? outcome.kind : undefined,
        phase: outcome ? outcome.phase : undefined,
      });
    }
    if (!list.length && outcome && outcome.kind !== "GENUINE_ZERO_CODES") {
      log("Read outcome: " + outcome.summary);
    }
  }

  /** Default Read: emissions only. Long module thrash upset key-on GMT900 trucks mid-scan. */
  async function readCodesLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const scan = global.ATDDVehicleScan;
    log("Quick emissions read for " + primaryVehicleLabel() + ". Key on, engine off. ABS is a separate button.");
    // ATZ before Mode 03 so a prior Probe/Clear cannot leave ATCAF0 sticky
    // (field log: "03" without PCI → 7F FF 11 and Code scan looks dead).
    await resetFunctionalAddressing(scan);
    if (!scan) {
      log("Reading Mode 03 DTCs…");
      const reply = await sendCommand("03", 1500);
      log(reply || "(empty Mode 03 reply)");
      const codes = parseMode03Response(reply);
      applyCodesToScanner(codes);
      showLiveScanReadout(reply, codes, {
        moduleResponded: /43/i.test(String(reply)),
        endOfListSeen: /43/i.test(String(reply)),
      });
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
      throwIfScanCancelled();
      log("Requesting " + step.label + ".");
      const reply = await sendCommand(step.command, Math.min(step.timeoutMs, 4000));
      log(reply || "(no reply)");
      sections.push({ label: step.label, raw: reply });
    }
    for (const command of restoreHeaderList(scan)) await sendOptional(command, 350);
    log("Emissions read finished. Truck bus left at functional OBD address — no deep module sweep.");
    const report = scan.buildReport(sections);
    applyCodesToScanner(report.uniqueCodes);
    const reply = sections.map((section) => section.raw).join("\n");
    const moduleResponded = sections.some(
      (section) => section.raw && scan.replyHasVehicleData && scan.replyHasVehicleData(section.raw)
    );
    showLiveScanReadout(reply, report.uniqueCodes, {
      moduleResponded,
      endOfListSeen: moduleResponded && !report.uniqueCodes.length,
      report,
    });
    if (!report.uniqueCodes.length) {
      const outcome =
        typeof scan.classifyReadOutcome === "function"
          ? scan.classifyReadOutcome({
              codes: [],
              reply,
              moduleResponded,
              endOfListSeen: moduleResponded,
              adapterConnected: true,
              commandSent: true,
            })
          : null;
      if (outcome && outcome.kind === "GENUINE_ZERO_CODES") {
        log(
          "No engine codes (module answered). If the brake / ABS light is on, tap Probe ABS / EBCM, then Clear."
        );
      } else if (outcome) {
        log(outcome.summary + " If ABS light is on, tap Probe ABS / EBCM.");
      } else {
        log(
          "No engine codes returned. If the brake / ABS light is on, tap Probe ABS / EBCM, then Clear (DUMMY DIAGNOSTICS uses J1850 + CAN on FIXD)."
        );
      }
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
        ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF1"]
        : ["ATH1", "ATAL", "ATCAF1", "ATSTFF"]);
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
      throwIfScanCancelled();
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
        throwIfScanCancelled();
        if (scan.budgetExceeded ? scan.budgetExceeded(deadline) : Date.now() >= deadline) {
          timedOut = true;
          break protocolLoop;
        }
        const node = nodes[index];
        // GMLAN EBCM/BCM (243/241) are read by GMW3110 $A9 in runReadOnlyModuleDiscovery below.
        // Sending OBD 03/07 raw bytes to them only produced malformed-frame negatives.
        const gmlanNodeApi = global.ATDDGmlan;
        if (gmlanNodeApi && typeof gmlanNodeApi.isGmlanA9Node === "function" && gmlanNodeApi.isGmlanA9Node(node)) {
          log("ABS/EBCM " + (node.label || node.request) + " → GMLAN $A9 discovery (below).");
          continue;
        }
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
          const role =
            (typeof scan.moduleRoleForNode === "function" && scan.moduleRoleForNode(node)) ||
            node.role ||
            "ebcm";
          for (const step of steps) {
            const reply = await sendOptional(step.command, Math.min(step.timeoutMs || 2500, 4500));
            if (reply) {
              sections.push({
                label: protocol.command + " " + (node.label || node.request) + " " + step.label,
                raw: reply,
                role: role,
                requestId: node.request,
                responseId: node.response || null
              });
              log((node.label || node.request) + " [" + role + "] " + step.label + ": " + reply);
              const attr =
                typeof scan.attributeReplyToModule === "function"
                  ? scan.attributeReplyToModule(node, reply)
                  : null;
              logFieldExchange({
                mode: "probe",
                protocol: protocol.command,
                role: role,
                requestId: node.request,
                responseId: node.response || null,
                phase: (attr && attr.phase) || "UNVERIFIED_RESULT",
                raw: reply,
                parsedCodes:
                  (typeof scan.parseMode03StyleCodes === "function" &&
                    scan.parseMode03StyleCodes(reply).codes) ||
                  []
              });
              // Never treat ECM/TCM/BCM replies as ABS just because headers were stale.
              if (role !== "ebcm" && looksAbs(reply)) {
                log(
                  "Ignoring ABS-looking payload under role=" +
                    role +
                    " at " +
                    (node.label || node.request) +
                    " — attribution locked to module role."
                );
              }
            }
            if (role === "ebcm" && looksAbs(reply)) {
              nodeAnswered = true;
              attemptSilent = false;
              nodeSilent = false;
            } else if (!silent(reply)) {
              attemptSilent = false;
              nodeSilent = false;
              if (role === "ebcm") nodeAnswered = true;
            }
          }
          await restoreHeadersBetweenNodes(scan);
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
    const moduleDiscovery = await runReadOnlyModuleDiscovery(scan, profile);
    const gmlanCodes = [];
    moduleDiscovery.forEach(function (item) {
      if (item.protocol !== "GMLAN") return;
      (item.codes || []).forEach(function (code) {
        gmlanCodes.push({ code: code, role: item.role });
      });
      if (item.present && (item.role === "ebcm" || item.role === "bcm")) {
        const key = String(item.requestId || "").toUpperCase();
        if (!seenAnswer.has(key)) {
          seenAnswer.add(key);
          answered.push({ request: item.requestId, response: item.usdtResponse, label: "GMLAN " + item.role.toUpperCase() + " " + item.requestId, role: item.role, bus: "can" });
        }
      }
    });
    answeredNodes = answered;
    for (const command of restoreHeaderList(scan)) await sendOptional(command, 350);
    await sendOptional("ATH0", 400);
    const baseReport = scan.buildReport(sections);
    const report = gmlanCodes.length
      ? Object.assign({}, baseReport, {
          uniqueCodes: Array.from(new Set((baseReport.uniqueCodes || []).concat(gmlanCodes.map((r) => r.code)))),
          chassisCodes: Array.from(
            new Set(
              (baseReport.chassisCodes || []).concat(
                gmlanCodes.filter((r) => r.role === "ebcm" && /^C/.test(r.code)).map((r) => r.code)
              )
            )
          )
        })
      : baseReport;
    const session = diagSession();
    if (session) {
      const chassis = report.chassisCodes || [];
      answered.forEach(function (node) {
        session.logModule({
          mode: "probe",
          node: node.label || node.request,
          result: "answered",
          detail: "ABS/EBCM probe"
        });
      });
      moduleDiscovery.forEach(function (item) {
        session.logModule({
          mode: "probe",
          node: item.requestId || item.role,
          result: item.state,
          detail: "read-only " + item.role + " probe via " + item.protocol
        });
      });
      if (!session.get().codesBefore.length && !session.get().chassisCodesBefore.length) {
        session.setCodesBefore(report.uniqueCodes || [], chassis);
      } else {
        session.setCodesAfter(report.uniqueCodes || [], chassis);
      }
    }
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
          ". Tap Clear ABS / EBCM or Reset ABS / Traction / StabiliTrak (and Clear ECM / Clear BCM if those modules need it)."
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
    const verified = global.ATDDVerifiedClear;
    if (verified && typeof verified.attributedClearAccepted === "function") {
      return (reply, node) => verified.attributedClearAccepted(scan, reply, node || null);
    }
    if (scan && typeof scan.clearAcceptedForNode === "function") {
      return (reply, node) => scan.clearAcceptedForNode(reply, node || null);
    }
    if (scan && typeof scan.clearAccepted === "function") {
      return (reply, node) => {
        const expected = node && (node.response || node.usdtResponse);
        return scan.clearAccepted(reply, expected || null);
      };
    }
    return (reply) => {
      const text = String(reply || "").toUpperCase();
      if (!text.trim() || /\bNO DATA\b|\b\?\b/.test(text)) return false;
      const compact = text.replace(/[^0-9A-F]/g, "");
      // Adapter OK alone is not ECU clear-accept.
      return /44|54/.test(compact) && !/7F14|7F04/.test(compact);
    };
  }

  async function restoreHeadersBetweenNodes(scan) {
    const cmds =
      (scan && typeof scan.restoreHeadersBetweenNodes === "function" && scan.restoreHeadersBetweenNodes()) ||
      (scan && scan.RESTORE_BETWEEN_NODES) ||
      (scan && scan.RESTORE_HEADER) ||
      ["ATFCSM0", "ATAR", "ATSH7DF"];
    for (const command of cmds) await sendOptional(command, 350);
  }

  function logFieldExchange(meta) {
    const m = meta || {};
    const session = diagSession();
    const line =
      "FIELD " +
      (m.protocol || "?") +
      " role=" +
      (m.role || "?") +
      " req=" +
      (m.requestId || "?") +
      " rspId=" +
      (m.responseId || "-") +
      " phase=" +
      (m.phase || "?") +
      " raw=" +
      String(m.raw || "").replace(/\s+/g, " ").slice(0, 160);
    log(line);
    if (session && typeof session.logFieldExchange === "function") {
      session.logFieldExchange(m);
    } else if (session && typeof session.logEvent === "function") {
      session.logEvent("field-exchange", line);
    }
  }

  function moduleStateFromPhases(phases) {
    const set = new Set((phases || []).map((p) => String(p || "").toUpperCase()));
    if (set.has("TARGET_MODULE_RESPONDED") || set.has("TARGET_MODULE_RESPONDED_CLEAR_ACCEPT")) return "responding";
    if (
      set.has("ADAPTER_LIMITATION") ||
      set.has("UNSUPPORTED_REQUEST") ||
      set.has("UNSUPPORTED_OR_NO_DATA")
    ) {
      return "unsupported";
    }
    if (
      set.has("TIMEOUT") ||
      set.has("COMM_TIMEOUT") ||
      set.has("NO_RESPONSE") ||
      set.has("VEHICLE_COMM_FAILURE")
    ) {
      return "no-response";
    }
    return "unverified";
  }

  /**
   * Post-clear module re-read. Accept alone is never success for BCM/ABS/DIC.
   * Mirrors iphone-scanner verifyAcceptedClears.
   */
  async function verifyAcceptedClearsLive(scan, accepts, label) {
    const helper = global.ATDDVerifiedClear;
    const verdicts = [];
    for (const acc of accepts || []) {
      const node = acc.node || {};
      const moduleLabel = node.label || node.request || label || "module";
      let afterCodes = [];
      let reReadOk = false;
      let negativeResponse = false;
      const gr = acc.gmlanResult;
      if (gr && gr.after) {
        afterCodes = (gr.after.codes || []).map((c) => (c && c.code ? c.code : c)).filter(Boolean);
        reReadOk = !!gr.after.complete;
        negativeResponse = !!(gr.after.negative || (gr.after.state && /NEG/i.test(String(gr.after.state))));
      } else if (scan) {
        const headers =
          (typeof scan.ebcmHeaderAttempts === "function" && scan.ebcmHeaderAttempts(node, adapterProfile)) ||
          [{ commands: ["ATSH" + String(node.request || "")] }];
        const steps =
          (typeof scan.ebcmReadsFor === "function" && scan.ebcmReadsFor(node)) ||
          scan.MODULE_READS_SAFE ||
          [
            { command: "03", timeoutMs: 2500 },
            { command: "07", timeoutMs: 2500 },
          ];
        const attempt = headers[0] || { commands: [] };
        for (const command of attempt.commands || []) await sendOptional(command, 500);
        const replies = [];
        for (const step of steps) {
          const reply = await sendOptional(step.command, Math.min(step.timeoutMs || 2500, 4000));
          replies.push(reply);
          if (typeof scan.isValidPostClearModuleRead === "function") {
            if (scan.isValidPostClearModuleRead(reply)) reReadOk = true;
          } else if (typeof scan.replyHasPositiveDtcList === "function") {
            if (scan.replyHasPositiveDtcList(reply)) reReadOk = true;
          }
          if (typeof scan.replyHasNegativeResponse === "function" && scan.replyHasNegativeResponse(reply)) {
            negativeResponse = true;
          }
        }
        if (helper && typeof helper.codesFromClearReadReplies === "function") {
          const parsed = helper.codesFromClearReadReplies(scan, replies);
          afterCodes = parsed.codes.slice();
          if (parsed.sawNegative) negativeResponse = true;
          if (parsed.sawValidDtcList) reReadOk = true;
        } else if (typeof scan.parseMode03StyleCodes === "function") {
          replies.forEach((raw) => {
            const parsed = scan.parseMode03StyleCodes(raw);
            if (parsed && parsed.sawNegative) negativeResponse = true;
            (parsed.codes || []).forEach((c) => {
              if (c && afterCodes.indexOf(c) === -1) afterCodes.push(c);
            });
          });
        }
        for (const command of restoreHeaderList(scan)) await sendOptional(command, 400);
      }
      const verdict =
        helper && typeof helper.evaluateVerifiedClear === "function"
          ? helper.evaluateVerifiedClear({
              moduleLabel,
              accepted: true,
              beforeCodes: acc.beforeCodes || [],
              afterCodes,
              reReadOk: reReadOk && !negativeResponse,
              negativeResponse,
            })
          : {
              ok: false,
              status: "unverifiable",
              message: moduleLabel + " clear could not be verified (verifiedClear helper missing).",
              returnedCodes: afterCodes,
            };
      log(verdict.message);
      verdicts.push({ accept: acc, module: moduleLabel, moduleLabel, verdict, afterCodes });
    }
    const summary =
      helper && typeof helper.summarizeModuleClearResults === "function"
        ? helper.summarizeModuleClearResults(verdicts)
        : null;
    if (summary && summary.summary) log("Module clear results — " + summary.summary);
    return {
      verdicts,
      summary,
      anyCleared: verdicts.some((v) => v.verdict.ok),
      allCleared: verdicts.length > 0 && verdicts.every((v) => v.verdict.ok),
      anyReturned: verdicts.some((v) => v.verdict.status === "returned"),
      anyUnverifiable: verdicts.some(
        (v) =>
          v.verdict.status === "unverifiable" ||
          v.verdict.status === "no-accept" ||
          v.verdict.status === "negative"
      ),
    };
  }

  /**
   * After verifyAcceptedClearsLive, promote ACCEPTED_UNVERIFIED → CLEARED only when
   * evaluateVerifiedClear reports status "cleared" (accept + zero-code re-read).
   */
  function reclassifyClearTargetsWithVerdicts(clearResult, verified) {
    const helper = global.ATDDVerifiedClear;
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

  async function runReadOnlyModuleDiscovery(scan, profile) {
    const out = [];
    if (!scan) return out;
    // GMLAN read-only discovery first (EBCM 243 / BCM 241 via GMW3110 $A9 $81).
    // Candidates only; a module is confirmed per session when it answers on its own ID.
    const gmlan = global.ATDDGmlan;
    if (gmlan && typeof gmlan.discoverModules === "function") {
      gmlanConfirmedRoles = Object.create(null);
      const g = await gmlan.discoverModules((cmd, waitMs) => sendOptional(cmd, waitMs));
      g.results.forEach((r) => {
        if (r.confirmedThisSession || r.presentThisSession || r.state === "RESPONDED_ON_EXPECTED_ID") {
          gmlanConfirmedRoles[String(r.role || "").toLowerCase()] = true;
        }
        logFieldExchange({
          mode: "probe",
          protocol: "GMLAN",
          role: r.role,
          requestId: r.request,
          responseId: r.expectedResponse,
          phase: r.state,
          raw: (r.negative && r.negative.meaning) || "",
          parsedCodes: r.codes
        });
        out.push({
          role: r.role,
          protocol: "GMLAN",
          requestId: r.request,
          responseId: r.expectedResponse,
          usdtResponse: (gmlan.candidateFor && (gmlan.candidateFor(r.role) || {}).usdtResponse) || null,
          state: r.state,
          present: !!(r.presentThisSession || r.confirmedThisSession),
          codes: r.codes || []
        });
        log(
          "GMLAN " +
            String(r.role || "?").toUpperCase() +
            " req=" +
            r.request +
            " → " +
            r.state +
            (r.codes && r.codes.length ? " codes=" + r.codes.join(",") : "")
        );
      });
      log("GMLAN raw log:\n" + g.rawLog.toText());
      if (!g.headersClean) {
        log("GMLAN discovery stopped: functional header not restored. Skipping further module probes.");
        return out;
      }
    }
    const roles = ["ecm", "tcm", "bcm", "ebcm"];
    for (const role of roles) {
      const protocols =
        (typeof scan.discoveryProtocolsForRole === "function" && scan.discoveryProtocolsForRole(role, profile)) ||
        [{ command: "ATSP0", label: "adapter auto protocol", bus: "can" }];
      const nodes =
        (typeof scan.discoveryNodesForRole === "function" && scan.discoveryNodesForRole(role)) ||
        [];
      if (!nodes.length) continue;
      let roleDone = false;
      for (const protocol of protocols) {
        if (roleDone) break;
        await sendOptional(protocol.command, 1200);
        for (const node of nodes) {
          const attempts =
            typeof scan.ebcmHeaderAttempts === "function"
              ? scan.ebcmHeaderAttempts(node, profile)
              : [{ label: "soft ATSH", commands: ["ATSH" + node.request] }];
          const reads = scan.MODULE_DISCOVERY_READS || scan.MODULE_READS_SAFE || [];
          for (const attempt of attempts) {
            const phases = [];
            for (const command of attempt.commands || []) await sendOptional(command, 450);
            for (const step of reads) {
              const reply = await sendOptional(step.command, Math.min(step.timeoutMs || 2500, 4500));
              const attr =
                typeof scan.attributeReplyToModule === "function"
                  ? scan.attributeReplyToModule(node, reply)
                  : null;
              const phase = (attr && attr.phase) || "UNVERIFIED_RESULT";
              phases.push(phase);
              logFieldExchange({
                mode: "probe",
                protocol: protocol.command,
                role: role,
                requestId: node.request,
                responseId: node.response || null,
                phase: phase,
                raw: reply || "",
                parsedCodes:
                  (typeof scan.parseMode03StyleCodes === "function" &&
                    scan.parseMode03StyleCodes(reply).codes) ||
                  []
              });
            }
            const state = moduleStateFromPhases(phases);
            out.push({
              role: role,
              protocol: protocol.command,
              requestId: node.request,
              responseId: node.response || null,
              state: state
            });
            await restoreHeadersBetweenNodes(scan);
            if (state === "responding" || state === "unsupported") {
              roleDone = true;
              break;
            }
          }
          if (roleDone) break;
        }
      }
    }
    return out;
  }

  async function resetFunctionalAddressing(scan) {
    for (const command of ["ATZ", "ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]) {
      await sendOptional(command, command === "ATZ" ? 2000 : 800);
    }
    for (const command of restoreHeaderList(scan)) await sendOptional(command, 500);
  }

  async function clearModuleTargetsLive(options) {
    const opts = options || {};
    // Do NOT clear opCancelRequested here — multi-stage callers (Clear DIC → ABS)
    // must preserve Stop across stage boundaries. Top-level UI bindClear/setBusy
    // resets the latch at the start of a fresh user-initiated operation.
    irretractableCommands = [];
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
    const plannedTargets = nodes.slice();
    if (!nodes.length) {
      return {
        clearedCount: 0,
        accepts: [],
        attempted: [],
        stoppedEarly: false,
        timedOut: false,
        cancelled: false,
        targetStatuses: null,
      };
    }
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
        ? ["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF1"]
        : ["ATH1", "ATAL", "ATCAF1", "ATSTFF"]);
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
      const helper = global.ATDDVerifiedClear;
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
      if (targetStatuses && targetStatuses.summary) {
        log("Clear target statuses — " + targetStatuses.summary);
      }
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
    // GMLAN BCM/EBCM: GMW3110 $04, accept only $44 on the node's own USDT ID, then $A9 re-read.
    const gmlan = global.ATDDGmlan;
    if (gmlan && typeof gmlan.clearModule === "function") {
      for (const node of nodes.filter((n) => gmlan.isGmlanA9Node(n))) {
        throwIfScanCancelled();
        nodes.splice(nodes.indexOf(node), 1);
        markAttempted(node);
        let res;
        try {
          res = await gmlan.clearModule((cmd, waitMs) => sendOptional(cmd, waitMs), node);
        } catch (err) {
          if (err && err.code === "ATDD_SCAN_CANCELLED") throw err;
          log("GMLAN clear refused: " + (err && err.message ? err.message : err));
          continue;
        }
        log("GMLAN clear raw log:\n" + res.rawLog.toText());
        logFieldExchange({
          mode: "clear",
          protocol: "GMLAN",
          role: res.role,
          requestId: res.request,
          responseId: (gmlan.candidateFor(node) || {}).usdtResponse || null,
          phase: res.accepted ? "TARGET_MODULE_RESPONDED_CLEAR_ACCEPT" : res.negative ? "NEGATIVE_RESPONSE" : "UNVERIFIED_RESULT",
          raw: res.negative ? res.negative.meaning : ""
        });
        if (res.negative) log("GMLAN clear at " + node.request + " refused: " + res.negative.meaning + " (engine off, vehicle stopped).");
        if (res.accepted) {
          clearedCount++;
          accepts.push({ node, clearCmd: res.requestUsed, reply: "", protocol: "GMLAN", gmlanResult: res });
          log(
            (opts.successLabel || "Module clear") +
              " accepted at " +
              (node.label || node.request) +
              " ($44 on own ID)." +
              (res.after
                ? " Re-read: " + (res.after.codes.length ? res.after.codes.map((c) => c.code).join(", ") + " returned" : res.after.complete ? "no codes" : "incomplete")
                : "")
          );
          if (opts.stopOnFirstAccept !== false) {
            stoppedEarly = true;
            for (const command of restoreHeaderList(scan)) await sendOptional(command, 400);
            return finishClearResult();
          }
        }
      }
      if (!nodes.length) {
        for (const command of restoreHeaderList(scan)) await sendOptional(command, 400);
        return finishClearResult();
      }
    }
    throwIfScanCancelled();
    for (const command of setup) await sendOptional(command, command === "ATH1" || command === "ATSTFF" ? 900 : 450);
    outer: for (const protocol of protocols) {
      throwIfScanCancelled();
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
        throwIfScanCancelled();
        if (scan.budgetExceeded ? scan.budgetExceeded(deadline) : Date.now() >= deadline) {
          timedOut = true;
          break outer;
        }
        markAttempted(node);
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
          throwIfScanCancelled();
          const attempt = attempts[a];
          for (const command of attempt.commands || []) await sendOptional(command, 450);
          for (const step of preReads) {
            const pre = await sendOptional(step.command, Math.min(step.timeoutMs || 3000, 4500));
            if (!silent(pre)) nodeSilent = false;
          }
          await sendOptional("3E00", 600);
          const role =
            (typeof scan.moduleRoleForNode === "function" && scan.moduleRoleForNode(node)) ||
            node.role ||
            "module";
          for (const clearCmd of clearCmds) {
            const cleared = await sendOptional(clearCmd, 2800);
            log(
              "Module clear " +
                node.request +
                " [" +
                role +
                "] " +
                clearCmd +
                " (" +
                attempt.label +
                "): " +
                (cleared || "(no reply)")
            );
            logFieldExchange({
              mode: "clear",
              protocol: protocol.command,
              role: role,
              requestId: node.request,
              responseId: node.response || null,
              phase: accept(cleared, node)
                ? "TARGET_MODULE_RESPONDED_CLEAR_ACCEPT"
                : "UNVERIFIED_RESULT",
              raw: cleared || ""
            });
            if (!silent(cleared)) nodeSilent = false;
            if (accept(cleared, node)) {
              nodeAccepted = true;
              clearedCount++;
              accepts.push({ node, clearCmd, reply: cleared, protocol: protocol.command });
              log(
                (opts.successLabel || "Module clear") +
                  " accepted at " +
                  (node.label || node.request) +
                  " with " +
                  clearCmd +
                  " under " +
                  protocol.command +
                  " (attributed)."
              );
              if (opts.stopOnFirstAccept !== false) {
                stoppedEarly = true;
                break outer;
              }
            } else if (cleared && /\bOK\b/i.test(cleared) && !accept(cleared, node)) {
              log(
                "Adapter OK at " +
                  (node.label || node.request) +
                  " is COMMAND_TRANSMITTED only — not ECU clear-accept (54/44)."
              );
            }
          }
          await restoreHeadersBetweenNodes(scan);
          if (opts.alsoPhysical04) {
            const physical04 = await sendOptional(scan.CLEAR_EMISSIONS, 2000);
            log("Physical Mode 04 at " + node.request + ": " + (physical04 || "(no reply)"));
            if (accept(physical04, node)) {
              clearedCount++;
              accepts.push({ node, clearCmd: scan.CLEAR_EMISSIONS, reply: physical04, protocol: protocol.command });
              log("Physical Mode 04 accepted at " + (node.label || node.request) + ".");
              if (opts.stopOnFirstAccept !== false) {
                stoppedEarly = true;
                break outer;
              }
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
    for (const command of restoreHeaderList(scan)) await sendOptional(command, 400);
    await sendOptional("ATH0", 400);
    if (timedOut && !clearedCount) {
      log(
        typeof scan.absBudgetMessage === "function"
          ? scan.absBudgetMessage("clear")
          : "Clear ABS timed out with no accept."
      );
    }
    return finishClearResult();
    } catch (err) {
      if (err && err.code === "ATDD_SCAN_CANCELLED") {
        cancelled = true;
        stoppedEarly = true;
        log(
          (err && err.message) ||
            "Clear cancelled — reporting attempted/accepted targets only; siblings stay NOT_ATTEMPTED."
        );
        try {
          for (const command of restoreHeaderList(scan)) await sendOptional(command, 400);
        } catch (_) {
          /* best-effort */
        }
        return finishClearResult();
      }
      throw err;
    }
  }

  async function clearEcmLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const accepted = await confirmClear("ecm");
    if (!accepted) {
      log("Clear ECM cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const helper = global.ATDDVerifiedClear;
    const accept = clearAcceptFn(scan);
    const gate = await assertWritePrerequisites(scan, "Clear ECM");
    if (!gate.allowWrite) return;
    log("Clear ECM for " + primaryVehicleLabel() + " — Mode 04 only.");
    await resetFunctionalAddressing(scan);
    const beforeReply = await sendCommand("03", 2500);
    const beforeCodes =
      helper && typeof helper.codesFromClearReadReplies === "function"
        ? helper.codesFromClearReadReplies(scan, [beforeReply]).codes.slice()
        : parseMode03Response(beforeReply);
    const emissions = await sendCommand(scan ? scan.CLEAR_EMISSIONS : "04", 2500);
    log(emissions || "(no Mode 04 reply)");
    const ecmAccept = accept(emissions);
    if (ecmAccept) log("Clear ECM Mode 04 accept seen — verifying with Mode 03/07 re-read.");
    else log("Clear ECM inconclusive — Mode 04 did not return a clear accept.");
    await resetFunctionalAddressing(scan);
    const afterStored = await sendCommand("03", 2500);
    const afterPending = await sendOptional("07", 2000);
    const afterParsed =
      helper && typeof helper.codesFromClearReadReplies === "function"
        ? helper.codesFromClearReadReplies(scan, [afterStored, afterPending])
        : { codes: parseMode03Response(afterStored), sawNegative: false, sawValidDtcList: false };
    const afterCodes = afterParsed.codes.slice();
    const negativeResponse = !!(
      afterParsed.sawNegative ||
      (scan &&
        typeof scan.replyHasNegativeResponse === "function" &&
        (scan.replyHasNegativeResponse(afterStored) || scan.replyHasNegativeResponse(afterPending)))
    );
    const reReadOk = !!(
      afterParsed.sawValidDtcList ||
      (scan &&
        typeof scan.isValidPostClearModuleRead === "function" &&
        (scan.isValidPostClearModuleRead(afterStored) || scan.isValidPostClearModuleRead(afterPending)))
    );
    const verdict =
      helper && typeof helper.evaluateVerifiedClear === "function"
        ? helper.evaluateVerifiedClear({
            moduleLabel: "ECM",
            accepted: ecmAccept,
            beforeCodes,
            afterCodes,
            reReadOk: reReadOk && !negativeResponse,
            negativeResponse,
          })
        : { ok: false, status: "unverifiable", message: "ECM clear unverifiable.", returnedCodes: afterCodes };
    log(verdict.message);
    logOperationOutcome(scan, "Clear ECM", {
      commandSent: true,
      accepted: !!ecmAccept,
      rejected: !!negativeResponse,
      verified: verdict.ok === true,
      faultsRemain: verdict.ok !== true && !!reReadOk && afterCodes.length > 0,
      remainingCodes: afterCodes,
      reply: emissions,
    });
    applyCodesToScanner(afterCodes);
    showLiveScanReadout([afterStored, afterPending].filter(Boolean).join("\n"), afterCodes, {
      moduleResponded: reReadOk,
      endOfListSeen: reReadOk && !afterCodes.length,
    });
  }

  async function clearBcmLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    if (!moduleConfirmedThisSession("bcm")) {
      refuseUnverifiedModuleAction("Clear BCM", "bcm");
      return;
    }
    const accepted = await confirmClear("bcm");
    if (!accepted) {
      log("Clear BCM cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    const gate = await assertWritePrerequisites(scan, "Clear BCM");
    if (!gate.allowWrite) return;
    log("Clear BCM for " + primaryVehicleLabel() + " via " + profile.label + ".");
    await resetFunctionalAddressing(scan);
    const targets =
      (scan && typeof scan.allBcmClearTargets === "function" && scan.allBcmClearTargets()) ||
      (scan && scan.GM_BCM_NODES) ||
      [];
    const cleared = await clearModuleTargetsLive({
      targets,
      seedNodes: (answeredNodes || []).filter((node) => scan && scan.isBcmNode && scan.isBcmNode(node)),
      banner: "Clearing BCM via " + profile.label + " — CAN 241 candidate and J1850 6C40F1.",
      successLabel: "Clear BCM",
      alsoPhysical04: false,
      useProtocolFilter: false,
    });
    if (!cleared.clearedCount) {
      log("Clear BCM: no BCM accept on this adapter pass.");
      logOperationOutcome(scan, "Clear BCM", { commandSent: true, accepted: false, unsupported: true });
      return;
    }
    log("Clear BCM accept(s) seen — verifying with BCM re-read (not Mode 03/07 alone).");
    const verified = await verifyAcceptedClearsLive(scan, cleared.accepts, "BCM");
    reclassifyClearTargetsWithVerdicts(cleared, verified);
    if (verified.anyCleared) log("Clear BCM verified clear.");
    else if (verified.anyReturned) log("Clear BCM: codes returned — repair active faults first.");
    else log("Clear BCM: accept not verified on module re-read.");
    logOperationOutcome(scan, "Clear BCM", {
      commandSent: true,
      accepted: true,
      verified: !!verified.anyCleared,
      faultsRemain: !!verified.anyReturned,
    });
  }

  async function clearVehicleLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    if (!moduleConfirmedThisSession("ebcm")) {
      refuseUnverifiedModuleAction("Clear ABS / EBCM", "ebcm");
      return;
    }
    const accepted = await confirmClear("abs");
    if (!accepted) {
      log("Clear ABS / EBCM cancelled. Nothing was sent to the vehicle.");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    const gate = await assertWritePrerequisites(scan, "Clear ABS / EBCM");
    if (!gate.allowWrite) return;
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
    if (!absCleared.clearedCount) {
      log(absNoAnswerMessage(profile) + " Clear ABS / EBCM did not accept on this pass.");
      logOperationOutcome(scan, "Clear ABS / EBCM", {
        commandSent: true,
        accepted: false,
        unsupported: true,
        timedOut: !!absCleared.timedOut,
      });
      showStabilitrakPanel({
        reason: "clear-miss",
        body:
          "Clear ABS did not return clear-accept (54). ABS / BRAKE / Stabilitrak lamps usually stay on until EBCM accepts a clear. Tap Lamps still on for the checklist, or Probe ABS / EBCM and try Clear again.",
      });
      return;
    }
    log("Clear ABS / EBCM accept(s) seen — re-reading EBCM (not Mode 03/07 alone).");
    const verified = await verifyAcceptedClearsLive(scan, absCleared.accepts, "ABS / EBCM");
    reclassifyClearTargetsWithVerdicts(absCleared, verified);
    if (verified.anyCleared) {
      log("Clear ABS / EBCM verified clear.");
      if (scan && typeof scan.postClearBrakeLampHint === "function") log(scan.postClearBrakeLampHint());
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "Clear verified (accept + zero codes on EBCM re-read). If ABS / BRAKE / Stabilitrak / Traction Control Off are still lit, finish the lamp reset (key off → door → 60s → drive >10 mph). Tap Lamps still on — start reset.",
        autoStartReset: true,
      });
    } else if (verified.anyReturned) {
      log("Clear ABS / EBCM: codes returned — active faults need repair first.");
      showStabilitrakPanel({
        reason: "clear-returned",
        body:
          "EBCM accepted the clear, but chassis codes came straight back on re-read. Repair the circuit, then Probe ABS and clear again.",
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
    logOperationOutcome(scan, "Clear ABS / EBCM", {
      commandSent: true,
      accepted: true,
      verified: !!verified.anyCleared,
      faultsRemain: !!verified.anyReturned,
    });
  }

  async function runBcmClearCore(scan, profile) {
    const targets =
      (scan && typeof scan.allBcmClearTargets === "function" && scan.allBcmClearTargets()) ||
      (scan && scan.GM_BCM_NODES) ||
      [];
    return clearModuleTargetsLive({
      targets,
      seedNodes: (answeredNodes || []).filter((node) => scan && scan.isBcmNode && scan.isBcmNode(node)),
      banner: "Clearing BCM (DIC / body messages) via " + profile.label + " — CAN 241 candidate and J1850 6C40F1.",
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

  async function clearDicDashLive(options) {
    const opts = options || {};
    const synthetic = !!syntheticSendOptional || opts.synthetic === true;
    if (!synthetic && !writeChar) throw new Error("Connect a scanner first.");
    if (!synthetic) {
      if (!moduleConfirmedThisSession("bcm") || !moduleConfirmedThisSession("ebcm")) {
        refuseUnverifiedModuleAction("Clear DIC / dash + ABS", "bcm+ebcm");
        return;
      }
      const accepted = await confirmClear("dic");
      if (!accepted) {
        log("Clear DIC / dash + ABS cancelled. Nothing was sent to the vehicle.");
        return;
      }
    }
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    if (!synthetic) {
      const gate = await assertWritePrerequisites(scan, "Clear DIC / dash + ABS");
      if (!gate.allowWrite) return;
    }
    if (scan && typeof scan.dicDashClearHint === "function") log(scan.dicDashClearHint());
    log(
      "Clear DIC / dash + ABS for " +
        primaryVehicleLabel() +
        " via " +
        profile.label +
        " — repair does not need to be finished first."
    );
    if (!synthetic) await resetFunctionalAddressing(scan);
    const bcmCleared = await runBcmClearCore(scan, profile);
    function recallLine(stage) {
      const rows = stage && stage.irretractable;
      if (!rows || !rows.length) return "";
      return " Already transmitted and cannot be recalled: " + rows.map((row) => row.command).join(", ") + ".";
    }
    // Stage boundary: Stop during BCM must not verify further, start ABS, or success/reset prompts.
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
      return {
        cancelled: true,
        bcmCleared,
        bcmVerified: null,
        absCleared: null,
        absVerified: null,
      };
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
      log("Clear BCM (DIC) accept(s) seen — verifying with BCM re-read.");
      bcmVerified = await verifyAcceptedClearsLive(scan, bcmCleared.accepts, "BCM");
      reclassifyClearTargetsWithVerdicts(bcmCleared, bcmVerified);
      if (bcmVerified.anyCleared) log("Clear BCM (DIC) verified clear.");
      else if (bcmVerified.anyReturned) log("Clear BCM (DIC): codes returned — repair active faults first.");
      else log("Clear BCM (DIC): accept not verified on module re-read.");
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
      return {
        cancelled: true,
        bcmCleared,
        bcmVerified,
        absCleared: null,
        absVerified: null,
      };
    }
    const absCleared = await runAbsClearCore(scan, profile);
    let absVerified = null;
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
      return {
        cancelled: true,
        bcmCleared,
        bcmVerified,
        absCleared,
        absVerified: null,
      };
    }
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
      log("Clear ABS / EBCM accept(s) seen after DIC — re-reading EBCM.");
      absVerified = await verifyAcceptedClearsLive(scan, absCleared.accepts, "ABS / EBCM");
      reclassifyClearTargetsWithVerdicts(absCleared, absVerified);
    }
    const helper = global.ATDDVerifiedClear;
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
      ("BCM: " + (bcmOk ? "cleared" : (bcmVerified && bcmVerified.verdicts && bcmVerified.verdicts[0] && bcmVerified.verdicts[0].verdict.status) || "failed") +
        "; ABS/EBCM: " +
        (absOk ? "cleared" : (absVerified && absVerified.verdicts && absVerified.verdicts[0] && absVerified.verdicts[0].verdict.status) || "failed"));
    log("DIC individual module results — " + moduleLine);
    logOperationOutcome(scan, "Clear DIC / dash + ABS", {
      commandSent: true,
      accepted: !!(bcmCleared.clearedCount || absCleared.clearedCount),
      verified: bcmOk && absOk,
      faultsRemain: !!((absVerified && absVerified.anyReturned) || (bcmVerified && bcmVerified.anyReturned)),
      unsupported: !bcmCleared.clearedCount && !absCleared.clearedCount,
    });
    if (bcmOk && absOk) {
      log("Clear DIC / dash + ABS verified on BCM and ABS / EBCM.");
      if (scan && typeof scan.postClearBrakeLampHint === "function") log(scan.postClearBrakeLampHint());
      showStabilitrakPanel({
        reason: "clear-ok",
        body:
          "DIC / dash + ABS verified on both BCM and EBCM (" +
          moduleLine +
          "). Tap Turn ON / re-enable for Stabilitrak / Traction (key off → door → 60s → drive >10 mph). Codes may return if the DIY repair is still open — that is expected.",
        autoStartReset: true,
      });
    } else if (absVerified && absVerified.anyReturned) {
      log("Clear DIC / ABS: EBCM codes returned — active faults need repair first.");
      showStabilitrakPanel({
        reason: "clear-returned",
        body:
          "Individual results — " +
          moduleLine +
          ". EBCM codes returned after clear-accept. Repair the circuit, then Probe ABS and clear again. One module success does not conceal another failure.",
        autoStartReset: false,
      });
    } else {
      log("Clear DIC / dash + ABS incomplete — not reporting overall success.");
      showStabilitrakPanel({
        reason: bcmOk || absOk ? "clear-partial" : "clear-miss",
        body:
          "Individual results — " +
          moduleLine +
          ". Overall DIC clear is not success unless BCM and ABS / EBCM both verify. Probe the failed module and export the report.",
        autoStartReset: false,
      });
    }
    return {
      cancelled: false,
      bcmCleared,
      bcmVerified,
      absCleared,
      absVerified,
    };
  }

  async function camCrankRelearnLive() {
    if (!writeChar) throw new Error("Connect a scanner first.");
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    const vehicleLabel =
      (typeof primaryVehicleLabel === "function" && primaryVehicleLabel()) ||
      (global.ATDD_PRIMARY_VEHICLE && global.ATDD_PRIMARY_VEHICLE.label) ||
      "";
    const avail =
      scan && typeof scan.featureAvailability === "function"
        ? scan.featureAvailability({
            gates: global.ATDD_TESTFLIGHT_FIELD_GATES || global.ATDD_RELEASE_GATES || null,
            profile: profile,
            vehicleLabel: vehicleLabel,
          })
        : null;
    const caseInfo = avail && avail.caseRelearn ? avail.caseRelearn : null;
    if (!caseInfo || caseInfo.available !== true) {
      const reason =
        (caseInfo && caseInfo.reason) ||
        "CASE relearn unavailable for this vehicle/scanner (gate off or unverified path).";
      log("Cam / crank relearn unavailable: " + reason + " No AE command was sent.");
      if (avail && avail.tpms) log("TPMS: " + (avail.tpms.reason || "guide-only on ELM/FIXD."));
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
    for (const command of restoreHeaderList(scan)) await sendOptional(command, 400);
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

  async function resetChassisAidLive(kind) {
    if (!writeChar) throw new Error("Connect a scanner first.");
    if (!moduleConfirmedThisSession("ebcm")) {
      refuseUnverifiedModuleAction("Reset " + String(kind || "chassis"), "ebcm");
      return;
    }
    const scan = global.ATDDVehicleScan;
    const session = diagSession();
    const label =
      (scan && typeof scan.chassisResetLabel === "function" && scan.chassisResetLabel(kind)) ||
      "Chassis reset";
    const explain =
      (scan && typeof scan.chassisResetExplain === "function" && scan.chassisResetExplain(kind)) ||
      "";
    const accepted = await confirmScannerAction({
      title: label + "?",
      body:
        explain +
        " This probes chassis codes first, clears EBCM over J1850 + CAN, then re-reads accepted modules. Success requires attributed accept + zero-code re-read (not bare 54).",
      note:
        "Mode 04 engine clear is not used. Lamps can stay lit until key-off / door / 60s / >10 mph even after a verified clear. Active wheel-speed faults block a lasting reset.",
      confirmLabel: label
    });
    if (!accepted) {
      log(label + " cancelled. Nothing was sent to the vehicle.");
      return;
    }

    const profile = adapterProfile || refreshAdapterProfile();
    if (session) {
      session.logEvent("reset-start", label + " via " + profile.label);
    }
    log(label + " for " + primaryVehicleLabel() + " via " + profile.label + ".");
    log(explain);

    const sensors =
      scan && typeof scan.chassisSensorCapability === "function"
        ? scan.chassisSensorCapability(profile)
        : null;
    if (sensors && sensors.notes) {
      sensors.notes.forEach(function (note) {
        log("Sensor honesty: " + note);
      });
    }
    const gate = await assertWritePrerequisites(scan, label);
    if (!gate.allowWrite) return;
    log(
      "Steering angle calibration write: unsupported on this scanner class (OEM/Tech2). No unverified SAS command sent."
    );

    log("Step 1/4 — Probe ABS / EBCM for active faults (before clear).");
    if (session) {
      session.setCodesBefore([], []);
    }
    await probeAbsShortLive();
    const beforeChassis =
      (session && session.get().chassisCodesBefore) || [];
    if (beforeChassis.length) {
      log("Chassis codes before reset: " + beforeChassis.join(", "));
    }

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
    }
    answeredNodes = nodes;

    log("Step 2/4 — Clear ABS / EBCM (manufacturer chassis path, not Mode 04).");
    const absCleared = await clearModuleTargetsLive({
      targets: nodes,
      banner:
        label +
        " clearing EBCM via " +
        profile.label +
        " — J1850 + CAN, read-before-clear. Not TPMS. Not Mode 04.",
      successLabel: label,
      alsoPhysical04: false
    });

    log("Step 3/4 — Re-read accepted EBCM modules after clear (silence is not success).");
    const verified = await verifyAcceptedClearsLive(scan, absCleared.accepts, label);
    reclassifyClearTargetsWithVerdicts(absCleared, verified);
    await probeAbsShortLive();

    let afterChassis = [];
    if (session) {
      const afterSnap = session.get();
      afterChassis = (afterSnap.chassisCodesAfter || afterSnap.chassisCodesBefore || []).slice();
    }
    verified.verdicts.forEach(function (row) {
      (row.verdict.returnedCodes || []).forEach(function (c) {
        if (String(c).charAt(0) === "C" && afterChassis.indexOf(c) === -1) afterChassis.push(c);
      });
    });
    const blockers =
      (scan && typeof scan.blockingChassisCodes === "function" && scan.blockingChassisCodes(afterChassis)) ||
      [];

    const clearReplies = [];
    (absCleared.accepts || []).forEach(function (row) {
      if (row && row.reply) clearReplies.push(row.reply);
    });
    (verified.verdicts || []).forEach(function (row) {
      if (row && row.verdict && row.verdict.reply) clearReplies.push(row.verdict.reply);
      else if (row && row.reply) clearReplies.push(row.reply);
    });

    const failureActions =
      (scan &&
        typeof scan.chassisResetFailureActions === "function" &&
        scan.chassisResetFailureActions(kind, {
          noAccept: !absCleared.clearedCount,
          activeChassis: blockers.length ? blockers : afterChassis
        })) ||
      [];

    const classifiedRaw =
      scan && typeof scan.classifyDiagnosticFailure === "function"
        ? scan.classifyDiagnosticFailure({
            profile: profile,
            clearAccepted: !!absCleared.clearedCount,
            postClearVerified: !!verified.anyCleared && !verified.anyReturned && !blockers.length,
            chassisCodesAfter: afterChassis,
            attemptedClear: true,
            replies: clearReplies
          })
        : null;
    const classified =
      scan && typeof scan.assertNoFalseSuccess === "function"
        ? scan.assertNoFalseSuccess(classifiedRaw)
        : classifiedRaw;

    if (classified) {
      log("Classification: " + classified.classId + " — " + classified.summary);
    }
    logOperationOutcome(scan, label, {
      commandSent: true,
      accepted: !!absCleared.clearedCount,
      verified: !!(classified && classified.success === true),
      faultsRemain: !!(blockers.length || verified.anyReturned),
      remainingCodes: blockers.length ? blockers : afterChassis,
      timedOut: !!(absCleared && absCleared.timedOut),
      commFailure: !!(classified && classified.classId === "VEHICLE_COMM_FAILURE"),
      unsupported: !!(classified && classified.classId === "ADAPTER_LIMITATION"),
    });

    if (!absCleared.clearedCount) {
      const explanation =
        (classified && classified.summary) ||
        absNoAnswerMessage(profile) +
          " " +
          label +
          " did not receive clear-accept (54). Reporting FAILURE — not a successful reset.";
      log(explanation);
      if (classified && classified.classId === "ADAPTER_LIMITATION") {
        log("ADAPTER_LIMITATION — do not confuse with a vehicle module pass.");
      }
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
          " failed: " +
          ((classified && classified.classId) || "CLEAR_NOT_ACCEPTED") +
          ". No EBCM clear-accept (54). Follow the auto troubleshooting in the log."
      });
      showAdapterReachPanel({ reason: "no-accept" });
      return;
    }

    // Accept alone is not success — silence / unverifiable re-read fails closed.
    if (!verified.anyCleared && !verified.anyReturned && !blockers.length) {
      const explanation =
        (classified && classified.classId === "CLEAR_ACCEPT_SEEN" && classified.summary) ||
        label +
          " got a clear-accept, but the EBCM post-clear re-read did not verify zero codes. Silence is not success — reporting FAILURE.";
      log(explanation);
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
        autoStartReset: false
      });
      return;
    }

    if (blockers.length || verified.anyReturned || (classified && classified.classId === "ACTIVE_VEHICLE_FAULT")) {
      const explanation =
        (classified && classified.classId === "ACTIVE_VEHICLE_FAULT" && classified.summary) ||
        label +
          " got clear-accept, but blocking chassis codes remain: " +
          (blockers.length ? blockers : afterChassis).join(", ") +
          ". Lamps will return until those faults are repaired. Not reporting a clean success.";
      log(explanation);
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
        body: explanation + " Tap Lamps still on after the repair, or finish the lamp self-test if codes are gone.",
        autoStartReset: false
      });
      return;
    }

    if (!verified.anyCleared) {
      const explanation =
        (classified && classified.summary) ||
        label + " clear-accept was not verified by a zero-code EBCM re-read. Not reporting success.";
      log(explanation);
      if (session) session.recordOutcome(label, false, explanation);
      showStabilitrakPanel({
        reason: "reset-unverifiable",
        body: explanation,
        autoStartReset: false
      });
      return;
    }

    const okToReport =
      classified && typeof scan.assertNoFalseSuccess === "function"
        ? scan.assertNoFalseSuccess(classified).success === true
        : verified.anyCleared === true;
    if (!okToReport) {
      const explanation =
        (classified && classified.summary) ||
        label + " blocked false success — clear-accept not verified by re-read.";
      log(explanation);
      if (session) session.recordOutcome(label, false, explanation);
      return;
    }

    const successExplain =
      label +
      " clear verified (CLEAR_ACCEPT_VERIFIED: accept + zero-code re-read). Lamps may still stay lit until key-off → door → 60s → drive >10 mph. " +
      "Reporting clear success only — not inventing a lamp-off result.";
    log("Step 4/4 — " + successExplain);
    if (scan && typeof scan.postClearBrakeLampHint === "function") {
      log(scan.postClearBrakeLampHint());
    }
    if (session) {
      session.recordOutcome(label, true, successExplain);
      session.addCorrectiveActions([
        "Finish the EBCM lamp self-test: key off, door cycle, wait 60s, drive above ~10 mph.",
        "If lamps return with codes, Probe ABS and repair the active fault before clearing again."
      ]);
      session.setCodesAfter([], afterChassis);
    }
    showStabilitrakPanel({
      reason: "reset-ok",
      body:
        label +
        " verified by EBCM. Complete the lamp reset now (key off → door → 60s → >10 mph). Tap Lamps still on if telltales remain.",
      autoStartReset: true
    });
  }

  function tpmsProcedure(mode) {
    const pack = global.ATDDTpmsRelearn;
    const proc =
      (pack && typeof pack.procedureForVehicle === "function" && pack.procedureForVehicle(primaryVehicleLabel())) ||
      (pack && pack.SIERRA_2008) ||
      null;
    if (!proc) return null;
    return {
      proc: proc,
      steps: mode === "dic" ? proc.dicSteps : proc.keyFobSteps
    };
  }

  function renderTpmsPanel(mode) {
    const pack = global.ATDDTpmsRelearn;
    const selected = tpmsProcedure(mode || "keyfob");
    if (!selected) return;
    const panel = byId("tpmsPanel");
    const body = byId("tpmsPanelBody");
    const distinction = byId("tpmsDistinction");
    const stepsEl = byId("tpmsSteps");
    const mapEl = byId("tpmsTireMap");
    const scannerNote = byId("tpmsScannerNote");
    const proc = selected.proc;
    if (panel) panel.hidden = false;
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
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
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
    const panel = byId("tpmsPanel");
    if (panel) panel.hidden = true;
  }

  function confirmTpmsSuccess() {
    const pack = global.ATDDTpmsRelearn;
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
    const panel = byId("tpmsPanel");
    if (panel) {
      const body = byId("tpmsPanelBody");
      if (body) body.textContent = "The app did not receive a vehicle confirmation. Check the horn chirp and the TPMS lamp on the truck.";
    }
  }

  async function copyDiagnosticReport() {
    const session = diagSession();
    const text = session && typeof session.toText === "function" ? session.toText() : "";
    const panel = byId("diagReportPanel");
    const preview = byId("diagReportPreview");
    if (panel) panel.hidden = false;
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
    const panel = byId("diagReportPanel");
    const preview = byId("diagReportPreview");
    if (panel) panel.hidden = false;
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
    const panel = byId("diagReportPanel");
    const preview = byId("diagReportPreview");
    if (panel) panel.hidden = false;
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
    const panel = byId("diagReportPanel");
    const preview = byId("diagReportPreview");
    if (panel) panel.hidden = false;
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

  function showAdapterReachPanel(options) {
    const opts = options || {};
    const scan = global.ATDDVehicleScan;
    const profile = adapterProfile || refreshAdapterProfile();
    const pack =
      scan && typeof scan.adapterReachPaths === "function" ? scan.adapterReachPaths(profile) : null;
    const panel = byId("adapterReachPanel");
    const title = byId("adapterReachTitle");
    const body = byId("adapterReachBody");
    const steps = byId("adapterReachSteps");
    if (!panel || !pack) return;
    panel.hidden = false;
    if (title) title.innerHTML = "<strong>" + pack.title + "</strong> — " + (profile.label || profile.id || "adapter");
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
      log(
        (path.available ? "PATH OK" : "PATH NO") +
          " — " +
          path.label +
          ": " +
          path.detail
      );
    });
    const session = diagSession();
    if (session) {
      session.logEvent("adapter-reach", pack.summary);
      session.addUnsupported("FIXD / app-locked dongle firmware reflash (no public bootloader)");
    }
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function hideAdapterReachPanel() {
    const panel = byId("adapterReachPanel");
    if (panel) panel.hidden = true;
  }

  function bindAdapterReachUi() {
    const openBtn = byId("btnBtAdapterReach");
    const hideBtn = byId("btnAdapterReachHide");
    if (openBtn) openBtn.onclick = () => showAdapterReachPanel({});
    if (hideBtn) hideBtn.onclick = () => hideAdapterReachPanel();
  }

  function bindTpmsUi() {
    const openBtn = byId("btnBtTpmsRelearn");
    const keyFob = byId("btnTpmsKeyFob");
    const dic = byId("btnTpmsDic");
    const ok = byId("btnTpmsConfirmSuccess");
    const hide = byId("btnTpmsHide");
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
        opCancelRequested = false;
        setBusy(true);
        try {
          await readCodesLive();
        } catch (err) {
          if (err && err.code === "ATDD_SCAN_CANCELLED") log(err.message);
          else log("Read codes failed: " + (err && err.message ? err.message : err));
        } finally {
          await restoreAfterOperation();
          setBusy(false);
        }
      };
    }
    const probeAbs = byId("btnBtProbeAbs");
    if (probeAbs) {
      probeAbs.onclick = async () => {
        if (busy) return;
        opCancelRequested = false;
        setBusy(true);
        try {
          await probeAbsShortLive();
        } catch (err) {
          if (err && err.code === "ATDD_SCAN_CANCELLED") log(err.message);
          else log("Probe ABS failed: " + (err && err.message ? err.message : err));
        } finally {
          await restoreAfterOperation();
          setBusy(false);
        }
      };
    }
    function bindClear(buttonId, runner, label) {
      const button = byId(buttonId);
      if (!button) return;
      button.onclick = async () => {
        if (busy) return;
        opCancelRequested = false;
        setBusy(true);
        try {
          await runner();
        } catch (err) {
          if (err && err.code === "ATDD_SCAN_CANCELLED") log(err.message);
          else log(label + " failed: " + (err && err.message ? err.message : err));
        } finally {
          await restoreAfterOperation();
          setBusy(false);
        }
      };
    }
    const cancelScanBtn = byId("btnBtCancelScan");
    if (cancelScanBtn) cancelScanBtn.onclick = () => requestScanCancel();
    bindClear("btnBtClearEcm", clearEcmLive, "Clear ECM");
    bindClear("btnBtClearBcm", clearBcmLive, "Clear BCM");
    bindClear("btnBtClearVehicle", clearVehicleLive, "Clear ABS / EBCM");
    bindClear("btnBtClearDicDash", clearDicDashLive, "Clear DIC / dash + ABS");
    bindClear("btnBtResetAbs", () => resetChassisAidLive("abs"), "Reset ABS");
    bindClear("btnBtResetTraction", () => resetChassisAidLive("traction"), "Reset Traction");
    bindClear("btnBtResetStabilitrak", () => resetChassisAidLive("stabilitrak"), "Reset StabiliTrak");
    bindClear("btnBtCamCrankRelearn", camCrankRelearnLive, "Cam / crank relearn");
    bindStabilitrakUi();
    bindTpmsUi();
    bindAdapterReachUi();
    const copyReport = byId("btnBtDiagReport");
    const exportReport = byId("btnBtExportDiagReport");
    const copyProbe = byId("btnBtProbeReport");
    const exportProbe = byId("btnBtExportProbeReport");
    if (copyReport) copyReport.onclick = () => void copyDiagnosticReport();
    if (exportReport) exportReport.onclick = () => exportDiagnosticReport();
    if (copyProbe) copyProbe.onclick = () => void copyProbeReport();
    if (exportProbe) exportProbe.onclick = () => exportProbeReport();
    const manualBtn = byId("btnBtIdentifyManual");
    if (manualBtn) {
      manualBtn.onclick = () => {
        const card = byId("vehicleFieldsCard");
        if (card && typeof card.open !== "undefined") card.open = true;
        applyManualVehicleFromFields();
        refreshCompatibilityReport();
      };
    }
    const compatBtn = byId("btnBtCompatReport");
    if (compatBtn) compatBtn.onclick = () => refreshCompatibilityReport();
    const session = diagSession();
    if (session && typeof session.reset === "function") {
      session.reset({ vehicleLabel: primaryVehicleLabel() });
    }
    refreshDiagReportSummary();
    refreshCompatibilityReport();

    if (disc) {
      disc.onclick = async () => {
        setBusy(true);
        await disconnect();
      };
    }

    refreshSupportUi();
    setBusy(false);
  }

  function applyCatalogVehicle(entry) {
    if (!entry) return null;
    const cat = global.VehicleCatalog;
    const label =
      (cat && typeof cat.entryLabel === "function" && cat.entryLabel(entry)) ||
      entry.display_name ||
      [entry.make, entry.model, entry.year_text || entry.year].filter(Boolean).join(" ");
    return setSessionVehicle({
      year: entry.year || entry.year_start || null,
      make: entry.make || null,
      model: entry.model || null,
      trim: null,
      fuel: null,
      platform: null,
      vin: (sessionVehicle && sessionVehicle.vin) || null,
      catalogId: entry.id || null,
      label: label,
      source: "catalog",
      confidence: entry.model && entry.make ? "ymm" : "catalog",
      addressingPolicy: "identify-before-module-writes",
      display_name: entry.display_name || label,
      category: entry.category || "Car/Truck",
    });
  }

  global.ATDDBluetooth = {
    bind: bindBluetoothUi,
    show: showBluetoothPanel,
    claim: FIXD_CLAIM,
    parseMode03Response,
    decodeDtcPair,
    applyCatalogVehicle: applyCatalogVehicle,
    applyManualVehicleFromFields: applyManualVehicleFromFields,
    refreshCompatibilityReport: refreshCompatibilityReport,
    getSessionVehicle: function () {
      return sessionVehicle;
    },
    resetSession: disconnect,
    // Production caller hooks for SYNTHETIC integration fixtures (no hardware).
    showLiveScanReadout: showLiveScanReadout,
    reclassifyClearTargetsWithVerdicts: reclassifyClearTargetsWithVerdicts,
    clearModuleTargetsLive: clearModuleTargetsLive,
    verifyAcceptedClearsLive: verifyAcceptedClearsLive,
    // Production two-stage DIC→ABS caller (SYNTHETIC via syntheticUseSendOptional).
    clearDicDashLive: clearDicDashLive,
    syntheticUseSendOptional: function (fn) {
      syntheticSendOptional = typeof fn === "function" ? fn : null;
    },
    // SYNTHETIC / test: arm Stop without requiring busy UI (mirrors requestScanCancel).
    syntheticRequestCancel: function () {
      opCancelRequested = true;
    },
    // SYNTHETIC / test: clear cancel latch (mirrors bindClear / perform fresh-op reset).
    syntheticResetCancel: function () {
      opCancelRequested = false;
    },
    // SYNTHETIC / test: Bluetooth drop latches Stop the same way disconnect() does.
    syntheticNotifyDisconnect: function () {
      latchDisconnectCancel();
    },
    classifyClearTargetStatuses: function (options) {
      const helper = global.ATDDVerifiedClear;
      return helper && typeof helper.classifyClearTargetStatuses === "function"
        ? helper.classifyClearTargetStatuses(options)
        : null;
    },
  };
})(window);
