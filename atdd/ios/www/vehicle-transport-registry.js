/* Modular vehicle communication transports for DUMMY DIAGNOSTICS.
   Feasibility registry — read-only classification. No ECU writes. */
(function (root) {
  "use strict";

  var TRANSPORTS = Object.freeze([
    Object.freeze({
      id: "ble-obd",
      label: "Bluetooth LE OBD-II adapter",
      status: "PRODUCTION",
      readOnlyFeasible: true,
      writeFeasible: "FIELD_GATED",
      notes:
        "Primary Dummy Diagnostics path (FIXD / Veepeak / Vgate / OBDLink / generic ELM). Proven for emissions; EBCM PARTIAL depending on adapter."
    }),
    Object.freeze({
      id: "wifi-obd",
      label: "Wi-Fi OBD-II adapter",
      status: "ARCHITECTURE_READY",
      readOnlyFeasible: true,
      writeFeasible: "FIELD_GATED",
      notes:
        "ELM AT over TCP (typically 192.168.0.10:35000). Not yet wired in Cap iOS shell; keep as modular transport."
    }),
    Object.freeze({
      id: "usb-diag",
      label: "USB diagnostic interface",
      status: "LIMITED_ON_IPHONE",
      readOnlyFeasible: false,
      writeFeasible: false,
      notes:
        "iPhone has no general USB host API for arbitrary OBD cables. Authorized MFi accessories only. Android/desktop may differ."
    }),
    Object.freeze({
      id: "stereo-maestro",
      label: "Aftermarket stereo + iDatalink Maestro",
      status: "HEAD_UNIT_ONLY",
      readOnlyFeasible: false,
      writeFeasible: false,
      notes:
        "Maestro can feed gauges/vehicle info to a compatible Pioneer NEX head unit. Phone Bluetooth to the stereo is HFP/A2DP/AVRCP/SPP for phone/audio — not a documented DTC API. Maestro RR2 Bluetooth is for Weblink flashing only."
    }),
    Object.freeze({
      id: "stereo-bluetooth-direct",
      label: "Stereo Bluetooth as diagnostic gateway",
      status: "NOT_SUPPORTED_DOCUMENTED",
      readOnlyFeasible: false,
      writeFeasible: false,
      notes:
        "Pioneer AVH-2550NEX docs do not expose vehicle GMLAN/OBD diagnostic services to third-party iPhone apps over Bluetooth."
    }),
    Object.freeze({
      id: "carplay-aa",
      label: "Apple CarPlay / Android Auto vehicle bus",
      status: "NOT_A_DIAG_BUS",
      readOnlyFeasible: false,
      writeFeasible: false,
      notes:
        "CarPlay/AA project phone apps; OBD apps still need a phone-connected adapter. They do not grant access to the truck’s GMLAN through the stereo."
    }),
    Object.freeze({
      id: "oem-api",
      label: "Manufacturer cloud / OEM diagnostic API",
      status: "RESEARCH",
      readOnlyFeasible: false,
      writeFeasible: false,
      notes:
        "No free public GM API for 2008 Sierra owner diagnostics without paid/subscribed telematics. Do not purchase without owner authorization."
    }),
    Object.freeze({
      id: "direct-vehicle-bt",
      label: "Factory vehicle Bluetooth diagnostics",
      status: "NOT_ON_2008_SIERRA",
      readOnlyFeasible: false,
      writeFeasible: false,
      notes:
        "2008 Sierra has no factory BLE diagnostic service. Radio sits on low-speed GMLAN; ECM/TCM/EBCM on high-speed GMLAN via BCM gateway — access is through DLC or a wired bus interface (scan tool / Maestro / OBD dongle)."
    })
  ]);

  function byId(id) {
    for (var i = 0; i < TRANSPORTS.length; i++) {
      if (TRANSPORTS[i].id === id) return TRANSPORTS[i];
    }
    return null;
  }

  function productionTransports() {
    return TRANSPORTS.filter(function (t) {
      return t.status === "PRODUCTION";
    });
  }

  function readOnlyCandidates() {
    return TRANSPORTS.filter(function (t) {
      return t.readOnlyFeasible === true;
    });
  }

  root.ATDDVehicleTransportRegistry = {
    TRANSPORTS: TRANSPORTS,
    byId: byId,
    productionTransports: productionTransports,
    readOnlyCandidates: readOnlyCandidates
  };
})(typeof window !== "undefined" ? window : globalThis);
