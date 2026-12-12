import assert from "node:assert/strict";
import {
  REPAIR_SOL_2_GATT,
  VCI_CMD,
  bytesToHex,
  createVciFrameParser,
  describeVciFrame,
  encodeVciRequest,
  matchRepairSol2Gatt,
  repairSol2ProbeRequests,
} from "../web/js/repair-sol-2-vci.js";

{
  const req = encodeVciRequest(VCI_CMD.GET_USB_PRODUCT_ID);
  assert.deepEqual(Array.from(req), [0xad, 0xe7, 0x00, 0x94]);
  assert.equal(bytesToHex(req), "ad e7 00 94");
}

{
  const req = encodeVciRequest(VCI_CMD.REGISTER_NOTIFICATION_QFREE, [0x00, 0x01, 0x00, 0x00]);
  assert.deepEqual(Array.from(req), [0xad, 0xce, 0x04, 0x00, 0x01, 0x00, 0x00, 0x80]);
}

{
  // ACK for REGISTER_NOTIFICATION_QFREE (0xCE -> 0xCF): DD CF 02 00 C1 00 + checksum
  const payload = [0xc1, 0x00];
  const frameBody = [0xdd, 0xcf, 0x02, 0x00, ...payload];
  let sum = 0;
  for (const b of frameBody) sum = (sum + b) & 0xff;
  frameBody.push(sum);
  const parser = createVciFrameParser();
  const frames = parser.push(Uint8Array.from(frameBody));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].kind, "status");
  assert.equal(frames[0].responseId, 0xcf);
  assert.equal(frames[0].checksumOk, true);
  assert.match(describeVciFrame(frames[0]), /status id=0xcf/);
}

{
  const hit = matchRepairSol2Gatt([
    {
      uuid: REPAIR_SOL_2_GATT.service,
      characteristics: [
        { uuid: REPAIR_SOL_2_GATT.notify, properties: { notify: true } },
        { uuid: REPAIR_SOL_2_GATT.write, properties: { writeWithoutResponse: true } },
      ],
    },
  ]);
  assert.equal(hit.found, true);
  const miss = matchRepairSol2Gatt([
    {
      uuid: "0000180a-0000-1000-8000-00805f9b34fb",
      characteristics: [{ uuid: "00002a29-0000-1000-8000-00805f9b34fb", properties: { read: true } }],
    },
  ]);
  assert.equal(miss.found, false);
}

{
  const probes = repairSol2ProbeRequests();
  assert.equal(probes.length, 4);
  assert.equal(probes[0].name, "GET_USB_PRODUCT_ID");
  assert.equal(probes[3].name, "REGISTER_NOTIFICATION_QFREE");
}

console.log("repair-sol-2-vci tests passed");
