# CDI Genius separation report — Dummy Diagnostics

**Date:** 1 December 2026 (America/Chicago)  
**Branch:** `cursor/atdd-remove-cdi-genius-d119` (onto TestFlight build **54** tip with writes restored)  
**Repo:** `mp720c-star/Netgene`  
**Supersedes:** PR #59 branch `cursor/cdi-separation-archive-fd37` for the active Cap package that already includes the legal pack.  
**Constraint honored:** legal/disclosure pack from builds 52–53 **kept**; CDI Genius DB and ties removed from the active app only.

## Removed from active Dummy Diagnostics

- CDI connector pinout UI (`cdiPinoutView`, pinout tables, powersports pinout badges)
- CDI Ignition tools nav / continuity-resistance-spark session UI
- Shipped `cdi-pinout-db.js|json|manifest` from `atdd/classic` and Cap `ios/www`
- Ignition workbench / rewiring tools from the active Cap package
- Tools DDT ports (`ddtEngine.js`, `resistance.js`) and connector SVG assets from the shipped tools bundle
- Root / mike-ai “CDI Genius” active app cards (replaced with archived pointers)
- App Store draft language claiming Ignition & Electrical cited pinouts for this release

## Preserved (not deleted)

- Complete archive at `atdd/archive/cdi-genius/`
- Full **71 / 448** pinout DB under `active-export/pinout-db-complete-71/` (plus build-54 export copy)
- Standalone trees, backups, recovered original web, SHA manifests, extract script
- Powersports symptom rows remain in the shared symptom DB for preservation (active vehicle audience is automotive)
- **Legal / disclosure pack** (privacy, terms, disclaimer, compatibility, licenses, data retention, trademarks, support, pricing, computer; `PrivacyInfo.xcprivacy`; website-ready mirrors)

## Retained automotive functionality

- Car/truck vehicle index (12,097 entries)
- OBD-II Connect Scanner / BLE / FIXD path
- Diagnose / Listen / Look / Code
- DTC guidance, ECM/BCM/ABS tooling already in ATDD
- Automotive ignition / misfire troubleshooting via `diagnosticsEngine.js`
- How-to hub, maintenance jobs, privacy/support docs branding

## App Store / TestFlight

- Listing + release-prep docs updated for automotive-only scope
- **TestFlight candidate prepared in-repo** (this branch). **Not uploaded / not submitted** per order.
- Remaining blockers: trademark clearance, physical vehicle+adapter verification, privacy URL live page, Michael approval, Apple submission still forbidden here

## Tests

Run from `atdd/`: `npm test` (full suite after separation edits).
