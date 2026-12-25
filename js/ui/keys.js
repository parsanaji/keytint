// Keys tab: a picture of the keyboard. Click a key, choose what it should do,
// press "Set key".
//
// Unlike lighting, the keyboard stores a key change at once, so nothing is
// written until "Set key" (or "Put back") is pressed.

import { ViaUnhandledError } from '../via.js';
import { ENCODER, LAYER_NAMES, LAYOUT, keyIndex } from '../layout.js';
import {
  KEY_GROUPS,
  eventCodeToKeycode,
  isBasic,
  keycodeLabel,
  macroKeycode,
  splitMods,
  withMods,
} from '../keycodes.js';
import { describeMacro } from '../macros.js';

const UNITS_WIDE = 16;
const UNITS_HIGH = 5;
const MODS = [
  ['ctrl', 'Ctrl'],
  ['shift', 'Shift'],
  ['alt', 'Alt'],
  ['win', 'Win'],
];
const KNOB_ACTIONS = [
  ['ccw', 'Turn left'],
  ['cw', 'Turn right'],
  ['press', 'Press'],
];

const TEMPLATE = `
  <div class="layer-bar" role="group" aria-label="Layer"></div>
  <p class="muted layer-hint" data-layer-hint></p>
  <div class="board" role="group" aria-label="Keyboard. Choose a key to change it."></div>

  <p class="card pick-first" data-empty>Click a key above to change what it does. The round one is the knob.</p>

  <section class="card editor" data-editor hidden>
    <div class="editor-head">
      <div>
        <h2 data-title></h2>
        <p class="muted" data-current></p>
      </div>
      <button type="button" class="btn" data-reset hidden></button>
    </div>
    <div class="segments" role="group" aria-label="Knob action" data-knob hidden></div>

    <div class="editor-tools">
      <input type="search" name="key-search" data-search placeholder="Search keys, e.g. volume" aria-label="Search keys">
      <button type="button" class="btn" data-capture aria-pressed="false">Press the key you want</button>
      <fieldset class="mods" data-mods>
        <legend>Hold with it:</legend>
      </fieldset>
    </div>

    <div class="key-groups" data-groups></div>
    <p class="muted" data-none hidden>No key matches that search.</p>

    <div class="apply-row">
      <p data-draft aria-live="polite"></p>
      <button type="button" class="btn primary" data-apply disabled>Set key</button>
    </div>
  </section>
`;

/**
 * Build the Keys tab inside `root`.
 * `keymap` and `encoders` are what the keyboard held at connect; "Put back"
 * returns a key to them. `beforeStore` runs before every write.
 * Returns `{ update(keymap, encoders), updateMacros(macros), carryMacro(n), destroy() }`.
 */
export function mountKeys(
  root,
  client,
  { keymap, encoders, macroCount = 0, toast = () => {}, onLost = () => {}, beforeStore = () => {} },
) {
  const copy = (km, enc) => ({ keymap: km.map((l) => [...l]), encoders: enc.map((e) => ({ ...e })) });
  const original = copy(keymap, encoders);
  let now = copy(keymap, encoders);
  let layer = 0;
  let selected = null; // { row, col } for a key, { knob: 'ccw' | 'cw' | 'press' } for the knob
  let draft = null; // The keycode chosen in the picker, not yet written.
  let carry = null; // A macro chosen on the Macros tab, waiting for its key.
  let capturing = false;
  let busy = false;
  let alive = true;

  root.innerHTML = TEMPLATE;
  const q = (sel) => root.querySelector(sel);
  const board = q('.board');
  const search = q('[data-search]');
  const captureBtn = q('[data-capture]');
  const applyBtn = q('[data-apply]');
  const resetBtn = q('[data-reset]');

  function button(className, text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  // --- What a key or knob action holds ---

  /** Matrix position of a selection, or null for turning the knob. */
  function matrixOf(sel) {
    if (sel.knob === 'press') return ENCODER;
    return sel.knob ? null : sel;
  }
  function read(from, onLayer, sel) {
    const at = matrixOf(sel);
    return at ? from.keymap[onLayer][keyIndex(at.row, at.col)] : from.encoders[onLayer][sel.knob];
  }
  function remember(onLayer, sel, code) {
    const at = matrixOf(sel);
    if (at) now.keymap[onLayer][keyIndex(at.row, at.col)] = code;
    else now.encoders[onLayer][sel.knob] = code;
  }
  const changed = (onLayer, sel) => read(now, onLayer, sel) !== read(original, onLayer, sel);

  // --- Building the page ---

  const layerButtons = now.keymap.map((_, n) => {
    const b = button('segment', LAYER_NAMES[n] ?? `Layer ${n}`, () => {
      layer = n;
      resetDraft();
      paint();
    });
    q('.layer-bar').append(b);
    return b;
  });

  const caps = [...LAYOUT, { ...ENCODER, isKnob: true }].map((key) => {
    const b = button(key.isKnob ? 'key knob' : 'key', '', () => {
      selected = key.isKnob ? { knob: 'cw' } : { row: key.row, col: key.col };
      resetDraft();
      paint();
    });
    b.style.left = `${(key.x / UNITS_WIDE) * 100}%`;
    b.style.top = `${(key.y / UNITS_HIGH) * 100}%`;
    b.style.width = `${(key.w / UNITS_WIDE) * 100}%`;
    b.style.height = `${100 / UNITS_HIGH}%`;
    const face = document.createElement('span');
    face.className = 'key-face';
    b.append(face);
    board.append(b);
    return { key, el: b, face };
  });

  const knobButtons = KNOB_ACTIONS.map(([action, name]) => {
    const b = button('segment', name, () => {
      selected = { knob: action };
      resetDraft();
      paint();
    });
    q('[data-knob]').append(b);
    return { action, el: b };
  });

  const modBoxes = MODS.map(([name, text]) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.name = `mod-${name}`;
    box.addEventListener('change', () => {
      if (draft !== null) draft = withMods(draft, checkedMods());
      paint();
    });
    label.append(box, ` ${text}`);
    q('[data-mods]').append(label);
    return { name, box };
  });
  const checkedMods = () => Object.fromEntries(modBoxes.map(({ name, box }) => [name, box.checked]));

  const options = [];
  const macroCodes = Array.from({ length: macroCount }, (_, n) => macroKeycode(n));
  const groups = macroCount ? [...KEY_GROUPS, { name: 'Macros', codes: macroCodes }] : KEY_GROUPS;
  for (const group of groups) {
    const section = document.createElement('section');
    const title = document.createElement('h3');
    title.textContent = group.name;
    const list = document.createElement('div');
    list.className = 'key-options';
    section.append(title, list);
    const items = group.codes.map((code) => {
      const { short, long } = keycodeLabel(code);
      // One-character names are clear enough alone; the rest get the full name.
      const b = button('key-option', long.length > 2 && short.length > 1 ? long : short || long, () => {
        carry = null;
        draft = withMods(code, checkedMods());
        paint();
      });
      b.title = long;
      list.append(b);
      return { code, el: b, text: `${short} ${long} ${group.name}`.toLowerCase() };
    });
    options.push({ section, items });
    q('[data-groups]').append(section);
  }

  // --- Choosing ---

  function resetDraft() {
    draft = carry;
    capturing = false;
    for (const { box } of modBoxes) box.checked = false;
  }

  search.addEventListener('input', () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let any = false;
    for (const { section, items } of options) {
      let shown = 0;
      for (const { el, text } of items) {
        el.hidden = !words.every((w) => text.includes(w));
        if (!el.hidden) shown++;
      }
      section.hidden = shown === 0;
      any ||= shown > 0;
    }
    q('[data-none]').hidden = any;
  });

  function choose(code) {
    carry = null;
    draft = code;
    const parts = splitMods(code);
    for (const { name, box } of modBoxes) box.checked = Boolean(parts?.[name]);
    capturing = false;
    paint();
  }

  captureBtn.addEventListener('click', () => {
    capturing = !capturing;
    paint();
  });
  captureBtn.addEventListener('blur', () => {
    if (!capturing) return;
    capturing = false;
    paint();
  });
  captureBtn.addEventListener('keydown', (e) => {
    if (!capturing) return;
    e.preventDefault();
    const code = eventCodeToKeycode(e.code);
    // A modifier may be the start of a combo, so wait for it to be released.
    if (e.repeat || code === null || (code >= 0xe0 && code <= 0xe7)) return;
    choose(
      withMods(code, { ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, win: e.metaKey }),
    );
  });
  captureBtn.addEventListener('keyup', (e) => {
    // Also stops Space or Enter from clicking the button after a capture.
    e.preventDefault();
    if (!capturing) return;
    const code = eventCodeToKeycode(e.code);
    if (code >= 0xe0 && code <= 0xe7) choose(code);
  });

  // --- Writing ---

  async function store(code) {
    if (busy || !selected) return;
    const sel = selected;
    const onLayer = layer;
    busy = true;
    paint();
    try {
      await beforeStore();
      const at = matrixOf(sel);
      const back = at
        ? await client.setKey(onLayer, at.row, at.col, code)
        : await client.setEncoder(onLayer, sel.knob === 'cw', code);
      if (!alive) return;
      remember(onLayer, sel, back);
      carry = null;
      resetDraft();
      if (back === code) toast(`Saved: ${keycodeLabel(back).long}.`, 'ok');
      else toast('The keyboard did not accept that key.', 'error');
    } catch (err) {
      if (!alive) return;
      if (err instanceof ViaUnhandledError) {
        toast('The keyboard refused that change.', 'error');
      } else {
        toast('Lost contact with the keyboard.', 'error');
        onLost(err);
      }
    } finally {
      busy = false;
      if (alive) paint();
    }
  }
  applyBtn.addEventListener('click', () => draft !== null && store(draft));
  resetBtn.addEventListener('click', () => store(read(original, layer, selected)));

  // --- Painting ---

  function paint() {
    layerButtons.forEach((b, n) => b.setAttribute('aria-pressed', String(n === layer)));
    q('[data-layer-hint]').textContent =
      layer >= 2
        ? 'What keys do while Fn is held.'
        : `What keys do in ${LAYER_NAMES[layer] ?? 'this'} mode.`;

    for (const { key, el, face } of caps) {
      const sel = key.isKnob ? { knob: 'press' } : key;
      const { short, long } = keycodeLabel(read(now, layer, sel));
      const isChanged = key.isKnob
        ? KNOB_ACTIONS.some(([action]) => changed(layer, { knob: action }))
        : changed(layer, sel);
      const isSelected = key.isKnob
        ? Boolean(selected?.knob)
        : selected?.row === key.row && selected?.col === key.col;
      face.textContent = key.isKnob ? 'Knob' : short;
      face.classList.toggle('is-long', !key.isKnob && short.length > 5);
      const name = key.isKnob ? 'Knob' : long;
      el.title = isChanged ? `${name} (changed)` : name;
      el.setAttribute('aria-label', el.title);
      el.setAttribute('aria-pressed', String(isSelected));
      el.classList.toggle('is-changed', isChanged);
    }

    q('[data-empty]').hidden = Boolean(selected);
    q('[data-empty]').textContent =
      carry === null
        ? 'Click a key above to change what it does. The round one is the knob.'
        : `Click the key that should play ${keycodeLabel(carry).long}. To keep the key's normal job, choose a "+ Fn" layer first: the macro then plays while Fn is held.`;
    q('[data-editor]').hidden = !selected;
    if (!selected) return;

    const current = read(now, layer, selected);
    const before = read(original, layer, selected);
    const layerName = LAYER_NAMES[layer] ?? `Layer ${layer}`;
    if (selected.knob) {
      const action = KNOB_ACTIONS.find(([a]) => a === selected.knob)[1];
      q('[data-title]').textContent = `Knob: ${action.toLowerCase()}`;
    } else {
      // Name the key by what is printed on it, which is its Windows-layer job.
      const printed = original.keymap[0][keyIndex(selected.row, selected.col)];
      q('[data-title]').textContent = `${keycodeLabel(printed).long} key`;
    }
    q('[data-current]').textContent = `On ${layerName} it does: ${keycodeLabel(current).long}`;
    q('[data-knob]').hidden = !selected.knob;
    for (const { action, el } of knobButtons) {
      el.setAttribute('aria-pressed', String(action === selected.knob));
    }

    resetBtn.hidden = current === before;
    resetBtn.textContent = `Put back: ${keycodeLabel(before).long}`;
    resetBtn.disabled = busy;

    captureBtn.setAttribute('aria-pressed', String(capturing));
    captureBtn.textContent = capturing ? 'Press a key now…' : 'Press the key you want';

    const base = draft === null ? null : (splitMods(draft)?.base ?? draft);
    q('[data-mods]').disabled = draft !== null && !isBasic(base);
    for (const { items } of options) {
      for (const { code, el } of items) el.setAttribute('aria-pressed', String(code === base));
    }

    const same = draft === current;
    q('[data-draft]').textContent =
      draft === null
        ? 'Choose a key from the list.'
        : same
          ? `It already does: ${keycodeLabel(draft).long}`
          : `New: ${keycodeLabel(draft).long}`;
    applyBtn.disabled = busy || draft === null || same;
    applyBtn.textContent = busy ? 'Saving…' : 'Set key';
  }

  paint();

  return {
    /** Show new contents, for example after a restore. */
    update(newKeymap, newEncoders) {
      now = copy(newKeymap, newEncoders);
      paint();
    },
    /** Show what each macro does in the picker. */
    updateMacros(macros) {
      for (const { items } of options) {
        for (const item of items) {
          const n = macroCodes.indexOf(item.code);
          if (n < 0) continue;
          const name = keycodeLabel(item.code).long;
          const summary = describeMacro(macros[n] ?? []);
          item.el.textContent = `${name}: ${summary}`;
          item.el.title = item.el.textContent;
          item.text = `m${n + 1} ${name} macros ${summary}`.toLowerCase();
        }
      }
    },
    /** Ask for the key that should play macro `n`. */
    carryMacro(n) {
      carry = macroKeycode(n);
      selected = null;
      search.value = '';
      search.dispatchEvent(new Event('input'));
      resetDraft();
      paint();
    },
    destroy() {
      alive = false;
      root.replaceChildren();
    },
  };
}
