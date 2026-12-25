// ViaClient: runs VIA requests over a transport, one at a time.
//
// Transport contract:
//   send(bytes: Uint8Array): Promise<void>
//   onReport(cb: (bytes: Uint8Array) => void): void
//   close(): Promise<void>

import {
  MAX_BUFFER_CHUNK,
  RGB,
  checkResponse,
  encoderGet,
  encoderSet,
  getLayerCount,
  getMacroBufferSize,
  getMacroCount,
  getProtocolVersion,
  keycodeGet,
  keycodeSet,
  keymapBufferGet,
  lightingGet,
  lightingSave,
  lightingSet,
  macroBufferGet,
  macroBufferSet,
  parseBuffer,
  parseKeycode,
  parseLayerCount,
  parseLighting,
  parseMacroBufferSize,
  parseMacroCount,
  parseProtocolVersion,
} from './via.js';
import { encodeMacros } from './macros.js';

const toByte = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0)));

export class ViaClient {
  #transport;
  #timeoutMs;
  #tail = Promise.resolve();
  #pending = null;
  #writingMacros = false;

  constructor(transport, { timeoutMs = 1000 } = {}) {
    this.#transport = transport;
    this.#timeoutMs = timeoutMs;
    transport.onReport((bytes) => {
      const pending = this.#pending;
      if (!pending) return; // A late reply to a request that already timed out.
      this.#pending = null;
      pending.resolve(bytes);
    });
  }

  /** Send one report and resolve with the keyboard's checked reply. */
  request(pkt) {
    const run = () => this.#exchange(pkt);
    const result = this.#tail.then(run, run);
    this.#tail = result.catch(() => {});
    return result;
  }

  async #exchange(pkt) {
    let timer;
    const reply = new Promise((resolve, reject) => {
      this.#pending = { resolve };
      timer = setTimeout(() => {
        this.#pending = null;
        reject(new Error('The keyboard did not answer (timed out)'));
      }, this.#timeoutMs);
    });
    reply.catch(() => {}); // Handled below; avoids an unhandled rejection if send throws first.
    try {
      // Racing the reply lets its timer also end a send that never finishes.
      const sent = this.#transport.send(pkt);
      return checkResponse(pkt, await Promise.race([sent.then(() => reply), reply]));
    } finally {
      clearTimeout(timer);
      this.#pending = null;
    }
  }

  async getInfo() {
    return {
      protocol: parseProtocolVersion(await this.request(getProtocolVersion())),
      layers: parseLayerCount(await this.request(getLayerCount())),
      macroCount: parseMacroCount(await this.request(getMacroCount())),
      macroBufferSize: parseMacroBufferSize(await this.request(getMacroBufferSize())),
    };
  }

  /** Read one lighting value; resolves with its data bytes. */
  async getLightingValue(valueId) {
    const req = lightingGet(valueId);
    const res = await this.request(req);
    if (res[1] !== req[1] || res[2] !== req[2]) {
      throw new Error(`Unexpected reply for lighting value ${valueId}`);
    }
    return parseLighting(res);
  }

  async getLighting() {
    const brightness = (await this.getLightingValue(RGB.BRIGHTNESS))[0];
    const effect = (await this.getLightingValue(RGB.EFFECT))[0];
    const speed = (await this.getLightingValue(RGB.SPEED))[0];
    const color = await this.getLightingValue(RGB.COLOR);
    return { brightness, effect, speed, hue: color[0], sat: color[1] };
  }

  async #setAndReadBack(valueId, ...data) {
    await this.request(lightingSet(valueId, ...data.map(toByte)));
    return this.getLightingValue(valueId);
  }

  // Each setter applies the value live (not stored) and resolves with what the
  // keyboard reports afterwards, which can differ when the firmware clamps it.
  async setBrightness(v) {
    return (await this.#setAndReadBack(RGB.BRIGHTNESS, v))[0];
  }

  async setEffect(v) {
    return (await this.#setAndReadBack(RGB.EFFECT, v))[0];
  }

  async setSpeed(v) {
    return (await this.#setAndReadBack(RGB.SPEED, v))[0];
  }

  async setColor(hue, sat) {
    const back = await this.#setAndReadBack(RGB.COLOR, hue, sat);
    return { hue: back[0], sat: back[1] };
  }

  /** Store the current lighting in the keyboard's memory. */
  async saveLighting() {
    await this.request(lightingSave());
  }

  /** Request and check that the reply echoes the request's first `n` bytes. */
  async #echoed(req, n, what) {
    const res = await this.request(req);
    for (let i = 1; i < n; i++) {
      if (res[i] !== req[i]) throw new Error(`Unexpected reply for ${what}`);
    }
    return res;
  }

  /** Read `size` bytes of a buffer, in as many packets as it takes. */
  async #readBuffer(build, size, what) {
    const out = new Uint8Array(size);
    for (let offset = 0; offset < size; offset += MAX_BUFFER_CHUNK) {
      const n = Math.min(MAX_BUFFER_CHUNK, size - offset);
      const data = parseBuffer(await this.#echoed(build(offset, n), 4, what));
      out.set(data.subarray(0, n), offset);
    }
    return out;
  }

  /**
   * Read every key of every layer. Resolves with one array per layer, the
   * keycode of the key at (row, col) being at index `row * cols + col`.
   */
  async readKeymap(layers, rows = 6, cols = 16) {
    const perLayer = rows * cols;
    const bytes = await this.#readBuffer(keymapBufferGet, layers * perLayer * 2, 'the keymap');
    const keymap = [];
    for (let layer = 0; layer < layers; layer++) {
      const codes = new Array(perLayer);
      for (let i = 0; i < perLayer; i++) {
        const at = (layer * perLayer + i) * 2;
        codes[i] = (bytes[at] << 8) | bytes[at + 1];
      }
      keymap.push(codes);
    }
    return keymap;
  }

  async getKey(layer, row, col) {
    return parseKeycode(await this.#echoed(keycodeGet(layer, row, col), 4, 'a key'));
  }

  /**
   * Store a key in the keyboard's memory (the keyboard keeps it at once).
   * Resolves with the keycode the keyboard reports afterwards.
   */
  async setKey(layer, row, col, keycode) {
    await this.request(keycodeSet(layer, row, col, keycode));
    return this.getKey(layer, row, col);
  }

  async #getEncoderDirection(layer, id, clockwise) {
    return parseKeycode(await this.#echoed(encoderGet(layer, id, clockwise), 4, 'the knob'));
  }

  /** What turning the knob does on a layer: `{ ccw, cw }` keycodes. */
  async getEncoder(layer, id = 0) {
    return {
      ccw: await this.#getEncoderDirection(layer, id, false),
      cw: await this.#getEncoderDirection(layer, id, true),
    };
  }

  /** Store one turn direction of the knob; resolves with the read-back keycode. */
  async setEncoder(layer, clockwise, keycode, id = 0) {
    await this.request(encoderSet(layer, id, clockwise, keycode));
    return this.#getEncoderDirection(layer, id, clockwise);
  }

  /** Read the whole macro buffer (`size` from `getInfo().macroBufferSize`). */
  readMacroBuffer(size) {
    return this.#readBuffer(macroBufferGet, size, 'the macros');
  }

  /**
   * Replace all macros. `limits` is the `getInfo()` result. Rejects before
   * sending anything when they do not fit. Resolves like `writeMacroBuffer`.
   */
  async writeMacros(macros, { macroCount, macroBufferSize }) {
    const used = encodeMacros(macros, macroCount);
    if (used.length > macroBufferSize) {
      throw new RangeError(
        `These macros need ${used.length} bytes and the keyboard has room for ${macroBufferSize}.`,
      );
    }
    const buffer = new Uint8Array(macroBufferSize);
    buffer.set(used);
    return this.writeMacroBuffer(buffer);
  }

  /**
   * Store a whole macro buffer, check it, and resolve with what the keyboard
   * holds. The keyboard plays no macro while the buffer's last byte is not
   * zero, so that byte is set first and cleared last: a write that is cut off
   * leaves macros switched off instead of half written.
   */
  async writeMacroBuffer(buffer) {
    const end = buffer.length - 1;
    if (buffer[end] !== 0) throw new RangeError('The last macro byte must be zero');
    if (this.#writingMacros) throw new Error('Macros are already being saved');
    this.#writingMacros = true;
    try {
      const write = (offset, bytes) =>
        this.#echoed(macroBufferSet(offset, bytes), 4, 'the macros');
      await write(end, [0xff]);
      for (let offset = 0; offset < end; offset += MAX_BUFFER_CHUNK) {
        await write(offset, buffer.subarray(offset, Math.min(offset + MAX_BUFFER_CHUNK, end)));
      }
      const back = await this.readMacroBuffer(buffer.length);
      if (!buffer.every((b, i) => i === end || back[i] === b)) {
        throw new Error('The keyboard did not keep the macros. They are switched off until you save again.');
      }
      await write(end, [0]);
      back[end] = (await this.#echoed(macroBufferGet(end, 1), 4, 'the macros'))[4];
      if (back[end] !== 0) throw new Error('The keyboard did not keep the macros. Save again.');
      return back;
    } finally {
      this.#writingMacros = false;
    }
  }

  close() {
    return this.#transport.close();
  }
}
