# Stereo / Maestro diagnostic feasibility — Dummy Diagnostics

**Authority:** ChatGPT — AI Project Lead (engineering assignment)  
**Assignee:** Cursor  
**Vehicle under test (confirmed):** 2008 GMC Sierra 1500 SLT, 5.3L V8  
**Stereo:** Pioneer AVH-2550NEX  
**Phone:** iPhone 17 Pro Max  
**Existing adapter:** FIXD  
**Maestro RR / RR2 install:** **Not confirmed** by owner  
**Branch:** `cursor/atdd-stereo-diag-feasibility-8be5`  
**Mode:** READ ONLY — no ECU programming, clear, relearn, or module writes in this assignment  
**App Store:** Do **not** submit an experimental build  

## Executive verdict

**Direct stereo-to-phone diagnostic communication for Dummy Diagnostics is not technically supported** by manufacturer documentation for Pioneer AVH-2550NEX + optional iDatalink Maestro.

| Claim | Result |
| --- | --- |
| Phone reads DTCs / live PIDs from Pioneer Bluetooth | **Not documented / not supported** |
| Maestro feeds gauges / vehicle info to the head unit | **Supported when installed + flashed** (head-unit UI) |
| Maestro RR2 Bluetooth is a third-party DTC API | **No** — documented for **Weblink Maestro flashing** only |
| CarPlay / Android Auto expose GMLAN to apps | **No** — apps still need a phone-side OBD adapter |
| 2008 Sierra factory BLE diagnostic endpoint | **None** — radio on LS-GMLAN; ECM/TCM/EBCM on HS-GMLAN via BCM |
| Production path for Dummy Diagnostics | **BLE OBD-II** (FIXD / chassis-capable) remains primary |

Honesty rule: **zero stereo-sourced DTCs** are claimed without a documented phone API. Automated PoC enforces `stereoSourcedDtcsClaimed === 0`.

## 1. Research — Pioneer Bluetooth

Verified product page (Pioneer USA) for AVH-2550NEX lists Bluetooth:

- A2DP (audio)
- AVRCP 1.6 (remote control)
- Hands-Free (HFP)
- Serial Port Profile (SPP)
- Secure Simple Pairing (SSP)
- Dual phone / 5-phone registration

**Sources**

- https://usa.pioneer/products/avh-2550nex  
- Operation manual (Sonic Electronix host of AVH-2550NEX PDF): Bluetooth connection/audio sections; **iDatalink** section states vehicle info / gauges / climate / parking assist require the **optional iDatalink adapter**, data is shown **on this product** (the head unit).  
  https://www.sonicelectronix.com/landing/manuals3/avh2550nex.pdf  
- https://usa.pioneer/blogs/tech-tips/configuring-maestro-in-your-pioneer-nex-receiver — OEM Features → gauges / vehicle info / “Enable OBDII communication” **inside the Pioneer UI** (RPM, voltage, tire pressure, door status). Not a phone SDK.

**USB on the stereo:** media / device / CarPlay-class phone projection roles. No manufacturer document exposes arbitrary USB host diagnostic access from an iPhone app to GMLAN through the head unit.

## 2. Research — iDatalink Maestro RR / RR2

| Topic | Finding |
| --- | --- |
| Products | ADS-MRR (RR), ADS-MRR2 (RR2) |
| Public diagnostic SDK / REST API for third-party apps | **Not published** |
| RR2 Bluetooth | **Weblink Maestro** flash / configure (iOS/Android); also USB desktop Weblink |
| Head-unit DTC / CEL screens | Documented in Maestro owner guides for **compatible radio firmware** — codes displayed / cleared **on the head unit**, with OBD2 communication settings that can conflict with a scan tool on the DLC |
| Owner install on this truck | **Unconfirmed** — do not purchase without authorization |

**Sources**

- https://www.idatalinkmaestro.com/en/products/maestro-rr2  
- https://www.idatalinkmaestro.com/en/flashing-tools  
- https://www.idataguides.com/product/ads-mrr2/?pdf=4693 (RR2 quick start — Bluetooth programming)  
- Maestro FOR Pioneer owner guide excerpt (Vehicle Info / Check Engine / OBD2 Communication modes):  
  https://images.idatalink.com/corporate/Content/Manuals/RR-FOR/PIO-RR%28SR%29-FOR01-DS-OG-EN_20170510.pdf  
- Weblink Maestro App Store listing: programming Bluetooth-equipped Maestro devices; requires Weblink account  

**Implication for Dummy Diagnostics:** Even if Maestro is later confirmed installed, it is a **head-unit convenience path**, not a replacement for the app’s BLE OBD stack. Maestro “Always Enabled” OBD2 mode can **interfere** with FIXD — treat as a field caution, not a phone API.

## 3. Apple CarPlay / Android Auto limits

CarPlay and Android Auto project supported phone apps to the stereo display/controls. They do **not** grant the phone access to the vehicle’s high-speed GMLAN through the head unit. OBD apps on CarPlay still talk to a **phone-paired BLE/Wi‑Fi OBD adapter**.

## 4. GM 2008 Sierra communication map

| Bus | Typical modules (as equipped) | Stereo relevance |
| --- | --- | --- |
| High-speed GMLAN (DLC pins 6/14) | BCM (gateway), ECM, TCM, EBCM/ABS, VCIM, 4WD | Diagnostic targets for FIXD / chassis adapters |
| Low-speed GMLAN (DLC pin 1) | Radio (OEM), IPC, BCM, HVAC, TDM, amp/RSA/DRR | Aftermarket Pioneer replaces OEM radio; Maestro is the documented bridge for retained vehicle data **to the HU** |

BCM gateway does **not**, by any public Pioneer/Maestro phone API, forward UDS/J1850 diagnostic sessions to an iPhone paired for HFP/A2DP.

Accessible via **DLC + OBD adapter** (existing Dummy Diagnostics path): emissions Mode 01–0A; chassis/body depending on adapter (FIXD = PARTIAL for EBCM). Maestro HU screens (if equipped) may show a subset of vehicle info / CEL codes on the radio — **not logged into Dummy Diagnostics** without a documented export API (none found).

## 5. Open-source / scanner-free landscape

| Approach | Status |
| --- | --- |
| BLE/Wi‑Fi ELM327 / STN adapters | Mature; Dummy Diagnostics production path |
| OEM telematics APIs (OnStar / manufacturer apps) | 2008 Sierra: no free public owner DTC API for third-party apps without paid/subscribed services — **no purchases without owner auth** |
| Reverse-engineering stereo SPP as OBD | **Out of scope / disallowed** — no auth bypass; no undocumented vehicle security bypass |
| Head-unit Maestro gauges | Legitimate **display** alternative, not phone diagnostic integration |

## 6. Proof of concept (isolated, read-only)

Implemented on this branch (does **not** disable existing FIXD/BLE flows):

| Artifact | Role |
| --- | --- |
| `atdd/classic/vehicle-transport-registry.js` | Modular transport matrix (BLE OBD, Wi‑Fi OBD, USB, stereo/Maestro, CarPlay, OEM API, factory BT) |
| `atdd/classic/stereo-diag-feasibility.js` | Documented verdict + BLE name/GATT classifier; `stereoSourcedDtcsClaimed` always 0 |
| UI: **Stereo / Maestro feasibility** | Documented assessment, classify one BLE device (read-only), copy report |
| Tests: `classic/tests/stereo-diag-feasibility.test.mjs` | Registry, classifiers, honesty invariants |
| Sample log: `classic/tests/fixtures/stereo-feasibility-log.sample.txt` | Labels stereo vs OBD vs fabricated |

**Field note:** Full truck + Pioneer BLE pairing was **not** required to close the manufacturer-doc gap. Request physical stereo pairing only if owner later confirms Maestro install and wants head-unit vs FIXD **display** comparison (still not a phone DTC API).

## 7. Protocol / transport matrix

| Transport ID | Status | Read-only feasible for app | Notes |
| --- | --- | --- | --- |
| `ble-obd` | PRODUCTION | Yes | FIXD / Veepeak / Vgate / OBDLink / generic ELM |
| `wifi-obd` | ARCHITECTURE_READY | Yes | ELM over TCP; wire later without removing BLE |
| `usb-diag` | LIMITED_ON_IPHONE | No (general) | No arbitrary USB host OBD on iPhone |
| `stereo-maestro` | HEAD_UNIT_ONLY | No (phone DTCs) | Gauges/CEL on HU when installed |
| `stereo-bluetooth-direct` | NOT_SUPPORTED_DOCUMENTED | No | HFP/A2DP/AVRCP/SPP phone/audio |
| `carplay-aa` | NOT_A_DIAG_BUS | No | Projection only |
| `oem-api` | RESEARCH | No (free public) | No unauthorized purchases |
| `direct-vehicle-bt` | NOT_ON_2008_SIERRA | No | No factory BLE diag endpoint |

## 8. Hardware / software limitations

1. Pioneer docs never describe exporting Maestro vehicle data to a third-party iPhone diagnostic app over Bluetooth.  
2. Maestro RR2 BLE is a **flash** channel (Weblink), not an OBD pipe.  
3. iPhone USB is not a general diagnostic host.  
4. FIXD remains the owner’s proven DLC path; Maestro OBD2 modes can contend with a dongle on the same bus.  
5. Cannot clear/verify EBCM via stereo — out of scope here and unsupported as a phone API.

## 9. Recommended production integration plan

1. **Keep** BLE OBD as the only production diagnostic transport that claims vehicle codes.  
2. **Ship** the transport registry + feasibility panel so the app explains stereo/Maestro honestly.  
3. **Optional later:** Wi‑Fi OBD transport module behind the same registry.  
4. **If Maestro confirmed:** document owner HU gauge checklist; optionally note “compare CEL on radio vs FIXD Read codes” — never merge radio-only codes into the session without a real API.  
5. **Do not** buy Maestro solely for Dummy Diagnostics phone reads.  
6. **Do not** App Store–submit a stereo “experimental” diagnostic claim.  
7. Continue ABS/TPMS work on the prior branch stack; this branch is additive feasibility only.

## 10. Accountability

- Registered under Dummy Diagnostics via Drive staging status doc (mike-ai-platform MCP declined earlier by owner).  
- Acknowledge to ChatGPT: assignment received; stereo→phone DTC stream **documented impossible**; modular registry + read-only PoC + tests + PR delivered.  

## Sample communication log policy

See `atdd/classic/tests/fixtures/stereo-feasibility-log.sample.txt`. Lines tagged `STEREO_BT` / `MAESTRO_FLASH` are **not** vehicle diagnostic frames. Lines tagged `FIXD_OBD` are the comparison path. Lines tagged `FABRICATED` must never appear in production session exports.
