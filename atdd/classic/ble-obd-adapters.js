/**
 * Bluetooth OBD-II adapter catalog for DUMMY DIAGNOSTICS.
 * Feature flags drive UI visibility after Connect. Unknown BLE names fall back
 * to conservative generic ELM (emissions + partial chassis attempt).
 * Proprietary non-ELM apps are marked elmAt:false — ATDD cannot drive them.
 */
(function (root) {
  "use strict";

  function freezeFeatures(f) {
    return Object.freeze({
      elmAt: f.elmAt !== false,
      readCodes: f.readCodes !== false,
      clearEcm: !!f.clearEcm,
      probeAbs: !!f.probeAbs,
      clearBcm: !!f.clearBcm,
      clearEbcm: !!f.clearEbcm,
      clearDicDash: !!f.clearDicDash,
      resetAbs: !!f.resetAbs,
      resetTraction: !!f.resetTraction,
      resetStabilitrak: !!f.resetStabilitrak,
      tpmsGuide: f.tpmsGuide !== false,
      caseRelearn: !!f.caseRelearn,
      absCapable: f.absCapable === true ? true : f.absCapable === "partial" ? "partial" : false,
      ebcmReach: f.ebcmReach || (f.absCapable === true ? "best-effort" : "partial"),
    });
  }

  // Class presets — honest, not marketing.
  var CLASS = Object.freeze({
    chassis: freezeFeatures({
      elmAt: true,
      readCodes: true,
      clearEcm: true,
      probeAbs: true,
      clearBcm: true,
      clearEbcm: true,
      clearDicDash: true,
      resetAbs: true,
      resetTraction: true,
      resetStabilitrak: true,
      tpmsGuide: true,
      caseRelearn: false,
      absCapable: true,
      ebcmReach: "best-effort",
    }),
    fixd: freezeFeatures({
      elmAt: true,
      readCodes: true,
      clearEcm: true,
      probeAbs: true,
      clearBcm: true,
      clearEbcm: true,
      clearDicDash: true,
      resetAbs: true,
      resetTraction: true,
      resetStabilitrak: true,
      tpmsGuide: true,
      caseRelearn: false,
      absCapable: "partial",
      ebcmReach: "partial",
    }),
    generic: freezeFeatures({
      elmAt: true,
      readCodes: true,
      clearEcm: true,
      probeAbs: true,
      clearBcm: false,
      clearEbcm: true,
      clearDicDash: false,
      resetAbs: true,
      resetTraction: true,
      resetStabilitrak: true,
      tpmsGuide: true,
      caseRelearn: false,
      absCapable: "partial",
      ebcmReach: "partial",
    }),
    emissions: freezeFeatures({
      elmAt: true,
      readCodes: true,
      clearEcm: true,
      probeAbs: false,
      clearBcm: false,
      clearEbcm: false,
      clearDicDash: false,
      resetAbs: false,
      resetTraction: false,
      resetStabilitrak: false,
      tpmsGuide: true,
      caseRelearn: false,
      absCapable: false,
      ebcmReach: "unsupported",
    }),
    proprietary: freezeFeatures({
      elmAt: false,
      readCodes: false,
      clearEcm: false,
      probeAbs: false,
      clearBcm: false,
      clearEbcm: false,
      clearDicDash: false,
      resetAbs: false,
      resetTraction: false,
      resetStabilitrak: false,
      tpmsGuide: false,
      caseRelearn: false,
      absCapable: false,
      ebcmReach: "unsupported",
    }),
    investigate: freezeFeatures({
      elmAt: false,
      readCodes: false,
      clearEcm: false,
      probeAbs: false,
      clearBcm: false,
      clearEbcm: false,
      clearDicDash: false,
      resetAbs: false,
      resetTraction: false,
      resetStabilitrak: false,
      tpmsGuide: false,
      caseRelearn: false,
      absCapable: false,
      ebcmReach: "unsupported",
    }),
  });

  /**
   * Known BLE / Bluetooth OBD tools. Match is case-insensitive regex against
   * advertised name + ATI identity. "Every tool" is represented as this catalog
   * plus the generic ELM fallback — new clones map to generic until proven.
   */
  var CATALOG = Object.freeze([
    // Chassis / STN-class preferred for ABS/EBCM
    { id: "obdlink", brand: "OBDLink", classId: "chassis", match: /OBDLINK|STN[0-9]/i, products: ["MX+", "CX", "LX", "MX+ Bluetooth", "MX"] },
    { id: "vgate", brand: "Vgate", classId: "chassis", match: /VGATE|ICAR\b|VLINKER|V-?LINK|ANDROID-VLINK|IOS-VLINK/i, products: ["iCar Pro", "iCar Pro 2S", "vLinker FS", "vLinker MC", "vLinker BM"] },
    { id: "lelink", brand: "LELink", classId: "chassis", match: /LELINK|LE.?LINK/i, products: ["LELink", "LELink Lite"] },
    { id: "kiwi", brand: "PLX Kiwi", classId: "chassis", match: /\bKIWI\b/i, products: ["Kiwi 3", "Kiwi 2"] },
    { id: "carista", brand: "Carista", classId: "chassis", match: /CARISTA/i, products: ["Carista OBD2"] },
    { id: "carly", brand: "Carly", classId: "proprietary", match: /\bCARLY\b/i, products: ["Carly adapter"] },
    { id: "biafao", brand: "Biafao", classId: "chassis", match: /BIAFAO/i, products: ["Biafao"] },
    { id: "konnwei", brand: "Konnwei", classId: "chassis", match: /KONNWEI|KW9/i, products: ["KW902", "KW903", "KONNWEI"] },
    { id: "vlinker", brand: "vLinker", classId: "chassis", match: /\bVLINKER\b/i, products: ["vLinker MC+", "vLinker FD"] },
    { id: "scanxl", brand: "ScanXL / Palmer", classId: "chassis", match: /SCANXL|PALMER\s*PERF/i, products: ["ScanXL"] },
    { id: "obdkey", brand: "OBDKey", classId: "chassis", match: /OBDKEY/i, products: ["OBDKey Bluetooth"] },
    // FIXD — ELM AT but ABS claim stays PARTIAL
    { id: "fixd", brand: "FIXD", classId: "fixd", match: /\bFIXD\b/i, products: ["FIXD Sensor", "FIXD Gen2"] },
    // Generic ELM327 BLE clones — emissions + best-effort chassis
    { id: "veepeak", brand: "Veepeak", classId: "generic", match: /VEEPEAK|OBDCHECK/i, products: ["OBDCheck BLE", "OBDCheck BLE+", "Mini"] },
    { id: "bafx", brand: "BAFX", classId: "generic", match: /\bBAFX\b/i, products: ["BAFX Products"] },
    { id: "motopower", brand: "MOTOPOWER", classId: "generic", match: /MOTOPOWER|MP690/i, products: ["MP69033", "MP69036"] },
    { id: "panlong", brand: "Panlong", classId: "generic", match: /PANLONG/i, products: ["Panlong OBD2"] },
    { id: "epicord", brand: "OBDII Epicord", classId: "generic", match: /EPICORD/i, products: ["Epicord"] },
    { id: "ancel", brand: "ANCEL", classId: "generic", match: /\bANCEL\b|AD410|BD310|AD310/i, products: ["AD410", "BD310", "AD310"] },
    { id: "autophix", brand: "Autophix", classId: "generic", match: /AUTOPHIX/i, products: ["Autophix 3210", "3210 BLE"] },
    { id: "nexas", brand: "NEXAS", classId: "generic", match: /\bNEXAS\b|NX1|NL102/i, products: ["NEXAS NL102", "NX1"] },
    { id: "wingoneer", brand: "WINGONEER", classId: "generic", match: /WINGONEER/i, products: ["WINGONEER ELM327"] },
    { id: "viecar", brand: "Viecar", classId: "generic", match: /VIECAR/i, products: ["Viecar ELM327"] },
    { id: "obdlink_mini", brand: "ScanTool Mini", classId: "generic", match: /SCANTOOL|MINI\s*OBD/i, products: ["ScanTool.net Mini"] },
    { id: "elmconfig", brand: "ELMConfig / CN", classId: "generic", match: /\bCN100\b|ELMCONFIG|OBDII\s*BLE/i, products: ["CN100", "ELM327 BLE"] },
    { id: "torquelite", brand: "Torque / generic", classId: "generic", match: /TORQUE|ANDROID-OBD|IOS-OBD/i, products: ["Torque-compatible ELM"] },
    { id: "carista_clone", brand: "OBD2 BLE Mini", classId: "generic", match: /OBD2\s*BLE|BLE\s*MINI|MINI\s*ELM/i, products: ["OBD2 BLE Mini"] },
    { id: "eonon", brand: "Eonon", classId: "generic", match: /\bEONON\b/i, products: ["Eonon OBD2"] },
    { id: "navisky", brand: "NaviSky", classId: "generic", match: /NAVISKY|NAVI\s*SKY/i, products: ["NaviSky"] },
    { id: "vgate_icard", brand: "iCar / dual-mode", classId: "generic", match: /ICAR\s*2|ICAR2|DUAL.?MODE/i, products: ["iCar 2 dual-mode"] },
    // Emissions / display-only — before the generic ELM catch-all
    { id: "obdui", brand: "OBDUI / HUD", classId: "emissions", match: /\bOBDUI\b|\bHUD\s*OBD\b|SMART\s*HUD|OBD\s*HUD/i, products: ["OBD HUD displays"] },
    // Catch-all last among ELM tools
    { id: "vgate_elm", brand: "Generic ELM", classId: "generic", match: /ELM327|OBDII|OBD2|OBD II|\bOBD\b/i, products: ["Generic ELM327 BLE", "unbranded clone"] },
    // Proprietary app-locked BLE — ATDD cannot drive (not ELM AT)
    { id: "bluedriver", brand: "BlueDriver", classId: "proprietary", match: /BLUEDRIVER/i, products: ["BlueDriver"] },
    { id: "thinkdiag", brand: "Thinkcar Thinkdiag", classId: "proprietary", match: /THINKDIAG|THINKCAR|THINKDIAG\+/i, products: ["Thinkdiag", "Thinkdiag+"] },
    { id: "autel", brand: "Autel", classId: "proprietary", match: /\bAUTEL\b|AP200|MAXIAP|MAXICOM/i, products: ["AP200", "MaxiAP", "MaxiCOM"] },
    { id: "launch", brand: "Launch", classId: "proprietary", match: /\bLAUNCH\b|CRP\d|DBSCAR|X431/i, products: ["Launch CRP", "DBScar", "X431"] },
    { id: "foxwell", brand: "Foxwell", classId: "proprietary", match: /FOXWELL/i, products: ["Foxwell NT", "Foxwell"] },
    {
      id: "innova-3020rs",
      brand: "Innova",
      classId: "investigate",
      supportTier: "restricted",
      driverId: "repair-sol-2",
      match: /INNOVA[\s-]*3020|3020\s*RS|FIXASSIST|CODEREADER/i,
      products: ["3020RS"],
      bluetoothType: "Bluetooth",
      hardwareRevision: null,
      firmware: null,
      serviceUuids: ["0000ffe0-0000-1000-8000-00805f9b34fb"],
      companionApp: "Repair Sol 2",
      pairsWithCompanionApp: "owner-reported",
      pairingMethod: "button to phone via Bluetooth",
      documentation:
        "Owner report, 2026-12-10: the Innova companion app is Repair Sol 2. The scanner pairs with a button to the phone via Bluetooth. Innova's own guide says a Settings pairing hides the tool from an app scan, and the iOS Bluetooth plugin skips peripherals that are already connected. The product page calls this tool FixAssist 3020RS. Field capture Build 73 session diag-mxoosnlo (2026-12-15): Apple BLE advertised CodeReader3AF for this Innova Repair Sol 2 / 3020RS tool. A Bluetooth name containing Innova, 3020RS, FixAssist, or CodeReader is this row. Dummy Diagnostics speaks the public Repair Sol 2 / VCI wire format on GATT FFE0 (notify FFE4, write FFE9) as an experimental listen+probe path. Encrypted handheld report blocks are not decoded into DTCs.",
      limitations:
        "Experimental Repair Sol 2 VCI probe only. No ELM AT, clear, or relearn. Encrypted HHT report payloads stay encrypted. Field-verified compatibility remains 0 until a 3020RS probe confirms GATT and replies.",
    },
    { id: "innova", brand: "Innova", classId: "proprietary", supportTier: "unsupported", match: /\bINNOVA\b/i, products: ["Innova"] },
    { id: "bosch", brand: "Bosch", classId: "proprietary", match: /\bBOSCH\b|ADS.?3/i, products: ["Bosch ADS", "Bosch BLE"] },
    { id: "topdon", brand: "TOPDON", classId: "proprietary", match: /\bTOPDON\b|TOPSCAN/i, products: ["TOPDON TopScan"] },
    { id: "mucar", brand: "MUCAR", classId: "proprietary", match: /\bMUCAR\b/i, products: ["MUCAR"] },
    { id: "xtool", brand: "XTOOL", classId: "proprietary", match: /\bXTOOL\b/i, products: ["XTOOL"] },
    { id: "anythink", brand: "Anythink / NT", classId: "proprietary", match: /ANYTHINK|NETA\s*DIAG/i, products: ["Anythink"] },
  ]);

  var BLE_NAME_PREFIXES = Object.freeze([
    "FIXD", "fixd", "OBD", "ELM", "VEEPEAK", "Veepeak", "Vgate", "VGATE",
    "OBDLink", "OBDLINK", "OBDII", "OBD2", "Kiwi", "BAFX", "Carista", "LELink",
    "iCar", "ICAR", "vLinker", "VLinker", "Scan", "Android-Vlink", "IOS-Vlink",
    "V-Link", "CN100", "DUN", "Konnwei", "KONNWEI", "ANCEL", "Autophix",
    "NEXAS", "MOTOPOWER", "Panlong", "BlueDriver", "Thinkdiag", "Autel",
    "LAUNCH", "Foxwell", "Innova", "CodeReader", "Biafao", "OBDII", "Mini", "Viecar",
    "WINGONEER", "OBDCheck", "TOPDON", "MUCAR", "XTOOL", "Bosch", "Eonon",
    "NaviSky", "OBDKey", "ScanXL", "Thinkcar", "AP200", "DBScar", "Carly",
  ]);

  /**
   * Honest protocol / OS notes. Field proof stays NOT_TESTED until measured.
   * BLE = Bluetooth Low Energy; Classic = Bluetooth Classic SPP (not equivalently
   * available to third-party iPhone apps).
   */
  var PROTOCOL_NOTES = Object.freeze({
    chassis: Object.freeze({
      protocol: "ELM327 AT + STN extended (OBDLink/Vgate class)",
      transportPreferred: "BLE",
      transportAlso: "Classic SPP on Android/desktop where OS allows",
      ios: "BLE when adapter exposes GATT UART",
      android: "BLE and often Classic",
      firmware: "Vendor STN/ELM firmware — ATDD sends AT only; no reflash",
      fieldProof: "NOT_TESTED in Cloud Agent; BEST EFFORT for chassis when ELM answers",
    }),
    fixd: Object.freeze({
      protocol: "ELM327-compatible AT over BLE (FIXD Sensor)",
      transportPreferred: "BLE",
      transportAlso: "none claimed",
      ios: "BLE",
      android: "BLE",
      firmware: "FIXD app-locked — ATDD does not reflash; ABS beyond FIXD app is PARTIAL",
      fieldProof: "Emissions path used in prior field logs; EBCM PARTIAL / NOT universally verified",
    }),
    generic: Object.freeze({
      protocol: "ELM327 AT (clone quality varies)",
      transportPreferred: "BLE",
      transportAlso: "Classic SPP on some clones (Android)",
      ios: "BLE only for clones that expose GATT",
      android: "BLE and/or Classic depending on dongle",
      firmware: "Unbranded ELM clones — identify via ATI; treat chassis as PARTIAL",
      fieldProof: "NOT_TESTED per SKU — generic fallback only",
    }),
    emissions: Object.freeze({
      protocol: "ELM327 AT or display-only HUD",
      transportPreferred: "BLE",
      transportAlso: "varies",
      ios: "BLE if GATT present",
      android: "varies",
      firmware: "HUD/display tools may not expose full AT for chassis",
      fieldProof: "Chassis unsupported by class",
    }),
    proprietary: Object.freeze({
      protocol: "Vendor app protocol (not ELM AT) — BlueDriver, Carly, Thinkcar, Autel, Launch, TOPDON, etc.",
      transportPreferred: "BLE to vendor app",
      transportAlso: "vendor-specific",
      ios: "Vendor app only — ATDD cannot drive",
      android: "Vendor app only — ATDD cannot drive",
      firmware: "Closed — ATDD refuses proprietary adapters honestly",
      fieldProof: "UNSUPPORTED for ATDD AT command path",
    }),
    investigate: Object.freeze({
      protocol:
        "Repair Sol 2 / Innova VCI when the scanner is innova-3020rs (experimental). Otherwise GATT discovery only.",
      transportPreferred: "BLE",
      transportAlso: "not claimed",
      ios: "Connect; Innova opens Repair Sol 2 listen+probe when FFE0/FFE4/FFE9 exist",
      android: "Connect; Innova opens Repair Sol 2 listen+probe when FFE0/FFE4/FFE9 exist",
      firmware: "Not recorded. This app does not read or write adapter firmware.",
      fieldProof: "NOT_TESTED on 3020RS. Sibling HHT VCI layout is public; encrypted reports stay undecoded.",
    }),
  });

  function classFeatures(classId) {
    return CLASS[classId] || CLASS.generic;
  }

  function supportTierFor(entry, classId) {
    if (entry && entry.supportTier) return entry.supportTier;
    if (classId === "proprietary") return "unsupported";
    if (classId === "investigate") return "restricted";
    return "experimental";
  }

  function driverIdFor(entry, classId) {
    if (entry && entry.driverId) return entry.driverId;
    if (classId === "investigate") return "discover-only";
    if (classId === "proprietary") return "refuse";
    return "elm-at";
  }

  function matchCatalogEntry(deviceName, identityText) {
    var raw = String(deviceName || "") + " " + String(identityText || "");
    var blob = raw.toUpperCase();
    // Innova is checked before the generic OBD/ELM row. A name such as
    // "INNOVA OBD" would otherwise become an ELM327 adapter.
    // CodeReader* is the Apple BLE advertisement seen for Repair Sol 2 / 3020RS
    // (Build 73 field export: CodeReader3AF).
    if (/INNOVA[\s-]*3020|3020\s*RS|FIXASSIST|CODEREADER/i.test(raw)) {
      for (var j = 0; j < CATALOG.length; j++) {
        if (CATALOG[j].id === "innova-3020rs") return CATALOG[j];
      }
    }
    if (/\bINNOVA\b/i.test(raw)) {
      for (var k = 0; k < CATALOG.length; k++) {
        if (CATALOG[k].id === "innova") return CATALOG[k];
      }
    }
    for (var i = 0; i < CATALOG.length; i++) {
      var entry = CATALOG[i];
      if (entry.id === "innova-3020rs" || entry.id === "innova") continue;
      if (entry.match.test(blob)) return entry;
    }
    return null;
  }

  function classify(deviceName, identityText) {
    var entry = matchCatalogEntry(deviceName, identityText);
    var classId = entry ? entry.classId : "generic";
    // Prefer STN/chassis hits before generic ELM327 catch-all.
    if (!entry || entry.id === "vgate_elm") {
      if (/OBDLINK|STN[0-9]|VGATE|ICAR\b|VLINKER|LELINK|KIWI|CARISTA|BIAFAO|KONNWEI/.test(
        (String(deviceName || "") + " " + String(identityText || "")).toUpperCase()
      )) {
        classId = "chassis";
        entry = entry || { id: "chassis", brand: "chassis-capable", classId: "chassis" };
      } else if (/\bFIXD\b/i.test(String(deviceName || "") + " " + String(identityText || ""))) {
        classId = "fixd";
        entry = { id: "fixd", brand: "FIXD", classId: "fixd" };
      }
    }
    var named = String(deviceName || "").trim() || String(identityText || "").trim();
    if (!entry && named && classId === "generic") {
      classId = "investigate";
      entry = {
        id: "unknown-ble",
        brand: "Unknown",
        classId: "investigate",
        supportTier: "restricted",
        driverId: "discover-only",
        products: [named],
        documentation: "No catalog row matches this Bluetooth name.",
        limitations: "Services may be logged. No diagnostic command is sent.",
      };
    }
    var features = classFeatures(classId);
    var id =
      classId === "chassis"
        ? "chassis"
        : classId === "fixd"
          ? "fixd"
          : classId === "proprietary"
            ? "proprietary"
            : classId === "emissions"
              ? "emissions"
              : classId === "investigate"
                ? "investigate"
                : "generic";
    var label =
      classId === "chassis"
        ? "chassis-capable (" + ((entry && entry.brand) || "OBDLink / Vgate / STN") + ")"
        : classId === "fixd"
          ? "FIXD-class (DUMMY DIAGNOSTICS ABS beyond FIXD app)"
          : classId === "proprietary"
            ? ((entry && entry.brand) || "Proprietary") + " — not ELM AT; ATDD cannot drive this tool"
            :       classId === "investigate"
              ? entry && entry.driverId === "repair-sol-2"
                ? "Innova — Repair Sol 2 VCI probe/listen; encrypted reports not decoded"
                : ((entry && entry.brand) || "Unknown") + " — discovery only; no diagnostic command is sent"
              : classId === "emissions"
                ? ((entry && entry.brand) || "Emissions-only") + " BLE reader"
                : "generic ELM-class" + (entry && entry.brand ? " (" + entry.brand + ")" : "");
    return Object.freeze({
      id: id,
      classId: classId,
      brand: (entry && entry.brand) || (id === "generic" ? "Generic ELM" : id),
      catalogId: entry ? entry.id : "generic_elm",
      label: label,
      absCapable: features.absCapable,
      ebcmReach: features.ebcmReach,
      features: features,
      supportTier: supportTierFor(entry, classId),
      driverId: driverIdFor(entry, classId),
      verified: false,
      hardwareRevision: entry && Object.prototype.hasOwnProperty.call(entry, "hardwareRevision") ? entry.hardwareRevision : null,
      firmware: entry && Object.prototype.hasOwnProperty.call(entry, "firmware") ? entry.firmware : null,
      bluetoothType: (entry && entry.bluetoothType) || null,
      serviceUuids: Object.freeze(entry && entry.serviceUuids ? entry.serviceUuids.slice() : []),
      documentation: (entry && entry.documentation) || null,
      limitations: (entry && entry.limitations) || null,
      companionApp: (entry && entry.companionApp) || null,
      pairsWithCompanionApp: (entry && entry.pairsWithCompanionApp) || null,
      pairingMethod: (entry && entry.pairingMethod) || null,
      products: entry && entry.products ? Object.freeze(entry.products.slice()) : Object.freeze(["Generic BLE OBD"]),
      protocolNotes: PROTOCOL_NOTES[classId] || PROTOCOL_NOTES.generic,
    });
  }

  function uiFeatures(profile, options) {
    var opts = options || {};
    var writes = opts.writesAllowed === true;
    var caseGate = opts.caseRelearnAllowed === true;
    var vehicleReady = opts.vehicleIdentified === true;
    var f = (profile && profile.features) || classFeatures((profile && profile.classId) || (profile && profile.id) || "generic");
    if (profile && profile.features) f = profile.features;
    else if (profile && profile.id) {
      if (profile.id === "chassis") f = CLASS.chassis;
      else if (profile.id === "fixd") f = CLASS.fixd;
      else if (profile.id === "proprietary") f = CLASS.proprietary;
      else if (profile.id === "investigate") f = CLASS.investigate;
      else if (profile.id === "emissions") f = CLASS.emissions;
      else f = CLASS.generic;
    }
    var elm = f.elmAt !== false;
    var scannerUi = {
      readCodes: elm && f.readCodes,
      probeAbs: elm && f.probeAbs && vehicleReady,
      clearEcm: elm && f.clearEcm && writes,
      clearBcm: elm && f.clearBcm && writes && vehicleReady,
      clearEbcm: elm && f.clearEbcm && writes && vehicleReady,
      clearDicDash: elm && f.clearDicDash && writes && vehicleReady,
      resetAbs: elm && f.resetAbs && writes && vehicleReady,
      resetTraction: elm && f.resetTraction && writes && vehicleReady,
      resetStabilitrak: elm && f.resetStabilitrak && writes && vehicleReady,
      tpmsGuide: elm && f.tpmsGuide !== false,
      caseRelearn: elm && f.caseRelearn && caseGate && vehicleReady,
      elmAt: elm,
      adapterReach: elm,
      stabilitrakPanel: elm && (f.resetStabilitrak || f.clearEbcm),
      manufacturerSpecific: elm && (f.clearBcm || f.resetStabilitrak),
    };
    var vehCaps = root.ATDDVehicleCapabilities;
    if (vehCaps && typeof vehCaps.andFeatures === "function" && opts.vehicle) {
      return vehCaps.andFeatures(scannerUi, vehCaps.featuresForVehicle(opts.vehicle));
    }
    if (vehCaps && typeof vehCaps.andFeatures === "function" && opts.vehicleFeatures) {
      return vehCaps.andFeatures(scannerUi, opts.vehicleFeatures);
    }
    return Object.freeze(scannerUi);
  }

  function capabilityMatrix(profile) {
    var p = profile || classify("", "");
    var f = p.features || classFeatures(p.classId || p.id);
    var id = p.id || "generic";
    var claim =
      id === "fixd"
        ? "PARTIAL — ATDD J1850+CAN beyond FIXD app; field accept not guaranteed on every truck"
        : id === "chassis"
          ? "BEST EFFORT — STN/OBDLink-class preferred for chassis"
          : id === "proprietary"
            ? "UNSUPPORTED — proprietary BLE app protocol (not ELM AT)"
            : id === "investigate"
              ? "RESTRICTED — Bluetooth discovery log only. No diagnostic command is sent. Not verified."
              : id === "emissions"
              ? "UNSUPPORTED for chassis — emissions Mode 03/04 only"
              : "BEST EFFORT — generic ELM; verify 54 accept before trusting a reset";
    var unsupported = [
      "TPMS new-sensor ID programming over ELM327/FIXD",
      "Steering angle sensor calibration write (OEM tool)",
      "Invented per-wheel speed PIDs without OEM documentation",
      "Unverified Mode AE Stabilitrak force-enable",
    ];
    if (id === "fixd" || id === "proprietary") {
      unsupported.unshift("FIXD / app-locked / proprietary dongle firmware reflash (no public bootloader)");
    }
    if (!f.probeAbs) unsupported.push("ABS / EBCM probe on this scanner class");
    if (!f.clearBcm) unsupported.push("BCM clear on this scanner class");
    if (!f.clearEbcm) unsupported.push("ABS / EBCM clear on this scanner class");
    if (p.catalogId === "innova-3020rs" || /innova/i.test(p.brand || "")) {
      unsupported.push(
        "Repair Sol 2 encrypted HHT report decode (ciphertext is logged, not turned into DTCs)",
      );
      unsupported.push("Innova clear / relearn / live PID drive (not claimed on handheld RS2 path)");
    }
    return Object.freeze({
      profileId: id,
      brand: p.brand || "",
      catalogId: p.catalogId || id,
      emissionsReadClear: !!f.readCodes && !!f.clearEcm,
      ebcmProbeClear: !!f.probeAbs && !!f.clearEbcm,
      ebcmClaim: claim,
      tpmsRelearnGuide: f.tpmsGuide !== false,
      tpmsSensorProgramming: false,
      steeringAngleCalibration: false,
      firmwareReflash: false,
      ui: f,
      unsupported: Object.freeze(unsupported),
    });
  }

  function adapterCompatibilityMatrix() {
    return CATALOG.map(function (entry) {
      var features = classFeatures(entry.classId);
      var notes = PROTOCOL_NOTES[entry.classId] || PROTOCOL_NOTES.generic;
      return Object.freeze({
        id: entry.id,
        brand: entry.brand,
        classId: entry.classId,
        products: Object.freeze((entry.products || []).slice()),
        elmAt: features.elmAt !== false,
        absCapable: features.absCapable,
        ebcmReach: features.ebcmReach,
        protocol: notes.protocol,
        ios: notes.ios,
        android: notes.android,
        fieldProof: notes.fieldProof,
        supportTier: supportTierFor(entry, entry.classId),
        driverId: driverIdFor(entry, entry.classId),
        verified: false,
        hardwareRevision: Object.prototype.hasOwnProperty.call(entry, "hardwareRevision") ? entry.hardwareRevision : null,
        firmware: Object.prototype.hasOwnProperty.call(entry, "firmware") ? entry.firmware : null,
        bluetoothType: entry.bluetoothType || null,
        serviceUuids: Object.freeze(entry.serviceUuids ? entry.serviceUuids.slice() : []),
        documentation: entry.documentation || null,
        limitations: entry.limitations || notes.fieldProof,
        companionApp: entry.companionApp || null,
      });
    });
  }

  var REMEMBER_KEY = "atdd.rememberedScanners";

  function readRemembered(storage) {
    if (!storage || typeof storage.getItem !== "function") return [];
    try {
      var parsed = JSON.parse(storage.getItem(REMEMBER_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (row) {
        return row && row.id && row.name;
      });
    } catch (err) {
      return [];
    }
  }

  function rememberScanner(storage, row) {
    if (!storage || typeof storage.setItem !== "function" || !row || !row.id || !row.name) {
      return readRemembered(storage);
    }
    var list = readRemembered(storage).filter(function (item) {
      return item.id !== row.id;
    });
    list.unshift({
      id: String(row.id),
      name: String(row.name),
      catalogId: row.catalogId || null,
      supportTier: row.supportTier || null,
      driverId: row.driverId || null,
    });
    if (list.length > 8) list.length = 8;
    storage.setItem(REMEMBER_KEY, JSON.stringify(list));
    return list;
  }

  function researchLedger() {
    var counts = { verified: 0, experimental: 0, restricted: 0, unsupported: 0 };
    var rows = CATALOG.map(function (entry) {
      var tier = supportTierFor(entry, entry.classId);
      counts[tier] += 1;
      var notes = PROTOCOL_NOTES[entry.classId] || PROTOCOL_NOTES.generic;
      return Object.freeze({
        manufacturer: entry.brand,
        model: (entry.products || []).join(", "),
        catalogId: entry.id,
        hardwareRevision: Object.prototype.hasOwnProperty.call(entry, "hardwareRevision") ? entry.hardwareRevision : null,
        firmware: Object.prototype.hasOwnProperty.call(entry, "firmware") ? entry.firmware : null,
        bluetoothType: entry.bluetoothType || null,
        serviceUuids: Object.freeze(entry.serviceUuids ? entry.serviceUuids.slice() : []),
        protocol: notes.protocol,
        ios: notes.ios,
        supportedModules: entry.classId === "investigate" || entry.classId === "proprietary" ? [] : null,
        supportTier: tier,
        driverId: driverIdFor(entry, entry.classId),
        verified: false,
        documentation: entry.documentation || null,
        limitations: entry.limitations || notes.fieldProof,
        companionApp: entry.companionApp || null,
      });
    });
    return Object.freeze({
      modelRows: rows.length,
      verifiedCompatibility: counts.verified,
      experimental: counts.experimental,
      restricted: counts.restricted,
      unsupported: counts.unsupported,
      implementedDrivers: Object.freeze(["elm-at", "discover-only", "repair-sol-2", "refuse"]),
      note:
        "Each row is a catalog identifier. verifiedCompatibility stays 0 until a physical vehicle confirms a command. Null hardware, firmware, and service UUID fields are not documented here and are not guessed.",
      rows: Object.freeze(rows),
    });
  }

  var api = {
    CLASS: CLASS,
    CATALOG: CATALOG,
    BLE_NAME_PREFIXES: BLE_NAME_PREFIXES,
    PROTOCOL_NOTES: PROTOCOL_NOTES,
    classFeatures: classFeatures,
    matchCatalogEntry: matchCatalogEntry,
    classify: classify,
    uiFeatures: uiFeatures,
    capabilityMatrix: capabilityMatrix,
    adapterCompatibilityMatrix: adapterCompatibilityMatrix,
    researchLedger: researchLedger,
    readRemembered: readRemembered,
    rememberScanner: rememberScanner,
    REMEMBER_KEY: REMEMBER_KEY,
    nameFilters: function () {
      return BLE_NAME_PREFIXES.map(function (p) {
        return { namePrefix: p };
      });
    },
  };

  root.ATDDBleAdapters = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
