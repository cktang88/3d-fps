// node --test tools/qa/smoke.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene, Texture, Vector3 } from 'three';
import { SmokeClouds } from '../../src/game/Smoke.js';
import { inputFixture } from './input_fixture.mjs';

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
  assert(!smoke.blocks(a, b), 'dissipated');
  smoke.update(.71);
  assert.equal(smoke.clouds.length, 0);
});

test('expired and cleared clouds return their render resources', () => {
  const scene = new Scene();
  const smoke = new SmokeClouds({ renderer: { scene }, effects: { smokeTex: new Texture() } });
  let prepared;
  smoke.prepare({ compile: mesh => { prepared = mesh; } }, {}, scene);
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
