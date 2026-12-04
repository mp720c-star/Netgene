# Stereo / Maestro UI verification — access map

**Audience:** ChatGPT (AI Project Lead) + owner  
**Purpose:** Explain why Links-computer `:8766` failed and how to verify securely.

## Where the development server actually runs

| Item | Value |
| --- | --- |
| Host | Cursor Cloud Agent VM for run `bc-01a2426b-017a-721e-ac19-51a5d9f18be5` (hostname `cursor`) |
| Bind | `127.0.0.1:8766` only — **loopback, not LAN, not Links PC** |
| Source directory | `/agent/repos/Netgene/atdd/classic` |
| Startup command | `cd /agent/repos/Netgene/atdd/classic && python3 -m http.server 8766 --bind 127.0.0.1` |
| Branch | `cursor/atdd-stereo-diag-feasibility-8be5` |
| Why Links `:8766` failed | ChatGPT connected to the **owner’s Links computer**. This server is **not** on that machine. Loopback on Links cannot reach the Cloud Agent. |

## Secure independent verification (no public unauthenticated expose)

1. **Preferred for ChatGPT / owner (authenticated):** Confirm Cursor **Publish** for the classic UI as **private** (Cursor sign-in required). Do **not** choose public. This is a verification preview — **not** App Store, **not** a competing platform, and **not** a change to mike-ai-project-platform production. Coordinate before any platform deploy.
2. **Already executed by Cursor on the Cloud Agent:** Browser walkthrough + screenshots + video under `/opt/cursor/artifacts/verify_stereo_v2_*` (see status board).
3. **Owner local clone (optional):** Same startup command against this branch on any machine; keep `--bind 127.0.0.1`.
4. **Forbidden:** Binding `0.0.0.0` or opening an unauthenticated public tunnel for this check.

## Checklist keys (must be visible)

- `stereoToPhoneDtcStream=false`
- `stereoSourcedDtcsClaimed=0`
