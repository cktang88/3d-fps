// Every detachable magazine fits its well (src/game/weapons/MagWell.js), measured on the shipped first-person rigs in
// true-size millimetres (tools/qa/mag_well.mjs): seated centred and square with no wall poking into it and no open
// seam, standard, extended and fast magazines alike, and on the way out and in (tactical and empty reloads, at
// 0.004 of the clip) it runs along the well (AK / RPK: rocked off and onto the front hook) until clear of the lip.
// Bots carry the same magazines: their strip and seat follow the same well.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LoadingManager, Matrix4, Quaternion, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Physics } from '../../src/core/Physics.js';
import { parseFP } from '../../src/game/weapons/FPRig.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { followWell } from '../../src/game/weapons/MagWell.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { characterTemplate } from './character_fixture.mjs';
import { inputFixture } from './input_fixture.mjs';
import { MM, magLocal, measureWell, penetration, seatedFit } from './mag_well.mjs';

const GUNS = ['m4', 'ak', 'scar', 'mp5', 'vss', 'rpk', 'awm', 'p226', 'm1911'];
const TOP = 0.004; // the top 2 mm (K-space) sit between the feed lips under the bolt / slide
// Limits (true mm, degrees). Exceptions are the shipped meshes' own features, each measured and explained:
const LIMIT = {
  pen: 0.5, path: 0.5, off: 0.5, rot: 0.5, gap: [-0.05, 1.5],
  // Magazine rib against the bolt-catch step on the left wall, inside the closed lower. Recentring this
  // magazine any way at all (0.1 mm) buries the fitted support glove at the seat (grip_motion).
  m4: { pen: 0.7, path: 0.7 },
  // The magazine is bent 8.5 degrees below 35 mm and its well follows it: no straight stroke clears the top edge of
  // the well liner (21 mm deep, inside the closed lower) by less than this.
  mp5: { pen: 0.9, path: 1.4 },
  // Short (21 mm), open-fronted well with uneven side walls: the rotation readings fit lines to a few slices (under
  // 0.5 mm over the well). The magazine is 2% wider than authored; any wider buries the fitted support glove's
  // fingers in its side at the seat (grip_motion), so 1.7-1.9 mm stays at each side.
  vss: { rot: 2.5, gap: [-0.05, 1.9] },
  // The receiver's floor plate closes over the lip, so the magazine passes through it (2 mm band) and the side
  // clearance above it is hidden.
  ak: { floor: 0.004, gap: null },
  rpk: { floor: 0.004, gap: null },
  // Only the base plate is modelled, under the grip (no seam).
  p226: { gap: null },
  // The ejector reaches down over the left feed lip (3 mm below the top), inside the frame.
  m1911: { top: 0.008 },
};
const lim = (id, k) => (LIMIT[id] && k in LIMIT[id] ? LIMIT[id][k] : LIMIT[k]);

const { g, equip } = await inputFixture(GUNS);
const vm = g.viewmodel;
vm.models.tplAnims = new FPAnims(JSON.parse(await readFile(new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url), 'utf8')));

const variants = id => [null, ...['extmag', 'fastmag'].filter(m => WEAPONS[id].attachments.includes(m) && !WEAPONS[id].drum)];
const _m = new Matrix4(), _p = new Vector3(), _e = new Vector3(), _q = new Quaternion();

function home(rig) {
  rig.magazine.position.copy(rig.magHome.p);
  rig.magazine.quaternion.copy(rig.magHome.q);
  rig.magazine.visible = true;
  rig.root.updateMatrixWorld(true);
}

/** The magazine pivot's displacement from home and its off-path error (true mm), WeaponRoot space. */
function offPath(rig) {
  rig.root.updateMatrixWorld(true);
  const W = rig.magWell, inv = _m.copy(rig.root.matrixWorld).invert();
  _p.setFromMatrixPosition(rig.magazine.matrixWorld).applyMatrix4(inv).sub(W.pivot);
  const s = _p.length();
  followWell(W, _e.copy(_p), _q.identity());
  return { s, err: s <= W.reach ? _e.distanceTo(_p) * MM : 0 };
}

const lengths = {};
for (const [slot, w] of g.inventory.entries()) {
  const id = w.id;
  for (const magazine of variants(id)) {
    const label = `${id} ${magazine || 'standard'}`;
    test(label + ' magazine fits its well', () => {
      w.setLoadout({ ...WEAPONS[id].defaults, magazine }, true);
      equip(slot);
      for (let i = 0; i < 20; i++) g.update(1 / 60);
      const rig = vm.rig;
      assert(rig.magazine && rig.magWell, label + ' has no magazine well');
      home(rig);
      const well = measureWell(rig), local = magLocal(rig), floor = lim(id, 'floor') || 0, top = lim(id, 'top') || TOP;
      lengths[label] = { len: (well.top - well.bottom) * MM, top: well.top * MM };

      // Seated.
      const pen = penetration(rig, well, local, top, floor), fit = seatedFit(rig, well);
      const at = p => (p.at ? ` (${p.at.side} wall, ${p.at.depth.toFixed(0)} mm deep)` : '');
      assert(pen.mm <= lim(id, 'pen'), `${label} seated: wall ${pen.mm.toFixed(2)} mm into the magazine${at(pen)}`);
      for (const k of ['x', 'z']) if (fit[k] !== null) {
        assert(Math.abs(fit[k]) <= lim(id, 'off'), `${label} seated ${k} offset ${fit[k].toFixed(2)} mm`);
      }
      for (const k of ['pitch', 'roll', 'yaw']) if (fit[k] !== null) {
        assert(Math.abs(fit[k]) <= lim(id, 'rot'), `${label} seated ${k} ${fit[k].toFixed(2)} deg`);
      }
      const gap = lim(id, 'gap');
      if (gap) for (const [side, v] of Object.entries(fit.gap)) if (v !== null) {
        assert(v >= gap[0] && v <= gap[1], `${label} seated ${side} clearance ${v.toFixed(2)} mm`);
      }

      // Out and in.
      for (const type of ['tac', 'empty']) {
        let worst = { mm: 0 }, wu = 0, drift = 0, du = 0, engaged = 0;
        for (let u = 0; u <= 1; u += 0.004) {
          vm._updateReload(rig, { progress: u, type });
          if (!rig.magazine.visible) continue;
          const { s, err } = offPath(rig);
          if (s > rig.magWell.reach + rig.magWell.band) continue;
          if (s > 1e-4 && s <= rig.magWell.reach) engaged++;
          if (err > drift) { drift = err; du = u; }
          const p = penetration(rig, well, local, top, floor);
          if (p.mm > worst.mm) { worst = p; wu = u; }
        }
        home(rig);
        assert(engaged > 0, `${label} ${type}: the magazine never moves in the well`);
        assert(drift <= 0.5, `${label} ${type}: ${drift.toFixed(2)} mm off the well's path at u ${du.toFixed(3)}`);
        assert(worst.mm <= lim(id, 'path'), `${label} ${type}: wall ${worst.mm.toFixed(2)} mm into the magazine at u ${wu.toFixed(3)}${at(worst)}`);
      }
    });
  }
}

test('extended magazines are longer below the well, same top', () => {
  for (const id of GUNS) {
    const std = lengths[`${id} standard`], ext = lengths[`${id} extmag`];
    if (!ext) continue;
    assert(Math.abs(ext.top - std.top) < 0.05, `${id} extended magazine top moved ${(ext.top - std.top).toFixed(2)} mm`);
    assert(ext.len > std.len * 1.1, `${id} extended magazine only ${ext.len.toFixed(1)} mm vs ${std.len.toFixed(1)} mm`);
  }
});

test('bot magazines strip and seat along the well', async (t) => {
  const tpl = await characterTemplate();
  tpl.gunModels = { src: {} };
  const loader = new GLTFLoader(new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) })).setMeshoptDecoder(MeshoptDecoder);
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  physics.addStaticBox(new Vector3(0, -0.2, 0), new Vector3(8, 0.2, 8));
  physics.step(1 / 60);
  let checked = 0, sampled = 0;
  for (const id of GUNS.filter(id => !WEAPONS[id].pistol)) {
    const stats = WEAPONS[id], { model } = stats;
    if (!tpl.gunModels.src[model]) {
      const bytes = await readFile(new URL(`../../public/assets/models/fp/${model}.glb`, import.meta.url));
      tpl.gunModels.src[model] = parseFP(await loader.parseAsync(Uint8Array.from(bytes).buffer, ''), model).gun;
    }
    const bot = {
      game: { physics }, weapon: { id, stats, state: 'idle', stateTime: 0, stateDur: 2.5, reloadType: 'tac' },
      position: new Vector3(), velocity: new Vector3(), alive: true, yaw: 0, pitch: 0, crouch: 0,
    };
    const ch = tpl.instance(1);
    ch.onSpawn(bot);
    ch.attachWeapon(bot);
    if (!ch.mag) continue;
    const W = ch.magWell, d = new Vector3(), e = new Vector3(), q = new Quaternion();
    assert(W, id + ' bot magazine has no well');
    for (let i = 0; i < 20; i++) ch.update(1 / 60, bot);
    bot.weapon.state = 'reload';
    let engaged = 0, worst = 0, at = 0;
    for (let f = 0; f <= 150; f++) {
      bot.weapon.stateTime = f / 60;
      ch.update(1 / 60, bot);
      if (!ch.mag.visible) continue;
      d.copy(ch.mag.position).sub(ch.magHome.p); // gun space, as the well
      const s = d.length();
      if (s < 1e-5 || s > W.reach) continue;
      engaged++;
      followWell(W, e.copy(d), q.identity());
      const err = e.distanceTo(d) * MM;
      if (err > worst) { worst = err; at = f / 150; }
    }
    assert(worst <= 0.5, `${id} bot magazine ${worst.toFixed(2)} mm off the well's path at ${at.toFixed(2)} of the reload`);
    checked++;
    sampled += engaged;
  }
  assert(checked >= 5 && sampled > 20, `bot rifles with magazines: ${checked}, samples in the well: ${sampled}`);
});
