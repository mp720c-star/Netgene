# Engineering orders — ABS / Traction / StabiliTrak / TPMS (4 Dec 2026)

**Authority:** ChatGPT — Project Engineering Lead  
**Vehicle:** 2008 GMC Sierra 1500 5.3L  
**Branch:** `cursor/atdd-abs-tpms-diag-8be5` (from multi-scanner tip / TF build 57 stack)  
**mike-ai-platform MCP:** declined by owner — progress recorded here + Drive status doc when writable  

## Root causes (owner field-test failures)

1. **ABS / Traction / StabiliTrak share EBCM** — Mode 04 emissions clear does not reset these aids. Success requires manufacturer chassis clear (J1850 `6C28/29F1` / CAN `241`/`24C`/UDS) with service-14 accept **`54`**.
2. **Lamps can stay lit after a real clear** — GM PI: key off, door cycle (kill RAP), wait 60s, drive >10 mph so EBCM finishes self-test. Clear alone is incomplete.
3. **Active faults block lasting resets** — wheel-speed / pump / yaw / `U0121` codes turn lamps back on. Prior UI could feel like “reset worked” without verifying post-clear chassis codes.
4. **FIXD is PARTIAL for EBCM** — ATDD already goes beyond the FIXD app (J1850+CAN); adapters may still return `NO DATA`. Never fabricate accept.
5. **TPMS was not an in-app function** — ABS clear cannot clear TPMS; Sierra needs key-fob / DIC relearn for existing sensors. New-sensor programming needs a TPMS tool (unsupported on ELM/FIXD).
6. **No structured diagnostic export** — owner could not copy command/response evidence after a failed field reset.

## Implemented fixes

| Area | Change |
| --- | --- |
| Reset ABS / Traction / StabiliTrak | Dedicated buttons: probe → EBCM clear → re-probe → success only on `54`; auto troubleshooting + lamp-reset panel on failure |
| Sensor honesty | PID `010D` vehicle speed only; per-wheel speed + SAS calibration writes marked **unsupported** (no invented OEM PIDs / Tech2 writes) |
| TPMS | Prominent **TPMS — Tire Pressure Sensor Relearn** with tire map, key-fob + DIC procedures, relearn vs program distinction, owner success confirm |
| Diagnostic report | Automatic session log (vehicle, scanner caps, commands/responses, codes before/after, failures, corrective actions) + Copy / Export |
| Scanner honesty | Capability matrix lists unsupported functions for FIXD / chassis / generic |
| Tests | `classic/tests/chassis-tpms-session.test.mjs` + UI/howto assertions; full `npm test` |

## Test results

- `cd atdd && npm test` — PASS (synthetic fixtures; hardware cells remain NOT_TESTED — no fabricated vehicle results)

## TestFlight

- **Prepared** on this branch after `sync-www` (classic → Cap `ios/www`).
- **Next Apple build number:** **58** (marketing `1.2.0`) via workflow `atdd-ios-testflight` `workflow_dispatch` with `upload: true` on this branch.
- **Do not App Store submit** until owner approval.
- Upload uses existing free Actions / ASC pipeline — no new paid services. Trigger only when Michael authorizes the minutes/upload.

## Sources

- GM PI: ABS/TCS/Stabilitrak lights on with no DTCs after clear — full EBCM power-down + >10 mph self-test  
- 2008 Sierra owner’s manual style TPMS matching (LOCK+UNLOCK / DIC Tire Learning Active, LF→RF→RR→LR)  
- Existing ATDD J1850/CAN EBCM path (`obdVehicleScan.js`, FIXD capture notes)

## GMLAN module-ID patch integration (2026-12-04 evening)

- Claude patch SHA-256 verified: `6132170350c44ac62bc3fe5f86a6681783e9f16ef14dd38fd5891ca444d3e64d`
- Applied on PR #64 head `e322cdd` → commit `095dc3b` (mailbox apply)
- Follow-up hardening commit on same branch (prompt-wait BLE timing, USDT negative-response retry, Probe-only release gates, Cap www sync)
- `ATDD_RELEASE_GATES.channel=testflight-probe-only`, `allow_unverified_vehicle_writes=false`
- Stacked PR #65: content auto-merges except `atdd/package.json` (needs rebase to include `gmlan-discovery.test.mjs` in the test script)
- TestFlight: candidate prepared; upload **not** dispatched (no extra expense / owner authorization required for `workflow_dispatch` upload=true). Next Apple build number remains **58** (marketing `1.2.0`) when Michael authorizes.
