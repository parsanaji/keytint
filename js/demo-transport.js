// A pretend keyboard for trying the page without hardware (open the page with
// ?demo in the address). It answers like the real GMK67 V2 did when probed.

const MAX_EFFECT = 44;
const ROWS = 6;
const COLS = 16;
const MACRO_BYTES = 322;

const BLANK = '0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000';
const SHIFT_ROW = '00e1 0064 001d 001b 0006 0019 0005 0011 0010 0036 0037 0038';
const FN_TAB_ROW = '002b 7e01 7e02 7e03 7e00 7e0b 001c 0018';
const FN_CAPS_ROW =
  '0039 0004 0016 0007 0009 000a 7e0d 000d 000e 000f 7826 7825 7821 7e08 004a 004d';

/** The keymap as read from the real keyboard on 2026-12-25: 4 layers of 6 rows. */
const FACTORY_KEYMAP = [
  // Layer 0: Windows
  `7c16 ${BLANK}`,
  '0000 001e 001f 0020 0021 0022 0023 0024 0025 0026 0027 002d 002e 002a 00a8 0000',
  '002b 0014 001a 0008 0015 0017 001c 0018 000c 0012 0013 002f 0030 0031 00ac 0000',
  '0039 0004 0016 0007 0009 000a 000b 000d 000e 000f 0033 0034 0032 0028 00ae 00ab',
  `${SHIFT_ROW} 0028 00e5 0052 0000`,
  '00e0 00e3 00e2 00e1 0000 002c 0000 0000 0000 00e6 5222 0000 0000 0050 0051 004f',
  // Layer 1: Mac
  `7c16 ${BLANK}`,
  '0000 001e 001f 0020 0021 0022 0023 0024 0025 0026 0027 002d 002e 002a 00a8 0000',
  '002b 0014 001a 0008 0015 0017 001c 0018 000c 0012 0013 002f 0030 0031 004c 0000',
  '0039 0004 0016 0007 0009 000a 000b 000d 000e 000f 0033 0034 0032 0028 004b 004e',
  `${SHIFT_ROW} 0028 00e5 0052 0000`,
  '00e0 00e2 00e3 00e1 0000 002c 0000 0000 0000 00e7 5223 0000 0000 0050 0051 004f',
  // Layer 2: Windows + Fn
  `0035 ${BLANK}`,
  '0000 003a 003b 003c 003d 003e 003f 0040 0041 0042 0043 0044 0045 7e0a 00a8 0000',
  `${FN_TAB_ROW} 0046 0047 0048 782a 7829 7821 0049 0000`,
  FN_CAPS_ROW,
  `${SHIFT_ROW} 7e08 7e05 7827 0000`,
  '00e0 7e06 00e2 00e1 0000 002c 0000 0000 0000 00e6 0000 0000 0000 7824 7828 7823',
  // Layer 3: Mac + Fn
  `0035 ${BLANK}`,
  '0000 00be 00bd 1329 0152 003e 003f 00ac 00ae 00ab 00a8 00aa 00a9 7e0a 00a8 0000',
  `${FN_TAB_ROW} 0068 0069 006a 782a 7829 7821 0049 0000`,
  FN_CAPS_ROW,
  `${SHIFT_ROW} 7e08 7e05 7827 0000`,
  '00e0 00e2 00e3 00e1 0000 002c 0000 0000 0000 00e7 0000 0000 0000 7824 7828 7823',
];

const LAYERS = FACTORY_KEYMAP.length / ROWS;

function factoryKeymapBytes() {
  const codes = FACTORY_KEYMAP.flatMap((row) => row.split(' ').map((word) => parseInt(word, 16)));
  const bytes = new Uint8Array(codes.length * 2);
  codes.forEach((code, i) => {
    bytes[i * 2] = code >> 8;
    bytes[i * 2 + 1] = code & 0xff;
  });
  return bytes;
}

export function createDemoTransport() {
  // Lighting values on channel 3, keyed by value ID.
  const lighting = { 1: [255], 2: [15], 3: [127], 4: [182, 255] };
  const keymap = factoryKeymapBytes();
  const macros = new Uint8Array(MACRO_BYTES);
  // Knob keycodes per layer: [turn left, turn right] as [high, low] byte pairs.
  const knob = [
    [[0x00, 0xaa], [0x00, 0xa9]], // volume
    [[0x00, 0xaa], [0x00, 0xa9]], // volume
    [[0x78, 0x26], [0x78, 0x25]], // lighting color paler, stronger
    [[0x78, 0x2a], [0x78, 0x29]], // lighting effect slower, faster
  ];
  let cb = () => {};
  let open = true;

  function answer(req) {
    const out = new Uint8Array(32);
    const [cmd, channel, id] = req;
    out[0] = cmd;
    switch (cmd) {
      case 0x01: // protocol version 12
        out[2] = 0x0c;
        break;
      case 0x11: // layers
        out[1] = LAYERS;
        break;
      case 0x0c: // macro slots
        out[1] = 16;
        break;
      case 0x0d: // macro bytes: 322
        out[1] = MACRO_BYTES >> 8;
        out[2] = MACRO_BYTES & 0xff;
        break;
      case 0x04: // get key
      case 0x05: {
        // set key: layer, row, col, keycode
        const [, layer, row, col] = req;
        out.set(req.slice(1, 4), 1);
        if (layer >= LAYERS || row >= ROWS || col >= COLS) {
          out[0] = 0xff;
          break;
        }
        const at = ((layer * ROWS + row) * COLS + col) * 2;
        if (cmd === 0x05) keymap.set(req.slice(4, 6), at);
        out.set(keymap.slice(at, at + 2), 4);
        break;
      }
      case 0x12: // read keymap bytes
      case 0x0e: {
        // read macro bytes: offset high, offset low, size
        const source = cmd === 0x12 ? keymap : macros;
        const offset = (req[1] << 8) | req[2];
        const size = Math.min(req[3], 28);
        out.set(req.slice(1, 4), 1);
        out.set(source.slice(offset, offset + size), 4);
        break;
      }
      case 0x0f: {
        // write macro bytes: offset high, offset low, size, data
        const offset = (req[1] << 8) | req[2];
        out.set(req, 0);
        req.slice(4, 4 + Math.min(req[3], 28)).forEach((b, i) => {
          if (offset + i < MACRO_BYTES) macros[offset + i] = b;
        });
        break;
      }
      case 0x14: // get knob
      case 0x15: {
        // set knob: layer, knob number, clockwise, keycode
        const [, layer, number, clockwise] = req;
        out.set(req.slice(1, 4), 1);
        if (layer >= LAYERS || number !== 0 || clockwise > 1) {
          out[0] = 0xff;
          break;
        }
        if (cmd === 0x15) knob[layer][clockwise] = [req[4], req[5]];
        out.set(knob[layer][clockwise], 4);
        break;
      }
      case 0x07: // set lighting value
      case 0x08: // get lighting value
        out[1] = channel;
        out[2] = id;
        if (channel !== 3 || !lighting[id]) {
          out[0] = 0xff;
          break;
        }
        if (cmd === 0x07) {
          const data = [...req.slice(3, 3 + lighting[id].length)];
          if (id === 2) data[0] = Math.min(data[0], MAX_EFFECT);
          lighting[id] = data;
        }
        out.set(lighting[id], 3);
        break;
      case 0x09: // save lighting
        out[1] = channel;
        break;
      default:
        out[0] = 0xff;
    }
    return out;
  }

  return {
    isDemo: true,
    async send(bytes) {
      if (!open) return;
      const res = answer(bytes);
      setTimeout(() => open && cb(res), 4);
    },
    onReport(fn) {
      cb = fn;
    },
    async close() {
      open = false;
    },
  };
}
