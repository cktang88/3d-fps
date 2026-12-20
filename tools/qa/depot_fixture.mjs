import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { init } from '@recast-navigation/core';
import { Assets } from '../../src/core/Assets.js';
import { Physics } from '../../src/core/Physics.js';
import { Navigation } from '../../src/game/bots/Navigation.js';
import { lodReady } from '../../src/render/Lod.js';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';
import { Fires } from '../../src/world/ambience/Fires.js';

// Only texture pixels are stubbed. Load the shipped meshes so model bounds, prop transforms,
// deterministic clutter, wreck colliders and nav proxies are the same as in Game.init.
export const loadDepot = () => loadMap('depot');

export function canvasDocument() {
  const ctx = new Proxy({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => obj[key] ?? (() => {}) });
  return { createElement: () => ({ getContext: () => ctx }) };
}

export async function loadMap(mapId, { detailWorker } = {}) {
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024 });
  globalThis.document = canvasDocument();
  const assets = new Assets({ capabilities: { getMaxAnisotropy: () => 1 } });
  assets.tex.loadAsync = async () => new THREE.Texture({ width: 1024, height: 1024 });
  assets.gltf.loadAsync = async (path) => {
    const bytes = await readFile(new URL('../../public/' + path, import.meta.url));
    return assets.gltf.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  };
  const model = assets.model.bind(assets);
  assets.model = async (key, path) => {
    const loaded = await model(key, path);
    assert(loaded, 'Could not load collision prop ' + path);
    return loaded;
  };
  const renderer = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() };
  const game = { mapId, assets, renderer, physics: await Physics.create(), settings: {} };
  const materials = game.materials = new Materials(assets);
  const level = game.level = new Level(game, materials);
  await Promise.all([level.loadProps(assets), materials.load(), lodReady, init()]);
  // A missing optional asset can otherwise silently drop a collider as well
  // as its visual. Exercise direct size lookups and calls via level.prop().
  const loaded = level.props;
  level.props = new Proxy(loaded, {
    get(props, key) {
      if (typeof key === 'string') assert(Object.hasOwn(props, key), mapId + ' needs prop ' + key);
      return props[key];
    },
  });
  if (detailWorker) await level.buildForPlay(detailWorker);
  else level.build();
  level.placeProps();
  level.props = loaded;
  if (mapId === 'depot') {
    await new Fires({ game, scene: renderer.scene, quality: 2, unify: (m) => materials.applyUnify(m, 'prop') }).load();
  }
  game.nav = new Navigation(level);
  game.nav.build();
  game.physics.step(1 / 60);
  return game;
}
