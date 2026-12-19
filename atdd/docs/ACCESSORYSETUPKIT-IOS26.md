# AccessorySetupKit / iOS 26 — Dummy Diagnostics plan

## Findings (Apple docs + forums)

- **AccessorySetupKit** (iOS 18+) authorizes Bluetooth accessories with a system picker and privacy-preserving discovery.
- Starting **iOS 26 / iPadOS 26**, apps that need **system relaunch for Bluetooth** after certain lifecycle events are expected to set up accessories via AccessorySetupKit (TN3115 / Apple forums). Existing CoreBluetooth-only flows can keep working in-foreground but may lose background relaunch.
- **`CBConnectPeripheralOptionEnableAutoReconnect`** (iOS 17+) lets the system reconnect when the link drops after a successful connect.
- Hybrid ASK + `CBCentralManager` upgrades can **restrict discovery** to authorized accessories only — that would break Dummy Diagnostics’ **universal adapter** chooser if applied naively.

## Implementation policy (this PR)

1. **Do not** force ASK-only scanning yet — preserves FIXD / Veepeak / Vgate / OBDLink multi-adapter support.
2. **Do** enable automatic reconnect / connection-state recovery in the Capacitor BLE transport where the plugin accepts options.
3. **Do** document Info.plist keys for a future gated ASK path (`NSAccessorySetupKitSupports`, `NSAccessorySetupBluetoothServices` for common ELM UART UUIDs) behind an explicit feature flag and TestFlight matrix.
4. Field-test build continues to use the existing `@capacitor-community/bluetooth-le` chooser.

## Owner TestFlight note

No App Store submit. No new paid services. ASK native picker work is staged as research + reconnect hardening first; full ASK migration is a follow-up once multi-adapter authorization UX is designed.
