# ATDD TestFlight candidate (Build 62+) — prepared, NOT uploaded

Date: 2026-12-09 (America/Chicago)  
Branch: `cursor/atdd-eng-order-honesty-dd1d` (stacks on `cursor/atdd-tf62-correction-c35b` @ `2eccc0a`)  
Base: includes commit `070a05d` (Code-scan harden missing from Apple Build 61 IPA)  
Upload: **blocked** until Mike one-line OK. Workflow stays `workflow_dispatch` with `upload=false` by default.

## Incorporated since Build 61

1. Tip already contained `070a05d`; this candidate stacks correction-order hardening on top.
2. Protocol restore after every Probe / Read / Clear (`RESTORE_HEADER` includes `ATCAF1`+`ATSP6`; `RESTORE_BETWEEN_NODES` keeps `ATCAF1`).
3. ABS freeze controls: existing wall-clock budgets + **Stop scan** cancel + connection recovery.
4. False-success prevention: classic Clear ECM/BCM/ABS/DIC require `verifyAcceptedClearsLive`; classic ABS/Traction/StabiliTrak reset now also requires verified re-read (`CLEAR_ACCEPT_SEEN` ≠ success).
5. Read taxonomy: `CODES_PRESENT` | `GENUINE_ZERO_CODES` | `COMM_FAILURE` | `UNSUPPORTED_OR_NO_DATA` | `INCOMPLETE_SCAN` | `INCONCLUSIVE`.
6. TPMS / CASE availability from `featureAvailability(gates, profile, vehicle)` — CASE remains off for GMT900 / `allow_case_relearn=false`.
7. FIXD honesty: `absCapable: "partial"` + exported `ebcmClaim`; iOS Clear/Reset gated on GMLAN module confirmation.

## Not claimed

- Device screenshots: require Mike iPhone (NOT AVAILABLE from this agent).
- Apple crash reports: no ASC crash export in this session (NOT AVAILABLE).
- Hardware Sierra results: NOT_TESTED.
- TestFlight upload: not started.

## How to upload later (Mike only)

GitHub → Actions → `atdd-ios-testflight` → Run workflow on this branch → set **upload=true** only after Mike authorizes.
