# TestFlight candidate prep — CDI separation (NO UPLOAD)

**Branch:** `cursor/cdi-separation-archive-fd37`  
**Marketing version:** `1.2.0`  
**Bundle ID:** `com.netgene.atdd.ble`  
**Order constraint:** prepare candidate only — **do not upload to TestFlight, do not submit to App Review, do not spend**.

## Candidate contents

- Automotive / light-truck Dummy Diagnostics only
- CDI Genius archived at `atdd/archive/cdi-genius/` (71/448 DB preserved)
- Regression: `cd atdd && npm test` — PASS on this branch

## Build steps (when Michael authorizes spend / upload)

1. From a Mac with signing secrets: sync Cap www (`node ios/scripts/sync-www.mjs ios`), then Xcode archive.
2. Increment build number beyond last uploaded TestFlight build.
3. Upload via existing CI / Transporter only after explicit approval.
4. Update Shared AI Status Board with Apple processing state.

## Current blockers (unchanged)

- Trademark clearance for DUMMY DIAGNOSTICS
- Physical vehicle + BLE adapter verification
- Live privacy page on dummydiagnostics.com
- Michael approval before any Apple action
