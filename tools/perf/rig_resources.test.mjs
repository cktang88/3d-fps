// node --test tools/perf/rig_resources.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from '../qa/input_fixture.mjs';

// Include the lazy bone textures and the insert created during a reload.
function resources(view) {
  const seen = new Set();
  function visit(o) {
    if (o.isSkinnedMesh) {
      if (!o.skeleton.boneTexture) o.skeleton.computeBoneTexture();
      seen.add(o.skeleton.boneTexture);
    }
    if (o.geometry) seen.add(o.geometry);
    for (const m of [o.material].flat()) if (m) {
      seen.add(m);
      for (const value of Object.values(m)) if (value?.isTexture) seen.add(value);
    }
  }
  for (const rig of view.rigs.values()) {
    if (rig.weapon.id === 'p226') {
      rig.fp.captureHome(rig.root);
      rig.magGeo ??= view._magGeo(rig);
      assert.ok(rig.magGeo.insert);
    }
    rig.root.traverse(visit);
    rig.aim.reticle?.traverse(visit);
  }
  return seen;
}

test('changing a selection disposes only the resources of the discarded first-person rigs', async () => {
  const { g } = await inputFixture([...PRIMARY_LIST, ...SECONDARY_LIST]);
  const view = g.viewmodel;
  g.audio.click = () => {};
  g.gunModels = Object.assign(new GunModels(null), view.models);
  for (const [id, src] of Object.entries(view.models.src)) g.gunModels._prepGun(id, src);
  const attachments = { m4: { laser: 'laser' }, ak: { underbarrel: 'agrip' }, p226: { optic: 'reddot' } };
  const lo = g.settings.loadout = { primary: PRIMARY_LIST[0], secondary: 'p226', attachments };
  g.buildLoadout();
  function pair() {
    const cached = [...view.rigs.values()];
    assert.equal(cached.length, 2);
    return g.inventory.map(w => {
      const rig = cached.find(r => r.weapon === w);
      assert.ok(rig && rig.stats === w.stats);
      const arm = rig.fp.mesh;
      assert.equal(arm.frustumCulled, false);
      assert.equal(arm.material.transparent, false);
      assert.ok(arm.boundingSphere?.radius > 0, w.id + ' would skin the arm for sorting on first draw');
      assert.notEqual(arm.boundingSphere, arm.geometry.boundingSphere);
      for (const ik of Object.values(rig.fp.ik)) {
        assert.equal(ik.sleeve?.length, 24, w.id + ' should prepare sleeve edges before the first draw');
      }
      return rig;
    });
  }
  async function replace(slot) {
    const old = pair(), removed = old[slot];
    const label = removed.weapon.id + ' slot ' + slot;
    view._showShell(removed, new Vector3());
    const previous = resources(view);
    const disposed = new Map();
    const count = ({ target }) => disposed.set(target, (disposed.get(target) || 0) + 1);
    for (const resource of previous) resource.addEventListener('dispose', count);
    assert.ok(await g.applyLoadoutChange(), label);
    const next = pair();
    assert.ok(next[1 - slot] === old[1 - slot], label + ' unchanged rig rebuilt');
    assert.ok(next[slot] !== removed && removed.root.parent === null, label + ' old rig detached');
    assert.ok(!removed.aim.reticle?.parent, label + ' old marker detached');
    assert.ok(view.shell.parent === null, label + ' old shell detached');
    assert.ok(view.rig === next[0] && next[0].root.parent === view.holder && !next[1].root.parent);
    view._showShell(view.rig, new Vector3());
    const current = resources(view);
    for (const resource of previous) {
      resource.removeEventListener('dispose', count);
      const expected = current.has(resource) ? 0 : 1;
      assert.equal(disposed.get(resource) ?? 0, expected, label + ' ' + resource.type + ' disposal');
    }
    assert.ok(disposed.size > 0 && disposed.size < previous.size, label + ' exercised both private and shared resources');
  }
  // Keep both source assets present while measuring disposal. An unused
  // source mesh still belongs to the model cache when switching to a new ID.
  for (const primary of PRIMARY_LIST) {
    if (lo.primary !== primary) {
      const spare = pair()[1];
      lo.primary = primary;
      assert.ok(await g.applyLoadoutChange());
      assert.ok(pair()[1] === spare);
    }
    attachments.p226.magazine = attachments.p226.magazine ? null : 'extmag';
    await replace(1);
    const option = primary === 'rpk' || primary === 'm870' ? { laser: 'laser' } : { magazine: 'extmag' };
    attachments[primary] = { ...attachments[primary], ...option };
    await replace(0);
  }
});

test('edits preserve unchanged ammo and actions, switches and respawns still reset the draw', async () => {
  const { g, tap } = await inputFixture(['m4', 'p226', 'm1911']);
  const view = g.viewmodel;
  g.gunModels = Object.assign(new GunModels(null), view.models);
  const lo = g.settings.loadout = { primary: 'm4', secondary: 'p226', attachments: {} };
  const tick = n => { for (let i = 0; i < n; i++) g.update(1 / 60); };
  g.match.pickSpawn = () => ({ pos: new Vector3(0, 0.03, 0), yaw: 0 });
  g.hud.prompt = g.audio.play = () => {};
  let equips = 0;
  g.audio.click = key => { if (key === 'equip') equips++; };
  g.buildLoadout();
  g.spawnPlayer();
  tick(60);
  const primary = g.currentWeapon, active = view.rig;
  primary.ammo = 5;
  primary.reserve = 9;
  tap('KeyR'); tick(10);
  const pose = view.reloading, elapsed = primary.stateTime;
  assert.ok(pose && primary.state === 'reload');
  g.paused = true;
  lo.secondary = 'm1911';
  lo.attachments.m4 = { laser: null }; // explicit and implicit empty slots match
  assert.ok(await g.applyLoadoutChange());
  assert.ok(view.rig === active && view.reloading === pose && g.currentWeapon === primary);
  assert.deepEqual([primary.ammo, primary.reserve, primary.stateTime, equips], [5, 9, elapsed, 2]);

  // Editing during a reversed switch must not complete the earlier swap or
  // leave a buffered action on the next draw.
  g.paused = false;
  tap('Digit2'); tick(3);
  tap('Digit1'); tap('KeyR'); tick(1);
  assert.ok(view.returningToSlot && g.input.returnAction === 'reload');
  lo.attachments.m1911 = { optic: 'reddot' };
  assert.ok(await g.applyLoadoutChange());
  tick(60);
  assert.ok(!view.holstering && !view.reloading && view.rig === active);
  assert.deepEqual([g.slot, primary.state, primary.ammo, primary.reserve, equips], [0, 'idle', 5, 9, 3]);

  tap('Digit2'); tick(60);
  const secondary = g.currentWeapon, spare = view.rig;
  assert.equal(secondary.id, 'm1911');
  secondary.ammo = 2;
  lo.attachments.m4.optic = null;
  assert.ok(await g.applyLoadoutChange());
  assert.ok(g.slot === 0 && g.currentWeapon !== primary && g.currentWeapon.loadout.optic === null);
  assert.ok(!spare.root.parent && !spare.aim.reticle.visible);
  tick(60); tap('Digit2'); tick(60);
  assert.ok(view.rig === spare && g.currentWeapon === secondary && secondary.ammo === 2);
  const pair = g.inventory;
  g.spawnPlayer();
  assert.ok(g.inventory === pair && g.slot === 0 && view.rig.weapon === pair[0] && view.rigs.size === 2);
  for (const w of pair) assert.deepEqual([w.ammo, w.reserve], [w.stats.mag, w.stats.reserve]);

  lo.secondary = 'p226';
  lo.attachments = {};
  assert.ok(await g.applyLoadoutChange());
  assert.ok(g.inventory.every((w, i) => w !== pair[i]));
  assert.ok(view.rigs.size === 2 && view.rig.weapon === g.currentWeapon && !spare.aim.reticle.parent);
});
