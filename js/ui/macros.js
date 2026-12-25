// Macros tab: pick a slot, build its steps, press "Save macros to keyboard".
//
// All edits stay in the page until saved, because the keyboard stores every
// macro in one buffer that is written as a whole.

import { ViaUnhandledError } from '../via.js';
import { KEY_GROUPS, eventCodeToKeycode, keycodeLabel, macroKeycode } from '../keycodes.js';
import {
  MAX_CODE,
  MAX_DELAY,
  MIN_CODE,
  createRecorder,
  decodeMacros,
  describeGroup,
  describeMacro,
  encodeMacros,
  groupSteps,
  heldAtEnd,
  macrosSize,
  shortcutSteps,
  textSteps,
} from '../macros.js';

const MODS = [
  ['ctrl', 'Ctrl'],
  ['shift', 'Shift'],
  ['alt', 'Alt'],
  ['win', 'Win'],
];
const KEY_C = 0x06;

const TEMPLATE = `
  <p class="card notice" data-unfinished hidden>The last save was cut off, so macros are switched off on the keyboard. Check them, then press "Save macros to keyboard".</p>
  <div class="macro-grid">
    <div class="card slots" role="group" aria-label="Macros"></div>

    <section class="card editor">
      <div class="editor-head">
        <h2 data-title></h2>
        <button type="button" class="btn" data-clear>Clear this macro</button>
      </div>

      <p class="muted" data-empty>Nothing yet. Add a first step below.</p>
      <ol class="macro-steps" data-steps></ol>
      <p class="notice" data-held hidden>
        <span data-held-text></span>
        <button type="button" class="link" data-release>Let go at the end</button>
      </p>

      <div class="add-step">
        <h3>Type text</h3>
        <form class="add-row" data-add-text>
          <textarea name="macro-text" rows="2" aria-label="Text to type" placeholder="Text the key should type"></textarea>
          <button class="btn">Add text</button>
        </form>
        <p class="muted">Typed as on a US keyboard. Do not store passwords: anyone with this keyboard or a backup file can read them.</p>
      </div>

      <div class="add-step">
        <h3>Press a shortcut</h3>
        <form class="add-row" data-add-shortcut>
          <fieldset class="mods" data-mods><legend>Hold:</legend></fieldset>
          <select name="macro-key" aria-label="Key to press"></select>
          <button class="btn" data-shortcut-go></button>
        </form>
      </div>

      <div class="add-step">
        <h3>Record keys</h3>
        <div class="add-row">
          <button type="button" class="btn" data-record aria-pressed="false">Record keys</button>
          <p class="muted" data-record-text aria-live="polite"></p>
        </div>
      </div>

      <div class="add-step">
        <h3>Wait</h3>
        <form class="add-row" data-add-delay>
          <label><input type="number" name="macro-delay" min="1" max="${MAX_DELAY}" step="1" value="500" required> milliseconds</label>
          <button class="btn">Add pause</button>
        </form>
      </div>

      <div class="apply-row">
        <p class="muted" data-assign-hint></p>
        <button type="button" class="btn" data-assign></button>
      </div>
    </section>
  </div>

  <div class="savebar" data-bar>
    <div class="save-msg">
      <p data-message aria-live="polite"></p>
      <progress data-meter aria-label="Macro memory used"></progress>
      <span class="muted" data-used></span>
    </div>
    <button type="button" class="btn" data-undo>Undo changes</button>
    <button type="button" class="btn primary" data-save>Save macros to keyboard</button>
  </div>
`;

/**
 * Build the Macros tab inside `root`.
 * `macroBuffer` is what the keyboard holds, `info` its `getInfo()` result and
 * `draft` unsaved macros kept from before a disconnect (or `null`).
 * `onSaved(macros)` runs with the macros the keyboard holds, at first and
 * after each change; `onAssign(n)` when macro `n` should be put on a key.
 * Returns `{ update(macroBuffer), draft(), destroy() }`.
 */
export function mountMacros(
  root,
  client,
  {
    macroBuffer,
    info,
    draft = null,
    toast = () => {},
    onLost = () => {},
    beforeStore = () => {},
    onSaved = () => {},
    onAssign = () => {},
  },
) {
  const copy = (list) => structuredClone(list);
  let saved = [];
  let macros = []; // What the page shows, saved or not.
  let unfinished = false;
  let slot = 0;
  let recorder = null;
  let busy = false;
  let alive = true;

  root.innerHTML = TEMPLATE;
  const q = (sel) => root.querySelector(sel);
  const textBox = q('[name="macro-text"]');
  const keySelect = q('[name="macro-key"]');
  const delayBox = q('[name="macro-delay"]');
  const recordBtn = q('[data-record]');
  const stepList = q('[data-steps]');

  function load(buffer) {
    const bytes = Uint8Array.from(buffer);
    const end = bytes.length - 1;
    unfinished = bytes[end] !== 0;
    bytes[end] = 0;
    saved = decodeMacros(bytes, info.macroCount);
    macros = copy(saved);
    onSaved(saved);
  }

  const encoded = (list) => encodeMacros(list, info.macroCount).join();
  const isDirty = () => encoded(macros) !== encoded(saved);
  const tooLong = () => macrosSize(macros) - info.macroBufferSize;

  function button(className, text, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  // --- Building the page ---

  const slots = Array.from({ length: info.macroCount }, (_, n) => {
    const b = button('slot', '', () => {
      stopRecording();
      slot = n;
      paint();
    });
    const name = document.createElement('strong');
    name.textContent = keycodeLabel(macroKeycode(n)).long;
    const summary = document.createElement('span');
    b.append(name, summary);
    q('.slots').append(b);
    return { el: b, summary };
  });

  const modBoxes = MODS.map(([name, text]) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.name = `macro-${name}`;
    box.checked = name === 'ctrl';
    label.append(box, ` ${text}`);
    q('[data-mods]').append(label);
    return { name, text, box };
  });
  for (const group of KEY_GROUPS) {
    const codes = group.codes.filter((c) => c >= MIN_CODE && c <= MAX_CODE);
    if (!codes.length) continue;
    const list = document.createElement('optgroup');
    list.label = group.name;
    for (const code of codes) list.append(new Option(keycodeLabel(code).long, String(code)));
    keySelect.append(list);
  }
  keySelect.value = String(KEY_C);

  function paintShortcutButton() {
    const held = modBoxes.filter(({ box }) => box.checked).map(({ text }) => text);
    const key = keycodeLabel(Number(keySelect.value)).long;
    q('[data-shortcut-go]').textContent = `Add ${[...held, key].join(' + ')}`;
  }
  q('[data-add-shortcut]').addEventListener('change', paintShortcutButton);
  paintShortcutButton();

  // --- Editing ---

  function setSteps(steps) {
    // Neighboring text is one step, as the keyboard stores it.
    const merged = [];
    for (const step of steps) {
      const last = merged[merged.length - 1];
      if (step.type === 'text' && last?.type === 'text') last.text += step.text;
      else merged.push({ ...step });
    }
    macros[slot] = merged;
    paint();
  }
  const addSteps = (steps) => setSteps([...macros[slot], ...steps]);

  function onSubmit(sel, run) {
    q(sel).addEventListener('submit', (e) => {
      e.preventDefault();
      if (busy) return;
      stopRecording();
      run();
    });
  }
  onSubmit('[data-add-text]', () => {
    try {
      const steps = textSteps(textBox.value);
      if (!steps.length) return textBox.focus();
      addSteps(steps);
      textBox.value = '';
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  onSubmit('[data-add-shortcut]', () => {
    const mods = Object.fromEntries(modBoxes.map(({ name, box }) => [name, box.checked]));
    addSteps(shortcutSteps(mods, Number(keySelect.value)));
  });
  onSubmit('[data-add-delay]', () => addSteps([{ type: 'delay', ms: Number(delayBox.value) }]));

  q('[data-clear]').addEventListener('click', () => {
    stopRecording();
    setSteps([]);
  });
  q('[data-release]').addEventListener('click', () => {
    addSteps(heldAtEnd(macros[slot]).reverse().map((code) => ({ type: 'up', code })));
  });
  q('[data-undo]').addEventListener('click', () => {
    stopRecording();
    macros = copy(saved);
    paint();
  });

  // --- Recording ---

  function stopRecording() {
    if (!recorder) return;
    const steps = recorder.finish();
    recorder = null;
    if (steps.length) addSteps(steps);
    else paint();
  }
  recordBtn.addEventListener('click', () => {
    if (recorder) return stopRecording();
    recorder = createRecorder();
    paint();
  });
  recordBtn.addEventListener('blur', stopRecording);
  recordBtn.addEventListener('keydown', (e) => {
    if (!recorder) return;
    e.preventDefault();
    const code = eventCodeToKeycode(e.code);
    if (code !== null && !e.repeat) recorder.down(code);
  });
  recordBtn.addEventListener('keyup', (e) => {
    if (!recorder) return;
    e.preventDefault(); // Space would otherwise click the button.
    const code = eventCodeToKeycode(e.code);
    if (code !== null) recorder.up(code);
  });

  // --- Saving ---

  async function save() {
    stopRecording();
    if (busy || tooLong() > 0) return false;
    busy = true;
    paint();
    try {
      await beforeStore();
      const back = await client.writeMacros(macros, info);
      if (!alive) return false;
      load(back);
      toast('Macros saved to the keyboard.', 'ok');
      return true;
    } catch (err) {
      if (!alive) return false;
      if (err instanceof ViaUnhandledError) {
        toast('The keyboard refused the macros.', 'error');
      } else if (/did not keep|already being saved/i.test(err.message)) {
        unfinished = /did not keep/i.test(err.message);
        toast(err.message, 'error');
      } else {
        toast('Lost contact with the keyboard.', 'error');
        onLost(err);
      }
      return false;
    } finally {
      busy = false;
      if (alive) paint();
    }
  }
  q('[data-save]').addEventListener('click', save);
  q('[data-assign]').addEventListener('click', async () => {
    stopRecording();
    const n = slot;
    if ((isDirty() || unfinished) && !(await save())) return;
    onAssign(n);
  });

  // --- Painting ---

  function paintSteps() {
    const groups = groupSteps(macros[slot]);
    const replaceGroups = (list) => setSteps(list.flat());
    const move = (from, to) => {
      const list = [...groups];
      list.splice(to, 0, ...list.splice(from, 1));
      replaceGroups(list);
    };
    stepList.replaceChildren(
      ...groups.map((group, i) => {
        const row = document.createElement('li');
        const words = describeGroup(group);
        if (group[0].type === 'text') {
          const input = document.createElement('input');
          input.type = 'text';
          input.name = `macro-step-${i}`;
          input.value = group[0].text;
          input.setAttribute('aria-label', `Step ${i + 1}: text to type`);
          input.addEventListener('change', () => {
            try {
              const steps = textSteps(input.value);
              if (!steps.length) throw new RangeError('Use the × button to remove a step.');
              if (steps.length === 1 && steps[0].type === 'text') {
                group[0].text = steps[0].text;
                // Not a full repaint: that would swallow a click on another row.
                paintStatus();
              } else {
                // A pasted tab became a key press, so this is now several steps.
                replaceGroups(groups.map((g) => (g === group ? steps : g)));
              }
            } catch (err) {
              input.value = group[0].text;
              toast(err.message, 'error');
            }
          });
          row.append(input);
        } else {
          const text = document.createElement('span');
          text.textContent = words;
          row.append(text);
        }
        const up = button('btn icon', '↑', () => move(i, i - 1));
        const down = button('btn icon', '↓', () => move(i, i + 1));
        const remove = button('btn icon', '×', () => replaceGroups(groups.filter((g) => g !== group)));
        up.disabled = busy || i === 0;
        down.disabled = busy || i === groups.length - 1;
        remove.disabled = busy;
        up.setAttribute('aria-label', `Move up: ${words}`);
        down.setAttribute('aria-label', `Move down: ${words}`);
        remove.setAttribute('aria-label', `Remove: ${words}`);
        row.append(up, down, remove);
        return row;
      }),
    );
  }

  function statusMessage(dirty, over) {
    if (over > 0) return `Too long by ${over} bytes. Shorten or clear a macro to save.`;
    if (dirty) return 'You have macro changes that are not on the keyboard yet.';
    if (unfinished) return 'Macros are switched off until you save.';
    return 'These macros are on the keyboard.';
  }

  function paintStatus() {
    slots.forEach(({ el, summary }, n) => {
      summary.textContent = describeMacro(macros[n]);
      el.setAttribute('aria-pressed', String(n === slot));
      el.classList.toggle('is-empty', !macros[n].length);
    });

    const dirty = isDirty();
    const over = tooLong();
    const used = macrosSize(macros);
    q('[data-unfinished]').hidden = !unfinished;
    q('[data-bar]').dataset.dirty = String(dirty || unfinished);
    q('[data-message]').textContent = statusMessage(dirty, over);
    const meter = q('[data-meter]');
    meter.max = info.macroBufferSize;
    meter.value = Math.min(used, info.macroBufferSize);
    q('[data-used]').textContent = `${used} of ${info.macroBufferSize} bytes used`;
    q('[data-undo]').disabled = busy || !dirty;
    q('[data-save]').disabled = busy || over > 0 || !(dirty || unfinished);
    q('[data-save]').textContent = busy ? 'Saving…' : 'Save macros to keyboard';

    const empty = !macros[slot].length;
    const assign = q('[data-assign]');
    assign.disabled = busy || empty || over > 0;
    assign.textContent = dirty || unfinished ? 'Save and put on a key…' : 'Put on a key…';
    q('[data-assign-hint]').textContent = empty
      ? 'Add a step, then choose the key that plays it.'
      : 'Choose the key that plays this macro.';
  }

  function paint() {
    const steps = macros[slot];
    q('[data-title]').textContent = keycodeLabel(macroKeycode(slot)).long;
    q('[data-clear]').hidden = !steps.length;
    q('[data-empty]').hidden = steps.length > 0;

    const held = heldAtEnd(steps);
    q('[data-held]').hidden = !held.length;
    q('[data-held-text]').textContent = held.length
      ? `Still held down when this macro ends: ${held.map((c) => keycodeLabel(c).long).join(', ')}.`
      : '';

    recordBtn.setAttribute('aria-pressed', String(Boolean(recorder)));
    recordBtn.textContent = recorder ? 'Stop recording' : 'Record keys';
    q('[data-record-text]').textContent = recorder
      ? 'Press keys now. Click Stop when done.'
      : 'Records which keys you press, not how fast. Windows keeps some combos, such as Win + L, for itself: add those as a shortcut.';

    paintSteps();
    const controls =
      '.add-step button, .add-step input, .add-step select, .add-step textarea, .macro-steps input, [data-clear], [data-release], .slot';
    for (const el of root.querySelectorAll(controls)) el.disabled = busy;
    paintStatus();
  }

  load(macroBuffer);
  if (draft?.length === info.macroCount) macros = copy(draft);
  paint();

  return {
    /** Show new contents, for example after a restore. Drops unsaved edits. */
    update(newBuffer) {
      recorder = null;
      load(newBuffer);
      paint();
    },
    /** Unsaved macros, or `null` when everything is on the keyboard. */
    draft: () => (isDirty() ? copy(macros) : null),
    destroy() {
      alive = false;
      root.replaceChildren();
    },
  };
}
