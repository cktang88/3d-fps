import assert from 'node:assert/strict';
import test from 'node:test';
import { inputFixture } from './input_fixture.mjs';

async function delayedEdit() {
  const { g, equip } = await inputFixture(['m4', 'p226', 'ak']);
  const { Menu } = await import('../../src/ui/Menu.js');
  const download = Promise.withResolvers();
  let ready = false;
  g.gunModels = {
    has: keys => ready || !keys.includes('ak47'),
    ensure: () => download.promise,
  };
  g.audio.ui = g.audio.click = () => {};
  const lo = g.settings.loadout = { primary: 'm4', secondary: 'p226', attachments: {} };
  const active = equip();
  g.buildLoadout();
  active.ammo = 3;
  g.paused = true;
  g.canvas.requestPointerLock = () => { document.pointerLockElement = g.canvas; };
  document.pointerLockElement = null;
  const classes = new Set(['on']);
  const menu = Object.assign(Object.create(Menu.prototype), {
    game: g, s: g.settings, paused: true, renderPage() {}, _updateInspectButton() {},
    el: {
      classList: { add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k), toggle() {} },
      focus() {}, querySelector: () => ({ style: {}, focus() {} }), querySelectorAll: () => [],
    },
  });
  lo.primary = 'ak';
  const applied = menu._applyLoadoutChange(true);
  return { g, menu, lo, active, async finish() { ready = true; download.resolve(); await applied; } };
}

for (const action of ['resume', 'inspect']) {
  test(`a delayed menu edit waits for the next pause after ${action}`, async () => {
    const { g, menu, lo, active, finish } = await delayedEdit();
    const pair = g.inventory, rig = g.viewmodel.rig;
    await menu.play(action);
    assert(!g.paused && !menu.isOpen);
    if (action === 'inspect') assert(g.input.inspectWeapon === active);
    await finish();
    assert.equal(lo.primary, 'ak');
    assert(g.inventory === pair && g.currentWeapon === active && g.viewmodel.rig === rig);
    assert.equal(active.ammo, 3);

    g.paused = true;
    menu.open(true);
    assert.equal(g.currentWeapon.id, 'ak');
    assert(g.inventory[1] === pair[1]);
  });
}

test('a denied lock leaves the edit active in the open menu', async () => {
  const { g, menu, finish } = await delayedEdit();
  delete g.canvas.requestPointerLock;
  await menu.play('resume');
  assert(g.paused && menu.isOpen);
  await finish();
  assert.equal(g.currentWeapon.id, 'ak');
});

test('a newer selection can supersede a still-pending retry', async () => {
  const { g, menu, lo, active, finish } = await delayedEdit();
  await menu.play('resume');
  g.paused = true;
  menu.open(true);
  lo.primary = 'm4';
  await menu._applyLoadoutChange(true);
  await finish();
  assert(g.currentWeapon === active);
  assert.equal(active.ammo, 3);
});
