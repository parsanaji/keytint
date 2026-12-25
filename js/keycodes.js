// Keycode names for the GMK67 V2 (QMK keycodes, 16 bits).
//
// `keycodeLabel(code)` gives a short name for a key cap and a long name for
// lists and tooltips. Anything this file does not know shows as its number.

import { LAYER_NAMES } from './layout.js';

/** Plain keys (0x00 to 0xFF): code -> [short, long]. */
const BASIC = new Map([
  [0x00, ['', 'Nothing (key does nothing)']],
  [0x01, ['▽', 'Same as the layer below']],
  [0x28, ['Enter', 'Enter']],
  [0x29, ['Esc', 'Esc']],
  [0x2a, ['Bksp', 'Backspace']],
  [0x2b, ['Tab', 'Tab']],
  [0x2c, ['Space', 'Space']],
  [0x2d, ['-', '- (minus)']],
  [0x2e, ['=', '= (equals)']],
  [0x2f, ['[', '[ (left bracket)']],
  [0x30, [']', '] (right bracket)']],
  [0x31, ['\\', '\\ (backslash)']],
  [0x32, ['ISO #', 'Extra # key (ISO keyboards)']],
  [0x33, [';', '; (semicolon)']],
  [0x34, ["'", "' (quote)"]],
  [0x35, ['`', '` (backtick)']],
  [0x36, [',', ', (comma)']],
  [0x37, ['.', '. (period)']],
  [0x38, ['/', '/ (slash)']],
  [0x39, ['Caps', 'Caps Lock']],
  [0x46, ['PrtSc', 'Print Screen']],
  [0x47, ['ScrLk', 'Scroll Lock']],
  [0x48, ['Pause', 'Pause']],
  [0x49, ['Ins', 'Insert']],
  [0x4a, ['Home', 'Home']],
  [0x4b, ['PgUp', 'Page Up']],
  [0x4c, ['Del', 'Delete']],
  [0x4d, ['End', 'End']],
  [0x4e, ['PgDn', 'Page Down']],
  [0x4f, ['→', 'Right arrow']],
  [0x50, ['←', 'Left arrow']],
  [0x51, ['↓', 'Down arrow']],
  [0x52, ['↑', 'Up arrow']],
  [0x53, ['NumLk', 'Num Lock']],
  [0x54, ['Num /', 'Numpad /']],
  [0x55, ['Num *', 'Numpad *']],
  [0x56, ['Num -', 'Numpad -']],
  [0x57, ['Num +', 'Numpad +']],
  [0x58, ['Num ↵', 'Numpad Enter']],
  [0x62, ['Num 0', 'Numpad 0']],
  [0x63, ['Num .', 'Numpad .']],
  [0x64, ['ISO \\', 'Extra \\ key (ISO keyboards)']],
  [0x65, ['Menu', 'Menu (right-click menu)']],
  [0xa5, ['Power', 'Power off']],
  [0xa6, ['Sleep', 'Sleep']],
  [0xa7, ['Wake', 'Wake']],
  [0xa8, ['Mute', 'Mute']],
  [0xa9, ['Vol+', 'Volume up']],
  [0xaa, ['Vol−', 'Volume down']],
  [0xab, ['Next', 'Next track']],
  [0xac, ['Prev', 'Previous track']],
  [0xad, ['Stop', 'Stop playing']],
  [0xae, ['Play', 'Play / pause']],
  [0xaf, ['Media', 'Open media player']],
  [0xb0, ['Eject', 'Eject']],
  [0xb1, ['Mail', 'Open mail']],
  [0xb2, ['Calc', 'Open calculator']],
  [0xb3, ['Files', 'Open files (This PC)']],
  [0xb4, ['Search', 'Browser search']],
  [0xb5, ['WWW', 'Browser home page']],
  [0xb6, ['Back', 'Browser back']],
  [0xb7, ['Fwd', 'Browser forward']],
  [0xb8, ['WStop', 'Browser stop loading']],
  [0xb9, ['Reload', 'Browser reload']],
  [0xba, ['Favs', 'Browser favorites']],
  [0xbb, ['FFwd', 'Fast forward']],
  [0xbc, ['Rew', 'Rewind']],
  [0xbd, ['Scr+', 'Screen brightness up']],
  [0xbe, ['Scr−', 'Screen brightness down']],
  [0xbf, ['CPanel', 'Control panel']],
  [0xc0, ['Assist', 'Voice assistant']],
  [0xc1, ['MCtrl', 'Mission Control (Mac)']],
  [0xc2, ['LPad', 'Launchpad (Mac)']],
  [0xe0, ['Ctrl', 'Left Ctrl']],
  [0xe1, ['Shift', 'Left Shift']],
  [0xe2, ['Alt', 'Left Alt']],
  [0xe3, ['Win', 'Left Win']],
  [0xe4, ['RCtrl', 'Right Ctrl']],
  [0xe5, ['RShift', 'Right Shift']],
  [0xe6, ['RAlt', 'Right Alt']],
  [0xe7, ['RWin', 'Right Win']],
]);

for (let i = 0; i < 26; i++) {
  const letter = String.fromCharCode(65 + i);
  BASIC.set(0x04 + i, [letter, letter]);
}
for (let i = 0; i < 10; i++) {
  const digit = String((i + 1) % 10);
  BASIC.set(0x1e + i, [digit, digit]);
}
for (let i = 0; i < 12; i++) BASIC.set(0x3a + i, [`F${i + 1}`, `F${i + 1}`]);
for (let i = 0; i < 12; i++) BASIC.set(0x68 + i, [`F${i + 13}`, `F${i + 13}`]);
for (let i = 0; i < 9; i++) BASIC.set(0x59 + i, [`Num ${i + 1}`, `Numpad ${i + 1}`]);

/** The keyboard's own lighting keys: code -> [short, long]. */
const LIGHTING = new Map([
  [0x7820, ['Light', 'Lighting on/off']],
  [0x7821, ['Effect+', 'Next lighting effect']],
  [0x7822, ['Effect−', 'Previous lighting effect']],
  [0x7823, ['Hue+', 'Lighting color: next']],
  [0x7824, ['Hue−', 'Lighting color: previous']],
  [0x7825, ['Sat+', 'Lighting color: stronger']],
  [0x7826, ['Sat−', 'Lighting color: paler']],
  [0x7827, ['Bri+', 'Lighting brightness up']],
  [0x7828, ['Bri−', 'Lighting brightness down']],
  [0x7829, ['Spd+', 'Lighting effect faster']],
  [0x782a, ['Spd−', 'Lighting effect slower']],
]);

const MOD_BITS = [
  ['ctrl', 0x01, 'Ctrl'],
  ['shift', 0x02, 'Shift'],
  ['alt', 0x04, 'Alt'],
  ['win', 0x08, 'Win'],
];
const RIGHT_FLAG = 0x10;

const GRAVE_ESCAPE = 0x7c16;
const MACRO_BASE = 0x7700;
const MACRO_SLOTS = 0x80;

const layerName = (n) => `"${LAYER_NAMES[n] ?? `Layer ${n}`}" layer`;
const hex4 = (code) => `0x${code.toString(16).padStart(4, '0')}`;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** A plain key that modifiers can be added to. */
export function isBasic(code) {
  return code >= 0x04 && code <= 0xff && BASIC.has(code);
}

/**
 * Split a plain key or modifier combo into its parts.
 * Returns `null` for keys that are neither (layer keys, lighting keys, …).
 */
export function splitMods(code) {
  if (!Number.isInteger(code) || code < 0 || code > 0x1fff) return null;
  const bits = code >> 8;
  return {
    base: code & 0xff,
    ctrl: Boolean(bits & 0x01),
    shift: Boolean(bits & 0x02),
    alt: Boolean(bits & 0x04),
    win: Boolean(bits & 0x08),
    right: Boolean(bits & RIGHT_FLAG),
  };
}

/** The key with exactly these modifiers held. Non-plain keys come back unchanged. */
export function withMods(code, mods = {}) {
  const parts = splitMods(code);
  if (!parts || !isBasic(parts.base)) return code;
  let bits = 0;
  for (const [name, bit] of MOD_BITS) if (mods[name]) bits |= bit;
  return (bits << 8) | parts.base;
}

/** The keycode that plays macro number `n` (0 is the first, shown as "Macro 1"). */
export function macroKeycode(n) {
  if (!Number.isInteger(n) || n < 0 || n >= MACRO_SLOTS) {
    throw new RangeError(`Not a macro number: ${n}`);
  }
  return MACRO_BASE + n;
}

/** The layer a layer key points at, or `null` when `code` is not a layer key. */
export function layerKeyTarget(code) {
  if (code >= 0x5200 && code <= 0x521f) return code - 0x5200; // TO
  if (code >= 0x5220 && code <= 0x523f) return code - 0x5220; // MO
  if (code >= 0x5260 && code <= 0x527f) return code - 0x5260; // TG
  return null;
}

/** Names for a keycode: `{ short, long }`. */
export function keycodeLabel(code) {
  if (BASIC.has(code)) {
    const [short, long] = BASIC.get(code);
    return { short, long };
  }
  if (code >= 0x0100 && code <= 0x1fff && BASIC.has(code & 0xff) && (code & 0xff) >= 0x04) {
    const parts = splitMods(code);
    const held = MOD_BITS.filter(([name]) => parts[name]).map(([, , label]) => label);
    if (held.length) {
      const base = keycodeLabel(parts.base);
      const side = parts.right ? 'Right ' : '';
      return {
        short: [...held, base.short].join('+'),
        long: [...held.map((m) => side + m), base.long].join(' + '),
      };
    }
  }
  if (code >= 0x5200 && code <= 0x521f) {
    const n = code - 0x5200;
    return { short: `TO(${n})`, long: `Switch to the ${layerName(n)} and stay there` };
  }
  if (code >= 0x5220 && code <= 0x523f) {
    const n = code - 0x5220;
    const isFn = LAYER_NAMES[n]?.endsWith('+ Fn');
    return { short: isFn ? 'Fn' : `MO(${n})`, long: `Hold to use the ${layerName(n)}` };
  }
  if (code >= 0x5260 && code <= 0x527f) {
    const n = code - 0x5260;
    return { short: `TG(${n})`, long: `Turn the ${layerName(n)} on or off` };
  }
  if (code >= MACRO_BASE && code < MACRO_BASE + MACRO_SLOTS) {
    const n = code - MACRO_BASE;
    return { short: `M${n + 1}`, long: `Macro ${n + 1}` };
  }
  if (LIGHTING.has(code)) {
    const [short, long] = LIGHTING.get(code);
    return { short, long };
  }
  if (code === GRAVE_ESCAPE) {
    return { short: 'Esc ~', long: 'Esc (with Shift or Win it types ~ or `)' };
  }
  if (code >= 0x7e00 && code <= 0x7fff) {
    const n = code - 0x7e00;
    return { short: `KB ${n}`, long: `Keyboard function ${n}` };
  }
  return { short: hex4(code), long: `Code ${hex4(code)}` };
}

/** Keys offered in the picker, by group. Nothing here restarts or erases the keyboard. */
export const KEY_GROUPS = [
  { name: 'Letters', codes: range(0x04, 0x1d) },
  { name: 'Numbers', codes: range(0x1e, 0x27) },
  { name: 'Symbols', codes: [0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38] },
  {
    name: 'Editing and arrows',
    codes: [
      0x28, 0x29, 0x2a, 0x2b, 0x2c, 0x39, 0x4c, 0x49, 0x4a, 0x4d, 0x4b, 0x4e, 0x52, 0x51, 0x50,
      0x4f, 0x46, 0x47, 0x48, 0x65,
    ],
  },
  { name: 'F keys', codes: [...range(0x3a, 0x45), ...range(0x68, 0x73)] },
  { name: 'Ctrl, Shift, Alt, Win', codes: range(0xe0, 0xe7) },
  { name: 'Volume and media', codes: [0xa8, 0xaa, 0xa9, 0xae, 0xac, 0xab, 0xad, 0xbc, 0xbb] },
  {
    name: 'Apps and screen',
    codes: [0xb2, 0xb3, 0xb1, 0xaf, 0xb5, 0xb4, 0xb6, 0xb7, 0xb9, 0xbe, 0xbd, 0xa6],
  },
  { name: 'Numpad', codes: range(0x53, 0x63) },
  {
    name: 'Layers',
    codes: [0x5221, 0x5222, 0x5223, 0x5261, 0x5262, 0x5263, 0x5200, 0x5201, 0x5202, 0x5203],
  },
  { name: 'Keyboard lighting', codes: range(0x7820, 0x782a) },
  { name: 'Special', codes: [GRAVE_ESCAPE, 0x00, 0x01] },
];

/** `KeyboardEvent.code` -> keycode. */
const EVENT_CODES = new Map([
  ['Enter', 0x28],
  ['Escape', 0x29],
  ['Backspace', 0x2a],
  ['Tab', 0x2b],
  ['Space', 0x2c],
  ['Minus', 0x2d],
  ['Equal', 0x2e],
  ['BracketLeft', 0x2f],
  ['BracketRight', 0x30],
  ['Backslash', 0x31],
  ['Semicolon', 0x33],
  ['Quote', 0x34],
  ['Backquote', 0x35],
  ['Comma', 0x36],
  ['Period', 0x37],
  ['Slash', 0x38],
  ['CapsLock', 0x39],
  ['PrintScreen', 0x46],
  ['ScrollLock', 0x47],
  ['Pause', 0x48],
  ['Insert', 0x49],
  ['Home', 0x4a],
  ['PageUp', 0x4b],
  ['Delete', 0x4c],
  ['End', 0x4d],
  ['PageDown', 0x4e],
  ['ArrowRight', 0x4f],
  ['ArrowLeft', 0x50],
  ['ArrowDown', 0x51],
  ['ArrowUp', 0x52],
  ['NumLock', 0x53],
  ['NumpadDivide', 0x54],
  ['NumpadMultiply', 0x55],
  ['NumpadSubtract', 0x56],
  ['NumpadAdd', 0x57],
  ['NumpadEnter', 0x58],
  ['Numpad0', 0x62],
  ['NumpadDecimal', 0x63],
  ['IntlBackslash', 0x64],
  ['ContextMenu', 0x65],
  ['AudioVolumeMute', 0xa8],
  ['AudioVolumeUp', 0xa9],
  ['AudioVolumeDown', 0xaa],
  ['MediaTrackNext', 0xab],
  ['MediaTrackPrevious', 0xac],
  ['MediaStop', 0xad],
  ['MediaPlayPause', 0xae],
  ['ControlLeft', 0xe0],
  ['ShiftLeft', 0xe1],
  ['AltLeft', 0xe2],
  ['MetaLeft', 0xe3],
  ['ControlRight', 0xe4],
  ['ShiftRight', 0xe5],
  ['AltRight', 0xe6],
  ['MetaRight', 0xe7],
]);
for (let i = 0; i < 26; i++) EVENT_CODES.set(`Key${String.fromCharCode(65 + i)}`, 0x04 + i);
for (let i = 0; i < 10; i++) EVENT_CODES.set(`Digit${(i + 1) % 10}`, 0x1e + i);
for (let i = 0; i < 12; i++) EVENT_CODES.set(`F${i + 1}`, 0x3a + i);
for (let i = 0; i < 12; i++) EVENT_CODES.set(`F${i + 13}`, 0x68 + i);
for (let i = 0; i < 9; i++) EVENT_CODES.set(`Numpad${i + 1}`, 0x59 + i);

/** The keycode for a key the browser saw pressed, or `null` when unknown. */
export function eventCodeToKeycode(eventCode) {
  return EVENT_CODES.get(eventCode) ?? null;
}
