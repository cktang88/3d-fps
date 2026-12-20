import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { ForegroundDaylight } from '../../src/game/weapons/ForegroundDaylight.js';
import { daylightGrids, decodeDaylight, originFor } from '../../src/render/DaylightGrid.js';
import { skyAt } from '../../src/render/DayMeter.js';

function fixture() {
  const rig = { pose: { primary: [0,0,-.34], support: [0,0,-.58] }, root: new Group() };
  const view = new PerspectiveCamera(), world = new PerspectiveCamera();
  view.position.set(1,2,3);
  view.rotation.y = Math.PI / 2;
  view.add(rig.root);
  world.position.set(-14,1.65,35.5);
  world.rotation.y = -Math.PI / 2;
  const light = { uDayGrid: {value: null}, uDayOrigin: {value: new Vector3()}, uDayStrength: {value: 1} };
  const sun = new Vector3(0,1,0);
  const hand = new ForegroundDaylight();
  return { rig, view, world, sun, light, hand,
    step: raycast => hand.sample({raycast}, world, view, rig, sun, light) };
}

test('a jamb can separate the sunlight on the hands from the light at the eye', () => {
  const {rig, hand, world, step} = fixture();
  const start = world.position.clone();
  const lintel = (at,dir) => dir.y > .99 && at.x > -13.8;
  assert(Math.abs(step(lintel) - .30) < 1e-6);
  assert.equal(hand.amount, 0, 'a dark map without a field keeps its normal fill');
  assert(Math.abs(hand.point.x - start.x - .5008) < 1e-6);
  assert(hand.point.z === start.z);
  world.position.x += .3;
  world.rotation.y = Math.PI / 2;
  assert(Math.abs(step(lintel) - .78) < 1e-6);
  rig.root.scale.setScalar(.1);
  assert.equal(step(lintel), .08, 'wall-fit scale shortens reach');
  assert(world.position.distanceTo(hand.point) < .06);
  rig.root.position.set(0,0,-2);
  step(lintel);
  assert(Math.abs(hand.point.distanceTo(world.position) - .68) < 1e-6);
});

test('the light sample stays on the visible side of a wall, including point-blank contact', () => {
  const { hand, world, step } = fixture();
  for (const distance of [.28, .025, 0]) {
    const visible = step((at, dir, range) => {
      if (range < 1) return { distance };
      return at.x > world.position.x + distance;
    });
    assert.equal(visible, 1);
    assert(Math.abs(hand.point.distanceTo(world.position) - Math.max(0,distance-.045)) < 1e-6);
  }
});

test('the west office opening lights the yard side of the gun, with the hands deeper in shade', async () => {
  const {hand, light, world, step} = fixture();
  const dims = daylightGrids.depot;
  const bytes = await readFile(new URL('../../public/assets/daylight/depot.bin', import.meta.url));
  const image = {data: decodeDaylight('depot',gunzipSync(bytes)), width:dims[0], height:3*dims[1], depth:dims[2]};
  light.uDayGrid.value = {image};
  light.uDayOrigin.value.fromArray(originFor(dims));
  const around = point => skyAt(image, ...point.clone().sub(light.uDayOrigin.value).toArray());
  step(() => null);
  assert(hand.direction.x < -.35 && hand.direction.y > .35);
  assert(around(hand.point) < around(world.position) * .8);
  const inside = hand.visibility;
  world.rotation.y = Math.PI/2;
  step(() => null);
  assert(hand.visibility > inside + .10);
  assert(hand.direction.x < -.15);
});
