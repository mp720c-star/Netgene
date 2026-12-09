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
   * @param {boolean} opts.reReadOk — module answered with a complete positive DTC-list re-read
   * @param {boolean} [opts.negativeResponse] — post-clear re-read was a negative ECU response
   * @param {string} [opts.moduleLabel]
   */
  function evaluateVerifiedClear(opts) {
    opts = opts || {};
    var label = opts.moduleLabel || opts.label || "module";
    var accepted = opts.accepted === true;
    var before = normalizeCodes(opts.beforeCodes);
    var after = normalizeCodes(opts.afterCodes);
    var reReadOk = opts.reReadOk === true;
    var negativeResponse = opts.negativeResponse === true;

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
    if (negativeResponse) {
      return Object.freeze({
        ok: false,
        status: "negative",
        message:
          label +
          " clear-accept was seen, but the post-clear re-read returned a negative ECU response (7F…). Not reporting success.",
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
          " clear-accept was seen, but the module did not return a complete positive DTC-list on post-clear re-read (NO DATA / STOPPED / CAN ERROR / OK / echo / malformed are not success). Not reporting success.",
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

  function isRejectedClearReadText(text) {
    var raw = String(text || "");
    if (!raw.trim()) return true;
    if (typeof globalThis !== "undefined" && globalThis.ATDDVehicleScan) {
      var api = globalThis.ATDDVehicleScan;
      if (typeof api.isNonDiagnosticAdapterReply === "function" && api.isNonDiagnosticAdapterReply(raw)) {
        return true;
      }
    }
    var upper = raw.toUpperCase().replace(/>/g, " ").replace(/\s+/g, " ").trim();
    if (!upper || upper === "?" || upper === "OK" || /^OK( OK)*$/.test(upper)) return true;
    if (/^SEARCHING/.test(upper)) return true;
    if (/^(AT[A-Z0-9]+)$/.test(upper.replace(/\s+/g, ""))) return true;
    return /\bNO DATA\b|\bSTOPPED\b|\bCAN ERROR\b|\bBUS INIT\b|\bUNABLE TO CONNECT\b|\bBUFFER FULL\b/.test(
      upper
    );
  }

  /**
   * Extract DTC strings from Mode 03/07-style or UDS/J1850 clear-path replies
   * using ATDDVehicleScan parsers when available.
   * Never treats NO DATA / STOPPED / CAN ERROR / OK / echoes / negatives as codes.
   */
  function codesFromClearReadReplies(api, replies) {
    var codes = [];
    var sawData = false;
    var sawNegative = false;
    var sawValidDtcList = false;
    (replies || []).forEach(function (raw) {
      var text = String(raw || "");
      if (!text.trim()) return;
      if (isRejectedClearReadText(text)) return;
      if (api && typeof api.replyHasNegativeResponse === "function" && api.replyHasNegativeResponse(text)) {
        sawNegative = true;
      }
      if (api && typeof api.isValidPostClearModuleRead === "function" && api.isValidPostClearModuleRead(text)) {
        sawValidDtcList = true;
        sawData = true;
      }
      if (api && typeof api.parseMode03StyleCodes === "function") {
        var parsed = api.parseMode03StyleCodes(text);
        if (parsed && parsed.sawNegative) sawNegative = true;
        if (parsed && parsed.codes && parsed.codes.length) {
          sawData = true;
          parsed.codes.forEach(function (c) {
            if (codes.indexOf(c) === -1) codes.push(c);
          });
          return;
        }
        if (parsed && parsed.endOfListSeen) {
          sawData = true;
          sawValidDtcList = true;
        }
      }
      if (api && typeof api.parseElmReply === "function" && typeof api.interpretPayload === "function") {
        api.parseElmReply(text).forEach(function (message) {
          if (message.kind !== "data") return;
          var interpreted = api.interpretPayload(message.bytes);
          if (!interpreted) return;
          if (interpreted.type === "negative") {
            sawNegative = true;
            return;
          }
          sawData = true;
          if (interpreted.type === "dtc" && interpreted.codes) {
            sawValidDtcList = true;
            interpreted.codes.forEach(function (c) {
              if (codes.indexOf(c) === -1) codes.push(c);
            });
          }
          if (interpreted.type === "uds" && interpreted.records) {
            sawValidDtcList = true;
            interpreted.records.forEach(function (row) {
              if (row && row.code && codes.indexOf(row.code) === -1) codes.push(row.code);
            });
          }
          if (interpreted.type === "module" && interpreted.records) {
            sawValidDtcList = true;
            interpreted.records.forEach(function (row) {
              if (row && row.code && codes.indexOf(row.code) === -1) codes.push(row.code);
            });
          }
        });
      }
    });
    return Object.freeze({
      codes: Object.freeze(codes.slice()),
      sawData: sawData,
      sawNegative: sawNegative,
      sawValidDtcList: sawValidDtcList
    });
  }

  /**
   * Aggregate per-module verdicts so one success cannot conceal another failure.
   */
  function summarizeModuleClearResults(moduleVerdicts) {
    var rows = (moduleVerdicts || []).map(function (row) {
      var verdict = row && row.verdict ? row.verdict : row;
      return Object.freeze({
        module: (row && (row.module || row.moduleLabel)) || (verdict && verdict.moduleLabel) || "module",
        ok: !!(verdict && verdict.ok),
        status: (verdict && verdict.status) || "unverifiable",
        message: (verdict && verdict.message) || ""
      });
    });
    var allOk = rows.length > 0 && rows.every(function (r) {
      return r.ok;
    });
    var anyOk = rows.some(function (r) {
      return r.ok;
    });
    var failures = rows.filter(function (r) {
      return !r.ok;
    });
    return Object.freeze({
      modules: Object.freeze(rows),
      allCleared: allOk,
      anyCleared: anyOk,
      partial: anyOk && failures.length > 0,
      failures: Object.freeze(failures),
      summary: rows
        .map(function (r) {
          return r.module + ": " + r.status;
        })
        .join("; ")
    });
  }

  /**
   * Per-target clear statuses. Skipped targets (stop-on-first-accept / timeout /
   * cancel) are NOT_ATTEMPTED — never CLEARED / never success.
   *
   * CLEARED / overallOk require a complete attributed post-clear re-read with
   * codes absent (evaluateVerifiedClear status "cleared"). Bare clear-accept
   * alone is ACCEPTED_UNVERIFIED — never success.
   *
   * Pass opts.verdicts (rows from verifyAcceptedClears*) and/or attach
   * acc.verdict / acc.verifiedClear on accepts to promote ACCEPTED_UNVERIFIED
   * → CLEARED / RETURNED_CODES / ACCEPTED_UNVERIFIED.
   */
  function classifyClearTargetStatuses(options) {
    var opts = options || {};
    var targets = Array.isArray(opts.targets) ? opts.targets : [];
    var accepts = Array.isArray(opts.accepts) ? opts.accepts : [];
    var attempted = Array.isArray(opts.attempted) ? opts.attempted : [];
    var verdicts = Array.isArray(opts.verdicts) ? opts.verdicts : [];
    var acceptKeys = Object.create(null);
    var verdictByKey = Object.create(null);

    function rememberVerdict(key, verdict, label) {
      if (!key || !verdict) return;
      verdictByKey[key] = { verdict: verdict, label: label || key };
    }

    accepts.forEach(function (acc) {
      var node = acc && acc.node ? acc.node : acc;
      var key = String((node && node.request) || "").toUpperCase();
      if (key) acceptKeys[key] = true;
      var v = (acc && acc.verdict) || (acc && acc.verifiedClear) || null;
      if (v) rememberVerdict(key, v, node && (node.label || node.request));
      // GMLAN clearModule may already carry an after-read on the accept.
      if (!v && acc && acc.gmlanResult && acc.gmlanResult.after) {
        var after = acc.gmlanResult.after;
        var afterCodes = (after.codes || [])
          .map(function (c) {
            return c && c.code ? c.code : c;
          })
          .filter(Boolean);
        rememberVerdict(
          key,
          evaluateVerifiedClear({
            moduleLabel: (node && (node.label || node.request)) || key,
            accepted: true,
            beforeCodes: acc.beforeCodes || [],
            afterCodes: afterCodes,
            reReadOk: !!after.complete && !(after.negative || (after.state && /NEG/i.test(String(after.state)))),
            negativeResponse: !!(after.negative || (after.state && /NEG/i.test(String(after.state))))
          }),
          node && (node.label || node.request)
        );
      }
    });

    verdicts.forEach(function (row) {
      var acc = row && row.accept ? row.accept : null;
      var node = (acc && acc.node) || (row && row.node) || null;
      var key = String(
        (node && node.request) ||
          (row && row.request) ||
          (acc && acc.node && acc.node.request) ||
          ""
      ).toUpperCase();
      var verdict = row && row.verdict ? row.verdict : row;
      rememberVerdict(key, verdict, (row && (row.module || row.moduleLabel)) || (node && node.label));
    });

    var attemptedKeys = Object.create(null);
    attempted.forEach(function (node) {
      var key = String((node && node.request) || (typeof node === "string" ? node : "")).toUpperCase();
      if (key) attemptedKeys[key] = true;
    });
    // Accepted targets were attempted.
    Object.keys(acceptKeys).forEach(function (key) {
      attemptedKeys[key] = true;
    });

    var rows = targets.map(function (node) {
      var key = String((node && node.request) || "").toUpperCase();
      var label = (node && (node.label || node.request)) || key || "module";
      if (acceptKeys[key]) {
        var verified = verdictByKey[key];
        var verdict = verified && verified.verdict ? verified.verdict : null;
        if (verdict && verdict.ok === true && String(verdict.status || "") === "cleared") {
          return Object.freeze({
            module: label,
            request: key,
            status: "CLEARED",
            ok: true,
            message: verdict.message || label + " clear-accept verified and post-clear re-read shows zero codes.",
            verdictStatus: verdict.status
          });
        }
        if (verdict && String(verdict.status || "") === "returned") {
          return Object.freeze({
            module: label,
            request: key,
            status: "RETURNED_CODES",
            ok: false,
            message: verdict.message || label + " clear-accept seen but codes returned on re-read.",
            verdictStatus: verdict.status
          });
        }
        return Object.freeze({
          module: label,
          request: key,
          status: "ACCEPTED_UNVERIFIED",
          ok: false,
          message:
            (verdict && verdict.message) ||
            label +
              " clear-accept was seen, but post-clear re-read is incomplete or missing — ACCEPTED_UNVERIFIED, not CLEARED.",
          verdictStatus: verdict ? verdict.status : "unverifiable"
        });
      }
      if (attemptedKeys[key]) {
        return Object.freeze({
          module: label,
          request: key,
          status: "FAILED_OR_NO_ACCEPT",
          ok: false,
          message: label + " was attempted but did not clear-verify."
        });
      }
      return Object.freeze({
        module: label,
        request: key,
        status: "NOT_ATTEMPTED",
        ok: false,
        message:
          label +
          " was NOT_ATTEMPTED (early stop, timeout, or cancel) — not a clear success."
      });
    });
    var notAttempted = rows.filter(function (r) {
      return r.status === "NOT_ATTEMPTED";
    });
    var cleared = rows.filter(function (r) {
      return r.status === "CLEARED";
    });
    var acceptedUnverified = rows.filter(function (r) {
      return r.status === "ACCEPTED_UNVERIFIED" || r.status === "RETURNED_CODES";
    });
    return Object.freeze({
      modules: Object.freeze(rows),
      clearedCount: cleared.length,
      notAttemptedCount: notAttempted.length,
      notAttempted: Object.freeze(notAttempted),
      acceptedUnverifiedCount: acceptedUnverified.length,
      acceptedUnverified: Object.freeze(acceptedUnverified),
      allCleared: rows.length > 0 && cleared.length === rows.length,
      anyCleared: cleared.length > 0,
      // CLEARED siblings alone never imply overall success when any target lacks verified zero re-read.
      overallOk:
        rows.length > 0 &&
        cleared.length === rows.length &&
        notAttempted.length === 0 &&
        acceptedUnverified.length === 0,
      stoppedEarly: opts.stoppedEarly === true,
      timedOut: opts.timedOut === true,
      cancelled: opts.cancelled === true,
      summary: rows
        .map(function (r) {
          return r.module + ": " + r.status;
        })
        .join("; ")
    });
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
    attributedClearAccepted: attributedClearAccepted,
    isRejectedClearReadText: isRejectedClearReadText,
    summarizeModuleClearResults: summarizeModuleClearResults,
    classifyClearTargetStatuses: classifyClearTargetStatuses
  };
})(typeof window !== "undefined" ? window : globalThis);
