import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { surfaceNoise } from '../../src/world/SurfaceNoise.js';

test('surface masks match the original weathering, paint, ripple and puddle bytes', () => {
  const pixels = surfaceNoise();
  assert.equal(pixels.byteLength, 512 * 512 * 4);
  assert.equal(createHash('sha256').update(pixels).digest('hex'),
    'ea735f5b9f603825f29773404f2d7b9fc6f84d608735938103787bcab6fcb6ba');
});
