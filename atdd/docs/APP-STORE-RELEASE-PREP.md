# App Store release preparation — DUMMY DIAGNOSTICS

**Target submission:** 7 December 2026 (America/Chicago), conditional on testing, trademark clearance, and Michael’s approval.

**Do not submit** without Michael’s explicit approval.

## Identity (unchanged)

| Field | Value |
| --- | --- |
| Bundle ID | `com.netgene.atdd.ble` |
| Marketing version | `1.2.0` |
| Latest TestFlight inspected | Build **57** Apple **VALID** (friendly Outfit/Nunito UI on testflight-field tip; writes on; CDI archived). Run [47197353736](https://github.com/mp720c-star/Netgene/actions/runs/47197353736) @ `9fbd1c1`; uploaded ~2:43 PM America/Chicago, 3 Dec 2026. Prior tip was build **56**. |
| Next field candidate | Build **58** prepared on `cursor/atdd-abs-tpms-diag-8be5` — verified ABS/Traction/StabiliTrak resets, TPMS relearn, diagnostic report export. See `ENGINEERING-ORDERS-ABS-TPMS-20261204.md`. Upload via `atdd-ios-testflight` workflow_dispatch (`upload: true`); do **not** App Store submit until owner approval. |
| Display name (user-facing) | DUMMY DIAGNOSTICS |

## Release gates (blockers)

1. **Trademark clearance** for DUMMY DIAGNOSTICS — before public release.
2. **Physical vehicle + scanner testing** — FIXD and at least one generic ELM327 BLE adapter; record results; no fabricated data.
3. **Unverified write / clear** — keep Mode 04 / module clear / CASE relearn **disabled** on the App Store candidate until field-verified. TestFlight may keep them for controlled testing.
4. **Screenshots + listing** — official copy only (see `APP-STORE-LISTING-DRAFT.md`).
5. **Privacy policy + support** — interim live on https://dummy-diagnostics-legal.vercel.app/privacy/ (+ support/terms/disclaimer); Netlify `dummydiagnostics.com/privacy` still 404 until cutover.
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
- Automotive ignition / electrical troubleshooting (cars & light trucks)
- Vehicle Center
- Maintenance Center
- Car Care for Kids
- AI Troubleshooting Assistant
- Vehicle Service History

**Out of scope for this release (archived, not deleted):** CDI Genius motorcycle/ATV connector pinouts, CDI conversion/rewiring tools, and CDI Genius branding. Archive: `atdd/archive/cdi-genius/`. Do not reactivate without Michael’s approval.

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

## Field restore (TestFlight build 54)

- Uploaded from `cursor/atdd-restore-tf-writes-d119` @ `46d0756` → build **54** VALID (~9:29 PM America/Chicago, 1 Dec 2026) — https://github.com/mp720c-star/Netgene/actions/runs/46802441393
- Channel `testflight-field`; Clear ECM/BCM/ABS/DIC + relearn re-enabled
- Legal/disclosure pack from builds 52–53 **kept**
- Build **50** was not re-cut; install **54** to replace broken gated **53**
- PR #55 (friendly UI) still **open** and **not** in builds 51–54
- One-shot push trigger removed after this upload

## Friendly UI field stack (TestFlight build 57)

- Branch `cursor/atdd-friendly-ui-tf-field-8667` @ `9fbd1c1` stacks PR #55 Outfit/Nunito + charcoal palette onto PR #61 tip.
- Keeps `channel: testflight-field` and `allow_unverified_vehicle_writes: true` from PR #60.
- Does **not** reintroduce CDI Genius into the active Cap package; legal pack retained.
- Stacking on #61/#60/#58 is required: ASC/legal/write-restore tip is not on `main` (Clear DIC lineage ~`cf058ba` / build 50). Do not merge ASC write-gate packages onto `main` without a distinct field channel.
- Apple: `APPLE_PROCESSING_STATE=VALID`, marketing `1.2.0`, build **57** — https://github.com/mp720c-star/Netgene/actions/runs/47197353736
- One-shot push trigger removed after this upload

## CDI Genius removal (TestFlight build 56)

- Branch `cursor/atdd-remove-cdi-genius-d119` @ `8072cbc` → build **56** VALID (~10:55 PM America/Chicago, 1 Dec 2026) — https://github.com/mp720c-star/Netgene/actions/runs/46812902871
- CDI pinout DB, ignition workbench, and powersports CDI surfaces removed from the **active** Cap/classic app and archived under `atdd/archive/cdi-genius/` (71/448 preserved)
- In-app Legal / privacy / support / fees links and `docs/*` legal HTML **retained**
- One-shot push trigger removed after this upload

## App Store candidate (TestFlight builds 52 + 53)

- Primary: `cursor/atdd-testflight-upload-asc-389e` @ `f3cba20` → build **52** VALID (~4:43 PM America/Chicago) — https://github.com/mp720c-star/Netgene/actions/runs/46761845872
- Duplicate docs push @ `5821279` → build **53** VALID (~4:48 PM America/Chicago) — https://github.com/mp720c-star/Netgene/actions/runs/46762517236
- Marketing `1.2.0`; includes release-prep gates + legal pack + Ignition pinout recovery
- These ASC builds keep writes **disabled** (broke field use on installed 53)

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

mike-ai-platform MCP unavailable this run. Progress appended to Google Status Board Doc `1KkCQdfBMGUe4QPG_zFT_GpN66DjFJjdTpPpeZiAIQf4` and mirrored in git.

## Approved publish actions (1 Dec 2026, America/Chicago)

- Legal pack deployed to Vercel project `dummy-diagnostics-legal` (`prj_9mG3mZwq00MrAr1gECMhjh6D7SnI`), production alias `https://dummy-diagnostics-legal.vercel.app/` (all routes HTTP 200).
- Privacy Doc note: https://docs.google.com/document/d/1neGLT6nLNdjkB5p8EjfNDB-h7TZJh0sP7GGaMLLMBoI/edit
- TestFlight ASC-candidate builds **52** and **53** both Apple `VALID` (runs 46761845872 @ `f3cba20`, 46762517236 @ `5821279`).
- Field restore build **54** Apple `VALID` (run 46802441393 @ `46d0756`) with vehicle writes re-enabled; one-shot push trigger removed after upload.
- Netlify cutover **not** performed (no Netlify auth).

## Submission package (this prep)

See `atdd/app-store-submission/` for the 15-part App Store Submission Package and `ASC-COPY-READY.md`.
Website drafts (source): `atdd/website-ready/`; interim live legal: Vercel alias above.
App Store candidate gates writes via `atdd/classic/data/release-gates.js`.
