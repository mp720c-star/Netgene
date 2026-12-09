# Controlled EBCM field-test — 2008 GMC Sierra 1500 SLT 5.3L

**Read-only first.** Do not run Clear / Reset / relearn / module writes until Probe shows attributed EBCM replies and you intentionally confirm a clear.

## Pre-checks

1. Battery ≥ ~12.4 V key-off. Charge if needed.
2. Key ON, engine can be off for Probe.
3. FIXD (or chassis adapter) in DLC; FIXD app closed.
4. Optional Maestro: if installed, set Maestro OBD2 to **Auto Disable** or **Disabled** so it does not contend with the scanner.
5. iPhone: DUMMY DIAGNOSTICS TestFlight (or classic Web Bluetooth on desktop Chrome).

## Procedure (Probe only first)

1. Connect scanner → note **adapter name** and **ATI/ATDP** identity in the log.
2. Tap **Probe ABS / EBCM** only.
3. Export / copy **diagnostic report**. Confirm the report shows:
   - Adapter identification
   - Protocol commands (`ATSP2` / `ATSP6` / …)
   - Target module **role** (`ebcm`, not ecm/bcm mislabel)
   - Request / response IDs
   - Raw responses
   - Parsed C-codes (if any)
   - Phase labels (`ADAPTER_CONNECTED` ≠ vehicle success)
4. Expected honest outcomes:
   - **ADAPTER_LIMITATION** — FIXD `NO DATA` / `?` with no `54`
   - **VEHICLE_COMM_FAILURE** — bus/init errors
   - **ACTIVE_VEHICLE_FAULT** — C/U codes present
   - **CLEAR_ACCEPT_VERIFIED** — only after a confirmed clear with `54` (not this first pass)

## Optional clear pass (owner-confirmed only)

1. Only after Probe evidence is saved.
2. Use **Reset ABS** / **Clear ABS / EBCM** with on-screen confirm.
3. Success requires **clear-accept `54`**. Adapter `OK` alone is **not** success.
4. If `54` then remaining C-codes → **ACTIVE_VEHICLE_FAULT**, not clean success.
5. Lamp self-test: key off → door → 60s → drive >10 mph.

## What not to do

- No App Store submit from this build.
- No purchases for another scanner unless you choose to.
- Do not treat Bluetooth connect as module communication success.
- Do not assume 2010 Silverado addresses are confirmed on this Sierra — candidates only until the module replies.
