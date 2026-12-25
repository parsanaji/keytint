import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoTransport } from '../js/demo-transport.js';
import { ViaClient } from '../js/client.js';
import { ViaUnhandledError, packet } from '../js/via.js';

/** Sum of the keycodes on each layer of the real keyboard (read 2026-12-25). */
const FACTORY_SUMS = [57078, 56792, 665687, 639764];

test('demo keyboard answers like the real one', async () => {
  const c = new ViaClient(createDemoTransport());
  assert.deepEqual(await c.getInfo(), {
    protocol: 12,
    layers: 4,
    macroCount: 16,
    macroBufferSize: 322,
  });
  assert.deepEqual(await c.getLighting(), {
    brightness: 255,
    effect: 15,
    speed: 127,
    hue: 182,
    sat: 255,
  });
});

test('demo keyboard keeps what is set and clamps the effect', async () => {
  const c = new ViaClient(createDemoTransport());
  assert.equal(await c.setBrightness(40), 40);
  assert.deepEqual(await c.setColor(10, 20), { hue: 10, sat: 20 });
  assert.equal(await c.setEffect(200), 44);
  assert.equal(await c.setEffect(0), 0);
  await c.saveLighting();
});

test('demo keyboard refuses what the real one refuses', async () => {
  const c = new ViaClient(createDemoTransport());
  await assert.rejects(c.request(packet(0x08, 1, 1)), ViaUnhandledError);
});

test('demo keyboard holds the factory keymap', async () => {
  const c = new ViaClient(createDemoTransport());
  const keymap = await c.readKeymap(4);
  assert.equal(keymap.length, 4);
  assert.equal(keymap[0][0], 0x7c16); // Esc
  assert.equal(keymap[0][1 * 16 + 14], 0x00a8); // knob press: mute
  assert.equal(keymap[0][5 * 16 + 10], 0x5222); // Fn
  assert.equal(keymap[1][5 * 16 + 10], 0x5223); // Fn on the Mac layer
  assert.equal(keymap[1][2 * 16 + 14], 0x004c); // Delete on the Mac layer
  assert.equal(keymap[2][1 * 16 + 13], 0x7e0a);
  assert.equal(keymap[2][5 * 16 + 15], 0x7823);
  assert.equal(keymap[3][1 * 16 + 3], 0x1329);
  assert.equal(keymap[3][5 * 16 + 9], 0x00e7);
  // Filled positions per layer, as counted on the real keyboard.
  assert.deepEqual(
    keymap.map((layer) => layer.filter((code) => code !== 0).length),
    [71, 71, 70, 70],
  );
  // Sum of all keycodes per layer, as computed from the real keyboard's dump.
  assert.deepEqual(
    keymap.map((layer) => layer.reduce((sum, code) => sum + code, 0)),
    FACTORY_SUMS,
  );
});

test('demo keyboard remembers key and knob changes', async () => {
  const c = new ViaClient(createDemoTransport());
  assert.equal(await c.setKey(0, 3, 0, 0x29), 0x29);
  assert.equal((await c.readKeymap(4))[0][3 * 16], 0x29);
  assert.deepEqual(await c.getEncoder(0), { ccw: 0xaa, cw: 0xa9 });
  assert.deepEqual(await c.getEncoder(1), { ccw: 0xaa, cw: 0xa9 });
  assert.deepEqual(await c.getEncoder(2), { ccw: 0x7826, cw: 0x7825 });
  assert.deepEqual(await c.getEncoder(3), { ccw: 0x782a, cw: 0x7829 });
  assert.equal(await c.setEncoder(2, false, 0x50), 0x50);
  assert.deepEqual(await c.getEncoder(2), { ccw: 0x50, cw: 0x7825 });
});

test('demo keyboard has an empty macro buffer', async () => {
  const c = new ViaClient(createDemoTransport());
  const buf = await c.readMacroBuffer(322);
  assert.equal(buf.length, 322);
  assert.ok(buf.every((b) => b === 0));
});

test('demo keyboard keeps saved macros', async () => {
  const c = new ViaClient(createDemoTransport());
  const info = await c.getInfo();
  await c.writeMacros([[], [{ type: 'text', text: 'hello' }]], info);
  const buf = await c.readMacroBuffer(322);
  assert.deepEqual([...buf.slice(0, 7)], [0, 0x68, 0x65, 0x6c, 0x6c, 0x6f, 0]);
});

test('demo keyboard stops answering after close', async () => {
  const t = createDemoTransport();
  const c = new ViaClient(t, { timeoutMs: 20 });
  await c.close();
  await assert.rejects(c.getInfo(), /timed out/);
});
