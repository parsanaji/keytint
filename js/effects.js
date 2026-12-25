// Lighting effect names, in QMK's default rgb_matrix order.
//
// These are a best guess. A keyboard maker can switch individual effects off,
// which shifts every number after it, so the UI shows the number first and the
// name only as a hint.

export const EFFECTS = [
  'Off',
  'Solid Color',
  'Alphas and Mods',
  'Gradient Up/Down',
  'Gradient Left/Right',
  'Breathing',
  'Band Saturation',
  'Band Brightness',
  'Pinwheel Saturation',
  'Pinwheel Brightness',
  'Spiral Saturation',
  'Spiral Brightness',
  'Cycle All',
  'Cycle Left/Right',
  'Cycle Up/Down',
  'Rainbow Chevron',
  'Cycle Out/In',
  'Cycle Out/In Dual',
  'Cycle Pinwheel',
  'Cycle Spiral',
  'Dual Beacon',
  'Rainbow Beacon',
  'Rainbow Pinwheels',
  'Flower Blooming',
  'Raindrops',
  'Jellybean Raindrops',
  'Hue Breathing',
  'Hue Pendulum',
  'Hue Wave',
  'Pixel Rain',
  'Pixel Flow',
  'Pixel Fractal',
  'Typing Heatmap',
  'Digital Rain',
  'Reactive Simple',
  'Reactive',
  'Reactive Wide',
  'Reactive Multiwide',
  'Reactive Cross',
  'Reactive Multicross',
  'Reactive Nexus',
  'Reactive Multinexus',
  'Splash',
  'Multisplash',
  'Solid Splash',
  'Solid Multisplash',
];

export function effectName(n) {
  return EFFECTS[n] ?? `Effect ${n}`;
}
