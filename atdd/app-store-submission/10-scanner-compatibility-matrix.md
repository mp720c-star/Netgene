# 10. Verified scanner compatibility matrix

| Adapter / path | Transport | Discover | Connect | Mode 03 read | Module clear / relearn | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Generic ELM327-class BLE | BLE | Multi-brand name filters + scan-all | Intended | Intended | Writes disabled on ASC candidate | Code path present; **physical UNVERIFIED** |
| FIXD BLE | BLE | Included in multi-brand filters | Intended | Claim labeled UNVERIFIED in UI | Field tip may enable; ASC disables | **physical UNVERIFIED** (Sierra field pending) |
| Veepeak / Vgate / OBDLink BLE | BLE | Included in multi-brand filters | Intended when ELM UART GATT found | Target when ELM-compatible | Field tip may enable; ASC disables | **physical UNVERIFIED** |
| Bluetooth Classic adapters | Classic | Limited/none on iPhone | — | — | — | Platform limitation |
| Wi-Fi OBD | Wi-Fi | Not primary | — | — | — | Not claimed |

Automated protocol/unit tests exist under `atdd/tests` and `atdd/ios/tests` — not a substitute for vehicle ECU proof.
