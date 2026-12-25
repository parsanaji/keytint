// VIA raw HID protocol (v3 command set): pure packet builders and parsers.
//
// Every report is 32 bytes. The keyboard answers each command with a report
// whose first byte echoes the command, or 0xFF when it does not handle it.
//
// The firmware's reset, erase and bootloader commands (0x06, 0x0A, 0x0B, 0x10)
// are deliberately absent: this editor must never be able to send them.

export const REPORT_SIZE = 32;

export const CMD = Object.freeze({
  GET_PROTOCOL_VERSION: 0x01,
  KEYCODE_GET: 0x04,
  KEYCODE_SET: 0x05,
  CUSTOM_SET_VALUE: 0x07,
  CUSTOM_GET_VALUE: 0x08,
  CUSTOM_SAVE: 0x09,
  MACRO_GET_COUNT: 0x0c,
  MACRO_GET_BUFFER_SIZE: 0x0d,
  MACRO_GET_BUFFER: 0x0e,
  MACRO_SET_BUFFER: 0x0f,
  GET_LAYER_COUNT: 0x11,
  KEYMAP_GET_BUFFER: 0x12,
  ENCODER_GET: 0x14,
  ENCODER_SET: 0x15,
});

export const UNHANDLED = 0xff;

/** Lighting lives on the rgb_matrix channel on this keyboard. */
export const CHANNEL_RGB_MATRIX = 3;

/** Value IDs on the rgb_matrix channel. */
export const RGB = Object.freeze({ BRIGHTNESS: 1, EFFECT: 2, SPEED: 3, COLOR: 4 });

export class ViaUnhandledError extends Error {
  constructor(message = 'The keyboard does not support this command') {
    super(message);
    this.name = 'ViaUnhandledError';
  }
}

/** Build a zero-padded 32-byte report. */
export function packet(...bytes) {
  if (bytes.length > REPORT_SIZE) {
    throw new RangeError(`A report holds ${REPORT_SIZE} bytes, got ${bytes.length}`);
  }
  const out = new Uint8Array(REPORT_SIZE);
  bytes.forEach((b, i) => {
    if (!Number.isInteger(b) || b < 0 || b > 255) {
      throw new RangeError(`Byte ${i} is not a value from 0 to 255: ${b}`);
    }
    out[i] = b;
  });
  return out;
}

/** Return `response` when it answers `request`; throw otherwise. */
export function checkResponse(request, response) {
  if (response[0] === UNHANDLED) throw new ViaUnhandledError();
  if (response[0] !== request[0]) {
    throw new Error(
      `Unexpected reply 0x${response[0].toString(16)} to command 0x${request[0].toString(16)}`,
    );
  }
  return response;
}

export const getProtocolVersion = () => packet(CMD.GET_PROTOCOL_VERSION);
export const getLayerCount = () => packet(CMD.GET_LAYER_COUNT);
export const getMacroCount = () => packet(CMD.MACRO_GET_COUNT);
export const getMacroBufferSize = () => packet(CMD.MACRO_GET_BUFFER_SIZE);

export const parseProtocolVersion = (res) => (res[1] << 8) | res[2];
export const parseLayerCount = (res) => res[1];
export const parseMacroCount = (res) => res[1];
export const parseMacroBufferSize = (res) => (res[1] << 8) | res[2];

export const lightingGet = (valueId) => packet(CMD.CUSTOM_GET_VALUE, CHANNEL_RGB_MATRIX, valueId);
export const lightingSet = (valueId, ...data) =>
  packet(CMD.CUSTOM_SET_VALUE, CHANNEL_RGB_MATRIX, valueId, ...data);
export const lightingSave = () => packet(CMD.CUSTOM_SAVE, CHANNEL_RGB_MATRIX);

/** The data bytes of a lighting reply, after command, channel and value ID. */
export const parseLighting = (res) => res.slice(3);

// Keymap. A keycode is 16 bits, sent high byte first.

/** Most data bytes one buffer packet can carry (32 minus the 4-byte header). */
export const MAX_BUFFER_CHUNK = 28;

function keycodeBytes(keycode) {
  if (!Number.isInteger(keycode) || keycode < 0 || keycode > 0xffff) {
    throw new RangeError(`Not a keycode from 0 to 65535: ${keycode}`);
  }
  return [keycode >> 8, keycode & 0xff];
}

function bufferRequest(cmd, offset, size, data = []) {
  if (!Number.isInteger(size) || size < 1 || size > MAX_BUFFER_CHUNK) {
    throw new RangeError(`A buffer packet carries 1 to ${MAX_BUFFER_CHUNK} bytes, got ${size}`);
  }
  if (!Number.isInteger(offset) || offset < 0 || offset > 0xffff) {
    throw new RangeError(`Not a buffer offset: ${offset}`);
  }
  return packet(cmd, offset >> 8, offset & 0xff, size, ...data);
}

export const keycodeGet = (layer, row, col) => packet(CMD.KEYCODE_GET, layer, row, col);
export const keycodeSet = (layer, row, col, keycode) =>
  packet(CMD.KEYCODE_SET, layer, row, col, ...keycodeBytes(keycode));

/** Read `size` bytes of the whole-keymap buffer starting at byte `offset`. */
export const keymapBufferGet = (offset, size) => bufferRequest(CMD.KEYMAP_GET_BUFFER, offset, size);

/** Read `size` bytes of the macro buffer starting at byte `offset`. */
export const macroBufferGet = (offset, size) => bufferRequest(CMD.MACRO_GET_BUFFER, offset, size);

/** Write `bytes` (1 to 28 of them) into the macro buffer at byte `offset`. */
export const macroBufferSet = (offset, bytes) =>
  bufferRequest(CMD.MACRO_SET_BUFFER, offset, bytes.length, bytes);

// The knob (encoder). Each layer has one keycode per turn direction.
export const encoderGet = (layer, id, clockwise) =>
  packet(CMD.ENCODER_GET, layer, id, clockwise ? 1 : 0);
export const encoderSet = (layer, id, clockwise, keycode) =>
  packet(CMD.ENCODER_SET, layer, id, clockwise ? 1 : 0, ...keycodeBytes(keycode));

/** The keycode in a keycode or knob reply (bytes 4 and 5). */
export const parseKeycode = (res) => (res[4] << 8) | res[5];

/** The data bytes of a buffer reply; byte 3 says how many there are. */
export const parseBuffer = (res) => res.slice(4, 4 + res[3]);
