import test from 'node:test';
import assert from 'node:assert/strict';
import { hsvBytesToCss, wheelPointToHueSat, hueSatToWheelPoint } from '../js/color.js';
import { EFFECTS, effectName } from '../js/effects.js';

test('hsvBytesToCss converts keyboard color bytes', () => {
  assert.equal(hsvBytesToCss(0, 255), 'rgb(255, 0, 0)');
  assert.equal(hsvBytesToCss(85, 255), 'rgb(0, 255, 0)');
  assert.equal(hsvBytesToCss(170, 255), 'rgb(0, 0, 255)');
  assert.equal(hsvBytesToCss(0, 0), 'rgb(255, 255, 255)');
  assert.equal(hsvBytesToCss(0, 255, 0), 'rgb(0, 0, 0)');
});

test('wheel center is white, outside is null', () => {
  assert.equal(wheelPointToHueSat(0, 0, 100).sat, 0);
  assert.equal(wheelPointToHueSat(101, 0, 100), null);
  assert.equal(wheelPointToHueSat(80, 80, 100), null);
});

test('wheel edge at 3 o\'clock is hue 0, full saturation', () => {
  assert.deepEqual(wheelPointToHueSat(100, 0, 100), { hue: 0, sat: 255 });
});

test('wheel point round trip', () => {
  for (const [hue, sat] of [[182, 255], [40, 128], [0, 255], [254, 10]]) {
    const { x, y } = hueSatToWheelPoint(hue, sat, 100);
    const back = wheelPointToHueSat(x, y, 100);
    assert.ok(back, `point for ${hue},${sat} is inside the wheel`);
    assert.ok(Math.abs(back.hue - hue) <= 1, `hue ${back.hue} vs ${hue}`);
    assert.ok(Math.abs(back.sat - sat) <= 1, `sat ${back.sat} vs ${sat}`);
  }
});

test('effect names', () => {
  assert.equal(EFFECTS[0], 'Off');
  assert.equal(EFFECTS[1], 'Solid Color');
  assert.equal(effectName(1), 'Solid Color');
  assert.equal(effectName(999), 'Effect 999');
});
