import test from 'node:test';
import assert from 'node:assert/strict';
import { COLS, ENCODER, LAYER_NAMES, LAYOUT, ROWS, keyIndex } from '../js/layout.js';

test('layout has the 66 keys plus the knob', () => {
  assert.equal(LAYOUT.length, 66);
  assert.equal(ROWS, 6);
  assert.equal(COLS, 16);
  assert.deepEqual(ENCODER, { row: 1, col: 14, x: 15, y: 0, w: 1 });
});

test('no two keys share a matrix position', () => {
  const seen = new Set([`${ENCODER.row},${ENCODER.col}`]);
  for (const k of LAYOUT) {
    const id = `${k.row},${k.col}`;
    assert.ok(!seen.has(id), `duplicate ${id}`);
    seen.add(id);
    assert.ok(k.row >= 0 && k.row < ROWS && k.col >= 0 && k.col < COLS, `off matrix ${id}`);
  }
});

test('no two keys overlap', () => {
  const all = [...LAYOUT, ENCODER];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      if (a.y !== b.y) continue;
      const apart = a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9;
      assert.ok(apart, `r${a.row}c${a.col} overlaps r${b.row}c${b.col}`);
    }
  }
});

test('every row is 16 units wide', () => {
  const all = [...LAYOUT, ENCODER];
  for (let y = 0; y < 5; y++) {
    const row = all.filter((k) => k.y === y);
    assert.equal(Math.min(...row.map((k) => k.x)), 0, `row ${y} start`);
    assert.equal(Math.max(...row.map((k) => k.x + k.w)), 16, `row ${y} end`);
  }
  assert.ok(all.every((k) => k.y >= 0 && k.y <= 4));
});

test('only the bottom row has a gap', () => {
  const all = [...LAYOUT, ENCODER];
  for (let y = 0; y < 5; y++) {
    const used = all.filter((k) => k.y === y).reduce((sum, k) => sum + k.w, 0);
    assert.equal(used, y === 4 ? 15 : 16, `row ${y}`);
  }
});

test('keys sit where the factory keymap says', () => {
  const at = (row, col) => LAYOUT.find((k) => k.row === row && k.col === col);
  assert.deepEqual(at(0, 0), { row: 0, col: 0, x: 0, y: 0, w: 1 }); // Esc
  assert.equal(at(1, 13).w, 2); // Backspace
  assert.equal(at(3, 13).w, 2.25); // Enter
  assert.equal(at(4, 0).w, 2.25); // Left Shift
  assert.equal(at(5, 5).w, 6.25); // Space
  assert.deepEqual(at(3, 15), { row: 3, col: 15, x: 15, y: 3, w: 1 }); // end of the Shift row
  assert.deepEqual(at(5, 15), { row: 5, col: 15, x: 15, y: 4, w: 1 }); // Right arrow
  // Matrix positions the board has no key on.
  for (const [row, col] of [[4, 1], [3, 12], [4, 12], [5, 3]]) assert.equal(at(row, col), undefined);
});

test('keyIndex and layer names', () => {
  assert.equal(keyIndex(2, 14), 46);
  assert.deepEqual(LAYER_NAMES, ['Windows', 'Mac', 'Windows + Fn', 'Mac + Fn']);
});
