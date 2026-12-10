# GMLAN module discovery (read-only) — 2008 GMC Sierra 1500 (GMT900)

Author: Claude (engineering review), 2026-12-04, America/Chicago.
Base: PR #64 head `e322cdd` (`cursor/atdd-abs-tpms-diag-8be5`).
Status: synthetic tests pass; **hardware NOT_TESTED**.

## Evidence

| Fact | Source | Level |
| --- | --- | --- |
| BCM, ECM, TCM, VCIM, 4WD, EBCM (and suspension by RPO) are on high-speed GMLAN, DLC pins 6/14; BCM is the HS/LS gateway | GM service information, Information Bus: Description and Operation, 2008 GMC Sierra 1500 5.3L (charm.li mirror) | Documented for this truck |
| DLC pins: 1 (LS-GMLAN), 4, 5, 6, 14, 16 — no J1850 pin 2 | Same GM page | Documented for this truck |
| IPC, radio, HVAC, SDM (airbag) are on low-speed GMLAN (pin 1) | Same GM page | Documented for this truck |
| `$A9 $81 <mask>` is mandatory for every DTC-logging ECU; one UUDT frame per DTC `81 hi lo ft st`; end marker `81 00 00 00 xx` always sent | GMW3110 (2010) §8.18 | GM standard |
| Request / USDT / UUDT IDs share the low byte (e.g. 246/646/546); no fixed link to diagnostic address | GMW3110 §4.4.4 | GM standard |
| ClearDiagnosticInformation is `$04` (USDT) | GMW3110 Table 6 | GM standard (addressing §8.1 not reviewed) |
| EBCM 243/643, BCM 241/641, TCM 7E2/7EA | OpenOBD PR #1, 2010 Silverado 1500 HS-CAN capture | Observed on a sister truck — **candidate** for 2008 |
| 0x643 = EBCM, 0x64C = IPC, 7E0/7E8 = ECM | GMLAN library headers (mattatcha/gmlan, mbed GMLAN_11bit.h) | Community reference |

## What changed

1. `classic/gmlanModules.js` (+ `ios/www` copy): candidate table (ECM 7E0, TCM 7E2, BCM 241/UUDT 541, EBCM 243/UUDT 543), `$A9 $81 12` read, UUDT parser, per-ID attribution, header/filter acknowledgement checks, raw exchange log, read-only allowlist, stale-header stop.
2. `obdVehicleScan.js`: EBCM 243 added and probed first; 241 relabelled BCM; 24C (low-speed IPC) and 244 (no source) removed; TCM 7E2 added; CAN before J1850 for GMT900; ABS candidate list filtered to ABS role; explicit node role wins over address guesses; `clearAccepted` now checks the reply service byte instead of a substring; new `clearAcceptFrames(reply, expectedId)` and `deviceControlAccepted(reply)`.
3. `iphone-scanner.js` (both copies): runs GMLAN discovery before the existing ABS probe and logs the raw exchange; relearn no longer counts adapter `OK`, the echoed `AE…` command or a `6C` header as an accept.
4. `bluetooth.js` (classic + ios/www): `runReadOnlyModuleDiscovery` runs GMLAN discovery first and stops if headers cannot be restored.
5. Command guard (web + ios copies): allows `03A981xx` only.
6. Tests: new `classic/tests/gmlan-discovery.test.mjs`; `vehicle-scan.test.mjs` updated to documented addresses plus false-success cases; guard test extended.

## Known limits

- With the receive filter on 543, a `7F A9 xx` negative response on 643 is filtered out and shows as NO_RESPONSE. Next step: try an ID mask that admits both 54x and 64x, verified on the truck.
- `ios/ios/App/App/public/` is Capacitor sync output and was not regenerated.
- Clears prefer GMW3110 `$04` / `44` on CAN BCM/EBCM, with UDS `$14` / `$54` as fallback. Success requires an attributed accept **and** a post-clear re-read of the same module with zero codes. Writes stay gated off (`allow_unverified_vehicle_writes=false`) until the owner confirms module IDs on the truck.
- Classic (Web Bluetooth) `sendCommand` waits a fixed time instead of for the `>` prompt; late replies can land in the next command's buffer. iPhone transport already waits for `>`.
- CASE relearn sends a Class-2 (J1850) `AE` frame; the 2008 DLC has no J1850 pin. Recommend disabling that path for GMT900 CAN until a GMLAN procedure is documented.

## Field test (owner, engine off, key on, read-only)

Run Probe ABS / EBCM once and export the diagnostic report. Expected evidence: replies on 7E8, 7EA, 541/641, 543/643. Any module answering on a different ID must be recorded and the candidate table updated from that capture.

## Negative responses vs receive filters

ELM `ATCRA` on the UUDT ID (e.g. `543`) correctly isolates DTC UUDTs, but it also
hides USDT negatives (`7F A9 …` on `643`). Discovery therefore:

1. Reads once with the UUDT filter.
2. If that pass is empty (no codes / end marker / foreign IDs / negative), retries
   once with `ATCRA` on the USDT response ID so a real `NEGATIVE_RESPONSE` is not
   reported as `NO_RESPONSE`.

## Probe-only field candidate

Unverified module clears and CASE relearn are disabled via
`ATDD_RELEASE_GATES.allow_unverified_vehicle_writes=false` on the Probe-only
TestFlight channel until the owner confirms module response IDs on the truck.
