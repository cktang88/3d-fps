// node --test tools/perf/ibl_software.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { clampedHDR } from '../../src/world/LevelEnv.js';

test('software lighting averages clamped half floats and preserves the full sky', () => {
  const width = 2048, height = 4, row = width * 4;
  const data = new Uint16Array(row * height);
  const pixel = (x, y, rgb) => data.set([...rgb, 1].map(THREE.DataUtils.toHalfFloat), y * row + x * 4);
  pixel(0, 0, [64, 1, 2]);
  pixel(1, 0, [2, 3, 0]);
  pixel(0, 1, [1, 0, 4]);
  pixel(1, 1, [3, 0, 2]);
  pixel(width - 1, height - 1, [0, 4, 2]);
  const sky = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  sky.flipY = true;
  sky.colorSpace = THREE.LinearSRGBColorSpace;
  sky.minFilter = sky.magFilter = THREE.LinearFilter;
  const before = data.slice();
  const full = clampedHDR(sky, 6), reduced = clampedHDR(sky, 6, true);
  assert.deepEqual(data, before);
  assert.equal(sky.image.width, width);
  assert.equal(full.image.width, width);
  assert.equal(full.image.height, height);
  assert.equal(THREE.DataUtils.fromHalfFloat(full.image.data[0]), 6);
  assert.equal(reduced.image.width, width / 2);
  assert.equal(reduced.image.height, height / 2);
  assert.equal(reduced.image.data.length, data.length / 4);
  const read = i => Array.from(reduced.image.data.slice(i, i + 4), THREE.DataUtils.fromHalfFloat);
  assert.deepEqual(read(0), [3, 1, 2, 1]);
  assert.deepEqual(read(4), [0, 0, 0, 0]);
  assert.deepEqual(read(reduced.image.data.length - 4), [0, 1, 0.5, 0.25]);
  assert.equal(reduced.mapping, THREE.EquirectangularReflectionMapping);
  for (const k of ['type', 'format', 'flipY', 'colorSpace', 'minFilter', 'magFilter']) {
    assert.equal(reduced[k], sky[k]);
  }
  assert.equal(clampedHDR(reduced, 6, true).image.width, width / 2);
});
