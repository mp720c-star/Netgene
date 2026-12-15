/**
 * Parse ELM327 replies into the codes and status the vehicle actually sent.
 * This file never fills a missing code, VIN, or module name.
 */
(function (root) {
  "use strict";

  var FUEL_SYSTEM = {
    1: "Open loop — engine not warmed up",
    2: "Closed loop",
    4: "Open loop — driving conditions",
    8: "Open loop — fault",
    16: "Closed loop — oxygen sensor fault"
  };

  var FUNCTIONAL_READS = Object.freeze([
    { command: "0100", timeoutMs: 15000, label: "which computers answer" },
    { command: "0101", timeoutMs: 6000, label: "check-engine light and code count" },
    { command: "0103", timeoutMs: 5000, label: "loop status" },
    { command: "0121", timeoutMs: 5000, label: "distance with the light on" },
    { command: "0130", timeoutMs: 5000, label: "warmups since codes cleared" },
    { command: "0131", timeoutMs: 5000, label: "distance since codes cleared" },
    { command: "03", timeoutMs: 12000, label: "stored codes" },
    { command: "07", timeoutMs: 12000, label: "pending codes" },
    { command: "0A", timeoutMs: 12000, label: "permanent codes" },
    { command: "0902", timeoutMs: 12000, label: "VIN" },
    { command: "090A", timeoutMs: 8000, label: "module name" }
  ]);

  var PHYSICAL_NODES = Object.freeze([
    { request: "7E0", response: "7E8" },
    { request: "7E1", response: "7E9" },
    { request: "7E2", response: "7EA" },
    { request: "7E3", response: "7EB" },
    { request: "7E4", response: "7EC" },
    { request: "7E5", response: "7ED" },
    { request: "7E6", response: "7EE" },
    { request: "7E7", response: "7EF" }
  ]);

  // 29-bit physical addresses on the same diagnostic CAN. A silent address is
  // not given a name or a code. Includes common ABS / chassis request IDs used
  // on many light trucks and cars; an unanswered ID is never labeled ABS.
  var EXTRA_NODES = Object.freeze([
    { request: "18DA11F1", response: "18DAF111" },
    { request: "18DA18F1", response: "18DAF118" },
    { request: "18DA28F1", response: "18DAF128" },
    { request: "18DA40F1", response: "18DAF140" },
    { request: "18DA60F1", response: "18DAF160" },
    // Common chassis / ABS request headers (29-bit). Silent = omitted.
    { request: "18DA10F1", response: "18DAF110" },
    { request: "18DA20F1", response: "18DAF120" },
    { request: "18DA30F1", response: "18DAF130" },
    { request: "740", response: "748", label: "Chassis/ABS candidate 740" },
    { request: "7B0", response: "7B8", label: "Chassis/ABS candidate 7B0" }
  ]);

  // Default session vehicle until VIN / catalog identify the truck or car.
  // Do not default the UI to GMC Sierra — identify first after Connect.
  var UNKNOWN_VEHICLE = Object.freeze({
    year: null,
    make: null,
    model: null,
    trim: null,
    fuel: null,
    platform: null,
    vin: null,
    label: "Unknown vehicle — connect and identify first",
    source: "unidentified",
    confidence: "none",
    addressingPolicy: "identify-before-module-writes"
  });
  // Historical GMT900 reference for documented GM candidate addresses only —
  // not the selected/default vehicle.
  var GMT900_REFERENCE_VEHICLE = Object.freeze({
    year: 2008,
    make: "GMC",
    model: "Sierra 1500",
    trim: "SLT",
    fuel: "flex-fuel",
    platform: "GMT900",
    label: "2008 GMC Sierra 1500 SLT flex-fuel (GMT900)",
    source: "reference",
    confidence: "reference",
    addressingPolicy: "candidate-unverified-until-module-reply"
  });
  var PRIMARY_VEHICLE = UNKNOWN_VEHICLE;

  var GM_CANDIDATE_NODES = Object.freeze([
    // EBCM 243/643 and BCM 241/641 were observed on a 2010 Silverado HS-CAN capture;
    // candidates only for the 2008 Sierra. 24C/64C is the IPC on LOW-speed GMLAN
    // (not reachable on pins 6/14) and 244 has no documented source, so both are gone.
    { request: "243", response: "643", label: "ABS/EBCM candidate 243 (GMLAN)", role: "ebcm", verifiedFor2008Sierra: false },
    { request: "241", response: "641", label: "BCM candidate 241 (GMLAN)", role: "bcm", verifiedFor2008Sierra: false },
    { request: "760", response: "768", label: "Module candidate 760", role: "module", verifiedFor2008Sierra: false }
  ]);

  // Short ABS/EBCM list for FIXD. Keep this small — long probes have upset
  // key-on GMT900 trucks mid-scan. 18DA28F1 is a common GM UDS ABS *candidate*
  // (not a 2010 Silverado hardcode treated as confirmed on this Sierra).
  var SIERRA_ABS_PROBE_NODES = Object.freeze([
    // Evidence: GM service info (2008 Sierra 1500 HS-GMLAN list), GMW3110, 2010 Silverado capture (OpenOBD PR #1). See gmlanModules.js.
    { request: "243", response: "643", label: "ABS/EBCM candidate 243 (GMLAN)", bus: "can", role: "ebcm", verifiedFor2008Sierra: false },
    { request: "18DA28F1", response: "18DAF128", label: "ABS/EBCM UDS candidate 18DA28F1", bus: "can", role: "ebcm", verifiedFor2008Sierra: false },
    { request: "740", response: "748", label: "Chassis/ABS candidate 740", bus: "can", role: "ebcm", verifiedFor2008Sierra: false },
    { request: "7B0", response: "7B8", label: "Chassis/ABS candidate 7B0", bus: "can", role: "ebcm", verifiedFor2008Sierra: false }
  ]);

  // Classic GM Class-2 / J1850 VPW EBCM path (GMTNation terminal recipe).
  // The FIXD app does not expose this. ATDD tries it on FIXD hardware before CAN.
  // Headers are 3-byte ATSH targets: priority 6C, node 28/29/40, tester F1.
  var GM_J1850_NODES = Object.freeze([
    { request: "6C29F1", response: null, label: "EBCM J1850 6C29F1", bus: "j1850", role: "ebcm" },
    { request: "6C28F1", response: null, label: "ABS J1850 6C28F1", bus: "j1850", role: "ebcm" },
    { request: "6C40F1", response: null, label: "BCM J1850 6C40F1", bus: "j1850", role: "bcm" }
  ]);

  // ECM / PCM clear + CASE learn headers. J1850 6C10F1 is the classic GM PCM
  // Class-2 address used for Mode AE CASE enable; 7E0 is ISO-TP powertrain.
  var GM_ECM_NODES = Object.freeze([
    { request: "7E0", response: "7E8", label: "ECM/PCM CAN 7E0", bus: "can", role: "ecm" },
    { request: "6C10F1", response: null, label: "ECM/PCM J1850 6C10F1", bus: "j1850", role: "ecm" }
  ]);

  var GM_BCM_NODES = Object.freeze([
    { request: "241", response: "641", label: "BCM candidate 241 (GMLAN)", bus: "can", role: "bcm", verifiedFor2008Sierra: false },
    { request: "6C40F1", response: null, label: "BCM J1850 6C40F1", bus: "j1850", role: "bcm", verifiedFor2008Sierra: false }
  ]);

  // TCM candidates for GMT900 — probe/read-only detection only. Do not treat as
  // confirmed 2008 Sierra addresses until the module replies on this truck.
  var GM_TCM_NODES = Object.freeze([
    { request: "7E2", response: "7EA", label: "TCM candidate CAN 7E2 (2010 GMT900 capture)", bus: "can", role: "tcm", verifiedFor2008Sierra: false },
    { request: "7E1", response: "7E9", label: "TCM candidate CAN 7E1", bus: "can", role: "tcm", verifiedFor2008Sierra: false },
    { request: "6C18F1", response: null, label: "TCM candidate J1850 6C18F1", bus: "j1850", role: "tcm", verifiedFor2008Sierra: false }
  ]);

  // Restore functional addressing between physical module probes so a prior
  // ATSH/ATCRA cannot leak ECM replies into ABS/BCM attribution.
  // Between physical nodes: keep ATCAF1 so Mode 03/07 framing cannot go sticky-off mid-probe.
  var RESTORE_BETWEEN_NODES = Object.freeze(["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF"]);

  // GM Mode $AE device-control frame that enables CASE / CKP variation learn on
  // many VPW PCMs (pre-GMLAN and residual Class-2). Keep alive ~every 2s while
  // the operator does the warm idle + WOT-to-fuel-cut pull.
  var CASE_LEARN_ENABLE = "AE04040400000000";
  var CASE_LEARN_KEEPALIVE_MS = 1800;
  var CASE_LEARN_KEEPALIVE_COUNT = 45;

  var J1850_MODULE_READS = Object.freeze([
    { command: "19FEFF00", timeoutMs: 4500, label: "J1850 codes (FE mask)" },
    { command: "19FFFF00", timeoutMs: 4000, label: "J1850 codes (FF mask)" },
    { command: "19C2FF00", timeoutMs: 3500, label: "J1850 current codes" }
  ]);

  var J1850_CLEAR_COMMANDS = Object.freeze(["14", "14FFFF00", "14FFFFFF"]);
  // GMW3110 Table 6: ClearDiagnosticInformation is $04 (positive $44) on GMLAN USDT.
  // UDS $14 / $54 kept as fallbacks — never alone as the first CAN attempt for BCM/EBCM.
  var GMLAN_CLEAR_COMMANDS = Object.freeze(["04", "14FFFFFF", "14", "14FFFF00"]);
  var CAN_CLEAR_COMMANDS = GMLAN_CLEAR_COMMANDS;

  // FIXD path goes beyond the FIXD app: J1850 VPW first, then pinned CAN.
  var FIXD_EBCM_PROTOCOLS = Object.freeze([
    // CAN first: the 2008 Sierra DLC has no J1850 pin 2 (GM service information).
    // No ATSP0 here: auto-search with a physical ABS header never finds the bus
    // (2026-12-05 field log: SEARCHING... / UNABLE TO CONNECT on every request).
    { command: "ATSP6", label: "CAN 11-bit / 500 kbaud (ISO 15765-4)", bus: "can" },
    { command: "ATSP7", label: "CAN 29-bit / 500 kbaud (ISO 15765-4)", bus: "can" },
    { command: "ATTP2", label: "try J1850 VPW (SAE J1850)", bus: "j1850" },
    { command: "ATSP2", label: "force J1850 VPW", bus: "j1850" }
  ]);

  // Chassis-capable adapters (OBDLink STN, Vgate iCar, generic ELM that honors
  // ATCAF0 + CRA/flow-control). CAN first for GMT900; J1850 as fallback.
  var CHASSIS_EBCM_PROTOCOLS = Object.freeze([
    // No ATSP0 here: auto-search with a physical ABS header never finds the bus
    // (2026-12-05 field log: SEARCHING... / UNABLE TO CONNECT on every request).
    { command: "ATSP6", label: "CAN 11-bit / 500 kbaud (ISO 15765-4)", bus: "can" },
    { command: "ATSP7", label: "CAN 29-bit / 500 kbaud (ISO 15765-4)", bus: "can" },
    { command: "ATTP2", label: "try J1850 VPW (SAE J1850)", bus: "j1850" },
    { command: "ATSP2", label: "force J1850 VPW", bus: "j1850" }
  ]);

  // CAN auto-format stays ON (ATCAF1) so the adapter adds the ISO-TP length
  // byte. With ATCAF0 the bytes go out exactly as typed: "04" / "03" / "3E00" /
  // "14FFFFFF" became malformed frames (2026-12-05 field log: 7F FF 11 replies and
  // a 30 00 00 flow-control frame from 643 — no clear was ever delivered).
  // GMLAN $A9 / $04 raw frames toggle ATCAF0 locally in gmlanModules.js.
  var CHASSIS_EBCM_SETUP = Object.freeze(["ATH1", "ATAL", "ATCAF1", "ATSTFF"]);
  var FIXD_EBCM_SETUP = Object.freeze(["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF", "ATCAF1"]);

  /**
   * Classify the connected dongle for ABS/EBCM reachability using the BLE
   * adapter catalog when loaded. FIXD/generic are PARTIAL; chassis STN-class
   * is best-effort; proprietary non-ELM tools are unsupported for ATDD AT cmds.
   */
  function classifyAdapter(deviceName, identityText) {
    var catalog = root.ATDDBleAdapters;
    if (catalog && typeof catalog.classify === "function") {
      return catalog.classify(deviceName, identityText);
    }
    var blob = (String(deviceName || "") + " " + String(identityText || "")).toUpperCase();
    if (/OBDLINK|STN[0-9]|VGATE|ICAR\b|VLINKER|LELINK|KIWI|CARISTA|BIAFAO|KONNWEI/.test(blob)) {
      return Object.freeze({
        id: "chassis",
        classId: "chassis",
        label: "chassis-capable (OBDLink / Vgate / STN)",
        absCapable: true,
        ebcmReach: "best-effort"
      });
    }
    if (/\bFIXD\b/.test(blob)) {
      return Object.freeze({
        id: "fixd",
        classId: "fixd",
        label: "FIXD-class (DUMMY DIAGNOSTICS ABS beyond FIXD app)",
        absCapable: "partial",
        ebcmReach: "partial"
      });
    }
    if (/INNOVA[\s-]*3020|3020\s*RS|FIXASSIST|CODEREADER/.test(blob)) {
      return Object.freeze({
        id: "investigate",
        classId: "investigate",
        catalogId: "innova-3020rs",
        driverId: "repair-sol-2",
        supportTier: "restricted",
        verified: false,
        label: "Innova — Repair Sol 2 VCI probe/listen; encrypted reports not decoded",
        absCapable: false,
        ebcmReach: "unsupported"
      });
    }
    if (/BLUEDRIVER|\bCARLY\b|THINKDIAG|THINKCAR|\bAUTEL\b|\bLAUNCH\b|FOXWELL|\bINNOVA\b|TOPDON|MUCAR|\bXTOOL\b/.test(blob)) {
      return Object.freeze({
        id: "proprietary",
        classId: "proprietary",
        driverId: "refuse",
        supportTier: "unsupported",
        verified: false,
        label: "Proprietary BLE tool — not ELM AT; ATDD cannot drive this adapter",
        absCapable: false,
        ebcmReach: "unsupported"
      });
    }
    return Object.freeze({
      id: "generic",
      classId: "generic",
      driverId: "elm-at",
      supportTier: "experimental",
      verified: false,
      label: "generic ELM-class",
      absCapable: "partial",
      ebcmReach: "partial"
    });
  }

  function ebcmProtocolsFor(profile) {
    if (profile && profile.id === "fixd") return FIXD_EBCM_PROTOCOLS;
    return CHASSIS_EBCM_PROTOCOLS;
  }

  function ebcmSetupFor(profile) {
    if (profile && profile.id === "fixd") return FIXD_EBCM_SETUP;
    return CHASSIS_EBCM_SETUP;
  }

  function isJ1850Node(node) {
    return !!(node && (node.bus === "j1850" || /^6C[0-9A-F]{4}$/i.test(String(node.request || ""))));
  }

  function protocolBus(protocol) {
    if (protocol && protocol.bus) return protocol.bus;
    var cmd = String((protocol && protocol.command) || "").toUpperCase();
    if (cmd === "ATSP2" || cmd === "ATTP2") return "j1850";
    return "can";
  }

  /** 11-bit IDs only under ATSP6, 29-bit only under ATSP7 (log: ATSH243 under ATSP7 = NO DATA). */
  function nodeFitsProtocol(node, protocol) {
    var cmd = String((protocol && protocol.command) || "").toUpperCase();
    var len = String((node && node.request) || "").length;
    if (cmd === "ATSP6") return len === 3;
    if (cmd === "ATSP7") return len === 8;
    return true;
  }

  function ebcmNodesFor(protocol, profile) {
    if (protocolBus(protocol) === "j1850") return GM_J1850_NODES;
    return SIERRA_ABS_PROBE_NODES.filter(function (node) {
      return nodeFitsProtocol(node, protocol);
    });
  }

  function ebcmReadsFor(node) {
    if (isJ1850Node(node)) return J1850_MODULE_READS;
    return MODULE_READS_SAFE;
  }

  function ebcmClearCommandsFor(node) {
    if (isJ1850Node(node)) return J1850_CLEAR_COMMANDS;
    // CAN BCM / EBCM: GMW3110 $04 first, then UDS $14 family.
    return GMLAN_CLEAR_COMMANDS;
  }

  function allAbsClearTargets() {
    var seen = {};
    var out = [];
    function add(node) {
      var key = String(node.request || "").toUpperCase();
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(node);
    }
    GM_J1850_NODES.filter(function (node) {
      return node.role !== "bcm";
    }).forEach(add);
    SIERRA_ABS_PROBE_NODES.forEach(add);
    return out;
  }

  function allBcmClearTargets() {
    var seen = {};
    var out = [];
    function add(node) {
      var key = String(node.request || "").toUpperCase();
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(node);
    }
    GM_BCM_NODES.forEach(add);
    GM_J1850_NODES.filter(function (node) {
      return node.role === "bcm";
    }).forEach(add);
    GM_CANDIDATE_NODES.filter(function (node) {
      return node.role === "bcm";
    }).forEach(add);
    return out;
  }

  function allEcmClearTargets() {
    var seen = {};
    var out = [];
    function add(node) {
      var key = String(node.request || "").toUpperCase();
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(node);
    }
    GM_ECM_NODES.forEach(add);
    return out;
  }

  function discoveryNodesForRole(role) {
    var r = String(role || "").toLowerCase();
    if (r === "ecm") return GM_ECM_NODES;
    if (r === "tcm") return GM_TCM_NODES;
    if (r === "bcm") return GM_BCM_NODES;
    if (r === "ebcm" || r === "abs") return SIERRA_ABS_PROBE_NODES;
    return [];
  }

  function discoveryProtocolsForRole(role, profile) {
    var r = String(role || "").toLowerCase();
    if (r === "ebcm" || r === "abs") return ebcmProtocolsFor(profile);
    if (r === "ecm") {
      return Object.freeze([
        { command: "ATSP6", label: "CAN 11-bit / 500 kbaud", bus: "can" },
        { command: "ATSP7", label: "CAN 29-bit / 500 kbaud", bus: "can" },
        { command: "ATSP2", label: "J1850 VPW", bus: "j1850" },
        { command: "ATSP0", label: "adapter auto protocol", bus: "can" }
      ]);
    }
    if (r === "tcm" || r === "bcm") {
      // CAN first: GMT900 TCM/BCM are on high-speed GMLAN; no J1850 pin on the 2008 DLC.
      return Object.freeze([
        { command: "ATSP6", label: "CAN 11-bit / 500 kbaud", bus: "can" },
        { command: "ATSP7", label: "CAN 29-bit / 500 kbaud", bus: "can" },
        { command: "ATSP0", label: "adapter auto protocol", bus: "can" },
        { command: "ATSP2", label: "J1850 VPW", bus: "j1850" }
      ]);
    }
    return Object.freeze([{ command: "ATSP0", label: "adapter auto protocol", bus: "can" }]);
  }

  function isBcmNode(node) {
    if (!node) return false;
    if (node.role === "bcm") return true;
    var key = String(node.request || "").toUpperCase();
    var label = String(node.label || "").toUpperCase();
    return key === "6C40F1" || key === "241" || /\bBCM\b/.test(label);
  }

  function isTcmNode(node) {
    if (!node) return false;
    if (node.role === "tcm") return true;
    var key = String(node.request || "").toUpperCase();
    var label = String(node.label || "").toUpperCase();
    return key === "7E2" || key === "7E1" || key === "6C18F1" || /\bTCM\b|\bTRANS/.test(label);
  }

  function isEbcmNode(node) {
    if (!node) return false;
    if (node.role === "ebcm") return true;
    var key = String(node.request || "").toUpperCase();
    var label = String(node.label || "").toUpperCase();
    return (
      key === "243" ||
      key === "740" ||
      key === "7B0" ||
      key === "6C28F1" ||
      key === "6C29F1" ||
      /^18DA28F1$/i.test(key) ||
      /\bABS\b|\bEBCM\b/.test(label)
    );
  }

  function moduleRoleForNode(node) {
    // An explicit role on the node wins over address heuristics.
    if (node && /^(ecm|tcm|bcm|ebcm)$/.test(String(node.role || ""))) return node.role;
    if (isEcmNode(node)) return "ecm";
    if (isTcmNode(node)) return "tcm";
    if (isBcmNode(node)) return "bcm";
    if (isEbcmNode(node)) return "ebcm";
    return (node && node.role) || "module";
  }

  function restoreHeadersBetweenNodes() {
    return RESTORE_BETWEEN_NODES.slice();
  }

  /**
   * Communication phases — Bluetooth connect / ELM OK is never vehicle success.
   */
  function classifyCommPhase(context) {
    var ctx = context || {};
    var reply = String(ctx.reply || "").toUpperCase();
    var compact = reply.replace(/[^0-9A-F]/g, "");
    if (ctx.adapterConnected && !ctx.commandSent) {
      return Object.freeze({
        phase: "ADAPTER_CONNECTED",
        success: false,
        summary: "Adapter Bluetooth/session connected — not vehicle-module communication."
      });
    }
    if (ctx.commandSent && (ctx.reply == null || !String(ctx.reply).trim())) {
      return Object.freeze({
        phase: "COMM_TIMEOUT",
        success: false,
        summary: "Command transmitted; no reply before timeout."
      });
    }
    if (/\bUNABLE TO CONNECT\b|\bBUS INIT\b|\bCAN ERROR\b|\bSTOPPED\b/.test(reply)) {
      return Object.freeze({
        phase: "VEHICLE_COMM_FAILURE",
        success: false,
        summary: "Bus/init failure — not a module diagnostic success."
      });
    }
    if (/\bNO DATA\b/.test(reply) || reply.trim() === "?") {
      return Object.freeze({
        phase: "UNSUPPORTED_OR_NO_DATA",
        success: false,
        summary: "Unsupported request or no data from target module."
      });
    }
    if (/7F/.test(compact)) {
      return Object.freeze({
        phase: "NEGATIVE_MODULE_RESPONSE",
        success: false,
        summary: "Negative response from module (7F…) — not success."
      });
    }
    // Adapter chatter (OK / STOPPED / NO DATA / echoes) must win over a spoofed
    // moduleResponded flag — never invent an empty DTC list from non-diagnostic text.
    if (typeof isNonDiagnosticAdapterReply === "function" && isNonDiagnosticAdapterReply(reply)) {
      if (/\bOK\b/.test(reply) && !/[0-9A-F]{2}/.test(compact.replace(/OK/g, ""))) {
        return Object.freeze({
          phase: "COMMAND_TRANSMITTED",
          success: false,
          summary: "Adapter acknowledged AT/command (OK) — not ECU diagnostic success."
        });
      }
      if (/\bUNABLE TO CONNECT\b|\bBUS INIT\b|\bCAN ERROR\b|\bSTOPPED\b/.test(reply)) {
        return Object.freeze({
          phase: "VEHICLE_COMM_FAILURE",
          success: false,
          summary: "Bus/init failure — not a module diagnostic success."
        });
      }
      if (/\bNO DATA\b/.test(reply) || reply.trim() === "?" || !reply.trim()) {
        return Object.freeze({
          phase: "UNSUPPORTED_OR_NO_DATA",
          success: false,
          summary: "Unsupported request or no data from target module."
        });
      }
      return Object.freeze({
        phase: "COMMAND_TRANSMITTED",
        success: false,
        summary: "Non-diagnostic adapter reply — not ECU module success."
      });
    }
    if (ctx.expectClear && /54|44/.test(compact)) {
      return Object.freeze({
        phase: "TARGET_MODULE_RESPONDED_CLEAR_ACCEPT",
        success: false,
        accepted: true,
        operationState: "OPERATION_ACCEPTED",
        summary: "Target module clear-accept observed — not independently verified."
      });
    }
    if (ctx.codes && ctx.codes.length) {
      return Object.freeze({
        phase: "DIAGNOSTIC_CODES_RETRIEVED",
        success: true,
        summary: "Diagnostic codes retrieved from attributed module reply."
      });
    }
    if (ctx.moduleResponded && ctx.codes && ctx.codes.length === 0) {
      return Object.freeze({
        phase: "NO_DIAGNOSTIC_CODES_PRESENT",
        success: true,
        summary: "Module responded with an empty DTC list (not a fabricated clear)."
      });
    }
    if (ctx.moduleResponded) {
      return Object.freeze({
        phase: "TARGET_MODULE_RESPONDED",
        success: true,
        summary: "Target module responded — inspect payload before claiming codes/clear."
      });
    }
    if (/\bOK\b/.test(reply) && !/[0-9A-F]{2}/.test(compact.replace(/OK/g, ""))) {
      return Object.freeze({
        phase: "COMMAND_TRANSMITTED",
        success: false,
        summary: "Adapter acknowledged AT/command (OK) — not ECU diagnostic success."
      });
    }
    return Object.freeze({
      phase: "UNVERIFIED_RESULT",
      success: false,
      summary: "Unverified result — do not report vehicle success."
    });
  }

  function isEcmNode(node) {
    if (!node) return false;
    if (node.role === "ecm") return true;
    var key = String(node.request || "").toUpperCase();
    var label = String(node.label || "").toUpperCase();
    return key === "7E0" || key === "6C10F1" || /\bECM\b|\bPCM\b/.test(label);
  }

  function caseLearnProtocols() {
    return Object.freeze([
      { command: "ATTP2", label: "try J1850 VPW for CASE learn", bus: "j1850" },
      { command: "ATSP2", label: "force J1850 VPW for CASE learn", bus: "j1850" },
      { command: "ATSP6", label: "CAN 11-bit for ECM Mode 04 assist", bus: "can" }
    ]);
  }

  function caseLearnSetup() {
    return Object.freeze(["ATD", "ATAL", "ATS1", "ATH1", "ATSTFF"]);
  }

  // Wall-clock caps so silent FIXD/ELM nodes cannot look like an infinite scan.
  var ABS_PROBE_BUDGET_MS = 60000;
  var ABS_CLEAR_BUDGET_MS = 90000;
  var ABS_SILENT_NODE_LIMIT = 3;

  function postClearBrakeLampHint() {
    return (
      "After ABS / traction clear accept: key off, remove key, open/close the driver door, wait 60s, " +
      "then key on and drive above 10 mph so the EBCM self-test can drop brake, ABS, Stabilitrak, " +
      "and Traction Control Off warnings. TPMS (tire pressure) is not cleared by this scanner — " +
      "inflate / relearn per the service manual. A red BRAKE lamp can also stay on for fluid or " +
      "parking-brake faults even when ABS clear accepts."
    );
  }

  // Guided lamp / Stabilitrak recovery for GMT900 Sierra after Clear ABS accept.
  // Clearing memory alone does not finish the EBCM lamp self-test.
  var STABILITRAK_LAMP_WAIT_MS = 60000;

  function stabilitrakLampResetSteps() {
    return Object.freeze([
      "Confirm Clear ABS / EBCM already logged clear-accept (54). If the log only shows NO DATA, lamps will stay on — Probe ABS / EBCM, then Clear again (or use a chassis-capable adapter).",
      "Key OFF and remove the key (or press Start/Stop to Off).",
      "Open the driver door, close it, then wait a full 60 seconds so EBCM retained power dies.",
      "Key ON, start the engine, then drive above about 10 mph in a straight line so the EBCM self-test can finish.",
      "Watch ABS, red BRAKE, Stabilitrak, and Traction Control Off. If only red BRAKE stays on, check brake fluid and the parking-brake release — that is not an ABS clear miss.",
      "If lamps return with codes, Probe ABS / EBCM again. A repeating C-code is a real fault (sensor / harness / U0121), not a stuck telltale."
    ]);
  }

  function stabilitrakOffHint() {
    return (
      "On the 2008 GMC Sierra SLT, intentional Traction Control Off uses the dash Stabilitrak / Traction button " +
      "(momentary). Press it once; Traction Off should light. Press again to re-enable. " +
      "DUMMY DIAGNOSTICS does not invent an unverified Mode AE bus write to force Off — that stays UNVERIFIED without a live capture."
    );
  }

  function stabilitrakOnHint() {
    return (
      "To turn Stabilitrak / Traction back ON: if you only pressed the dash Off button, press that same dash button again. " +
      "If ABS / BRAKE / Stabilitrak / Traction Control Off stayed lit after Clear ABS, finish the key-off / door / 60s / >10 mph lamp reset " +
      "(use StabiliTrak / Traction → Lamps still on). Clear alone does not drop those telltales."
    );
  }

  // Explicit TestFlight path: clear DIC / dash messages + ABS without waiting for DIY repair complete.
  function dicDashClearHint() {
    return (
      "Clear DIC / dash + ABS is allowed even when the DIY repair is not finished. " +
      "It clears BCM message-center / body codes, then ABS / EBCM so Stabilitrak and Traction Control can turn back on after the lamp reset. " +
      "Codes and lamps can return on the next drive until the fault is fixed — clearing is not the repair."
    );
  }

  /**
   * Adapter chatter that must never count as a module diagnostic response.
   * Includes NO DATA / STOPPED / CAN ERROR / OK / ?, SEARCHING, and bare AT echoes.
   */
  function isNonDiagnosticAdapterReply(reply) {
    var text = String(reply || "")
      .toUpperCase()
      .replace(/>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) return true;
    if (text === "?" || text === "OK" || /^OK( OK)*$/.test(text)) return true;
    if (/^SEARCHING/.test(text)) return true;
    if (/^(AT[A-Z0-9]+)$/.test(text.replace(/\s+/g, ""))) return true;
    if (
      /\bNO DATA\b|\bSTOPPED\b|\bCAN ERROR\b|\bBUS INIT\b|\bUNABLE TO CONNECT\b|\bBUFFER FULL\b/.test(
        text
      )
    ) {
      return true;
    }
    // Lone ERROR (not embedded in a hex frame line).
    if (/^ERROR$/.test(text) || /^ERROR /.test(text)) return true;
    return false;
  }

  function replyHasNegativeResponse(raw) {
    return parseElmReply(raw).some(function (message) {
      if (message.kind !== "data") return false;
      var interpreted = interpretPayload(message.bytes);
      return !!(interpreted && interpreted.type === "negative");
    });
  }

  /** Positive Mode 03/07/0A or service $19 DTC-list payload (empty list still counts). */
  function replyHasPositiveDtcList(raw) {
    return parseElmReply(raw).some(function (message) {
      if (message.kind !== "data") return false;
      var bytes = message.bytes || [];
      if (!bytes.length || bytes[0] === 0x7f) return false;
      return bytes[0] === 0x43 || bytes[0] === 0x47 || bytes[0] === 0x4a || bytes[0] === 0x59;
    });
  }

  /**
   * Post-clear re-read is valid only when the intended module returns a complete
   * positive DTC-list response. NO DATA / STOPPED / CAN ERROR / OK / echoes /
   * negatives / malformed frames never qualify.
   */
  function isValidPostClearModuleRead(reply) {
    if (isNonDiagnosticAdapterReply(reply)) return false;
    if (replyHasNegativeResponse(reply)) return false;
    return replyHasPositiveDtcList(reply);
  }

  function isSilentBusReply(reply) {
    var text = String(reply || "").toUpperCase().trim();
    if (!text) return true;
    if (isNonDiagnosticAdapterReply(reply)) return true;
    if (replyHasPositiveDtcList(reply)) return false;
    if (replyHasNegativeResponse(reply)) return false;
    if (replyHasVehicleData(reply)) return false;
    if (typeof replyLooksLikeAbs === "function" && replyLooksLikeAbs(reply)) return false;
    return /\bNO DATA\b|\bUNABLE TO CONNECT\b|\bCAN ERROR\b|\bBUS INIT\b|\bSTOPPED\b|\?/.test(text);
  }

  function budgetExceeded(deadlineMs) {
    return Date.now() >= Number(deadlineMs || 0);
  }

  function absBudgetMessage(kind) {
    var label = kind === "clear" ? "Clear ABS / EBCM" : "Probe ABS / EBCM";
    var seconds = Math.round((kind === "clear" ? ABS_CLEAR_BUDGET_MS : ABS_PROBE_BUDGET_MS) / 1000);
    return (
      label +
      " stopped after " +
      seconds +
      "s with no module accept. Brake / ABS / Stabilitrak / Traction Control Off stay on until " +
      "EBCM returns a clear-accept (54). TPMS is not cleared here."
    );
  }

  function postCamCrankRelearnHint() {
    return (
      "Cam / crank relearn: keep sending the CASE enable while the engine is warm, brakes held, " +
      "then a smooth pull to about 4000 rpm until fuel cut / decel, release immediately, key off 30s+, " +
      "then Clear ECM and re-read. If P0315 stays, the PCM rejected the learn (cold engine, low battery, " +
      "or this adapter could not keep Mode AE alive)."
    );
  }

  function absNoAnswerMessage(profile) {
    if (profile && profile.id === "fixd") {
      return (
        "DUMMY DIAGNOSTICS tried J1850 VPW (6C28/29/40 F1) and CAN EBCM on this FIXD adapter — beyond the FIXD app — with no ABS answer."
      );
    }
    return "No ABS answer under J1850 VPW + CAN EBCM protocols.";
  }

  /**
   * Classify chassis diagnostic outcomes so UI/logs never treat adapter silence
   * or active faults as a successful vehicle reset.
   * Classes: CLEAR_ACCEPT_VERIFIED | CLEAR_ACCEPT_SEEN | ACTIVE_VEHICLE_FAULT |
   * CLEAR_NOT_ACCEPTED | ADAPTER_LIMITATION | VEHICLE_COMM_FAILURE | INCONCLUSIVE
   *
   * success=true requires postClearVerified (attributed accept + zero-code re-read).
   * Bare clear-accept alone is CLEAR_ACCEPT_SEEN / success=false.
   */
  function classifyDiagnosticFailure(context) {
    var ctx = context || {};
    var profile = ctx.profile || {};
    var profileId = String(profile.id || "generic");
    var replies = (ctx.replies || []).map(function (r) {
      return String(r || "").toUpperCase();
    });
    var joined = replies.join("\n");
    var accepted = ctx.clearAccepted === true;
    var postClearVerified = ctx.postClearVerified === true;
    var blockers =
      typeof blockingChassisCodes === "function"
        ? blockingChassisCodes(ctx.chassisCodesAfter || [])
        : (ctx.chassisCodesAfter || []).filter(function (c) {
            return /^C|^U0121$/i.test(String(c || ""));
          });
    var hasNoData = /\bNO DATA\b/.test(joined);
    var hasBusFail = /\bUNABLE TO CONNECT\b|\bCAN ERROR\b|\bBUS INIT\b|\bSTOPPED\b/.test(joined);
    var hasQuestion = /(^|\n)\s*\?\s*($|\n)/.test(joined) || /(^|\n)\s*\?\s*$/.test(joined);
    var emptyAll = !joined.replace(/\s+/g, "");

    if (accepted && blockers.length) {
      return Object.freeze({
        classId: "ACTIVE_VEHICLE_FAULT",
        success: false,
        falseSuccessForbidden: true,
        summary:
          "EBCM returned clear-accept (54), but blocking chassis codes remain (" +
          blockers.join(", ") +
          "). This is a vehicle fault condition — not an adapter miss and not a clean reset success.",
        ownerAction:
          "Repair the active chassis fault (often wheel-speed harness / tone ring / connector / U0121 link), then Probe ABS and reset again. Do not treat lamps as cleared."
      });
    }

    if (accepted && postClearVerified) {
      return Object.freeze({
        classId: "CLEAR_ACCEPT_VERIFIED",
        success: true,
        falseSuccessForbidden: true,
        summary:
          "EBCM clear verified (accept + zero-code re-read). This is clear success only — not a lamp-off claim. Finish key-off → door → 60s → drive >10 mph.",
        ownerAction:
          "Complete the EBCM lamp self-test. If lamps return with codes, classify as ACTIVE_VEHICLE_FAULT after Probe ABS."
      });
    }

    if (accepted) {
      return Object.freeze({
        classId: "CLEAR_ACCEPT_SEEN",
        success: false,
        falseSuccessForbidden: true,
        summary:
          "EBCM returned clear-accept (54), but post-clear module re-read did not verify zero codes. Not reporting reset success.",
        ownerAction:
          "Probe ABS / EBCM, export the diagnostic report, and retry only after an attributed zero-code re-read. Silence / NO DATA is not success."
      });
    }

    if (blockers.length && (hasNoData || emptyAll || hasQuestion)) {
      return Object.freeze({
        classId: "ACTIVE_VEHICLE_FAULT",
        success: false,
        falseSuccessForbidden: true,
        summary:
          "Chassis codes are present (" +
          blockers.join(", ") +
          ") and no clear-accept was recorded. Treat remaining lamps as active vehicle faults until Probe/Clear proves otherwise.",
        ownerAction:
          "Fix active C/U chassis codes first. Adapter reach is secondary until codes are understood."
      });
    }

    if (hasBusFail || (emptyAll && ctx.attemptedClear)) {
      return Object.freeze({
        classId: "VEHICLE_COMM_FAILURE",
        success: false,
        falseSuccessForbidden: true,
        summary:
          "Bus/init/connect failure or empty replies during chassis clear — vehicle communication did not complete. Not a successful reset.",
        ownerAction:
          "Check DLC power/ground, key ON, battery voltage, and that another tool is not holding the bus (including Maestro OBD2 Always Enabled if installed)."
      });
    }

    if (hasNoData || hasQuestion) {
      var fixd = profileId === "fixd" || profileId === "generic";
      return Object.freeze({
        classId: fixd ? "ADAPTER_LIMITATION" : "VEHICLE_COMM_FAILURE",
        success: false,
        falseSuccessForbidden: true,
        summary: fixd
          ? "NO DATA / ? on EBCM clear with a FIXD/generic adapter — likely adapter reach limitation (PARTIAL EBCM), not proof the truck accepted a reset."
          : "NO DATA / ? on EBCM clear with a chassis-class adapter — treat as vehicle/module communication miss until a second pass confirms.",
        ownerAction: fixd
          ? "Open Adapter reach: runtime reconfigure (already tried), FIXD capture-teach, or switch to OBDLink/Vgate/STN. Never report success without 54."
          : "Retry Probe ABS / Clear with battery charged. If still silent, inspect EBCM power/grounds and bus integrity."
      });
    }

    return Object.freeze({
      classId: "INCONCLUSIVE",
      success: false,
      falseSuccessForbidden: true,
      summary:
        "Chassis outcome inconclusive — no clear-accept (54). Reporting FAILURE (not success).",
      ownerAction: "Export the diagnostic report and retry Probe ABS before any further clear."
    });
  }

  function assertNoFalseSuccess(classification) {
    var c = classification || classifyDiagnosticFailure({});
    if (c.success === true && c.classId !== "CLEAR_ACCEPT_VERIFIED") {
      return Object.freeze({
        classId: "INCONCLUSIVE",
        success: false,
        falseSuccessForbidden: true,
        summary:
          "Blocked false success — only CLEAR_ACCEPT_VERIFIED (accept + verified re-read) may report ok=true.",
        ownerAction: c.ownerAction || "Re-run Probe ABS / Clear and require accept 54 plus zero-code re-read."
      });
    }
    if (c.classId === "CLEAR_ACCEPT_SEEN") {
      return Object.freeze(Object.assign({}, c, { success: false, falseSuccessForbidden: true }));
    }
    if (c.success !== true) {
      return Object.freeze(Object.assign({}, c, { success: false, falseSuccessForbidden: true }));
    }
    return c;
  }

  // Chassis aid families share EBCM memory. Success requires clear-accept (54),
  // not Mode 04 emissions clear. Lamps still need the power-down self-test.
  var CHASSIS_RESET_KINDS = Object.freeze(["abs", "traction", "stabilitrak"]);

  function chassisResetLabel(kind) {
    if (kind === "traction") return "Traction control reset";
    if (kind === "stabilitrak") return "StabiliTrak reset";
    return "ABS reset";
  }

  function chassisResetExplain(kind) {
    var shared =
      "On the 2008 Sierra, ABS, Traction Control, and StabiliTrak lamps are EBCM-driven. " +
      "Clear must hit EBCM over J1850 (6C28/29 F1) or CAN (243/UDS) and return service-14 accept (54). " +
      "Generic Mode 04 engine-code clear does not reset these aids.";
    if (kind === "traction") {
      return (
        shared +
        " Intentional Traction Off (dash button) is separate from a stuck Traction Control Off lamp after a fault — the stuck lamp needs EBCM clear-accept plus the key-off / door / 60s / >10 mph self-test."
      );
    }
    if (kind === "stabilitrak") {
      return (
        shared +
        " Service Stabilitrak / Stabilitrak Off after ABS faults needs the same EBCM clear + lamp self-test. DUMMY DIAGNOSTICS does not send an unverified Mode AE force-enable."
      );
    }
    return (
      shared +
      " Wheel-speed / pump / yaw codes that remain after clear will turn the lamps back on — fix the fault, then clear again."
    );
  }

  function chassisResetFailureActions(kind, context) {
    var ctx = context || {};
    var actions = [
      "Confirm the log shows clear-accept (54) on an EBCM node. NO DATA / ? means the clear did not succeed — do not treat lamps as reset.",
      "Probe ABS / EBCM and note every C-code / U0121. Active wheel-speed, pump, yaw, or lost-communication faults prevent a lasting lamp reset.",
      "Charge the battery above ~12.4 V key-off. Weak batteries drop EBCM and fake chassis codes.",
      "Key OFF, remove key, open/close driver door, wait a full 60 seconds, then drive above ~10 mph to finish the EBCM self-test (GM PI for lights-on / no-DTC after clear).",
      "If only red BRAKE stays on, check fluid level and parking-brake release — that is not an ABS clear miss.",
      "TPMS is separate — use TPMS relearn, not ABS clear."
    ];
    if (ctx.noAccept) {
      actions.unshift(
        "This adapter got no EBCM accept. Retry Probe ABS / Clear. FIXD cannot be reflashed — open Adapter reach for: (1) runtime AT reconfigure (already tried), (2) teach FIXD ABS dialect from an official-app capture, (3) switch to OBDLink / Vgate / STN."
      );
    }
    if (ctx.activeChassis && ctx.activeChassis.length) {
      actions.unshift(
        "Active chassis codes still present: " +
          ctx.activeChassis.join(", ") +
          ". Repair those first (often wheel-speed harness / tone ring / wet EBCM connector), then reset again."
      );
    }
    if (kind === "traction" || kind === "stabilitrak") {
      actions.push(
        "If you only meant to cancel intentional Traction Off, press the dash Stabilitrak / Traction button once — do not keep clearing EBCM for that case."
      );
    }
    return Object.freeze(actions);
  }

  // Honest sensor capability: do not invent manufacturer wheel-speed PIDs.
  function chassisSensorCapability(profile) {
    return Object.freeze({
      vehicleSpeedPid010D: true,
      individualWheelSpeedPids: false,
      steeringAngleSensorLive: false,
      steeringAngleCalibrationWrite: false,
      notes: Object.freeze([
        "Mode 01 PID 0D reports vehicle speed when the PCM answers — not per-corner wheel speed.",
        "Safety-critical writes require a verified 0 km/h (PID 0D) and 0 rpm (PID 0C). A missing reply blocks the write; it is not treated as parked.",
        "Per-corner wheel-speed and steering-angle live data need OEM EBCM/SAS PIDs. Not verified on FIXD / generic ELM for this truck — marked unsupported, not fabricated.",
        "Steering angle sensor centering on GMT900 is a Tech2/OEM procedure after alignment or SAS replacement. DUMMY DIAGNOSTICS will not send unverified SAS calibrate writes.",
        profile && profile.id === "fixd"
          ? "FIXD: ABS/EBCM clear path is ATDD J1850+CAN beyond the FIXD app; TPMS program and SAS cal remain unsupported."
          : "Use chassis-capable adapters for best EBCM reach; still no fabricated SAS/TPMS program claims."
      ])
    });
  }

  function scannerCapabilityMatrix(profile) {
    var catalog = root.ATDDBleAdapters;
    if (catalog && typeof catalog.capabilityMatrix === "function") {
      return catalog.capabilityMatrix(profile || classifyAdapter("", ""));
    }
    var id = (profile && profile.id) || "generic";
    return Object.freeze({
      profileId: id,
      emissionsReadClear: id !== "proprietary" && id !== "investigate",
      ebcmProbeClear: id === "chassis" || id === "fixd" || id === "generic",
      ebcmClaim:
        id === "fixd"
          ? "PARTIAL — ATDD J1850+CAN beyond FIXD app; field accept not guaranteed on every truck"
          : id === "chassis"
            ? "BEST EFFORT — STN/OBDLink-class preferred for chassis"
            : id === "proprietary"
              ? "UNSUPPORTED — proprietary BLE app protocol (not ELM AT)"
              : id === "investigate"
                ? "RESTRICTED — Bluetooth discovery log only. No diagnostic command is sent. Not verified."
                : "BEST EFFORT — generic ELM; verify 54 accept before trusting a reset",
      tpmsRelearnGuide: true,
      tpmsSensorProgramming: false,
      steeringAngleCalibration: false,
      firmwareReflash: false,
      unsupported: Object.freeze([
        "FIXD / app-locked dongle firmware reflash (no public bootloader)",
        "TPMS new-sensor ID programming over ELM327/FIXD",
        "Steering angle sensor calibration write (OEM tool)",
        "Invented per-wheel speed PIDs without OEM documentation",
        "Unverified Mode AE Stabilitrak force-enable"
      ])
    });
  }

  function uiFeaturesForScanner(profile, options) {
    var opts = options || {};
    var catalog = root.ATDDBleAdapters;
    if (catalog && typeof catalog.uiFeatures === "function") {
      return catalog.uiFeatures(profile || classifyAdapter("", ""), opts);
    }
    var matrix = scannerCapabilityMatrix(profile);
    var writes = !!opts.writesAllowed;
    var ready = !!opts.vehicleIdentified;
    var scannerUi = {
      readCodes: matrix.emissionsReadClear !== false,
      probeAbs: !!matrix.ebcmProbeClear && ready,
      clearEcm: writes && matrix.emissionsReadClear !== false,
      clearBcm: writes && ready && (profile && profile.id === "chassis" || profile && profile.id === "fixd"),
      clearEbcm: writes && ready && !!matrix.ebcmProbeClear,
      clearDicDash: writes && ready && (profile && (profile.id === "chassis" || profile.id === "fixd")),
      resetAbs: writes && ready && !!matrix.ebcmProbeClear,
      resetTraction: writes && ready && !!matrix.ebcmProbeClear,
      resetStabilitrak: writes && ready && !!matrix.ebcmProbeClear,
      tpmsGuide: matrix.tpmsRelearnGuide !== false,
      caseRelearn: !!opts.caseRelearnAllowed,
      elmAt: !(profile && profile.id === "proprietary"),
      adapterReach: true,
      stabilitrakPanel: !!matrix.ebcmProbeClear,
      manufacturerSpecific: !!(profile && (profile.id === "chassis" || profile.id === "fixd"))
    };
    var vehCaps = root.ATDDVehicleCapabilities;
    if (vehCaps && typeof vehCaps.andFeatures === "function") {
      var vehicleFeat =
        opts.vehicleFeatures ||
        (opts.vehicle ? vehCaps.featuresForVehicle(opts.vehicle) : null);
      if (vehicleFeat) return vehCaps.andFeatures(scannerUi, vehicleFeat);
    }
    return Object.freeze(scannerUi);
  }

  // VIN year digit (position 10) — SAE J273 codes used on North American VINs.
  var VIN_YEAR_CODES = Object.freeze({
    A: 2010, B: 2011, C: 2012, D: 2013, E: 2014, F: 2015, G: 2016, H: 2017,
    J: 2018, K: 2019, L: 2020, M: 2021, N: 2022, P: 2023, R: 2024, S: 2025,
    T: 2026, V: 2027, W: 2028, X: 1999, Y: 2000,
    "1": 2001, "2": 2002, "3": 2003, "4": 2004, "5": 2005, "6": 2006, "7": 2007,
    "8": 2008, "9": 2009
  });

  // Common WMI → make (US/CA/MX + major imports). Incomplete by design — unknown
  // WMI returns make=null rather than inventing a brand.
  var VIN_WMI_MAKE = Object.freeze({
    "1G1": "Chevrolet", "1G2": "Pontiac", "1G3": "Oldsmobile", "1G4": "Buick",
    "1G6": "Cadillac", "1G8": "Saturn", "1GC": "Chevrolet", "1GT": "GMC",
    "1GK": "GMC", "1GN": "Chevrolet", "1GB": "Chevrolet", "1GD": "GMC",
    "1C3": "Chrysler", "1C4": "Chrysler", "1C6": "Ram", "1D3": "Dodge",
    "1D4": "Dodge", "1D7": "Dodge", "1D8": "Dodge", "1FA": "Ford", "1FB": "Ford",
    "1FC": "Ford", "1FD": "Ford", "1FM": "Ford", "1FT": "Ford", "1FU": "Freightliner",
    "1FV": "Freightliner", "1HG": "Honda", "1J4": "Jeep", "1J8": "Jeep",
    "1L1": "Lincoln", "1LN": "Lincoln", "1M1": "Mack", "1M2": "Mack",
    "1N4": "Nissan", "1N6": "Nissan", "1VW": "Volkswagen", "1YV": "Mazda",
    "2C3": "Chrysler", "2C4": "Chrysler", "2D4": "Dodge", "2G1": "Chevrolet",
    "2G2": "Pontiac", "2G4": "Buick", "2GC": "Chevrolet", "2GT": "GMC",
    "2HG": "Honda", "2HK": "Honda", "2HM": "Hyundai", "2T1": "Toyota",
    "2T2": "Lexus", "2T3": "Toyota", "3C4": "Chrysler", "3C6": "Ram",
    "3D4": "Dodge", "3D7": "Dodge", "3FA": "Ford", "3FE": "Ford", "3FR": "Ford",
    "3GT": "GMC", "3GC": "Chevrolet", "3GN": "Chevrolet", "3N1": "Nissan",
    "3VW": "Volkswagen", "4T1": "Toyota", "4T3": "Toyota", "4T4": "Toyota",
    "5J6": "Honda", "5J8": "Acura", "5L1": "Lincoln", "5LD": "Lincoln",
    "5N1": "Nissan", "5NP": "Hyundai", "5TB": "Toyota", "5TD": "Toyota",
    "5TF": "Toyota", "5UX": "BMW", "5YJ": "Tesla", "5YM": "BMW",
    "JHM": "Honda", "JH4": "Acura", "JF1": "Subaru", "JF2": "Subaru",
    "JM1": "Mazda", "JM3": "Mazda", "JN1": "Nissan", "JN8": "Nissan",
    "JT2": "Toyota", "JT3": "Toyota", "JT6": "Lexus", "JT8": "Lexus",
    "JTD": "Toyota", "JTE": "Toyota", "JTH": "Lexus", "JTJ": "Lexus",
    "JTK": "Scion", "JTL": "Scion", "JTM": "Toyota", "JTN": "Toyota",
    "KL1": "Chevrolet", "KL4": "Buick", "KL7": "Saturn", "KL8": "Chevrolet",
    "KMH": "Hyundai", "KM8": "Hyundai", "KNA": "Kia", "KND": "Kia",
    "KNM": "Nissan", "SAL": "Land Rover", "SAJ": "Jaguar", "SAR": "Rover",
    "TRU": "Audi", "WAU": "Audi", "WA1": "Audi", "WBA": "BMW", "WBS": "BMW",
    "WBY": "BMW", "WDA": "Mercedes-Benz", "WDB": "Mercedes-Benz", "WDC": "Mercedes-Benz",
    "WDD": "Mercedes-Benz", "WDF": "Mercedes-Benz", "WMW": "Mini", "WVW": "Volkswagen",
    "WV1": "Volkswagen", "WV2": "Volkswagen", "WVG": "Volkswagen", "YV1": "Volvo",
    "YV4": "Volvo", "ZAM": "Maserati", "ZFA": "Fiat", "ZFF": "Ferrari"
  });

  function decodeVinBasics(vinRaw) {
    var vin = asVin(vinRaw);
    if (!vin) {
      return Object.freeze({
        ok: false,
        vin: null,
        year: null,
        make: null,
        wmi: null,
        summary: "No valid 17-character VIN decoded."
      });
    }
    var wmi = vin.slice(0, 3);
    var year = VIN_YEAR_CODES[vin.charAt(9)] || null;
    var make = VIN_WMI_MAKE[wmi] || null;
    return Object.freeze({
      ok: true,
      vin: vin,
      year: year,
      make: make,
      wmi: wmi,
      summary:
        (year ? String(year) + " " : "") +
        (make || "Unknown make") +
        " (VIN " + vin + ")"
    });
  }

  /**
   * Build a session vehicle from VIN + optional VehicleCatalog match.
   * Never invents a VIN. Catalog miss still returns VIN basics with ymm confidence.
   */
  function identifyVehicleFromVin(vinRaw, catalogApi) {
    var decoded = decodeVinBasics(vinRaw);
    if (!decoded.ok) {
      return Object.freeze(Object.assign({}, UNKNOWN_VEHICLE, {
        source: "vin-failed",
        confidence: "none"
      }));
    }
    var match = null;
    if (catalogApi && typeof catalogApi.matchFromVinBasics === "function") {
      match = catalogApi.matchFromVinBasics(decoded);
    } else if (catalogApi && typeof catalogApi.search === "function" && decoded.make && decoded.year) {
      var hits = catalogApi.search({
        type: "car_truck",
        make: decoded.make,
        year: decoded.year
      });
      match = hits && hits.length ? hits[0] : null;
    }
    if (match) {
      var label =
        (typeof catalogApi.entryLabel === "function" && catalogApi.entryLabel(match)) ||
        [match.make, match.model, match.year_text || match.year].filter(Boolean).join(" ");
      return Object.freeze({
        year: match.year || decoded.year,
        make: match.make || decoded.make,
        model: match.model || null,
        trim: null,
        fuel: null,
        platform: null,
        vin: decoded.vin,
        catalogId: match.id || null,
        label: label || decoded.summary,
        source: "vin+catalog",
        confidence: match.model ? "ymm" : "make-year",
        addressingPolicy: "identify-before-module-writes",
        display_name: match.display_name || label,
        category: match.category || "Car/Truck"
      });
    }
    return Object.freeze({
      year: decoded.year,
      make: decoded.make,
      model: null,
      trim: null,
      fuel: null,
      platform: null,
      vin: decoded.vin,
      catalogId: null,
      label: decoded.summary,
      source: "vin",
      confidence: decoded.make && decoded.year ? "make-year" : "vin-only",
      addressingPolicy: "identify-before-module-writes"
    });
  }

  function vehicleIsIdentified(vehicle) {
    if (!vehicle) return false;
    if (vehicle.confidence === "none" || vehicle.source === "unidentified") return false;
    if (vehicle.vin && String(vehicle.vin).length === 17) return true;
    if (vehicle.catalogId) return true;
    if (vehicle.make && vehicle.year && vehicle.model) return true;
    return false;
  }

  /**
   * Honest paths to improve EBCM reach. "Reprogram the adapter" is not available
   * for FIXD; STN firmware updates apply only to OBDLink-class hardware.
   */
  function adapterReachPaths(profile) {
    var id = (profile && profile.id) || "generic";
    return Object.freeze({
      title: "Make the adapter reach ABS / EBCM",
      summary:
        id === "fixd"
          ? "FIXD cannot be user-reflashed. DUMMY DIAGNOSTICS already reconfigures it with ELM AT + J1850/CAN EBCM headers beyond the FIXD app. If EBCM still returns NO DATA, teach the app the official FIXD ABS dialect from a capture, or use a chassis-capable adapter."
          : id === "chassis"
            ? "This looks like an OBDLink / Vgate / STN-class adapter. Keep manufacturer firmware current with the vendor updater (STN bootloader). DUMMY DIAGNOSTICS reconfigures protocol at runtime — it does not flash firmware."
            : "Generic ELM clones vary. DUMMY DIAGNOSTICS reconfigures protocol at runtime. Firmware reflash is vendor-specific and often unavailable on clones.",
      paths: Object.freeze([
        Object.freeze({
          id: "runtime-reconfig",
          available: true,
          label: "Runtime reconfigure (already in Reset / Probe / Clear)",
          detail:
            "AT protocol force (ATSP2/6/7), headers (ATSH / ATCRA), J1850 6C28/29 F1 and CAN 243 (EBCM) / 241 (BCM). This is configuration, not a firmware rewrite."
        }),
        Object.freeze({
          id: "fixd-capture-teach",
          available: id === "fixd" || id === "generic",
          label: "Teach FIXD proprietary ABS dialect from a capture",
          detail:
            "Record the official FIXD app clearing ABS on this Sierra (nRF Connect / HCI snoop). Drop the export in atdd/fixd-capture/inbox/ and run analyze-capture.mjs. When absWrites are decoded, DUMMY DIAGNOSTICS can replay that dialect — still not a dongle firmware flash."
        }),
        Object.freeze({
          id: "chassis-adapter",
          available: true,
          label: "Use a chassis-capable adapter (OBDLink MX+/CX, Vgate/STN)",
          detail:
            "Best EBCM reach on GMT900 without OEM tools. Prefer this when FIXD keeps returning NO DATA after clear-accept is required."
        }),
        Object.freeze({
          id: "stn-firmware",
          available: id === "chassis",
          label: "Vendor STN firmware update (OBDLink only)",
          detail:
            "OBD Solutions STN Firmware Updater can update OBDLink devices. It will not reflash FIXD or most ELM clones. Do this on a computer with the vendor tool — not inside DUMMY DIAGNOSTICS."
        }),
        Object.freeze({
          id: "fixd-firmware-reflash",
          available: false,
          label: "Reflash FIXD firmware",
          detail:
            "Not supported. FIXD is an app-locked dongle without a public bootloader or licensed flash image for third-party tools."
        })
      ])
    });
  }

  function blockingChassisCodes(codes) {
    var list = (codes || []).map(function (c) {
      return String(c || "").toUpperCase();
    });
    var blockers = [
      "C0035",
      "C0040",
      "C0045",
      "C0050",
      "C0031",
      "C0034",
      "C0110",
      "C0121",
      "C0131",
      "C0161",
      "C0186",
      "C0196",
      "C0200",
      "C0201",
      "C0245",
      "C0265",
      "U0121"
    ];
    return blockers.filter(function (code) {
      return list.indexOf(code) !== -1;
    });
  }

  // ABS/chassis candidates first so a slow FIXD-class adapter still reaches them
  // before a long silent powertrain/29-bit sweep.
  function allProbeNodes() {
    var seen = {};
    var out = [];
    function add(node) {
      var key = String(node.request || "").toUpperCase();
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(node);
    }
    GM_CANDIDATE_NODES.forEach(add);
    EXTRA_NODES.filter(function (node) {
      return node.request === "740" || node.request === "7B0" || /^18DA[1234]0F1$/i.test(node.request);
    }).forEach(add);
    PHYSICAL_NODES.forEach(add);
    EXTRA_NODES.forEach(add);
    return out;
  }

  var MODULE_READS = Object.freeze([
    { command: "03", timeoutMs: 4000, label: "stored codes" },
    { command: "07", timeoutMs: 4000, label: "pending codes" },
    { command: "0A", timeoutMs: 4000, label: "permanent codes" },
    { command: "1902FF", timeoutMs: 4000, label: "module codes" }
  ]);

  // FIXD-safe module reads: no UDS 1902FF / 1003. Extended session upset some trucks.
  var MODULE_READS_SAFE = Object.freeze([
    { command: "03", timeoutMs: 2500, label: "stored codes" },
    { command: "07", timeoutMs: 2500, label: "pending codes" }
  ]);
  var MODULE_DISCOVERY_READS = Object.freeze([
    { command: "03", timeoutMs: 2500, label: "stored codes" },
    { command: "07", timeoutMs: 2500, label: "pending codes" },
    { command: "0A", timeoutMs: 2500, label: "permanent codes" },
    { command: "090A", timeoutMs: 2500, label: "module name" }
  ]);

  // ATCAF1 must be restored after any GMLAN ATCAF0 path. Without it, Mode 03/07
  // go out missing the ISO-TP length byte (field log: 7F FF 11) and "scan" looks dead.
  // Default tip ends with ATSP6 (HS-GMLAN/CAN). Prefer restoreHeaderCommands(atdp)
  // so older J1850/ISO vehicles re-pin their negotiated bus instead of always CAN.
  // ATZ stays in prepare/reset only (too heavy between nodes).
  var RESTORE_HEADER = Object.freeze(["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", "ATSP6"]);
  var CLEAR_EMISSIONS = "04";
  var CLEAR_MODULE = "14FFFFFF";
  var EXTENDED_SESSION = "1003";
  var DEFAULT_SESSION = "1001";

  /**
   * Map ATDP / session protocol labels (and ATSP/ATTP tokens) to an ELM force command.
   * Falls back to ATSP6 for blank/unknown modern CAN sessions.
   */
  function protocolForceCommandFromLabel(label) {
    var t = String(label || "").toUpperCase().replace(/\s+/g, " ").trim();
    if (!t) return "ATSP6";
    var direct = t.match(/^AT(?:SP|TP)([0-9A])$/);
    if (direct) return "ATSP" + direct[1];
    var embedded = t.match(/\bAT(?:SP|TP)([0-9A])\b/);
    if (embedded) return "ATSP" + embedded[1];
    if (/J1850\s*VPW|SAE J1850 VPW|PROTOCOL_?2\b/.test(t)) return "ATSP2";
    if (/J1850\s*PWM|SAE J1850 PWM|PROTOCOL_?1\b/.test(t)) return "ATSP1";
    if (/ISO\s*9141|PROTOCOL_?3\b/.test(t)) return "ATSP3";
    if (/ISO\s*14230|KWP|PROTOCOL_?4\b|PROTOCOL_?5\b/.test(t)) return "ATSP4";
    if (/29[\s-]?BIT|CAN 29|PROTOCOL_?7\b|PROTOCOL_?8\b|PROTOCOL_?9\b|PROTOCOL_?A\b/.test(t)) return "ATSP7";
    // AUTO/ATSP0 means bus-search — after an operation re-pin HS-CAN (ATSP6) instead of
    // restarting search, unless ATDP clearly named a non-CAN bus above.
    if (/AUTO|PROTOCOL_?0\b/.test(t)) return "ATSP6";
    if (/CAN|ISO 15765|HS-?CAN|GMLAN|PROTOCOL_?6\b/.test(t)) return "ATSP6";
    return "ATSP6";
  }

  function restoreHeaderCommands(negotiatedProtocolLabel) {
    var force = protocolForceCommandFromLabel(negotiatedProtocolLabel);
    return Object.freeze(["ATCAF1", "ATFCSM0", "ATAR", "ATSH7DF", force]);
  }

  function decodeDtcPair(a, b) {
    if (a == null || b == null || (a === 0 && b === 0)) return null;
    var type = ["P", "C", "B", "U"][(a & 0xc0) >> 6];
    return (
      type +
      ((a & 0x30) >> 4).toString(16) +
      (a & 0x0f).toString(16) +
      ((b & 0xf0) >> 4).toString(16) +
      (b & 0x0f).toString(16)
    ).toUpperCase();
  }

  function hexBytes(text) {
    var compact = String(text || "").replace(/\s+/g, "");
    if (!/^[0-9A-F]+$/i.test(compact) || compact.length % 2) return [];
    var out = [];
    for (var i = 0; i < compact.length; i += 2) out.push(parseInt(compact.slice(i, i + 2), 16));
    return out;
  }

  function parseElmReply(raw) {
    var lines = String(raw || "").replace(/>/g, "").split(/[\r\n]+/);
    var out = [];
    var pending = {};
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim().replace(/^SEARCHING\.\.\.\s*/i, "");
      if (!line) continue;
      if (/^(OK|SEARCHING\.\.\.|\?|STOPPED|NO DATA|UNABLE TO CONNECT|CAN ERROR|BUS INIT|BUFFER FULL|ERROR)$/i.test(line)) {
        if (/NO DATA|UNABLE TO CONNECT|CAN ERROR/i.test(line)) out.push({ kind: "notice", text: line.toUpperCase() });
        continue;
      }
      if (/^[0-9A-F]{3}$/i.test(line) && i + 1 < lines.length && /^[0-9A-F]:/i.test(lines[i + 1])) {
        var numbered = [];
        var row = 0;
        var broken = false;
        while (i + 1 < lines.length && /^[0-9A-F]:/i.test(lines[i + 1])) {
          var parts = lines[++i].split(":");
          if (parseInt(parts[0], 16) !== (row++ % 16)) broken = true;
          numbered = numbered.concat(hexBytes(parts[1] || ""));
        }
        if (!broken && numbered.length) out.push({ kind: "data", ecu: null, bytes: numbered });
        continue;
      }
      var upper = line.toUpperCase();
      // CAN 11/29-bit headers, or GM J1850 3-byte headers (must start 6C …).
      // Do NOT treat Mode 03 lines like "43 01 33 00 00" as J1850 headers.
      var header =
        upper.match(/^([0-9A-F]{3}|[0-9A-F]{8})\s+([0-9A-F ]+)$/) ||
        upper.match(/^(6C)\s+([0-9A-F]{2})\s+([0-9A-F]{2})\s+([0-9A-F ]+)$/);
      var ecu = null;
      var hex = upper;
      if (header) {
        if (header[1] === "6C") {
          ecu = header[1] + header[2] + header[3];
          hex = header[4];
        } else {
          ecu = header[1];
          hex = header[2];
        }
      }
      if (!/^[0-9A-F ]+$/.test(hex.trim())) continue;
      var bytes = hexBytes(hex);
      if (!bytes.length) continue;
      var pci = bytes[0] >> 4;
      var key = ecu || "";
      if (pci === 0 && (bytes[0] & 0x0f) > 0 && (bytes[0] & 0x0f) <= bytes.length - 1) {
        out.push({ kind: "data", ecu: ecu, bytes: bytes.slice(1, 1 + (bytes[0] & 0x0f)) });
        continue;
      }
      if (pci === 1 && bytes.length >= 2) {
        pending[key] = { total: ((bytes[0] & 0x0f) << 8) | bytes[1], bytes: bytes.slice(2), next: 1 };
        continue;
      }
      if (pci === 2 && pending[key] && (bytes[0] & 0x0f) === (pending[key].next & 0x0f)) {
        pending[key].bytes = pending[key].bytes.concat(bytes.slice(1));
        pending[key].next += 1;
        if (pending[key].bytes.length >= pending[key].total) {
          out.push({ kind: "data", ecu: ecu, bytes: pending[key].bytes.slice(0, pending[key].total) });
          delete pending[key];
        }
        continue;
      }
      if (pci === 3) continue;
      out.push({ kind: "data", ecu: ecu, bytes: bytes });
    }
    return out;
  }

  function readCountedPairs(data) {
    var bytes = data.slice();
    if (bytes.length % 2 === 1) {
      var count = bytes[0];
      bytes = bytes.slice(1, 1 + count * 2);
    }
    var codes = [];
    for (var i = 0; i + 1 < bytes.length; i += 2) {
      var code = decodeDtcPair(bytes[i], bytes[i + 1]);
      if (code) codes.push(code);
    }
    return codes;
  }

  function readUds(bytes) {
    var records = [];
    for (var i = 3; i + 3 < bytes.length; i += 4) {
      var code = decodeDtcPair(bytes[i], bytes[i + 1]);
      if (!code) continue;
      var status = bytes[i + 3];
      var labels = [];
      if (status & 0x08) labels.push("confirmed");
      if (status & 0x04) labels.push("pending");
      if (status & 0x80) labels.push("warning light");
      if (!labels.length) labels.push("status " + status.toString(16).toUpperCase());
      records.push({
        code: code,
        failureType: bytes[i + 2],
        status: status,
        label: labels.join(", ")
      });
    }
    return records;
  }

  function interpretPayload(bytes) {
    if (!bytes || !bytes.length) return null;
    var sid = bytes[0];
    if (sid === 0x7f && bytes.length >= 3) return { type: "negative", service: bytes[1], nrc: bytes[2] };
    if (sid === 0x43 || sid === 0x47 || sid === 0x4a) {
      return {
        type: "dtc",
        kind: sid === 0x43 ? "stored" : sid === 0x47 ? "pending" : "permanent",
        codes: readCountedPairs(bytes.slice(1))
      };
    }
    if (sid === 0x41 && bytes.length >= 3) return { type: "pid", pid: bytes[1], data: bytes.slice(2) };
    if (sid === 0x49 && bytes.length >= 2) return { type: "info", pid: bytes[1], data: bytes.slice(2) };
    if (sid === 0x54) return { type: "cleared" };
    if (sid === 0x59) {
      if (bytes[1] === 0x02) return { type: "uds", records: readUds(bytes) };
      // GM J1850 service 19 positive response: 59 + DTC pairs.
      return { type: "dtc", kind: "stored", codes: readCountedPairs(bytes.slice(1)) };
    }
    return null;
  }

  function printable(bytes) {
    var text = "";
    for (var i = 0; i < bytes.length; i++) {
      if (bytes[i] >= 32 && bytes[i] <= 126) text += String.fromCharCode(bytes[i]);
    }
    return text.trim();
  }

  function textAfterCount(data) {
    if (!data || !data.length) return "";
    var direct = printable(data);
    if (data[0] > 0 && data[0] < 8 && data.length > 1) {
      var rest = printable(data.slice(1));
      if (rest.length >= direct.length) return rest;
    }
    return direct;
  }

  function asVin(text) {
    var vin = String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (vin.length === 17 && !/[IOQ]/.test(vin)) return vin;
    return null;
  }

  function blank(id) {
    return {
      id: id,
      reportedName: null,
      mil: null,
      dtcCount: null,
      loop: [],
      distanceMilKm: null,
      distanceClearKm: null,
      warmups: null,
      vin: null,
      idText: null,
      stored: [],
      pending: [],
      permanent: [],
      moduleCodes: [],
      sawStored: false,
      sawPending: false,
      sawPermanent: false
    };
  }

  function addUnique(list, codes) {
    for (var i = 0; i < codes.length; i++) {
      if (list.indexOf(codes[i]) === -1) list.push(codes[i]);
    }
  }

  function word16(data) {
    if (!data || data.length < 2) return null;
    return (data[0] << 8) | data[1];
  }

  function applyInterpreted(module, interpreted) {
    if (!interpreted) return;
    if (interpreted.type === "dtc") {
      if (interpreted.kind === "stored") module.sawStored = true;
      if (interpreted.kind === "pending") module.sawPending = true;
      if (interpreted.kind === "permanent") module.sawPermanent = true;
      addUnique(module[interpreted.kind], interpreted.codes);
      return;
    }
    if (interpreted.type === "uds") {
      interpreted.records.forEach(function (record) {
        if (!module.moduleCodes.some(function (item) { return item.code === record.code && item.status === record.status; })) {
          module.moduleCodes.push(record);
        }
      });
      return;
    }
    if (interpreted.type === "pid") {
      var data = interpreted.data;
      if (interpreted.pid === 0x01 && data.length >= 1) {
        module.mil = (data[0] & 0x80) !== 0;
        module.dtcCount = data[0] & 0x7f;
      } else if (interpreted.pid === 0x03) {
        data.forEach(function (value) {
          if (!value) return;
          var label = FUEL_SYSTEM[value] || ("Status " + value);
          if (module.loop.indexOf(label) === -1) module.loop.push(label);
        });
      } else if (interpreted.pid === 0x21) {
        module.distanceMilKm = word16(data);
      } else if (interpreted.pid === 0x30 && data.length >= 1) {
        module.warmups = data[0];
      } else if (interpreted.pid === 0x31) {
        module.distanceClearKm = word16(data);
      }
      return;
    }
    if (interpreted.type === "info") {
      var text = textAfterCount(interpreted.data);
      if (interpreted.pid === 0x02) {
        var vin = asVin(text);
        if (vin) module.vin = vin;
        else if (text.length >= 4) module.idText = text;
      } else if (interpreted.pid === 0x0a && text) {
        module.reportedName = text;
      }
    }
  }

  function defaultTitle(id, reportedName) {
    if (reportedName) return reportedName + " (" + id + ")";
    if (id === "7E8") return "Engine (7E8)";
    if (!id || id === "OBD") return "On-board diagnostics";
    return "Module " + id;
  }

  function formatDistance(km) {
    if (typeof km !== "number" || !isFinite(km)) return null;
    var miles = Math.round(km * 0.621371 * 10) / 10;
    return km + " km (" + miles.toFixed(1) + " mi)";
  }

  function eachCode(module, visit) {
    ["stored", "pending", "permanent"].forEach(function (kind) {
      module[kind].forEach(function (code) { visit(code); });
    });
    module.moduleCodes.forEach(function (row) { visit(row.code); });
  }

  function buildReport(sections) {
    var modules = new Map();
    var notices = [];
    var answered = false;
    function ensure(id) {
      var key = id || "OBD";
      if (!modules.has(key)) modules.set(key, blank(key));
      return modules.get(key);
    }
    (sections || []).forEach(function (section) {
      parseElmReply(section && section.raw).forEach(function (message) {
        if (message.kind === "notice") {
          if (notices.indexOf(message.text) === -1) notices.push(message.text);
          return;
        }
        var interpreted = interpretPayload(message.bytes);
        if (!interpreted || interpreted.type === "negative") {
          if (interpreted && interpreted.type === "negative") answered = true;
          return;
        }
        answered = true;
        applyInterpreted(ensure(message.ecu), interpreted);
      });
    });
    var list = Array.from(modules.values()).map(function (module) {
      var copy = Object.assign({}, module);
      copy.title = defaultTitle(module.id, module.reportedName);
      return copy;
    });
    var unique = [];
    var chassis = [];
    list.forEach(function (module) {
      eachCode(module, function (code) {
        if (unique.indexOf(code) === -1) unique.push(code);
        if (code.charAt(0) === "C" && chassis.indexOf(code) === -1) chassis.push(code);
      });
    });
    return {
      modules: list,
      uniqueCodes: unique,
      chassisCodes: chassis,
      answered: answered,
      notices: notices,
      distance: formatDistance
    };
  }

  // Soft header for FIXD-class adapters that reject ATCRA / flow-control setup.
  // Physical ATSH alone is enough for many single-frame ABS replies.
  // J1850 uses 6-hex ATSH (e.g. ATSH6C29F1) with no CRA.
  function adapterHeaderSoft(node) {
    var request = String((node && node.request) || "");
    var commands = [];
    if (request.length === 8) commands.push("ATCP18");
    commands.push("ATSH" + request);
    return commands;
  }

  function adapterHeader(node) {
    var request = String((node && node.request) || "");
    if (isJ1850Node(node) || !node.response) return adapterHeaderSoft(node);
    var commands = [];
    if (request.length === 8) commands.push("ATCP18");
    commands.push("ATSH" + request, "ATCRA" + node.response, "ATFCSH" + request, "ATFCSD300000", "ATFCSM1");
    return commands;
  }

  // Header attempts for one ABS/EBCM node.
  // J1850: ATSH only. CAN: CRA first — live FIXD↔2008 Sierra log accepted every
  // ATSH/ATCRA with OK (never ?); ABS still NO DATA on the bus, so soft-first
  // only wasted time. Soft remains a fallback if CRA setup fails.
  function ebcmHeaderAttempts(node, profile) {
    if (isJ1850Node(node)) {
      return [{ label: "J1850 ATSH", commands: adapterHeaderSoft(node) }];
    }
    var soft = { label: "soft ATSH", commands: adapterHeaderSoft(node) };
    var cra = { label: "CRA + flow-control", commands: adapterHeader(node) };
    return [cra, soft];
  }

  function clearAccepted(reply, expectedResponseId) {
    var text = String(reply || "").toUpperCase();
    if (!text.trim()) return false;
    if (isNonDiagnosticAdapterReply(reply)) return false;
    if (/\bNO DATA\b|\bSTOPPED\b|\bUNABLE TO CONNECT\b|\bCAN ERROR\b|\bBUS INIT\b|\?/.test(text)) {
      return false;
    }
    var compact = text.replace(/[^0-9A-F]/g, "");
    // Any negative ECU response is never a clear accept (not only 7F14/7F04).
    if (replyHasNegativeResponse(reply) || /^7F/.test(compact) || /7F14|7F04/.test(compact)) {
      return false;
    }
    // 44 = Mode 04 / GMLAN $04 positive; 54 = service 14 positive.
    // Bare adapter "OK" is COMMAND_TRANSMITTED only — never treat as ECU clear success.
    // When expectedResponseId is set, only that module's accept counts.
    return clearAcceptFrames(text, expectedResponseId || null).length > 0;
  }

  function clearAcceptedForNode(reply, node) {
    var expected = node && (node.response || node.usdtResponse || null);
    return clearAccepted(reply, expected);
  }

  /**
   * Positive response to GM mode $AE (device control) is $EE in the service
   * byte. Adapter OK, an echoed "AE…" command, or a 6C header are NOT accepts.
   */
  function deviceControlAccepted(reply) {
    var ok = false;
    String(reply || "")
      .toUpperCase()
      .replace(/>/g, "\n")
      .split(/[\r\n]+/)
      .forEach(function (line) {
        var l = line.trim();
        if (!l || /^AT/.test(l) || !/^[0-9A-F ]+$/.test(l)) return;
        var tokens = l.indexOf(" ") >= 0 ? l.split(/\s+/) : (l.match(/.{1,2}/g) || []);
        if (tokens[0] === "6C" && tokens.length >= 4) tokens = tokens.slice(3);
        else if (/^[0-9A-F]{3}$/.test(tokens[0])) tokens = tokens.slice(1);
        var bytes = tokens.map(function (t) { return parseInt(t, 16); });
        if (bytes.length >= 2 && bytes[0] > 0 && bytes[0] <= 0x07 && bytes[0] <= bytes.length - 1) bytes = bytes.slice(1);
        if (bytes[0] === 0xee) ok = true;
      });
    return ok;
  }

  /** Frames whose service byte is 44/54 (after any CAN ID, J1850 header or ISO-TP PCI). */
  function clearAcceptFrames(reply, expectedResponseId) {
    var want = expectedResponseId ? String(expectedResponseId).toUpperCase() : null;
    var hits = [];
    String(reply || "")
      .toUpperCase()
      .replace(/>/g, "\n")
      .split(/[\r\n]+/)
      .forEach(function (line) {
        var l = line.trim();
        if (!l || /^AT/.test(l) || !/^[0-9A-F ]+$/.test(l)) return;
        var tokens = l.indexOf(" ") >= 0 ? l.split(/\s+/) : (l.match(/.{1,2}/g) || []);
        var id = null;
        if (/^6C$/.test(tokens[0]) && tokens.length >= 4) {
          id = tokens.slice(0, 3).join("");
          tokens = tokens.slice(3);
        } else if (l.indexOf(" ") >= 0 && /^[0-9A-F]{3}$|^[0-9A-F]{8}$/.test(tokens[0])) {
          id = tokens[0];
          tokens = tokens.slice(1);
        } else if (l.indexOf(" ") < 0 && (l.length === 5 || l.length === 7) && /^[0-9A-F]{3}/.test(l)) {
          id = l.slice(0, 3);
          tokens = l.slice(3).match(/.{1,2}/g) || [];
        }
        var bytes = tokens.map(function (t) { return parseInt(t, 16); });
        if (bytes.length >= 2 && bytes[0] > 0 && bytes[0] <= 0x07 && bytes[0] <= bytes.length - 1) bytes = bytes.slice(1);
        if (bytes[0] !== 0x44 && bytes[0] !== 0x54) return;
        if (want && id !== want) return;
        hits.push({ id: id, service: bytes[0] });
      });
    return hits;
  }

  /**
   * Parse Mode 03/07/0A style DTC payloads. 00 00 pairs are end-of-list / padding
   * and must not become P0000. Multiple ECU frames may appear in one ELM blob.
   */
  function parseMode03StyleCodes(raw) {
    var messages = parseElmReply(raw);
    var codes = [];
    var endOfListSeen = false;
    var sawNegative = false;
    function pushPair(a, b) {
      if (a === 0 && b === 0) {
        endOfListSeen = true;
        return false;
      }
      var code = decodeDtcPair(a, b);
      if (code && codes.indexOf(code) === -1) codes.push(code);
      return true;
    }
    if (!messages.length) {
      // Fallback for ATH0 single-line 43 XX … — never for 7F negatives or adapter chatter.
      if (isNonDiagnosticAdapterReply(raw)) {
        return Object.freeze({
          codes: Object.freeze([]),
          endOfListSeen: false,
          sawNegative: false
        });
      }
      var text = String(raw || "").toUpperCase().replace(/[^0-9A-F]/g, "");
      if (/^7F/.test(text)) {
        return Object.freeze({
          codes: Object.freeze([]),
          endOfListSeen: false,
          sawNegative: true
        });
      }
      var idx = text.indexOf("43");
      if (idx < 0) idx = text.indexOf("47");
      if (idx < 0) idx = text.indexOf("4A");
      if (idx >= 0) {
        var payload = text.slice(idx + 2);
        for (var i = 0; i + 3 < payload.length; i += 4) {
          var hi = parseInt(payload.slice(i, i + 2), 16);
          var lo = parseInt(payload.slice(i + 2, i + 4), 16);
          if (!pushPair(hi, lo)) break;
        }
      }
    } else {
      messages.forEach(function (message) {
        if (message.kind !== "data") return;
        var bytes = message.bytes || [];
        if (!bytes.length) return;
        // Negative ECU responses (7F SID) must never be decoded as trouble codes.
        if (bytes[0] === 0x7f) {
          sawNegative = true;
          return;
        }
        var start = 0;
        if (bytes[0] === 0x43 || bytes[0] === 0x47 || bytes[0] === 0x4a) {
          start = 1;
        } else if (bytes[0] === 0x59) {
          var interpreted = interpretPayload(bytes);
          if (interpreted && interpreted.type === "uds" && interpreted.records) {
            interpreted.records.forEach(function (row) {
              if (row && row.code && codes.indexOf(row.code) === -1) codes.push(row.code);
            });
            return;
          }
          start = 1;
        } else {
          // Unknown / non-DTC service — do not invent codes from arbitrary bytes.
          return;
        }
        for (var j = start; j + 1 < bytes.length; j += 2) {
          if (!pushPair(bytes[j], bytes[j + 1])) break;
        }
      });
    }
    return Object.freeze({
      codes: Object.freeze(codes.slice()),
      endOfListSeen: endOfListSeen,
      sawNegative: sawNegative
    });
  }

  function attributeReplyToModule(node, reply) {
    var role = moduleRoleForNode(node);
    var phase = classifyCommPhase({
      adapterConnected: true,
      commandSent: true,
      reply: reply,
      moduleResponded: !!(reply && String(reply).trim() && !/^\s*(NO DATA|\?)\s*$/i.test(String(reply)))
    });
    return Object.freeze({
      role: role,
      requestId: node && node.request,
      responseId: node && node.response,
      label: (node && node.label) || (node && node.request) || "?",
      verifiedFor2008Sierra: !!(node && node.verifiedFor2008Sierra),
      phase: phase.phase,
      phaseSuccess: phase.success,
      raw: String(reply || ""),
      // Never relabel an ECM/TCM/BCM frame as EBCM because a prior header stuck.
      attributionLockedToRole: true
    });
  }

  /**
   * Distinguish genuine empty DTC lists from bus failures and unsupported modules.
   * Never report "no codes" when the module did not actually answer a DTC list.
   */
  function classifyReadOutcome(context) {
    var ctx = context || {};
    var codes = Array.isArray(ctx.codes) ? ctx.codes.slice() : [];
    var reply = String(ctx.reply == null ? "" : ctx.reply);
    // Partial / timeout / cancelled scans must never present as genuine zero codes.
    if (
      ctx.incomplete === true ||
      ctx.timedOut === true ||
      ctx.scanIncomplete === true ||
      ctx.partial === true ||
      ctx.cancelled === true
    ) {
      return Object.freeze({
        kind: "INCOMPLETE_SCAN",
        ok: false,
        codes: Object.freeze(codes),
        phase: ctx.timedOut === true ? "COMM_TIMEOUT" : "INCOMPLETE_SCAN",
        summary:
          "Incomplete or timed-out scan — not a genuine zero-code result" +
          (codes.length ? " (partial codes may be listed separately)." : "."),
        uiLabel: "Incomplete scan — not zero codes"
      });
    }
    var phase = classifyCommPhase({
      adapterConnected: ctx.adapterConnected !== false,
      commandSent: ctx.commandSent !== false,
      reply: reply,
      codes: codes,
      moduleResponded: ctx.moduleResponded === true
    });
    if (codes.length) {
      return Object.freeze({
        kind: "CODES_PRESENT",
        ok: true,
        codes: Object.freeze(codes),
        phase: phase.phase,
        summary: "Module returned " + codes.length + " diagnostic code(s).",
        uiLabel: "Codes from the vehicle"
      });
    }
    if (
      phase.phase === "VEHICLE_COMM_FAILURE" ||
      phase.phase === "COMM_TIMEOUT" ||
      phase.phase === "COMMAND_TRANSMITTED"
    ) {
      return Object.freeze({
        kind: "COMM_FAILURE",
        ok: false,
        codes: Object.freeze([]),
        phase: phase.phase,
        summary: phase.summary + " Not a genuine zero-code result.",
        uiLabel: "Communication failure — not a clear / empty list"
      });
    }
    if (phase.phase === "UNSUPPORTED_OR_NO_DATA" || phase.phase === "NEGATIVE_MODULE_RESPONSE") {
      return Object.freeze({
        kind: "UNSUPPORTED_OR_NO_DATA",
        ok: false,
        codes: Object.freeze([]),
        phase: phase.phase,
        summary: phase.summary + " Do not treat as proven zero codes.",
        uiLabel: "Unsupported / no data from module"
      });
    }
    // Genuine zero requires a real empty DTC-list answer (phase or end-of-list),
    // never a bare moduleResponded flag on adapter OK / non-diagnostic chatter.
    if (
      phase.phase === "NO_DIAGNOSTIC_CODES_PRESENT" ||
      (ctx.endOfListSeen === true &&
        !(typeof isNonDiagnosticAdapterReply === "function" && isNonDiagnosticAdapterReply(reply)) &&
        !(typeof replyHasNegativeResponse === "function" && replyHasNegativeResponse(reply)))
    ) {
      return Object.freeze({
        kind: "GENUINE_ZERO_CODES",
        ok: true,
        codes: Object.freeze([]),
        phase: "NO_DIAGNOSTIC_CODES_PRESENT",
        summary: "Module responded with an empty DTC list (genuine zero codes).",
        uiLabel: "No fault codes (module answered)"
      });
    }
    return Object.freeze({
      kind: "INCONCLUSIVE",
      ok: false,
      codes: Object.freeze([]),
      phase: phase.phase || "UNVERIFIED_RESULT",
      summary: "Inconclusive read — not reporting zero codes or success.",
      uiLabel: "Inconclusive read"
    });
  }

  /**
   * Honest TPMS + CASE availability from release gates, adapter profile, and vehicle.
   */
  function featureAvailability(context) {
    var ctx = context || {};
    var gates = ctx.gates && typeof ctx.gates === "object" ? ctx.gates : {};
    var profile = ctx.profile || {};
    var vehicle = String(ctx.vehicleLabel || "");
    var matrix = scannerCapabilityMatrix(profile);
    // Fail closed when gates are missing — mirrors ATDDVerifiedClear.vehicleWritesAllowedFromGates.
    var writes = false;
    if (gates && typeof gates === "object" && Object.keys(gates).length) {
      if (gates.channel === "app-store-candidate" || gates.channel === "testflight-probe-only") {
        writes = gates.allow_unverified_vehicle_writes === true;
      } else if (Object.prototype.hasOwnProperty.call(gates, "allow_unverified_vehicle_writes")) {
        writes = gates.allow_unverified_vehicle_writes === true;
      }
    }
    var caseAllowed = writes && gates.allow_case_relearn === true;
    var gmt900 = /SIERRA|SILVERADO|AVALANCHE|TAHOE|SUBURBAN|YUKON|ESCALADE|200[789]|201[0-3]/i.test(vehicle);
    var caseReason = !writes
      ? "Vehicle writes gated off — CASE relearn unavailable."
      : gates.allow_case_relearn !== true
        ? "CASE / cam-crank relearn disabled by ATDD_RELEASE_GATES.allow_case_relearn=false (GMT900 J1850 Mode AE still unverified)."
        : gmt900
          ? "CASE relearn gate ON, but 2008 Sierra DLC has no J1850 pin 2 — Mode AE over J1850 remains UNVERIFIED for this truck."
          : "CASE relearn gate ON for this vehicle — still require attributed $EE accept; never treat adapter OK as learn success.";
    return Object.freeze({
      channel: gates.channel || "unknown",
      vehicleWrites: writes,
      caseRelearn: Object.freeze({
        available: caseAllowed && !gmt900,
        gateEnabled: gates.allow_case_relearn === true,
        reason: caseReason
      }),
      tpms: Object.freeze({
        keyFobDicGuideAvailable: matrix.tpmsRelearnGuide === true,
        elmSensorProgramming: matrix.tpmsSensorProgramming === true,
        reason:
          matrix.tpmsSensorProgramming === true
            ? "TPMS sensor programming claimed supported — unexpected for ELM/FIXD builds."
            : "TPMS: key-fob / DIC relearn guide available. ELM327 / FIXD cannot program new sensor IDs."
      }),
      scanner: matrix
    });
  }

  function replyLooksLikeAbs(raw) {
    if (replyHasVehicleData(raw)) return true;
    var text = String(raw || "").toUpperCase();
    if (!text.trim()) return false;
    if (/\bNO DATA\b|\bUNABLE TO CONNECT\b|\bCAN ERROR\b|\b\?\b/.test(text)) return false;
    var compact = text.replace(/[^0-9A-F]/g, "");
    // J1850 59 DTC reply or 54 clear, or CAN positive with headers still present.
    return /59|54|43|47|7F19/.test(compact);
  }

  function absCodeBadge(code) {
    var normalized = String(code || "").trim().toUpperCase();
    if (normalized.charAt(0) === "C") return "ABS";
    if (normalized === "U0121") return "ABS link";
    return "";
  }

  function chassisAbsCandidates() {
    var seen = {};
    var out = [];
    function add(node) {
      var key = String(node.request || "").toUpperCase();
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(node);
    }
    // ABS candidates only: BCM / other-role entries must never become ABS targets.
    function absRole(node) {
      return !node.role || node.role === "ebcm";
    }
    GM_J1850_NODES.filter(absRole).forEach(add);
    SIERRA_ABS_PROBE_NODES.filter(absRole).forEach(add);
    GM_CANDIDATE_NODES.filter(absRole).forEach(add);
    EXTRA_NODES.filter(function (node) {
      return node.request === "740" || node.request === "7B0" || /^18DA[1234]0F1$/i.test(node.request) || /^18DA28F1$/i.test(node.request);
    }).forEach(add);
    return out;
  }

  function needsExtendedSession(raw) {
    var compact = String(raw || "").toUpperCase().replace(/[^0-9A-F]/g, "");
    return compact.indexOf("7F197E") !== -1 || compact.indexOf("7F1922") !== -1 || compact.indexOf("7F1911") !== -1;
  }

  function replyHasVehicleData(raw) {
    return parseElmReply(raw).some(function (message) {
      if (message.kind !== "data") return false;
      var interpreted = interpretPayload(message.bytes);
      // Negatives prove the module answered, but are not diagnostic "data success".
      return !!(interpreted && interpreted.type !== "negative");
    });
  }

  /**
   * SAE J1979 Mode 01 payload bytes that follow 41 <pid>.
   * Public PIDs only: 0C engine rpm, 0D vehicle speed. Not OEM wheel-speed PIDs.
   */
  function mode01Values(reply, pid) {
    var wanted = Number(pid) & 0xff;
    var samples = [];
    function take(bytes) {
      if (!bytes || bytes.length < 3) return;
      for (var i = 0; i + 2 < bytes.length; i++) {
        if (bytes[i] === 0x41 && bytes[i + 1] === wanted) {
          samples.push(bytes.slice(i + 2));
          return;
        }
      }
    }
    parseElmReply(reply).forEach(function (message) {
      if (message.kind === "data") take(message.bytes);
    });
    if (samples.length) return samples;
    var compact = String(reply || "").toUpperCase().replace(/[^0-9A-F]/g, "");
    var needle = "41" + (wanted < 16 ? "0" : "") + wanted.toString(16).toUpperCase();
    var idx = 0;
    while ((idx = compact.indexOf(needle, idx)) !== -1) {
      var dataHex = compact.slice(idx + needle.length, idx + needle.length + 4);
      if (dataHex.length >= 2) {
        var arr = [];
        for (var j = 0; j + 1 < dataHex.length; j += 2) {
          arr.push(parseInt(dataHex.slice(j, j + 2), 16));
        }
        if (arr.length) samples.push(arr);
      }
      idx += 2;
    }
    return samples;
  }

  /**
   * Key-on, engine-off, speed 0 — required before a clear or chassis write.
   * Unknown speed or RPM fails closed. Adapter OK is not a stationary vehicle.
   */
  function evaluateWritePrerequisites(context) {
    var ctx = context || {};
    var speeds = mode01Values(ctx.speedReply, 0x0d)
      .map(function (bytes) {
        return bytes.length ? bytes[0] : null;
      })
      .filter(function (n) {
        return typeof n === "number" && n === n;
      });
    var rpms = mode01Values(ctx.rpmReply, 0x0c)
      .map(function (bytes) {
        if (!bytes || bytes.length < 2) return null;
        return (bytes[0] * 256 + bytes[1]) / 4;
      })
      .filter(function (n) {
        return typeof n === "number" && n === n;
      });
    var speed = speeds.length ? Math.max.apply(null, speeds) : null;
    var rpm = rpms.length ? Math.max.apply(null, rpms) : null;
    var base = { speedKmh: speed, rpm: rpm, commandSent: false };
    if (speed != null && speed > 0) {
      return Object.freeze(
        Object.assign(base, {
          state: "VEHICLE_MOVING",
          allowWrite: false,
          summary:
            "Vehicle speed is " +
            speed +
            " km/h (Mode 01 PID 0D). Safety-critical writes are blocked while the vehicle is moving. No command was sent."
        })
      );
    }
    if (speed == null) {
      return Object.freeze(
        Object.assign(base, {
          state: "PREREQUISITE_UNVERIFIED",
          allowWrite: false,
          summary:
            "Mode 01 PID 0D did not return a vehicle-speed byte. Stationary state is not verified, so the write was not sent."
        })
      );
    }
    if (rpm == null) {
      return Object.freeze(
        Object.assign(base, {
          state: "PREREQUISITE_UNVERIFIED",
          allowWrite: false,
          summary:
            "Speed is 0 km/h, but Mode 01 PID 0C did not return engine RPM. Engine-off is not verified, so the write was not sent. Key ON, engine off, then retry."
        })
      );
    }
    if (rpm > 0) {
      return Object.freeze(
        Object.assign(base, {
          state: "ENGINE_RUNNING",
          allowWrite: false,
          summary:
            "Engine RPM is " +
            rpm +
            " (Mode 01 PID 0C) while speed is 0. Turn the engine off with the key ON before a clear or chassis reset. No command was sent."
        })
      );
    }
    return Object.freeze(
      Object.assign(base, {
        state: "STATIONARY_VERIFIED",
        allowWrite: true,
        summary:
          "Key-on response with speed 0 km/h and engine RPM 0. Stationary, engine-off prerequisite met. This does not mean a later clear succeeded."
      })
    );
  }

  /**
   * One outcome for every diagnostic operation. ok=true only when a follow-up
   * read independently verified the claimed result. Accept, OK, and transmission
   * are never a cleared fault.
   */
  function classifyOperationOutcome(context) {
    var ctx = context || {};
    var reply = String(ctx.reply == null ? "" : ctx.reply);
    var upper = reply.toUpperCase();
    var compact = upper.replace(/[^0-9A-F]/g, "");
    function pack(state, ok, summary, extra) {
      return Object.freeze(
        Object.assign(
          {
            state: state,
            ok: ok === true,
            summary: summary
          },
          extra || {}
        )
      );
    }
    var remain = Array.isArray(ctx.remainingCodes) ? ctx.remainingCodes.filter(Boolean) : [];
    var remainText = remain.length ? " (" + remain.join(", ") + ")" : "";
    if (ctx.verified === true && ctx.faultsRemain !== true) {
      return pack(
        "OPERATION_INDEPENDENTLY_VERIFIED",
        true,
        "Follow-up read verified the operation. A transmitted command or a module accept alone is not this result.",
        { verifiedResult: "CLEARED" }
      );
    }
    if (ctx.faultsRemain === true && (ctx.verified === true || ctx.accepted === true || ctx.moduleResponded === true)) {
      return pack(
        "OPERATION_INDEPENDENTLY_VERIFIED",
        false,
        "Follow-up scan verified remaining or returning faults" +
          remainText +
          ". The clear was not successful.",
        { verifiedResult: "FAULTS_REMAIN" }
      );
    }
    if (ctx.rejected === true) {
      return pack("OPERATION_REJECTED", false, "The vehicle module rejected the request. Not success.");
    }
    if (ctx.timedOut === true || ctx.commFailure === true) {
      return pack(
        "COMMUNICATION_TIMEOUT",
        false,
        "The command did not finish (timeout or bus failure). Not success."
      );
    }
    if (ctx.unsupported === true) {
      return pack(
        "OPERATION_UNSUPPORTED",
        false,
        "The module or adapter did not support this operation (no data). Not success."
      );
    }
    if (ctx.accepted === true) {
      return pack(
        "OPERATION_ACCEPTED",
        false,
        "The module accepted the command. That is not an independently verified clear."
      );
    }
    if (ctx.moduleResponded === true) {
      return pack(
        "MODULE_RESPONDED",
        false,
        "A vehicle module responded. The payload still has to be read before claiming codes or a clear."
      );
    }
    if (ctx.commandSent === true) {
      if (!reply.trim()) {
        return pack("COMMUNICATION_TIMEOUT", false, "Command transmitted; no reply before timeout. Not success.");
      }
      if (/\bNO DATA\b/.test(upper) || upper.trim() === "?") {
        return pack("OPERATION_UNSUPPORTED", false, "No data from the target. Not success.");
      }
      if (/7F/.test(compact)) {
        return pack("OPERATION_REJECTED", false, "Negative response (7F). Not success.");
      }
      if (/\bUNABLE TO CONNECT\b|\bCAN ERROR\b|\bBUS INIT\b|\bSTOPPED\b/.test(upper)) {
        return pack("COMMUNICATION_TIMEOUT", false, "Bus or adapter stopped before a module result. Not success.");
      }
      if (ctx.expectClear === true && /54|44/.test(compact)) {
        return pack(
          "OPERATION_ACCEPTED",
          false,
          "Clear-accept bytes were seen. Not independently verified."
        );
      }
      if (/\bOK\b/.test(upper)) {
        return pack(
          "COMMAND_TRANSMITTED",
          false,
          "Adapter OK only. The command was transmitted. No module result and no cleared fault."
        );
      }
      return pack("COMMAND_TRANSMITTED", false, "Command transmitted. No verified module result.");
    }
    return pack("COMMAND_TRANSMITTED", false, "No command was transmitted.", { commandSent: false });
  }

  root.ATDDVehicleScan = {
    FUNCTIONAL_READS: FUNCTIONAL_READS,
    PHYSICAL_NODES: PHYSICAL_NODES,
    EXTRA_NODES: EXTRA_NODES,
    PRIMARY_VEHICLE: PRIMARY_VEHICLE,
    UNKNOWN_VEHICLE: UNKNOWN_VEHICLE,
    GMT900_REFERENCE_VEHICLE: GMT900_REFERENCE_VEHICLE,
    GM_CANDIDATE_NODES: GM_CANDIDATE_NODES,
    SIERRA_ABS_PROBE_NODES: SIERRA_ABS_PROBE_NODES,
    GM_J1850_NODES: GM_J1850_NODES,
    GM_ECM_NODES: GM_ECM_NODES,
    GM_BCM_NODES: GM_BCM_NODES,
    CASE_LEARN_ENABLE: CASE_LEARN_ENABLE,
    CASE_LEARN_KEEPALIVE_MS: CASE_LEARN_KEEPALIVE_MS,
    CASE_LEARN_KEEPALIVE_COUNT: CASE_LEARN_KEEPALIVE_COUNT,
    ABS_PROBE_BUDGET_MS: ABS_PROBE_BUDGET_MS,
    ABS_CLEAR_BUDGET_MS: ABS_CLEAR_BUDGET_MS,
    ABS_SILENT_NODE_LIMIT: ABS_SILENT_NODE_LIMIT,
    isSilentBusReply: isSilentBusReply,
    budgetExceeded: budgetExceeded,
    absBudgetMessage: absBudgetMessage,
    J1850_MODULE_READS: J1850_MODULE_READS,
    J1850_CLEAR_COMMANDS: J1850_CLEAR_COMMANDS,
    GMLAN_CLEAR_COMMANDS: GMLAN_CLEAR_COMMANDS,
    CAN_CLEAR_COMMANDS: CAN_CLEAR_COMMANDS,
    FIXD_EBCM_PROTOCOLS: FIXD_EBCM_PROTOCOLS,
    CHASSIS_EBCM_PROTOCOLS: CHASSIS_EBCM_PROTOCOLS,
    CHASSIS_EBCM_SETUP: CHASSIS_EBCM_SETUP,
    FIXD_EBCM_SETUP: FIXD_EBCM_SETUP,
    classifyAdapter: classifyAdapter,
    ebcmProtocolsFor: ebcmProtocolsFor,
    ebcmSetupFor: ebcmSetupFor,
    isJ1850Node: isJ1850Node,
    protocolBus: protocolBus,
    ebcmNodesFor: ebcmNodesFor,
    ebcmReadsFor: ebcmReadsFor,
    nodeFitsProtocol: nodeFitsProtocol,
    ebcmClearCommandsFor: ebcmClearCommandsFor,
    allAbsClearTargets: allAbsClearTargets,
    allBcmClearTargets: allBcmClearTargets,
    allEcmClearTargets: allEcmClearTargets,
    discoveryNodesForRole: discoveryNodesForRole,
    discoveryProtocolsForRole: discoveryProtocolsForRole,
    isBcmNode: isBcmNode,
    isEcmNode: isEcmNode,
    caseLearnProtocols: caseLearnProtocols,
    caseLearnSetup: caseLearnSetup,
    postClearBrakeLampHint: postClearBrakeLampHint,
    STABILITRAK_LAMP_WAIT_MS: STABILITRAK_LAMP_WAIT_MS,
    stabilitrakLampResetSteps: stabilitrakLampResetSteps,
    stabilitrakOffHint: stabilitrakOffHint,
    stabilitrakOnHint: stabilitrakOnHint,
    dicDashClearHint: dicDashClearHint,
    postCamCrankRelearnHint: postCamCrankRelearnHint,
    absNoAnswerMessage: absNoAnswerMessage,
    classifyDiagnosticFailure: classifyDiagnosticFailure,
    assertNoFalseSuccess: assertNoFalseSuccess,
    classifyCommPhase: classifyCommPhase,
    classifyReadOutcome: classifyReadOutcome,
    classifyOperationOutcome: classifyOperationOutcome,
    evaluateWritePrerequisites: evaluateWritePrerequisites,
    mode01Values: mode01Values,
    featureAvailability: featureAvailability,
    CHASSIS_RESET_KINDS: CHASSIS_RESET_KINDS,
    chassisResetLabel: chassisResetLabel,
    chassisResetExplain: chassisResetExplain,
    chassisResetFailureActions: chassisResetFailureActions,
    chassisSensorCapability: chassisSensorCapability,
    scannerCapabilityMatrix: scannerCapabilityMatrix,
    uiFeaturesForScanner: uiFeaturesForScanner,
    decodeVinBasics: decodeVinBasics,
    identifyVehicleFromVin: identifyVehicleFromVin,
    vehicleIsIdentified: vehicleIsIdentified,
    asVin: asVin,
    adapterReachPaths: adapterReachPaths,
    blockingChassisCodes: blockingChassisCodes,
    MODULE_READS: MODULE_READS,
    MODULE_READS_SAFE: MODULE_READS_SAFE,
    MODULE_DISCOVERY_READS: MODULE_DISCOVERY_READS,
    RESTORE_HEADER: RESTORE_HEADER,
    RESTORE_BETWEEN_NODES: RESTORE_BETWEEN_NODES,
    restoreHeadersBetweenNodes: restoreHeadersBetweenNodes,
    protocolForceCommandFromLabel: protocolForceCommandFromLabel,
    restoreHeaderCommands: restoreHeaderCommands,
    CLEAR_EMISSIONS: CLEAR_EMISSIONS,
    CLEAR_MODULE: CLEAR_MODULE,
    EXTENDED_SESSION: EXTENDED_SESSION,
    DEFAULT_SESSION: DEFAULT_SESSION,
    decodeDtcPair: decodeDtcPair,
    parseElmReply: parseElmReply,
    parseMode03StyleCodes: parseMode03StyleCodes,
    interpretPayload: interpretPayload,
    buildReport: buildReport,
    formatDistance: formatDistance,
    adapterHeader: adapterHeader,
    adapterHeaderSoft: adapterHeaderSoft,
    ebcmHeaderAttempts: ebcmHeaderAttempts,
    clearAccepted: clearAccepted,
    clearAcceptedForNode: clearAcceptedForNode,
    replyLooksLikeAbs: replyLooksLikeAbs,
    absCodeBadge: absCodeBadge,
    chassisAbsCandidates: chassisAbsCandidates,
    needsExtendedSession: needsExtendedSession,
    isNonDiagnosticAdapterReply: isNonDiagnosticAdapterReply,
    replyHasNegativeResponse: replyHasNegativeResponse,
    replyHasPositiveDtcList: replyHasPositiveDtcList,
    isValidPostClearModuleRead: isValidPostClearModuleRead,
    replyHasVehicleData: replyHasVehicleData,
    allProbeNodes: allProbeNodes,
    GM_TCM_NODES: GM_TCM_NODES,
    isTcmNode: isTcmNode,
    isEbcmNode: isEbcmNode,
    clearAcceptFrames: clearAcceptFrames,
    deviceControlAccepted: deviceControlAccepted,
    moduleRoleForNode: moduleRoleForNode,
    attributeReplyToModule: attributeReplyToModule
  };
})(typeof window !== "undefined" ? window : globalThis);
