import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { spawnJitter, spawnView } from '../../src/game/SpawnView.js';
import { Match } from '../../src/game/Match.js';
import { MOVE } from '../../src/game/Player.js';
import { MAPS } from '../../src/world/Maps.js';
import { loadMap } from './depot_fixture.mjs';

for (const id of Object.keys(MAPS)) test(id + ' spawns face a clear opening after jitter', async t => {
  const { level, physics } = await loadMap(id);
  let lowest = Infinity, turned = 0, samples = 0;
  const dir = new Vector3(), eye = new Vector3();
  for (const pad of Object.values(level.spawns).flat()) {
    const r = spawnJitter(pad);
    for (const x of [-r, 0, r]) for (const z of [-r, 0, r]) {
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

// The old nominal centers looked safe. Extreme offsets at two FFA starts
// revealed long lines through the cold run. Exercise the actual picker.
test('Caldera respawns stay behind cover across the jitter range', async t => {
  const { level, physics } = await loadMap('caldera');
  const actor = { isPlayer: true };
  const random = t.mock.method(Math, 'random');
  for (const [index, x, z] of [[11, 28, -20], [12, 8, -17]]) {
    const eye = new Vector3(x, MOVE.eyeStand + 0.05, z);
    const pad = level.spawns.ffa[index];
    const match = new Match({ actors: [actor], time: 0, physics, mode: { teams: false },
      level: { spawns: { ffa: [pad] } } });
    for (const u of [0, 0.5, 1 - Number.EPSILON]) for (const v of [0, 0.5, 1 - Number.EPSILON]) {
      random.mock.mockImplementationOnce(() => u);
      random.mock.mockImplementationOnce(() => v);
      const { pos } = match.pickSpawn(actor);
      assert(Math.abs(pos.x - pad.pos.x) <= spawnJitter(pad));
      assert(Math.abs(pos.z - pad.pos.z) <= spawnJitter(pad));
      pos.y += MOVE.eyeStand + 0.05;
      assert(!physics.lineOfSight(eye, pos), 'Exposed start at ' + pos.toArray());
    }
  }
});
