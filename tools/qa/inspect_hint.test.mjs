// node --test tools/qa/inspect_hint.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  return next(url, ctx);
} });
const { HUD } = await import('../../src/ui/HUD.js');

test('Inspect appears after settling and clears immediately during actions and overlays', () => {
  const player = { alive: true, grounded: true, time: 10, lastDamageTime: 0, velocity: { x: 0, z: 0 } };
  const currentWeapon = { state: 'idle', ctx: {} };
  const game = { started: true, player, currentWeapon, match: { state: 'live' }, viewmodel: {} };
  const board = new Set();
  const el = { inspect: { hidden: true }, sb: { classList: { contains: key => board.has(key) } } };
  const hud = Object.assign(Object.create(HUD.prototype), { game, el, depotMap: {}, _inspectIdle: 0 });
  const visible = dt => { hud._updateInspectHint(dt); return !el.inspect.hidden; };
  for (const [obj, key, busy] of [
    [player.velocity, 'z', 1], [player, 'grounded', false], [player, 'alive', false],
    [player, 'lastDamageTime', 9.8], [game, 'paused', true], [game, 'cook', 0],
    [game.viewmodel, 'holstering', true], [currentWeapon, 'adsT', 0.5],
    [currentWeapon.ctx, 'fire', true], [currentWeapon, 'state', 'reload'],
    [currentWeapon, 'state', 'inspect'], [game.match, 'state', 'over'],
    [hud.depotMap, 'root', { hidden: false }],
  ]) {
    assert.equal(visible(0.55), false);
    assert.equal(visible(0.06), true);
    const prev = obj[key];
    obj[key] = busy;
    assert.equal(visible(0.01), false, key);
    obj[key] = prev;
  }
  hud.depotMap.root = { hidden: true };
  assert.equal(visible(0.61), true);
  board.add('on');
  assert.equal(visible(0.01), false);
});
