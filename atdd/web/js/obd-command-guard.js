/**
 * OBD-II command allowlist for the DUMMY DIAGNOSTICS TestFlight / native scanner.
 *
 * Reads: Mode 01 current data, Mode 03 stored DTCs, Mode 07 pending DTCs,
 * Mode 0A permanent DTCs, Mode 09 vehicle information, and UDS 1902FF
 * (report DTC by status mask). Adapter setup configures the dongle only.
 * Mode 04, UDS 14FFFFFF, and GM J1850 service 14 clear codes. They are allowed
 * only when the operator confirms Clear ECM / Clear BCM / Clear ABS / EBCM.
 * New scan does not send them.
 * GM Mode AE (AE04040400000000) enables CASE / CKP variation learn on the
 * Cam / crank relearn button and must stay allowlisted for that flow only.
 * 1003 / 1001 switch a module into the extended diagnostic session and back
 * so it can answer 1902FF. Programming session 1002 stays blocked.
 * J1850 VPW (ATTP2/ATSP2 + ATSH6CxxF1 + 19… / 14) is the GMTNation ABS path
 * ATDD uses on FIXD hardware beyond the FIXD app.
 *
 * Blocked: ATMA, ATPP, every other AT command, and every other service.
 * FIXD compatibility stays UNVERIFIED. Do not invent scanner data here.
 */

export const FIXD_COMPATIBILITY = "UNVERIFIED";

export const ALLOWED_ELM_ADAPTER_INIT = Object.freeze([
  "ATZ",
  "ATE0",
  "ATL0",
  "ATS0",
  "ATH0",
  "ATSP0",
]);

const EXTRA_ADAPTER = new Set([
  "ATI",
  "ATDP",
  "ATDPN",
  "ATL1",
  "ATH1",
  "ATCAF0",
  "ATCAF1",
  "ATAL",
  "ATAT0",
  "ATAT1",
  "ATAR",
  "ATD",
  "ATS1",
  "ATSTFF",
  "ATFCSM0",
  "ATFCSM1",
  "ATCP18",
  "ATSH7DF",
  "ATFCSD300000",
  // FIXD / ELM class EBCM path: J1850 VPW + pinned ISO-TP CAN.
  "ATSP2",
  "ATTP2",
  "ATSP6",
  "ATSP7",
]);

export function normalizeObdCommand(command) {
  return String(command ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

/**
 * Return the normalized command when it is a vehicle read, a confirmed clear,
 * or dongle setup. Throws otherwise. The trailing ELM CR is not part of the command.
 */
export function assertAllowedObdCommand(command) {
  const normalized = normalizeObdCommand(command);
  if (!normalized) {
    throw new Error("Blocked: an empty OBD command is not allowed.");
  }
  if (
    normalized === "03" ||
    normalized === "07" ||
    normalized === "0A" ||
    normalized === "04" ||
    normalized === "14" ||
    normalized === "14FFFF00" ||
    normalized === "14FFFFFF" ||
    normalized === "1902FF" ||
    normalized === "19FEFF00" ||
    normalized === "19FFFF00" ||
    normalized === "19C2FF00" ||
    normalized === "19D2FF00" ||
    normalized === "19F2FF00" ||
    normalized === "1992FF00" ||
    normalized === "3E00" ||
    normalized === "1001" ||
    normalized === "1003" ||
    normalized === "AE04040400000000" ||
    /^AE04[0-9A-F]{12}$/.test(normalized) ||
    // GMLAN ReadDiagnosticInformation $A9 $81 <mask>, sent raw with ATCAF0 (PCI 03). Read-only (GMW3110 §8.18).
    /^03A981[0-9A-F]{2}(?:AA){0,4}$/.test(normalized) ||
    // GMLAN ClearDiagnosticInformation $04 with PCI, DLC-8 padded ($AA). Confirmed clear only.
    normalized === "0104AAAAAAAAAAAA" ||
    /^01[0-9A-F]{2}$/.test(normalized) ||
    /^09[0-9A-F]{2}$/.test(normalized)
  ) {
    return normalized;
  }
  if (ALLOWED_ELM_ADAPTER_INIT.includes(normalized) || EXTRA_ADAPTER.has(normalized)) {
    return normalized;
  }
  // 3 = 11-bit CAN, 6 = J1850 3-byte header, 8 = 29-bit CAN.
  if (/^AT(?:SH|CRA|FCSH)(?:[0-9A-F]{3}|[0-9A-F]{6}|[0-9A-F]{8})$/.test(normalized)) {
    return normalized;
  }
  if (/^ATST[0-9A-F]{2}$/.test(normalized)) {
    return normalized;
  }
  if (
    normalized.startsWith("ATMA") ||
    normalized.startsWith("ATPP") ||
    normalized === "1002" ||
    normalized.startsWith("ATBD")
  ) {
    throw new Error(
      "Blocked: monitoring-all, programmable parameters, and the programming session are disabled. FIXD compatibility is UNVERIFIED.",
    );
  }
  throw new Error(
    "Blocked: that command is not a supported read or the confirmed clear. FIXD compatibility is UNVERIFIED.",
  );
}
