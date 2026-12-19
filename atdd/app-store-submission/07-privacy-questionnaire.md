# 7. App Store Connect privacy questionnaire recommendations

Based on source audit of ATDD (build lineage through TF 51 + this candidate):

## Tracking

- **Does this app track users?** No (NSPrivacyTracking false; no ATT).

## Data collection (Apple “collect” = linked to identity / off-device to developer)

Recommended posture given current code:

| Data type | Collect? | Notes |
| --- | --- | --- |
| Contact Info | No | No accounts |
| Health | No | |
| Financial | No | No IAP code |
| Location | No | No geolocation; no iOS location usage string |
| Sensitive Info | No | |
| Contacts | No | |
| User Content (photos/audio) | **Optional / on-device** — if ASC requires declaring photos used for app features, declare **App Functionality**, **not linked**, **not used for tracking**, processed on device. Do not claim “Not Collected” in policy prose. |
| Identifiers | No developer analytics ID | |
| Usage Data | No SDK | |
| Diagnostics | No first-party crash SDK | Apple system crash reports may still apply if user opts in |
| Surroundings | No | |
| Body | No | |
| Purchases | No in-app | Paid binary would be Apple commerce — configure ASC honestly |

**Do not select “Data Not Collected” if you also declare photo/audio processing that leaves the device via Export or website forms.** Prefer accurate optional product-interaction declarations for media used only on-device.

## Product page privacy policy URL

Must be a live page. Draft ready; live publish needs Michael approval.
