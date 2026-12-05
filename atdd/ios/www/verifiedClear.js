/**
 * Verified module-clear helpers for ATDD.
 *
 * Build 58 / pre-fix Probe-only path defects this module exists to catch:
 * 1. Missing ATDD_RELEASE_GATES must fail closed (clears off), never fail open.
 * 2. A clear-accept from the wrong module ID must not count for the target.
 * 3. Clear success requires an attributed accept AND a post-clear re-read of
 *    the same module with zero codes — Mode 03/07 emissions rescans alone are
 *    not enough for ABS/BCM/DIC clears.
 * 4. Codes that come straight back are "returned" (active faults), not cleared.
 * 5. Silence after clear is unverifiable — never reported as success.
 *
 * Hardware NOT_TESTED. Owner-authorized testflight-field flips writes on;
 * probe-only / App Store candidates and missing gates stay fail-closed.
 */
(function (root) {
  "use strict";

  function normalizeCodes(codes) {
    var out = [];
    (codes || []).forEach(function (c) {
      var n = String(c == null ? "" : c).trim().toUpperCase();
      if (n && out.indexOf(n) === -1) out.push(n);
    });
    return out;
  }

  /**
   * Gate helper shared by classic bluetooth + iPhone scanner.
   * Empty / missing gates object → writes OFF.
   */
  function vehicleWritesAllowedFromGates(gates) {
    if (!gates || typeof gates !== "object") return false;
    if (!Object.keys(gates).length) return false;
    if (gates.channel === "app-store-candidate" || gates.channel === "testflight-probe-only") {
      return gates.allow_unverified_vehicle_writes === true;
    }
    if (Object.prototype.hasOwnProperty.call(gates, "allow_unverified_vehicle_writes")) {
      return gates.allow_unverified_vehicle_writes === true;
    }
    return false;
  }

  /**
   * @param {object} opts
   * @param {boolean} opts.accepted — attributed clear-accept for THIS module
   * @param {string[]} [opts.beforeCodes]
   * @param {string[]} [opts.afterCodes]
   * @param {boolean} opts.reReadOk — module answered the post-clear re-read on its own ID
   * @param {string} [opts.moduleLabel]
   */
  function evaluateVerifiedClear(opts) {
    opts = opts || {};
    var label = opts.moduleLabel || opts.label || "module";
    var accepted = opts.accepted === true;
    var before = normalizeCodes(opts.beforeCodes);
    var after = normalizeCodes(opts.afterCodes);
    var reReadOk = opts.reReadOk === true;

    if (!accepted) {
      return Object.freeze({
        ok: false,
        status: "no-accept",
        message:
          label + " did not return an attributed clear-accept. Not reporting success.",
        returnedCodes: after.slice(),
        beforeCodes: before,
        afterCodes: after
      });
    }
    if (!reReadOk) {
      return Object.freeze({
        ok: false,
        status: "unverifiable",
        message:
          label +
          " clear-accept was seen, but the module did not answer the post-clear re-read on its expected ID. Not reporting success.",
        returnedCodes: after.slice(),
        beforeCodes: before,
        afterCodes: after
      });
    }
    if (after.length) {
      return Object.freeze({
        ok: false,
        status: "returned",
        message:
          label +
          " clear-accept verified, but codes returned on re-read: " +
          after.join(", ") +
          ". Active faults need repair first — reporting returned, not cleared.",
        returnedCodes: after.slice(),
        beforeCodes: before,
        afterCodes: after
      });
    }
    return Object.freeze({
      ok: true,
      status: "cleared",
      message:
        label + " clear-accept verified and post-clear re-read shows zero codes.",
      returnedCodes: [],
      beforeCodes: before,
      afterCodes: after
    });
  }

  /**
   * Extract DTC strings from Mode 03/07-style or UDS/J1850 clear-path replies
   * using ATDDVehicleScan parsers when available.
   */
  function codesFromClearReadReplies(api, replies) {
    var codes = [];
    var sawData = false;
    (replies || []).forEach(function (raw) {
      var text = String(raw || "");
      if (!text.trim()) return;
      if (/\bNO DATA\b|\bUNABLE TO CONNECT\b|\b\?\b/i.test(text) && !/[0-9A-F]{2}/i.test(text.replace(/\s+/g, ""))) {
        return;
      }
      if (api && typeof api.parseMode03StyleCodes === "function") {
        var parsed = api.parseMode03StyleCodes(text);
        if (parsed && parsed.codes && parsed.codes.length) {
          sawData = true;
          parsed.codes.forEach(function (c) {
            if (codes.indexOf(c) === -1) codes.push(c);
          });
          return;
        }
      }
      if (api && typeof api.parseElmReply === "function" && typeof api.interpretPayload === "function") {
        api.parseElmReply(text).forEach(function (message) {
          if (message.kind !== "data") return;
          sawData = true;
          var interpreted = api.interpretPayload(message.bytes);
          if (!interpreted) return;
          if (interpreted.type === "dtc" && interpreted.codes) {
            interpreted.codes.forEach(function (c) {
              if (codes.indexOf(c) === -1) codes.push(c);
            });
          }
          if (interpreted.type === "module" && interpreted.records) {
            interpreted.records.forEach(function (row) {
              if (row && row.code && codes.indexOf(row.code) === -1) codes.push(row.code);
            });
          }
        });
      }
    });
    return Object.freeze({ codes: Object.freeze(codes.slice()), sawData: sawData });
  }

  /**
   * True when a clear-accept frame is attributed to the expected module response ID.
   * Falls back to unattributed clearAccepted only when no expected ID is known.
   */
  function attributedClearAccepted(api, reply, node) {
    if (!api || typeof api.clearAcceptFrames !== "function") {
      if (api && typeof api.clearAccepted === "function") return api.clearAccepted(reply) === true;
      return false;
    }
    var expected =
      (node && (node.response || node.usdtResponse || node.uudtResponse)) || null;
    if (expected) {
      return api.clearAcceptFrames(reply, expected).length > 0;
    }
    // No expected ID: still require a real service-byte frame, never bare OK.
    return api.clearAcceptFrames(reply).length > 0;
  }

  root.ATDDVerifiedClear = {
    vehicleWritesAllowedFromGates: vehicleWritesAllowedFromGates,
    evaluateVerifiedClear: evaluateVerifiedClear,
    normalizeCodes: normalizeCodes,
    codesFromClearReadReplies: codesFromClearReadReplies,
    attributedClearAccepted: attributedClearAccepted
  };
})(typeof window !== "undefined" ? window : globalThis);
