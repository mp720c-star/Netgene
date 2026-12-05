/* Release gates. No secrets. Legal/disclosure HTML pack is independent of these flags. */
(function (root) {
  root.ATDD_RELEASE_GATES = {
    marketing_version: "1.2.0",
    channel: "testflight-probe-only",
    // Probe-only field candidate after Claude GMLAN module-ID fix: module clears and
    // CASE relearn stay disabled until the owner confirms module IDs on the 2008 Sierra.
    allow_unverified_vehicle_writes: false,
    allow_mode_04_clear: false,
    allow_module_clears: false,
    allow_case_relearn: false,
    notes:
      "Probe-only TestFlight candidate: GMLAN read-only discovery enabled; unverified clears/relearns disabled. Re-enable writes only after owner field confirmation of module response IDs.",
  };
})(typeof window !== "undefined" ? window : globalThis);
