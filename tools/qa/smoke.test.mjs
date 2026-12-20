// node --test tools/qa/smoke.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Vector3 } from 'three';
import { SmokeClouds } from '../../src/game/Smoke.js';
import { inputFixture } from './input_fixture.mjs';
import { smokeView } from './smoke_render.mjs';

const v = (...xyz) => new Vector3(...xyz);
const noop = () => {};

test('visibility uses the dense part of each finite cloud in both directions', () => {
  const smoke = new SmokeClouds({});
  const a = v(-8, 1.5, 0), b = v(8, 1.5, 0);
  smoke.add(v(0, 0, 0));
  assert(!smoke.blocks(a, b));
  smoke.update(1.6);
  assert(smoke.blocks(a, b));
  assert(smoke.blocks(b, a));
  assert(smoke.blocks(v(0, 1.5, 0), a), 'observer inside');
  assert(!smoke.blocks(a, v(-4, 1.5, 0)), 'target in front');
  assert(!smoke.blocks(a, v(-15, 1.5, 0)), 'cloud behind camera');
  assert(!smoke.blocks(v(-5, 1.5, 4), v(5, 1.5, 4)), 'clear to one side');
  assert(!smoke.blocks(v(0, 1.5, 0), v(.65, 1.5, 0)), 'point blank');
  assert(!smoke.blocks(a, a));
  smoke.update(7.7);
  assert(smoke.blocks(a, b), 'a fading cloud still hides while it looks solid');
  smoke.update(.35);
  assert(!smoke.blocks(a, b), 'dissipated');
  smoke.update(.36);
  assert.equal(smoke.clouds.length, 0);
});

test('bots never see through smoke that renders as opaque, from outside, inside or while it fades', async () => {
  const view = await smokeView();
  const smoke = new SmokeClouds({});
  smoke.add(v(0, 0, 0));
  let seed = 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const point = () => v((rnd() * 2 - 1) * 12, .9 + rnd() * .9, (rnd() * 2 - 1) * 12);
  let missed = 0, hidden = 0, total = 0;
  for (const age of [.4, .8, 1.6, 4, 8.6, 8.9, 9.2, 9.4, 9.6]) {
    smoke.update(age - smoke.clouds[0].age);
    for (let n = 0; n < 1500; n++) {
      const a = point(), b = point();
      if (a.distanceTo(b) < .7) continue;
      total++;
      const blocked = smoke.blocks(a, b);
      assert.equal(smoke.blocks(b, a), blocked, 'both people get the same answer');
      // The rendered opacity as either of them sees it.
      const opacity = Math.max(view(smoke.clouds, a, b), view(smoke.clouds, b, a));
      if (!blocked && opacity > .6) missed++;
      if (blocked) hidden++;
    }
  }
  assert(missed <= total * .0005, `${missed} of ${total} sight lines pass through opaque smoke`);
  assert(hidden > total * .05 && hidden < total * .5);
  // Standing in the outer part of the cloud hides a bot and the player from each other.
  smoke.clear();
  smoke.add(v(0, 0, 0));
  smoke.update(2);
  const c = smoke.clouds[0], out = v(15, c.center.y, 0);
  for (const k of [0, .3, .6]) {
    const inside = v(k * c.radius, c.center.y, 0);
    assert(view(smoke.clouds, inside, out) > .6);
    assert(smoke.blocks(out, inside) && smoke.blocks(inside, out), `inside at ${k} of the radius`);
  }
  // The dense rim hides as far out as it renders opaque. The faint outer wisps don't.
  const rim = r => [v(-12, c.center.y, r * c.radius), v(12, c.center.y, r * c.radius)];
  assert(smoke.blocks(...rim(.9)) && view(smoke.clouds, ...rim(.9)) > .6);
  assert(!smoke.blocks(...rim(1.08)) && view(smoke.clouds, ...rim(1.08)) < .1);
});

test('expired and cleared clouds return their render resources', () => {
  const scene = new Scene();
  const smoke = new SmokeClouds({ renderer: { scene } });
  let prepared, uploaded;
  smoke.prepare({
    initTexture: texture => { uploaded = texture; },
    compile: mesh => { prepared = mesh; },
  }, {}, scene);
  assert.ok(uploaded.isData3DTexture);
  assert.equal(uploaded,prepared.material.uniforms.eddies.value);
  assert.equal(scene.children.length, 0);
  smoke.add(v(0, 0, 0));
  const original = scene.children[0];
  assert.equal(original, prepared);
  smoke.update(2);
  assert(original.scale.x > 3);
  smoke.update(9);
  assert.equal(scene.children.length, 0);
  smoke.add(v(3, 0, 3));
  assert.equal(scene.children[0], original);
  smoke.clear();
  assert.equal(scene.children.length, 0);
  assert.equal(smoke.clouds.length, 0);
});

test('real input, physics, pause, respawn and independent smoke inventories', async () => {
  const { g, p, tap, lock, equip } = await inputFixture(['m4']);
  Object.assign(g.audio, { click: noop, impact: noop, play: noop });
  Object.assign(g.hud, { prompt: noop, show: noop });
  g.match.pickSpawn = () => ({ pos: v(0, .03, 0), yaw: 0 });
  g.match.start = () => g.spawnPlayer();
  g.explode = () => assert.fail('smoke dispatched a frag effect');
  const tick = frames => { for (let n = 0; n < frames; n++) g.update(1 / 60); };
  equip();
  tick(90);
  tap('KeyH'); tick(1);
  assert.equal(g.smokes, 0);
  assert.equal(g.grenades, 2);
  assert.equal(g.grenadeObjs[0]?.smoke, true);
  tap('KeyH'); tick(1);
  assert.equal(g.grenadeObjs.length, 1);
  tick(120);
  assert.equal(g.grenadeObjs.length, 0);
  assert.equal(g.smoke.clouds.length, 1);
  const age = g.smoke.clouds[0].age;
  lock(false); tick(90); lock(true);
  assert.equal(g.smoke.clouds[0].age, age);
  const bot = { smokes: 1 };
  assert(g.throwSmoke(bot, v(10, 1, 0), v(0, 0, 0)));
  assert(!g.throwSmoke(bot, v(10, 1, 0), v(0, 0, 0)));
  g.spawnPlayer();
  assert.equal(g.smokes, 1);
  assert.equal(bot.smokes, 0);
  assert.equal(g.smoke.clouds.length, 1);
  assert(g.throwSmoke(p, v(0, 1, 0)));
  await g.startMatch('range');
  assert.equal(g.grenadeObjs.length, 0);
  assert.equal(g.smoke.clouds.length, 0);
  assert.equal(g.smokes, 1);
});
