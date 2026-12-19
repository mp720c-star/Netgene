# 2008 GMC Sierra — FIXD field test for the ad-hoc iPhone build

**Vehicle:** 2008 GMC Sierra 1500 SLT 5.3L (GMT900 reference truck). It is not the default vehicle in the app. Identification has to come from the VIN or from a manual selection.  
**Adapter:** FIXD in the DLC. Close the FIXD app before connecting.  
**App:** DUMMY DIAGNOSTICS ad-hoc build installed from the retained IPA. Not TestFlight.  
**Status of this sheet:** procedure only. Every row below is **NOT_TESTED** until the phone and the truck produce a saved diagnostic report.

Gates on this build: channel `testflight-field`. Mode 04 and module clears are enabled. CASE / cam-crank relearn is **off** (`allow_case_relearn=false`). TPMS programming is not in this build.

## Before the key goes on

1. Key off. Battery about 12.4 V or higher.
2. FIXD seated in the DLC. FIXD’s own app closed.
3. If a Maestro is installed, set its OBD2 mode to Auto Disable or Disabled.
4. Install the ad-hoc IPA on the one iPhone named in the build summary. Confirm the app opens and shows DUMMY DIAGNOSTICS.
5. Have a way to copy the diagnostic report off the phone before any clear.

## 1. Connect and automatic VIN

1. Key ON, engine off.
2. Connect the FIXD adapter from the app.
3. The app identifies the vehicle with Mode 09 (`0902`) before chassis controls appear.
4. Record the advertised Bluetooth name, ATI/ATDP, and the VIN the app shows.
5. If NHTSA does not answer, engine and transmission stay empty. Do not type in a guess and treat it as a scan result. Manual identify is allowed when the VIN read is incomplete.
6. A Bluetooth connection alone is not a successful module read.
7. Clears and chassis resets read Mode 01 PID 0D (speed) and PID 0C (rpm) first. The write is sent only when both answers are 0. A missing answer, any speed above 0, or a running engine blocks the write. The log names that block. It is not a cleared fault.

## 2. Module scan, read only

1. Read codes. Save the report before any clear.
2. Probe **ABS / EBCM** only. Wait until it finishes. Do not start a second probe over the first.
3. The report should show the adapter, the protocol commands, the module role (`ebcm` rather than a mislabeled ECM/BCM), request and response IDs, and the raw replies.
4. Honest results include adapter limitation (`NO DATA` or `?` from FIXD), a bus failure, or real C/U codes. An empty list after a timeout is an incomplete scan, not “no codes.”
5. FIXD’s reach to the EBCM is still **partial** until this report shows an attributed module reply. 2010 Silverado addresses are candidates until this Sierra answers.

## 3. ABS and traction control

1. Only after the probe report is saved, and only if you mean to clear.
2. **Clear ABS / EBCM** or **Reset ABS / Traction / StabiliTrak** uses the on-screen confirm.
3. Adapter `OK` is not success. A bare clear-accept is not success. Success is an attributed re-read with no codes left on that module.
4. If codes remain, the result is an active fault.
5. Lamp check, after a verified clear: key off, open the door, wait about 60 seconds, then drive above 10 mph.
6. **Clear ECM** does not clear ABS. **Clear BCM** and **Clear DIC / dash** are separate confirms.
7. Red BRAKE by itself can be fluid or the parking brake. This app does not clear TPMS.

## 4. Code clearing

1. Note stored and pending codes before the clear.
2. Confirm the clear. If you cancel, the report must not say CLEARED for a module that was not re-read. Modules that were not attempted stay NOT_ATTEMPTED.
3. After each clear, re-read that module. Keep the export.

## 4a. Stop during Clear DIC / dash + ABS

Parked, engine off, FIXD connected, BCM and EBCM already confirmed. This section is a physical check. Simulated tests do not satisfy it.

1. Before any clear byte: tap Clear DIC / dash + ABS, then Stop before the first clear command. The log must say nothing from that stage needs recall, and ABS / EBCM clear must not start.
2. During communication: Stop while a command is on the adapter. If the log names a command as already transmitted, that command cannot be recalled. No later clear command, including the ABS stage, may be sent.
3. Between BCM and ABS: Stop after the BCM stage and before ABS. The log must say ABS / EBCM clear was not started. Do not accept a success or lamp-reset prompt.
4. After a timeout: if the BCM stage times out and you press Stop, ABS clear must not start.
5. Pull the FIXD dongle or toggle Bluetooth off mid-clear. The log must latch Stop. A command already sent stays sent. No further clear command is sent.
6. After Stop, tap Clear DIC / dash + ABS again. That fresh tap is the only way the next clear is allowed to start.

## 5. Relearn functions that this build supports

| Control | On this build | What to do on the Sierra |
| --- | --- | --- |
| StabiliTrak / traction lamp reset | Shown for a GM vehicle after identify, when the scanner can reach chassis | Use it only after a verified ABS/EBCM clear, then the key-off / door / drive check |
| Clear ECM, Clear BCM, Clear ABS / EBCM, Clear DIC / dash | Enabled, each with its own confirm | One module at a time. Re-read before calling it clear |
| TPMS | Guide only | Do not expect the light to go out from this app |
| CASE / cam-crank (Mode AE) | **Disabled** | Do not run it. This truck’s DLC has no J1850 pin 2, and that path is still unverified |
| SRS, SAS, EPB, DPF, oil reset | Hidden | Not part of this test |

## What not to do

- Do not upload this build to TestFlight as part of the test.
- Do not treat a simulated or empty reply as a live code.
- Do not declare FIXD fully ABS-capable from a connect screen.
- Stop and export the report if the scan hangs or the adapter returns `NO DATA`.

## Innova 3020RS

Michael Paine reported the Innova connected at about 10:24 AM America/Chicago on December 10, 2026, named its phone app Repair Sol 2, and reported that it pairs with a button to the phone via Bluetooth. This computer has no Bluetooth radio and received no GATT log. That pairing is not a Dummy Diagnostics session and is not a verified read or clear.

Apple build 67 failed field testing because it required an ELM327 channel and sent `ATI` / `ATDP`. Repair Sol 2 is a different protocol.

Later builds open Bluetooth first. The Repair Sol 2 path (experimental) looks for GATT `FFE0` with notify `FFE4` and write `FFE9`, then sends only read-only VCI probes (`GET_USB_PRODUCT_ID`, `GET_GUID`, `GET_TOOL_SETTINGS`, `REGISTER_NOTIFICATION_QFREE`) and listens for push frames. Encrypted handheld report blocks are logged as encrypted and are **not** turned into DTCs. Verified compatibility stays 0 until a physical 3020RS probe confirms the channel and replies.

On the phone:

1. Retrieve codes on the handheld first. Close the Repair Sol 2 app. Leave the tool in the vehicle with ignition on.
2. Tap Connect. Confirm the log shows `Repair Sol 2` TX/RX lines or an honest failure if FFE0/FFE4/FFE9 are missing.
3. Copy the `GATT:` line and any `Repair Sol 2 RX:` frames into the report.
4. Leave ELM Read/Clear buttons hidden. A Repair Sol 2 listen is not an ELM Mode 03 scan and not a clear.
