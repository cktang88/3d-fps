// node tools/qa/tideway_harbour.mjs --check        Run the fixture, no browser
// node tools/qa/tideway_harbour.mjs --overlap      Also scan all standing viewpoints
// node tools/qa/tideway_harbour.mjs transfer elbow isolation thruster
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Raycaster, Vector3 } from 'three';
import { cameraPose } from '../../src/world/MapViews.js';
import { nativeFrame } from './native_frame.mjs';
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
  ['eastPortal', 24.6, 0, 20.4, 32.56, 2.88, 21.5, 84],
  ['buffer', -27.5, 0, 21.08, -31.96, 0.74, 21.4, 71],
  ['ticketDesk', -28.11, 0, 16.05, -32.5, 1.98, 16.31, 83],
  ['saloonCentre', -17.78, 0.3, 21.5, -9.5, 2.05, 21.5, 73],
  ['bag', 7.52, 0.25, 16.1, 7.44, 0.87, 14.69, 78],
  ['quayBench', 5.84, 0, -13.71, 5, 0.65, -12.12, 80],
  ['caseFace', -0.81, 0.25, 16.09, -2.166, 1.67, 15.75, 85],
  ['eastCab', 24.7, 0, 21.5, 19.7, 2.6, 21.5, 67],
  ['condenser', 30.5, 0, -13.22, 32.53, 4.50, -14.82, 41],
  ['ferryTurn', -19.55, 0, -16.32, 0, 5, -37, 95],
  ['island', 7.84, 0.25, 15.65, 9.34, 1.27, 15.65, 66],
  ['serviceBays', 18.82, 0.25, 15.17, 15.95, 1.61, 15.55, 86],
  ['eastParking', 26.1, 0, 3.65, 22.5, 1.1, 2.25, 78],
  ['westParking', -26.18, 0, 0.32, -22.65, 1.2, -0.5, 86],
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
    checkFittings(game.level.group);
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
      // The adjacent bench must leave enough room to approach
      // the centre of either screen. Test the call point, validator
      // and map separately. The case stands on the 1:12 ramp.
      for (const s of [-1, 1]) {
        const u = s < 0 ? -19.16 : 15.32;
        bothWays([8.93 * s, 0.25, 17.46], [8.93 * s, 0.25, 15.65]);
        bothWays([9.55 * s, 0.25, 13.66], [9.55 * s, 0.25, 14.2]);
        bothWays([9.55 * s, 0.25, 18.2], [9.55 * s, 0.25, 16.9]);
        bothWays([u - s * 2.63, 0.0625, 11.35], [u - s * 1.31, 0.0625, 11.35]);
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

// Check the assembled surfaces. These sit in several merged meshes, so
// measuring the untransformed builder inputs misses misplaced attachments.
function checkFittings(group) {
  const panels = group.children.filter(m => m.material?.name === 'tideway-bench-pans');
  const detail = group.children.filter(m => m.material?.name?.startsWith('detail-'));
  function measure(part, origin, axis, distance, meshes = detail) {
    const ray = new Raycaster(new Vector3(...origin), new Vector3(...axis), 0, distance + 0.003);
    const hit = ray.intersectObjects(meshes, false)[0];
    assert(hit && Math.abs(hit.distance - distance) < 0.002,
      part + ' at ' + origin + ' expected ' + distance + ' m, got ' + hit?.distance);
  }
  for (const s of [-1, 1]) {
    // The shop cornice once cut across both portal openings. The leaves
    // clear the contact wire, with a recessed backing visible in its slot.
    for (const y of [3.89, 4.1, 5.55, 5.87])
      measure('door leaf', [32 * s, y, 21.56], [s, 0, 0], 0.606);
    measure('wire slot', [32 * s, CONTACT_WIRE.height, 21.56], [s, 0, 0], 0.726);
    measure('quay rail', [s * 4.68, 1.1, -25.7], [0, 0, -1], 0.1288);
    measure('screen post', [s * 2.3, 1.73, 13.825], [-s, 0, 0], 0.177);
    measure('screen rail', [s * 2.3, 1.07, 14.7], [-s, 0, 0], 0.1795);
  }
  // The glass guard at the grill carries a folded metal shelf. A ray
  // down from the shelf sees steel at 1.456 m. Looking back up from
  // just outside a bracket finds the same plane on the shelf underside.
  const metal = detail.filter(m => m.material.name === 'detail-metal');
  const steel = detail.filter(m => m.material.name === 'detail-stainless');
  for (const x of [30.736, 28.99, 26.584]) {
    measure('shelf support', [x, 1.49, 26.977], [0, -1, 0], 0.034, steel);
    measure('shelf underside', [x, 1.397, 26.977], [0, 1, 0], 0.059, metal);
  }
  const down = [0, -1, 0];
  // The cold pans have 39 mm raised lips. The 11 mm gap between
  // pans should expose the counter. A single solid tray fails here.
  for (let j = 0; j < 6; j++) {
    const x = 26.98 + j * 0.276;
    measure('rolled pan lip', [x, 1.18, 26.905], down, 0.121, steel);
    if (j < 5) measure('counter between pans', [x + 0.138, 1.18, 27.06], down, 0.16, steel);
  }
  for (const x of [23.075, 23.225])
    measure('chiller pull', [x, 1.2, 27.4], [0, 0, 1], 0.109, steel);
  measure('insulated side', [24.1, 1.2, 27.91], [-1, 0, 0], 0.274);
  measure('recessed plinth', [24.1, 0.134, 27.91], [-1, 0, 0], 0.31);
  // Each backlit menu ends inside a narrow metal case. Beyond the
  // case the sight line reaches timber battens or the plaster lining.
  const cards = group.children.filter(m => m.material?.name === 'tideway-street-lit');
  const prints = group.children.filter(m => m.material?.name === 'tideway-street-print');
  const solid = detail.filter(m => ['detail-stone', 'detail-paint'].includes(m.name));
  for (const s of [-1, 1]) {
    // Look past the rim into the open planter. Ignore the sedges.
    measure('casting', [s * 17.3 + 0.28, 1.13, 16.05], down, 0.13, solid);
    measure('soil', [s * 17.3 + 0.2, 1.13, 15.35], down, 0.188, solid);
    const u = s < 0 ? -19.16 : 15.32;
    measure('equipment door', [u + s * 0.95, 1.63, 14.67], [-s, 0, 0], 0.233);
    measure('map', [u - s * 1.2, 1.6825, 11.35], [s, 0, 0], 0.469, cards);

    // All four panels face their own approach. Check the screen,
    // raised keypad legends and reader from the walk's endpoint.
    measure('ticket UI', [s * 8.93, 1.329, 15.65], [s, 0, 0], 0.396, cards);
    measure('key 1', [s * 8.93, 1.0775, 15.65 - s * 0.07], [s, 0, 0], 0.3905, prints);
    measure('reader', [s * 8.93, 1.041, 15.65 + s * 0.176], [s, 0, 0], 0.382, prints);
    measure('help', [s * 9.55, 1.695, 14.2], [0, 0, 1], 0.518, prints);
    measure('validator', [s * 9.55, 1.5, 16.9], [0, 0, -1], 0.509, cards);
  }
  const cases = detail.filter(m => m.material.name === 'detail-powder');
  for (const [x, width, wall] of [[-10.54, 2.60, 28.17], [26.17, 3.05, 28.2]]) {
    for (const side of [-1, 1]) {
      const at = offset => [x + side * (width / 2 + offset), 2.437, wall - 0.12];
      measure('price panel', at(-0.02), [0, 0, 1], 0.083, cards);
      measure('menu surround', at(0.008), [0, 0, 1], 0.084, cases);
      measure('clear wall', at(0.08), [0, 0, 1], 0.12, [...cards, ...detail]);
    }
  }
  for (const [x, y, z] of [[-5, 0, -12.12], [5, 0, -12.12], [-7.58, 0.25, 14.7],
    [7.58, 0.25, 14.7], [0, 0.25, 15.24]]) {
    measure('pressed pan', [x, y + 0.6, z], down, 0.13, panels);
    measure('arm above pan', [x + 0.27, y + 0.8, z], down, 0.124);
  }
  measure('cup lid', [8.197, 1.2, 14.674], down, 0.39);
}

const args = process.argv.slice(2);
if (args.includes('--check') || args.includes('--overlap')) await check(args.includes('--overlap'));
else {
  const names=args.filter(name=>!name.startsWith('--'));
  const poses = names.length ? names.map(name => {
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
  nativeFrame(job,args);
  console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs', 'graphics', JSON.stringify(job), '--nowait'], { encoding: 'utf8' }).trim());
}
