// Hardware check: talks to the real keyboard through node-hid using the same
// ViaClient the page uses. Read-only, apart from re-sending the brightness the
// keyboard already has (a live, unsaved no-op) to prove the set path works.

import HID from 'node-hid';
import { readBackup, validateBackup } from '../js/backup.js';
import { ViaClient } from '../js/client.js';
import { keycodeLabel } from '../js/keycodes.js';
import { ENCODER, LAYOUT, keyIndex } from '../js/layout.js';

const VENDOR_ID = 0x36b0;
const PRODUCT_ID = 0x3068;

function nodeHidTransport() {
  const info = HID.devices(VENDOR_ID, PRODUCT_ID).find(
    (d) => d.usagePage === 0xff60 && d.usage === 0x61,
  );
  if (!info) throw new Error('Keyboard not found. Is it plugged in by cable?');
  const dev = new HID.HID(info.path);
  return {
    async send(bytes) {
      dev.write([0, ...bytes]); // Leading 0 is the report ID.
    },
    onReport(cb) {
      dev.on('data', (buf) => cb(new Uint8Array(buf)));
      dev.on('error', () => {});
    },
    async close() {
      dev.close();
    },
  };
}

const client = new ViaClient(nodeHidTransport());
try {
  const info = await client.getInfo();
  console.log('info    ', info);
  const lighting = await client.getLighting();
  console.log('lighting', lighting);
  const back = await client.setBrightness(lighting.brightness);
  if (back !== lighting.brightness) {
    throw new Error(`brightness round-trip mismatch: sent ${lighting.brightness}, got ${back}`);
  }
  console.log('brightness round-trip ok');

  // Keys, knob and macros: read only.
  const backup = JSON.parse(JSON.stringify(await readBackup(client, info)));
  const check = validateBackup(backup, info);
  if (!check.ok) throw new Error(`backup check failed: ${check.reason}`);
  console.log('knob    ', JSON.stringify(backup.encoders));
  const unnamed = backup.keymap.flat().filter((c) => keycodeLabel(c).short.startsWith('0x'));
  if (unnamed.length) console.log('keycodes without a name:', unnamed);
  const empty = [...LAYOUT, ENCODER].filter((k) => !backup.keymap[0][keyIndex(k.row, k.col)]);
  if (empty.length) console.log('keys that do nothing on layer 0:', empty);
  console.log('per-layer keycode sums', backup.keymap.map((l) => l.reduce((a, b) => a + b, 0)));
  console.log('backup read ok');
} finally {
  await client.close();
}
