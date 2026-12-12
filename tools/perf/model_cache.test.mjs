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
