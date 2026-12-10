# 8. App Review notes (paste into ASC)

Dummy Diagnostics (`com.netgene.atdd.ble`) uses Bluetooth Low Energy to talk to external OBD-II adapters.

### Without hardware
1. Install the build and open the app.  
2. Accept the on-device safety / assistant disclosure.  
3. Use Code / Listen / Look with a manually entered sample code (for example P0300). No adapter required.  
4. Open More → Legal links for Privacy, Terms, Disclaimer, Compatibility, Licenses, Support.  
5. Vehicle tab → search ignition profiles (motorcycle/ATV/sled) for cited pinouts. Simulated profiles are labeled.

### With hardware (optional for review)
Connect a BLE ELM327-compatible adapter to a vehicle OBD-II port, tap Connect, then Read codes. Only codes the vehicle returns are shown. We do not ship fabricated live ECU data.

### Vehicle-changing commands
Mode 04 / BCM / ABS clears and CASE relearn are **disabled** on this App Store candidate (`ATDD_RELEASE_GATES.allow_unverified_vehicle_writes = false`) until field verification is recorded.

### External services
No cloud AI API in this build. Opening dummydiagnostics.com is user-initiated.

### Contact
Use the App Store Connect review phone/email Michael provides. Do not invent credentials.
