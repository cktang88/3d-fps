// node tools/qa/m24_motion.mjs
// Exercise the hand-only clips from the shipped donor skeleton.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LoadingManager, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { measureGlove, surface } from './glove_surface.mjs';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, tap } = await inputFixture(['m24']);
const view = g.viewmodel, camera = view.viewCam;
const asset = name => readFile(new URL('../../public/assets/' + name, import.meta.url));
const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const donor = await asset('models/weapons/animated_reload_arms.glb');
view.models.armsReload = await loader.parseAsync(Uint8Array.from(donor).buffer, '');
view.models.tplAnims = new FPAnims(JSON.parse(await asset('anims/fp_rifle_anims.json')));
view._buildAnimatedArms();

const at = node => node.getWorldPosition(new Vector3());
const dt = 1 / 60;
function check(mode) {
  const w = equip(), rig = view.rig;
  const { hand, end, fo } = rig.fp.ik.L, fingers = rig.fp.fingers.L;
  for (let i = 0; i < 75; i++) g.update(dt);
  camera.updateMatrixWorld(true);
  const grid = surface(rig);
  const start = rig.root.worldToLocal(at(hand));
  // The old cuff crossed the bottom corner even at rest. Check the
  // skinned fingertips too, so moving the hand off the mesh cannot pass.
  const cuff = at(rig.fp.ik.R.hand).project(camera);
  const right = measureGlove(rig, grid, ['R']);
  assert(cuff.y < -1, 'right wrist covers the resting silhouette');
  assert(right.overlap < 2 && Math.max(...right.gaps) < 5, 'right glove lost contact');
  const rest = measureGlove(rig, grid, ['L']);
  assert(rest.overlap < 1 && Math.max(...rest.gaps) < 3, 'M24 missed resting grip');
  w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
  tap('KeyR');
  g.update(dt);
  assert.equal(w.reloadType, mode);
  let travel = 0, depth = 0, bend = 0, samples = 0, step = 0;
  let previous = start;
  for (let i = 0; i < 300 && w.state === 'reload'; i++, g.update(dt)) {
    const u = w.stateTime / w.stateDur;
    camera.updateMatrixWorld(true);
    const wrist = at(hand);
    assert(wrist.distanceTo(at(end)) < 0.0001, 'M24 detached wrist');
    const knuckles = at(fingers.index[0].b).lerp(at(fingers.others[6].b), 0.5);
    bend = Math.max(bend, wrist.clone().sub(at(fo)).angleTo(knuckles.sub(wrist)) * 180 / Math.PI);
    const local = rig.root.worldToLocal(wrist);
    travel = Math.max(travel, local.distanceTo(start) * rig.scale);
    step = Math.max(step, local.distanceTo(previous) * rig.scale);
    previous = local;
    const sample = measureGlove(rig, grid, ['L']);
    depth = Math.max(depth, sample.overlap);
    assert(sample.overlap < 1, mode + ' at ' + u.toFixed(3) + ' glove buried by ' + sample.overlap.toFixed(2) + ' mm');
    if (u >= 0.38 && u <= 0.43) assert(Math.min(...sample.gaps) < 4, 'M24 missed mid-clip contact');
    if (u >= 0.9) assert(Math.max(...sample.gaps) < 3, 'M24 failed to return to grip');
    samples++;
  }
  assert.equal(w.state, 'idle');
  assert(travel > 0.2 && step < 0.04, 'M24 missing or discontinuous travel');
  assert(bend < 85, 'M24 excessive wrist bend');
  console.log(w.loadout.underbarrel || 'default', mode, samples, 'poses, overlap (mm)', depth.toFixed(2), 'wrist bend (deg)', bend.toFixed(1));
}

const base = g.inventory[0].loadout;
for (const loadout of [base, { ...base, underbarrel: 'bipod', laser: 'laser', magazine: 'extmag' }]) {
  g.inventory[0].setLoadout(loadout);
  check('tac');
  check('empty');
}
