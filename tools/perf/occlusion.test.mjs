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
