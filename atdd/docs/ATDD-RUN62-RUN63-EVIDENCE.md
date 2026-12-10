# Dummy Diagnostics — workflow runs 62 and 63

**Recorded:** 2026-12-09 ~11:55 PM America/Chicago  
**Branch tip when recorded:** `7d729448b23cafe1896f605f8412e7265798cdd3` on `cursor/atdd-eng-order-honesty-dd1d`  
**PR #72:** left open. Not merged.  
**TestFlight:** not uploaded by either run.  
**Google Doc Status Board:** this file and `docs/status-board/AI-STATUS-BOARD.md` are the repo mirror. This environment cannot write the Google Doc.

Evidence rule: **VERIFIED** = read from the completed Actions job. **NOT VERIFIED** = not proven by that evidence.

---

## Run 62 — failed before archive

| Item | Value |
| --- | --- |
| Run | [#62](https://github.com/mp720c-star/Netgene/actions/runs/48479567134) · id `48479567134` |
| Job | `148923489335` · conclusion **failure** |
| Trigger commit | `741c93b0af659b3a63b53863b2cc20fc9c609a3a` |
| Source checked out | `4eb75c1ab73581607f021648eca6fdd4e6d3e040` |
| When | started 11:26 PM, failed 11:43 PM America/Chicago on Dec 9, 2026 |
| Xcode / SDK | Xcode 27.1 · iPhoneOS 27.1 |
| npm sync + content checks | VERIFIED pass |
| Simulator | App launched: log line `com.netgene.atdd.ble: 24531`, then **exit 22** |
| Archive | skipped |
| Signing / profile / IPA | skipped — **no IPA** |

Cause: `atdd/ios/tests/verify-simulator.sh` uses `set -euo pipefail`. The first `simctl io screenshot` returned 22 (framebuffer not ready right after launch). That aborted the job before the 12-attempt retry. This is a simulator screenshot failure, not a phone install and not a codesign failure.

The one-shot push trigger that started run 62 was removed in `cabdce4c6b55` while the job was still running.

---

## Run 63 — archive, sign, export; IPA not kept

| Item | Value |
| --- | --- |
| Run | [#63](https://github.com/mp720c-star/Netgene/actions/runs/48481526791) · id `48481526791` |
| Job | `148930042141` · conclusion **success** |
| Trigger commit | `2472550af67f6e814a634f1008e5bb6ee6292303` |
| Source checked out | `4eb75c1ab73581607f021648eca6fdd4e6d3e040` |
| When | 11:42 PM–11:44 PM America/Chicago on Dec 9, 2026 |
| Tree vs branch tip `7d729448` | identical (`git diff 4eb75c1..7d729448` empty). Later commits only added and removed the one-shot workflow. |
| Marketing / bundle / build | 1.2.0 · `com.netgene.atdd.ble` · **CFBundleVersion 63** |
| Export method | `release-testing` (ad hoc) |
| Embedded profile | **ATDD Private iPhone Test** · UUID `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c` |
| Provisioned devices | `PROVISIONED_DEVICES=yes` (UDIDs not printed) |
| App Store profile checked first | UUID `ce2e5ad5-a404-44da-9d64-18e53beb419b` passed the workflow’s team, bundle, and expiry checks, then the device profile was selected because it matched the distribution certificate |
| codesign | `CODESIGN=verified-deep-strict` (`codesign --verify --deep --strict`) |
| IPA SHA-256 | `41249f15f336f658ea9cc8b414d7a14b5574a24fd4d0eb6d5f9819d354209e78` |
| Packaged DTC DB SHA-256 | `ed75aeb0a429ae920969bf65d324b2b006a252a4c15da42a1f2c75778070a923` |
| Upload | `UPLOAD=false` · TestFlight step skipped |
| Artifact | `atdd-build-summary-63` · 502 bytes · [download](https://github.com/mp720c-star/Netgene/actions/runs/48481526791/artifacts/16371245652) · **summary text only, no IPA** |

---

## Is the IPA installable on Mike’s iPhone?

**Not from this run’s artifacts, and not proven for his phone.**

- Run 62 produced no IPA.
- Run 63 produced a real ad-hoc IPA. That signing type can be installed with Finder, Apple Configurator, or `ideviceinstaller` only on UDIDs inside **ATDD Private iPhone Test**. It is not a TestFlight build and it is not an App Store IPA.
- The job log records that the profile has a device list. It does not record how many devices, and it does not record a UDID. A match to Mike’s current iPhone is **NOT VERIFIED**.
- The IPA file was deleted with the runner. The saved artifact is the 502-byte summary. There is nothing to install until a later authorized export keeps the IPA (encrypted to Mike’s certificate, or another path he approves).

---

## Feature gates on the signed source — VERIFIED by `cd atdd && npm test`

Synthetic only. Re-run on this follow-up passed (exit 0), including the new simulator-script guard.

| Requirement | Result |
| --- | --- |
| Automatic VIN (Mode 09 + local index; NHTSA not invented) | `ble-capability-vin` + `universal-architecture` passed |
| FIXD path | ELM AT over BLE; ABS marked partial; no fabricated FIXD success |
| Full module scan / clear | ECM, BCM, ABS/EBCM, DIC covered by synthetic clear fixtures |
| ABS and traction / StabiliTrak | chassis session + verified clear; bare accept is not success |
| Relearn controls | present in source; **CASE stays off** |
| Diagnostic report export | session export path retained |
| Cancel after accept | `cancel-after-acceptance` passed: no CLEARED, siblings `NOT_ATTEMPTED`, `overallOk` false |
| Stale / fabricated replies | incomplete, NO DATA, echo, and malformed replies rejected |
| CASE | `allow_case_relearn: false` |
| Authorized clearing | `channel: testflight-field`; Mode 04 and module clears **true** |

---

## Hardware still required (NOT_TESTED)

These cannot be closed from Cloud or from Actions:

1. Confirm Mike’s iPhone UDID is in **ATDD Private iPhone Test**, then install a retained ad-hoc IPA (or a later authorized TestFlight build) and launch it on that phone.
2. Connect the real adapter (FIXD or another ELM BLE scanner). Record advertised name, ATI/ATDP, and a diagnostic-report export. Bluetooth connect is not module success.
3. Automatic VIN on the truck: Mode 09 `0902` against the real ECU. If NHTSA is unreachable, engine/transmission stay empty.
4. Probe ABS / EBCM first (read-only). Save the report before any clear. FIXD EBCM reach stays PARTIAL until an attributed module reply is captured.
5. Read codes across ECM / BCM / ABS. An incomplete or cancelled scan must stay incomplete, not an empty “no codes” result.
6. Owner-confirmed clear, then re-read. Success is an attributed zero-code re-read, not adapter `OK` and not a bare `54`.
7. ABS / traction / StabiliTrak lamp procedure on the vehicle after a verified clear (key off, door, wait, drive).
8. CASE / cam-crank relearn stays **disabled**. Do not treat a field clear as CASE verification. GMT900 J1850 Mode AE is still unverified (no J1850 pin 2 on the 2008 Sierra DLC).
9. Cancel mid-clear on the phone and confirm the report does not say CLEARED for modules that were not re-read.
10. Do not declare universal scanner or production readiness from this evidence.

App Store submit, public release, merging PR #72, and another paid macOS archive stay unauthorized.

---

## Build-only run after PR #74 — VERIFIED

Reviewed `fb1a841c`. The iOS app tree (`atdd/classic`, `atdd/ios/www`, `atdd/ios/ios`, `atdd/ios/scanner`, `atdd/web`) is identical to `4eb75c1`. Local gates, cancel-after-accept, VIN, and packaged content checks passed before the archive.

| Item | Value |
| --- | --- |
| Run | [48494428937](https://github.com/mp720c-star/Netgene/actions/runs/48494428937) · success · 1:17–1:19 AM America/Chicago, Dec 10, 2026 |
| Built commit | `1a276e03ce29033777fe12f0d9e9abf30f2b0c31` |
| Build number | **64** |
| Export | `release-testing` |
| Profile | ATDD Private iPhone Test · `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c` |
| Devices | **1** (UDIDs not printed) |
| get-task-allow | false |
| Profile expiration | 2027-11-20 18:23:03 UTC |
| codesign | verified deep strict · Apple Distribution for Michael Paine |
| IPA SHA-256 | `1ca9ad22fc9a0c239d198d7ddf3c39dfa518b465001251f06dcaa9b917698cf6` |
| Artifact | `atdd-build-summary-64` text only. **IPA not retained** |
| TestFlight | skipped |
| Extra macOS run | none. Push trigger removed in `6f24d327` |

Installation eligibility: this ad hoc signature can be installed on the one device in that profile, with Finder or Apple Configurator. It cannot be installed on any other iPhone, and it is not a TestFlight build. The IPA file was not saved, so this specific build cannot be installed until a later authorized export keeps the file. The log does not print the UDID, so equality with the phone currently in hand is not proven here.

---

## Build 65 — signed IPA retained — VERIFIED

Same ad-hoc profile as Build 64. TestFlight was not used. The push trigger was removed in `cd64f06` after the run queued. No second macOS archive started.

| Item | Value |
| --- | --- |
| Run | [48495299921](https://github.com/mp720c-star/Netgene/actions/runs/48495299921) · success · 1:24–1:26 AM America/Chicago, Dec 10, 2026 |
| Built commit | `c5cb87e9bbb0be6b1c272a67f2beee05466dc717` |
| Build number | **65** |
| Export | `release-testing` |
| Profile | ATDD Private iPhone Test · `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c` |
| Devices | 1, matched to the registered iPhone named **Mike ATDD iPhone** |
| Model | Apple returned an empty model string |
| get-task-allow | false |
| Profile expiration | 2027-11-20 18:23:03 UTC |
| codesign | verified deep strict |
| IPA SHA-256 | `ba7325bce77bb49f72afba7ff7c0e7c6f01184923660a7d78339689a06f6a960` |
| Download | https://github.com/mp720c-star/Netgene/actions/runs/48495299921/artifacts/16376557187 |
| Artifact expires | 2026-12-24 1:26 AM America/Chicago |
| Inside the zip | `App.ipa` (the SHA above is of that IPA, checked after download) |

The GitHub download is a zip. Unzip it and install `App.ipa` with Finder or Apple Configurator on Mike ATDD iPhone. It is not eligible for any other phone.

Sierra procedure, still **NOT_TESTED** on the truck: `atdd/docs/SIERRA-2008-FIXD-FIELD-TEST.md`.
