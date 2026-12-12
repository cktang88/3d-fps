import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Mesh } from 'three';
import { Pvs } from '../../src/render/Pvs.js';
import { BotOcclusion } from '../../src/render/Occlusion.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('fresh scope and main draws share visibility from the current eye, including on a reveal', async t => {
  const { g, camera, equip, mouse } = await inputFixture(['vss']);
  t.after(() => { window.__qaSkipRender = true; g.physics.world.free(); });
  equip();
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  mouse(2, true);
  for (let i = 0; i < 30; i++) g.update(1 / 60);

  const wall = new Mesh(), body = new Mesh(), shadow = new Mesh();
  shadow.layers.set(3);
  let cell = 0, probes = 0, reveals = 0, scopes = 0, mains = 0;
  const pvs = g.pvs = Object.assign(new Pvs(g), {
    enabled: true, grid: { x0: 0, z0: -2, nx: 2, ny: 1, nz: 1, size: 4, storey: 4 },
    cellRow: [0, 1], rows: [0, 1], rowBytes: 1, targets: [{ kind: 'chunk', mesh: wall }],
  });
  const original = g.fpcam.update.bind(g.fpcam);
  g.fpcam.update = (...args) => {
    original(...args);
    camera.position.x = 1 + 4 * cell;
  };
  const scene = g.renderer.scene;
  const actor = { alive: true, model: {
    root: new Group().add(body, shadow), _hidden: true,
    updatePose() {
      assert.equal(scene._botDrawFrame, undefined, 'finish pose changes before caching transforms');
      reveals++;
    },
  } };
  const visibility = g.botOcclusion = new BotOcclusion(g);
  visibility.update = () => {
    probes++;
    assert.equal(camera.matrixWorld.elements[12], camera.position.x);
    visibility._setHidden(actor, !cell);
  };
  const check = cam => {
    assert.equal(scene._botDrawFrame, g.frame);
    assert.equal(pvs.cell, pvs.cellOf(cam.position));
    assert.equal(wall.visible, !!cell);
    assert.equal(body.visible, !!cell);
    assert(shadow.visible);
    assert.equal(reveals, cell);
  };
  g.renderer.features = { pipEvery: 1 };
  g.renderer.renderer.info.reset = () => {};
  Object.assign(g.renderer.renderer, {
    shadowMap: {}, getRenderTarget() {}, setRenderTarget() {},
    render(world, cam) {
      if (cam !== g.viewmodel.scopeCam) return;
      assert.equal(world, scene);
      check(cam);
      scopes++;
    },
  });
  g.renderer.render = () => { check(camera); mains++; };
  g.update(1 / 60); // Simulation only, entering cover.
  window.__qaSkipRender = false;
  g.update(1 / 60);
  cell = 1;
  g.update(1 / 60);
  assert.deepEqual({ probes, reveals, scopes, mains }, { probes: 3, reveals: 1, scopes: 2, mains: 2 });
});
