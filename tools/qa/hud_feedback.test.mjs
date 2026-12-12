import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  return next(url, ctx);
} });
const { HUD } = await import('../../src/ui/HUD.js');

test('feedback is independent of actor order and never follows the player into a rematch', () => {
  let reads = 0, live = 0;
  const el = {
    hit: {
      get offsetWidth() { reads++; return 0; },
      classList: { remove() { el.hit.className = ''; } },
      animate(_, ms) {
        assert.equal(ms, el.hit.className.includes('kill') ? 420 : 200);
        live++;
        let active = true;
        return { cancel() { if (active) live--; active = false; } };
      },
    },
    flash: { style: { opacity: '0.700' } }, feed: {}, medals: {},
    tally: { classList: { remove() {} } }, tallyLines: {},
  };
  const hud = Object.assign(Object.create(HUD.prototype), {
    el, hitT: 0, _cache: {}, feedRows: [], medalQueue: [], wedges: new Map(), streak() {},
  });
  for (const sequence of [['kill', 'hit', 'head'], ['head', 'kill', 'hit'], ['hit', 'head', 'kill']]) {
    for (const kind of sequence) hud.hitmarker(kind);
    hud._updateHitmarker(1 / 60);
    assert.equal(el.hit.className, 'on kill');
    assert.equal(hud.hitT, 0.42);
    assert.equal(reads, 0);
    assert.equal(live, 1);
  }
  hud.hitmarker('head'); hud.hitmarker(); hud._updateHitmarker(1 / 60);
  assert.equal(el.hit.className, 'on head');
  hud._updateHitmarker(0.21);
  assert.equal(el.hit.className, '');
  assert.equal(live, 0);
  hud.hitmarker('kill'); hud._updateHitmarker(1 / 60);
  assert.equal(live, 1);
  hud.flash(0.7);
  hud.hitmarker('kill');
  hud.reset();
  assert.equal(live, 0);
  hud._updateHitmarker(1 / 60);
  assert.deepEqual([hud.flashV, hud.hitT, el.flash.style.opacity, el.hit.className], [0, 0, '0.000', '']);
  el.hit.style = {};
  delete el.hit.animate;
  hud.hitmarker();
  hud._updateHitmarker(0);
  assert.equal(el.hit.style.opacity, '1');
  hud.reset();
  assert.equal(el.hit.style.opacity, '');
});

test('a hit stays visible for its normal duration without Web Animations', () => {
  const hit = { style: {}, classList: { remove() { hit.className = ''; } } };
  const hud = Object.assign(Object.create(HUD.prototype), { el: { hit }, hitT: 0 });
  hud.hitmarker();
  hud._updateHitmarker(0);
  assert.equal(hit.style.opacity, '1');
  hud._updateHitmarker(0.15);
  assert.equal(hit.className, 'on hit');
  hit.animate = () => { throw new TypeError('Unsupported keyframe'); };
  hud.hitmarker('kill');
  hud._updateHitmarker(0);
  hud._updateHitmarker(0.3);
  assert.deepEqual([hit.className, hit.style.opacity], ['on kill', '1']);
  hud._updateHitmarker(0.13);
  assert.deepEqual([hit.className, hit.style.opacity], ['', '']);
});

test('ammo recovers lost nodes on a shot and commits reloads without animation support', () => {
  const mag = {
    firstChild: { data: 5 }, classList: { toggle() {} },
    set textContent(value) { this.firstChild = { data: value }; },
  };
  const bullets = {
    classList: { toggle() {} },
    set innerHTML(html) {
      this.children = Array.from(html.matchAll(/<b>/g), () => ({
        classList: { toggle(key, on) { this[key] = on; } },
      }));
    },
  };
  const el = { mag, bullets, wname: {}, reserve: {}, mode: {}, grenades: {} };
  const hud = Object.assign(Object.create(HUD.prototype), { el, _cache: {} });
  const w = { id: 'sample', mode: 'auto', reserve: 20, stats: { name: 'Sample', mag: 5 } };
  const update = ammo => { w.ammo = ammo; hud._updateAmmo(w, 2, false); };
  update(5);
  const first = bullets.children[0];
  update(4);
  assert.equal(bullets.children[0], first);
  assert.equal(bullets.children[4].classList.spent, true);
  mag.firstChild = null;
  bullets.children.pop();
  update(3);
  assert.equal(mag.firstChild.data, 3);
  assert.equal(bullets.children.length, 5);
  assert.equal(bullets.children.filter(b => b.classList.spent).length, 2);
  mag.firstChild = { tagName: 'FONT' };
  update(5);
  assert.equal(mag.firstChild.data, 5);
  assert.equal(mag.firstChild.tagName, undefined);
  assert.ok(bullets.children.every(b => !b.classList.spent));
  Object.defineProperty(mag, 'firstChild', { get() { assert.fail('read unchanged count'); } });
  Object.defineProperty(bullets, 'children', { get() { assert.fail('read unchanged strip'); } });
  update(5);
});
