// node --test tools/perf/occlusion.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { BotOcclusion } from '../../src/render/Occlusion.js';

async function fixture(t) {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  // The nearest face is exactly three metres from the camera.
  physics.addStaticBox(new Vector3(0, 1, -3.25), new Vector3(1, 1.5, 0.25));
  physics.step(physics.world.timestep);
  const camera = new PerspectiveCamera();
  camera.position.y = 1.5;
  camera.updateMatrixWorld();
  const mesh = new Mesh(), root = new Group().add(mesh);
  const bot = { model: { root }, alive: true, position: new Vector3(0, 0, -6), head: new Vector3(0, 1.6, -6) };
  const culler = new BotOcclusion({ physics, renderer: { camera }, bots: [bot] });
  return { physics, culler, bot, mesh, eye: camera.position };
}

test('adjacent blocked samples use one world query per actor test and reveal immediately', async t => {
  const { physics, culler, bot, mesh } = await fixture(t);
  const cast = t.mock.method(physics.world, 'castRay');
  culler.update();
  assert.equal(mesh.visible, true);
  culler.update();
  assert.equal(mesh.visible, false);
  assert.equal(cast.mock.callCount(), 2);
  bot.position.x = bot.head.x = 6;
  culler.update();
  assert.equal(mesh.visible, true);
  assert.equal(cast.mock.callCount(), 3);
});

test('an endpoint tie still goes through the world query', async t => {
  const { physics, culler, eye } = await fixture(t);
  const cast = t.mock.method(physics.world, 'castRay');
  const end = eye.clone().setZ(-3.35);
  const expected = culler._blocked(eye, end);
  assert.equal(culler._blocked(eye, eye.clone().setZ(-6)), true);
  assert.equal(culler._blocked(eye, end), expected);
  assert.equal(cast.mock.callCount(), 3);
});

test('body samples follow height and facing and stop on the first clear point', async t => {
  const { culler, bot, mesh } = await fixture(t);
  const samples = [];
  let clearAt = Infinity;
  culler._blocked = (_, p) => {
    samples.push(p.toArray().map(n => +n.toFixed(4)));
    return samples.length !== clearAt;
  };
  culler.update();
  assert.deepEqual(samples, [
    [0, 1.72, -6], [0, 1.248, -6], [0.38, 1.152, -6], [-0.38, 1.152, -6], [0, 0.8, -6], [0, 0.352, -6],
  ]);
  culler.update();
  assert(!mesh.visible);
  bot.position.set(6, 2, 0);
  bot.head.set(6, 3, 0);
  samples.length = 0;
  clearAt = 3;
  culler.update();
  assert.deepEqual(samples, [[6, 3.12, 0], [6, 2.78, 0], [6, 2.72, 0.38]]);
  assert(mesh.visible);
});
