/* App Store candidate release gates. No secrets. */
(function (root) {
  root.ATDD_RELEASE_GATES = {
    marketing_version: "1.2.0",
    channel: "app-store-candidate",
    // Field vehicle verification is UNVERIFIED as of this package. Keep writes off for App Store.
    allow_unverified_vehicle_writes: false,
    allow_mode_04_clear: false,
    allow_module_clears: false,
    allow_case_relearn: false,
    notes:
      "Re-enable only after Michael records physical vehicle + adapter proof and explicitly approves an App Store or TestFlight candidate that ships writes.",
  };
})(typeof window !== "undefined" ? window : globalThis);
