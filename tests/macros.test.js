import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRecorder,
  decodeMacros,
  describeMacro,
  encodeMacros,
  groupSteps,
  heldAtEnd,
  macrosSize,
  shortcutSteps,
  textSteps,
} from '../js/macros.js';

const CTRL = 0xe0;
const SHIFT = 0xe1;
const C = 0x06;

const text = (t) => ({ type: 'text', text: t });
const tap = (code) => ({ type: 'tap', code });
const down = (code) => ({ type: 'down', code });
const up = (code) => ({ type: 'up', code });
const delay = (ms) => ({ type: 'delay', ms });
const bytes = (...macros) => [...encodeMacros(macros, macros.length)];

test('text is stored as plain characters and every slot ends with a zero', () => {
  assert.deepEqual([...encodeMacros([[text('hi')]], 16)], [0x68, 0x69, 0, ...new Array(15).fill(0)]);
});

test('a shortcut holds the modifiers, taps the key, then lets go in reverse', () => {
  assert.deepEqual(bytes(shortcutSteps({ ctrl: true }, C)), [1, 2, 0xe0, 1, 1, 6, 1, 3, 0xe0, 0]);
  assert.deepEqual(shortcutSteps({ ctrl: true, shift: true }, C), [
    down(CTRL),
    down(SHIFT),
    tap(C),
    up(SHIFT),
    up(CTRL),
  ]);
  assert.deepEqual(shortcutSteps({ alt: true, win: true }, C).slice(0, 2), [down(0xe2), down(0xe3)]);
  assert.deepEqual(shortcutSteps({}, C), [tap(C)]);
});

test('a delay is stored as digits', () => {
  assert.deepEqual(bytes([delay(250)]), [1, 4, 0x32, 0x35, 0x30, 0x7c, 0]);
});

test('delays outside 1 to 9999 ms are refused (the firmware reads 4 digits)', () => {
  for (const ms of [0, -1, 1.5, 10000, NaN]) assert.throws(() => bytes([delay(ms)]), /9999/);
  assert.equal(bytes([delay(9999)]).length, 8);
});

test('text the keyboard cannot type is refused by name', () => {
  assert.throws(() => bytes([text('café')]), /é/);
  assert.throws(() => bytes([text('it’s')]), /’/);
  assert.throws(() => bytes([text('hey 😀')]), /😀/);
  assert.throws(() => bytes([text('a\u0001b')]), /U\+0001/);
  assert.doesNotThrow(() => bytes([text(' ~|{}\\"')]));
});

test('key codes outside 0x04 to 0xE7 are refused', () => {
  for (const code of [0, 3, 0xe8, 0x7700, 4.5, undefined]) {
    assert.throws(() => bytes([tap(code)]), RangeError);
  }
  assert.doesNotThrow(() => bytes([tap(0x04), tap(0xe7)]));
});

test('more macros than slots are refused', () => {
  assert.throws(() => encodeMacros([[], [], []], 2), RangeError);
});

test('decoding gives back what was encoded', () => {
  const macros = [
    [text('user|name 1')],
    [],
    [...shortcutSteps({ ctrl: true, alt: true }, 0x4c), delay(1500), text('ok'), tap(0x28)],
    [delay(5), text('9')],
  ];
  const decoded = decodeMacros(encodeMacros(macros, 16), 16);
  assert.equal(decoded.length, 16);
  assert.deepEqual(decoded.slice(0, 4), macros);
  assert.ok(decoded.slice(4).every((m) => m.length === 0));
});

test('decoding a blank buffer gives empty slots', () => {
  assert.deepEqual(decodeMacros(new Uint8Array(322), 16), new Array(16).fill([]));
});

test('Enter, Tab and Backspace characters decode to key presses', () => {
  const buffer = Uint8Array.from([0x61, 0x0a, 0x09, 0x08, 0x62, 0]);
  assert.deepEqual(decodeMacros(buffer, 1), [[text('a'), tap(0x28), tap(0x2b), tap(0x2a), text('b')]]);
});

test('bytes this editor does not understand are kept as they are', () => {
  const cases = [
    [1, 9, 0x61, 0], // unknown command
    [1, 1, 0xf0, 0], // key code out of range
    [1, 0], // cut-off command
    [1, 1, 0], // cut-off tap
    [1, 4, 0x32, 0], // delay without its end mark
    [1, 4, 0x7c, 0], // delay without digits
    [1, 4, 0x31, 0x32, 0x33, 0x34, 0x35, 0x7c, 0], // delay too long
    [0xc8, 0x61, 0], // not a character
  ];
  for (const raw of cases) {
    const decoded = decodeMacros(Uint8Array.from(raw), 1);
    assert.equal(decoded[0][0].type, 'unknown', String(raw));
    assert.deepEqual([...encodeMacros(decoded, 1)], raw, String(raw));
  }
});

test('macrosSize counts the bytes used, end marks included', () => {
  assert.equal(macrosSize([]), 0);
  assert.equal(macrosSize([[text('hi')], [], [delay(250)]]), 3 + 1 + 7);
});

test('textSteps turns line breaks and tabs into key presses', () => {
  assert.deepEqual(textSteps('a\r\nb\tc\n'), [
    text('a'),
    tap(0x28),
    text('b'),
    tap(0x2b),
    text('c'),
    tap(0x28),
  ]);
  assert.deepEqual(textSteps(''), []);
  assert.throws(() => textSteps('naïve'), /ï/);
});

test('groupSteps keeps a shortcut together and loses nothing', () => {
  const steps = [
    text('x'),
    ...shortcutSteps({ ctrl: true, shift: true }, C),
    tap(0x28),
    down(CTRL),
    tap(C),
    tap(0x19),
    up(CTRL),
  ];
  const groups = groupSteps(steps);
  assert.deepEqual(groups.map((g) => g.length), [1, 5, 1, 1, 1, 1, 1]);
  assert.deepEqual(groups.flat(), steps);
  // Modifiers let go in another order are still one shortcut.
  assert.equal(groupSteps([down(CTRL), down(SHIFT), tap(C), up(CTRL), up(SHIFT)]).length, 1);
  // The same modifier must be let go.
  assert.equal(groupSteps([down(CTRL), tap(C), up(SHIFT)]).length, 3);
});

test('heldAtEnd finds keys a macro never lets go of', () => {
  assert.deepEqual(heldAtEnd(shortcutSteps({ ctrl: true }, C)), []);
  assert.deepEqual(heldAtEnd([down(CTRL), down(SHIFT), tap(C), up(CTRL)]), [SHIFT]);
  assert.deepEqual(heldAtEnd([down(C), tap(C)]), []);
});

test('describeMacro sums a macro up in plain words', () => {
  assert.equal(describeMacro([]), 'Empty');
  assert.equal(describeMacro([text('hi')]), 'Types "hi"');
  assert.equal(describeMacro(shortcutSteps({ ctrl: true, shift: true }, C)), 'Ctrl + Shift + C');
  assert.equal(
    describeMacro([text('hi'), tap(0x28), delay(500), down(CTRL), up(CTRL)]),
    'Types "hi", Enter, wait 500 ms, hold Left Ctrl, let go of Left Ctrl',
  );
  assert.equal(describeMacro([{ type: 'unknown', bytes: [1, 9] }]), 'Unknown step');
});

test('the recorder keeps combos and turns ordinary keys into taps', () => {
  const r = createRecorder();
  r.down(CTRL);
  r.down(CTRL); // auto-repeat
  r.down(C);
  r.up(C);
  r.up(CTRL);
  // Fast typing: the second key goes down before the first comes up.
  r.down(0x0b);
  r.down(0x0c);
  r.up(0x0b);
  r.up(0x0c);
  assert.deepEqual(r.finish(), [down(CTRL), tap(C), up(CTRL), tap(0x0b), tap(0x0c)]);
});

test('the recorder turns a lone modifier into a tap and never leaves one held', () => {
  const r = createRecorder();
  r.up(SHIFT); // held since before recording started
  r.down(0xe3);
  r.up(0xe3);
  r.down(CTRL);
  r.down(C);
  assert.deepEqual(r.finish(), [tap(0xe3), down(CTRL), tap(C), up(CTRL)]);
  assert.deepEqual(createRecorder().finish(), []);
});
