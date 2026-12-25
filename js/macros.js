// Macros: step lists <-> the bytes the keyboard stores.
//
// A step is one of
//   { type: 'text', text }              characters to type
//   { type: 'tap'|'down'|'up', code }   press, hold or let go of a key
//   { type: 'delay', ms }               wait
//   { type: 'unknown', bytes }          bytes this editor does not understand,
//                                       kept so that saving does not lose them
//
// In the keyboard all macros sit in one buffer, each ending with a zero byte.
// Commands start with 0x01; everything else is a character. Checked against
// QMK's quantum/dynamic_keymap.c, whose delay reader takes at most 4 digits.

import { keycodeLabel } from './keycodes.js';

const PREFIX = 0x01;
const KEY_COMMANDS = { tap: 0x01, down: 0x02, up: 0x03 };
const KEY_TYPES = { 0x01: 'tap', 0x02: 'down', 0x03: 'up' };
const DELAY = 0x04;
const DELAY_END = 0x7c; // |

const ENTER = 0x28;
const TAB = 0x2b;
/** Control characters the firmware types, as the key they stand for. */
const CONTROL_KEYS = { 0x08: 0x2a, 0x09: TAB, 0x0a: ENTER };

export const MIN_CODE = 0x04;
export const MAX_CODE = 0xe7;
export const MAX_DELAY = 9999;

const MODIFIERS = { ctrl: 0xe0, shift: 0xe1, alt: 0xe2, win: 0xe3 };
const isModifier = (code) => code >= 0xe0 && code <= 0xe7;
const isPrintable = (byte) => byte >= 0x20 && byte <= 0x7e;
const isMacroKey = (code) => Number.isInteger(code) && code >= MIN_CODE && code <= MAX_CODE;

function checkText(text) {
  for (const char of text) {
    const point = char.codePointAt(0);
    if (isPrintable(point)) continue;
    const name =
      point < 0x20 || point === 0x7f
        ? `U+${point.toString(16).toUpperCase().padStart(4, '0')}`
        : `"${char}"`;
    throw new RangeError(`The keyboard cannot type ${name}. Use plain letters, digits and symbols.`);
  }
}

function stepBytes(step) {
  switch (step.type) {
    case 'text':
      checkText(step.text);
      return [...step.text].map((c) => c.charCodeAt(0));
    case 'tap':
    case 'down':
    case 'up':
      if (!isMacroKey(step.code)) throw new RangeError(`A macro cannot press key code ${step.code}`);
      return [PREFIX, KEY_COMMANDS[step.type], step.code];
    case 'delay':
      if (!Number.isInteger(step.ms) || step.ms < 1 || step.ms > MAX_DELAY) {
        throw new RangeError(`A pause must be 1 to ${MAX_DELAY} milliseconds`);
      }
      return [PREFIX, DELAY, ...[...String(step.ms)].map((c) => c.charCodeAt(0)), DELAY_END];
    case 'unknown':
      return [...step.bytes];
    default:
      throw new TypeError(`Not a macro step: ${step.type}`);
  }
}

const macroBytes = (steps) => [...steps.flatMap(stepBytes), 0];

/** Bytes these macros take in the keyboard, end marks included. */
export const macrosSize = (macros) => macros.reduce((n, steps) => n + macroBytes(steps).length, 0);

/** Encode macros for a keyboard with `count` slots; missing ones become empty. */
export function encodeMacros(macros, count) {
  if (macros.length > count) {
    throw new RangeError(`The keyboard holds ${count} macros, got ${macros.length}`);
  }
  const out = macros.flatMap(macroBytes);
  for (let i = macros.length; i < count; i++) out.push(0);
  return Uint8Array.from(out);
}

/** One macro's bytes, without its end mark, as steps. */
function decodeOne(bytes) {
  const steps = [];
  const last = () => steps[steps.length - 1];
  const addUnknown = (part) => {
    if (last()?.type === 'unknown') last().bytes.push(...part);
    else steps.push({ type: 'unknown', bytes: [...part] });
  };

  let i = 0;
  while (i < bytes.length) {
    const byte = bytes[i];
    if (byte === PREFIX) {
      const command = bytes[i + 1];
      if (KEY_TYPES[command] && isMacroKey(bytes[i + 2])) {
        steps.push({ type: KEY_TYPES[command], code: bytes[i + 2] });
        i += 3;
        continue;
      }
      if (command === DELAY) {
        const end = bytes.indexOf(DELAY_END, i + 2);
        const digits = end < 0 ? '' : String.fromCharCode(...bytes.slice(i + 2, end));
        if (/^\d{1,4}$/.test(digits) && Number(digits) > 0) {
          steps.push({ type: 'delay', ms: Number(digits) });
          i = end + 1;
          continue;
        }
      }
      // Keep the rest of the macro as it is: past a command that makes no
      // sense there is no telling where the next step starts.
      addUnknown(bytes.slice(i));
      break;
    }
    if (CONTROL_KEYS[byte]) {
      steps.push({ type: 'tap', code: CONTROL_KEYS[byte] });
    } else if (isPrintable(byte)) {
      const char = String.fromCharCode(byte);
      if (last()?.type === 'text') last().text += char;
      else steps.push({ type: 'text', text: char });
    } else {
      addUnknown([byte]);
    }
    i++;
  }
  return steps;
}

/** Decode the keyboard's macro buffer into `count` step lists. */
export function decodeMacros(buffer, count) {
  const bytes = [...buffer];
  const macros = [];
  let start = 0;
  while (macros.length < count) {
    if (start >= bytes.length) {
      macros.push([]);
      continue;
    }
    const zero = bytes.indexOf(0, start);
    const end = zero < 0 ? bytes.length : zero;
    macros.push(decodeOne(bytes.slice(start, end)));
    start = end + 1;
  }
  return macros;
}

/** Steps for a shortcut: hold the modifiers, tap the key, let go in reverse. */
export function shortcutSteps(mods, code) {
  const held = Object.keys(MODIFIERS)
    .filter((name) => mods[name])
    .map((name) => MODIFIERS[name]);
  return [
    ...held.map((c) => ({ type: 'down', code: c })),
    { type: 'tap', code },
    ...held.reverse().map((c) => ({ type: 'up', code: c })),
  ];
}

/** Steps that type `text`; line breaks and tabs become Enter and Tab presses. */
export function textSteps(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/([\n\t])/)
    .filter(Boolean)
    .map((part) => {
      if (part === '\n') return { type: 'tap', code: ENTER };
      if (part === '\t') return { type: 'tap', code: TAB };
      checkText(part);
      return { type: 'text', text: part };
    });
}

/** Length of the shortcut starting at `at`, or 0 when there is none. */
function shortcutLength(steps, at) {
  const held = [];
  let i = at;
  while (steps[i]?.type === 'down' && isModifier(steps[i].code)) held.push(steps[i++].code);
  if (!held.length || new Set(held).size !== held.length || steps[i]?.type !== 'tap') return 0;
  const released = steps.slice(i + 1, i + 1 + held.length);
  const all =
    released.every((s) => s.type === 'up') &&
    held.every((code) => released.some((s) => s.code === code));
  return all ? held.length * 2 + 1 : 0;
}

/** Split steps into the lines the editor shows: a whole shortcut is one line. */
export function groupSteps(steps) {
  const groups = [];
  for (let i = 0; i < steps.length; ) {
    const n = shortcutLength(steps, i) || 1;
    groups.push(steps.slice(i, i + n));
    i += n;
  }
  return groups;
}

/** Codes of keys still held when the macro ends. */
export function heldAtEnd(steps) {
  const held = new Set();
  for (const { type, code } of steps) {
    if (type === 'down') held.add(code);
    else if (type === 'up' || type === 'tap') held.delete(code);
  }
  return [...held];
}

const keyName = (code) => keycodeLabel(code).long;

/** A group from `groupSteps` in plain words. */
export function describeGroup(group) {
  if (group.length > 1) {
    const mods = group.filter((s) => s.type === 'down').map((s) => keyName(s.code).replace(/^Left /, ''));
    return [...mods, keyName(group.find((s) => s.type === 'tap').code)].join(' + ');
  }
  const [step] = group;
  switch (step.type) {
    case 'text':
      return `Types "${step.text}"`;
    case 'tap':
      return keyName(step.code);
    case 'down':
      return `Hold ${keyName(step.code)}`;
    case 'up':
      return `Let go of ${keyName(step.code)}`;
    case 'delay':
      return `Wait ${step.ms} ms`;
    default:
      return 'Unknown step';
  }
}

/** A whole macro in one line. */
export function describeMacro(steps) {
  if (!steps.length) return 'Empty';
  return groupSteps(steps)
    .map((group, i) => {
      const words = describeGroup(group);
      const isPhrase = group.length === 1 && ['text', 'down', 'up', 'delay'].includes(group[0].type);
      return i > 0 && isPhrase ? words[0].toLowerCase() + words.slice(1) : words;
    })
    .join(', ');
}

/**
 * Turns key events into steps. Modifiers are kept as hold and let go; other
 * keys become taps, because fast typing overlaps keys and nobody wants to
 * edit that. How long keys were held is not recorded.
 */
export function createRecorder() {
  const steps = [];
  const held = new Set();

  function up(code) {
    if (!held.delete(code)) return;
    const last = steps[steps.length - 1];
    if (last?.type === 'down' && last.code === code) last.type = 'tap';
    else steps.push({ type: 'up', code });
  }

  return {
    down(code) {
      if (!isModifier(code)) steps.push({ type: 'tap', code });
      else if (!held.has(code)) {
        held.add(code);
        steps.push({ type: 'down', code });
      }
    },
    up,
    /** The recorded steps, letting go of anything still held. */
    finish() {
      for (const code of [...held].reverse()) up(code);
      return steps;
    },
  };
}
