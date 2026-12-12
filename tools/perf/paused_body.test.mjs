import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { lodReady, lodStats } from '../../src/render/Lod.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('raising Low in paused practice prepares the hidden local body before Resume', async () => {
  const { g, equip, lock } = await inputFixture(['m4']);
  const manager = new T.LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new T.Texture()) });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  async function load(name) {
    const data = await readFile(new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url));
    return loader.parseAsync(Uint8Array.from(data).buffer, '');
  }
  await lodReady;
  // Range can start before optional bot preparation has built either LOD cache.
  g.charTemplate = new CharacterTemplate(await load('soldier'), g.viewmodel.models, await load('soldier_tac'));
  g.charTemplate.camera = g.renderer.camera;
  g.mode.range = {};
  g.match.state = 'live';
  equip();
  g.update(1 / 60);
  assert.ok(!g.viewmodel.body);
  const quality = tier => {
    g.settings.quality = tier;
    g.applyGraphicsFeatures({ probe: 0, vmShadow: 0 });
  };
  const cold = lodStats.n;
  quality(1);
  assert.ok(!g.viewmodel.body, 'active graphics updates must not build the body');
  quality(0);
  lock(false);
  g.update(1 / 60);
  const frame = g.frame;
  g._benchRunning = true;
  quality(1);
  assert.ok(!g.viewmodel.body, 'benchmark overrides must not trigger preparation');
  quality(0);
  g._benchRunning = false;
  quality(1);
  const body = g.viewmodel.body;
  assert.ok(body && !body.ch.root.visible && body.ch.root.parent === g.renderer.scene);
  assert.ok(lodStats.n > cold, 'fixture must exercise cold body geometry');
  const prepared = lodStats.n;
  quality(0);
  quality(1);
  g.update(1 / 60);
  assert.equal(g.frame, frame);
  assert.equal(body.ch.root.visible, false);
  lock(true);
  g.update(1 / 60);
  assert.equal(g.viewmodel.body, body);
  assert.ok(body.ch.root.visible);
  assert.equal(lodStats.n, prepared, 'Resume must reuse the prepared geometry');
});
