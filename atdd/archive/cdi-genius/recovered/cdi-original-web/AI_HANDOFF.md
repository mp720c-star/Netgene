# CDI Genius — Shared AI Handoff

**Status:** PAUSED — Mike switched gears 2026-09-07.  
**Last updated:** 2026-09-07 ~01:20 (America/Chicago)  
**AI:** Cursor  
**Scope of this update:** Pause CDI Genius. Do **not** add Tecate or other pinouts. Current work is Auto Truck Diagnostics for Dummies.

## STOP — Mike switched gears (2026-09-07)

Mike's exact instruction: *"switch gears start auto truck diagnostics for dummies app inform ais to do the same"*

- **Do not continue** catalog / pinout / Tecate work until Mike **explicitly** returns to CDI Genius.
- **Do not mix** this tree with Auto Truck Diagnostics, the Ravin Lookup Tool, or their installers.
- **Do not delete** CDI Genius files. **Do not move or overwrite** the signed Desktop 1.1.0 EXEs.
- Catalog remains **71** profiles (**58** verified). Unread Tecate SM stays on disk unread. Desktop copies stay put.

**Exact next recommended action for CDI Genius: STOP.** Do not add Tecate or other pinouts until Mike explicitly returns to this product.

**All assistants (ChatGPT / Claude / Gemini / Copilot / Cursor):** leave this tree idle. Go to the new project and read **that** folder's `AI_HANDOFF.md`:

`C:\Users\defaultuser0\OneDrive\Auto_Truck_Diagnostics_for_Dummies`

## How the assistants communicate

This folder is the shared mailbox. Every assistant reads and updates these files instead of private chat history:

| File | Who uses it |
|---|---|
| `AGENTS.md` | Binding rules for Cursor, ChatGPT, Claude, Copilot, Gemini |
| `CDI_MASTER_REQUIREMENTS.md` | Product contract |
| `AI_HANDOFF.md` | This file — current status and next action |
| `CLAUDE.md` | Claude entry point |
| `CHATGPT.md` | ChatGPT / Codex entry point |
| `GEMINI.md` | Gemini entry point |
| `.github/copilot-instructions.md` | Copilot entry point |

Project root: `C:\Users\defaultuser0\OneDrive\CDI_Genius_App`  
Canonical app: `web/` (`pinoutDB` in `web/app.js`)  
Windows wrapper: `windows/`  
Keep **separate from Ravin**.

ChatGPT's earlier inventory note remains at  
`C:\Users\defaultuser0\Documents\Codex\2026-09-03\chat-gpt-in-charge-cursor-grok\outputs\CDI_GENIUS_FOR_CLAUDE_2026-09-06.md`  
Treat it as historical. Recheck current files before repeating its findings.

## Work completed

### Cursor (2026-09-07 — pause; switch to Auto Truck Diagnostics)

Mike paused CDI Genius. This file is a merge, not a wipe: catalog history below is unchanged. No pinouts were added, deleted, or “cleaned.” Desktop `CDI_Genius_1.1.0_x64_Setup.exe` and `CDI_Genius_1.1.0_x64_Portable.exe` were not moved or overwritten.

- Status set to **PAUSED**.
- ChatGPT / Claude / Gemini / Copilot entry points told to stop here and open `C:\Users\defaultuser0\OneDrive\Auto_Truck_Diagnostics_for_Dummies`.
- New product is a separate tree. Do not copy `pinoutDB` or mix installers.

### Cursor (2026-09-07 01:13 — put finished app on Desktop)

Mike asked to put the finished app on the Desktop. Did **not** rebuild a duplicate app, invent pinouts, or put secrets in the tree.

- Confirmed `web/` vs `windows/app/` runtime is byte-identical: `index.html`, `app.js`, `vendor/tailwind.css`, `vendor/chart.js` (`fc /b` no differences).
- Current production pair is **1.1.0** in `windows/dist/` (71-profile `package.json` description; `windows/app/` matches live `web/`). Older **1.0.0** signed EXEs remain in `windows/dist/` and lag this catalog — do not use those as the current Desktop app.
- Copied the signed 1.1.0 pair to Desktop (hashes match `windows/dist/`):
  - `C:\Users\defaultuser0\Desktop\CDI_Genius_1.1.0_x64_Setup.exe` — 111,386,856 bytes — `Get-AuthenticodeSignature` **Valid** — signer `CN=Michael Paine, O=Michael Paine, L=Superior, S=wi, C=US` — SHA256 `B457573EDD5568C68ED76111B136865954CE1EDB3055D9CC4361A1D947B06FB5`
  - `C:\Users\defaultuser0\Desktop\CDI_Genius_1.1.0_x64_Portable.exe` — 111,219,128 bytes — `Get-AuthenticodeSignature` **Valid** — same signer — SHA256 `39C96DBB4C78DE76C10394AEDC49B89A58FE984067B3B73DDB193E2935B4FEA0`
- Unsigned leftover copies in `%TEMP%\cdi-genius-build\` were **not** copied.
- No Azure credentials written into the repo.

### Cursor (2026-09-07 — Gemini on board)

- Added `GEMINI.md` as Gemini's project entry point for this same tree. Did not rebuild the app, invent pinouts, or overwrite `pinoutDB`.
- Listed Gemini in `AGENTS.md` and the README shared-AI section.
- Built `C:\Users\defaultuser0\Desktop\CDI_Genius_Gemini.zip` — 227,257 bytes (instructions + `web/` + `windows/app/` runtime; no `node_modules`, `dist`, `_source_scratch`, or secrets).
- Catalog unchanged: **71** profiles (**58** verified). Next engineering action remains the unread Tecate SM.

### ChatGPT (2026-09-06, inventory only)

- Located the live project and confirmed `pinoutDB` is embedded JS, not SQLite.
- Counted 19 profiles; warned that five IgniTech auto-extracts plus older records were unverified; NX650 with/without-block URL looked inconsistent at that time; README still said 9 vehicles; Identification UI did not render `source`.
- Did not edit project files.

### Claude (after that inventory, already in this tree)

- Added `source` + `provenance` (`verified` / `unverified` / `reference`) on all 19 profiles.
- Resolved NX650: both IgniTech "with block" and "without block" docs were read; POWER/GND/PULSE/COIL match; kill/tach left unused rather than guessed; record marked `verified`.
- Marked XR650L, XL600, DR650 `verified`; KTM SX250, Gas Gas EC250, Suzuki Freewind, Yamaha DT125LC remain `unverified` auto-extracts.
- Older ATV/bike/sled records now explicitly say they have no independent citation.
- Added Identification **Source & Verification** banner (`detail-provenance`) and updated README counts.

### Cursor (earlier this day)

- Moved the Cursor workspace to `CDI_Genius_App`.
- Added the shared instruction/handoff files listed above so ChatGPT and Claude join this same tree.
- Dropdown labels now append `[verified]` / `[unverified]` when the name does not already say so.
- Rewiring matrix now shows source and target provenance plus citation text.

### Cursor (this session — dirt bike / ATV / sled pinout request)

Mike asked for pinouts for all dirt bikes, 4-wheelers, and snowmobiles. That catalog does not exist as public machine-readable text. Work done instead:

- Downloaded and read IgniTech SPARKER DCCDI / DCCDIP `.doc` wiring tables (Word COM text extract).
- Spot-checked the four previously auto-extracted records against those docs. All four **matched** and were marked `verified` (`KTM_SX250_AC`, `GASGAS_EC250_AC`, `SUZUKI_FREEWIND_DC`, `YAMAHA_DT125LC_DC`). Missing kill/tach/block colors were left unused.
- Added 30 new profiles from those same tables (dirt/dual-sport + Yamaha YFM200 / YFM350 Warrior, including the Warrior sealed-connector variant). Sidestand/neutral/YPVS/start-enable wires were not modeled as kill.
- Added dropdown group `Dirt Bikes / Dual-Sport`. `populateSelector()` now also keeps unknown categories instead of dropping them.
- Recategorized existing off-road bikes into that group. GSX-R and Freewind stay under Motorcycles / Bikes.
- **Contradiction preserved, not overwritten:** older unverified `KAWASAKI_KLR650_AC` wire colors do **not** match the IgniTech KLR650 DC-CDI table. New `KAWASAKI_KLR650_DC` stores the SPARKER install. The AC record stays unverified.
- Correction to earlier research: IgniTech is not motorcycles-only. It publishes at least two ATV tables (`Yamaha YFM200 1984.doc`, `Yamaha YFM350 Warrior.doc`). Still no IgniTech snowmobile manuals.
- Did not invent Honda TRX / Grizzly / GY6 / Polaris / Ski-Doo pinouts. Those seven older records remain `unverified`.

### Claude (this session, concurrent with Cursor's edits above)

Earlier in this session (before this shared-handoff structure existed), also: fixed a packaging bug where `windows/package.json`'s `nsis`/`portable` targets shared one `artifactName`, causing the portable build to silently overwrite the installer; obtained an Azure Trusted Signing account already set up for the Ravin project (`ravin-ai-signing` / `ravin-ai-public`, identity validated as Michael Paine, individual — no joint/organization identity exists, since no registered business covers both Michael Paine and Shane Riley) and used it via `signtool.exe` + Microsoft's `Azure.CodeSigning.Dlib.dll` to sign the Windows EXEs, verifying each signature independently with `Get-AuthenticodeSignature` (not just trusting the signing tool's own success message) rather than the exe's own build-time `signtool.exe` step, which is a no-op self-signed/unsigned artifact and must not be mistaken for a trusted signature; set `author`/`contributors` in `windows/package.json` to "Michael Paine & Shane Riley" (shows as CompanyName in the exe's file properties — this is metadata only, not a second identity on the certificate); added 8 motorcycle profiles from IgniTech SPARKER install manuals; fixed a real UI bug where `populateSelector()`'s substring-based dropdown grouping (`key.includes('GSXR')` etc.) would have made the 8 new profiles invisible, by adding an explicit `category` field to all 19 profiles and grouping by that instead.

After discovering Cursor's concurrent edits (via this harness's file-change-on-disk notifications) mid-session: read `AGENTS.md`, `CLAUDE.md`, this file, and `CDI_MASTER_REQUIREMENTS.md` per the mandatory start protocol; confirmed `web/app.js` and `windows/app/app.js` were byte-identical and all 19 `pinoutDB` keys (including `SKI_DOO_REV_DC`, which uses non-standard 5-space indentation) were intact — no data was lost across the concurrent edits; rebuilt `windows/dist/` one more time from that confirmed-synced state and re-signed both EXEs, so the shipped artifact reflects the combined Claude+Cursor work, not a possibly-racy intermediate state.

Two research passes (background agents) specifically hunted for ATV/snowmobile pinouts from public sources: both came back with zero usable results (OEM ATV/sled wiring diagrams exist almost exclusively as scanned images, not machine-readable text; IgniTech, MSD Powersports, Rick's Motorsport Electrics, and Trail Tech were checked and ruled out for this category). This is a real gap, not a shortcut — see "Exact next recommended action" below for how to actually close it.

### Claude (this session — Honda TRX450 Foreman/Sportrax ICM, image-reading approach)

Mike asked for another idea to close the ATV/sled gap. Found and downloaded the actual 1998-2004 Honda TRX450 Foreman/Sportrax factory service manual (archive.org, 484 pages, covers TRX450S/ES/FM/FE) and read it directly — both its OCR text layer (via `pdftotext`) and its scanned page *images* (rendered to PNG with PyMuPDF/`pymupdf`, since `pdftoppm` is not installed in this environment) at up to 30x zoom. This is a genuinely different method from the two prior research passes, which were text-only and never opened an image.

Result: **partial success, reported honestly rather than padded.** Section 18 "IGNITION SYSTEM" has peak-voltage test procedures that state wire color and function together in prose (not diagram-traced) — from these, confirmed: `COIL` = Black/Yellow (100V+ min. peak voltage spec), `PULSE+`/`PULSE-` = Blue/Yellow / Green/White (0.7V+ min. spec), and the ICM 4P connector's 4th wire (Yellow) is an AC-sensor reference line to the alternator, not one of this app's 6 functions. Added as `HONDA_TRX450_ICM_DC`.

**Could not confirm POWER/GND colors and marked the profile `unverified` as a whole** (not `verified`, even though 3 of 6 functions are solidly sourced) because: the ICM's separate 2P connector is confirmed by text to carry switched power + a distinct ICM ground wire, and one of its two wires is clearly legible as "Black/White" on the diagram, but the second wire's exact color could not be resolved even at 30x zoom (real scan-quality ceiling, not a technique problem — confirmed by trying an alternate manualslib.com copy of the same manual, which showed the identical limitation). An initial candidate read of "Light green/Red" for that second wire was checked against the manual's own text and found to belong to a *different* circuit (the neutral/reverse switch) — caught before it was published as fact. POWER and GND pins are left `UNUSED` with a note explaining exactly what's confirmed vs. not, rather than guessed. See the `HONDA_TRX450_ICM_DC` `source` field in `web/app.js` for the full citation.

This is a usable method for closing more of the ATV/sled gap (Mike, if you own one of the still-unverified machines, a phone photo of its actual CDI/ICM connector — even blurry — plus a multimeter check of the 2 unknown wires would let this get finished and promoted to `verified`) but it is slow — this one connector took a full research session. It does not scale to "every ATV and snowmobile" on its own.

## Files changed in this Cursor session

- `web/app.js` — verified 4 IgniTech auto-extracts; added 30 sourced dirt-bike/ATV profiles; Dirt Bikes category + unknown-category fallback.
- `windows/app/app.js` — byte-copied from `web/app.js` after the edit (`fc /b` identical).
- `README.md` — profile counts updated to 49.
- This file.

## Files changed in this Cursor internet-search session

- `web/app.js`, `windows/app/app.js` — added `YAMAHA_YFZ350_BANSHEE_AC`, `YAMAHA_YFM450_KODIAK_2005_DC`, `POLARIS_INDY440_500_1996_98_AC`, `POLARIS_INDY_XLT_1996_98_AC`. Did not overwrite `POLARIS_INDY500_AC`.
- `README.md` — profile count 58 → 62.
- This file.

## Tooling added this session (Claude)

Added `windows/.claude/skills/run-cdi-genius/` — a Playwright `_electron` batch driver (`driver.mjs`) plus `SKILL.md`, so any assistant can actually launch the packaged app and screenshot/interact with it to verify a change instead of trusting `node --check`. Verified live end-to-end this session: launched, selected `HONDA_TRX450_ICM_DC`, clicked a pin, read the provenance banner via `eval`, switched to Rewiring mode — all screenshotted to `windows/.claude/skills/run-cdi-genius/shots/`. Added `playwright-core` as a `windows/package.json` devDependency (not bundled into the shipped installer — `build.files` whitelist excludes `node_modules`). No `tmux`/`xvfb` on this host, so it's a batch driver (whole command script piped in at once), not a persistent REPL — see the skill's own Gotchas section.

This closes part of the "Windows / Electron launch NOT RUN" gap noted earlier in this file — an assistant can now actually run the click-through the release gate in `CDI_MASTER_REQUIREMENTS.md` asks for, not just claim to.

## Files changed in this Cursor 3-wheeler find pass

- `web/app.js`, `windows/app/app.js` — added `HONDA_ATC200X_8385_AC`, `HONDA_ATC250ES_8587_AC`, `YAMAHA_YTZ250_TRIZ_AC`. `fc /b` identical.
- `README.md` — profile count 62 → 65.
- This file.
- Working copies only (not app runtime): `_source_scratch/atc/` factory PDFs and rendered ignition pages.

## Files changed in this Cursor continue-finding pass (same day)

- `web/app.js`, `windows/app/app.js` — finished `HONDA_ATC350X_8586_AC` and `HONDA_ATC250SX_8587_AC`; added `HONDA_ATC250R_8586_AC`, `HONDA_ATC200X_8687_AC`, `HONDA_ATC250R_1981_AC`, `YAMAHA_YTM200K_AC`. `fc /b` identical.
- `README.md` — profile count 65 → 71.
- This file.
- Working copies only: more oscarmayer factory SMs in `_source_scratch/atc/` (ATC250R 81-84 / 85-86, ATC200X 86-87, YTM200K, Tecate 84-85 unread).

## Files changed in this Cursor Desktop-copy pass

- `C:\Users\defaultuser0\Desktop\CDI_Genius_1.1.0_x64_Setup.exe` — copied from `windows/dist/` (not rebuilt).
- `C:\Users\defaultuser0\Desktop\CDI_Genius_1.1.0_x64_Portable.exe` — copied from `windows/dist/` (not rebuilt).
- This file.

## Files changed in this Cursor Gemini-onboard pass

- `GEMINI.md` — Gemini entry point.
- `AGENTS.md` — Gemini listed with Cursor/ChatGPT/Claude/Copilot (rules unchanged).
- `README.md` — shared-AI section now includes Gemini.
- `C:\Users\defaultuser0\Desktop\CDI_Genius_Gemini.zip` — 227,257 bytes. Contains instruction files, `GEMINI.md`, `START_HERE.txt`, `web/` runtime, and `windows/app/` runtime only.
- This file.

## Files changed in this ChatGPT zip pass

- `C:\Users\defaultuser0\Desktop\CDI_Genius_ChatGPT.zip` — 225,493 bytes. Same copy at project root `CDI_Genius_ChatGPT.zip`. Contains instruction files, `web/` runtime, and `windows/app/` runtime only.
- This file.

## Files changed in this ChatGPT-add / error-fix pass

- `CHATGPT.md` — full ChatGPT/Codex entry point for this folder.
- `C:\Users\defaultuser0\.codex\config.toml` — trusted project `c:\users\defaultuser0\onedrive\cdi_genius_app` (outside the app tree; no secrets added to the repo).
- `web/app.js`, `windows/app/app.js` — `loadProfile()` ignores unknown keys instead of throwing; removed unused `sortedSlots`. `fc /b` identical.
- This file.

## Files changed in this Claude session

- `windows/package.json` — fixed `artifactName` collision between `nsis`/`portable` targets; set `author`/`contributors` to "Michael Paine & Shane Riley".
- `web/app.js`, `windows/app/app.js` — added 8 IgniTech-sourced motorcycle profiles; added `provenance` field to all 19 profiles; replaced substring-based dropdown grouping with an explicit `category` field.
- `web/index.html`, `windows/app/index.html` — added the Identification-view Source & Verification banner (`detail-provenance`).
- `README.md` — updated stale profile counts.
- `windows/dist/CDI_Genius_1.0.0_x64_Setup.exe`, `windows/dist/CDI_Genius_1.0.0_x64_Portable.exe` — rebuilt and signed with Azure Trusted Signing (`ravin-ai-signing` / `ravin-ai-public`), from the confirmed-synced state after Cursor's concurrent edits.
- `web/app.js`, `windows/app/app.js` — added `HONDA_TRX450_ICM_DC` (partial, `unverified`); re-synced and re-signed `windows/dist/` afterward.
- `windows/package.json` — `npm audit fix` resolved 4 `fast-uri` CVEs (no breaking change); `npm audit fix --force` (explicitly requested by Mike after being told it was a breaking change) upgraded `electron` `^37.2.0` → `^44.2.0`, resolving the remaining 2 high-severity Electron/Chromium CVEs. `npm audit` now reports 0 vulnerabilities.
- Re-tested after the Electron bump before rebuilding: ran the `run-cdi-genius` driver's full click-through (all 71 `pinoutDB` profiles in Identification mode + every pin, every source/target combination in Rewiring mode) with `page.on('console'/'pageerror')` listeners attached — zero errors on Electron 44, same as the Electron 37 baseline. Screenshotted the landing page on Electron 44 for a visual diff check (`windows/.claude/skills/run-cdi-genius/shots/electron44-check.png`) — renders identically.
- `windows/dist/CDI_Genius_1.0.0_x64_Setup.exe`, `windows/dist/CDI_Genius_1.0.0_x64_Portable.exe` — rebuilt on Electron 44 and re-signed; `Get-AuthenticodeSignature` → `Status: Valid` on both, independently re-checked.
- This file.

**Note for whoever builds next:** the Electron 44 binary is not present in a fresh `npm install` until it actually downloads — if `npm start` fails with `Electron failed to install correctly`, run `node node_modules/electron/install.js` (this happened once this session; a `timeout`-wrapped smoke test killed the download mid-stream). Also: `npm run dist:win` hit a one-time `EPERM: operation not permitted, rename ... dist\win-unpacked.tmp` on the first attempt after the Electron bump — looked like a transient OneDrive-sync file lock on the freshly-extracted Electron zip, not a real failure; it succeeded on immediate retry with no other changes.

## Current database (do not "complete" by deleting unverified rows)

| Provenance | Count | Keys |
|---|---:|---|
| `reference` | 4 | `GENERIC_DC`, `GENERIC_AC`, `SIM_DC_01`, `SIM_AC_01` |
| `verified` | 58 | Prior verified set plus the nine 3-wheeler keys now in `web/app.js` (`HONDA_ATC200X_8385_AC`, `HONDA_ATC200X_8687_AC`, `HONDA_ATC250ES_8587_AC`, `HONDA_ATC250SX_8587_AC`, `HONDA_ATC250R_1981_AC`, `HONDA_ATC250R_8586_AC`, `HONDA_ATC350X_8586_AC`, `YAMAHA_YTZ250_TRIZ_AC`, `YAMAHA_YTM200K_AC`). YTM200K POWER is unused because the same SM prints Brown and Black/Red for the charge coil. |
| `unverified` | 9 | `CHINESE_GY6_DC`, `YAMAHA_GRIZZLY_400`, `HONDA_TRX300EX_AC`, `SUZUKI_GSXR750`, `KAWASAKI_KLR650_AC`, `POLARIS_INDY500_AC`, `SKI_DOO_REV_DC`, `HONDA_TRX450_ICM_DC`, `YAMAHA_YFM450_KODIAK_2005_DC` (Kodiak and TRX450 have sourced pulse/coil colors; POWER/GND/KILL unused) |

Exact XL600/DR650 keys are in `web/app.js`; do not rename them casually.

## Tests performed

| Test | Result | Notes |
|---|---|---|
| Identification provenance banner | PASS | GY6 shows unverified warning; XR650L shows “Source Verified” |
| Dropdown `[verified]` / `[unverified]` labels | PASS | Live UI 2026-09-06 |
| Rewiring provenance banner | PASS | Indy 500 citation warning + XR650L IgniTech citation |
| AC→DC mismatch warning | PASS | Polaris Indy 500 AC → Honda XR650L DC |
| `node --check` on current `web/app.js` | PASS | This session |
| Tailwind rebuild + copy into `windows/app/` | PASS | `web/vendor/tailwind.css` copied |
| Windows / Electron launch | NOT RUN | Pending Mike `npm start` in `windows/` |
| Spot-check of 4 auto-extracted IgniTech `.doc` files | PASS | 2026-09-06; all four matched; marked `verified` |
| Identification: YFM200 + KTM SX250 banners | PASS | Live UI `http://127.0.0.1:8765/` — Source Verified |
| Identification: GY6 / Indy 500 still unverified | PASS | Live UI 2026-09-06 |
| Dropdown groups | PASS | 6 groups, 49 options (35 Dirt Bikes, 6 ATVs, 2 Sleds) |
| Rewiring YFM200 → YFM350 Warrior | PASS | Verified citations + DC/DC map |
| AC→DC mismatch warning (recheck) | PASS | `system-mismatch-note` still present for Indy 500 → XR650L |
| `web/app.js` vs `windows/app/app.js` | IDENTICAL | `fc /b` after this session |
| `node --check` `web/app.js` after Banshee/Kodiak/Indy 96-98 add | PASS | 2026-09-06 evening |
| `web/app.js` vs `windows/app/app.js` after internet pass | IDENTICAL | `fc /b` |
| Identification: Banshee banner | PASS | Live UI `http://127.0.0.1:8765/` — SOURCE VERIFIED, Yamaha 3GG-AE2 citation |
| Identification: Kodiak 2005 banner | PASS | UNVERIFIED warning + factory SM citation; PULSE+ White/Red shown |
| Dropdown groups after add | PASS | 61 options (10 ATVs, 3 sleds, 42 dirt, 3-Wheelers still empty) |
| Rewiring: 1996-98 Indy → GY6 | PASS | Verified source citation + `SYSTEM MISMATCH (AC/DC)` |
| Rewiring: 1996-98 Indy → Banshee | PASS | Both verified citations; AC/AC map |
| `node --check` after Indy XLT add | PASS | 2026-09-07 |
| `node --check` after three 3-wheeler adds | PASS | 2026-09-07 |
| `web/app.js` vs `windows/app/app.js` after 3-wheeler add | IDENTICAL | `fc /b` |
| Identification: ATC200X / ATC250ES / Tri-Z banners | PASS | Live UI `http://127.0.0.1:8765/` — SOURCE VERIFIED + factory citations |
| Dropdown `3-Wheelers / ATCs` | PASS | 9 verified options; 71 total |
| Rewiring: ATC200X → GY6 | PASS | Verified source citation + `SYSTEM MISMATCH (AC/DC)` |
| Rewiring: ATC200X → Tri-Z | PASS | Both verified; mismatch note hidden (AC/AC) |
| `node --check` after ATC350X / ATC250SX / 250R / 200X 86-87 / YTM200K add | PASS | 2026-09-07 |
| `web/app.js` vs `windows/app/app.js` after continue-finding pass | IDENTICAL | `fc /b` |
| Identification: ATC350X / ATC250SX / ATC250R 81 / ATC250R 85-86 / ATC200X 86-87 / YTM200K | PASS | Live UI `http://127.0.0.1:8765/?v=71` — SOURCE VERIFIED; YTM200K POWER unused (N/C) |
| Rewiring: ATC250R 85-86 → GY6 | PASS | Verified source + mismatch `display:block` |
| Rewiring: ATC200X 83-85 → ATC200X 86-87 | PASS | Both verified; mismatch hidden (AC/AC). Kill/pulse-return colors differ; records were not merged. |
| Files + internet catalog search | PARTIAL | Local drafts/zips checked; ATC/Raptor/TRX400EX still no text; Ski-Doo 1999 PDF ohms only |
| Electrical accuracy | NOT CERTIFIED | Never infer this from a syntax check or UI pass |
| `web/` vs `windows/app/` runtime (`index.html`, `app.js`, vendor CSS/JS) | IDENTICAL | `fc /b` 2026-09-07 01:13 before Desktop copy |
| Desktop `CDI_Genius_1.1.0_x64_Setup.exe` Authenticode | VALID | Independent `Get-AuthenticodeSignature` after copy; 111,386,856 bytes; signer Michael Paine |
| Desktop `CDI_Genius_1.1.0_x64_Portable.exe` Authenticode | VALID | Independent `Get-AuthenticodeSignature` after copy; 111,219,128 bytes; same signer |
| Mike Identification + Rewiring click-through of Desktop EXEs | PENDING | Release gate in `CDI_MASTER_REQUIREMENTS.md` still requires Mike |
| `windows/dist/CDI_Genius_1.0.0_x64_Setup.exe` Authenticode signature | VALID | 2026-09-06, `Get-AuthenticodeSignature` → `Status: Valid`, checked independently of signtool's own success message. The build's own internal `signing with signtool.exe` step is a no-op/self-signed artifact and is NOT this signature — do not confuse the two. |
| `windows/dist/CDI_Genius_1.0.0_x64_Portable.exe` Authenticode signature | VALID | 2026-09-06, same independent check |
| `npm start` (Electron launch, non-visual smoke test) | Launched, no app-level JS errors in console | 2026-09-06. Console output was generic Chromium GPU/network-cache sandbox noise only (no display in this environment) — this is NOT the same as the visual click-through Mike still owes per the release gate in `CDI_MASTER_REQUIREMENTS.md` |
| `windows/app/` vs `web/` sync check | IDENTICAL (byte-for-byte diff) | 2026-09-06, confirmed after discovering Cursor's concurrent edit, before rebuilding |
| ATV/snowmobile pinout research, pass 1 (background agent, public sources) | SUPERSEDED | Earlier “IgniTech motorcycles only” claim was wrong — DCCDI manuals include YFM200 and YFM350 Warrior. Snowmobile still 0. |
| ATV/snowmobile pinout research, pass 2 (background agent, retry after pass-1 stall, different sources) | 0 usable results | MSD Powersports ATV kits checked — each missing 3+ of the app's 6 modeled functions (their kits supply their own coil/battery, so OEM POWER/GND/COIL are undocumented); Rick's Motorsport Electrics and Trail Tech publish plug-in kits with no wire-color tables to extract |

## Failures and remaining unknowns

1. Seven older vehicle profiles still have no independent source citation (GY6, Grizzly, TRX300EX, GSX-R 750, KLR650 AC, Indy 500, Ski-Doo Rev).
2. Most Honda/Yamaha/Polaris/Suzuki/Kawasaki ATVs and snowmobiles still lack a citable public **text** pinout. Nine Honda/Yamaha 3-wheelers are now sourced from factory SMs. Kawasaki Tecate 84-85 PDF is on disk unread. More web crawling will not produce “all makes and models.”
2b. Yamaha YTM200K SM prints two charge-coil colors: Brown–Black (page 6-2) vs Black/Red (pages 6-1 and 7-30). POWER left unused; other ignition colors were modeled.
2c. Honda ATC200X 83-85 (Black kill, Green pulse return) is not the same as 86-87 (Black/White kill, Green/White pulse return). Both records kept.
2d. Honda ATC250R 1981 CI-14 (Black kill, Green pulse return) is not the same as 1985-86 (Black/White kill, Green/White pulse return). Both records kept. 82/83-84 addenda were not used for pin colors.
2a. `POLARIS_INDY500_AC` (unverified, older) contradicts the 1996-98 Polaris electrical SM used for `POLARIS_INDY440_500_1996_98_AC`. Both records are kept.
3. `KAWASAKI_KLR650_AC` (unverified, older) contradicts IgniTech’s KLR650 DC SPARKER table. Both records are kept.
4. No import/export or persistent user-edit database exists. Do not promise one until implemented.
5. Archived RN/Expo samples (Yamaha XV250 1995, Honda CBR600 2001, Kawasaki KE100 1976) are a different schema. Do not auto-merge.
6. **1.1.0 is the current Windows pair** (71 profiles, signed Valid, copied to Desktop 2026-09-07). Older `windows/dist/CDI_Genius_1.0.0_x64_*.exe` files still exist and lag this catalog — do not ship or run those as the current app.
7. No joint Michael Paine + Shane Riley code-signing identity exists (no registered business); Shane currently has no signing access at all pending his Azure AD email for an RBAC grant on the existing individual-validated certificate.

## Mike's catalog goal (2026-09-06, explicit)

Every **dirt bike**, **4-wheeler**, **3-wheeler**, and **snowmobile** should be in the app. That is the product target. It is **not** authorization to invent wire colors, pin numbers, AC/DC type, or kill-switch behavior. Nine 3-wheeler profiles now exist. Most still-used ATVs/sleds and modern dirt bikes still have no citable public text pinout.

### Cursor (figure-it-out pass)

Read eight more IgniTech `.doc` tables and added only what they printed:

- ATV: `LONCIN_ATV300_DC`
- Dirt/dual-sport: XL600 electric-start, XLV600 Transalp, TW125, TDR125, DR650 1994 electric-start, TT600 TCI, XT600E 1990-95

`pinoutDB` after the IgniTech pass was **58** profiles. The later internet pass added 3 more (see below). Dropdown reserved `3-Wheelers / ATCs`; that group now has three verified profiles (see the 2026-09-07 find-the-manuals pass).

### Cursor (internet search pass — 2026-09-06 evening)

Searched public factory/aftermarket text (Archive.org, Yamaha supplementary SM OCR, Polaris 96-98 electrical SM). Added only what those documents print:

- ATV: `YAMAHA_YFZ350_BANSHEE_AC` (`verified`) — Yamaha YFZ350(P) 2002 Supplementary SM 3GG-AE2: pickup White/Red–White/Green; charging coil Green–Red; coil leads Orange/Black. KILL unused (diagram OCR unclear). Forum kill-wire claims were not used.
- ATV: `YAMAHA_YFM450_KODIAK_2005_DC` (`unverified` as a whole) — 2005 Kodiak factory SM: D.C. C.D.I.; pickup White/Red–White/Green; coil Orange. POWER/GND/KILL exist but switch-chart OCR is unreadable, so those three stay unused.
- Sled: `POLARIS_INDY440_500_1996_98_AC` (`verified`) — Polaris 1996-98 electrical SM p.10.3 / 10.36: EC44PM/EC50PM exciter Brown/White to Black/Red; kill black (black/white); no separate trigger; coil is integral to the CDI module.

**Contradiction preserved:** older unverified `POLARIS_INDY500_AC` (Red/Blk, Brown/Wht, Yellow/Blk, Wht/Green) does **not** match the 1996-98 factory chart. The old record was not overwritten.

Not found as citable text this pass: Honda ATC / 3-wheelers, Raptor, TRX400EX, Banshee kill color, Ski-Doo, modern EFI dirt bikes. Honda XR150 OCR has peak-voltage specs but no ICM wire colors. Yamaha WR450F archive OCR was too short to use.

`pinoutDB` after the first internet pass was **61** profiles.

### Cursor (files + internet pass — 2026-09-07)

Searched local files and more public manuals:

- `_source_scratch/` — only the 8 IgniTech tables already imported.
- `C:\Users\defaultuser0\OneDrive\Cdi genius matter.txt` — same 11 old profiles already in `pinoutDB`. No ATC / Raptor / new sled colors.
- ChatGPT inventory (`Documents\Codex\...\CDI_GENIUS_FOR_CLAUDE_2026-09-06.md`) — `cdi-genius.zip` / `cdi-genius (2).zip` hold Yamaha XV250 1995, Honda CBR600 2001, Kawasaki KE100 1976 sample JSON. Different schema, street bikes, not merged.
- OneDrive filename search for ATC/TRX/Raptor/service-manual PDFs outside this app: none found.
- Broader Downloads/Desktop scan was blocked by the environment (needs Mike approval).
- IgniTech leftover TCI `.doc` downloads (XT600E 98, SR125, XTZ750) were blocked (500 / download gate).
- Yamaha XT660X 2007 supplementary SM was read: it is transistorized-coil / ECU fuel injection, not a CDI box. Not added.
- Bombardier 1999 Ski-Doo ZX supplement PDF was read (`https://www.trailz.net/pub/Snowmobiles/SKIDOO/Ski-Doo%201999/1999/Mmr_supa.pdf`): confirms CDI + trigger/generating-coil ohms, but the wiring-diagram OCR is not clear enough to assign pin colors. Not added.
- Honda ATC / TRX400EX / Raptor still have no citable public text pinout.

Added from the Polaris 96-98 electrical SM already on disk:

- Sled: `POLARIS_INDY_XLT_1996_98_AC` (`verified`) — EC58PL 3-cyl: exciter Black/Red–Red; trigger White–White/Red; kill Black/Black-White. Coil unused.

`pinoutDB` after the Indy XLT add was **62** profiles.

### Cursor (find-the-manuals pass — 2026-09-07)

Mike said not to wait for a dropped photo. Downloaded factory scans from http://www.oscarmayer.net/atc/manuals/ and read the ignition pages as images (no text layer):

- 3-wheeler: `HONDA_ATC200X_8385_AC` (`verified`) — Honda ATC200X '83-'85 Shop Manual (July 1984) ch.16: AC-CDI CF420; exciter Black/Red; pulse Blue/Yellow–Green; coil Black/Yellow; kill Black (OFF shorts to Green).
- 3-wheeler: `HONDA_ATC250ES_8587_AC` (`verified`) — Honda ATC250ES 85-87 SM ©1986 ch.14: AC-CDI; EXT Black/Red; PC Blue/Yellow; IGN Black/Yellow; SW Black/White; E Green; stator pulse return Green/White. NS Light Green/Red is neutral/start-enable and was left unused. 1985 one-plug vs after-1985 4+2 housing share the same six colors.
- 3-wheeler: `YAMAHA_YTZ250_TRIZ_AC` (`verified`) — Yamaha YTZ250N OSM LIT-11626-04-40 (April 1984): charging coil Brown–Black 315 Ω; pickup White/Red–Black 10.7 Ω; coil Orange; kill Black/White to Black.

Also downloaded but **not yet read** for pins: ATC350X 85-86 and ATC250SX 85-87 factory PDFs (same oscarmayer library). ATC250ES-alt is a duplicate of the ES manual already used.

`pinoutDB` after the first three 3-wheeler adds was **65** profiles.

### Cursor (continue-finding pass — 2026-09-07, same night)

Mike said “no you find it.” Finished the two unread Honda SMs already on disk, then downloaded more factory SMs from oscarmayer and read the ignition chapters as images:

- 3-wheeler: `HONDA_ATC350X_8586_AC` (`verified`) — Honda 85-86 ATC 350X SM ch.16: Black/Red, Black/White, Green, Black/Yellow, Blue/Yellow, Green/White.
- 3-wheeler: `HONDA_ATC250SX_8587_AC` (`verified`) — Honda 85-87 ATC250SX SM ch.14: same six Honda AC colors; not merged with ATC250ES (ES has unused NS Light Green/Red).
- 3-wheeler: `HONDA_ATC250R_8586_AC` (`verified`) — Honda ATC250R '85-'86 SM ch.15: same six colors on 1985 one-plug and After-'85 4+2 housing.
- 3-wheeler: `HONDA_ATC200X_8687_AC` (`verified`) — Honda 86-87 ATC 200X SM ch.16: Black/White kill and Green/White pulse return. Kept separate from 83-85.
- 3-wheeler: `HONDA_ATC250R_1981_AC` (`verified`) — Honda ATC250R May 1981 ch.15 CI-14: Black kill, Green pulse return, one empty CDI cavity. Kept separate from 85-86. 82/83-84 addenda not used for colors.
- 3-wheeler: `YAMAHA_YTM200K_AC` (`verified`, POWER unused) — Yamaha YTM200K SM LIT-11616-03-83: Orange coil, Black/White kill, White/Red–White/Green pickup. Charge-coil color conflicts (Brown vs Black/Red) so POWER was left unused.

Kawasaki Tecate 84-85 factory PDF is already in `_source_scratch/atc/tecate_84-85.pdf` (60,787,403 bytes) and is unread.

`pinoutDB` is now **71** profiles (58 verified / 9 unverified / 4 reference). Dropdown group `3-Wheelers / ATCs` now has 9 options.

## Exact next recommended action

**STOP.** Do not add Tecate or other pinouts until Mike explicitly returns to CDI Genius.

Current work for every assistant is **Auto Truck Diagnostics for Dummies** at:

`C:\Users\defaultuser0\OneDrive\Auto_Truck_Diagnostics_for_Dummies`

Read that folder's `AI_HANDOFF.md`. Leave CDI Genius files and the Desktop 1.1.0 EXEs untouched.

*(Historical, paused: Mike click-through of Desktop 1.1.0 and the unread Kawasaki Tecate SM in `_source_scratch/atc/tecate_84-85.pdf` wait until he comes back to this product.)*
