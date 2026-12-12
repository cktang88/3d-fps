import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { ATTACHMENTS, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

globalThis.window = {};
const hooks = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Menu, DEFAULT_SETTINGS } = await import('../../src/ui/Menu.js');
hooks.deregister();

test('Home and Gunsmith agree on built-in optics after a compact selection or old save', () => {
  const s = structuredClone(DEFAULT_SETTINGS);
  const menu = Object.assign(Object.create(Menu.prototype), { s });
  for (const id of ['vss', 'm24', 'awm', 'm4']) {
    menu.gsWeapon = s.loadout.primary = id;
    const fixed = WEAPONS[id].fixedOptic;
    for (const optic of ['scope2', null]) {
      s.loadout.attachments[id] = { optic };
      const expected = optic ?? fixed;
      const html = menu.gunsmithHtml();
      const selected = [...html.matchAll(/class="att sel" data-gs-att="optic" data-gs-val="([^"]*)"/g)];
      assert.deepEqual(selected.map(m => m[1]), [expected ?? ''], id);
      assert.equal(html.includes('data-gs-att="optic" data-gs-val=""'), !fixed, id);
      const home = menu.homeHtml();
      if (expected) assert.ok(home.includes(ATTACHMENTS[expected].name), id);
      assert.equal(home.includes(ATTACHMENTS.scope2.name), optic === 'scope2', id);
    }
  }
});
