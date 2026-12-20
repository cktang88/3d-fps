// node tools/qa/tideway_harbour.mjs --check        Run the fixture, no browser
// node tools/qa/tideway_harbour.mjs --overlap      Also scan 15 player positions
// node tools/qa/tideway_harbour.mjs transfer elbow isolation thruster
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Raycaster, Vector3 } from 'three';
import { cameraPose } from '../../src/world/MapViews.js';
import { CONTACT_WIRE } from '../../src/world/maps/TidewayStreet.js';
import { TRAM } from '../../src/world/maps/TidewayTram.js';

const cameras = [
  ['shipDeck', -4, 3, -21.3, -9, 10, -33],
  ['bridgeWing', 8, 3, -20.9, 14, 14.7, -35.5],
  ['bow', 23.9, 0, -22.7, 25.7, 5.85, -33.7],
  ['powerPost', -6.3, 0, -23.35, -6.5, 1, -25.6],
  ['quayLife', 17.9, 0, -23.65, 18, 1.35, -26.62],
  ['terrace', 24.8, 0, -19.6, 44.8, 7.2, -23],
  ['threshold', 10.8, 0.25, 18.53, 12.55, 1.18, 20.8],
  ['saloon', 11, 0.3, 21.5, 7.6, 1.78, 21.5],
  ['transfer', -26, 0, -23.5, -34.6, 7.8, -29.9, 60],
  ['elbow', -18.5, 0, -22.4, -29.3, 7.05, -30.3, 62],
  ['isolation', -6.7, 0, -23.45, -7, 0.67, -24.58, 64],
  ['thruster', 30.3, 0, -23.55, 31.4, 0.55, -35.4, 64],
];

// The physics proxies intentionally omit thin grab rails. Check the loaded
// render meshes at the sites where the lower pole and strap used to end early.
function checkSupports(group) {
  group.updateMatrixWorld(true);
  const poles = group.getObjectsByProperty('name', 'detail-powder');
  const straps = group.getObjectsByProperty('name', 'detail-laminate');
  const cars = group.getObjectsByProperty('name', 'tramPaint');
  const ray = new Raycaster();
  ray.far = 0.25;
  for (const cx of [-12.6, 12.6]) for (const t of [-1, 1]) {
    const at = (meshes, x, y, distance) => {
      ray.set(new Vector3(x, y, TRAM.z + t * 0.4), new Vector3(0, 0, t));
      const hit = ray.intersectObjects(meshes, false)[0];
      assert(hit && Math.abs(hit.distance - distance) < 0.002,
        'Missing support from ' + ray.ray.origin.toArray());
    };
    for (const u of [-4.49, -2.91, -2.39, -0.81, 0.81, 2.39, 2.91, 4.49])
      at(poles, cx + u, 1.81, 0.213);
    for (const u of TRAM.doors) for (const s of [-1, 1])
      at(straps, cx + u + s * 0.24, 2.08, 0.098);
    // The two carbon bars span the staggered wire. Check their centre
    // heights against the underside of the conductor.
    const x = cx + 1 + t * 0.09;
    ray.set(new Vector3(x, CONTACT_WIRE.height + 0.09, TRAM.z), new Vector3(0, -1, 0));
    const carbon = ray.intersectObjects(cars, false)[0];
    assert(carbon && Math.abs(carbon.point.y - CONTACT_WIRE.height + CONTACT_WIRE.radius) < 0.001,
      'Pantograph misses wire height at x = ' + x);
  }
}

async function check(overlap) {
  const { loadMap } = await import('./depot_fixture.mjs');
  const { Player, MOVE } = await import('../../src/game/Player.js');
  const game = await loadMap('tideway');
  const player = game.player = new Player(game);
  const stand = ([x, y, z], yaw = 0) => {
    player.spawn(new Vector3(x, y + 0.02, z), yaw);
    assert(player.canStand(), 'Blocked start at ' + [x, y, z]);
  };
  let walks = 0;
  try {
    checkSupports(game.level.group);
    for (const [, x, y, z] of cameras) stand([x, y, z]);
    for (const hz of [30, 60, 120]) {
      const step = moveY => {
        player.update(1 / hz, { moveX: 0, moveY, walk: true });
        game.physics.step(1 / hz);
      };
      function bothWays(a, b) {
        for (const [start, end] of [[a, b], [b, a]]) {
          stand(start, Math.atan2(start[0] - end[0], start[2] - end[2]));
          const p = player.position;
          const gap = () => Math.hypot(p.x - end[0], p.z - end[2]);
          for (let i = 0; i < hz / 3; i++) step(0);
          for (let i = 0; i < 6 * hz && gap() > 0.07; i++) {
            step(1);
            assert(player.canStand() && !player.mantle, 'Blocked at ' + p.toArray());
          }
          assert(gap() <= 0.07 && Math.abs(p.y - end[1]) < 0.05,
            `${hz} Hz walk from ${start} to ${end} stopped at ${p.toArray()}`);
          walks++;
        }
      }
      const aisle = x => [x, TRAM.floor, TRAM.z];
      for (const cx of [-12.6, 12.6]) {
        bothWays(aisle(cx - 5.18), aisle(cx + 5.18));
        for (const door of TRAM.doors) {
          const x = cx + door, platform = [x, 0.25, 18.35];
          bothWays(platform, aisle(x));
          if (cx < 0) bothWays(platform, [x, 0.252, 23.8]);
        }
      }
    }
    console.log(cameras.length, 'standing views and', walks, 'tram walks passed');
    if (overlap) {
      const { scan } = await import('./map_overlap.mjs');
      // Sample the approach to each aisle and the pavement beyond the
      // western car as well as the photographed positions. The scanner
      // considers all directions and probes the edges of large overlaps.
      const positions = [...cameras, ['eastAisle', 17.78, TRAM.floor, TRAM.z],
        ['westAisle', -7.42, TRAM.floor, TRAM.z], ['westExit', -12.6, 0.252, 23.8]];
      const eyes = new Map(positions.map(([name, x, y, z]) =>
        [name, new Vector3(x, y + 0.02 + MOVE.eyeStand, z)]));
      const hits = scan(game.level, eyes, true);
      console.log(eyes.size, 'eye samples,', hits.length, 'visible coplanar pairs');
      for (const hit of hits) console.log(...hit);
      assert.equal(hits.length, 0, 'Visible overlapping faces from harbour or tram views');
    }
  } finally {
    game.physics.world.free();
  }
}

const args = process.argv.slice(2);
if (args.includes('--check') || args.includes('--overlap')) await check(args.includes('--overlap'));
else {
  const poses = args.length ? args.map(name => {
    const pose = cameras.find(p => p[0] === name);
    if (!pose) throw Error('Unknown Tideway view ' + name);
    return pose;
  }) : cameras.slice(0, 8);
  const job = {
    map: 'tideway', tag: 'tidewayHarbour', match: false, w: 1088, h: 612,
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, fpsCounter: false,
      dynamicRes: false, upscaling: 'off', upscalingAuto: false, fov: 76 },
    setup: '{const g=__game;g.menu.close();g.settings.timeOfDay="day";g.settings.weather="clear";g.level.beginConditions();g.settings.fov=76;}',
    views: poses.map(p => ({
      ...cameraPose(p), frames: p[0] === 'transfer' || p[0] === 'elbow' ? 6 : 5,
      eval: '__game.ambience.time=0;__game.settings.fov=' + (p[7] ?? 76),
      read: '[__game.renderer.camera.position.toArray(),__game.renderer.camera.fov,__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions]',
    })),
  };
  console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs', 'graphics', JSON.stringify(job), '--nowait'], { encoding: 'utf8' }).trim());
}
