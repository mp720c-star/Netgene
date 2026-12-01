# ATDD acceptance matrix (A1–A11)

Automated coverage lives in `tests/acceptance-matrix.test.mjs` (`npm run test:acceptance`).

## Status rule

- **PASS (automated):** synthetic / mocked fixture labeled `SYNTHETIC`.
- **HARDWARE:** every device × platform cell remains **NOT_TESTED** until a dated live log exists (adapter `ATI`/`STI`, vehicle `ATDP`, raw transcript, tester).

This suite does **not** claim any Bluetooth scanner or vehicle works with ATDD.

## Rows

| ID | Test | Automated fixture | Hardware |
| --- | --- | --- | --- |
| A1 | Pair / discover | Mock scan returns a labeled SYNTHETIC device | NOT_TESTED |
| A2 | Connect transport | Session reaches `connected` | NOT_TESTED |
| A3 | `ATZ` + `ATI` | Probe logs ELM327 id and `>` | NOT_TESTED |
| A4 | `ATSP0` + `ATDP` | Probe logs protocol name | NOT_TESTED |
| A5 | `0100` | Bitmap `41 00 …` in transcript | NOT_TESTED |
| A6 | `03` / `07` / `0A` | Parsed P0301 / P0420 | NOT_TESTED |
| A7 | `0902` VIN | 17-char VIN decode | NOT_TESTED |
| A8 | `04` clear gated | Not in probe; UI confirmation dialog required | NOT_TESTED |
| A9 | Timeout | `Scanner timeout`; empty report has no codes | NOT_TESTED |
| A10 | Reconnect | Second probe re-sends init | NOT_TESTED |
| A11 | `010C` / `010D` / `0105` | Plausible SYNTHETIC RPM / speed / coolant | NOT_TESTED |

## Probe sequence

`ELM_PROBE_SEQUENCE` includes identity and protocol logging for A3/A4:

`ATZ, ATI, ATE0, ATL0, ATS0, ATH0, ATSP0, ATDP, 0100`

## Field note — FIXD × 2008 GMC Sierra ABS (live paste)

Dated live transcript (pasted into ATDD agent session, 2026-11-30): FIXD-named ELM327 v1.5 on a 2008 GMC Sierra SLT.

| Observation | Result |
| --- | --- |
| Emissions `03`/`07`/`0101` | Answered (empty codes, MIL off) |
| Every `ATSH` / `ATCRA` / flow-control setup | **OK** (including `241`, `24C`, `740`, `7B0`, `18DA28F1`) — no `?` |
| ABS/EBCM bus after those headers | **NO DATA** for `03`/`07`/`0A`/`1902FF` |
| Protocol pin in that session | `ATSP0` only (no `ATSP2` / `ATSP6` / `ATSP7` in that paste) |

So FIXD accepts non-emissions headers at the adapter; HS-GMLAN EBCM still did not answer under that CAN probe. ATDD now tries **J1850 VPW + pinned CAN** beyond that paste. A1–A11 hardware cells stay **NOT_TESTED** until a formal dated log is filed with `ATI`/`ATDP` and tester name.

## Related draft

Google Drive: `ATDD_Scanner_Protocol_Inventory_and_Acceptance_Matrix_GROK_20261117.md`
