# Diagnostic operation outcomes

Synthetic source checks only. Nothing in this file was measured on a 2008 GMC Sierra or a FIXD adapter.

`ok` is true only for `OPERATION_INDEPENDENTLY_VERIFIED` with a follow-up read that shows the claimed clear. A transmitted command, adapter `OK`, or a clear-accept byte is not that result.

| State | Meaning | Reported as success |
| --- | --- | --- |
| `COMMAND_TRANSMITTED` | The adapter took the command, often as `OK` | No |
| `MODULE_RESPONDED` | A module frame came back. The payload still has to be read | No |
| `OPERATION_ACCEPTED` | Clear-accept (`44` / `54`) seen. Follow-up not verified | No |
| `OPERATION_REJECTED` | Negative response (`7F`) | No |
| `OPERATION_UNSUPPORTED` | `NO DATA`, `?`, or no accept on a module the adapter could not reach | No |
| `COMMUNICATION_TIMEOUT` | Empty reply, `STOPPED`, `CAN ERROR`, `UNABLE TO CONNECT`, or bus init failure | No |
| `OPERATION_INDEPENDENTLY_VERIFIED` | Follow-up scan completed. `CLEARED` only when that scan shows no remaining codes. `FAULTS_REMAIN` when codes are still there | Only when `verifiedResult` is `CLEARED` |

## Write prerequisites

Public SAE J1979 Mode 01 only. PID `0D` is vehicle speed in km/h. PID `0C` is engine rpm. No per-wheel or GM private PID is sent.

| Reading | Write |
| --- | --- |
| Speed above 0 | Blocked. `VEHICLE_MOVING`. Nothing is sent |
| Speed missing | Blocked. Not treated as parked |
| Speed 0 and rpm missing | Blocked. Engine-off is not verified |
| Speed 0 and rpm above 0 | Blocked. Key ON, engine off, then retry |
| Speed 0 and rpm 0 | Prerequisite met. The later clear still needs its own follow-up scan |

Reads, live data, and the TPMS key-fob guide are not blocked by this gate.

## 2008 Sierra + FIXD capability (source, not hardware)

| Function | In this build | Hardware |
| --- | --- | --- |
| Automatic VIN (Mode 09) and manual identify | Present | NOT_TESTED |
| Bluetooth connect | Present | NOT_TESTED |
| ECM / TCM / BCM / EBCM discovery | Present. FIXD EBCM reach is `partial` | NOT_TESTED |
| Read ABS codes | Attempted over documented J1850 and CAN candidates | NOT_TESTED |
| Clear ECM, BCM, ABS/EBCM, DIC | Enabled on `testflight-field`, each with confirm, prerequisite gate, and follow-up read | NOT_TESTED |
| Traction / StabiliTrak reset | Same EBCM clear path. Lamp-off is a key-off / door / drive step, not a bus claim | NOT_TESTED |
| TPMS | Key-fob / DIC guidance only. Sensor programming is off | NOT_TESTED |
| CASE / cam-crank relearn | Off (`allow_case_relearn=false`) | NOT_TESTED |
| Live data | Standard OBD PIDs the PCM answers. Per-wheel speed and steering angle are unsupported | NOT_TESTED |
| Report export | Session export includes the outcome text | NOT_TESTED on a phone |

FIXD limits that stay in force: no FIXD reflash, no TPMS sensor ID programming, no steering-angle calibration write, no invented Mode AE Stabilitrak force-enable. An adapter `OK` or `NO DATA` is not an EBCM result.

## Stop

Clear DIC / dash + ABS keeps Stop across the BCM stage and the ABS stage. Entering the next module clear does not reset the latch. A fresh tap is what clears it.

If Stop arrives before a clear byte, that byte is not sent. If the byte already left the adapter, the log names it `COMMAND_TRANSMITTED` and says it cannot be recalled. A GATT drop or an iPhone scanner disconnect latches the same Stop.

Simulated fixtures cover Stop before transmission, during communication, between the dashboard and ABS stages, after a timeout, and during a Bluetooth disconnect. Those fixtures are not a result from the Sierra or from FIXD.

## Build 66 — suspended

Do not upload this IPA. It does not contain the Stop-across-stages correction. The signed file remains the run below and stays off TestFlight.

## Build 66 archive

Compiled from `247864b0f34f23a14be70c02e1ab379016774840`. Workflow run 66 succeeded at 7:07–7:09 AM America/Chicago: https://github.com/mp720c-star/Netgene/actions/runs/48552776061

| Check | Result |
| --- | --- |
| Bundle | `com.netgene.atdd.ble` |
| Marketing / build | 1.2.0 / 66 |
| Xcode / SDK | 27.1 / iOS 27.1 |
| Archive / export | succeeded |
| codesign | `--verify --deep --strict` passed |
| Export | `release-testing` · ATDD Private iPhone Test · `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c` · `get-task-allow=false` |
| Install | Mike ATDD iPhone only |
| IPA SHA-256 | `ecfb4431c905ab8c9de47d88ac49e48914069372d6389602b44afe4d5539effc` |
| TestFlight | not uploaded |

The App Store profile `ce2e5ad5-a404-44da-9d64-18e53beb419b` matched team, bundle, and expiry before export switched to the registered-device profile. That switch happens only when upload is off. An upload still needs Michael Paine’s explicit OK. This machine did not read the live App Store Connect build list. The last Actions upload found is build 61, so 66 is above that number.

## Build 67 archive

Compiled from `8d619ca2592103e5515293fc649f3f990d156439`. Workflow run 67 succeeded. Queue 7:37 AM America/Chicago, signature check 7:45 AM: https://github.com/mp720c-star/Netgene/actions/runs/48558426411

| Check | Result |
| --- | --- |
| Bundle | `com.netgene.atdd.ble` |
| Marketing / build | 1.2.0 / 67 |
| Xcode / SDK | 27.1 / iOS 27.1 |
| Archive / export | succeeded |
| codesign | `--verify --deep --strict` passed |
| Export | `release-testing` · ATDD Private iPhone Test · `d715b6f1-b3e3-42f8-b2d7-4cbe5060959c` · expires 2027-11-20 12:23 PM America/Chicago · `get-task-allow=false` |
| Install | Mike ATDD iPhone only |
| IPA SHA-256 | `d2a171b5cd45d0824da29b912c56f82861e7427acefde5460cb1e0e7e0c6b4d9` |
| IPA | https://github.com/mp720c-star/Netgene/actions/runs/48558426411/artifacts/16413081293 · expires 2026-12-24 7:45 AM America/Chicago |
| TestFlight | not uploaded |

Same App Store profile pre-check as build 66, then the device profile because upload was off. Build 67 is the candidate. It is not a Sierra or FIXD result.
