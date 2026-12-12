// node --test tools/perf/rig_resources.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from '../qa/input_fixture.mjs';

// Keep both models and change one secondary option. Anything reused on the
// second build must survive, and every replaced resource must be released once.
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
      rig.magGeo = view._magGeo(rig);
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
  const attachments = { m4: { laser: 'laser' }, ak: { underbarrel: 'agrip' } };
  for (const primary of PRIMARY_LIST) {
    g.settings.loadout = { primary, secondary: 'p226', attachments: { ...attachments, p226: { optic: 'reddot' } } };
    assert.ok(await g.applyLoadoutChange(), primary + ' selection');
    view._showShell(view.rig, new Vector3());
    const old = [...view.rigs.values()], previous = resources(view);
    const disposed = new Map();
    const count = ({ target }) => disposed.set(target, (disposed.get(target) || 0) + 1);
    for (const resource of previous) resource.addEventListener('dispose', count);
    g.settings.loadout.attachments.p226.laser = 'laser';
    assert.ok(await g.applyLoadoutChange(), primary + ' option change');
    for (const rig of old) {
      assert.ok(rig.root.parent === null, primary + ' old rig detached');
      assert.ok(!rig.aim.reticle?.parent, primary + ' old marker detached');
    }
    assert.ok(view.shell.parent === null, primary + ' old shell detached');
    view._showShell(view.rig, new Vector3());
    const current = resources(view);
    for (const resource of previous) {
      resource.removeEventListener('dispose', count);
      const expected = current.has(resource) ? 0 : 1;
      assert.equal(disposed.get(resource) ?? 0, expected, primary + ' ' + resource.type + ' disposal');
    }
    assert.ok(disposed.size > 0 && disposed.size < previous.size, primary + ' exercised both private and shared resources');
  }
});
