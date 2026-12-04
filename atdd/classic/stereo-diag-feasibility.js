/* Stereo / Maestro / CarPlay diagnostic feasibility PoC — READ ONLY.
   Classifies interfaces from documented capability + optional BLE discovery.
   Never invents DTCs or claims stereo-sourced vehicle codes. */
(function (root) {
  "use strict";

  var PRIMARY_VEHICLE = Object.freeze({
    year: 2008,
    make: "GMC",
    model: "Sierra 1500 SLT",
    engine: "5.3L V8",
    highSpeedGmlan: Object.freeze([
      "BCM (gateway)",
      "ECM",
      "TCM",
      "EBCM/ABS",
      "VCIM",
      "4WD module (if equipped)"
    ]),
    lowSpeedGmlan: Object.freeze([
      "Radio (OEM position)",
      "IPC",
      "BCM",
      "HVAC",
      "TDM",
      "Amplifier / RSA / DRR (as equipped)"
    ]),
    dlc: Object.freeze({
      pin1: "Low-speed GMLAN",
      pin6_14: "High-speed GMLAN (CAN H/L)"
    }),
    source:
      "GM Data Link Communications Description and Operation — 2008 Sierra (service info)"
  });

  var STEREO = Object.freeze({
    model: "Pioneer AVH-2550NEX",
    bluetoothProfiles: Object.freeze(["HFP", "A2DP", "AVRCP", "SPP", "SSP"]),
    carplay: true,
    androidAuto: true,
    maestroOptional: true,
    phoneDiagApiDocumented: false,
    sources: Object.freeze([
      "https://usa.pioneer/products/avh-2550nex",
      "Pioneer AVH-2550NEX Operation Manual (iDatalink / Bluetooth sections)",
      "https://usa.pioneer/blogs/tech-tips/configuring-maestro-in-your-pioneer-nex-receiver"
    ])
  });

  var MAESTRO = Object.freeze({
    products: Object.freeze(["ADS-MRR (Maestro RR)", "ADS-MRR2 (Maestro RR2)"]),
    phoneBluetoothPurpose: "Weblink Maestro flashing / configuration only",
    publicDiagSdk: false,
    headUnitGauges: "When installed + flashed for vehicle+radio — displayed on head unit OEM Features",
    ownerInstallConfirmed: false,
    sources: Object.freeze([
      "https://www.idatalinkmaestro.com/en/products/maestro-rr2",
      "https://www.idatalinkmaestro.com/en/flashing-tools",
      "http://maestro.idatalink.com/support"
    ])
  });

  var NAME_CLASSIFIERS = Object.freeze([
    {
      id: "ble-obd",
      test: /\bFIXD\b|\bOBD\b|\bELM\b|\bVEEPEAK\b|\bVGATE\b|\bOBDLINK\b|\bICAR\b|\bKIWI\b|\bKONNWEI\b|\bVLINKER\b/i,
      label: "Likely BLE OBD-II adapter"
    },
    {
      id: "maestro-flash",
      test: /MAESTRO|IDATALINK|WEBLINK|ADS-?MRR/i,
      label: "Likely Maestro / Weblink flash target (not a DTC API)"
    },
    {
      id: "stereo-audio",
      test: /PIONEER|AVH-|NEX|CARPLAY|HEAD.?UNIT|STEREO/i,
      label: "Likely stereo / head-unit Bluetooth (phone/audio profiles)"
    }
  ]);

  function classifyDeviceName(name) {
    var text = String(name || "");
    for (var i = 0; i < NAME_CLASSIFIERS.length; i++) {
      if (NAME_CLASSIFIERS[i].test.test(text)) {
        return Object.freeze({
          classId: NAME_CLASSIFIERS[i].id,
          label: NAME_CLASSIFIERS[i].label,
          name: text
        });
      }
    }
    return Object.freeze({
      classId: "unknown-ble",
      label: "Unknown BLE device — not assumed to be a diagnostic source",
      name: text || "(unnamed)"
    });
  }

  function classifyGattServices(serviceUuids) {
    var list = (serviceUuids || []).map(function (u) {
      return String(u || "").toLowerCase();
    });
    var hints = [];
    list.forEach(function (u) {
      if (/fff0|ffe0|18f0|6e400001|ffe5/.test(u)) hints.push("uart-like-obd-candidate");
      if (/1800|1801|180a/.test(u)) hints.push("generic-gap-gatt");
      if (/111e|111f|110b|110c|110e/.test(u)) hints.push("classic-audio-or-handsfree-hint");
    });
    return Object.freeze({
      services: list.slice(),
      hints: Object.freeze(hints)
    });
  }

  function documentedVerdict() {
    return Object.freeze({
      stereoToPhoneDtcStream: false,
      reason:
        "Documented Pioneer Bluetooth profiles serve phone/audio. Vehicle gauges require optional Maestro and appear on the head unit, not as a third-party iPhone diagnostic API. Maestro RR2 Bluetooth is for flashing via Weblink Maestro. CarPlay does not expose GMLAN. 2008 Sierra factory radio is on low-speed GMLAN and does not present a BLE diagnostic endpoint.",
      nextLegitimatePaths: Object.freeze([
        "Keep BLE OBD adapters (FIXD / chassis-capable) as the production diagnostic path",
        "If Maestro is installed later: use head-unit gauges for convenience RPM/voltage/TPMS display — still compare DTCs against FIXD/OBDLink",
        "Optional Wi-Fi OBD transport module (architecture-ready)",
        "Do not buy Maestro solely for phone DTC reads without owner authorization — it does not replace OBD for Dummy Diagnostics"
      ])
    });
  }

  function buildFeasibilityReport(options) {
    var opts = options || {};
    var discoveries = opts.discoveries || [];
    var registry =
      root.ATDDVehicleTransportRegistry ||
      (typeof globalThis !== "undefined" ? globalThis.ATDDVehicleTransportRegistry : null);
    var transports = registry ? registry.TRANSPORTS.slice() : [];
    var classified = discoveries.map(function (d) {
      var byName = classifyDeviceName(d.name);
      var gatt = classifyGattServices(d.services || []);
      return Object.freeze({
        name: d.name || "(unnamed)",
        id: d.id || "",
        classification: byName,
        gatt: gatt,
        diagnosticClaim:
          byName.classId === "ble-obd"
            ? "CANDIDATE_OBD_ADAPTER"
            : "NOT_A_DOCUMENTED_VEHICLE_DTC_SOURCE"
      });
    });
    var obdHits = classified.filter(function (c) {
      return c.diagnosticClaim === "CANDIDATE_OBD_ADAPTER";
    });
    return Object.freeze({
      generatedAt: new Date().toISOString(),
      mode: "READ_ONLY_FEASIBILITY",
      vehicle: PRIMARY_VEHICLE,
      stereo: STEREO,
      maestro: MAESTRO,
      transports: transports,
      discoveries: classified,
      obdAdapterCandidates: obdHits.length,
      stereoSourcedDtcsClaimed: 0,
      fabricated: false,
      verdict: documentedVerdict(),
      comparisonToFixd:
        "Any stereo/Maestro path that cannot return Mode 03/chassis codes must be reported as NOT equivalent to FIXD. This report never copies FIXD codes onto a stereo session."
    });
  }

  function reportToText(report) {
    var r = report || buildFeasibilityReport({});
    var lines = [];
    lines.push("DUMMY DIAGNOSTICS — Stereo / Maestro diagnostic feasibility (READ ONLY)");
    lines.push("Generated: " + r.generatedAt);
    lines.push("");
    lines.push("Vehicle: " + r.vehicle.year + " " + r.vehicle.make + " " + r.vehicle.model + " " + r.vehicle.engine);
    lines.push("HS-GMLAN: " + r.vehicle.highSpeedGmlan.join(", "));
    lines.push("LS-GMLAN: " + r.vehicle.lowSpeedGmlan.join(", "));
    lines.push("DLC: pin1=" + r.vehicle.dlc.pin1 + "; pins6/14=" + r.vehicle.dlc.pin6_14);
    lines.push("");
    lines.push("Stereo: " + r.stereo.model);
    lines.push("BT profiles: " + r.stereo.bluetoothProfiles.join(", "));
    lines.push("Phone diagnostic API documented: " + String(r.stereo.phoneDiagApiDocumented));
    lines.push("");
    lines.push("Maestro: " + r.maestro.products.join(" / "));
    lines.push("Phone BT purpose: " + r.maestro.phoneBluetoothPurpose);
    lines.push("Public diag SDK: " + String(r.maestro.publicDiagSdk));
    lines.push("Owner install confirmed: " + String(r.maestro.ownerInstallConfirmed));
    lines.push("");
    lines.push("Transport matrix:");
    (r.transports || []).forEach(function (t) {
      lines.push(
        "- [" +
          t.status +
          "] " +
          t.id +
          " — readOnly=" +
          t.readOnlyFeasible +
          " — " +
          t.notes
      );
    });
    lines.push("");
    lines.push("BLE discoveries classified: " + (r.discoveries || []).length);
    (r.discoveries || []).forEach(function (d) {
      lines.push(
        "- " +
          d.name +
          " => " +
          d.classification.label +
          " / claim=" +
          d.diagnosticClaim
      );
    });
    lines.push("OBD adapter candidates seen: " + r.obdAdapterCandidates);
    lines.push(
      "stereoSourcedDtcsClaimed=" +
        r.stereoSourcedDtcsClaimed +
        " (Stereo-sourced DTCs claimed; must stay 0 without a documented API)"
    );
    lines.push("");
    lines.push("Verdict: stereoToPhoneDtcStream=" + r.verdict.stereoToPhoneDtcStream);
    lines.push(r.verdict.reason);
    lines.push("Next paths:");
    r.verdict.nextLegitimatePaths.forEach(function (p, i) {
      lines.push((i + 1) + ". " + p);
    });
    lines.push("");
    lines.push(r.comparisonToFixd);
    lines.push("Honesty: fabricated=" + String(r.fabricated));
    return lines.join("\n");
  }

  root.ATDDStereoDiagFeasibility = {
    PRIMARY_VEHICLE: PRIMARY_VEHICLE,
    STEREO: STEREO,
    MAESTRO: MAESTRO,
    classifyDeviceName: classifyDeviceName,
    classifyGattServices: classifyGattServices,
    documentedVerdict: documentedVerdict,
    buildFeasibilityReport: buildFeasibilityReport,
    reportToText: reportToText
  };
})(typeof window !== "undefined" ? window : globalThis);
