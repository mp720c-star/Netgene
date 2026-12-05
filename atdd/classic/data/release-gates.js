/* Release gates. No secrets. Legal/disclosure HTML pack is independent of these flags. */
(function (root) {
  root.ATDD_RELEASE_GATES = {
    marketing_version: "1.2.0",
    channel: "testflight-field",
    // Owner-authorized private TestFlight: verified clears / chassis reset / DIC clear
    // enabled after Build 58 probe-only field report (scan only; no clear/reset/DIC).
    // Cam / crank CASE relearn stays disabled (GMT900 J1850 path still unverified).
    allow_unverified_vehicle_writes: true,
    allow_mode_04_clear: true,
    allow_module_clears: true,
    allow_case_relearn: false,
    notes:
      "Private TestFlight field candidate: verified module clears and chassis/DIC reset enabled. CASE relearn remains disabled until GMT900 Mode AE is verified.",
  };
})(typeof window !== "undefined" ? window : globalThis);
