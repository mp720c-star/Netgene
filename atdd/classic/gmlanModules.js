/**
 * GMLAN (GM high-speed CAN, 2007+) read-only module discovery for GMT900 trucks.
 *
 * Evidence (see docs/GMLAN-MODULE-DISCOVERY.md):
 * - GM service information, Information Bus: Description and Operation,
 *   2008 GMC Sierra 1500 5.3L: BCM, ECM, TCM, VCIM, 4WD, EBCM (and suspension
 *   module by RPO) are on high-speed GMLAN, DLC pins 6/14. DLC lists pins
 *   1, 4, 5, 6, 14, 16 only (no J1850 pin 2).
 * - GMW3110 (GMLAN Enhanced Diagnostic Test Mode Specification) §8.18:
 *   ReadDiagnosticInformation $A9 sub-function $81 (readStatusOfDTCByStatusMask)
 *   is mandatory for every ECU that logs DTCs. Request: $A9 $81 <mask>.
 *   Each matching DTC comes back as one single-frame UUDT message
 *   ($81 DTC-high DTC-low failure-type status), followed by an
 *   endOfDTCReport ($81 $00 $00 $00 <availability mask>), sent even when no
 *   DTC matches. §4.4.4: request / USDT / UUDT IDs of one node share their low
 *   byte (e.g. $246 / $646 / $546), but there is no fixed relationship between
 *   a node's diagnostic address and its CAN IDs, so IDs must be confirmed per
 *   vehicle.
 * - Addresses below were OBSERVED on a 2010 Silverado 1500 HS-CAN capture
 *   (OpenOBD PR #1: TCM 7E2/7EA, EBCM 243/643, BCM 241/641) and in GMLAN
 *   library headers (643 = EBCM). They are CANDIDATES for the 2008 Sierra
 *   until a module answers on that truck. UUDT IDs (541/543) are DERIVED from
 *   the GMW3110 low-byte rule and are also unconfirmed.
 *
 * This file only reads. It never sends a clear, session change, security
 * access, routine, write or programming request.
 */
(function (root) {
  "use strict";

  var EVIDENCE = Object.freeze({
    gmServiceInfo:
      "GM service information, Information Bus: Description and Operation, 2008 GMC Sierra 1500 5.3L (HS-GMLAN module list, DLC pins 1/4/5/6/14/16)",
    gmw3110:
      "GMW3110 §8.18 ReadDiagnosticInformation $A9 $81; §4.4.4 request/USDT/UUDT low-byte rule",
    capture2010:
      "OpenOBD PR #1: 2010 Silverado 1500 HS-CAN capture (TCM 7E2/7EA, EBCM 243/643, BCM 241/641)",
    gmlanLibrary: "GMLAN library headers: 0x643 = EBCM, 0x7E0/0x7E8 = ECM"
  });

  // verifiedFor2008Sierra stays false in source. A module is only reported as
  // confirmed for the session in which it actually answered on its own ID.
  var GMT900_CANDIDATES = Object.freeze([
    Object.freeze({
      role: "ecm",
      label: "ECM (engine)",
      request: "7E0",
      usdtResponse: "7E8",
      uudtResponse: null,
      bus: "hs-gmlan",
      readKind: "obd-0100",
      evidence: [EVIDENCE.gmServiceInfo, EVIDENCE.gmlanLibrary],
      verifiedFor2008Sierra: false
    }),
    Object.freeze({
      role: "tcm",
      label: "TCM (transmission)",
      request: "7E2",
      usdtResponse: "7EA",
      uudtResponse: null,
      bus: "hs-gmlan",
      readKind: "obd-0100",
      evidence: [EVIDENCE.gmServiceInfo, EVIDENCE.capture2010],
      verifiedFor2008Sierra: false
    }),
    Object.freeze({
      role: "bcm",
      label: "BCM (body, gateway)",
      request: "241",
      usdtResponse: "641",
      uudtResponse: "541",
      bus: "hs-gmlan",
      readKind: "gmlan-a9",
      evidence: [EVIDENCE.gmServiceInfo, EVIDENCE.capture2010, EVIDENCE.gmw3110],
      verifiedFor2008Sierra: false
    }),
    Object.freeze({
      role: "ebcm",
      label: "EBCM (ABS / traction / StabiliTrak)",
      request: "243",
      usdtResponse: "643",
      uudtResponse: "543",
      bus: "hs-gmlan",
      readKind: "gmlan-a9",
      evidence: [EVIDENCE.gmServiceInfo, EVIDENCE.capture2010, EVIDENCE.gmlanLibrary, EVIDENCE.gmw3110],
      verifiedFor2008Sierra: false
    })
  ]);

  // IDs that belong to modules on the LOW-speed single-wire bus (pin 1) on
  // GMT900. They cannot answer on pins 6/14 and must never be labelled ABS.
  var LOW_SPEED_ONLY_IDS = Object.freeze({
    "24C": "IPC (instrument cluster) — low-speed GMLAN per GM service information; 0x64C = IPC in GMLAN library"
  });

  // Status mask $12 = currentDTC | historyDTC (GMW3110 §8.18 example).
  var A9_STATUS_MASK = "12";
  var A9_REQUEST_RAW = "03A981" + A9_STATUS_MASK; // PCI 03 + A9 81 12, sent with ATCAF0.
  var OBD_SUPPORTED_PIDS = "0100";

  var DISCOVERY_AT_COMMANDS = Object.freeze({
    ATH1: true,
    ATS1: true,
    ATCAF0: true,
    ATCAF1: true,
    ATAR: true,
    ATSP6: true
  });

  var NEGATIVE_RESPONSE_CODES = Object.freeze({
    0x11: "serviceNotSupported",
    0x12: "subFunctionNotSupported-invalidFormat",
    0x22: "conditionsNotCorrect",
    0x31: "requestOutOfRange",
    0x78: "responsePending"
  });

  function upper(value) {
    return String(value == null ? "" : value).toUpperCase();
  }

  function compact(value) {
    return upper(value).replace(/\s+/g, "");
  }

  /** Only setup, headers, filters and the two read requests used here. */
  function isAllowedDiscoveryCommand(command) {
    var c = compact(command);
    if (DISCOVERY_AT_COMMANDS[c]) return true;
    if (/^AT(?:SH|CRA)[0-9A-F]{3}$/.test(c)) return true;
    if (c === OBD_SUPPORTED_PIDS) return true;
    if (/^03A981[0-9A-F]{2}$/.test(c)) return true;
    return false;
  }

  function assertDiscoveryCommand(command) {
    if (!isAllowedDiscoveryCommand(command)) {
      throw new Error("GMLAN discovery is read-only; refused command " + compact(command));
    }
    return compact(command);
  }

  function lines(raw) {
    return String(raw == null ? "" : raw)
      .replace(/>/g, "\n")
      .split(/[\r\n]+/)
      .map(function (l) {
        return l.trim().replace(/^SEARCHING\.\.\.\s*/i, "");
      })
      .filter(Boolean);
  }

  /** True only when the adapter printed OK for this command and no "?". */
  function headerAcknowledged(reply, command) {
    var ls = lines(reply).map(upper);
    var cmd = compact(command);
    var meaningful = ls.filter(function (l) {
      return compact(l) !== cmd; // ignore echo when ATE1 is active
    });
    if (meaningful.some(function (l) { return l === "?"; })) return false;
    return meaningful.some(function (l) { return l === "OK"; });
  }

  function hexPairs(text) {
    var out = [];
    var t = compact(text);
    if (!/^[0-9A-F]*$/.test(t) || t.length % 2) return null;
    for (var i = 0; i < t.length; i += 2) out.push(parseInt(t.slice(i, i + 2), 16));
    return out;
  }

  /**
   * Parse header-on CAN lines (ATH1) printed with or without spaces.
   * Returns [{ id, bytes, text }]; lines that are not frames are skipped.
   */
  function parseFrames(raw) {
    var frames = [];
    lines(raw).forEach(function (line) {
      var u = upper(line);
      if (/^(OK|\?|NO DATA|STOPPED|CAN ERROR|BUS INIT|UNABLE TO CONNECT|BUFFER FULL|ERROR)/.test(u)) return;
      if (/^AT/.test(u)) return; // echo
      var spaced = u.match(/^([0-9A-F]{3}|[0-9A-F]{8})\s+((?:[0-9A-F]{2}\s*)+)$/);
      var id = null;
      var bytes = null;
      if (spaced) {
        id = spaced[1];
        bytes = hexPairs(spaced[2]);
      } else {
        var c = compact(u);
        if (/^[0-9A-F]+$/.test(c) && c.length > 3 && (c.length - 3) % 2 === 0) {
          id = c.slice(0, 3);
          bytes = hexPairs(c.slice(3));
        }
      }
      if (id && bytes && bytes.length) frames.push({ id: id, bytes: bytes, text: line });
    });
    return frames;
  }

  function notices(raw) {
    return lines(raw)
      .map(upper)
      .filter(function (l) {
        return /^(NO DATA|STOPPED|CAN ERROR|BUS INIT|UNABLE TO CONNECT|BUFFER FULL|ERROR|\?)/.test(l);
      });
  }

  /** SAE J2012 / GM 2-byte DTC (P/C/B/U from the top two bits). */
  function decodeDtc(hi, lo) {
    var letters = ["P", "C", "B", "U"];
    var letter = letters[(hi >> 6) & 0x03];
    var digit = (hi >> 4) & 0x03;
    var rest = ((hi & 0x0f).toString(16) + (lo >> 4).toString(16) + (lo & 0x0f).toString(16)).toUpperCase();
    return letter + digit + rest;
  }

  /** Strip a single-frame ISO-TP PCI byte when it matches the frame length. */
  function serviceBytes(bytes) {
    if (bytes.length >= 2 && bytes[0] > 0 && bytes[0] <= 0x07 && bytes[0] <= bytes.length - 1) {
      return bytes.slice(1, 1 + bytes[0]);
    }
    return bytes;
  }

  /**
   * Parse the reply to $A9 $81 for one node (sent with headers on, ATCAF0,
   * receive filter on the node's UUDT ID).
   */
  function parseA9Reply(raw, node) {
    var frames = parseFrames(raw);
    var uudt = upper(node && node.uudtResponse);
    var usdt = upper(node && node.usdtResponse);
    var codes = [];
    var endMarker = false;
    var availabilityMask = null;
    var foreignIds = [];
    var negative = null;
    var ownFrames = 0;
    frames.forEach(function (f) {
      if (f.id === uudt) {
        ownFrames++;
        var b = f.bytes;
        if (b[0] !== 0x81 || b.length < 5) return;
        if (b[1] === 0 && b[2] === 0 && b[3] === 0) {
          endMarker = true;
          availabilityMask = b[4];
          return;
        }
        codes.push({
          code: decodeDtc(b[1], b[2]),
          failureType: b[3],
          status: b[4],
          current: !!(b[4] & 0x02),
          history: !!(b[4] & 0x10)
        });
      } else if (f.id === usdt) {
        ownFrames++;
        var s = serviceBytes(f.bytes);
        if (s[0] === 0x7f && s[1] === 0xa9) {
          negative = { service: 0xa9, nrc: s[2], meaning: NEGATIVE_RESPONSE_CODES[s[2]] || "unknown" };
        }
      } else if (foreignIds.indexOf(f.id) === -1) {
        foreignIds.push(f.id);
      }
    });
    return {
      codes: codes,
      endMarker: endMarker,
      availabilityMask: availabilityMask,
      negative: negative,
      ownFrames: ownFrames,
      foreignIds: foreignIds,
      notices: notices(raw)
    };
  }

  /** Parse a physical 0100 reply; only frames from the node's own ID count. */
  function parseObdProbe(raw, node) {
    var frames = parseFrames(raw);
    var expected = upper(node && node.usdtResponse);
    var positive = false;
    var negative = null;
    var foreignIds = [];
    var ownFrames = 0;
    frames.forEach(function (f) {
      if (f.id !== expected) {
        if (foreignIds.indexOf(f.id) === -1) foreignIds.push(f.id);
        return;
      }
      ownFrames++;
      var s = serviceBytes(f.bytes);
      if (s[0] === 0x41 && s[1] === 0x00) positive = true;
      if (s[0] === 0x7f && s[1] === 0x01) negative = { service: 0x01, nrc: s[2], meaning: NEGATIVE_RESPONSE_CODES[s[2]] || "unknown" };
    });
    return { positive: positive, negative: negative, ownFrames: ownFrames, foreignIds: foreignIds, notices: notices(raw) };
  }

  var STATES = Object.freeze({
    CONFIRMED: "RESPONDED_ON_EXPECTED_ID",
    INCOMPLETE: "RESPONDED_INCOMPLETE",
    NEGATIVE: "NEGATIVE_RESPONSE",
    NO_RESPONSE: "NO_RESPONSE",
    WRONG_MODULE: "WRONG_MODULE_REPLIED",
    HEADER_NOT_CONFIRMED: "HEADER_NOT_CONFIRMED",
    FILTER_REJECTED: "ADAPTER_REJECTED_FILTER",
    SKIPPED_DIRTY_HEADERS: "SKIPPED_HEADERS_NOT_RESTORED"
  });

  /** Map a parsed reply to one honest state. Codes are only trusted when complete. */
  function classifyRead(node, parsed) {
    if (node.readKind === "gmlan-a9") {
      if (parsed.negative) return STATES.NEGATIVE;
      if (parsed.endMarker) return STATES.CONFIRMED;
      if (parsed.codes.length) return STATES.INCOMPLETE;
      if (parsed.foreignIds.length) return STATES.WRONG_MODULE;
      return STATES.NO_RESPONSE;
    }
    if (parsed.positive) return STATES.CONFIRMED;
    if (parsed.negative) return STATES.NEGATIVE;
    if (parsed.foreignIds.length) return STATES.WRONG_MODULE;
    return STATES.NO_RESPONSE;
  }

  function createRawLog() {
    var entries = [];
    return {
      entries: entries,
      record: function (entry) {
        entries.push(
          Object.freeze({
            at: entry.at || new Date().toISOString(),
            role: entry.role || null,
            request: entry.request || null,
            expectedResponse: entry.expectedResponse || null,
            command: entry.command,
            reply: String(entry.reply == null ? "" : entry.reply),
            note: entry.note || null
          })
        );
      },
      toText: function () {
        return entries
          .map(function (e) {
            return (
              "[" + e.at + "] " +
              (e.role ? e.role.toUpperCase() + " " : "") +
              (e.request ? "req=" + e.request + " " : "") +
              (e.expectedResponse ? "expect=" + e.expectedResponse + " " : "") +
              "> " + e.command + "  << " + JSON.stringify(e.reply) +
              (e.note ? "  (" + e.note + ")" : "")
            );
          })
          .join("\n");
      }
    };
  }

  /**
   * Read-only discovery. `send(command, timeoutMs)` must resolve to the raw
   * adapter reply string. Every command is checked against the read-only
   * allowlist before it is sent. If functional headers cannot be restored
   * after a node, the remaining nodes are skipped so a stale header can never
   * attribute one module's reply to another.
   */
  async function discoverModules(send, options) {
    var opts = options || {};
    var nodes = opts.nodes || GMT900_CANDIDATES;
    var log = opts.rawLog || createRawLog();
    var now = opts.now || function () { return new Date().toISOString(); };
    var results = [];
    var headersClean = true;

    async function exchange(node, command, timeoutMs, note) {
      var cmd = assertDiscoveryCommand(command);
      var reply = "";
      try {
        reply = await send(cmd, timeoutMs);
      } catch (err) {
        reply = "(error: " + (err && err.message ? err.message : err) + ")";
      }
      log.record({
        at: now(),
        role: node ? node.role : null,
        request: node ? node.request : null,
        expectedResponse: node ? (node.readKind === "gmlan-a9" ? node.uudtResponse : node.usdtResponse) : null,
        command: cmd,
        reply: reply,
        note: note
      });
      return reply == null ? "" : String(reply);
    }

    async function restore(node) {
      await exchange(node, "ATCAF1", 600, "restore auto-format");
      await exchange(node, "ATAR", 600, "restore automatic receive");
      var r = await exchange(node, "ATSH7DF", 600, "restore functional header");
      return headerAcknowledged(r, "ATSH7DF");
    }

    await exchange(null, "ATH1", 600, "headers on so every reply carries its CAN ID");
    await exchange(null, "ATS1", 600, "spaces on");

    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var result = {
        role: node.role,
        label: node.label,
        request: node.request,
        expectedResponse: node.readKind === "gmlan-a9" ? node.uudtResponse : node.usdtResponse,
        readKind: node.readKind,
        state: null,
        codes: [],
        foreignIds: [],
        negative: null,
        confirmedThisSession: false,
        verifiedFor2008Sierra: false,
        evidence: node.evidence
      };
      if (!headersClean) {
        result.state = STATES.SKIPPED_DIRTY_HEADERS;
        results.push(result);
        continue;
      }
      var sh = await exchange(node, "ATSH" + node.request, 800, "physical header");
      if (!headerAcknowledged(sh, "ATSH" + node.request)) {
        result.state = STATES.HEADER_NOT_CONFIRMED;
        results.push(result);
        headersClean = await restore(node);
        continue;
      }
      var filterId = result.expectedResponse;
      var cra = await exchange(node, "ATCRA" + filterId, 800, "receive filter on expected reply ID");
      if (!headerAcknowledged(cra, "ATCRA" + filterId)) {
        result.state = STATES.FILTER_REJECTED;
        results.push(result);
        headersClean = await restore(node);
        continue;
      }
      var parsed;
      if (node.readKind === "gmlan-a9") {
        await exchange(node, "ATCAF0", 600, "raw frames: UUDT replies carry no ISO-TP PCI");
        var a9 = await exchange(node, A9_REQUEST_RAW, opts.a9TimeoutMs || 3000, "GMW3110 $A9 $81 mask $12");
        parsed = parseA9Reply(a9, node);
        // UUDT filter (e.g. 543) hides USDT negatives (7F A9 on 643). One retry
        // with the USDT receive filter surfaces NEGATIVE_RESPONSE instead of a false NO_RESPONSE.
        if (!parsed.negative && !parsed.endMarker && !parsed.codes.length && !parsed.foreignIds.length && node.usdtResponse) {
          var craUsdt = await exchange(node, "ATCRA" + node.usdtResponse, 800, "receive filter on USDT ID to catch 7F negatives");
          if (headerAcknowledged(craUsdt, "ATCRA" + node.usdtResponse)) {
            var a9b = await exchange(node, A9_REQUEST_RAW, opts.a9TimeoutMs || 3000, "GMW3110 $A9 $81 retry for USDT negative");
            var parsedUsdt = parseA9Reply(a9b, node);
            if (parsedUsdt.negative || parsedUsdt.endMarker || parsedUsdt.codes.length || parsedUsdt.foreignIds.length) {
              parsed = parsedUsdt;
            }
          }
        }
        result.codes = parsed.endMarker || parsed.codes.length ? parsed.codes.map(function (c) { return c.code; }) : [];
        result.complete = parsed.endMarker;
      } else {
        await exchange(node, "ATCAF1", 600, "ISO-TP auto-format for OBD request");
        var p = await exchange(node, OBD_SUPPORTED_PIDS, opts.obdTimeoutMs || 2500, "physical 0100 presence check");
        parsed = parseObdProbe(p, node);
      }
      result.foreignIds = parsed.foreignIds;
      result.negative = parsed.negative;
      result.state = classifyRead(node, parsed);
      result.confirmedThisSession = result.state === STATES.CONFIRMED;
      results.push(result);
      headersClean = await restore(node);
    }

    return { results: results, rawLog: log, headersClean: headersClean };
  }

  root.ATDDGmlan = {
    EVIDENCE: EVIDENCE,
    GMT900_CANDIDATES: GMT900_CANDIDATES,
    LOW_SPEED_ONLY_IDS: LOW_SPEED_ONLY_IDS,
    A9_REQUEST_RAW: A9_REQUEST_RAW,
    STATES: STATES,
    isAllowedDiscoveryCommand: isAllowedDiscoveryCommand,
    headerAcknowledged: headerAcknowledged,
    parseFrames: parseFrames,
    parseA9Reply: parseA9Reply,
    parseObdProbe: parseObdProbe,
    decodeDtc: decodeDtc,
    classifyRead: classifyRead,
    createRawLog: createRawLog,
    discoverModules: discoverModules
  };
})(typeof window !== "undefined" ? window : globalThis);
