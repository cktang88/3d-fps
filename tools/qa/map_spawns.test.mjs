import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { spawnView } from '../../src/game/SpawnView.js';
import { MAPS } from '../../src/world/Maps.js';
import { loadMap } from './depot_fixture.mjs';

for (const id of Object.keys(MAPS)) test(id + ' spawns face a clear opening after jitter', async t => {
  const { level, physics } = await loadMap(id);
  let lowest = Infinity, turned = 0, samples = 0;
  const dir = new Vector3(), eye = new Vector3();
  for (const pad of Object.values(level.spawns).flat()) {
    for (const x of [-0.75, 0, 0.75]) for (const z of [-0.75, 0, 0.75]) {
      const pos = pad.pos.clone().add(new Vector3(x,0,z));
      const yaw = spawnView(physics, pos, pad.yaw);
      if (yaw !== pad.yaw) turned++;
      eye.copy(pos).y += 1.62;
      const hit = physics.raycast(eye, dir.set(-Math.sin(yaw), 0, -Math.cos(yaw)), 6);
      lowest = Math.min(lowest, hit?.distance ?? 6);
      samples++;
    }
  }
  t.diagnostic(`${turned}/${samples} turns, shortest open view ${lowest.toFixed(2)} m`);
  assert(lowest >= 3, 'Facing nearby wall at ' + lowest + ' m');
});
