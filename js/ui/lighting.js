// Lighting tab: color wheel, brightness, speed and effect.
//
// Changes are applied live and are not stored until "Keep this lighting" is
// pressed, so trying things out never touches the keyboard's memory.

import { RGB, ViaUnhandledError } from '../via.js';
import { hsvBytesToCss, hueSatToWheelPoint, wheelPointToHueSat } from '../color.js';
import { effectName } from '../effects.js';
import { createLiveSender } from '../live-sender.js';

const PRESETS = [
  { name: 'Red', hue: 0, sat: 255 },
  { name: 'Orange', hue: 21, sat: 255 },
  { name: 'Yellow', hue: 43, sat: 255 },
  { name: 'Green', hue: 85, sat: 255 },
  { name: 'Cyan', hue: 128, sat: 255 },
  { name: 'Blue', hue: 170, sat: 255 },
  { name: 'Purple', hue: 191, sat: 255 },
  { name: 'Pink', hue: 234, sat: 150 },
  { name: 'White', hue: 0, sat: 0 },
];

const FIELDS = ['brightness', 'effect', 'speed', 'hue', 'sat'];
const SOLID_COLOR_EFFECT = 1;

/** Lighting as it was before this editor first stored anything. */
const ORIGINAL_KEY = 'gmk67.lighting.original';

const same = (a, b) => FIELDS.every((k) => a[k] === b[k]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const percent = (v) => `${Math.round((v / 255) * 100)}%`;

function loadOriginal() {
  try {
    const v = JSON.parse(localStorage.getItem(ORIGINAL_KEY));
    return v && FIELDS.every((k) => Number.isInteger(v[k]) && v[k] >= 0 && v[k] <= 255) ? v : null;
  } catch {
    return null;
  }
}

const TEMPLATE = `
  <div class="light-grid">
    <section class="card" data-control="color">
      <h2>Color</h2>
      <div class="wheel-row">
        <div class="wheel" tabindex="0" role="group"
             aria-label="Color wheel. Left and right arrows change the color, up and down change how strong it is.">
          <div class="wheel-thumb"></div>
        </div>
        <div class="presets" role="group" aria-label="Quick colors"></div>
      </div>
      <p class="hint">
        Color not showing? Some effects use their own rainbow.
        <button type="button" class="link" data-solid>Use one solid color</button>
      </p>
      <p class="unsupported" hidden>Not supported by this keyboard</p>
    </section>

    <div class="stack">
      <section class="card" data-control="brightness">
        <div class="row-head">
          <h2><label for="brightness">Brightness</label></h2>
          <output for="brightness" data-out="brightness"></output>
        </div>
        <input id="brightness" type="range" min="0" max="255" step="1">
        <p class="unsupported" hidden>Not supported by this keyboard</p>
      </section>

      <section class="card" data-control="effect">
        <div class="row-head">
          <h2>Effect</h2>
          <span class="muted" data-effect-max></span>
        </div>
        <div class="stepper">
          <button type="button" class="btn icon" data-prev aria-label="Previous effect">&#8249;</button>
          <div class="stepper-label" aria-live="polite">
            <strong data-effect-label></strong>
            <span class="muted" data-effect-hint></span>
          </div>
          <button type="button" class="btn icon" data-next aria-label="Next effect">&#8250;</button>
        </div>
        <p class="unsupported" hidden>Not supported by this keyboard</p>
      </section>

      <section class="card" data-control="speed">
        <div class="row-head">
          <h2><label for="speed">Effect speed</label></h2>
          <output for="speed" data-out="speed"></output>
        </div>
        <input id="speed" type="range" min="0" max="255" step="1">
        <p class="unsupported" hidden>Not supported by this keyboard</p>
      </section>
    </div>
  </div>

  <div class="savebar" data-dirty="false">
    <p class="save-msg" data-save-msg></p>
    <button type="button" class="link" data-original hidden>Restore original lighting</button>
    <button type="button" class="btn" data-undo>Undo changes</button>
    <button type="button" class="btn primary" data-save>Keep this lighting</button>
  </div>
`;

/**
 * Build the Lighting tab inside `root`.
 * `onLost` is called when the keyboard stops answering.
 * `beforeStore` runs before anything is stored on the keyboard.
 * Resolves with `{ destroy() }`.
 */
export async function mountLighting(root, client, { toast = () => {}, onLost = () => {}, beforeStore = () => {} } = {}) {
  const state = { brightness: 0, effect: 0, speed: 0, hue: 0, sat: 0 };
  const supported = {};

  // Read each value on its own, so one unsupported value disables only its control.
  for (const [name, id] of [
    ['brightness', RGB.BRIGHTNESS],
    ['effect', RGB.EFFECT],
    ['speed', RGB.SPEED],
    ['color', RGB.COLOR],
  ]) {
    try {
      const data = await client.getLightingValue(id);
      supported[name] = true;
      if (name === 'color') [state.hue, state.sat] = data;
      else state[name] = data[0];
    } catch (err) {
      if (!(err instanceof ViaUnhandledError)) throw err;
      supported[name] = false;
    }
  }

  let saved = { ...state };
  let minEffect = 0;
  let maxEffect = null; // Learned when the keyboard refuses to go higher.
  let busy = false;
  let alive = true;

  root.innerHTML = TEMPLATE;
  const q = (sel) => root.querySelector(sel);
  const wheel = q('.wheel');
  const thumb = q('.wheel-thumb');
  const presets = q('.presets');
  const brightness = q('#brightness');
  const speed = q('#speed');
  const saveBtn = q('[data-save]');
  const undoBtn = q('[data-undo]');
  const originalBtn = q('[data-original]');

  for (const p of PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'preset';
    b.title = p.name;
    b.setAttribute('aria-label', p.name);
    b.style.setProperty('--c', hsvBytesToCss(p.hue, p.sat));
    b.addEventListener('click', () => setColor(p.hue, p.sat));
    presets.append(b);
  }

  for (const [name, ok] of Object.entries(supported)) {
    if (ok) continue;
    const card = q(`[data-control="${name}"]`);
    card.classList.add('is-unsupported');
    card.querySelector('.unsupported').hidden = false;
    card.querySelectorAll('input, button').forEach((el) => (el.disabled = true));
    if (name === 'color') wheel.tabIndex = -1;
  }

  function fail(err) {
    if (!alive) return;
    if (err instanceof ViaUnhandledError) {
      toast('The keyboard refused that change.', 'error');
    } else {
      toast('Lost contact with the keyboard.', 'error');
      onLost(err);
    }
  }

  const sendColor = createLiveSender(({ hue, sat }) => client.setColor(hue, sat), {
    onResult: (back) => {
      state.hue = back.hue;
      state.sat = back.sat;
      paint();
    },
    onError: fail,
  });
  const sendBrightness = createLiveSender((v) => client.setBrightness(v), {
    onResult: (back) => {
      state.brightness = back;
      paint();
    },
    onError: fail,
  });
  const sendSpeed = createLiveSender((v) => client.setSpeed(v), {
    onResult: (back) => {
      state.speed = back;
      paint();
    },
    onError: fail,
  });
  const sendEffect = createLiveSender((v) => client.setEffect(v), {
    onResult: (back, asked) => {
      // The keyboard reports what it really switched to. If that is not what
      // was asked for, we have found the end of its effect list.
      if (back < asked) maxEffect = back;
      if (back > asked) minEffect = back;
      state.effect = back;
      paint();
    },
    onError: fail,
  });

  function setColor(hue, sat) {
    if (!supported.color) return;
    state.hue = hue;
    state.sat = sat;
    paint();
    sendColor({ hue, sat });
  }

  function setEffect(n) {
    if (!supported.effect) return;
    state.effect = clamp(n, 0, 255);
    paint();
    sendEffect(state.effect);
  }

  // Color wheel: pointer and arrow keys.
  function pickFromPointer(e) {
    const rect = wheel.getBoundingClientRect();
    const radius = rect.width / 2;
    let x = e.clientX - rect.left - radius;
    let y = e.clientY - rect.top - radius;
    const dist = Math.hypot(x, y);
    if (dist > radius) {
      // Dragging past the edge sticks to the edge.
      x *= (radius / dist) * 0.999;
      y *= (radius / dist) * 0.999;
    }
    const point = wheelPointToHueSat(x, y, radius);
    if (point) setColor(point.hue, point.sat);
  }
  wheel.addEventListener('pointerdown', (e) => {
    if (!supported.color) return;
    wheel.setPointerCapture(e.pointerId);
    pickFromPointer(e);
  });
  wheel.addEventListener('pointermove', (e) => {
    if (wheel.hasPointerCapture(e.pointerId)) pickFromPointer(e);
  });
  wheel.addEventListener('keydown', (e) => {
    const steps = { ArrowRight: [3, 0], ArrowLeft: [-3, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    setColor((state.hue + step[0] + 255) % 255, clamp(state.sat + step[1], 0, 255));
  });

  brightness.addEventListener('input', () => {
    state.brightness = Number(brightness.value);
    paint();
    sendBrightness(state.brightness);
  });
  speed.addEventListener('input', () => {
    state.speed = Number(speed.value);
    paint();
    sendSpeed(state.speed);
  });
  q('[data-prev]').addEventListener('click', () => setEffect(state.effect - 1));
  q('[data-next]').addEventListener('click', () => setEffect(state.effect + 1));
  q('[data-solid]').addEventListener('click', () => setEffect(SOLID_COLOR_EFFECT));

  /** Apply a full set of values live and take the keyboard's word for the result. */
  async function apply(v) {
    if (supported.effect) state.effect = await client.setEffect(v.effect);
    if (supported.brightness) state.brightness = await client.setBrightness(v.brightness);
    if (supported.speed) state.speed = await client.setSpeed(v.speed);
    if (supported.color) {
      const c = await client.setColor(v.hue, v.sat);
      state.hue = c.hue;
      state.sat = c.sat;
    }
  }

  async function guarded(work) {
    if (busy) return;
    busy = true;
    paint();
    try {
      await work();
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
      if (alive) paint();
    }
  }

  undoBtn.addEventListener('click', () =>
    guarded(async () => {
      await apply(saved);
      toast('Back to the saved lighting.');
    }),
  );

  saveBtn.addEventListener('click', () =>
    guarded(async () => {
      // Remember the lighting from before the very first save, so it can
      // always be brought back.
      await beforeStore();
      if (!loadOriginal()) localStorage.setItem(ORIGINAL_KEY, JSON.stringify(saved));
      await client.saveLighting();
      saved = { ...state };
      toast('Saved. The keyboard will remember this lighting.', 'ok');
    }),
  );

  originalBtn.addEventListener('click', () =>
    guarded(async () => {
      const original = loadOriginal();
      if (!original) return;
      await beforeStore();
      await apply(original);
      await client.saveLighting();
      saved = { ...state };
      toast('Original lighting restored and saved.', 'ok');
    }),
  );

  function paint() {
    const css = hsvBytesToCss(state.hue, state.sat);
    root.style.setProperty('--glow', css);

    const point = hueSatToWheelPoint(state.hue, state.sat, 50);
    thumb.style.left = `${50 + point.x}%`;
    thumb.style.top = `${50 + point.y}%`;
    [...presets.children].forEach((b, i) => {
      const p = PRESETS[i];
      b.setAttribute('aria-pressed', String(p.hue === state.hue && p.sat === state.sat));
    });

    brightness.value = state.brightness;
    q('[data-out="brightness"]').textContent = percent(state.brightness);
    speed.value = state.speed;
    q('[data-out="speed"]').textContent = percent(state.speed);

    const off = state.effect === 0;
    q('[data-effect-label]').textContent = off ? 'Off' : `Effect ${state.effect}`;
    q('[data-effect-hint]').textContent = off
      ? 'Lights are off'
      : `Probably "${effectName(state.effect)}"`;
    q('[data-effect-max]').textContent = maxEffect === null ? '' : `${maxEffect} effects`;
    if (supported.effect) {
      q('[data-prev]').disabled = state.effect <= minEffect;
      q('[data-next]').disabled = maxEffect !== null && state.effect >= maxEffect;
    }

    const dirty = !same(state, saved);
    q('.savebar').dataset.dirty = String(dirty);
    q('[data-save-msg]').textContent = dirty
      ? 'Not saved yet. If the keyboard is unplugged now, the old lighting comes back.'
      : 'This lighting is saved on the keyboard.';
    saveBtn.textContent = dirty ? 'Keep this lighting' : 'Lighting is saved';
    saveBtn.disabled = !dirty || busy;
    undoBtn.disabled = !dirty || busy;

    const original = loadOriginal();
    originalBtn.hidden = !original || same(original, saved);
    originalBtn.disabled = busy;
  }

  paint();

  return {
    destroy() {
      alive = false;
      root.replaceChildren();
      root.style.removeProperty('--glow');
    },
  };
}
