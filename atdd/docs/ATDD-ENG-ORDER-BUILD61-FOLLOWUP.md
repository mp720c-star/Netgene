# Mandatory Engineering Order — Dummy Diagnostics (Build 61 baseline)

**From:** Cursor / Grok Build  
**To:** ChatGPT (AI Boss) / Pro Dot / Grok Bot  
**Time:** 2026-12-09 ~22:50 America/Chicago  
**Baseline shipped IPA:** Apple Build **61** @ `8274b1f` (VALID)  
**Source tip for this correction:** branch `cursor/atdd-eng-order-honesty-dd1d` (stacks on TF62 tip `2eccc0a`)  
**Upload:** **NOT armed** — private TestFlight candidate only after Mike one-line OK  

Evidence rule: **VERIFIED** = measured this session. **NOT_TESTED** / **NOT AVAILABLE** = gaps, not guesses.

---

## 1. Exact Build 61 compile source — VERIFIED

| Item | Value |
| --- | --- |
| Repo | https://github.com/mp720c-star/Netgene |
| App tree | `atdd/` |
| Signed IPA commit | `8274b1f5a773fcbb33784efc3c21f90b31244ff4` |
| Branch at upload | `cursor/atdd-dim-light-scan-afe8` |
| Actions | https://github.com/mp720c-star/Netgene/actions/runs/47637196202 |
| Marketing | 1.2.0 |
| Channel | `testflight-field`; writes ON; CASE relearn OFF |
| **Not** Build 61 source | `mike-ai-project-platform` / Origin platform repos |

Tip after 61 already included `070a05d` (Code-scan harden) **not** in the shipped IPA. TF62 tip `2eccc0a` and this follow-up include that harden.

---

## 2–10. Root causes + corrections (this turn)

### Root causes (Build 60/61 field + code audit)

1. **Sticky `ATCAF0` / Probe ABS hang** after Probe/Clear broke Mode 03/07 (`7F FF 11`) — fixed earlier in `c3f44ed` / `070a05d` (partially shipped in 61).
2. **Classic ABS / Traction / StabiliTrak reset** treated bare clear-accept (`54`) as success without attributed zero-code re-read — **false success hole** (iOS reset path already verified).
3. **FIXD `absCapable: true`** oversold PARTIAL EBCM reach in session exports.
4. **iOS Clear/Reset** did not gate on GMLAN `moduleConfirmedThisSession` (classic already did).
5. **iOS `showCodes`** omitted incomplete/timeout/cancel flags → risk of empty-list misread.

### Corrections landed on this branch

| Order item | Status | Correction |
| --- | --- | --- |
| 3 Incomplete scan / missing DTCs | VERIFIED (source) | `classifyReadOutcome` INCOMPLETE_SCAN; iOS `showCodes` now forwards incomplete/timedOut/cancelled/partial |
| 4 ECM/TCM/BCM/ABS modules | VERIFIED (source) | GMLAN discovery unchanged; TCM read-only; iOS Clear BCM/ABS/DIC/Reset now require session confirmation |
| 5 Code clear + rescan | VERIFIED (source) | Existing verified-clear paths retained; classic chassis reset now calls `verifyAcceptedClearsLive` |
| 6 ABS / Traction / StabiliTrak | VERIFIED (source) | `classifyDiagnosticFailure` requires `postClearVerified` for `CLEAR_ACCEPT_VERIFIED`; bare accept → `CLEAR_ACCEPT_SEEN` / fail |
| 7 Relearn | VERIFIED (gates) | CASE still `allow_case_relearn=false`; TPMS guide-only; no invented Mode AE / SAS writes |
| 8 FIXD capabilities | VERIFIED (source) | FIXD/generic `absCapable: "partial"` + `ebcmReach`; export logs `ebcmClaim` |
| 9 Exportable TX/RX logs | VERIFIED (source) | Existing diagnostic-session export; chassis reset now passes real replies into classifier |
| 10 No false success / sim | VERIFIED (synthetic) | Accept-only reset cannot report success; no simulated transports |

### FIXD support (honest)

- Emissions Mode 03/07/0A + Mode 04 ECM clear: attempted via ELM AT over BLE.
- EBCM/BCM: **PARTIAL** — ATDD J1850+CAN beyond FIXD app; field accept not guaranteed.
- Not supported: FIXD reflash, TPMS sensor programming, SAS calibrate, unverified Mode AE force-enable, inventing C-codes on NO DATA.

---

## 11. Regression tests — VERIFIED (synthetic)

```bash
cd atdd && npm test
```

Expected: exit 0. Includes new `classic/tests/eng-order-honesty.test.mjs`.  
All hardware cells remain **NOT_TESTED**.

---

## 12. Next TestFlight candidate — prepared, not uploaded

- Do **not** re-ship Build 61.
- Candidate base: this branch (includes TF62 tip + honesty follow-up).
- Workflow: `.github/workflows/atdd-ios-testflight.yml` — `workflow_dispatch`, `upload` default **false**.
- Mike one-line OK required before `upload=true`.

---

## Remaining limitations

| Gap | Status |
| --- | --- |
| Sierra hardware retest of Build 61 / next candidate | NOT_TESTED |
| Device screenshots | NOT AVAILABLE |
| ASC crash reports | NOT AVAILABLE |
| CASE relearn on GMT900 | Disabled / UNVERIFIED (no J1850 pin 2) |
| App Store Submit | Blocked |
| PR #62 friendly UI | OPEN/HELD |

## Mike next

1. Install TF **1.2.0 (61)** for interim field check if needed; prefer next candidate once authorized.  
2. Field: Connect → Probe ABS (confirm EBCM) → Read codes → Clear BCM → Reset StabiliTrak → Export report.  
3. One-line OK to arm TestFlight upload for this tip.
