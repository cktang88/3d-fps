// node --test tools/perf/boot_compile.test.mjs
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import * as THREE from 'three';
import { bootCompile, BootCompileTimeout, worldPrograms } from '../../src/render/BootCompile.js';

function fixture(t) {
  let now = 0, timer;
  const page = globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  t.after(() => { delete globalThis.document; });
  t.mock.method(performance, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => {
    assert.ok(!timer, 'overlapping polls');
    return timer = { callback, delay };
  });
  t.mock.method(globalThis, 'clearTimeout', id => { if (id === timer) timer = undefined; });
  const gl = { isContextLost: () => false }, canvas = new EventTarget();
  const r = {
    getContext: () => gl, domElement: canvas, info: { programs: [] },
    extensions: { has: name => name === 'KHR_parallel_shader_compile' },
  };
  const program = {
    program: {}, isReady: t.mock.fn(() => false),
    getUniforms: () => assert.fail('synchronous introspection'),
  };
  function clean() {
    assert.ok(!timer, 'stale timer');
    assert.equal(getEventListeners(page, 'visibilitychange').length, 0);
    assert.equal(getEventListeners(canvas, 'webglcontextlost').length, 0);
  }
  return {
    r, gl, program, clean,
    submit() { r.info.programs.push(program); },
    pending() { return timer; },
    pollTime(ms) { now += ms; },
    poll(ms = timer.delay) {
      const { callback } = timer;
      timer = undefined;
      now += ms;
      callback();
    },
    hide(hidden, ms = 0) {
      now += ms;
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

test('boot polls every variant, ignores disposed handles and stops after success', async t => {
  const f = fixture(t), ready = t.mock.fn(() => true);
  const wait = bootCompile(f.r, () => {
    f.submit();
    f.r.info.programs.push({ program: {}, isReady: ready });
  });
  assert.equal(f.program.isReady.mock.callCount(), 1);
  assert.equal(ready.mock.callCount(), 1, 'a pending back face must not delay checking the front');
  f.program.program = undefined;
  f.poll();
  assert.equal(await wait, true);
  assert.equal(f.program.isReady.mock.callCount(), 1);
  f.clean();
});

test('only visible waits consume the 60 s deadline, even for a null KHR result', async t => {
  const f = fixture(t);
  f.program.isReady = () => null;
  const wait = bootCompile(f.r, f.submit);
  f.hide(true, 35000);
  f.poll(120000);
  f.hide(false);
  f.poll(24999);
  assert.equal(f.pending().delay, 1);
  f.poll();
  await assert.rejects(wait, e => e instanceof BootCompileTimeout && e.name === 'BootCompileTimeout');
  f.clean();
});

test('hidden tabs can finish, including the no-KHR yield with no status queries', async t => {
  const f = fixture(t);
  f.hide(true);
  const wait = bootCompile(f.r, f.submit);
  assert.equal(f.pending().delay, 1000);
  f.program.isReady = () => true;
  f.poll();
  assert.equal(await wait, true);
  f.clean();
  f.r.extensions.has = () => false;
  f.program.isReady = () => assert.fail('no KHR');
  globalThis.document = { hidden: true };
  const fallback = bootCompile(f.r, () => {});
  assert.equal(f.pending().delay, 10);
  f.poll();
  assert.equal(await fallback, true);
  f.clean();
});

test('loss, replacement and cancellation prevent stale queries even with a late callback', async t => {
  const f = fixture(t);
  let current = true;
  const valid = () => current;
  for (const reason of ['event', 'replaced', 'cancelled', 'lost']) {
    f.r.info = { programs: [] };
    current = true;
    const wait = bootCompile(f.r, f.submit, valid);
    const stale = f.pending().callback, count = f.program.isReady.mock.callCount();
    if (reason === 'event') f.r.domElement.dispatchEvent(new Event('webglcontextlost'));
    else {
      if (reason === 'replaced') f.r.info = { programs: [] };
      if (reason === 'cancelled') current = false;
      if (reason === 'lost') f.gl.isContextLost = () => true;
      f.poll();
    }
    assert.equal(await wait, false);
    stale();
    assert.equal(f.program.isReady.mock.callCount(), count);
    f.clean();
  }
  assert.equal(await bootCompile(f.r, () => assert.fail('lost before submission')), false);
});

test('submission and async status exceptions preserve the original error and clean up', async t => {
  const f = fixture(t), error = new Error('driver failed'), fail = () => { throw error; };
  await assert.rejects(bootCompile(f.r, fail), e => e === error);
  const wait = bootCompile(f.r, f.submit);
  f.program.isReady = fail;
  f.poll();
  await assert.rejects(wait, e => e === error);
  f.clean();
});

test('world batches keep original material order, hidden objects and exactly one set of lights', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const root = new THREE.Group(), hidden = new THREE.Group(), key = new THREE.PointLight();
  scene.add(root, hidden);
  hidden.visible = false;
  const nested = new THREE.Mesh();
  root.add(nested);
  nested.add(key, new THREE.Mesh(), new THREE.Points(), new THREE.Line());
  hidden.add(new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshBasicMaterial(), new THREE.MeshStandardMaterial()]),
    new THREE.PointLight(), new THREE.Sprite());
  const expected = [];
  scene.traverse(o => { if (o.material) expected.push(o); });
  const seen = [];
  const renderer = { compile(batch, lens, target) {
    assert.equal(target, scene);
    assert.equal(lens, camera);
    const lights = [], gather = o => { if (o.isLight) lights.push(o); };
    target.traverseVisible(gather);
    batch.traverseVisible(gather);
    assert.equal(lights.length, 1);
    assert.equal(lights[0], key);
    batch.traverse(o => seen.push(o));
    assert.equal(key.parent, nested);
    assert.equal(hidden.visible, false);
  } };
  const steps = worldPrograms(renderer, scene, camera);
  assert.equal(steps.next().done, false);
  assert.ok(seen.length && seen.length < expected.length);
  // Streamed additions compile separately. They cannot disturb the iteration.
  scene.add(new THREE.Mesh());
  for (const _ of steps) { /* drain */ }
  assert.deepEqual(seen.map(o => o.id), expected.map(o => o.id));
});

test('context loss between batches cancels submission before the next program', async t => {
  const f = fixture(t);
  let closed = false;
  const wait = bootCompile(f.r, function* () {
    try {
      f.submit();
      f.pollTime(7);
      yield;
      assert.fail('continued after context loss');
    } finally {
      closed = true;
    }
  });
  assert.ok(f.pending());
  f.gl.isContextLost = () => true;
  f.poll();
  assert.equal(await wait, false);
  assert.ok(closed);
  assert.equal(f.program.isReady.mock.callCount(), 0);
  f.clean();
});
