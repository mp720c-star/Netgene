# CDI Genius → Dummy Diagnostics recovery report

**Date:** 2026-12-01 (America/Chicago)  
**Audience:** ChatGPT project memory / Apple submission prep  
**Product surface:** Dummy Diagnostics (ATDD) — **Ignition & Electrical Diagnostics** (no “CDI Genius” branding)

## Counts

| Metric | Original (`web/app.js` SHA-256 `b01eee…da5a2c`) | Previously integrated ATDD | Now integrated |
| --- | ---: | ---: | ---: |
| Profiles | **71** | 69 | **71** |
| Pin slots | **448** | 436 | **448** |
| Verified | 58 | 58 | 58 |
| Unverified | 9 | 9 | 9 |
| Reference (incl. SIM) | 4 | 2 | 4 |
| Vehicle-index CDI workflows | 71 | 69 | **71** |

### Gap that was recovered
- `SIM_DC_01` and `SIM_AC_01` (simulated / reference labeled) — previously excluded on purpose; now shipped with clear simulated labels.
- Interactive **Identification** + **Rewiring projects** workbench (connector grids, pin specs, color swatches, conversion mapping) — was missing from Dummy Diagnostics UI; restored from original `web/app.js` / `index.html` logic.

### Profile key parity
- All **71** original `pinoutDB` keys present in `atdd/ios/www/data/cdi-pinout-db.json` and classic twin.
- `cdi-profiles.json` created/located at:
  - `atdd/ios/www/data/cdi-profiles.json`
  - `atdd/classic/data/cdi-profiles.json`
- No missing connector layouts, wire colors, voltages, or citations relative to the hashed original `app.js`.

## Sources used
1. **OneDrive original:** `CDI_Genius_App/web/app.js` + `web/index.html` (copied under `atdd/recovered/cdi-original-web/`).
2. **Manufacturer references:** `CDI_Genius_App_source_scratch` (DOC/TXT scratch notes + PDFs cited only).
3. **Hosted backup URL:** `https://mike-paine-project-memory.mikepaine.chatgpt.site/api/files?id=134e97b96f5cd9e7b685b3acb56115f4b9914481077ad6c946dc302202ffe012` → **HTTP 401 Unauthorized** in this environment. Recovery proceeded from OneDrive originals instead.

## Integrated functionality
- Vehicle tab: CDI-backed motorcycle / ATV / ATC / dirt bike / snowmobile / generic profiles open **Ignition & Electrical** interactive workbench + cited pinout tables.
- Tools → **Ignition & Electrical**: same workbench over full 71-profile DB.
- Provenance badges preserved: verified / unverified / reference / simulated.
- Conversion / rewiring maps use original role/`funcKey` matching — not AI-generated pinouts.

## Still not redistributed (rights / Apple)
- Manufacturer **PDF manuals** and Word scratch files from `_source_scratch` are **not** packaged into the iOS app.
- Citations remain as text source strings on each profile.
- Three sample continuity demo models under `cdi-genius/` remain **not shipped**.
- **Do not invent** any missing electrical specification; if a value is absent, leave it absent/labeled.

## Missing functionality vs original standalone web app
| Original feature | Status in Dummy Diagnostics |
| --- | --- |
| Full 71-profile pinoutDB | Restored |
| Interactive connector Identification | Restored (`ignitionWorkbench.js`) |
| Rewiring project mapping | Restored |
| Embedded manufacturer PDF viewer / scratch docs | **Not** shipped (rights) |
| “CDI Genius” branding / standalone PWA chrome | Intentionally omitted |
| Hosted ChatGPT-site binary backup | Unreachable (401); OneDrive used |

## Verification
- `node atdd/classic/tests/vehicle-index.test.mjs` — pass (71 / 448)
- `node atdd/ios/scripts/verify-ios-content.mjs` — pass (71 profiles, 12434 index entries)

## Apple submission note
Confirm distribution rights for cited OEM wiring data before App Store review. Ship only the structured pinout database and interactive UI derived from the owned original web app; keep OEM PDFs out of the binary unless licensed for redistribution.
