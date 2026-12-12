// node --test tools/perf/model_cache.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Assets } from '../../src/core/Assets.js';

test('the model cache releases the glTF parser and retains the animated scene', async () => {
  const assets = new Assets({ capabilities: { getMaxAnisotropy: () => 1 } });
  const bytes = await readFile(new URL('../../public/assets/models/characters/soldier.glb', import.meta.url));
  const result = await assets.gltf.parseAsync(Uint8Array.from(bytes).buffer, '');
  assert.ok(result.parser);
  const { scene, animations } = result;
  const mesh = scene.getObjectByProperty('isSkinnedMesh', true);
  const positions = mesh.geometry.attributes.position.array, keys = animations[0].tracks[0].values;
  assets.gltf.loadAsync = async () => result;
  const model = await assets.model('soldier', 'models/characters/soldier.glb');
  assert.ok(model && model === assets.models.soldier);
  assert.ok(!model.parser);
  assert.ok(model.scene === scene && model.animations === animations);
  assert.ok(positions.length && mesh.geometry.attributes.position.array === positions);
  assert.ok(keys.length && model.animations[0].tracks[0].values === keys);
});

test('the tactical body ships only referenced mesh and skin data', async () => {
  const bytes = await readFile(new URL('../../public/assets/models/characters/soldier_tac.glb', import.meta.url));
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  // Its motion comes from soldier.glb. Removing the clips once left a 2 MB orphan buffer.
  const used = new Set(gltf.skins.map(s => s.inverseBindMatrices));
  for (const { primitives } of gltf.meshes) for (const p of primitives) {
    used.add(p.indices);
    for (const i of Object.values(p.attributes)) used.add(i);
  }
  assert.equal(used.size, gltf.accessors.length);
  const views = new Set([...gltf.images, ...gltf.accessors].map(a => a.bufferView));
  assert.equal(views.size, gltf.bufferViews.length);
});

test('the animation donor and the two air conditioner finishes share duplicate mesh data', async () => {
  async function model(path) {
    const bytes = await readFile(new URL('../../public/assets/models/' + path, import.meta.url));
    const { meshes, accessors } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
    return meshes.map(m => m.primitives.map(p => Object.fromEntries(
      Object.entries({ ...p.attributes, index: p.indices }).map(([name, id]) => [name, accessors[id]]))));
  }
  const donor = await model('weapons/animated_reload_arms.glb');
  for (const { TEXCOORD_0, TEXCOORD_1, TEXCOORD_2, JOINTS_0, WEIGHTS_0 } of donor.flat()) {
    assert.ok(TEXCOORD_0 && JOINTS_0 && WEIGHTS_0);
    assert.deepEqual(TEXCOORD_1, TEXCOORD_0);
    assert.deepEqual(TEXCOORD_2, TEXCOORD_0);
  }
  const [clean, rusted] = await model('props/exterior_aircon_unit/exterior_aircon_unit.glb');
  assert.deepEqual(rusted, clean);
});
