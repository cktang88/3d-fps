// node tools/qa/loadout_selection_motion.mjs
// Exercise the paused menu's click handlers with live slots and delayed model availability.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

const { g, p, tap } = await inputFixture(['m4', 'p226', 'ak']);
const { Menu } = await import('../../src/ui/Menu.js');
let ready = false, finish, saves = 0, updates = 0;
globalThis.localStorage = { setItem() { saves++; } };
g.gunModels = {
  has: ids => ready || !ids.includes(WEAPONS.ak.model),
  ensure: () => new Promise(resolve => { finish = ok => { ready = ok; resolve(); }; }),
};
const lo = g.settings.loadout = { primary: 'm4', secondary: 'p226', attachments: { p226: { optic: null } } };
g.audio.click = g.audio.ui = () => {};
g.startMatch = () => assert.fail('menu selection started a new match');
p.spawn(new Vector3(0, 0.03, 0), 0);
g.buildLoadout();
const tick = n => { for (let i = 0; i < n; i++) g.update(1 / 60); };
tick(60); tap('Digit2'); tick(60); tap('KeyI'); tick(8);
g.paused = true;
const pair = g.inventory, active = g.currentWeapon, rigs = [...g.viewmodel.rigs.values()];
active.ammo = 3; active.reserve = 7;
const elapsed = active.stateTime;
assert.equal(active.state, 'inspect');

const requests = [], apply = g.applyLoadoutChange.bind(g);
g.applyLoadoutChange = () => {
  const request = apply();
  requests.push(request);
  return request;
};
const menu = Object.assign(Object.create(Menu.prototype), {
  game: g, s: g.settings, paused: true, gsWeapon: lo.primary,
  el: { classList: { contains: () => true } },
  _updateInspectButton() { updates++; }, _rerender(selector) { this.focus = selector; },
});
function click(selector, dataset) {
  const button = Object.assign(new EventTarget(), { dataset });
  menu.main = { querySelector: () => null, querySelectorAll: key => key === selector ? [button] : [] };
  menu.bindPage();
  button.dispatchEvent(new Event('click'));
}
const choose = id => click('[data-gs-weapon]', { gsWeapon: id, gsSlot: WEAPONS[id].slot });
const option = (slot, value) => click('[data-gs-att]', { gsAtt: slot, gsVal: value });
function checkPausedPair() {
  assert(g.started && g.paused && g.slot === 1 && g.currentWeapon === active && g.inventory === pair);
  assert.deepEqual([active.ammo, active.reserve, active.state, active.stateTime], [3, 7, 'inspect', elapsed]);
  assert(rigs.every(rig => [...g.viewmodel.rigs.values()].includes(rig)));
}

choose('p226'); choose('p226'); option('optic', ''); // explicit removal of a default
assert.equal(menu.gsWeapon, 'p226');
assert.equal(menu.focus, '[data-gs-weapon="p226"]');
choose('m4'); option('optic', 'reddot'); option('laser', ''); // implicit default and empty slot
assert.deepEqual([requests.length, saves, updates], [0, 0, 0]);
checkPausedPair();

// Returning to the active pair supersedes the download, even if it succeeds later.
choose('ak'); choose('ak');
assert.equal(requests.length, 1);
choose('m4');
finish(true);
await Promise.all(requests);
assert.equal(updates, 0);
checkPausedPair();

// The same saved choice must retry after failure. A real edit applies once.
ready = false;
choose('ak'); finish(false);
assert.equal(await requests.at(-1), false);
checkPausedPair();
choose('ak'); finish(true);
assert.equal(await requests.at(-1), true);
assert.equal(g.currentWeapon.id, 'ak');
option('optic', '');
assert.equal(await requests.at(-1), true);
assert.equal(lo.attachments.ak.optic, null);
assert.equal(g.inventory[0].loadout.optic, null);
option('optic', '');
assert.deepEqual([requests.length, saves, updates], [5, 4, 2]);
console.log('Paused selections preserved both slots, cancelled stale downloads and retried failed ones.');
