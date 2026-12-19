# DUMMY DIAGNOSTICS — Universal Vehicle and Scanner Architecture

**Priority:** Mandatory  
**Assigned:** Cursor  
**Supersedes:** GMC Sierra as default session architecture  
**Branch tip (this package):** see `git rev-parse HEAD` on `cursor/atdd-eng-order-honesty-dd1d`  
**Time:** 2026-12-09 America/Chicago  

Evidence rule: **VERIFIED** = measured this session. **NOT_TESTED** / **NOT_IN_BUNDLE** = gaps — never guesses.

---

## 1. Automatic vehicle identification — status

| Requirement | Status | Notes |
| --- | --- | --- |
| Remove 2008 GMC Sierra default | VERIFIED (source) | `PRIMARY_VEHICLE = UNKNOWN_VEHICLE`; GMT900 kept as reference only |
| Decode VIN (Mode 09 `0902`) | VERIFIED (source) | Classic + iPhone identify-after-connect |
| Year / make / model | VERIFIED (source) | Local WMI/year + 12,097-row car/truck index |
| Engine / transmission | VERIFIED (source path) | Optional **NHTSA vPIC** DecodeVinValues when network works; else null — never invented |
| Available modules | PARTIAL | Session discovery only after probe answers; no assumed module map |
| Manual identify | VERIFIED (source) | Vehicle tab catalog + `Identify vehicle manually` / optional fields |
| Never assume configuration | VERIFIED (policy) | Unidentified → chassis/Stabilitrak controls hidden |

Physical VIN on truck: **NOT_TESTED** in this Cloud Agent environment.

---

## 2. Universal scanner compatibility — status

Expandable registry: `atdd/classic/ble-obd-adapters.js` (mirrored to `ios/www`).

| Brand / class | ATDD path | Protocol note | Field proof |
| --- | --- | --- | --- |
| OBDLink / Vgate / vLinker / LELink / Carista / Kiwi | chassis ELM/STN | BLE preferred; Classic on Android where OS allows | NOT_TESTED (Cloud) / BEST EFFORT |
| FIXD | fixd ELM AT | BLE; ABS PARTIAL beyond FIXD app | Emissions used in prior logs; EBCM PARTIAL |
| Veepeak / BAFX / MOTOPOWER / generic ELM | generic | BLE / Classic varies by clone | NOT_TESTED per SKU |
| HUD / OBDUI | emissions | Display-oriented | Chassis unsupported |
| BlueDriver, Carly, Thinkcar, Autel, Launch, TOPDON, Foxwell, Innova, … | proprietary | Vendor app — **not ELM AT** | UNSUPPORTED for ATDD AT |

iPhone: BLE only for third-party apps. Bluetooth Classic SPP is **not** equivalently available on iOS.

Generate live matrix in runtime: `ATDDBleAdapters.adapterCompatibilityMatrix()`.

---

## 3. Dynamic diagnostic interface — status

Controls require **scanner ∩ vehicle** (`ATDDVehicleCapabilities.andFeatures`).

| Function | Shown when | Status |
| --- | --- | --- |
| Read codes / Clear ECM | ELM scanner + writes gate | Implemented |
| Probe / Clear ABS, resets | Scanner chassis/fixd/generic + vehicle identified | Implemented |
| BCM / DIC / Stabilitrak | Scanner class + **GM-family** vehicle | Implemented |
| TPMS relearn guide | Guide-only | Implemented |
| CASE / cam-crank | GM + release gate | Gated OFF by default |
| SRS, SAS, battery reg, oil reset, EPB, DPF, OEM bidirectional | — | **Hidden**; listed in compatibility report as NOT_IN_BUNDLE |
| Module read ⇒ reset permission | — | **Never**; verified clear still required |

Compatibility report UI: **Compatibility report** button → `#scannerCompatPanel`.

---

## 4. Comprehensive vehicle database — status

| Asset | Count / claim | Honesty |
| --- | --- | --- |
| Car/truck YMM index | **12,097** entries | Identity only (make/model/year/category) |
| Engine / transmission | NHTSA when available; manual fields | Never fabricated |
| Fluids, torque, tires, firing order, wiring, OEM procedures | — | **NOT_IN_BUNDLE** (`ATDDVehicleSpecs`) |
| DTC meanings | Bundled DTC DB + guidance | Separate from vehicle specs |
| CDI Genius powersports | Archived | Not active Dummy Diagnostics |

Coverage matrix API: `ATDDVehicleSpecs.coverageFromIndex()`.

---

## 5. Verification requirements — status

| Rule | Status |
| --- | --- |
| Reevaluate on every Connect | VERIFIED (source) — re-classify + re-VIN |
| Success needs vehicle response + post-command verify | VERIFIED (Build 61 honesty + verified-clear) |
| Preserve diagnostics before clear | Session report / codes-before path |
| No simulated results as real | SYNTHETIC tests labeled; no fake live codes |
| No guessed commands / no safety bypass | Unverified OEM writes stay hidden |

Hardware cells: **NOT_TESTED** in Cloud Agent.

---

## 6. Release requirements — this tip

| Deliverable | Value |
| --- | --- |
| Source commit | `git rev-parse HEAD` on this branch (after push) |
| Build 61 honesty | Closed on prior tip `d875ae0` + this architecture tip |
| Regression | `cd atdd && npm test` — must PASS (synthetic) |
| Adapter matrix | This doc §2 + `adapterCompatibilityMatrix()` |
| Vehicle coverage matrix | This doc §4 + `coverageFromIndex()` |
| Physical hardware evidence | **NOT_TESTED** — required before any “universal” claim |
| TestFlight | Workflow `atdd-ios-testflight.yml`; `upload` default **false**; Mike one-line OK required |

**Do not declare universal compatibility or production readiness without supporting evidence.**

---

## Mike next

1. Review this architecture tip on PR #72.  
2. Authorize TF upload with one-line OK only after engineering review.  
3. Prefer this tip over re-shipping Build 61.  
4. Field: Connect with OBDLink/Vgate/FIXD on a non-Sierra vehicle; capture VIN + NHTSA + capability report export.
