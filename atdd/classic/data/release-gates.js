/* Release gates. No secrets. Legal/disclosure HTML pack is independent of these flags. */
(function (root) {
  root.ATDD_RELEASE_GATES = {
    marketing_version: "1.2.0",
    channel: "testflight-field",
    // Build 52/53 App Store-candidate gates hid Clear ECM/BCM/ABS/DIC + relearn and
    // made the installed TestFlight build feel broken. Re-enable for field TestFlight.
    // Flip channel to "app-store-candidate" and set these false only for a true ASC cut.
    allow_unverified_vehicle_writes: true,
    allow_mode_04_clear: true,
    allow_module_clears: true,
    allow_case_relearn: true,
    notes:
      "TestFlight field build: vehicle writes re-enabled after ASC-candidate gating in builds 52–53. Keep privacy/terms/disclaimer/legal docs. Disable writes again only when Michael explicitly requests an App Store submission candidate.",
  };
})(typeof window !== "undefined" ? window : globalThis);
