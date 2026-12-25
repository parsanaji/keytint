// Sends a stream of values (a dragged slider, say) without flooding the
// keyboard: one send at a time, and while one is in flight only the newest
// waiting value is kept.

export function createLiveSender(send, { onResult = () => {}, onError = () => {} } = {}) {
  let busy = false;
  let hasNext = false;
  let next;

  async function drain() {
    busy = true;
    try {
      while (hasNext) {
        const current = next;
        hasNext = false;
        const result = await send(current);
        // A newer value is already waiting: this result is out of date.
        if (!hasNext) onResult(result, current);
      }
    } catch (err) {
      hasNext = false;
      onError(err);
    } finally {
      busy = false;
    }
  }

  return function push(value) {
    next = value;
    hasNext = true;
    if (!busy) drain();
  };
}
