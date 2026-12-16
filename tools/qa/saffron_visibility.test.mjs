import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { Pvs } from '../../src/render/Pvs.js';
import { loadMap } from './depot_fixture.mjs';

test('Saffron alley walls stay behind the rugs on both sides of visibility boundaries', async t => {
  const game = await loadMap('saffron');
  t.after(() => game.physics.world.free());
  const { level, renderer: { camera } } = game;
  consolidateStaticShadows(level.group);
  level.prepareDrawRanges();
  const data = await readFile(new URL('../../public/assets/pvs/saffron.json', import.meta.url));
  t.mock.method(globalThis, 'fetch', async () => new Response(data));
  const pvs = new Pvs(game);
  assert(await pvs.load());
  const scene = level.group.children.filter(m => m.isMesh && /^lvl_/.test(m.name) && !m.material.transparent);
  const ray = new Raycaster();
  // Aim just beside the cloth or frame. Trace the complete geometry first
  // so a missing wall can't cause the check to accept the next house.
  for (const [name, x, z, axis, target] of [
    ['plasterGreen', -27.3, 18, 'z', [-25.2, 2.6, 11.98]],
    ['rose', 22, 17.94, 'x', [29.85, 2.3, 21.2]],
    ['plasterWhite', 28, 22, 'z', [7.93, 5.91, 16]],
    ['maiolica', -17, 18, 'z', [-18.4, .56, 24.808]],
  ]) {
    let prev;
    for (const step of [-.02, .02, -.02]) {
      camera.position.set(x, 1.63, z);
      camera.position[axis] += step;
      pvs.update();
      assert.notEqual(pvs.cell, prev);
      prev = pvs.cell;
      ray.set(camera.position, new Vector3(...target).sub(camera.position).normalize());
      const hit = ray.intersectObjects(scene, false)[0];
      assert.equal(hit.object.material.name, name);
      assert(hit.object.visible, hit.object.name + ' missing from cell ' + pvs.cell);
    }
  }
});
