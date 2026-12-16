import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import sharp from 'sharp';
import * as THREE from 'three';
import { Assets } from '../../src/core/Assets.js';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';

test('chain-link keeps fractional coverage at distance and receives shadows without blocking the view', async () => {
  const assets = new Assets({ capabilities: { getMaxAnisotropy: () => 8 } });
  assets.tex.loadAsync = async () => new THREE.Texture();
  const materials = await new Materials(assets).load();
  const level = new Level({ mapId: 'depot', renderer: { scene: new THREE.Scene() } }, materials);
  level.fencePanel(new THREE.PlaneGeometry(6, 2), 6, 2);
  level.finalize();
  const [panel] = level.group.children;
  const fence = panel.material;
  const path = 'textures/Fence006/ColorA.webp';
  assert.equal(fence.map, assets.textures[path]);
  assert.equal(fence.map.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(fence.side, THREE.DoubleSide);
  assert(fence.forceSinglePass && fence.transparent && !fence.alphaHash);
  assert(fence.depthTest && !fence.depthWrite);
  assert(panel.receiveShadow && !panel.castShadow);

  // The last mip averages the entire image. A hard cutoff at 0.45 used
  // to discard every wire well before reaching this level.
  const webp = await readFile(new URL('../../public/assets/' + path, import.meta.url));
  const alpha = await sharp(webp).extractChannel('alpha').raw().toBuffer();
  const mean = alpha.reduce((sum, a) => sum + a, 0) / (255 * alpha.length);
  assert(mean > 0 && mean < 0.1);
  assert(fence.alphaTest <= mean * fence.opacity);

  const grate = materials.get('grating');
  assert(!grate.transparent && grate.depthWrite && grate.alphaTest === 0.5);
});
