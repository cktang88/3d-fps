// node --test tools/qa/zoom_overlay.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  return next(url, ctx);
} });
const { HUD } = await import('../../src/ui/HUD.js');

function overlay() {
  const writes = [];
  const track = name => new Proxy({ setProperty(name, value) { this[name] = value; } }, {
    set(obj, prop, value) {
      writes.push(`${name}.${prop}`);
      obj[prop] = value;
      return true;
    },
  });
  const scope = { style: track('scope'), classList: { toggle(name, on) {
    assert.equal(name, 'on');
    scope.visible = on;
    writes.push('visible');
  } } };
  const el = { scope, scopeGlare: { style: track('glare') }, scopeZoom: track('label'), breath: { style: track('meter') } };
  const game = { player: { alive: true }, currentWeapon: { stats: { overlay: true }, zoom: () => 8, adsT: 1 } };
  const hud = Object.assign(Object.create(HUD.prototype), { game, el, _cache: {} });
  const update = () => { hud._updateScope(); return scope.visible ? Number(scope.style.opacity) : 0; };
  return { el, game, update, writes };
}

test('zoom follows the model transition in either direction and clears on interruption', () => {
  const { game, update } = overlay();
  const w = game.currentWeapon;
  const at = t => { w.adsT = t; return update(); };
  assert.deepEqual([0, .8, .86, .92, 1, .92, .86, .8].map(at), [0, 0, .5, 1, 1, 1, .5, 0]);
  assert.equal(at(1), 1);
  game.player.alive = false;
  assert.equal(update(), 0);
  game.player.alive = true;
  w.stats.overlay = false; // The in-world display must remain unobstructed.
  assert.equal(update(), 0);
  w.stats.overlay = true;
  assert.equal(update(), 1);
  game.currentWeapon = null;
  assert.equal(update(), 0);
});

test('full zoom shows light and rim motion separately, clearing both when the model changes', () => {
  const { el, game, update, writes } = overlay();
  game.viewmodel = { zoomPulse: 0.8, flash: { spill: 0.6 } };
  update();
  assert.equal(el.scope.style['--rim-scale'], '1.0360');
  assert.equal(el.scopeGlare.style.opacity, '0.600');
  writes.length = 0;
  game.viewmodel.flash.spill = 0;
  update();
  assert.deepEqual(writes, ['glare.opacity']);
  game.currentWeapon.adsT = 0;
  update();
  game.viewmodel.zoomPulse = 0;
  game.currentWeapon.adsT = 1;
  update();
  assert.equal(el.scope.style['--rim-scale'], '1.0000');
  assert.equal(el.scopeGlare.style.opacity, '0.000');
});

test('steady zoom avoids DOM writes, with independent label and meter changes', () => {
  const { el, game, update, writes } = overlay();
  update();
  assert.equal(el.scopeZoom.textContent, '8×');
  assert.equal(el.breath.style.transform, 'scaleX(1.000)');
  writes.length = 0;
  for (let i = 0; i < 60; i++) update();
  assert.deepEqual(writes, []);
  game.currentWeapon.zoom = () => 4;
  update();
  assert.equal(el.scopeZoom.textContent, '4×');
  assert.deepEqual(writes, ['label.textContent']);
  game.breath = 0;
  update();
  assert.equal(el.breath.style.transform, 'scaleX(0.000)');
  assert.deepEqual(writes, ['label.textContent', 'meter.transform']);
});
