// Color helpers. The keyboard stores hue and saturation as bytes (0 to 255).

const TAU = Math.PI * 2;

/** CSS color for keyboard hue, saturation and (optional) brightness bytes. */
export function hsvBytesToCss(hue, sat, val = 255) {
  const h = ((hue / 255) * 6) % 6;
  const s = sat / 255;
  const v = val / 255;
  const c = v * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const m = v - c;
  const [r, g, b] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][Math.floor(h)];
  const to255 = (n) => Math.round((n + m) * 255);
  return `rgb(${to255(r)}, ${to255(g)}, ${to255(b)})`;
}

/**
 * Hue and saturation for a point on the color wheel, relative to its center.
 * Angle 0 is at 3 o'clock and grows clockwise. Returns null outside the wheel.
 */
export function wheelPointToHueSat(x, y, radius) {
  const dist = Math.hypot(x, y);
  if (dist > radius) return null;
  const angle = (Math.atan2(y, x) + TAU) % TAU;
  return {
    hue: Math.round((angle / TAU) * 255) % 255,
    sat: Math.round((dist / radius) * 255),
  };
}

/** The wheel point (relative to the center) for a hue and saturation. */
export function hueSatToWheelPoint(hue, sat, radius) {
  const angle = (hue / 255) * TAU;
  const dist = (sat / 255) * radius;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist };
}
