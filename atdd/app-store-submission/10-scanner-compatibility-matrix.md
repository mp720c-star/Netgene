# 10. Verified scanner compatibility matrix

| Adapter / path | Transport | Discover | Connect | Mode 03 read | Module clear / relearn | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Generic ELM327-class BLE | BLE | Intended | Intended | Intended | Writes disabled on ASC candidate | Code-complete; **physical UNVERIFIED** this run |
| FIXD BLE | BLE | Intended | Intended | Claim labeled UNVERIFIED in UI | Disabled on ASC candidate | **physical UNVERIFIED** this run |
| Veepeak / Vgate / OBDLink BLE | BLE | Target | Target | Target when ELM-compatible | Disabled on ASC candidate | **physical UNVERIFIED** |
| Bluetooth Classic adapters | Classic | Limited/none on iPhone | — | — | — | Platform limitation |
| Wi-Fi OBD | Wi-Fi | Not primary | — | — | — | Not claimed |

Automated protocol/unit tests exist under `atdd/tests` and `atdd/ios/tests` — not a substitute for vehicle ECU proof.
