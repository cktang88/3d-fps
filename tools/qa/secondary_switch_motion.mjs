// node tools/qa/secondary_switch_motion.mjs
// The first live slot change should only attach the rig prepared with the loadout.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, tap } = await inputFixture(['m4', 'p226', 'm1911']);
const view = g.viewmodel;
g.gunModels = Object.assign(new GunModels(null), view.models);
const loadout = g.settings.loadout = {
  primary: 'm4', secondary: 'p226', attachments: { p226: { optic: 'reddot' } },
};
p.spawn(new Vector3(0, 0.03, 0), 0);
let equips = 0;
g.audio.click = (name) => { if (name === 'equip') equips++; };

function checkPrepared() {
  assert.equal(g.slot, 0);
  assert.ok(g.currentWeapon === g.inventory[0], 'primary slot is not equipped');
  assert.ok(view.rig.weapon === g.currentWeapon, 'rig no longer matches the equipped slot');
  assert.ok(view.rig.root.parent === view.holder, 'active rig detached from the viewmodel');
  const spare = [...view.rigs.values()].find(rig => rig.weapon === g.inventory[1]);
  assert(spare, 'secondary rig was deferred until the first live switch');
  assert.ok(spare.root.parent === null, 'inactive rig attached to the scene');
  assert.equal(view.rigs.size, 2, 'only the selected pair should be cached');
  return spare;
}

g.buildLoadout();
const prepared = checkPrepared();
assert.equal(equips, 1, 'preparation played the secondary equip sound');
assert.equal(prepared.aim.reticle.visible, false);
for (let i = 0; i < 60; i++) g.update(1 / 60);
tap('Digit2');
for (let i = 0; i < 11; i++) g.update(1 / 60);
assert.equal(g.slot, 1);
assert.ok(view.rig === prepared, 'slot switch rebuilt the rig');
assert.ok(view.rig.root.parent === view.holder, 'active rig detached from the viewmodel');
assert.equal(equips, 2);
assert.ok(prepared.root.visible, 'the live slot changed without presenting its first pose');

// A resize can redraw the paused backdrop immediately after changing the selection.
g.paused = true;
g.match.state = 'live';
loadout.secondary = 'm1911';
await g.applyLoadoutChange();
assert.ok(prepared.aim.reticle.parent === null, 'old reticle left on the camera');
assert.equal(checkPrepared().weapon.id, 'm1911');
window.__qaSkipRender = false;
g.renderer.renderer.info.reset = () => {};
const visible = [];
g.renderer.render = () => visible.push(view.holder.visible && view.rig.root.visible);
g.renderer.internalSize = { w: 960, h: 540 };
g.update(1 / 60);
g.renderer.internalSize = { w: 800, h: 450 };
g.update(1 / 60);
g.paused = false;
g.update(1 / 60);
assert.deepEqual(visible, [false, false, true], 'draw a replacement only after its first pose');
