/* How-to and scanner hubs for classic ATDD.
   Educational content only — does not invent vehicle readings or OEM torque.
   Loaded as window.HOWTO_HUB_DATA. */
(function (root) {
  function article(id, title, summary, steps, links) {
    return {
      id: id,
      title: title,
      summary: summary,
      steps: steps || [],
      links: links || []
    };
  }

  root.HOWTO_HUB_DATA = {
    version: 1,
    title: "DUMMY DIAGNOSTICS how-to and scanner hubs",
    categories: [
      {
        id: "obd_basics",
        title: "OBD basics",
        blurb: "What the check-engine light means and how codes fit the Diagnose flow.",
        articles: [
          article(
            "mil-steady-vs-flash",
            "Steady light vs flashing light",
            "A steady MIL means store the codes and diagnose. A flashing MIL means a severe misfire that can damage the converter — reduce load and fix misfire first.",
            [
              "Steady (on solid): write down every code, then use Code lookup or Connect → Read codes.",
              "Flashing while driving: treat it as an active misfire. Ease off; do not keep flooring it.",
              "Use Listen / Look / Code on the Scan tab, then Diagnose. Repair steps land on Results.",
              "Clear codes only after the repair, with the Clear codes control — New scan does not clear the vehicle."
            ],
            [
              { kind: "tab", target: "scan", label: "Open Scan" },
              { kind: "code", target: "P0300", label: "Example: P0300" }
            ]
          ),
          article(
            "code-families",
            "P, C, B, and U families",
            "P = powertrain, C = chassis (often ABS), B = body, U = network/lost communication.",
            [
              "P0xxx codes are the common generic powertrain set DUMMY DIAGNOSTICS explains in depth.",
              "C0xxx wheel-speed and ABS codes need jack stands and harness checks — see ABS hub.",
              "U0xxx often start with a weak battery or a wet module connector, not a new computer.",
              "Unknown codes stay labeled unknown. DUMMY DIAGNOSTICS does not invent a fix for a code it does not know."
            ],
            [
              { kind: "tab", target: "symptoms", label: "Symptoms hub" },
              { kind: "code", target: "U0100", label: "Example: U0100" }
            ]
          )
        ]
      },
      {
        id: "scanners",
        title: "Scanners & adapters",
        blurb: "How DUMMY DIAGNOSTICS talks to a Bluetooth OBD-II reader.",
        articles: [
          article(
            "elm-ble-reader",
            "Any ELM327-style Bluetooth reader",
            "DUMMY DIAGNOSTICS speaks ELM327 AT commands over BLE UART. On FIXD hardware, Probe/Clear go beyond the FIXD app: J1850 VPW EBCM headers plus pinned CAN.",
            [
              "Plug the adapter into the OBD-II port (usually under the dash).",
              "On Scan, tap Connect next to Read codes (or Scan any BLE device for odd names).",
              "After connect, use Read codes for emissions. Probe ABS / EBCM then Clear for brake / ABS lights.",
              "DUMMY DIAGNOSTICS tries J1850 (ATTP2/ATSP2 + ATSH 6C28/29/40 F1 + 19…/14) and CAN (SP6/SP7 + ATSH241…). Brand-private protocols stay UNVERIFIED until field-proven."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "Bluetooth card" },
              { kind: "tab", target: "scan", label: "Open Scan" }
            ]
          ),
          article(
            "what-read-returns",
            "What Read codes returns",
            "A full read can include stored, pending, and permanent emissions codes, VIN when supported, and chassis codes when that module answers.",
            [
              "Stored (Mode 03), pending (07), and permanent (0A) are separate. Permanent codes may not clear until the monitor runs.",
              "If ABS/chassis answers the probe, those C-codes appear in the readout. Silent modules are not invented.",
              "After a successful read, use Diagnose and repair steps to open Results with DIY guidance.",
              "Live wheel speeds and OEM PIDs stay fail-closed unless the scaling is verified — raw only when unknown."
            ],
            [
              { kind: "scroll", target: "scanReadoutCard", label: "Scan readout" }
            ]
          ),
          article(
            "clear-vs-new-scan",
            "Clear codes vs New scan",
            "Clear sends Mode 04 (and module clears when modules answered). New scan only resets the app session and disconnects.",
            [
              "Clear codes asks for confirmation. Park, key on, engine off.",
              "Mode 04 plus clear-all to modules that answered may include ABS when it answered the last scan.",
              "OEM-locked or permanent faults can remain. Clearing does not fix a broken sensor.",
              "New scan clears on-screen case data and disconnects. It does not send 04 to the vehicle."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "Clear codes control" }
            ]
          ),
          article(
            "stabilitrak-traction-lamps",
            "StabiliTrak / Traction and lamps still on",
            "On the 2008 Sierra SLT, Clear ABS alone often leaves ABS / BRAKE / Stabilitrak / Traction Control Off lit until the EBCM finishes its power-down self-test.",
            [
              "Tap StabiliTrak / Traction on the scanner card.",
              "Turn Traction OFF uses the dash Stabilitrak / Traction button (no invented Mode AE Off write).",
              "Turn ON / Lamps still on walks key off → open/close driver door → wait 60s → drive above ~10 mph after a clear-accept (54).",
              "If Clear only returned NO DATA, Probe ABS / EBCM again or use a chassis-capable adapter. Red BRAKE alone can be fluid or parking brake. TPMS is separate."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "StabiliTrak / Traction" }
            ]
          ),
          article(
            "clear-dic-dash-before-repair",
            "Clear DIC / dash + ABS before the DIY repair is finished",
            "You can clear Driver Information Center messages, ABS / brake codes, and Stabilitrak / Traction Off lamps even when the DIY repair steps are not complete — then turn Stabilitrak / traction back on.",
            [
              "Connect the scanner. Tap Clear DIC / dash + ABS (one confirm).",
              "That clears BCM message-center / body codes, then ABS / EBCM. Repair complete is not required.",
              "When EBCM returns clear-accept (54), the StabiliTrak panel opens — tap Turn ON / re-enable and finish key off → door → 60s → drive above ~10 mph.",
              "Codes and lamps can return until the fault is fixed. Clearing restores aids for the next drive; it is not the repair. TPMS stays separate."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "Clear DIC / dash + ABS" }
            ]
          ),
          article(
            "tpms-relearn-sierra",
            "TPMS — Tire Pressure Sensor Relearn (2008 Sierra)",
            "Relearn matches existing sensors with the key fob or DIC. Programming brand-new sensors needs a TPMS tool — FIXD / ELM327 cannot write sensor IDs.",
            [
              "Tap TPMS — Tire Pressure Sensor Relearn on the scanner card. The tire map shows LF → RF → RR → LR.",
              "Key fob: ignition ON, engine off; hold LOCK + UNLOCK ~5s until two horn honks and TIRE LEARNING ACTIVE.",
              "Raise or lower each tire’s pressure until one chirp confirms that corner. After Left Rear, two honks end the learn.",
              "Confirm success in the app only after the horn sequence finishes. ABS clear does not fix TPMS."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "TPMS relearn" }
            ]
          ),
          article(
            "chassis-aid-resets",
            "Reset ABS / Traction / StabiliTrak (verified)",
            "These three buttons share the EBCM clear path but require clear-accept (54), re-probe chassis codes, and auto troubleshooting — they never claim success from Mode 04 alone.",
            [
              "Connect, then tap Reset ABS, Reset Traction, or Reset StabiliTrak.",
              "The app probes EBCM first, clears over J1850 + CAN, then re-checks codes.",
              "Success is logged only after clear-accept. Active C-codes / U0121 keep the result as a failure with repair steps.",
              "Finish key off → door → 60s → drive >10 mph so lamps can drop after a real clear."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "Chassis resets" }
            ]
          ),
          article(
            "adapter-reach-not-reflash",
            "Adapter reach — configure, teach, or swap (not reflash FIXD)",
            "We cannot reprogram FIXD firmware. Improve EBCM reach by runtime AT reconfigure (already built in), teaching the official FIXD ABS dialect from a capture, or using an OBDLink/STN adapter.",
            [
              "Tap Adapter reach (FIXD / chassis) on the scanner card for the exact paths for the connected profile.",
              "Runtime reconfigure is what Probe / Clear / Reset already do (ATSP2/6/7, ATSH/ATCRA, J1850 + CAN EBCM).",
              "To teach FIXD’s proprietary ABS path: capture the official FIXD app clearing ABS, then run fixd-capture/analyze-capture.mjs.",
              "OBDLink/STN firmware updates use the vendor STN updater on a computer — not inside this app. FIXD has no public bootloader."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "Adapter reach" }
            ]
          ),
          article(
            "fixd-abs-capture",
            "Capture FIXD app ABS traffic",
            "FIXD ABS clear for DUMMY DIAGNOSTICS needs a BLE capture of the official FIXD app talking ABS on your Sierra. Drop the export in atdd/fixd-capture/inbox/ and run the analyzer.",
            [
              "Install nRF Connect (or enable Android Bluetooth HCI snoop). Plug FIXD in; key on, engine off.",
              "Start capturing ATT for the FIXD device, then in the official FIXD app open ABS / clear the brake light.",
              "Export CSV (nRF) or Wireshark JSON. Copy into atdd/fixd-capture/inbox/.",
              "Run: node fixd-capture/analyze-capture.mjs fixd-capture/inbox/YOURFILE — then send the written profile so DUMMY DIAGNOSTICS can load the proprietary ABS writes."
            ],
            [
              { kind: "scroll", target: "bluetoothCard", label: "Scanner card" }
            ]
          )
        ]
      },
      {
        id: "abs_chassis",
        title: "ABS & chassis",
        blurb: "Wheel-speed, pump, and lost-ABS communication paths.",
        articles: [
          article(
            "wheel-speed-diy",
            "Wheel-speed sensor codes",
            "C0035 / C0040 / C0045 / C0050 and similar corner codes are usually a broken harness, a packed sensor tip, or a failing hub tone ring.",
            [
              "Support the corner on a jack stand. Do not crawl under a bumper jack.",
              "Inspect the small harness at the strut and hub. Cracked insulation is a common root cause.",
              "Unbolt the sensor, check the tip for chips or metal pack, replace if damaged, and snug the bolt — do not over-torque.",
              "A clunk or growl after a new sensor points to the hub/bearing. That is a bigger DIY or a shop hub."
            ],
            [
              { kind: "code", target: "C0035", label: "C0035 DIY" },
              { kind: "job", target: "hubs", label: "Hubs job" }
            ]
          ),
          article(
            "abs-module-quiet",
            "ABS module offline (U0121)",
            "Lost communication with ABS often starts with fuses, water in the connector, or a shorted wheel-speed wire — not a junkyard module.",
            [
              "Charge the battery and check ABS/ESC fuses.",
              "Unplug the ABS connector on the hydraulic unit; look for water or green pins.",
              "If a corner C-code is also present, repair that harness before condemning the module.",
              "A replacement ABS unit often needs programming. Prove power and a dry connector first."
            ],
            [
              { kind: "code", target: "U0121", label: "U0121 DIY" },
              { kind: "job", target: "brakes", label: "Brakes job" }
            ]
          )
        ]
      },
      {
        id: "diagnose_flow",
        title: "Diagnose flow",
        blurb: "Listen → Look → Code → Diagnose → Results, with jobs when needed.",
        articles: [
          article(
            "listen-look-code",
            "Listen, Look, Code",
            "Capture sound and a photo when you can, enter or read codes, then Diagnose once.",
            [
              "Listen: idle knock, tick, squeal, or grind for 10–20 seconds.",
              "Look: exhaust or belt area — capture a frame or upload a photo.",
              "Code: type a code, tap an example chip, or Connect → Read codes.",
              "Diagnose opens Results with causes, tests, and DIY steps. Browse how-to jobs only when you already know the job."
            ],
            [
              { kind: "tab", target: "scan", label: "Start on Scan" },
              { kind: "tab", target: "more", label: "More → jobs" }
            ]
          ),
          article(
            "symptoms-to-jobs",
            "Symptoms and driveway jobs",
            "The Symptoms tab is a cause/test hub. More → Browse how-to jobs holds full procedures like starter, brakes, and oil.",
            [
              "Search a symptom or pick a system on Symptoms.",
              "Related DTCs and jobs appear on the entry when cited.",
              "Open a job from More when the diagnosis points at a known procedure.",
              "All repair solutions is a reference index — day-to-day use still goes through Diagnose."
            ],
            [
              { kind: "tab", target: "symptoms", label: "Symptoms" },
              { kind: "scroll", target: "jobsCard", label: "How-to jobs" }
            ]
          )
        ]
      }
    ]
  };
})(typeof window !== "undefined" ? window : globalThis);
