// The visible clip stack writes into its second argument. Compare that path
// against rigid matrix composition, including noncommuting rotations.
import assert from 'node:assert/strict';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { composeDelta } from '../../src/game/weapons/FPAnims.js';

const delta = (x, y, z) => ({ p: new Vector3(z, y, x), q: new Quaternion().setFromEuler(new Euler(x, y, z)) });
const matrix = v => new Matrix4().makeRotationFromQuaternion(v.q).setPosition(v.p);
for (const target of ['first', 'second', 'separate']) {
  const a = delta(0.04, -0.05, 0.13), b = delta(-0.3, 0.2, 0.75);
  const expected = matrix(a).multiply(matrix(b));
  const out = target === 'first' ? a : target === 'second' ? b : delta(0, 0, 0);
  composeDelta(a, b, out);
  const result = matrix(out);
  result.elements.forEach((v, i) => assert(Math.abs(v - expected.elements[i]) < 1e-10, target + ' clip lost rotation'));
}
