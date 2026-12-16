// node --test tools/qa/place_audio.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Euler, Quaternion, Vector3 } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { MOVE } from '../../src/game/Player.js';
import { MAPS } from '../../src/world/Maps.js';
import { cameraPose, views } from '../../src/world/MapViews.js';
import { createPlaceMix, underRoof, updatePlaceMix } from '../../src/world/ambience/PlaceAudio.js';
import { loadMap } from './depot_fixture.mjs';
import { inspection } from './map_inspection.mjs';

// Supplement the existing cameras with approaches to the quieter side streets,
// machinery and upper floors. Same feet and look-at convention as MapViews.
const approaches = {
  depot: [
    ['power',14,0,-45,13,2,-45], ['upperOffice',3,3.4,42,0,5,40],
    ['outsideAC',-5,0,45,-4,4,44], ['westRail',-47,0,-8,-52,2,-12],
    ['pumpHouse',14,0,-15,16,2,-17],
  ],
  caldera: [
    ['pump',15,0,-25,18,2,-25], ['eastIntake',36,0,0,32,3,1],
    ['innerWest',-5,0,18,-7,3,17], ['innerEast',5,0,22,7,3,23],
  ],
  saffron: [
    ['westShop',-19,0,12,-16,2,11], ['eastShop',19,0,12,16,2,11],
    ['westAC',-25,0,-8,-25,3,-12], ['eastAC',25,0,-12,25,3,-8],
    ['westPalm',-22,0,-25,-20,3,-26],
  ],
  orchard: [['westCorner',-23,0,-20,-20,4,-21]],
  keel: [['westPower',-14,0,4,-13,2,7], ['eastPower',13,0,-4,13,2,-7]],
  tideway: [
    ['westTram',-12,0,19,-9,2,20], ['vent',-32,0,0,-33,3,-2],
    ['westPier',-23,0,-24,-25,1,-26],
  ],
};

// Check the choice of recording as well as its direction. The shipped mono
// files have matching RMS levels, so these spots should favor the local loop.
const landmarks = {
  depot: { warehouse: 'fan', officedesk: 'fan', pumpHouse: 'generator', southeast: 'rail' },
  caldera: { drum: 'fan', ravine: 'generator', boiler: 'fan' },
  saffron: { tower: 'fountain', souk: 'market', northback: 'birds', alley: 'fan' },
  orchard: { cellar: 'birds', arbour: 'insects' },
  keel: { ice: 'gulls', westPower: 'generator', winch: 'fan' },
  tideway: { walk: 'ferry', coffee: 'fan', tramdoors: 'rail', piergate: 'water' },
};

const openAir = { isIndoors: () => false, conditions: { time: 'day', weather: 'clear' } };
const clearPath = { lineOfSight: () => true };
const up = new Vector3(0, 1, 0);
const down = new Vector3(0, -1, 0);

for (const id of Object.keys(MAPS)) test(id + ' local sounds have clear approaches and follow listener direction', async t => {
  const { level, physics } = await loadMap(id);
  t.after(() => physics.world.free());
  level.conditions = openAir.conditions;
  const mix = createPlaceMix(id);
  const clear = createPlaceMix(id);
  const turned = createPlaceMix(id);
  const capsule = new physics.R.Capsule(MOVE.standHeight / 2 - MOVE.radius, MOVE.radius);
  const direct = new Set();
  const heard = {};
  let obstructed = 0, sided = 0, rooms = 0;
  // The two framing shots below intersect scenery at standing height.
  const stops = [...(views[id] ?? []), ...inspection[id], ...approaches[id]]
    .filter(([name]) => !(id === 'orchard' && name === 'press' || id === 'tideway' && name === 'ferry'));
  for (const stop of stops) {
    const { name, pos: feet, yaw, pitch } = cameraPose(stop);
    const body = new Vector3(...feet).addScaledVector(up, MOVE.standHeight / 2);
    assert(!physics.world.intersectionWithShape(body, new Quaternion(), capsule, undefined, groups(G.PLAYER, G.WORLD)), name);
    const pos = new Vector3(...feet).addScaledVector(up, MOVE.eyeStand);
    const floor = physics.raycast(pos, down, MOVE.eyeStand + .05);
    assert(floor && floor.distance >= MOVE.eyeStand, name + ' needs a standing floor');
    const fwd = new Vector3(0, 0, -1).applyEuler(new Euler(pitch, yaw, 0, 'YXZ'));
    const right = fwd.clone().cross(up);
    updatePlaceMix(mix, { pos, fwd }, level, physics);
    updatePlaceMix(clear, { pos, fwd }, openAir, clearPath);
    updatePlaceMix(turned, { pos, fwd: new Vector3(-fwd.x, fwd.y, -fwd.z) }, level, physics);
    if (landmarks[id][name]) {
      const strongest = mix.reduce((a, b) => a.gain > b.gain ? a : b);
      assert(strongest.gain > .01, name);
      heard[name] = strongest.sample;
    }
    for (const [i, s] of mix.entries()) {
      const at = name + ' / ' + s.name;
      assert(s.gain >= 0 && s.gain <= s.level && Math.abs(s.pan) <= 1 && s.cutoff > 0, at);
      assert.equal(turned[i].gain, s.gain, at);
      assert.equal(turned[i].cutoff, s.cutoff, at);
      assert(Math.abs(turned[i].pan + s.pan) < 1e-6, at);
      if (pos.distanceTo(s.pos) >= s.radius) {
        assert.equal(s.gain, 0, at);
        continue;
      }
      assert(s.gain > 0, at);
      const lateral = s.pos.clone().sub(pos).dot(right);
      if (Math.abs(lateral) > 1) {
        assert(s.pan * lateral > 0, at);
        sided++;
      }
      assert.equal(s.blocked, !physics.lineOfSight(pos, s.pos), at);
      const across = level.isIndoors(pos) !== level.isIndoors(s.pos);
      if (s.blocked || across) {
        assert(s.gain < clear[i].gain && s.cutoff < clear[i].cutoff, at);
        if (s.blocked) obstructed++;
        else rooms++;
      }
      if (!s.blocked && s.gain > s.level * .2) direct.add(s);
    }
    if (id === 'tideway' && ['walk', 'underpass'].includes(name)) {
      assert.equal(underRoof(level, pos), name === 'underpass');
      assert.equal(mix.find(s => s.sample === 'ferry').blocked, name === 'underpass');
    }
    if (id === 'orchard' && ['harvest', 'cellar'].includes(name)) {
      const sample = name === 'harvest' ? 'insects' : 'birds';
      const localGain = () => Math.max(...mix.filter(s => s.sample === sample).map(s => s.gain));
      const day = localGain();
      level.conditions = { time: 'dusk', weather: 'clear' };
      updatePlaceMix(mix, { pos, fwd }, level, physics);
      const dusk = localGain();
      assert(sample === 'birds' ? dusk < day : dusk > day);
      level.conditions.weather = 'rain';
      updatePlaceMix(mix, { pos, fwd }, level, physics);
      assert(localGain() < dusk);
      level.conditions = openAir.conditions;
    }
  }
  t.diagnostic(`${stops.length} stops, ${direct.size}/${mix.length} direct sources, ${sided} left/right checks, ${obstructed} obstructed, ${rooms} open room crossings`);
  assert.deepEqual(heard, landmarks[id]);
  assert(obstructed && sided);
  if (id === 'depot') assert(rooms > 0);
  assert.deepEqual(mix.filter(s => !direct.has(s)).map(s => s.name), [], 'No clear approach above 20% of peak gain');
});

test('a free path fades with distance and centers when passing the source', () => {
  const mix = createPlaceMix('saffron');
  const fountain = mix.find(s => s.sample === 'fountain');
  const fwd = new Vector3(0, 0, -1);
  let previous = Infinity;
  for (const fraction of [0, .01, .1, .25, .5, .75, .99, 1.01]) {
    const pos = fountain.pos.clone();
    pos.x -= fraction * fountain.radius;
    updatePlaceMix(mix, { pos, fwd }, openAir, clearPath);
    assert(fountain.gain < previous);
    previous = fountain.gain;
    if (fraction <= .01) assert(Math.abs(fountain.pan) < .1);
    if (fraction === .25) assert(fountain.pan > .5);
  }
  assert.equal(previous, 0);
});
