#!/usr/bin/env node
/**
 * Analyze a FIXD official-app BLE capture and write a proprietary profile stub.
 *
 * Usage:
 *   node fixd-capture/analyze-capture.mjs path/to/capture.jsonl
 *   node fixd-capture/analyze-capture.mjs path/to/nrf.csv --out fixd-capture/profiles/from-capture.json
 *
 * Capture while the official FIXD app reads ABS / clears brake lights, then drop
 * the export into fixd-capture/inbox/ and run this tool.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCaptureFile, parseCaptureText } from "./parse-capture.js";
import { analyzeFixdCapture, buildProprietaryProfileStub } from "./decode-payloads.js";

const here = path.dirname(fileURLToPath(import.meta.url));

function printCaptureHelp() {
  console.log(`FIXD ABS capture → ATDD decode
===============================
1. Phone: install nRF Connect (or enable Bluetooth HCI snoop on Android).
2. Plug FIXD into the Sierra. Key on, engine off.
3. Start capturing ATT traffic for the FIXD device.
4. In the official FIXD app, run the flow that reads ABS / clears the brake light.
5. Stop capture. Export:
   - nRF Connect: CSV of the session, or
   - Wireshark: File → Export Packet Dissections → JSON (BT ATT), or
   - Hand-built JSONL lines: {"dir":"write","hex":"41545A0D","uuid":"..."}
6. Copy the file into:
   ${path.join(here, "inbox")}
7. Run:
   node fixd-capture/analyze-capture.mjs fixd-capture/inbox/YOURFILE

The tool writes a profile stub under fixd-capture/profiles/ for
web/js/fixd-proprietary-transport.js to load once ABS writes are present.
`);
}

function parseArgs(argv) {
  const args = { file: null, out: null, help: false, hint: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--hint") args.hint = argv[++i];
    else if (!a.startsWith("-") && !args.file) args.file = a;
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.file) {
    printCaptureHelp();
    if (!args.file) process.exit(args.help ? 0 : 1);
  }

  const filePath = path.resolve(args.file);
  if (!fs.existsSync(filePath)) {
    console.error("Capture file not found:", filePath);
    process.exit(2);
  }

  const packets = parseCaptureFile(filePath, fs, args.hint);
  const analysis = analyzeFixdCapture(packets);
  const stub = buildProprietaryProfileStub(analysis);

  const outPath = path.resolve(
    args.out ||
      path.join(here, "profiles", path.basename(filePath).replace(/\.[^.]+$/, "") + ".profile.json")
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        sourceFile: filePath,
        summary: analysis.summary,
        profile: stub,
        samplePackets: analysis.packets.slice(0, 40).map((p) => ({
          direction: p.direction,
          hex: p.hex,
          uuid: p.uuid,
          decodeKey: p.decodeKey,
          decodedAscii: String(p.decodedAscii || "").slice(0, 120),
          commands: p.commands,
        })),
      },
      null,
      2
    )
  );

  console.log(JSON.stringify({ ok: true, summary: analysis.summary, profile: stub, outPath }, null, 2));
  if (!stub.absWrites?.length) {
    console.error(
      "\nNo ABS-related writes decoded yet. Re-capture while FIXD app is on the ABS / brake-light screen."
    );
    process.exitCode = 3;
  }
}

main();
