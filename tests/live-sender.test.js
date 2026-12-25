import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveSender } from '../js/live-sender.js';
import { tick } from './helpers.js';

/** A send function whose calls the test settles by hand. */
function manualSend() {
  const calls = [];
  const send = (value) =>
    new Promise((resolve, reject) => calls.push({ value, resolve, reject }));
  return { calls, send };
}

test('sends the first value at once', async () => {
  const { calls, send } = manualSend();
  createLiveSender(send)(1);
  await tick();
  assert.deepEqual(calls.map((c) => c.value), [1]);
});

test('while busy, only the latest value is sent next', async () => {
  const { calls, send } = manualSend();
  const results = [];
  const push = createLiveSender(send, { onResult: (r, v) => results.push([r, v]) });
  push(1);
  push(2);
  push(3);
  await tick();
  assert.deepEqual(calls.map((c) => c.value), [1]);
  calls[0].resolve('one');
  await tick();
  assert.deepEqual(calls.map((c) => c.value), [1, 3]);
  calls[1].resolve('three');
  await tick();
  // The result for 1 was already out of date, so only the last is reported.
  assert.deepEqual(results, [['three', 3]]);
});

test('an error is reported and later values still send', async () => {
  const { calls, send } = manualSend();
  const errors = [];
  const push = createLiveSender(send, { onError: (e) => errors.push(e.message) });
  push(1);
  push(2);
  await tick();
  calls[0].reject(new Error('gone'));
  await tick();
  assert.deepEqual(errors, ['gone']);
  assert.equal(calls.length, 1, 'the queued value is dropped after an error');
  push(5);
  await tick();
  assert.deepEqual(calls.map((c) => c.value), [1, 5]);
});
