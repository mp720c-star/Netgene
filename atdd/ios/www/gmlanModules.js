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
 * discoverModules() and readModule() only read. clearModule() is the single
 * write in this file: GMW3110 ClearDiagnosticInformation $04 to one BCM/EBCM
 * node, only when the caller asks for it (operator-confirmed Clear button).
 * Nothing here sends a session change, security access, routine, write by
 * identifier or programming request.
 *
 * Frame format (2026-12-05 field log, 2008 Sierra + FIXD): BCM 241 and EBCM
 * 243 both answered on 641/643, but $A9 sent as a 4-byte frame got silence.
 * GM testers send every diagnostic frame with DLC 8, padded with $AA (the
 * same padding the ECM used in that log). Reads and the clear therefore try
 * the short frame first (keeps old behaviour) and then the DLC-8 padded frame.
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
  var PAD_BYTE = "AA";
  var OBD_SUPPORTED_PIDS = "0100";
  // GMW3110 ClearDiagnosticInformation: PCI 01 + $04. Positive reply $44.
  var CLEAR_REQUEST_RAW = "0104";
  var CLEAR_ROLES = Object.freeze({ ebcm: true, bcm: true });

  /** Pad a raw CAF0 frame (hex) to DLC 8 with $AA. */
  function padFrame(hex) {
    var h = String(hex || "").toUpperCase();
    while (h.length < 16) h += PAD_BYTE;
    return h;
  }
  var A9_REQUEST_PADDED = padFrame(A9_REQUEST_RAW);
  var CLEAR_REQUEST_PADDED = padFrame(CLEAR_REQUEST_RAW);

  var DISCOVERY_AT_COMMANDS = Object.freeze({
    ATH1: true,
    ATS1: true,
    ATCAF0: true,
    ATCAF1: true,
    ATAR: true,
    ATAL: true,
    ATSTFF: true,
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
    if (/^03A981[0-9A-F]{2}(?:AA){0,4}$/.test(c)) return true;
    return false;
  }

  /** Discovery allowlist plus the one GMLAN clear frame ($04, short or padded). */
  function isAllowedClearCommand(command) {
    var c = compact(command);
    if (isAllowedDiscoveryCommand(c)) return true;
    return c === CLEAR_REQUEST_RAW || c === CLEAR_REQUEST_PADDED;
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


  /** The node answered on its own ID (complete list, partial list, or a 7F negative). */
  function isPresentState(state) {
    return state === STATES.CONFIRMED || state === STATES.INCOMPLETE || state === STATES.NEGATIVE;
  }

  function a9Answered(p) {
    return !!(p && (p.negative || p.endMarker || p.codes.length || p.foreignIds.length));
  }

  /**
   * Adapter is stuck searching / cannot open the bus. Further $A9 frame-shape
   * retries under the same protocol only burn the Probe budget (field log:
   * ATSP0 + physical ABS header → SEARCHING / UNABLE TO CONNECT).
   */
  function isBusSearchFailure(reply) {
    return /\bUNABLE TO CONNECT\b|\bBUS INIT\b|\bSEARCHING\b|\(error:/i.test(String(reply == null ? "" : reply));
  }

  /**
   * $A9 $81 for one node with CAF0 already allowed by the caller's allowlist.
   * Order: short frame on UUDT filter, short on USDT filter (catches 7F),
   * then DLC-8 padded frame on UUDT and on USDT. Stops at the first reply.
   * Aborts remaining tries on bus-search / transport failure.
   * The ATCRA set on entry must already be the node's UUDT ID.
   */
  async function readA9WithFallbacks(exchange, node, opts) {
    var timeout = (opts && opts.a9TimeoutMs) || 3000;
    await exchange(node, "ATCAF0", 600, "raw frames: UUDT replies carry no ISO-TP PCI");
    await exchange(node, "ATAL", 600, "allow 8-byte raw frames");
    var tries = [
      { cmd: A9_REQUEST_RAW, filter: node.uudtResponse, note: "GMW3110 $A9 $81 mask $12" },
      { cmd: A9_REQUEST_RAW, filter: node.usdtResponse, note: "GMW3110 $A9 $81 retry for USDT negative" },
      { cmd: A9_REQUEST_PADDED, filter: node.uudtResponse, note: "$A9 $81 DLC-8 padded ($AA), UUDT filter" },
      { cmd: A9_REQUEST_PADDED, filter: node.usdtResponse, note: "$A9 $81 DLC-8 padded ($AA), USDT filter" }
    ];
    var currentFilter = node.uudtResponse;
    var last = null;
    for (var t = 0; t < tries.length; t++) {
      var tr = tries[t];
      if (!tr.filter) continue;
      if (tr.filter !== currentFilter) {
        var cra = await exchange(node, "ATCRA" + tr.filter, 800, "receive filter " + tr.filter);
        if (!headerAcknowledged(cra, "ATCRA" + tr.filter)) continue;
        currentFilter = tr.filter;
      }
      var reply = await exchange(node, tr.cmd, timeout, tr.note);
      var parsed = parseA9Reply(reply, node);
      parsed.requestUsed = tr.cmd;
      if (!last) last = parsed;
      if (a9Answered(parsed)) return parsed;
      if (isBusSearchFailure(reply)) {
        if (parsed.notices && parsed.notices.indexOf("bus-search-abort") === -1) {
          parsed.notices = (parsed.notices || []).concat(["bus-search-abort"]);
        }
        return parsed;
      }
    }
    return last || { codes: [], endMarker: false, availabilityMask: null, negative: null, ownFrames: 0, foreignIds: [], notices: [], requestUsed: null };
  }

  /** Parse the reply to $04 for one node: only the node's own USDT ID counts. */
  function parseClearReply(raw, node) {
    var usdt = upper(node && node.usdtResponse);
    var accepted = false;
    var negative = null;
    var pending = false;
    var foreignIds = [];
    parseFrames(raw).forEach(function (f) {
      if (f.id !== usdt) {
        if (foreignIds.indexOf(f.id) === -1) foreignIds.push(f.id);
        return;
      }
      var b = serviceBytes(f.bytes);
      if (b[0] === 0x44) accepted = true;
      else if (b[0] === 0x7f && b[1] === 0x04) {
        if (b[2] === 0x78) pending = true;
        else negative = { service: 0x04, nrc: b[2], meaning: NEGATIVE_RESPONSE_CODES[b[2]] || "unknown" };
      }
    });
    return { accepted: accepted, negative: negative, pending: pending, foreignIds: foreignIds, notices: notices(raw) };
  }

  function makeExchange(send, log, now, allow) {
    return async function exchange(node, command, timeoutMs, note) {
      var cmd = allow(command);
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
    };
  }

  function assertClearCommand(command) {
    if (!isAllowedClearCommand(command)) {
      throw new Error("GMLAN clear path refused command " + compact(command));
    }
    return compact(command);
  }

  async function restoreFunctional(exchange, node) {
    await exchange(node, "ATCAF1", 600, "restore auto-format");
    await exchange(node, "ATAR", 600, "restore automatic receive");
    var r = await exchange(node, "ATSH7DF", 600, "restore functional header");
    return headerAcknowledged(r, "ATSH7DF");
  }

  /** Resolve a node from the candidate table by role or request ID. */
  function candidateFor(nodeOrRole) {
    if (!nodeOrRole) return null;
    var key = typeof nodeOrRole === "string" ? upper(nodeOrRole) : upper(nodeOrRole.request);
    var role = typeof nodeOrRole === "string" ? nodeOrRole.toLowerCase() : String(nodeOrRole.role || "").toLowerCase();
    for (var i = 0; i < GMT900_CANDIDATES.length; i++) {
      var c = GMT900_CANDIDATES[i];
      if (c.readKind !== "gmlan-a9") continue;
      if (c.request === key || c.role === role) return c;
    }
    return null;
  }

  /** True for 11-bit GMLAN BCM/EBCM nodes that must use $A9 / $04, not OBD modes. */
  function isGmlanA9Node(node) {
    return !!(node && candidateFor({ request: node.request }) && String(node.request || "").length === 3);
  }

  /**
   * Read one GMLAN node's DTCs ($A9 $81). Read-only. Restores functional headers.
   * Returns { state, present, complete, codes:[{code,...}], negative, requestUsed, rawLog, headersClean }.
   */
  async function readModule(send, nodeIn, options) {
    var opts = options || {};
    var node = candidateFor(nodeIn) || nodeIn;
    var log = opts.rawLog || createRawLog();
    var exchange = makeExchange(send, log, opts.now || function () { return new Date().toISOString(); }, assertDiscoveryCommand);
    var out = { role: node.role, request: node.request, state: null, present: false, complete: false, codes: [], negative: null, requestUsed: null, rawLog: log, headersClean: true };
    // Pin HS-GMLAN (11-bit / 500k). With ATSP0 and no prior OBD request the adapter
    // searches using the ABS header and fails (field log: UNABLE TO CONNECT).
    if (opts.pinProtocol !== false) await exchange(node, "ATSP6", 1500, "pin CAN 11-bit 500k (HS-GMLAN)");
    await exchange(node, "ATH1", 600, "headers on");
    await exchange(node, "ATS1", 600, "spaces on");
    var sh = await exchange(node, "ATSH" + node.request, 800, "physical header");
    if (!headerAcknowledged(sh, "ATSH" + node.request)) {
      out.state = STATES.HEADER_NOT_CONFIRMED;
      out.headersClean = await restoreFunctional(exchange, node);
      return out;
    }
    var cra = await exchange(node, "ATCRA" + node.uudtResponse, 800, "receive filter on UUDT ID");
    if (!headerAcknowledged(cra, "ATCRA" + node.uudtResponse)) {
      out.state = STATES.FILTER_REJECTED;
      out.headersClean = await restoreFunctional(exchange, node);
      return out;
    }
    var parsed = await readA9WithFallbacks(exchange, node, opts);
    out.state = classifyRead(node, parsed);
    out.present = isPresentState(out.state);
    out.complete = parsed.endMarker;
    out.codes = parsed.codes;
    out.negative = parsed.negative;
    out.requestUsed = parsed.requestUsed;
    out.headersClean = await restoreFunctional(exchange, node);
    return out;
  }

  /**
   * Clear one GMLAN BCM/EBCM with GMW3110 $04, then re-read with $A9.
   * Only call after the operator confirmed the clear. Accept = $44 on the
   * node's own USDT ID; adapter OK or another module's frame never counts.
   * Returns { accepted, negative, requestUsed, before, after, verifiedClear, rawLog }.
   */
  async function clearModule(send, nodeIn, options) {
    var opts = options || {};
    var node = candidateFor(nodeIn) || nodeIn;
    if (!node || !CLEAR_ROLES[String(node.role || "").toLowerCase()] || !node.usdtResponse) {
      throw new Error("GMLAN clear is limited to the BCM / EBCM candidates");
    }
    var log = opts.rawLog || createRawLog();
    var now = opts.now || function () { return new Date().toISOString(); };
    var result = { role: node.role, request: node.request, accepted: false, negative: null, pending: false, requestUsed: null, before: null, after: null, verifiedClear: false, rawLog: log, headersClean: true };
    result.before = opts.skipBefore ? null : await readModule(send, node, { rawLog: log, now: now, a9TimeoutMs: opts.a9TimeoutMs });
    var exchange = makeExchange(send, log, now, assertClearCommand);
    if (opts.pinProtocol !== false) await exchange(node, "ATSP6", 1500, "pin CAN 11-bit 500k (HS-GMLAN)");
    await exchange(node, "ATH1", 600, "headers on");
    await exchange(node, "ATS1", 600, "spaces on");
    var sh = await exchange(node, "ATSH" + node.request, 800, "physical header");
    if (!headerAcknowledged(sh, "ATSH" + node.request)) {
      result.headersClean = await restoreFunctional(exchange, node);
      return result;
    }
    var cra = await exchange(node, "ATCRA" + node.usdtResponse, 800, "receive filter on USDT ID for $44");
    if (!headerAcknowledged(cra, "ATCRA" + node.usdtResponse)) {
      result.headersClean = await restoreFunctional(exchange, node);
      return result;
    }
    await exchange(node, "ATCAF0", 600, "raw frame with explicit PCI");
    await exchange(node, "ATAL", 600, "allow 8-byte raw frames");
    var tries = [CLEAR_REQUEST_RAW, CLEAR_REQUEST_PADDED];
    for (var t = 0; t < tries.length; t++) {
      var reply = await exchange(node, tries[t], opts.clearTimeoutMs || 4000, "GMW3110 $04 ClearDiagnosticInformation");
      var parsed = parseClearReply(reply, node);
      if (parsed.accepted || parsed.negative || parsed.pending) {
        result.accepted = parsed.accepted;
        result.negative = parsed.negative;
        result.pending = parsed.pending && !parsed.accepted;
        result.requestUsed = tries[t];
        break;
      }
    }
    result.headersClean = await restoreFunctional(exchange, node);
    if (result.accepted || result.pending) {
      result.after = await readModule(send, node, { rawLog: log, now: now, a9TimeoutMs: opts.a9TimeoutMs });
      result.verifiedClear = !!(result.after && result.after.complete && result.after.codes.length === 0);
    }
    return result;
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

    // Pin HS-GMLAN before any physical header. Without this, prepareAdapter's
    // ATSP0 + ATSH241/243 makes the adapter SEARCH and hang Probe ABS / Clear
    // BCM (field log: UNABLE TO CONNECT). readModule / clearModule already pin.
    if (opts.pinProtocol !== false) {
      await exchange(null, "ATSP6", 1500, "pin CAN 11-bit 500k (HS-GMLAN) before discovery");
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
        parsed = await readA9WithFallbacks(exchange, node, opts);
        result.codes = parsed.endMarker || parsed.codes.length ? parsed.codes.map(function (c) { return c.code; }) : [];
        result.complete = parsed.endMarker;
        result.requestUsed = parsed.requestUsed || null;
      } else {
        await exchange(node, "ATCAF1", 600, "ISO-TP auto-format for OBD request");
        var p = await exchange(node, OBD_SUPPORTED_PIDS, opts.obdTimeoutMs || 2500, "physical 0100 presence check");
        parsed = parseObdProbe(p, node);
      }
      result.foreignIds = parsed.foreignIds;
      result.negative = parsed.negative;
      result.state = classifyRead(node, parsed);
      result.confirmedThisSession = result.state === STATES.CONFIRMED;
      result.presentThisSession = isPresentState(result.state);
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
    discoverModules: discoverModules,
    isBusSearchFailure: isBusSearchFailure,
    A9_REQUEST_PADDED: A9_REQUEST_PADDED,
    CLEAR_REQUEST_RAW: CLEAR_REQUEST_RAW,
    CLEAR_REQUEST_PADDED: CLEAR_REQUEST_PADDED,
    padFrame: padFrame,
    isAllowedClearCommand: isAllowedClearCommand,
    isPresentState: isPresentState,
    isGmlanA9Node: isGmlanA9Node,
    candidateFor: candidateFor,
    parseClearReply: parseClearReply,
    readModule: readModule,
    clearModule: clearModule
  };
})(typeof window !== "undefined" ? window : globalThis);
