// Backup files: a full copy of what the keyboard holds, so any change made
// with this editor can be undone later, even after closing the page.

import { COLS, ROWS } from './layout.js';
import { ViaUnhandledError } from './via.js';
import { DEVICE_FILTER } from './webhid-transport.js';

export const BACKUP_FORMAT = 'gmk67-backup';
export const BACKUP_VERSION = 1;

const LIGHTING_FIELDS = ['brightness', 'effect', 'speed', 'hue', 'sat'];

const isInt = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const isKeycode = (v) => isInt(v, 0xffff);
const pad = (n) => String(n).padStart(2, '0');

/** Build the backup object from values already read off the keyboard. */
export function buildBackup({ info, keymap, encoders, macroBuffer, lighting }, now = new Date()) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: now.toISOString(),
    vendorId: DEVICE_FILTER.vendorId,
    productId: DEVICE_FILTER.productId,
    protocol: info.protocol,
    layers: info.layers,
    rows: ROWS,
    cols: COLS,
    keymap: keymap.map((layer) => [...layer]),
    encoders: encoders.map(({ ccw, cw }) => ({ ccw, cw })),
    macroBuffer: [...macroBuffer],
    lighting: lighting ? { ...lighting } : null,
  };
}

/**
 * Check that `obj` is a backup this keyboard can take.
 * `info` is the connected keyboard's `getInfo()` result.
 * Returns `{ ok: true }` or `{ ok: false, reason }` with a plain-language reason.
 */
export function validateBackup(obj, info) {
  const no = (reason) => ({ ok: false, reason });
  const damaged = (part) => no(`This backup file is damaged (${part}). Nothing was changed.`);

  if (obj === null || typeof obj !== 'object' || Array.isArray(obj) || obj.format !== BACKUP_FORMAT) {
    return no('This file is not a KeyTint backup. Nothing was changed.');
  }
  if (obj.version !== BACKUP_VERSION) {
    return no('This backup was made by a different version of the editor. Nothing was changed.');
  }
  if (obj.vendorId !== DEVICE_FILTER.vendorId || obj.productId !== DEVICE_FILTER.productId) {
    return no('This backup is from a different keyboard. Nothing was changed.');
  }
  if (obj.layers !== info.layers || obj.rows !== ROWS || obj.cols !== COLS) {
    return no('This backup does not match the layers on this keyboard. Nothing was changed.');
  }

  if (!Array.isArray(obj.keymap) || obj.keymap.length !== info.layers) return damaged('keys');
  for (let layer = 0; layer < info.layers; layer++) {
    const codes = obj.keymap[layer];
    if (!Array.isArray(codes) || codes.length !== ROWS * COLS || !codes.every(isKeycode)) {
      return damaged(`keys on layer ${layer + 1}`);
    }
  }

  if (!Array.isArray(obj.encoders) || obj.encoders.length !== info.layers) return damaged('knob');
  for (const knob of obj.encoders) {
    if (knob === null || typeof knob !== 'object' || !isKeycode(knob.ccw) || !isKeycode(knob.cw)) {
      return damaged('knob');
    }
  }

  if (
    !Array.isArray(obj.macroBuffer) ||
    obj.macroBuffer.length > info.macroBufferSize ||
    !obj.macroBuffer.every((b) => isInt(b, 255))
  ) {
    return damaged('macros');
  }

  if (obj.lighting !== null && obj.lighting !== undefined) {
    const l = obj.lighting;
    if (typeof l !== 'object' || !LIGHTING_FIELDS.every((k) => isInt(l[k], 255))) {
      return damaged('lighting');
    }
  }
  return { ok: true };
}

/** Keys that differ between two keymaps, as the writes that turn `current` into `target`. */
export function diffKeymap(current, target) {
  const changes = [];
  target.forEach((codes, layer) => {
    codes.forEach((keycode, i) => {
      if (current[layer]?.[i] !== keycode) {
        changes.push({ layer, row: Math.floor(i / COLS), col: i % COLS, keycode });
      }
    });
  });
  return changes;
}

/**
 * True when restore changes (`{ keys, knob }`) would put a restart, bootloader
 * or erase key on the keyboard (QMK 0x7C00 to 0x7C04).
 */
export const hasUnsafeKeys = ({ keys, knob }) =>
  [...keys, ...knob].some(({ keycode }) => keycode >= 0x7c00 && keycode <= 0x7c04);

/** Knob directions that differ, as the writes that turn `current` into `target`. */
export function diffEncoders(current, target) {
  const changes = [];
  target.forEach((knob, layer) => {
    if (current[layer]?.ccw !== knob.ccw) {
      changes.push({ layer, clockwise: false, keycode: knob.ccw });
    }
    if (current[layer]?.cw !== knob.cw) {
      changes.push({ layer, clockwise: true, keycode: knob.cw });
    }
  });
  return changes;
}

/**
 * The macro buffer to write so the keyboard holds the backup's macros, or
 * `null` when it already does. Its last byte is always zero, because the
 * keyboard plays no macros otherwise.
 */
export function macroRestoreBytes(current, target) {
  const buffer = new Uint8Array(current.length);
  buffer.set(target);
  buffer[buffer.length - 1] = 0;
  return buffer.every((b, i) => b === current[i]) ? null : buffer;
}

/** File name for a backup made at `now` (local time). */
export function backupFileName(now = new Date()) {
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `gmk67-backup-${date}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}

/** Read everything a backup holds from the keyboard. Makes no changes. */
export async function readBackup(client, info, now = new Date()) {
  const keymap = await client.readKeymap(info.layers, ROWS, COLS);
  const encoders = [];
  for (let layer = 0; layer < info.layers; layer++) encoders.push(await client.getEncoder(layer));
  const macroBuffer = await client.readMacroBuffer(info.macroBufferSize);
  let lighting = null;
  try {
    lighting = await client.getLighting();
  } catch (err) {
    if (!(err instanceof ViaUnhandledError)) throw err;
  }
  return buildBackup({ info, keymap, encoders, macroBuffer, lighting }, now);
}

/**
 * Write key and knob changes (from `diffKeymap` and `diffEncoders`) to the
 * keyboard, checking each one. Resolves with how many were written.
 * `onProgress(done, total)` is called after each write.
 */
export async function applyRestore(client, { keys = [], knob = [] }, onProgress = () => {}) {
  const total = keys.length + knob.length;
  let done = 0;
  const check = (back, keycode) => {
    if (back !== keycode) {
      throw new Error(`The keyboard did not keep a change (${done} of ${total} were written).`);
    }
    onProgress(++done, total);
  };
  for (const { layer, row, col, keycode } of keys) {
    check(await client.setKey(layer, row, col, keycode), keycode);
  }
  for (const { layer, clockwise, keycode } of knob) {
    check(await client.setEncoder(layer, clockwise, keycode), keycode);
  }
  return done;
}

export const sameLighting = (a, b) =>
  Boolean(a && b) && LIGHTING_FIELDS.every((k) => a[k] === b[k]);

/** Apply lighting from a backup and store it in the keyboard's memory. */
export async function restoreLighting(client, lighting) {
  await client.setEffect(lighting.effect);
  await client.setBrightness(lighting.brightness);
  await client.setSpeed(lighting.speed);
  await client.setColor(lighting.hue, lighting.sat);
  await client.saveLighting();
}
