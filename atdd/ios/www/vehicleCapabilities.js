/**
 * Vehicle-side diagnostic capability matrix for DUMMY DIAGNOSTICS.
 * Intersected with scanner capabilities before any control is shown.
 * Missing / unverified vehicle functions stay false — never invent OEM commands.
 */
(function (root) {
  "use strict";

  var GM_MAKES = Object.freeze({
    chevrolet: true,
    gmc: true,
    cadillac: true,
    buick: true,
    pontiac: true,
    saturn: true,
    hummer: true,
    oldsmobile: true,
  });

  function normMake(make) {
    return String(make || "")
      .trim()
      .toLowerCase();
  }

  function isGmMake(make) {
    return !!GM_MAKES[normMake(make)];
  }

  function blankFeatures() {
    return {
      readCodes: false,
      probeAbs: false,
      clearEcm: false,
      clearBcm: false,
      clearEbcm: false,
      clearDicDash: false,
      resetAbs: false,
      resetTraction: false,
      resetStabilitrak: false,
      tpmsGuide: false,
      caseRelearn: false,
      throttleRelearn: false,
      steeringAngleCal: false,
      batteryRegister: false,
      oilReset: false,
      epbService: false,
      dpfRegen: false,
      srsAirbag: false,
      liveData: false,
      freezeFrame: false,
      emissionsReadiness: false,
      bidirectionalOem: false,
      manufacturerSpecific: false,
      stabilitrakPanel: false,
      adapterReach: true,
      elmAt: true,
    };
  }

  /**
   * Capabilities implied by the *identified* vehicle only.
   * Does not grant permission to write — UI still requires scanner + gates + verification.
   */
  function featuresForVehicle(vehicle) {
    var v = vehicle || {};
    var identified =
      v.confidence && v.confidence !== "none" && v.source !== "unidentified"
        ? true
        : !!(v.vin && String(v.vin).length === 17);
    var f = blankFeatures();
    var unavailable = [];

    // Always explain OEM-only / unverified ATDD paths.
    [
      ["srsAirbag", "Airbag/SRS diagnostics — OEM tool / verified UDS path NOT_IN_BUNDLE"],
      ["steeringAngleCal", "Steering angle calibration write — OEM procedure only"],
      ["batteryRegister", "Battery registration — manufacturer tool NOT_IN_BUNDLE"],
      ["oilReset", "Oil / maintenance reset via OBD — not claimed without vehicle-verified procedure"],
      ["epbService", "Electronic parking brake service mode — OEM tool NOT_IN_BUNDLE"],
      ["dpfRegen", "DPF regeneration command — OEM / dealer path NOT_IN_BUNDLE"],
      ["throttleRelearn", "Throttle body relearn write — not claimed without verified procedure"],
      ["bidirectionalOem", "Manufacturer bidirectional controls — not assumed from module read"],
    ].forEach(function (pair) {
      unavailable.push(pair[1]);
    });

    if (!identified) {
      f.readCodes = true;
      f.clearEcm = true; // still gated by writes + scanner
      f.tpmsGuide = true;
      f.liveData = true;
      f.freezeFrame = true;
      f.emissionsReadiness = true;
      unavailable.push(
        "Chassis / ABS / BCM / Stabilitrak controls hidden until the vehicle is identified (VIN or manual catalog pick)"
      );
      return Object.freeze({
        identified: false,
        makeFamily: "unknown",
        features: Object.freeze(f),
        unavailable: Object.freeze(unavailable),
        notes: Object.freeze([
          "Vehicle not identified — never assume platform addressing or module map",
        ]),
      });
    }

    var gm = isGmMake(v.make);
    f.readCodes = true;
    f.clearEcm = true;
    f.probeAbs = true;
    f.clearEbcm = true;
    f.resetAbs = true;
    f.resetTraction = true;
    f.tpmsGuide = true;
    f.liveData = true;
    f.freezeFrame = true;
    f.emissionsReadiness = true;
    f.caseRelearn = gm; // still requires release gate + scanner
    f.clearBcm = gm;
    f.clearDicDash = gm;
    f.resetStabilitrak = gm;
    f.stabilitrakPanel = gm;
    f.manufacturerSpecific = gm;

    if (!gm) {
      unavailable.push(
        "GM Stabilitrak / DIC / BCM clear paths are not offered for non-GM makes (no assumed addressing)"
      );
      unavailable.push(
        "CASE / cam-crank relearn path is GM-oriented in this build — not offered for other makes"
      );
    }

    unavailable.push(
      "Reading a module never grants permission to reset or program it — clear/reset still need accept + verified re-read"
    );

    return Object.freeze({
      identified: true,
      makeFamily: gm ? "gm" : "generic",
      features: Object.freeze(f),
      unavailable: Object.freeze(unavailable),
      notes: Object.freeze([
        gm
          ? "GM-family vehicle — chassis candidates remain unverified until the module answers this session"
          : "Non-GM vehicle — emissions + best-effort ABS probe only; no invented OEM writes",
      ]),
    });
  }

  function andFeatures(scannerUi, vehicleFeat) {
    var s = scannerUi || {};
    var v = (vehicleFeat && vehicleFeat.features) || blankFeatures();
    function both(key) {
      return s[key] === true && v[key] === true;
    }
    return Object.freeze({
      readCodes: both("readCodes") || (s.readCodes === true && v.readCodes === true),
      probeAbs: both("probeAbs"),
      clearEcm: both("clearEcm"),
      clearBcm: both("clearBcm"),
      clearEbcm: both("clearEbcm"),
      clearDicDash: both("clearDicDash"),
      resetAbs: both("resetAbs"),
      resetTraction: both("resetTraction"),
      resetStabilitrak: both("resetStabilitrak"),
      tpmsGuide: s.tpmsGuide !== false && v.tpmsGuide === true,
      caseRelearn: both("caseRelearn"),
      elmAt: s.elmAt !== false,
      adapterReach: s.adapterReach !== false,
      stabilitrakPanel: both("stabilitrakPanel") || both("resetStabilitrak"),
      liveData: v.liveData === true && s.elmAt !== false,
      freezeFrame: v.freezeFrame === true && s.elmAt !== false,
      emissionsReadiness: v.emissionsReadiness === true && s.elmAt !== false,
      srsAirbag: false,
      throttleRelearn: false,
      steeringAngleCal: false,
      batteryRegister: false,
      oilReset: false,
      epbService: false,
      dpfRegen: false,
      bidirectionalOem: false,
      manufacturerSpecific: both("manufacturerSpecific"),
    });
  }

  function compatibilityReport(profile, vehicle, options) {
    var opts = options || {};
    var vehicleCaps = featuresForVehicle(vehicle);
    var ble = root.ATDDBleAdapters;
    var scannerUi =
      ble && typeof ble.uiFeatures === "function"
        ? ble.uiFeatures(profile || { id: "generic" }, {
            writesAllowed: opts.writesAllowed === true,
            caseRelearnAllowed: opts.caseRelearnAllowed === true,
            vehicleIdentified: vehicleCaps.identified,
          })
        : {};
    var intersected = andFeatures(scannerUi, vehicleCaps);
    var scanMatrix =
      ble && typeof ble.capabilityMatrix === "function"
        ? ble.capabilityMatrix(profile || { id: "generic" })
        : null;
    var hidden = [];
    Object.keys(intersected).forEach(function (key) {
      if (intersected[key] === false) hidden.push(key);
    });
    return Object.freeze({
      vehicleLabel: (vehicle && vehicle.label) || "Unknown vehicle",
      vehicleIdentified: vehicleCaps.identified,
      makeFamily: vehicleCaps.makeFamily,
      scannerLabel: (profile && profile.label) || (profile && profile.id) || "not connected",
      scannerId: (profile && profile.id) || "",
      ebcmClaim: (scanMatrix && scanMatrix.ebcmClaim) || "",
      ui: intersected,
      hiddenControls: Object.freeze(hidden),
      unavailable: Object.freeze(
        [].concat(
          (scanMatrix && scanMatrix.unsupported) || [],
          vehicleCaps.unavailable || []
        )
      ),
      notes: vehicleCaps.notes,
      rule: "Controls require BOTH scanner support and vehicle support; module read ≠ reset permission",
    });
  }

  var api = {
    GM_MAKES: GM_MAKES,
    isGmMake: isGmMake,
    featuresForVehicle: featuresForVehicle,
    andFeatures: andFeatures,
    compatibilityReport: compatibilityReport,
  };

  root.ATDDVehicleCapabilities = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
