import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRestore,
  backupFileName,
  buildBackup,
  diffEncoders,
  diffKeymap,
  hasUnsafeKeys,
  macroRestoreBytes,
  readBackup,
  restoreLighting,
  sameLighting,
  validateBackup,
} from '../js/backup.js';
import { ViaClient } from '../js/client.js';
import { createDemoTransport } from '../js/demo-transport.js';

const info = { protocol: 12, layers: 4, macroCount: 16, macroBufferSize: 322 };
const lighting = { brightness: 255, effect: 15, speed: 127, hue: 182, sat: 255 };

function sample() {
  return buildBackup(
    {
      info,
      keymap: Array.from({ length: 4 }, () => new Array(96).fill(0x04)),
      encoders: Array.from({ length: 4 }, () => ({ ccw: 0xaa, cw: 0xa9 })),
      macroBuffer: new Uint8Array(322),
      lighting,
    },
    new Date('2026-12-25T09:05:00Z'),
  );
}

/** A backup after a trip through a file. */
const fromFile = (backup) => JSON.parse(JSON.stringify(backup));

test('buildBackup records what is needed to put the keyboard back', () => {
  const b = sample();
  assert.equal(b.format, 'gmk67-backup');
  assert.equal(b.version, 1);
  assert.equal(b.createdAt, '2026-12-25T09:05:00.000Z');
  assert.equal(b.vendorId, 0x36b0);
  assert.equal(b.productId, 0x3068);
  assert.equal(b.protocol, 12);
  assert.deepEqual([b.layers, b.rows, b.cols], [4, 6, 16]);
  assert.equal(b.keymap.length, 4);
  assert.equal(b.keymap[0].length, 96);
  assert.deepEqual(b.encoders[0], { ccw: 0xaa, cw: 0xa9 });
  assert.ok(Array.isArray(b.macroBuffer));
  assert.equal(b.macroBuffer.length, 322);
  assert.deepEqual(b.lighting, lighting);
});

test('a backup survives a trip through a file', () => {
  assert.deepEqual(validateBackup(fromFile(sample()), info), { ok: true });
});

test('a backup without lighting is still valid', () => {
  const b = fromFile(sample());
  b.lighting = null;
  assert.deepEqual(validateBackup(b, info), { ok: true });
});

test('validateBackup refuses files that are not a backup of this keyboard', () => {
  const broken = (change) => {
    const b = fromFile(sample());
    change(b);
    return validateBackup(b, info);
  };
  const cases = {
    'not an object': validateBackup('hello', info),
    null: validateBackup(null, info),
    array: validateBackup([], info),
    'wrong format': broken((b) => (b.format = 'something-else')),
    'newer version': broken((b) => (b.version = 2)),
    'other product': broken((b) => (b.productId = 0x1234)),
    'other vendor': broken((b) => (b.vendorId = 0x1234)),
    'layer count': broken((b) => (b.layers = 3)),
    'missing layer': broken((b) => b.keymap.pop()),
    '95 keys': broken((b) => b.keymap[2].pop()),
    'keycode 70000': broken((b) => (b.keymap[1][5] = 70000)),
    'keycode text': broken((b) => (b.keymap[1][5] = '4')),
    'keycode fraction': broken((b) => (b.keymap[1][5] = 4.5)),
    'no keymap': broken((b) => delete b.keymap),
    'knob missing': broken((b) => b.encoders.pop()),
    'knob keycode': broken((b) => (b.encoders[0].cw = -1)),
    '400 macro bytes': broken((b) => (b.macroBuffer = new Array(400).fill(0))),
    'macro byte 256': broken((b) => (b.macroBuffer[3] = 256)),
    'lighting value': broken((b) => (b.lighting.hue = 300)),
  };
  for (const [name, result] of Object.entries(cases)) {
    assert.equal(result.ok, false, name);
    assert.equal(typeof result.reason, 'string', name);
    assert.ok(result.reason.length > 10, name);
  }
  assert.match(cases['other product'].reason, /different keyboard/i);
  assert.match(cases['95 keys'].reason, /damaged/i);
});

test('diffKeymap returns only the keys that differ', () => {
  const current = sample().keymap;
  const target = fromFile(sample()).keymap;
  assert.deepEqual(diffKeymap(current, target), []);
  target[1][2 * 16 + 14] = 0x4c;
  target[3][0] = 0x35;
  assert.deepEqual(diffKeymap(current, target), [
    { layer: 1, row: 2, col: 14, keycode: 0x4c },
    { layer: 3, row: 0, col: 0, keycode: 0x35 },
  ]);
});

test('diffEncoders returns only the knob directions that differ', () => {
  const current = sample().encoders;
  const target = fromFile(sample()).encoders;
  target[2].cw = 0x4f;
  target[0].ccw = 0x50;
  assert.deepEqual(diffEncoders(current, target), [
    { layer: 0, clockwise: false, keycode: 0x50 },
    { layer: 2, clockwise: true, keycode: 0x4f },
  ]);
});

test('backupFileName uses the local date and time', () => {
  assert.equal(backupFileName(new Date(2026, 11, 25, 9, 5)), 'gmk67-backup-2026-12-25-0905.json');
});

test('readBackup reads everything from the keyboard', async () => {
  const c = new ViaClient(createDemoTransport());
  const b = await readBackup(c, await c.getInfo(), new Date('2026-12-25T09:05:00Z'));
  assert.deepEqual(validateBackup(fromFile(b), info), { ok: true });
  assert.equal(b.keymap[0][0], 0x7c16);
  assert.equal(b.keymap[0][5 * 16 + 10], 0x5222);
  assert.deepEqual(b.encoders[0], { ccw: 0xaa, cw: 0xa9 });
  assert.equal(b.macroBuffer.length, 322);
  assert.deepEqual(b.lighting, lighting);
});

test('applyRestore writes only the differences and they stick', async () => {
  const c = new ViaClient(createDemoTransport());
  const original = await readBackup(c, info, new Date());
  await c.setKey(0, 3, 0, 0x29); // Caps Lock becomes Esc
  await c.setKey(2, 1, 1, 0x04);
  await c.setEncoder(0, true, 0x4f);

  const now = await readBackup(c, info, new Date());
  const changes = {
    keys: diffKeymap(now.keymap, original.keymap),
    knob: diffEncoders(now.encoders, original.encoders),
  };
  assert.equal(changes.keys.length, 2);
  assert.equal(changes.knob.length, 1);

  assert.equal(await applyRestore(c, changes), 3);
  const after = await readBackup(c, info, new Date());
  assert.deepEqual(after.keymap, original.keymap);
  assert.deepEqual(after.encoders, original.encoders);
});

test('applyRestore stops when the keyboard does not keep a key', async () => {
  // A keyboard that answers every set but always reports the old key.
  let cb = () => {};
  const stubborn = {
    async send(req) {
      const out = new Uint8Array(32);
      out.set(req.slice(0, 4));
      out[5] = 0x04;
      queueMicrotask(() => cb(out));
    },
    onReport(fn) {
      cb = fn;
    },
    async close() {},
  };
  const c = new ViaClient(stubborn);
  await assert.rejects(
    applyRestore(c, { keys: [{ layer: 0, row: 0, col: 0, keycode: 0x29 }], knob: [] }),
    /did not keep/i,
  );
});

test('restoreLighting applies the backup lighting and stores it', async () => {
  const t = createDemoTransport();
  const sent = [];
  const c = new ViaClient({ ...t, send: (b) => (sent.push([...b]), t.send(b)) });
  await c.setColor(1, 2);
  await c.setEffect(3);
  await restoreLighting(c, lighting);
  assert.deepEqual(await c.getLighting(), lighting);
  assert.ok(sent.some((b) => b[0] === 0x09 && b[1] === 3), 'save command sent');
});

test('sameLighting compares every value', () => {
  assert.equal(sameLighting(lighting, { ...lighting }), true);
  assert.equal(sameLighting(lighting, { ...lighting, hue: 1 }), false);
  assert.equal(sameLighting(lighting, null), false);
});

test('macroRestoreBytes is null when the macros already match', () => {
  const now = new Uint8Array(322);
  assert.equal(macroRestoreBytes(now, new Array(322).fill(0)), null);
  assert.equal(macroRestoreBytes(now, []), null);
});

test('macroRestoreBytes fills the buffer and always ends with a zero', () => {
  const now = new Uint8Array(322);
  const short = macroRestoreBytes(now, [0x68, 0]);
  assert.equal(short.length, 322);
  assert.deepEqual([...short.slice(0, 3)], [0x68, 0, 0]);
  // A backup made after an interrupted save has its "off" mark set.
  const cut = new Array(322).fill(0);
  cut[0] = 0x68;
  cut[321] = 0xff;
  assert.equal(macroRestoreBytes(now, cut)[321], 0);
  // A keyboard left switched off by an interrupted save gets switched on again.
  const off = new Uint8Array(322);
  off[321] = 0xff;
  assert.equal(macroRestoreBytes(off, new Array(322).fill(0))[321], 0);
});

test('macros survive a backup and restore', async () => {
  const c = new ViaClient(createDemoTransport());
  await c.writeMacros([[{ type: 'text', text: 'hi' }]], info);
  const saved = fromFile(await readBackup(c, info, new Date()));
  await c.writeMacros([], info);
  const now = await readBackup(c, info, new Date());
  await c.writeMacroBuffer(macroRestoreBytes(now.macroBuffer, saved.macroBuffer));
  assert.deepEqual((await readBackup(c, info, new Date())).macroBuffer, saved.macroBuffer);
});

test('hasUnsafeKeys finds restart, erase and bootloader keys in a restore', () => {
  const key = (keycode) => ({ keys: [{ layer: 0, row: 0, col: 0, keycode }], knob: [] });
  for (const code of [0x7c00, 0x7c01, 0x7c02, 0x7c03, 0x7c04]) {
    assert.equal(hasUnsafeKeys(key(code)), true, code.toString(16));
  }
  assert.equal(hasUnsafeKeys({ keys: [], knob: [{ layer: 0, clockwise: true, keycode: 0x7c03 }] }), true);
  for (const code of [0x04, 0x7c16, 0x5222, 0x7700, 0x7e0a]) {
    assert.equal(hasUnsafeKeys(key(code)), false, code.toString(16));
  }
  assert.equal(hasUnsafeKeys({ keys: [], knob: [] }), false);
});
