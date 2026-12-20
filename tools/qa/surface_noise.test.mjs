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

test('a blocked worker still binds the full surface mask and keeps scan channels aligned', async t => {
  const { Materials } = await import('../../src/world/Materials.js');
  const { Texture, ShaderLib } = await import('three');
  const worker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  const oldNoise = Materials.unify.uNoise.value;
  Materials.unify.uNoise.value = null;
  t.after(() => {
    if (worker) Object.defineProperty(globalThis, 'Worker', worker);
    else delete globalThis.Worker;
    Materials.unify.uNoise.value?.dispose();
    Materials.unify.uNoise.value = oldNoise;
  });
  let attempted = false;
  globalThis.Worker = class {
    constructor() { attempted = true; throw new Error('Blocked by policy'); }
  };
  const library = new Materials({
    materialsets: {},
    texture: () => new Texture(),
    materialSet(name) {
      this.materialsets[name] = {
        map: new Texture({ width: 1024, height: 512 }),
        normalMap: new Texture(), roughnessMap: new Texture(),
      };
    },
  });
  await library.load();
  assert(attempted);
  const texture = Materials.unify.uNoise.value;
  assert.deepEqual(texture.image.data, surfaceNoise());
  const material = library.get('concrete');
  for (const channel of ['map', 'normalMap', 'roughnessMap']) {
    assert.deepEqual(material[channel].repeat.toArray(), [1, 2]);
  }

  // Recentring around an incorrect average leaves a triangular grid in
  // faded mip levels. Check the actual constants injected into the shader.
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  const fragment = shader.fragmentShader;
  const mean = /const vec4 mean = vec4\(([^)]+)\)/.exec(fragment)?.[1].split(',').map(Number);
  assert.equal(mean?.length, 4);
  const pixels = texture.image.data;
  for (let i = 0; i < 4; i++) {
    let sum = 0;
    for (let j = i; j < pixels.length; j += 4) sum += pixels[j];
    assert(Math.abs(mean[i] - sum / (pixels.length / 4 * 255)) < 0.00001);
  }
  // Three r186 separates dielectric F0 from the metal-weighted response.
  assert.match(fragment, /material\.specularColorBlended \* uIndoorFillC/);
  assert.match(fragment, /material\.diffuseContribution \* uIndoorFillC/);
});
