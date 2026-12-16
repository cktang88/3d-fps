import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { Pvs } from '../../src/render/Pvs.js';
import { loadMap } from './depot_fixture.mjs';

const game = await loadMap('saffron');
test.after(() => game.physics.world.free());

test('Saffron alley walls stay behind the rugs on both sides of visibility boundaries', async t => {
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

test('Saffron rug racks and moving pennants clear the market walls', () => {
  const point = new Vector3();
  const checkClear = () => game.physics.world.intersectionsWithPoint(point, collider => {
    if (collider.shapeType() === 1) assert.fail('Cloth inside a wall at ' + point.toArray());
    return true;
  });
  let checked = 0;
  for (const mesh of game.level.group.children) {
    if (mesh.material?.name !== 'saffronSilk') continue;
    const { position, uv } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      // The upper half of the textile atlas holds the rugs. Check every
      // fold on the outer shop walls, including the two short end caps.
      if (uv.getY(i) <= .5) continue;
      point.fromBufferAttribute(position, i);
      if (Math.abs(point.x) < 24 || Math.abs(point.z) > 17 || point.y > 4) continue;
      checkClear();
      checked++;
    }
  }
  assert(checked > 0);
  const { root, update } = game.level.motions.find(m => m.root.name === 'market-pennants');
  const { position } = root.geometry.attributes;
  const wind = new Vector3(3.6, 0, 1.4);
  for (const time of [0, 34.63, 36.7, 94]) {
    update(time, wind);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      checkClear();
    }
  }
});
