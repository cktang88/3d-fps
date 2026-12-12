import assert from 'node:assert/strict';
import test from 'node:test';
import { Audio } from '../../src/core/Audio.js';

for (const state of ['suspended', 'interrupted']) {
  test(`resume starts synchronously while ${state} and ignores gestures while pending`, async () => {
    const audio = new Audio();
    const pending = Promise.withResolvers();
    let calls = 0;
    audio.ctx = { state, resume() { calls++; return pending.promise; } };

    const first = audio.resume();
    assert.equal(calls, 1, 'resume must start before the gesture handler returns');
    audio.resume();
    await Promise.resolve();
    audio.resume();
    assert.equal(calls, 1, 'only one browser request may be pending');

    audio.ctx.state = 'running';
    pending.resolve();
    await first;
    audio.ctx.state = state;
    await audio.resume();
    assert.equal(calls, 2, 'a later interruption must allow another request');
  });
}

test('a rejected resume waits for another gesture before retrying', async () => {
  const audio = new Audio();
  const pending = Promise.withResolvers();
  let calls = 0;
  audio.ctx = { state: 'interrupted', resume() { if (++calls === 1) return pending.promise; } };

  // Gesture handlers do not await the promise. An unhandled rejection fails node:test.
  audio.resume();
  assert.equal(calls, 1);
  pending.reject(new Error('activation denied'));
  await new Promise(setImmediate);
  assert.equal(calls, 1);
  await audio.resume();
  assert.equal(calls, 2);
});

test('resume safely skips uninitialized, running and closed contexts', async () => {
  const audio = new Audio();
  await audio.resume();
  let calls = 0;
  for (const state of ['running', 'closed']) {
    audio.ctx = { state, resume() { calls++; } };
    await audio.resume();
    assert.equal(calls, 0, state);
  }
});

test('a stale unlock across sleep allows one bounded retry on a later gesture', async t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const audio = new Audio(), requests = [];
  audio.ctx = { state: 'interrupted', resume() {
    const request = Promise.withResolvers();
    requests.push(request);
    return request.promise;
  } };
  const first = audio.resume();
  now = 4999;
  await audio.resume();
  assert.equal(requests.length, 1);
  now = 5000;
  const second = audio.resume();
  assert.equal(requests.length, 2);
  now = 15000;
  audio.resume();
  assert.equal(requests.length, 2, 'two outstanding requests must block a third');
  requests[0].reject(new Error('stale request'));
  await first;
  assert.equal(audio._resumePending, 1, 'a late rejection must not clear the newer retry');
  audio.ctx.state = 'running';
  requests[1].resolve();
  await Promise.all([first, second]);
});
