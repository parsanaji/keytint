// Where each key sits on the GMK67 V2 and which matrix position it uses.
//
// No public layout file exists for this board, so this was rebuilt from the
// keymap read off the keyboard. Sizes are in key units (1 = one letter key).
// The matrix is not tidy: the last key of the Shift row is wired as row 3.

export const ROWS = 6;
export const COLS = 16;

export const LAYER_NAMES = ['Windows', 'Mac', 'Windows + Fn', 'Mac + Fn'];

/** Index of a matrix position inside one layer of the keymap. */
export const keyIndex = (row, col) => row * COLS + col;

/** Lay keys out left to right. Each item is [row, col, width] or a gap width. */
function line(y, items) {
  const keys = [];
  let x = 0;
  for (const item of items) {
    if (typeof item === 'number') {
      x += item;
      continue;
    }
    const [row, col, w = 1] = item;
    keys.push({ row, col, x, y, w });
    x += w;
  }
  return keys;
}

/** `count` one-unit keys on `row`, starting at column `from`. */
const run = (row, from, count) => Array.from({ length: count }, (_, i) => [row, from + i]);

export const LAYOUT = [
  // Esc, 1 to =, Backspace. The knob takes the last unit.
  ...line(0, [[0, 0], ...run(1, 1, 12), [1, 13, 2]]),
  // Tab, Q to ], backslash, one extra key.
  ...line(1, [[2, 0, 1.5], ...run(2, 1, 12), [2, 13, 1.5], [2, 14]]),
  // Caps Lock, A to ', Enter, one extra key.
  ...line(2, [[3, 0, 1.75], ...run(3, 1, 11), [3, 13, 2.25], [3, 14]]),
  // Shift, Z to /, Shift, Up, one extra key.
  ...line(3, [[4, 0, 2.25], ...run(4, 2, 10), [4, 13, 1.75], [4, 14], [3, 15]]),
  // Ctrl, Win, Alt, Space, Alt, Fn, a gap, then the arrows.
  ...line(4, [[5, 0, 1.25], [5, 1, 1.25], [5, 2, 1.25], [5, 5, 6.25], [5, 9], [5, 10], 1, ...run(5, 13, 3)]),
];

/** The knob: its position, and the matrix position of pressing it. */
export const ENCODER = { row: 1, col: 14, x: 15, y: 0, w: 1 };
