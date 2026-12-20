import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {};
const { Renderer, nextAdaptiveLevel } = await import('../../src/render/Renderer.js');

function reductions(quality, prefs = {}, apple = false, scene) {
  const settings = { quality, adaptiveLevel: 0, ...prefs };
  const steps = [];
  const compute = () => Renderer.prototype.computeFeatures.call({ settings, gpuInfo: { apple } });
  for (let f = compute();;) {
    const level = nextAdaptiveLevel(f, settings, scene);
    if (level === null) return steps;
    assert(level > settings.adaptiveLevel);
    settings.adaptiveLevel = level;
    const updated = compute();
    assert.notDeepEqual(updated, f);
    steps.push(level);
    f = updated;
  }
}

test('Low skips four no-op settings windows before the first useful change', () => {
  assert.deepEqual(reductions(0), [5, 6]);
  assert.deepEqual(reductions(0, { fxBloom: false }), [6]);
  assert.deepEqual(reductions(0, { fxBloom: false, upscalingAuto: false }), []);
});

test('adaptive graphics respects disabled effects, manual scaling and Apple defaults', () => {
  assert.deepEqual(reductions(2), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(reductions(1, {}, true), [1, 2, 3, 5, 6]);
  assert.deepEqual(reductions(2, { fxGodRays: false, fxBloom: false, upscalingAuto: false }), [1, 3, 4]);
});

test('a sunless night skips redundant windows but keeps independent lighting changes', () => {
  const night = { darkSun: true, noSunShadows: true };
  assert.deepEqual(reductions(1, {}, true, night), [1, 5, 6]);
  assert.deepEqual(reductions(2, {}, false, night), [1, 4, 5, 6]);
  assert.deepEqual(reductions(1, {}, true, { darkSun: true }), [1, 3, 5, 6]);
  assert.deepEqual(reductions(1, {}, true, { noSunShadows: true }), [1, 2, 5, 6]);
});

test('software rendering keeps manual lighting but skips GPU readbacks', () => {
  const settings = { quality: 2, qualityAuto: false };
  const compute = (software, bench) => Renderer.prototype.computeFeatures.call({ settings, gpuInfo: { software }, bench });
  const hardware = compute(false);
  assert.equal(hardware.probe, 2);
  assert.deepEqual(compute(true), { ...hardware, probe: 0 });
  assert.deepEqual(compute(true, { probe: 2 }), hardware, 'explicit benchmark still exercises the probe');
});
