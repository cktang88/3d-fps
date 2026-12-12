import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { Ballistics } from '../../src/game/Ballistics.js';
import { PracticeSession } from '../../src/game/PracticeSession.js';
import { PracticeGallery, PRACTICE_SPAWN } from '../../src/game/PracticeGallery.js';

test('gallery awards a shot once, respects occlusion and settles streaks in firing order', t => {
  const context = new Proxy({}, { get: (obj, key) => obj[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => { delete globalThis.document; });
  const gallery = new PracticeGallery(new Scene());
  const range = new PracticeSession(gallery, { bindings: { interact: ['KeyX'] } });
  assert.equal(range.resetKey, 'X');
  let wall = 12, confirms = 0, points = 0;
  const game = {
    mode: { range }, player: {}, actors: [], bots: [], matchStats: { hits: 0 }, audio: { ui() {} },
    hud: { hitmarker() { confirms++; }, score(_, n) { points += n; } }, onBulletImpact() {},
    physics: { raycast(o, dir, max) {
      if (max < wall) return null;
      return { distance: wall, point: o.clone().addScaledVector(dir, wall), data: { surface: 'concrete' } };
    } },
  };
  const sim = new Ballistics(game);
  const origin = PRACTICE_SPAWN.pos.clone().setY(1.67);
  function shot(target, count = 1) {
    const practice = range.begin(count);
    const direction = target.center.clone().sub(origin).normalize();
    for (let i = 0; i < count; i++) sim.fire(game.player, origin, direction, { velocity: 900 }, { practice });
    sim.update(1 / 60);
    assert.equal(sim.bullets.length, 0);
  }

  shot(gallery.targets[1], 8);
  assert.equal(confirms, 1);
  assert.equal(game.matchStats.hits, 1);
  assert.equal(range.points, 100);
  assert.equal(range.combo, 1);
  shot(gallery.targets.find(t => t.moving));
  assert.equal(range.moving, 1);
  assert.equal(range.bullseyes, 2);
  assert.equal(points, 300);
  assert.equal(range.points, points);
  wall = 4;
  shot(gallery.targets[1]);
  assert.equal(range.combo, 0);
  assert.equal(range.best, 2);
  assert.equal(game.matchStats.hits, 2);
  const delayed = range.begin(1);
  wall = 12;
  shot(gallery.targets[1]);
  assert.equal(range.combo, 0);
  range.finish(delayed);
  assert.equal(range.pending.length, 0);
  assert.equal(range.combo, 1);
  gallery.dispose();
});
