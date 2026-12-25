// Shared test helpers.

/** Build a 32-byte report from a hex string, zero padded. */
export function hex(str) {
  const out = new Uint8Array(32);
  for (let i = 0; i < str.length / 2; i++) {
    out[i] = parseInt(str.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Hex string of the first `n` bytes of a report. */
export function head(bytes, n) {
  return [...bytes.slice(0, n)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Fake transport. `auto` is a list of hex replies handed out one per send.
 * When `auto` runs out, nothing replies until the test calls `reply(hex)`.
 */
export function fakeTransport(auto = []) {
  const queue = [...auto];
  let cb = () => {};
  const t = {
    sent: [],
    closed: false,
    async send(bytes) {
      t.sent.push(bytes);
      const next = queue.shift();
      if (next !== undefined) queueMicrotask(() => cb(hex(next)));
    },
    onReport(fn) {
      cb = fn;
    },
    reply(str) {
      cb(hex(str));
    },
    async close() {
      t.closed = true;
    },
  };
  return t;
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
