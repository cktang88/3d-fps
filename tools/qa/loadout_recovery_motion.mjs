// node tools/qa/loadout_recovery_motion.mjs
// Replay failed and out-of-order downloads using the shipped models.
import assert from 'node:assert/strict';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const { g } = await inputFixture(['m4', 'p226', 'ak', 'scar']);
const pending = [];
const assets = {
  model(key) { return new Promise(resolve => pending.push({ key, resolve })); },
};
const models = g.gunModels = Object.assign(new GunModels(assets), g.viewmodel.models);
models.manifest = Object.keys(models.fp);
models._fpLoading = {};
const defer = id => {
  const key = WEAPONS[id].model, { gltf } = models.fp[key];
  delete models.fp[key];
  delete models.src[key];
  return gltf;
};
const ak = defer('ak'), scar = defer('scar');
g.settings.loadout = { primary: 'm4', secondary: 'p226', attachments: {} };
g.audio.click = () => {};
g.buildLoadout();
const select = id => {
  g.settings.loadout.primary = id;
  return g.applyLoadoutChange();
};

// Assets.model resolves to null on download failure. Avoid hanging the test
// if a regression starts scheduling the same completed request indefinitely.
let attempts = 0;
const ensure = models.ensure.bind(models);
models.ensure = keys => {
  assert(++attempts <= 4, 'A selection retried without input');
  return ensure(keys);
};
const original = g.viewmodel.rig;
const failed = select('ak');
assert.equal(pending[0].key, 'fp_' + WEAPONS.ak.model);
pending[0].resolve(null);
assert.equal(await failed, false);
assert.equal(attempts, 1);
assert.ok(g.viewmodel.rig === original, 'failed selection replaced the active rig');
assert.ok(g.currentWeapon === original.weapon, 'failed selection replaced the current weapon');

// Clicking again retries. Two selections while loading share a request,
// and only the most recent selection may build the new pair.
const retry = select('ak'), latest = select('ak');
assert.equal(pending.length, 2);
pending[1].resolve(ak);
assert.deepEqual(await Promise.all([retry, latest]), [false, true]);
assert.equal(g.currentWeapon.id, 'ak');

// A cached selection applies synchronously. The slower request must not
// re-equip the active model when its download finishes.
const late = select('scar');
const cached = select('m4');
assert.equal(g.currentWeapon.id, 'm4');
const active = g.viewmodel.rig;
assert.equal(await cached, true);
pending[2].resolve(scar);
assert.equal(await late, false);
assert.ok(g.viewmodel.rig === active, 'late download replaced the cached selection');
assert.equal(await select('scar'), true);
assert.equal(g.currentWeapon.id, 'scar');
assert.equal(pending.length, 3);
