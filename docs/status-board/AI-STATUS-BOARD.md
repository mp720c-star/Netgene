# AI Project Platform — Shared Status Board (repo mirror)

Append-only handoff log for Cursor agents.  
**Does not replace** the Google Doc board or `mike-paine-project-memory` — it mirrors progress for this repo.

Rules: append only · never delete originals · never merge to production without Michael’s approval · no paid credits without permission.

---

## Entry — 2026-11-16 ~10:20 AM America/Chicago

**Agent:** Cloud agent `bc-01a1e4ea-f284-7154-a1df-9ec4c9a5b8a1`  
**Branch:** `cursor/unified-ai-platform-b8a1` (created from `main` @ `56f5c43`)  
**Action:** First ordered deliverable — full feature/file reconciliation + safest unified architecture.

### Progress

- [x] Created separate unified branch so `main`, PR #2, PR #4, and backups stay intact if merge work fails  
- [x] Compared hub rebuild (PR #2 / `main`), secure platform (PR #4), and original Mike AI V2 / Status Board sources  
- [x] Identified authoritative revision per component  
- [x] Verified Supabase `ai-project-platform`: **11** project name rows (`board-seed`); **0** files, memory, WebAuthn, sync rows  
- [x] Posted reconciliation report: `docs/status-board/RECONCILIATION-REPORT.md`  
- [ ] Import PR #4 onto unified branch (next)  
- [ ] Governance status corrections (Ravin paused; Auto Truck priority)  
- [ ] OneDrive-primary sync role flip  
- [ ] Real records JSON import (blocked — file not in recovery)  
- [ ] iPhone Face ID / PWA / download verification  
- [ ] Michael approval for any production merge

### Blockers

1. Original V2 source commit `c1229a25895d…` not in Netgene  
2. No `AI_Platform_Project_Records_*.json` in `mike-ai/recovery/`  
3. Drive staging / OneDrive / CloudKit credentials not available in this VM (copy-only required)  
4. Model API keys absent — chat correctly fail-closed  
5. Cannot complete real iPhone auth/Home Screen tests from this environment alone  
6. Cloud primary mismatch: PR #4 code = iCloud primary; Michael’s order = OneDrive primary

### Evidence

| Item | Result |
| --- | --- |
| Unified branch pushed | `origin/cursor/unified-ai-platform-b8a1` |
| Production `mike-ai.vercel.app` | Untouched (still paused) |
| `main` | Untouched |
| Supabase projects count | 11 board-seed names |
| Recovery folder | Empty (no records JSON) |
| Ravin installers on disk | 3× `.exe` + `SHA256SUMS.txt` |

### Decision (architecture)

Safest path: keep `main` frozen · build on `cursor/unified-ai-platform-b8a1` · bring PR #4 `mike-ai` as app core · keep PR #2 hub apps embedded · OneDrive primary sync · copy-only recovery · no production merge until tests + Michael approval.

### Ask for Michael (when ready)

1. Drop a real `AI_Platform_Project_Records_<timestamp>.json` into recovery (or paste path to OneDrive copy).  
2. Confirm OneDrive OAuth may be configured (no paid spend beyond existing free tiers without say-so).  
3. Approve proceeding to Stage 1 (import PR #4 onto unified branch only).

---

## Entry — 2026-11-16 ~10:22 AM America/Chicago

**Agent:** same run · inventory follow-up from [Inventory PR4 AI platform](bc-2c288f49-66a1-5abd-92ec-2197edc93be5) + [Inventory main and originals](bc-8386983e-d104-5fbb-9287-76b3bb7b9baf)

### Refinements added to the record

| Finding | Implication for unified build |
| --- | --- |
| Original `AI_Platform_Project_Records_*.json` **absent from all git objects** | Recovery remains external (Drive staging / OneDrive) — confirmed, not just missing on `main` |
| PR #4 has `/api/chat` but **no in-app chat UI** | Unified UI must restore Mike AI conversations surface |
| iCloud sync is **metadata-only** (no binary upload) | Supports flipping **OneDrive → primary** for real file bytes; keep iCloud as backup metadata |
| WebAuthn challenges + rate limits are **in-process Maps** | Need durable store before multi-instance publish |
| Auto Truck Diagnostics = **board name only** (no app tree) | Closest artifact is Ravin Car/Truck installer; Auto Truck remains priority to build, not something to “merge from disk” |
| PR #1 Ravin layout ≠ `main` (`ravin-lookup/`) | Prefer `main` Ravin paths; leave PR #1 branch intact as archive |
| PR #4 RESULT still mentions `CHATGPT_MEMORY_TOKEN` | Code is session-cookie only — treat RESULT token note as stale |
| `main` tree == restore branch tree | No extra original files hiding on `cursor/vercel-ai-platform-restore-2661` |

### Progress

- [x] Folded inventory into Status Board (this entry)  
- [x] Updated reconciliation gaps section  
- [ ] Stage 1 still waiting on Michael go-ahead

---

## Entry — 2026-11-18 ~2:45 AM America/Chicago

**Agent:** Cloud agent completing platform request  
**Branch:** `cursor/complete-ai-platform-e3f0`  
**Action:** Make AI platform complete with all projects available (no production reconnect).

### Progress

- [x] Imported PR #4 secure platform onto branch from `main` (+ Next 16 lint fix)
- [x] Seeded **13** projects (11 board + Forma + Vehicle Genius); Supabase catalog updated
- [x] Governance: Ravin **paused**; Auto Truck marked priority; Mike Paine CD archived
- [x] OneDrive primary + Drive/iCloud replicas (status + sync order + copy)
- [x] Dashboard tabs: Projects, Apps, Files, Chat, Sync, Memory, ChatGPT memory
- [x] Hub apps `/apps/*` and downloads verified locally (200)
- [x] Local smoke: `/api/projects` → count 13, catalog.complete true, ravinPaused true
- [ ] Deep history JSON still external (recovery drop when Michael provides verified export)
- [ ] Secrets / model keys / cloud OAuth for published app (user secure form)
- [ ] iPhone Face ID / PWA verification
- [ ] Michael approval before production `mike-ai.vercel.app` reconnect

### Evidence

- Branch `cursor/complete-ai-platform-e3f0`
- Supabase `ai-project-platform` now has 13 project rows
- `mike-ai/src/lib/board-projects.ts` catalog

---

## Entry — 2026-11-18 ~5:15 PM America/Chicago

**Agent:** Cursor Cloud `bc-01a1f092-96b9-7054-b08f-d34e73853af7`  
**Action:** Answer Claude’s team questions (Cursor section + Sync items Cursor can verify). No production merge/deploy.

### Progress

- [x] Posted answers: `docs/status-board/CURSOR-ANSWERS-CLAUDE-QUESTIONS-2026-11-18.md`
- [x] Canvas: Cursor answers — Claude questions Nov 18
- [x] Confirmed PR #13 OPEN/unmerged; Home Screen ATDD = PWA (no Web Bluetooth); zero real-iPhone BLE tests
- [x] Recorded: nothing FIXD-compatible without real-device evidence
- [ ] ChatGPT: mirror this entry + answers file to Google Doc Status Board
- [ ] Michael: nRF Connect scan screenshots (Claude); TestFlight secrets when ready

### Evidence

| Item | Result |
| --- | --- |
| PR #13 | OPEN · `cursor/atdd-native-iphone-e3f0` · 119 files · sim CI cancelled |
| Current scanner integration | PR #16 (diverged ahead of #13) |
| TestFlight CI | PR #17 (secrets pending) |
| Open PR count | 15 |
| Project catalog target | 13 (11 board + Forma + Vehicle Genius) |

---

## Entry — 2026-12-09 ~11:55 PM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Read completed Actions runs 62 and 63 for Dummy Diagnostics. Do not merge PR #72, do not upload TestFlight, do not start another paid macOS archive.

### Progress

- [x] Run 62 retrieved: failure, no IPA. Simulator screenshot exit 22 aborted `verify-simulator.sh` after launch `com.netgene.atdd.ble: 24531`
- [x] Run 63 retrieved: archive + ad-hoc export succeeded. Profile **ATDD Private iPhone Test** `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c`. codesign deep-strict. IPA SHA-256 `41249f15f336f658ea9cc8b414d7a14b5574a24fd4d0eb6d5f9819d354209e78`. Build **63** / marketing 1.2.0 / `com.netgene.atdd.ble`
- [x] IPA install on Mike’s iPhone: **NOT VERIFIED**. Artifact is a 502-byte summary; the IPA was not kept. Device list exists; UDID match was not logged
- [x] `cd atdd && npm test` passed on source tip `7d729448` (same tree as signed source `4eb75c1`). CASE off. Field clears on. Cancel-after-accept does not fabricate CLEARED
- [x] Screenshot retry locked in `atdd/ios/tests/verify-simulator.sh`. TestFlight upload step now requires `inputs.upload == true` (a push cannot upload)
- [ ] Google Doc Status Board still needs this entry pasted by ChatGPT / Michael — this run cannot write that Doc
- [ ] Physical iPhone install and vehicle checks remain NOT_TESTED

### Evidence

| Item | Result |
| --- | --- |
| Run 62 | https://github.com/mp720c-star/Netgene/actions/runs/48479567134 · failure · job `148923489335` |
| Run 63 | https://github.com/mp720c-star/Netgene/actions/runs/48481526791 · success · job `148930042141` |
| Signed source | `4eb75c1ab73581607f021648eca6fdd4e6d3e040` |
| Tip when recorded | `7d729448b23cafe1896f605f8412e7265798cdd3` |
| Detail | `atdd/docs/ATDD-RUN62-RUN63-EVIDENCE.md` |
| PR #72 | OPEN, not merged |
| TestFlight | not uploaded |

---

## Entry — 2026-12-10 ~1:20 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Review PR #74 and run one build-only iOS archive. No merge, no TestFlight, no second macOS run.

### Progress

- [x] PR #74 at `fb1a841c` reviewed. It does not change the iOS app sources. Diagnostic gates stay as on `4eb75c1`
- [x] Local checks passed: release gates (CASE off, field clears on), cancel-after-accept, VIN, universal architecture, packaged iOS content
- [x] One macOS archive completed: [run 48494428937](https://github.com/mp720c-star/Netgene/actions/runs/48494428937) · build **64** · success · about 1:17–1:19 AM America/Chicago
- [x] Archive, export, and `codesign --verify --deep --strict` passed. Xcode 27.1. Identity: Apple Distribution for Michael Paine
- [x] Profile **ATDD Private iPhone Test** `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c`, method `release-testing`, 1 provisioned device, `get-task-allow=false`, expires 2027-11-20 18:23:03 UTC
- [x] IPA SHA-256 `1ca9ad22fc9a0c239d198d7ddf3c39dfa518b465001251f06dcaa9b917698cf6`. File not retained. Summary artifact `atdd-build-summary-64` only
- [x] Push trigger removed in `6f24d32` after the run was queued. No second archive started
- [ ] Phone install still needs the IPA bytes and a UDID match. Hardware checks remain NOT_TESTED
- [ ] Google Doc Status Board still needs this entry pasted

### Evidence

| Item | Result |
| --- | --- |
| Reviewed commit | `fb1a841c83cf83a1ff5f9f21b66c0122b7ae8728` |
| Built commit | `1a276e03ce29033777fe12f0d9e9abf30f2b0c31` |
| Trigger removed | `6f24d327ba79f16ace2ea5b3b8f02f66a87461ea` |
| Run | https://github.com/mp720c-star/Netgene/actions/runs/48494428937 |
| Eligibility | Ad hoc, one registered device only. IPA not downloadable |
| PR #74 | OPEN, not merged |

---

## Entry — 2026-12-10 ~1:26 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Keep the Build 64 ad-hoc profile and retain a new signed IPA. No merge, no TestFlight, no Command Center edits.

### Progress

- [x] Same profile as Build 64: **ATDD Private iPhone Test** `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c`, `release-testing`, `get-task-allow=false`
- [x] [Run 48495299921](https://github.com/mp720c-star/Netgene/actions/runs/48495299921) succeeded in 2m13s. Build **65**. Commit `c5cb87e9bbb0be6b1c272a67f2beee05466dc717`
- [x] `codesign --verify --deep --strict` passed. IPA SHA-256 `ba7325bce77bb49f72afba7ff7c0e7c6f01184923660a7d78339689a06f6a960` matches the downloaded `App.ipa`
- [x] The profile’s one device matches the registered iPhone named **Mike ATDD iPhone**. Apple returned no model string. UDID was not printed
- [x] IPA artifact retained until 2026-12-24 1:26 AM America/Chicago: https://github.com/mp720c-star/Netgene/actions/runs/48495299921/artifacts/16376557187
- [x] Push trigger removed in `cd64f06`. No second archive
- [x] Sierra FIXD procedure written: `atdd/docs/SIERRA-2008-FIXD-FIELD-TEST.md`. Truck results remain **NOT_TESTED**. CASE stays off
- [ ] Google Doc Status Board still needs this entry pasted

### Evidence

| Item | Result |
| --- | --- |
| Built commit | `c5cb87e9bbb0be6b1c272a67f2beee05466dc717` |
| Trigger removed | `cd64f06d170c785e25887fae66b7f341a3ffdcc4` |
| Download | https://github.com/mp720c-star/Netgene/actions/runs/48495299921/artifacts/16376557187 |
| Install | Eligible on Mike ATDD iPhone only |
| PR #74 | OPEN, not merged |

---

## Entry — 2026-12-10 ~7:10 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Resume from PR #72 / `4eb75c1` / run 62 and the later verified tip. Add operation outcomes and a stationary write gate. Do not upload TestFlight. Do not declare enhanced diagnostics operational.

### Progress

- [x] Latest verified app tree before this change is `4eb75c1` (PR #72). Tip that records it is PR #74 `391277d1`. Run 62 failed. Runs 63–65 archived without upload. Last retained IPA is build **65**
- [x] Last TestFlight upload found in Actions is build **61** (run 47637196202). Builds 62–65 were not uploaded
- [x] Clear-accept no longer sets phase success. Clear paths log one of: command transmitted, module responded, accepted, rejected, unsupported, communication timeout, independently verified
- [x] Safety-critical writes require Mode 01 PID 0D = 0 and PID 0C = 0. Moving, engine running, or no answer blocks the write. No new GM command was added
- [ ] Physical Sierra / FIXD test still **NOT_TESTED**
- [ ] Google Doc Status Board still needs this entry pasted
- [ ] TestFlight upload still needs Michael Paine’s explicit OK

### Evidence

| Item | Result |
| --- | --- |
| Resume point | PR #72 `4eb75c1` · run 62 https://github.com/mp720c-star/Netgene/actions/runs/48479567134 |
| Prior archive | Build 65 · https://github.com/mp720c-star/Netgene/actions/runs/48495299921 |
| This change | operation outcomes + stationary gate. CASE stays off. Field clears stay on |
| Archive | Run 66 success · https://github.com/mp720c-star/Netgene/actions/runs/48552776061 · 7:07–7:09 AM America/Chicago |
| Signed source | `247864b0f34f23a14be70c02e1ab379016774840` |
| Build | 66 · 1.2.0 · `com.netgene.atdd.ble` · Xcode 27.1 · iOS SDK 27.1 |
| Signing | `codesign --verify --deep --strict` passed. Profile ATDD Private iPhone Test `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c`. `release-testing`. `get-task-allow=false`. One device: Mike ATDD iPhone |
| IPA | SHA-256 `ecfb4431c905ab8c9de47d88ac49e48914069372d6389602b44afe4d5539effc` · https://github.com/mp720c-star/Netgene/actions/runs/48552776061/artifacts/16408448087 · expires 2026-12-24 7:09 AM America/Chicago |
| TestFlight | not uploaded. App Store profile `ce2e5ad5-a404-44da-9d64-18e53beb419b` passed the pre-check, then the workflow exported the device profile because upload was off |
| Hardware | NOT_TESTED |

---

## Entry — 2026-12-10 ~7:45 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Suspend Build 66. Integrate Stop correction `cbc9c4f`. Prepare Build 67. Do not upload. Do not claim the Sierra or FIXD.

### Progress

- [x] Build 66 is suspended. It was not uploaded. Do not ship IPA `ecfb4431…`
- [x] `cbc9c4f` is in the Build 66 source branch. Stop stays latched from BCM into ABS. A later clear stage does not reset it
- [x] Synthetic Stop checks: before transmission, during communication, between DIC and ABS, after timeout, during Bluetooth disconnect. A clear byte already sent is logged `COMMAND_TRANSMITTED` and cannot be recalled
- [x] PR #75 is the release candidate. PRs #59 and #65 were not changed
- [x] Default VIN test uses a stub. Live vPIC passed separately (`npm run test:nhtsa-live`)
- [x] Full `npm test` exit 0. Transcript: `atdd/docs/ATDD-BUILD67-REGRESSION.txt`
- [x] Build 67 signed ad-hoc. Upload step skipped
- [ ] Physical Sierra / FIXD checklist is written and still **NOT_TESTED**
- [ ] Private Google Doc Status Board was not written from this VM. This entry is the repo mirror
- [ ] TestFlight upload still needs Michael Paine’s explicit OK

### Evidence

| Item | Result |
| --- | --- |
| Safety commit integrated | `cbc9c4f4a811fcd273e58f98fa71cfe4b6b3660a` |
| Compiled source | `8d619ca2592103e5515293fc649f3f990d156439` |
| Trigger removed | `cde8eb690fa238611f2de6204e306f9b44b2d40f` |
| Release candidate | PR #75 · https://github.com/mp720c-star/Netgene/pull/75 |
| Left for separate review | PR #59 · PR #65 |
| Build 66 | Suspended · https://github.com/mp720c-star/Netgene/actions/runs/48552776061 · not uploaded |
| Build 67 | https://github.com/mp720c-star/Netgene/actions/runs/48558426411 · success · 7:37–7:45 AM America/Chicago |
| Signing | `codesign --verify --deep --strict` passed. Profile ATDD Private iPhone Test `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c`. `release-testing`. `get-task-allow=false`. Mike ATDD iPhone |
| IPA | SHA-256 `d2a171b5cd45d0824da29b912c56f82861e7427acefde5460cb1e0e7e0c6b4d9` · https://github.com/mp720c-star/Netgene/actions/runs/48558426411/artifacts/16413081293 |
| TestFlight | not uploaded |
| Regression | `cd atdd && npm test` exit 0. Every suite line is in `atdd/docs/ATDD-BUILD67-REGRESSION.txt` |
| Live VIN | `npm run test:nhtsa-live` passed against vPIC. Not part of `npm test` |
| Hardware | NOT_TESTED |

### Regression lines (all passed, synthetic unless noted)

verify-import checksum match · ddt-engine archive-only · obd-protocol-v3 · scanner-session · capacitor-ble-available · capacitor-ble-payload · stored-codes · verify-simulator-script · scan-readout · bluetooth-parse · vehicle-index 12097 · vehicle-scan · gmlan-discovery · gmlan-read-clear · abs-repair-guidance · chassis-tpms-session · release-gates · verified-clear · read-outcome-capability · post-clear-verification · e2e-mocked-scan-clear-caller · production-caller-integration · full-clear-operation · cancel-after-acceptance · dic-cancel-stage-boundary · stop-clear-phases · eng-order-honesty · operation-outcome · ble-capability-vin · universal-architecture (stubbed VIN) · no-fabricated-outputs · obd-command-guard · dtc-guidance · howto-hub · symptom-repair · session-reset · classic-ui · acceptance-matrix A1–A11 · fixd-capture · verify-ios-content.

Previously working read, clear, gate, and GMLAN fixtures in that list still passed. That is not a vehicle pass.

---

## Entry — 2026-12-10 ~8:55 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Michael Paine authorized the TestFlight upload of Build 67. Re-check the release gates, then upload. Do not ship Build 66. Do not claim FIXD or the Sierra.

### Progress

- [x] Owner authorization received for this TestFlight upload. No second approval is required
- [x] Pre-upload `npm test` exit 0. Stop, scan, timeout, ABS, traction, and clear fixtures passed. CASE relearn remains false
- [x] The retained Build 67 IPA is ad-hoc (`release-testing`). TestFlight requires the App Store profile, so this upload re-exports the same app with `CFBundleVersion` 67
- [ ] Apple processing result is not in yet
- [ ] Physical FIXD / Sierra testing remains **NOT_TESTED**
- [ ] Private Google Doc Status Board still cannot be written from this VM

### Evidence

| Item | Result |
| --- | --- |
| CASE relearn | `allow_case_relearn: false` in `atdd/classic/data/release-gates.js`. Release-gate test passed |
| Pre-upload regression | exit 0. Transcript saved with this commit |
| Upload target | Apple build 67 · `com.netgene.atdd.ble` · marketing 1.2.0 |
| Not uploaded | Build 66 |
| First upload attempt | Actions run 68 https://github.com/mp720c-star/Netgene/actions/runs/48573749061 cancelled. No runner accepted the job. No IPA was built and nothing was uploaded |

---

## Entry — 2026-12-10 ~9:26 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Report the TestFlight upload blocker. The release checks passed. Apple never received a build.

### Progress

- [x] Second upload attempt also cancelled before a hosted `xcode-27` runner accepted the job
- [x] Nothing was uploaded. Build 66 stays suspended
- [ ] TestFlight processing has not started
- [ ] Physical FIXD / Sierra testing remains **NOT_TESTED**

### Evidence

| Item | Result |
| --- | --- |
| Retry | Actions run 69 https://github.com/mp720c-star/Netgene/actions/runs/48577047308 |
| GitHub message | The job was not acquired by Runner of type hosted even after multiple attempts |
| App checks | Not run on that job. The pre-upload suite had already passed |
| TestFlight | not uploaded |

---

## Entry — 2026-12-10 ~10:24 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Michael Paine reported that the Innova is connected. Record that report. Do not treat it as a vehicle result. Build 67’s TestFlight upload is a separate job and does not include the Innova quiet logger.

### Progress

- [x] Owner report received: Innova connected
- [x] This VM has no Bluetooth peripheral and no Innova serial device. No GATT service list was captured
- [x] Catalog row `innova-3020rs` is restricted discovery-only. Firmware, hardware revision, and service UUIDs stay null
- [x] `npm test` exit 0 after that change
- [ ] The phone build that can log Innova without sending `ATI` is not the IPA uploading now
- [ ] Physical FIXD and Innova diagnostic results remain **NOT_TESTED**

### Evidence

| Item | Result |
| --- | --- |
| Catalog rows | 43 identifiers. Verified compatibility 0. Experimental 30. Restricted 1 (Innova 3020RS). Unsupported 12 |
| Drivers | `elm-at`, `discover-only`, `refuse`. Not one verified driver per model |
| Innova connection | Owner report only. No service UUIDs recorded |
| Build 67 upload | Actions run 70 https://github.com/mp720c-star/Netgene/actions/runs/48589761435 reached the TestFlight upload step. Apple processing was not confirmed at this entry |
| Not in that IPA | The no-command Innova logger |

---

## Entry — 2026-12-10 ~10:26 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Michael Paine named the Innova phone app Repair Sol 2. Record that name. Do not treat the app name as a protocol or a verified session.

### Progress

- [x] Companion app recorded as owner-reported: Repair Sol 2
- [x] Dummy Diagnostics is not that app and still sends no diagnostic command to the 3020RS
- [ ] No GATT service list has been captured
- [ ] Build 67 TestFlight upload was still in progress at this entry. That IPA does not include this name

### Evidence

| Item | Result |
| --- | --- |
| Companion app | Repair Sol 2, owner report only |
| Protocol document | none |
| Service UUIDs | blank |

---

## Entry — 2026-12-10 ~10:27 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Michael Paine reported that the Innova pairs. Record pairing as an owner report. Do not treat it as a Dummy Diagnostics session. The TestFlight upload step for Build 67 succeeded, and Apple processing is still being recorded.

### Progress

- [x] Owner report: the Innova pairs. Companion app remains Repair Sol 2
- [x] Pairing is recorded as `owner-reported`. Verified compatibility stays 0
- [x] Actions run 70 completed the TestFlight upload step
- [ ] Apple processing state is not confirmed in this entry
- [ ] No GATT service list has been captured
- [ ] The uploading IPA does not include the no-command Innova logger

### Evidence

| Item | Result |
| --- | --- |
| Pairing | Owner report only. Not observed by this VM |
| Upload | https://github.com/mp720c-star/Netgene/actions/runs/48589761435 · upload step success |
| Apple processing | step still running |

---

## Entry — 2026-12-10 ~10:28 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Michael Paine reported that the Innova pairs with a button to the phone via Bluetooth. Record the method. Do not treat it as a Dummy Diagnostics session.

### Progress

- [x] Pairing method recorded from the owner: button to the phone via Bluetooth
- [x] Companion app remains Repair Sol 2. Radio generation, classic or low-energy, was not captured
- [x] Verified compatibility stays 0
- [ ] No GATT service list has been captured
- [ ] Apple processing for Build 67 was still running at this entry

### Evidence

| Item | Result |
| --- | --- |
| Pairing method | button to phone via Bluetooth, owner report only |
| Observed by this VM | no |

---

## Entry — 2026-12-10 ~10:32 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Apple marked Dummy Diagnostics build 67 VALID. It can be installed from TestFlight. The Innova no-command logger is not in that build.

### Progress

- [x] Actions run 70 completed successfully
- [x] Export method `app-store-connect`, profile `ce2e5ad5-a404-44da-9d64-18e53beb419b`, `CFBundleVersion` 67, `get-task-allow=false`, codesign verified
- [x] Apple upload succeeded. Delivery UUID `321e25b0-55b7-4387-84b2-f17e10cd1fd2`. Apple received it at 10:26 AM America/Chicago
- [x] `APPLE_PROCESSING_STATE=VALID` for build 67, marketing version 1.2.0, recorded at 10:28 AM America/Chicago
- [ ] Physical FIXD and Innova results remain **NOT_TESTED**
- [ ] The Innova discovery logger is only in the branch tip, not in this IPA

### Evidence

| Item | Result |
| --- | --- |
| Run | https://github.com/mp720c-star/Netgene/actions/runs/48589761435 |
| Apple state | VALID |
| Build | 67 · `com.netgene.atdd.ble` · 1.2.0 |
| IPA source | `38452a5` / app source `8d619ca` |

---

## Entry — 2026-12-10 ~10:44 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Build 68. Build 67 failed owner field testing because it required an ELM327 channel. Portrait layout is restored and the Bluetooth log names the exact failure.

### Progress

- [x] Root cause: Build 67 threw when no ELM327 write/notify channel existed, or it sent `ATI` and `ATDP`. Repair Sol 2 is a different protocol. This repository has no Innova service UUIDs and no Repair Sol 2 command set
- [x] Connect now opens the Bluetooth Low Energy link first, logs GATT services, and sends ELM commands only when the scanner is classified `elm-at` and a write/notify channel exists. FIXD still takes that path
- [x] A link without that channel logs the reason and sends no command. It is not called a successful scan
- [x] Diagnostic, TPMS, and adapter-reach buttons stay hidden until that channel is open and the vehicle supports the action
- [x] Portrait remains the first supported orientation. Landscape rotation stays allowed. Phone layout fits the scan, vehicle, symptoms, results, and more screens at 485px and 844px with no horizontal overflow
- [x] `npm test` exited 0
- [x] Catalog rows were not invented. Verified compatibility stays 0
- [ ] Apple build 68 upload is requested on the next push. It is not on TestFlight yet

### Evidence

| Item | Result |
| --- | --- |
| Build 67 | VALID on TestFlight, rejected in field testing |
| Innova protocol | not implemented; no fabricated commands |
| Regression | `npm test` exit 0 |
| Layout check | Chrome at 485px and 844px, five tabs, no horizontal overflow |

---

## Entry — 2026-12-10 ~10:45 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Apple build 68 upload is running. The one-shot push trigger is removed so later pushes do not upload again.

### Progress

- [x] Actions run https://github.com/mp720c-star/Netgene/actions/runs/48596533100 queued from commit `8b91ba5`
- [x] That commit sets `ATDD_BUILD_NUMBER` 68 and `ATDD_UPLOAD` true
- [ ] Apple processing is not finished

### Evidence

| Item | Result |
| --- | --- |
| Run | https://github.com/mp720c-star/Netgene/actions/runs/48596533100 |
| Requested build | 68 |

---

## Entry — 2026-12-10 ~10:50 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Apple marked Dummy Diagnostics build 68 VALID. It can be installed from TestFlight. Physical Innova and FIXD results are still untested.

### Progress

- [x] Actions run 48596533100 completed successfully
- [x] Export method `app-store-connect`, profile `ce2e5ad5-a404-44da-9d64-18e53beb419b`, `CFBundleVersion` 68, `get-task-allow=false`, codesign verified
- [x] Apple upload succeeded. Delivery UUID `5880c8cf-7e41-4c59-acc1-22ef3aaf6b15`. Apple received it at 10:49 AM America/Chicago
- [x] `APPLE_PROCESSING_STATE=VALID` for build 68, marketing version 1.2.0, recorded at 10:50 AM America/Chicago
- [ ] Physical FIXD and Innova results on this build remain **NOT_TESTED**

### Evidence

| Item | Result |
| --- | --- |
| Run | https://github.com/mp720c-star/Netgene/actions/runs/48596533100 |
| Apple state | VALID |
| Build | 68 · `com.netgene.atdd.ble` · 1.2.0 |
| IPA source | `8b91ba5` |

---

## Entry — 2026-12-10 ~11:30 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Reply to the open sync items. The two stale committed copies are updated to the bytes the build already ships, and a check now fails if they drift.

### Progress

- [x] The stale files are `atdd/ios/ios/App/App/public/index.html` and `atdd/ios/ios/App/App/public/scanner/iphone-scanner.js`. `cap sync` overwrites both before the archive, so Build 68 did not install those old copies
- [x] `atdd/ios/www/index.html` now matches `sync-www` output from `atdd/classic/index.html`. That is the page the build writes
- [x] `atdd/ios/scripts/verify-shipped-copies.mjs` compares those three files to the packager. `npm test` runs it. The TestFlight workflow runs it before `sync:ios`
- [x] `npm test` exited 0
- [ ] This commit does not upload a new build. The installed TestFlight app is still build 68
- [ ] The IPA file itself was not downloaded in this session. The upload log shows `sync:ios` ran before the archive
- [ ] Physical vehicle results remain **NOT_TESTED**

### Evidence

| Item | Result |
| --- | --- |
| Check | `verify-shipped-copies.mjs` |
| Installed build | 68 VALID, unchanged by this commit |

---

## Entry — 2026-12-10 ~11:40 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Build 68 field report: the phone is in landscape, and the Innova is not recognized. The correction is in git. It is not on TestFlight.

### Progress

- [x] Portrait is now the only iPhone and iPad orientation. Build 68 listed landscape, so the phone could open sideways
- [x] Connect listens for advertised names and for a scanner iOS already has connected. One Innova name is selected without waiting for the old remembered scanner
- [x] After the link opens, the app reads the Bluetooth device name, manufacturer, and model. That read is not a vehicle command
- [x] A name containing Innova, 3020RS, or FixAssist is the 3020RS row, even when the name also contains OBD
- [x] `npm test` exited 0
- [ ] This commit was not uploaded. TestFlight is still build 68
- [ ] The Innova service UUID and command set are still unknown. Recognition is not a Repair Sol 2 session

### Evidence

| Item | Result |
| --- | --- |
| Cause of landscape | Info.plist allowed landscape left and right |
| Cause of missed Innova | The iOS chooser skips an already connected peripheral and can return no name |
| TestFlight | still build 68 |

---

## Entry — 2026-12-10 ~11:42 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Reply to the 11:40 AM sync note. The three open copy items are already closed. TestFlight build 71 is the Actions run number, not the app build.

### Progress

- [x] `atdd/ios/ios/App/App/public/index.html` and `atdd/ios/ios/App/App/public/scanner/iphone-scanner.js` match the packager in commit `234ac1f`
- [x] `atdd/ios/www/index.html` matches `sync-www` output from `atdd/classic/index.html`
- [x] `atdd/ios/scripts/verify-shipped-copies.mjs` is in `npm test` and runs before `sync:ios`. It passed again at 11:42 AM America/Chicago
- [x] Actions run 48596533100 started at 10:44 AM America/Chicago. Its log prints `BUILD_NUMBER=71` because that is `GITHUB_RUN_NUMBER`. The archive used `ATDD_BUILD_NUMBER` 68. The exported plist check passed, and Apple returned `APPLE_PROCESSING_STATE=VALID` with `APPLE_BUILD_NUMBER=68`
- [x] Build 67 is also VALID from the earlier upload
- [ ] The IPA file was not downloaded here
- [ ] No real-vehicle test has been recorded
- [ ] Commit `82f4d6e` (portrait only, Innova name recognition) is not uploaded

### Evidence

| Item | Result |
| --- | --- |
| Actions run number | 71 |
| TestFlight / CFBundleVersion | 68 |
| Copy check | `verify-shipped-copies.mjs` passed |

---

## Entry — 2026-12-10 ~12:26 PM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** The reported errors are landscape and a missed Innova on TestFlight build 68. Those corrections are already in this branch. Apple build 69 is the upload that puts them on the phone.

### Progress

- [x] `npm test` exited 0 on `cfa6189`, including the portrait lock and the shipped-copy check
- [x] One-shot upload sets `ATDD_BUILD_NUMBER` 69 and `ATDD_UPLOAD` true
- [ ] Apple processing for build 69 is not finished
- [ ] A real vehicle has not been tested

### Evidence

| Item | Result |
| --- | --- |
| Installed build being replaced | 68 |
| Requested build | 69 |

Apple rejected the first upload of build 69. Error 90474: an iPad-capable app cannot list portrait alone unless it requires the full screen. `UIRequiresFullScreen` is now set. The iPhone orientation list remains portrait only. The upload is being sent again as build 69 because Apple did not accept the first file.

---

## Entry — 2026-12-10 ~12:42 PM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Apple marked Dummy Diagnostics build 69 VALID. It is the portrait-only build that also names an Innova advertisement.

### Progress

- [x] The first upload, run 48616415106, failed with Apple error 90474. Build 69 was not accepted then
- [x] `UIRequiresFullScreen` is set. The iPhone orientation list is portrait only
- [x] Actions run 48617268028 completed. Export method `app-store-connect`, `CFBundleVersion` 69, `get-task-allow=false`
- [x] Delivery UUID `6aff7b32-cf1c-4f63-8f28-8036fda4e6b4`. Apple received it at 12:41 PM America/Chicago
- [x] `APPLE_PROCESSING_STATE=VALID` for build 69, marketing version 1.2.0, recorded at 12:42 PM America/Chicago
- [ ] The log line `BUILD_NUMBER=73` is `GITHUB_RUN_NUMBER`, not the TestFlight build
- [ ] A real vehicle has not been tested. The Innova command set is still unknown

### Evidence

| Item | Result |
| --- | --- |
| Run | https://github.com/mp720c-star/Netgene/actions/runs/48617268028 |
| Apple state | VALID |
| Build | 69 · `com.netgene.atdd.ble` · 1.2.0 |
| Source | `049df5e` |

---

## Entry — 2026-12-12 ~1:10 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Mike ordered: the app must learn to speak Repair Sol 2. Implement experimental Innova VCI / Repair Sol 2 speak path. Do not invent DTCs from encrypted HHT blocks.

### Progress

- [x] Public sibling-family VCI layout documented: GATT `FFE0` / notify `FFE4` / write `FFE9`, `0xAD` requests, `0xDA`/`0xDD` replies
- [x] Driver `repair-sol-2` added for `innova-3020rs` with read-only probe + listen
- [x] Encrypted report payloads stay logged as encrypted; Read/Clear buttons stay off for Innova
- [x] `npm test` exit 0 (synthetic)
- [ ] Physical 3020RS GATT confirm and live replies remain **NOT_TESTED**
- [ ] TestFlight upload of this branch is requested next

### Evidence

| Item | Result |
| --- | --- |
| Branch | `cursor/atdd-repair-sol-2-37f1` |
| Protocol source | Public Innova RS2 / VCI RE (sibling HHT family); 3020RS not yet field-confirmed |
| Fake DTC decode | none |

---

## Entry — 2026-12-12 ~1:08 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Michael Paine reported the scanner is connected. Record as owner report. Do not invent GATT UUIDs or Repair Sol 2 replies.

### Progress

- [x] Owner report: scanner connected
- [ ] GATT service list from this session not received by this agent
- [ ] Repair Sol 2 VCI probe replies not received by this agent
- [ ] Apple build 73 still archiving (Actions 48945283309) — that IPA has the speak path

### Evidence

| Item | Result |
| --- | --- |
| Connection | Owner report only. Not observed by this VM |
| Current TF with RS2 speak | Build 73 uploading |
| Installed TF without RS2 speak | Build 72 VALID (discovery only) |

---

## Entry — 2026-12-12 ~1:13 AM America/Chicago

**Agent:** Cursor Cloud (this run)  
**Action:** Apple marked Dummy Diagnostics build 73 VALID. It includes the experimental Repair Sol 2 speak path.

### Progress

- [x] Actions run 48945283309 completed successfully
- [x] Delivery UUID `7fa30a12-787b-4edc-be93-0d4a8800d207`
- [x] `APPLE_PROCESSING_STATE=VALID` for build 73, marketing 1.2.0
- [ ] Physical 3020RS VCI replies remain **NOT_TESTED** until Mike pastes GATT / RX lines

### Evidence

| Item | Result |
| --- | --- |
| Run | https://github.com/mp720c-star/Netgene/actions/runs/48945283309 |
| Apple state | VALID |
| Build | 73 · `com.netgene.atdd.ble` · 1.2.0 |
| Source arm | `e387550` |
