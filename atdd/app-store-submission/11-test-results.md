# 11. Test results and regression report

**Prepared:** 2026-12-01 04:29 PM CST  
**Branch tip at report:** `551c40c4a4126728013431b906aad3b99295a15e`

## Automated (this Cloud Agent) — VERIFIED

| Test | Result |
| --- | --- |
| `node atdd/classic/tests/vehicle-index.test.mjs` | PASS — 71 CDI profiles / 448 slots |
| `node atdd/ios/scripts/verify-ios-content.mjs www` after `sync-www` | PASS |

## Simulated protocol / unit tests

Additional `atdd/tests` suite: run as part of `npm test --prefix atdd` when configuring full suite; treat protocol fixtures as **simulated**, not vehicle proof.

## Native iOS archive / TestFlight

| Item | Result |
| --- | --- |
| Latest uploaded TF before this prep | Build **51**, Apple **VALID**, commit `2fda285` |
| This App Store candidate branch | Not yet re-uploaded (writes gated; legal package added) |

## Physical iPhone / BLE adapter / vehicle ECU

**UNVERIFIED** in this environment. Michael must run:

1. Install TF build 51 (or next candidate) on iPhone  
2. Grant Bluetooth (and camera/mic if using Listen/Look)  
3. Connect known BLE adapter → Read codes on a real vehicle  
4. Confirm Clear buttons hidden/disabled on App Store candidate  
5. Record hardware demo per `09-hardware-demo-recording-plan.md`

Never treat simulated tests as physical verification.
