/* TPMS relearn / programming guidance for DUMMY DIAGNOSTICS.
   Vehicle-specific procedures from GM owner's-manual style steps.
   Does not invent sensor IDs or claim scanner programming without compatible hardware. */
(function (root) {
  "use strict";

  var SIERRA_2008 = Object.freeze({
    id: "gmc-sierra-2008",
    label: "2008 GMC Sierra 1500",
    system: "Direct TPMS (valve-stem sensors)",
    relearnExistingSupported: true,
    programNewSensorsWithElm: false,
    positions: Object.freeze([
      { id: "lf", label: "Left Front (driver)", order: 1 },
      { id: "rf", label: "Right Front (passenger)", order: 2 },
      { id: "rr", label: "Right Rear", order: 3 },
      { id: "lr", label: "Left Rear", order: 4 }
    ]),
    distinction: Object.freeze({
      relearn:
        "Relearn matches already-installed sensors to LF → RF → RR → LR after rotation, spare swap, or battery disconnect. No new sensor ID write is required.",
      program:
        "Programming new sensors writes fresh IDs into the BCM/RCDLR. That needs a TPMS activation tool or OEM-capable programmer. Generic ELM327 / FIXD cannot program new sensors — do not pretend otherwise."
    }),
    keyFobSteps: Object.freeze([
      "Set the parking brake. Inflate all four tires (and spare if equipped) to the door-jamb placard.",
      "Ignition ON / RUN, engine OFF (not ACC).",
      "On the key fob, press and hold LOCK and UNLOCK together about 5 seconds until the horn honks twice and DIC shows TIRE LEARNING ACTIVE.",
      "Start at Left Front: remove the valve cap and raise or lower pressure 5–10 seconds (up to ~30s) until one horn chirp confirms that position.",
      "Repeat for Right Front, then Right Rear, then Left Rear. After Left Rear, the horn honks twice and TIRE LEARNING ACTIVE goes off.",
      "Ignition OFF. Set all tires back to placard pressure and reinstall valve caps."
    ]),
    dicSteps: Object.freeze([
      "Parking brake on. Ignition ON / RUN, engine OFF.",
      "Press the DIC Vehicle Information button until PRESS ✓ TO RELEARN TIRE POSITIONS (wording may vary slightly).",
      "Hold ✓ until the horn honks twice and TIRE LEARNING ACTIVE appears.",
      "Activate sensors LF → RF → RR → LR by pressure change (or a TPMS trigger tool). One chirp per corner; two chirps after Left Rear.",
      "Ignition OFF. Set placard pressures."
    ]),
    scannerAssisted: Object.freeze({
      supported: false,
      reason:
        "Scanner-assisted OBD TPMS ID write needs a dedicated TPMS programmer (ATEQ-class / OEM). FIXD and generic ELM327 BLE adapters used by DUMMY DIAGNOSTICS do not support verified TPMS sensor programming on this truck.",
      whatAppDoes:
        "DUMMY DIAGNOSTICS guides the manual key-fob / DIC relearn, shows tire positions, and logs success only after you confirm horn chirps — it does not invent sensor IDs."
    }),
    troubleshooting: Object.freeze([
      "You have about 2 minutes for the first sensor and about 5 minutes for all four. If the process times out, restart from key-fob / DIC entry.",
      "Two horn chirps before all four corners means the learn aborted — start over.",
      "A blinking TPMS lamp after rotation usually means positions were not relearned — run the key-fob procedure.",
      "A solid TPMS lamp with correct pressures can mean a dead sensor battery — relearn will not revive a dead sensor; replace then relearn.",
      "Metal valve stems / aftermarket wheels need compatible clamp-in sensors; wrong frequency sensors will not chirp."
    ]),
    successCriteria: Object.freeze([
      "Horn chirped once at each of LF, RF, RR.",
      "Horn chirped twice after LR and TIRE LEARNING ACTIVE cleared.",
      "Ignition cycled OFF then ON; TPMS lamp is off with placard pressures set."
    ])
  });

  function procedureForVehicle(vehicleLabel) {
    var blob = String(vehicleLabel || "").toUpperCase();
    if (/SIERRA|SILVERADO|AVALANCHE|TAHOE|SUBURBAN|YUKON|ESCALADE/.test(blob) || /200[789]|201[0-3]/.test(blob)) {
      return SIERRA_2008;
    }
    return SIERRA_2008;
  }

  function tireMapSvg() {
    return [
      '<svg class="tpms-tire-map" viewBox="0 0 280 200" role="img" aria-label="Tire positions LF RF RR LR">',
      '<rect x="70" y="20" width="140" height="160" rx="18" fill="none" stroke="currentColor" stroke-width="3"/>',
      '<text x="140" y="105" text-anchor="middle" font-size="12" fill="currentColor">CAB</text>',
      '<g font-size="13" font-weight="700" fill="currentColor">',
      '<rect x="18" y="28" width="44" height="36" rx="8" fill="none" stroke="currentColor"/>',
      '<text x="40" y="50" text-anchor="middle">1 LF</text>',
      '<rect x="218" y="28" width="44" height="36" rx="8" fill="none" stroke="currentColor"/>',
      '<text x="240" y="50" text-anchor="middle">2 RF</text>',
      '<rect x="218" y="136" width="44" height="36" rx="8" fill="none" stroke="currentColor"/>',
      '<text x="240" y="158" text-anchor="middle">3 RR</text>',
      '<rect x="18" y="136" width="44" height="36" rx="8" fill="none" stroke="currentColor"/>',
      '<text x="40" y="158" text-anchor="middle">4 LR</text>',
      "</g></svg>"
    ].join("");
  }

  root.ATDDTpmsRelearn = {
    SIERRA_2008: SIERRA_2008,
    procedureForVehicle: procedureForVehicle,
    tireMapSvg: tireMapSvg
  };
})(typeof window !== "undefined" ? window : globalThis);
