# App Store release preparation — DUMMY DIAGNOSTICS

**Target submission:** 7 December 2026 (America/Chicago), conditional on testing, trademark clearance, and Michael’s approval.

**Do not submit** without Michael’s explicit approval.

## Identity (unchanged)

| Field | Value |
| --- | --- |
| Bundle ID | `com.netgene.atdd.ble` |
| Marketing version | `1.2.0` |
| Latest TestFlight inspected | Build **51** (Apple **VALID**, 1 Dec 2026 — Ignition pinout recovery) |
| Display name (user-facing) | DUMMY DIAGNOSTICS |

## Release gates (blockers)

1. **Trademark clearance** for DUMMY DIAGNOSTICS — before public release.
2. **Physical vehicle + scanner testing** — FIXD and at least one generic ELM327 BLE adapter; record results; no fabricated data.
3. **Unverified write / clear** — keep Mode 04 / module clear / CASE relearn **disabled** on the App Store candidate until field-verified. TestFlight may keep them for controlled testing.
4. **Screenshots + listing** — official copy only (see `APP-STORE-LISTING-DRAFT.md`).
5. **Privacy policy + support** — live on dummydiagnostics.com and mirrored in-app docs.
6. **Hardware demo recording** for App Review (BLE adapter path).
7. **Michael approval** before “Submit to App Review.”
8. **AI Project Platform status board** — reporting blocked this run (mike-ai-platform MCP declined); update manually or re-enable MCP later.

## Compatibility claims (truthful only)

Allowed to state when implemented and tested:

- BLE OBD-II with documented ELM327-compatible / STN-style adapters
- Auto-discovery of nearby BLE adapters the OS exposes
- Distinction between Bluetooth link up and successful ECU communication

Not allowed until verified per brand/protocol:

- Guaranteed FIXD / Veepeak / Vgate / OBDLink feature parity
- Bluetooth Classic on iOS (OS limitation — document honestly)
- Proprietary OEM security bypasses (never)

## Feature branding under DUMMY DIAGNOSTICS

- Vehicle Diagnostics
- Auto & Truck Repair Assistant
- Ignition & Electrical Diagnostics
- Vehicle Center
- Maintenance Center
- Car Care for Kids
- AI Troubleshooting Assistant
- Vehicle Service History

## Build 46 inspection (code / CI — not a substitute for vehicle test)

- Uploaded from `cursor/atdd-ecm-bcm-relearn-b652`
- Includes Clear ECM / Clear BCM / Clear ABS / EBCM / Cam-crank relearn (TestFlight testing path)
- App Store candidate must re-gate unverified writes before submit

## Stabilitrak / Traction (TestFlight build 49)

- Uploaded from `cursor/sierra-stabilitrak-toggle-bb15` @ efdf6fb (includes ABS clear budget honesty from PR #50)
- Scanner card button **StabiliTrak / Traction** for the 2008 Sierra SLT path
- Turn Traction OFF = dash-button guidance only (no invented Mode AE Off write)
- Turn ON / Lamps still on = guided key-off → door → 60s → >10 mph after EBCM clear-accept (54)
- ABS / BRAKE staying lit after Clear is expected until that lamp reset finishes; TPMS is still not cleared here
- Apple: `APPLE_PROCESSING_STATE=VALID`, marketing `1.2.0`, build number **49** (uploaded ~8:02 AM America/Chicago, 1 Dec 2026)

## Ignition pinout recovery (TestFlight build 51)

- Uploaded from `cursor/atdd-testflight-upload-389e` @ 2fda285 (includes recovered 71-profile / 448-slot pinout DB + interactive workbench)
- Vehicle + Tools → **Ignition & Electrical Diagnostics**
- Apple: `APPLE_PROCESSING_STATE=VALID`, marketing `1.2.0`, build number **51** (uploaded ~4:20 PM America/Chicago, 1 Dec 2026)

## Clear DIC / dash + ABS (before DIY repair complete)

- Scanner card button **Clear DIC / dash + ABS** (TestFlight path)
- Clears BCM message-center / body codes, then ABS / EBCM, even when DIY repair steps are not finished
- Opens **StabiliTrak / Traction → Turn ON** (lamp reset) after EBCM clear-accept (54)
- Honest: codes/lamps can return until the fault is fixed; TPMS still not cleared

## Status board note

mike-ai-platform MCP authentication was **declined**. Progress for this directive is tracked in git (`atdd/docs/*`) and PR description until the board is available.


## Submission package (this prep)

See `atdd/app-store-submission/` for the 15-part App Store Submission Package and `ASC-COPY-READY.md`.
Website drafts (not live): `atdd/website-ready/`.
App Store candidate gates writes via `atdd/classic/data/release-gates.js`.
