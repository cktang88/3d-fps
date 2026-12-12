// Replay compact key and mouse taps while an interrupted slot change is reversing.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, mouse, tap, events, blur, lock } = await inputFixture(['m4', 'p226']);
const vm = g.viewmodel;
vm.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url), 'utf8')));
for (const hz of [30, 60, 120, 240]) {
  const tick = (n = 1) => { for (let i = 0; i < n; i++) g.update(1 / hz); };
  for (const slot of [0, 1]) {
    const away = slot ? 'Digit1' : 'Digit2', back = slot ? 'Digit2' : 'Digit1';
    for (const action of ['click', 'reload', 'blur', 'unlock', 'switch', 'replace']) {
      const label = hz + ' Hz slot ' + slot + ' ' + action;
      const w = equip(slot);
      tick(hz * 2);
      events.actions = 0;
      w.ammo = 5;
      tap('KeyR'); tick();
      assert.equal(w.state, 'reload', label);
      tick(Math.floor(0.4 * w.stateDur * hz));
      tap(away); tick();
      tap(back);
      if (action === 'reload') tap('KeyR');
      else { mouse(0, true); mouse(0, false); }
      tick();
      assert(vm.returningToSlot, label);
      if (action === 'blur') blur();
      if (action === 'unlock') { lock(false); lock(true); }
      if (action === 'switch') tap(away);
      if (action === 'replace') tap('KeyR');
      for (let i = 0; i < hz && vm.holstering; i++) {
        tick();
        assert.equal(events.actions, 0, label + ' fired before the grip was restored');
      }
      assert(!vm.holstering && !vm.reloading, label + ' animation did not finish');
      assert.equal(g.slot, action === 'switch' ? 1 - slot : slot, label);
      tick();
      const reload = action === 'reload' || action === 'replace';
      assert.equal(g.currentWeapon.state === 'reload', reload, label);
      const expected = action === 'click' ? 1 : 0;
      assert.equal(events.actions, expected, label + ' incorrect first free frame');
      tick(hz / 2);
      assert.equal(events.actions, expected, label + ' repeated or stale action');
    }
  }
  console.log(hz + ' Hz passed click, reload, focus loss and changing intent on a slot reversal.');
}
