import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  return next(url, ctx);
} });
const { HUD } = await import('../../src/ui/HUD.js');

test('feedback is independent of actor order and never follows the player into a rematch', () => {
  let reads = 0;
  const el = {
    hit: { get offsetWidth() { reads++; return 0; }, classList: { remove() { el.hit.className = ''; } } },
    flash: { style: { opacity: '0.700' } }, feed: {}, medals: {},
    tally: { classList: { remove() {} } }, tallyLines: {},
  };
  const hud = Object.assign(Object.create(HUD.prototype), {
    el, hitT: 0, _cache: {}, feedRows: [], medalQueue: [], wedges: new Map(), streak() {},
  });
  for (const [i, sequence] of [['kill', 'hit', 'head'], ['head', 'kill', 'hit'], ['hit', 'head', 'kill']].entries()) {
    for (const kind of sequence) hud.hitmarker(kind);
    hud._updateHitmarker(1 / 60);
    assert.equal(el.hit.className, 'on kill');
    assert.equal(hud.hitT, 0.42);
    assert.equal(reads, i);
  }
  hud.hitmarker('head'); hud.hitmarker(); hud._updateHitmarker(1 / 60);
  assert.equal(el.hit.className, 'on head');
  hud._updateHitmarker(0.21);
  assert.equal(el.hit.className, '');
  hud.flash(0.7);
  hud.hitmarker('kill');
  hud.reset();
  hud._updateHitmarker(1 / 60);
  assert.deepEqual([hud.flashV, hud.hitT, el.flash.style.opacity, el.hit.className], [0, 0, '0.000', '']);
});
