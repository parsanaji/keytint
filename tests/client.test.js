import test from 'node:test';
import assert from 'node:assert/strict';
import { ViaClient } from '../js/client.js';
import { packet, ViaUnhandledError } from '../js/via.js';
import { fakeTransport, head, tick } from './helpers.js';

test('request resolves with the reply', async () => {
  const t = fakeTransport(['1104']);
  const c = new ViaClient(t);
  const res = await c.request(packet(0x11));
  assert.equal(head(res, 2), '1104');
});

test('request times out when nothing replies', async () => {
  const c = new ViaClient(fakeTransport(), { timeoutMs: 20 });
  await assert.rejects(c.request(packet(0x11)), /timed out/);
});

test('requests are sent one at a time', async () => {
  const t = fakeTransport();
  const c = new ViaClient(t, { timeoutMs: 500 });
  const a = c.request(packet(0x11));
  const b = c.request(packet(0x0c));
  await tick();
  assert.equal(t.sent.length, 1);
  t.reply('1104');
  await a;
  await tick();
  assert.equal(t.sent.length, 2);
  t.reply('0c10');
  assert.equal(head(await b, 2), '0c10');
});

test('a timed-out request does not block the next one', async () => {
  const t = fakeTransport();
  const c = new ViaClient(t, { timeoutMs: 20 });
  await assert.rejects(c.request(packet(0x11)), /timed out/);
  const next = c.request(packet(0x0c));
  await tick();
  t.reply('0c10');
  assert.equal(head(await next, 2), '0c10');
});

test('a send failure rejects the request and frees the queue', async () => {
  const t = fakeTransport(['0c10']);
  const realSend = t.send;
  let fail = true;
  t.send = async (b) => {
    if (fail) {
      fail = false;
      throw new Error('device gone');
    }
    return realSend(b);
  };
  const c = new ViaClient(t, { timeoutMs: 50 });
  await assert.rejects(c.request(packet(0x11)), /device gone/);
  assert.equal(head(await c.request(packet(0x0c)), 2), '0c10');
});

test('getInfo reads protocol, layers and macro limits', async () => {
  const c = new ViaClient(fakeTransport(['01000c', '1104', '0c10', '0d0142']));
  assert.deepEqual(await c.getInfo(), {
    protocol: 12,
    layers: 4,
    macroCount: 16,
    macroBufferSize: 322,
  });
});

test('getLighting reads all four values', async () => {
  const c = new ViaClient(fakeTransport(['080301ff', '0803020f', '0803037f', '080304b6ff']));
  assert.deepEqual(await c.getLighting(), {
    brightness: 255,
    effect: 15,
    speed: 127,
    hue: 182,
    sat: 255,
  });
});

test('setEffect returns the value the keyboard reports back', async () => {
  const t = fakeTransport(['070302c8', '0803022c']);
  const c = new ViaClient(t);
  assert.equal(await c.setEffect(200), 44);
  assert.equal(head(t.sent[0], 4), '070302c8');
  assert.equal(head(t.sent[1], 3), '080302');
});

test('setColor sends hue and saturation and returns the read-back', async () => {
  const t = fakeTransport(['07030428ff', '08030428ff']);
  const c = new ViaClient(t);
  assert.deepEqual(await c.setColor(40, 255), { hue: 40, sat: 255 });
  assert.equal(head(t.sent[0], 5), '07030428ff');
});

test('setters clamp to a byte', async () => {
  const t = fakeTransport(['070301ff', '080301ff']);
  const c = new ViaClient(t);
  await c.setBrightness(999);
  assert.equal(head(t.sent[0], 4), '070301ff');
});

test('saveLighting sends the save command for the lighting channel', async () => {
  const t = fakeTransport(['0903']);
  const c = new ViaClient(t);
  await c.saveLighting();
  assert.equal(head(t.sent[0], 2), '0903');
});

test('an unhandled reply rejects with ViaUnhandledError', async () => {
  const c = new ViaClient(fakeTransport(['ff0301']));
  await assert.rejects(c.getLighting(), ViaUnhandledError);
});

test('a reply for a different lighting value is rejected', async () => {
  const c = new ViaClient(fakeTransport(['0803027f']));
  await assert.rejects(c.getLightingValue(1), /unexpected/i);
});

test('close closes the transport', async () => {
  const t = fakeTransport();
  await new ViaClient(t).close();
  assert.equal(t.closed, true);
});

// Keymap and knob.

/** Fake keyboard holding a keymap, answering the keymap and knob commands. */
function keymapTransport({ layers = 4, rows = 6, cols = 16 } = {}) {
  const bytes = new Uint8Array(layers * rows * cols * 2);
  bytes[0] = 0x7c;
  bytes[1] = 0x16;
  // Last key of the last layer, to prove the final short chunk is read.
  bytes[bytes.length - 2] = 0x12;
  bytes[bytes.length - 1] = 0x34;
  const knob = new Map();
  let cb = () => {};
  const t = {
    sent: [],
    bytes,
    async send(req) {
      t.sent.push(req);
      const out = new Uint8Array(32);
      out.set(req.slice(0, 4));
      const at = (req[1] * rows * cols + req[2] * cols + req[3]) * 2;
      if (req[0] === 0x12) {
        const off = (req[1] << 8) | req[2];
        out.set(bytes.slice(off, off + req[3]), 4);
      } else if (req[0] === 0x05) {
        bytes[at] = req[4];
        bytes[at + 1] = req[5];
        out.set(req.slice(4, 6), 4);
      } else if (req[0] === 0x04) {
        out.set(bytes.slice(at, at + 2), 4);
      } else if (req[0] === 0x15) {
        knob.set(`${req[1]}:${req[3]}`, [req[4], req[5]]);
        out.set(req.slice(4, 6), 4);
      } else if (req[0] === 0x14) {
        out.set(knob.get(`${req[1]}:${req[3]}`) ?? [0, req[3] ? 0xa9 : 0xaa], 4);
      } else {
        out[0] = 0xff;
      }
      queueMicrotask(() => cb(out));
    },
    onReport(fn) {
      cb = fn;
    },
    async close() {},
  };
  return t;
}

test('readKeymap reads 768 bytes in 28-byte pieces', async () => {
  const t = keymapTransport();
  const keymap = await new ViaClient(t).readKeymap(4);
  assert.equal(t.sent.length, 28);
  assert.equal(head(t.sent[0], 4), '1200001c');
  assert.equal(head(t.sent[1], 4), '12001c1c');
  assert.equal(head(t.sent[27], 4), '1202f40c');
  assert.equal(keymap.length, 4);
  assert.ok(keymap.every((layer) => layer.length === 96));
  assert.equal(keymap[0][0], 0x7c16);
  assert.equal(keymap[3][95], 0x1234);
});

test('readKeymap rejects a reply for another part of the keymap', async () => {
  const c = new ViaClient(fakeTransport(['12001c1c']));
  await assert.rejects(c.readKeymap(4), /unexpected/i);
});

test('setKey stores the key and returns what the keyboard reads back', async () => {
  const t = keymapTransport();
  const c = new ViaClient(t);
  assert.equal(await c.setKey(1, 2, 14, 0x4c), 0x4c);
  assert.equal(head(t.sent[0], 6), '0501020e004c');
  assert.equal(head(t.sent[1], 4), '0401020e');
  assert.equal((await c.readKeymap(4))[1][2 * 16 + 14], 0x4c);
});

test('setKey reports the keyboard value when the keyboard keeps another', async () => {
  const c = new ViaClient(fakeTransport(['0500000000e0', '040000007c16']));
  assert.equal(await c.setKey(0, 0, 0, 0xe0), 0x7c16);
});

test('getKey rejects a reply for a different key', async () => {
  const c = new ViaClient(fakeTransport(['040000010004']));
  await assert.rejects(c.getKey(0, 0, 0), /unexpected/i);
});

test('getEncoder reads both turn directions', async () => {
  const t = fakeTransport(['1400000000aa', '1400000100a9']);
  const c = new ViaClient(t);
  assert.deepEqual(await c.getEncoder(0), { ccw: 0xaa, cw: 0xa9 });
  assert.equal(head(t.sent[0], 4), '14000000');
  assert.equal(head(t.sent[1], 4), '14000001');
});

test('setEncoder stores one direction and returns the read-back', async () => {
  const t = keymapTransport();
  const c = new ViaClient(t);
  assert.equal(await c.setEncoder(2, true, 0x4f), 0x4f);
  assert.equal(head(t.sent[0], 6), '15020001004f');
  assert.deepEqual(await c.getEncoder(2), { ccw: 0xaa, cw: 0x4f });
});

test('readMacroBuffer reads the whole buffer in pieces', async () => {
  const sent = [];
  let cb = () => {};
  const t = {
    async send(req) {
      sent.push(req);
      const out = new Uint8Array(32);
      out.set(req.slice(0, 4));
      const off = (req[1] << 8) | req[2];
      for (let i = 0; i < req[3]; i++) out[4 + i] = (off + i) % 251;
      queueMicrotask(() => cb(out));
    },
    onReport(fn) {
      cb = fn;
    },
    async close() {},
  };
  const buf = await new ViaClient(t).readMacroBuffer(322);
  assert.equal(buf.length, 322);
  assert.equal(sent.length, 12);
  assert.equal(head(sent[11], 4), '0e01340e');
  assert.ok(buf.every((b, i) => b === i % 251));
});

// Macros.

const LIMITS = { macroCount: 16, macroBufferSize: 322 };

/** Fake keyboard holding a macro buffer. `tamper(req)` may change what gets stored. */
function macroTransport({ size = 322, tamper = () => {}, failAfter = Infinity } = {}) {
  const buffer = new Uint8Array(size).fill(0x41);
  buffer[size - 1] = 0;
  let cb = () => {};
  const t = {
    sent: [],
    buffer,
    async send(req) {
      if (t.sent.length >= failAfter) throw new Error('device gone');
      t.sent.push(req);
      const out = new Uint8Array(32);
      out.set(req);
      const off = (req[1] << 8) | req[2];
      if (req[0] === 0x0f) {
        const data = req.slice(4, 4 + req[3]);
        tamper(off, data);
        buffer.set(data, off);
      } else if (req[0] === 0x0e) {
        out.set(buffer.slice(off, off + req[3]), 4);
      } else {
        out[0] = 0xff;
      }
      queueMicrotask(() => cb(out));
    },
    onReport(fn) {
      cb = fn;
    },
    async close() {},
  };
  return t;
}

test('writeMacros replaces the whole buffer and returns what the keyboard holds', async () => {
  const t = macroTransport();
  const back = await new ViaClient(t).writeMacros([[{ type: 'text', text: 'hi' }]], LIMITS);
  assert.equal(back.length, 322);
  assert.deepEqual([...back.slice(0, 4)], [0x68, 0x69, 0, 0]);
  assert.ok(back.slice(3).every((b) => b === 0), 'old macros are gone');
  assert.deepEqual(back, t.buffer);
});

test('macros are switched off while they are written', async () => {
  const t = macroTransport();
  await new ViaClient(t).writeMacros([[{ type: 'text', text: 'hi' }]], LIMITS);
  const writes = t.sent.filter((r) => r[0] === 0x0f);
  assert.equal(head(writes[0], 5), '0f014101ff'); // last byte non-zero: off
  assert.equal(head(writes.at(-1), 5), '0f01410100'); // last byte zero: on
  const middle = writes.slice(1, -1);
  assert.ok(middle.every((r) => ((r[1] << 8) | r[2]) + r[3] <= 321), 'last byte only written at the end');
});

test('writeMacros refuses macros that do not fit, before sending anything', async () => {
  const t = macroTransport();
  const c = new ViaClient(t);
  const macros = [[{ type: 'text', text: 'x'.repeat(320) }]];
  await assert.rejects(c.writeMacros(macros, LIMITS), /336.*322/);
  assert.equal(t.sent.length, 0);
  await c.writeMacros([[{ type: 'text', text: 'x'.repeat(306) }]], LIMITS); // exactly 322
});

test('a macro the keyboard did not keep is reported and macros stay off', async () => {
  const t = macroTransport({ tamper: (off, data) => off === 28 && (data[0] = 9) });
  const c = new ViaClient(t);
  await assert.rejects(c.writeMacros([], LIMITS), /did not keep/i);
  assert.equal(t.buffer[321], 0xff);
});

test('an interrupted macro write leaves macros off and does not block a retry', async () => {
  const t = macroTransport({ failAfter: 5 });
  const c = new ViaClient(t);
  await assert.rejects(c.writeMacros([], LIMITS), /device gone/);
  assert.equal(t.buffer[321], 0xff);
  await assert.rejects(c.writeMacros([], LIMITS), /device gone/);
});

test('two macro writes at once are refused', async () => {
  const c = new ViaClient(macroTransport());
  const first = c.writeMacros([], LIMITS);
  await assert.rejects(c.writeMacros([], LIMITS), /already/i);
  await first;
});

test('writeMacroBuffer refuses a buffer that would leave macros off', async () => {
  const t = macroTransport();
  const bytes = new Uint8Array(322).fill(1);
  await assert.rejects(new ViaClient(t).writeMacroBuffer(bytes), RangeError);
  assert.equal(t.sent.length, 0);
});

test('a send that never finishes times out and frees the queue', async () => {
  const t = fakeTransport(['0c10']);
  const realSend = t.send;
  let stuck = true;
  t.send = (b) => {
    if (!stuck) return realSend(b);
    stuck = false;
    return new Promise(() => {});
  };
  const c = new ViaClient(t, { timeoutMs: 20 });
  const first = await Promise.race([
    c.request(packet(0x11)).catch((err) => err.message),
    tick(300).then(() => 'still waiting'),
  ]);
  assert.match(first, /timed out/);
  assert.equal(head(await c.request(packet(0x0c)), 2), '0c10');
});
