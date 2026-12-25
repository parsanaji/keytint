import test from 'node:test';
import assert from 'node:assert/strict';
import {
  packet,
  checkResponse,
  ViaUnhandledError,
  parseProtocolVersion,
  parseLayerCount,
  parseMacroCount,
  parseMacroBufferSize,
  parseLighting,
  lightingGet,
  lightingSet,
  lightingSave,
  RGB,
  REPORT_SIZE,
  MAX_BUFFER_CHUNK,
  keycodeGet,
  keycodeSet,
  keymapBufferGet,
  macroBufferGet,
  macroBufferSet,
  encoderGet,
  encoderSet,
  parseKeycode,
  parseBuffer,
} from '../js/via.js';
import { hex, head } from './helpers.js';

test('packet pads to 32 bytes', () => {
  const p = packet(0x08, 3, 1);
  assert.equal(REPORT_SIZE, 32);
  assert.equal(p.length, 32);
  assert.deepEqual([...p.slice(0, 4)], [0x08, 3, 1, 0]);
});

test('packet rejects oversize and non-bytes', () => {
  assert.throws(() => packet(...new Array(33).fill(0)), RangeError);
  assert.throws(() => packet(256), RangeError);
  assert.throws(() => packet(-1), RangeError);
  assert.throws(() => packet(1.5), RangeError);
});

test('parses device answers', () => {
  assert.equal(parseProtocolVersion(hex('01000c')), 12);
  assert.equal(parseLayerCount(hex('1104')), 4);
  assert.equal(parseMacroCount(hex('0c10')), 16);
  assert.equal(parseMacroBufferSize(hex('0d0142')), 322);
  assert.deepEqual([...parseLighting(hex('080304b6ff')).slice(0, 2)], [0xb6, 0xff]);
});

test('lighting packets', () => {
  assert.deepEqual([...lightingGet(RGB.COLOR).slice(0, 3)], [0x08, 3, 4]);
  assert.deepEqual([...lightingSet(RGB.COLOR, 0xb6, 0xff).slice(0, 5)], [0x07, 3, 4, 0xb6, 0xff]);
  assert.deepEqual([...lightingSave().slice(0, 2)], [0x09, 3]);
});

test('checkResponse returns a matching reply', () => {
  const res = hex('080301ff');
  assert.equal(checkResponse(packet(0x08, 3, 1), res), res);
});

test('checkResponse flags unhandled and mismatched', () => {
  assert.throws(() => checkResponse(packet(0x08, 1, 1), hex('ff0101')), ViaUnhandledError);
  assert.throws(() => checkResponse(packet(0x08, 3, 1), hex('0c10')), /unexpected/i);
});

test('no destructive builders exported', async () => {
  const mod = await import('../js/via.js');
  for (const v of [0x06, 0x0a, 0x0b, 0x10]) {
    assert.ok(!Object.values(mod.CMD).includes(v), `CMD must not include 0x${v.toString(16)}`);
  }
});

// Keymap and knob (values read from the real keyboard).

test('keycode packets', () => {
  assert.equal(head(keycodeGet(1, 2, 14), 4), '0401020e');
  assert.equal(head(keycodeSet(1, 2, 14, 0x4c), 6), '0501020e004c');
  assert.equal(head(keycodeSet(0, 5, 10, 0x5222), 6), '0500050a5222');
  assert.throws(() => keycodeSet(0, 0, 0, 0x10000), RangeError);
  assert.throws(() => keycodeSet(0, 0, 0, -1), RangeError);
  assert.throws(() => keycodeSet(0, 0, 0, 1.5), RangeError);
});

test('keymap buffer packets carry at most 28 bytes', () => {
  assert.equal(head(keymapBufferGet(0, 28), 4), '1200001c');
  assert.equal(head(keymapBufferGet(756, 12), 4), '1202f40c');
  assert.equal(MAX_BUFFER_CHUNK, 28);
  assert.throws(() => keymapBufferGet(0, 29), RangeError);
  assert.throws(() => keymapBufferGet(0, 0), RangeError);
});

test('macro buffer read packet', () => {
  assert.equal(head(macroBufferGet(308, 14), 4), '0e01340e');
  assert.throws(() => macroBufferGet(0, 29), RangeError);
});

test('knob packets', () => {
  assert.equal(head(encoderGet(0, 0, false), 4), '14000000');
  assert.equal(head(encoderGet(2, 0, true), 4), '14020001');
  assert.equal(head(encoderSet(0, 0, true, 0xa9), 6), '1500000100a9');
  assert.throws(() => encoderSet(0, 0, true, 70000), RangeError);
});

test('parses keymap and knob answers', () => {
  const buf = parseBuffer(hex('1200001c7c160000'));
  assert.equal(buf.length, 28);
  assert.equal((buf[0] << 8) | buf[1], 0x7c16);
  assert.equal(parseBuffer(hex('1202f40c0102')).length, 12);
  assert.equal(parseKeycode(hex('0401020e004c')), 0x4c);
  assert.equal(parseKeycode(hex('1400000000aa')), 0xaa);
  assert.equal(parseKeycode(hex('1400000100a9')), 0xa9);
});

test('macro buffer write packet', () => {
  assert.equal(head(macroBufferSet(308, [0x68, 0x69, 0]), 7), '0f013403686900');
  assert.equal(macroBufferSet(0, new Uint8Array(28).fill(7))[31], 7);
  assert.throws(() => macroBufferSet(0, new Uint8Array(29)), RangeError);
  assert.throws(() => macroBufferSet(0, []), RangeError);
});
