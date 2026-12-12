// node tools/qa/long_grip_motion.mjs
// Check the shipped, skinned gloves against visible model triangles while the
// regular camera, IK, sprint and finger animation layers are all running.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { measureGlove, surface } from './glove_surface.mjs';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, key, mouse, tap } = await inputFixture(['ak', 'rpk']);
const view = g.viewmodel, camera = view.viewCam;
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
const tick = n => { for (let i = 0; i < n; i++) g.update(1 / 60); };

let samples = 0, worstOverlap = 0, worstGap = 0;
let transfers = 0, worstTransfer = 0;

function checkTransfer(w, rig, label, mode) {
  w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
  tap('KeyR');
  tick(1);
  assert.equal(w.reloadType, mode);
  // Sample departure, mid-sweep, thumb closure and (for the tactical clip)
  // the reverse path. The empty return uses the separate contact animation.
  const phases = mode === 'empty' ? [0.018, 0.052, 0.082, 0.089] :
    [0.02, 0.055, 0.09, 0.098, 0.64, 0.69, 0.75, 0.774];
  for (const u of phases) {
    const target = u * w.stateDur;
    for (let i = 0; i < Math.ceil(target * 60) && w.stateTime < target - 1e-8; i++) {
      g.update(Math.min(1 / 60, target - w.stateTime));
    }
    assert(w.state === 'reload' && Math.abs(w.stateTime - target) < 1e-7, label + ' missed transfer frame');
    camera.updateMatrixWorld(true);
    // Rebuild for the moving prop. The broad width test can span the gap
    // between the separate side faces of the round mesh near contact.
    const { overlap } = measureGlove(rig, surface(rig), ['L']);
    assert(overlap < (rig.stats.drum ? 4 : 3),
      `${label} ${mode} at ${u} support glove overlap ${overlap.toFixed(2)} mm`);
    worstTransfer = Math.max(worstTransfer, overlap);
    transfers++;
  }
  tick(Math.ceil(60 * (w.stateDur - w.stateTime)) + 60);
  assert.equal(w.state, 'idle');
}

function check(rig, grid, variant, phase) {
  const label = variant + ' ' + phase;
  camera.updateMatrixWorld(true);
  const { tips, gaps, overlap, above } = measureGlove(rig, grid, ['L', 'R'], phase === 'aim' ? camera : null);
  const p = new Vector3();
  if (phase === 'aim') assert(Number.isFinite(above) && above < -0.08, label + ' glove above the sight line');
  for (const ik of Object.values(rig.fp.ik)) {
    const wrist = ik.hand.getWorldPosition(new Vector3());
    assert(wrist.distanceTo(ik.end.getWorldPosition(p)) < 0.0001, label + ' detached wrist');
  }
  for (let i = 0; i < tips.length; i++) {
    // The right index deliberately straightens during sprint.
    if (tips[i] === 'Bone_R007' && phase.startsWith('sprint')) continue;
    assert(gaps[i] < 3, label + ' gap at ' + tips[i] + ' was ' + gaps[i].toFixed(2) + ' mm');
    worstGap = Math.max(worstGap, gaps[i]);
  }
  assert(overlap < 1, label + ' glove buried by ' + overlap.toFixed(2) + ' mm');
  worstOverlap = Math.max(worstOverlap, overlap);
  samples++;
}

for (let slot = 0; slot < 2; slot++) {
  const w = g.inventory[slot], base = w.loadout;
  for (const variant of [undefined, 'vgrip', slot ? 'bipod' : 'agrip']) {
    for (const laser of [undefined, 'laser']) {
      w.setLoadout({ ...base, underbarrel: variant, laser });
      equip(slot);
      tick(85);
      const rig = view.rig, label = [w.id, variant, laser].filter(Boolean).join('/');
      camera.updateMatrixWorld(true);
      const grid = surface(rig);
      check(rig, grid, label, 'hip');
      mouse(2, true);
      tick(60);
      assert.equal(w.adsT, 1);
      check(rig, grid, label, 'aim');
      mouse(2, false);
      key('KeyW', true);
      key('ShiftLeft', true);
      tick(12);
      check(rig, grid, label, 'sprint transition');
      tick(48);
      assert(view.sprintBlend > 0.98);
      check(rig, grid, label, 'sprint');
      key('KeyW', false);
      key('ShiftLeft', false);
      if (!laser && (variant === base.underbarrel || variant === 'vgrip')) {
        tick(45);
        for (const mode of ['tac', 'empty']) {
          checkTransfer(w, rig, label, mode);
          check(rig, grid, label, mode + ' return to hip');
        }
      }
    }
  }
}
console.log(`${samples} poses. Largest fingertip gap ${worstGap.toFixed(2)} mm, deepest overlap ${worstOverlap.toFixed(2)} mm.`);
console.log(`${transfers} support-hand transition samples. Largest overlap estimate ${worstTransfer.toFixed(2)} mm.`);
