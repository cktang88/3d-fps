import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector4 } from 'three';

globalThis.window ??= {};
const { Renderer } = await import('../../src/render/Renderer.js');
const { FsrPass } = await import('../../src/render/Fsr.js');

// With FSR drawing the viewmodel at output resolution, the foreground skips the
// composer's tone-mapping pass. It must get the same night toe before ACES.
test('the output-resolution viewmodel uses the same night toe as the composer', () => {
  const stub = { toneMap: { defines: new Map(), setChanged() {} } };
  Renderer.prototype.nightToe.call(stub);
  const t = stub.toeParams;
  assert.deepEqual(t, { gain: 2.5, knee: 0.004, black: 0.00325 });
  const fsr = new FsrPass();
  const u = fsr.rcasMat.uniforms;
  assert.ok(u.toe.value instanceof Vector4);
  assert.match(fsr.rcasMat.fragmentShader, /aces\(toeCurve\(vm\.rgb \* hdrExposure\)\)/);
  // The two curves in JS, before the ACES fit: composer (define in nightToe)
  // and FSR (toeCurve, then aces' 1 / 0.6), for a few exposures and levels.
  const composer = (x, E) => { const c = Math.max(x, 0) * E / 0.6; return (Math.max(x, 0) + (t.black + t.gain * t.knee * c / (c + t.knee)) * (0.6 / E)) * E / 0.6; };
  const fsrPre = (x, E) => { const c = Math.max(x * E, 0) / 0.6; return (c + t.black + t.gain * t.knee * c / (c + t.knee)) * 0.6 / 0.6; };
  for (const E of [0.4, 1, 2.6]) for (const x of [0, 1e-4, 0.003, 0.05, 1, 8]) assert.ok(Math.abs(composer(x, E) - fsrPre(x, E)) < 1e-9, `${x} at ${E}`);
  Renderer.prototype.nightToe.call(stub, null);
  assert.equal(stub.toeParams, null);
});
