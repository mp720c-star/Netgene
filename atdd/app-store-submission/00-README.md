# Dummy Diagnostics — App Store Submission Package

**Prepared:** 1 December 2026, America/Chicago  
**Publisher:** Michael Paine  
**App name:** Dummy Diagnostics  
**Subtitle:** Auto & Truck Repair Made Easy  
**Slogan:** Diagnose. Troubleshoot. Repair. Maintain.  
**Website:** https://dummydiagnostics.com (www works)  
**Bundle ID:** `com.netgene.atdd.ble`  
**Do not submit to Apple without Michael’s explicit final approval.**

## Baseline before this package (independently verified)

| Field | Value | Evidence |
| --- | --- | --- |
| Latest TestFlight build | **51** (newer than previously cited 46) | GitHub Actions run 46757979656 |
| Apple processing | **VALID** | Workflow log `APPLE_PROCESSING_STATE=VALID` |
| Marketing version | `1.2.0` | Same run |
| Upload branch | `cursor/atdd-testflight-upload-389e` | Run head |
| Upload commit | `2fda285f47d43506604256080530bd4d671a798f` | Run headSha |
| Feature source branch | `cursor/ignition-pinout-recovery-389e` / this prep branch | Netgene |
| Prior builds still on ASC | 50, 49, 48, 46, … | Workflow history |

## Contents

1. `01-app-store-listing-metadata.md` — copy-ready ASC listing  
2. `02-privacy-policy.md` — mirrors in-app / website-ready privacy  
3. `03-terms-of-use.md`  
4. `04-automotive-safety-liability.md`  
5. `05-hardware-compatibility.md`  
6. `06-third-party-licensing.md`  
7. `07-privacy-questionnaire.md` — ASC nutrition-label recommendations  
8. `08-app-review-notes.md`  
9. `09-hardware-demo-recording-plan.md`  
10. `10-scanner-compatibility-matrix.md`  
11. `11-test-results.md`  
12. `12-source-commit-build-manifest.md`  
13. `13-outstanding-blockers.md`  
14. `14-apple-submission-checklist.md`  
15. `15-production-readiness-report.md`  
16. `ASC-COPY-READY.md` — single paste doc for Michael  

## Related trees

- In-app legal HTML: `atdd/classic/docs/`  
- Website drafts (source tree): `atdd/website-ready/`  
- **Interim live legal pack (Michael approved 1 Dec 2026):** https://dummy-diagnostics-legal.vercel.app/  
  - Privacy: https://dummy-diagnostics-legal.vercel.app/privacy/  
  - Support: https://dummy-diagnostics-legal.vercel.app/support/  
- Netlify consumer site still serves Car Care Kids; `dummydiagnostics.com/privacy` remains **404** until Netlify cutover (not done this run).
