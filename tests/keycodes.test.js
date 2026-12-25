import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEY_GROUPS,
  eventCodeToKeycode,
  isBasic,
  keycodeLabel,
  macroKeycode,
  splitMods,
  withMods,
} from '../js/keycodes.js';

test('labels plain keys', () => {
  assert.deepEqual(keycodeLabel(0x0004), { short: 'A', long: 'A' });
  assert.equal(keycodeLabel(0x002a).long, 'Backspace');
  assert.equal(keycodeLabel(0x00e0).long, 'Left Ctrl');
  assert.equal(keycodeLabel(0x00a9).long, 'Volume up');
  assert.equal(keycodeLabel(0x0000).long, 'Nothing (key does nothing)');
});

test('labels the special keys this keyboard uses', () => {
  assert.equal(keycodeLabel(0x7c16).short, 'Esc ~');
  assert.match(keycodeLabel(0x7c16).long, /Esc/);
  assert.equal(keycodeLabel(0x5222).short, 'Fn');
  assert.match(keycodeLabel(0x5222).long, /hold/i);
  assert.equal(keycodeLabel(0x5201).short, 'TO(1)');
  assert.equal(keycodeLabel(0x5263).short, 'TG(3)');
  assert.equal(keycodeLabel(0x7e0a).long, 'Keyboard function 10');
  assert.equal(keycodeLabel(0x7703).short, 'M4');
  assert.equal(keycodeLabel(0x7703).long, 'Macro 4');
  assert.match(keycodeLabel(0x7827).long, /brightness up/i);
  assert.match(keycodeLabel(0x7820).long, /on\/off/i);
});

test('labels modifier combos', () => {
  assert.equal(keycodeLabel(0x1329).short, 'Ctrl+Shift+Esc');
  assert.equal(keycodeLabel(0x1329).long, 'Right Ctrl + Right Shift + Esc');
  assert.equal(keycodeLabel(0x0152).long, 'Ctrl + Up arrow');
  assert.equal(keycodeLabel(0x0f04).short, 'Ctrl+Shift+Alt+Win+A');
});

test('unknown keycodes show as a number', () => {
  assert.deepEqual(keycodeLabel(0x7c00), { short: '0x7c00', long: 'Code 0x7c00' });
  assert.deepEqual(keycodeLabel(0x00ff), { short: '0x00ff', long: 'Code 0x00ff' });
});

test('withMods adds modifiers to a plain key', () => {
  assert.equal(withMods(0x16, { ctrl: true, shift: true }), 0x0316);
  assert.equal(withMods(0x16, { alt: true, win: true }), 0x0c16);
  assert.equal(withMods(0x16, {}), 0x16);
  // Replaces the modifiers an existing combo already has.
  assert.equal(withMods(0x0316, { alt: true }), 0x0416);
  // Keys that are not plain keys are left alone.
  assert.equal(withMods(0x5222, { ctrl: true }), 0x5222);
  assert.equal(withMods(0x0000, { ctrl: true }), 0x0000);
});

test('splitMods is the reverse of withMods', () => {
  assert.deepEqual(splitMods(0x0316), {
    base: 0x16,
    ctrl: true,
    shift: true,
    alt: false,
    win: false,
    right: false,
  });
  assert.equal(splitMods(0x1329).right, true);
  assert.equal(splitMods(0x5222), null);
  assert.equal(splitMods(0x0004).base, 4);
});

test('isBasic tells plain keys from special ones', () => {
  assert.equal(isBasic(0x04), true);
  assert.equal(isBasic(0x0316), false);
  assert.equal(isBasic(0x00), false);
  assert.equal(isBasic(0x01), false);
});

test('macroKeycode', () => {
  assert.equal(macroKeycode(0), 0x7700);
  assert.equal(macroKeycode(15), 0x770f);
  assert.throws(() => macroKeycode(-1), RangeError);
});

test('picker groups hold known keys and no duplicates', () => {
  const all = KEY_GROUPS.flatMap((g) => g.codes);
  assert.ok(KEY_GROUPS.length >= 6);
  assert.equal(new Set(all).size, all.length);
  for (const code of all) {
    assert.ok(!keycodeLabel(code).short.startsWith('0x'), `no name for 0x${code.toString(16)}`);
  }
  for (const code of [0x04, 0x27, 0x4c, 0x45, 0xe0, 0xa8, 0x5222, 0x7820, 0x7c16]) {
    assert.ok(all.includes(code), `picker lacks 0x${code.toString(16)}`);
  }
  // Nothing that restarts or erases the keyboard is offered.
  assert.ok(all.every((c) => c < 0x7c00 || c === 0x7c16));
});

test('every key in the factory keymap has a name', () => {
  const factory = [
    0x7c16, 0x1e, 0x2a, 0xa8, 0x2b, 0x14, 0x31, 0xac, 0x39, 0x33, 0x34, 0x28, 0xae, 0xab, 0xe1,
    0x64, 0x36, 0x37, 0x38, 0xe5, 0x52, 0xe0, 0xe3, 0xe2, 0x2c, 0xe6, 0x5222, 0x5223, 0x50, 0x51,
    0x4f, 0x4c, 0x4b, 0x4e, 0xe7, 0x35, 0x3a, 0x45, 0x7e0a, 0x7e00, 0x46, 0x47, 0x48, 0x782a,
    0x7829, 0x7821, 0x49, 0x7826, 0x7825, 0x7e08, 0x4a, 0x4d, 0x7827, 0x7824, 0x7828, 0x7823,
    0xbe, 0xbd, 0x1329, 0x0152, 0xaa, 0xa9, 0x68, 0x69, 0x6a, 0x32,
  ];
  for (const code of factory) {
    assert.ok(!keycodeLabel(code).short.startsWith('0x'), `no name for 0x${code.toString(16)}`);
  }
});

test('eventCodeToKeycode maps what the browser reports for a pressed key', () => {
  assert.equal(eventCodeToKeycode('KeyA'), 0x04);
  assert.equal(eventCodeToKeycode('Digit0'), 0x27);
  assert.equal(eventCodeToKeycode('Digit1'), 0x1e);
  assert.equal(eventCodeToKeycode('F12'), 0x45);
  assert.equal(eventCodeToKeycode('ControlLeft'), 0xe0);
  assert.equal(eventCodeToKeycode('MetaRight'), 0xe7);
  assert.equal(eventCodeToKeycode('ArrowUp'), 0x52);
  assert.equal(eventCodeToKeycode('AudioVolumeMute'), 0xa8);
  assert.equal(eventCodeToKeycode('Nonsense'), null);
});

test('layer keys name the layer they use', () => {
  assert.equal(keycodeLabel(0x5222).long, 'Hold to use the "Windows + Fn" layer');
  assert.equal(keycodeLabel(0x5201).long, 'Switch to the "Mac" layer and stay there');
  assert.equal(keycodeLabel(0x5263).long, 'Turn the "Mac + Fn" layer on or off');
  assert.equal(keycodeLabel(0x5229).long, 'Hold to use the "Layer 9" layer');
});
