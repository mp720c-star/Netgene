# Scanner compatibility — DUMMY DIAGNOSTICS

Goal: universal, manufacturer-independent diagnostics for iOS, Android, and Windows — without requiring a specific scanner brand subscription.

## Supported directions (product intent)

| Transport | Status |
| --- | --- |
| Bluetooth Low Energy (BLE) | Primary path on iOS / Android Capacitor |
| Bluetooth Classic | Where the OS permits (not equivalent on iPhone) |
| ELM327-compatible AT command UART | Documented protocol target |
| STN-based adapters | Target when speaking ELM-compatible AT / documented STN extensions |

## Brand targets (claim only after field proof)

FIXD, Veepeak, Vgate, OBDLink, and generic Bluetooth OBD-II scanners — discover over BLE when advertised; identify protocol via ELM init; never bypass proprietary security or licensing.

## Architecture rules

1. Modular scanner driver layer (transport ≠ protocol ≠ vehicle service).
2. Distinguish **Bluetooth connected** from **ECU answered**.
3. Auto-discover compatible scanners the OS exposes.
4. Auto-identify supported communication protocols from documented probes.
5. Document OS and hardware limits honestly in-app and on dummydiagnostics.com.

## Current honesty

Manufacturer-specific ABS / write / learn paths remain labeled until verified on physical vehicles. No fabricated live data. App Store candidate must keep unverified writes disabled (see `APP-STORE-RELEASE-PREP.md`).

## Adapter “reprogram” honesty

| Path | Status |
| --- | --- |
| Runtime AT reconfigure (ATSP/ATSH/ATCRA, J1850 + CAN EBCM) | **Built in** — Probe / Clear / Reset already do this |
| Teach FIXD proprietary ABS dialect from official-app capture | **Pipeline ready** — `atdd/fixd-capture/`; needs a live Sierra ABS capture |
| OBDLink / STN vendor firmware update | **Computer + vendor tool only** — not inside DUMMY DIAGNOSTICS |
| Reflash FIXD firmware | **Not available** — app-locked dongle, no public bootloader |

In-app: **Adapter reach (FIXD / chassis)** button explains these paths for the connected profile.

## Discovery (code)

Web Bluetooth chooser prefers a multi-brand OBD/ELM name list (FIXD, Veepeak, Vgate/iCar, OBDLink, Konnwei, Kiwi, Carista, STN, generic OBD/ELM prefixes), then falls back to “scan all BLE devices.” Native Capacitor BLE still uses the OS device picker (no brand lock). Adapter profile detection in `obdVehicleScan.js` distinguishes FIXD-class vs chassis-capable (OBDLink/Vgate/STN) vs generic ELM — without inventing ECU data.

## Innova Repair Sol 2 / 3020RS (Apple)

Field capture on TestFlight Build 73 (session `diag-mxoosnlo`, 2026-12-15 America/Chicago): the tool advertised as **CodeReader3AF**. Catalog matching treats `CodeReader*` as `innova-3020rs` and opens the experimental Repair Sol 2 VCI path (GATT FFE0 / FFE4 / FFE9). Encrypted handheld report blocks are not decoded into DTCs. Verified vehicle diagnostics remain NOT_TESTED until a probe exchange succeeds.
