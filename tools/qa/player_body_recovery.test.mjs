// node --test tools/qa/player_body_recovery.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Scene, Vector3 } from 'three';
import { ViewModel } from '../../src/game/weapons/ViewModel.js';

test('a failed player body is attempted once and a replacement template can recover', t => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const scene = new Scene(), frame = { frame: 0 };
  const game = {
    settings: { quality: 2 }, started: true, currentWeapon: {},
    renderer: { scene, camera: { position: new Vector3() }, renderer: { info: { render: frame } } },
    player: { alive: true, position: new Vector3(), velocity: new Vector3(), yaw: 0, grounded: true },
  };
  let rendered = 0, attempts = 0, updates = 0;
  const view = Object.assign(Object.create(ViewModel.prototype), {
    game, rig: {}, time: 0, _updateRig() { rendered++; },
  });
  function tick(n) {
    for (let i = 0; i < n; i++) {
      frame.frame++;
      view.update(1 / 60, { weapon: game.currentWeapon, player: game.player });
    }
  }

  tick(2); // The character template can arrive after the viewmodel.
  game.charTemplate = { instance() { attempts++; throw new Error('invalid skeleton'); } };
  game.settings.quality = 0;
  tick(5);
  assert.equal(attempts, 0);
  game.settings.quality = 1;
  tick(180);
  assert.equal(attempts, 1);
  assert.equal(warnings.mock.callCount(), 1);
  assert.equal(scene.children.length, 0);
  assert.equal(rendered, frame.frame);

  const root = new Group();
  game.charTemplate = {
    instance() {
      attempts++;
      return { root, bones: {}, onSpawn() { root.visible = true; }, update() { updates++; } };
    },
  };
  tick(60);
  assert.equal(attempts, 2);
  assert.equal(warnings.mock.callCount(), 1);
  assert.equal(updates, 60);
  assert.equal(scene.children.length, 1);
  assert.equal(scene.children[0], root);
  assert.equal(root.visible, true);

  // A live preset change keeps the cached skeleton for the return trip.
  game.settings.quality = 0;
  tick(6);
  assert.equal(root.visible, false);
  assert.equal(updates, 60);
  game.settings.quality = 3;
  tick(1);
  assert.equal(root.visible, true);
  assert.equal(updates, 61);
  assert.equal(attempts, 2);
  assert.equal(scene.children.length, 1);
  assert.equal(rendered, frame.frame);

  // Explore keeps the recovered body moving while the hand rig is idle.
  game.currentWeapon = null;
  const before = rendered;
  tick(1);
  assert.equal(rendered, before);
  assert.equal(updates, 62);
  assert.equal(root.visible, true);
});
