// Check the installed charts before lighting or exposure can hide a flaw.
// Pixel boxes exclude the feather around each repair. See GUN_SURFACES.md.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { finishFor } from '../../src/game/weapons/GunSurface.js';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});

async function material(id, name) {
  const file = new URL(`../../public/assets/models/fp/${id}.glb`, import.meta.url);
  const root = (await io.read(fileURLToPath(file))).getRoot();
  const match = root.listMaterials().find(m => m.getName() === name);
  assert.ok(match, `Missing ${id} ${name}`);
  return match;
}

// Green holds roughness in the packed map. On a flat normal chart the
// tangent components should both stay close to neutral after WebP.
const green = (r, g) => g;
const relief = (r, g) => Math.max(Math.abs(r-127.5), Math.abs(g-127.5));

async function chart(texture, size, sample) {
  const { data, info } = await sharp(texture.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject:true });
  assert.deepEqual([info.width, info.height, info.channels], [size, size, 3]);
  return ([x0, y0, x1, y1]) => {
    const values = [];
    for (let y=y0; y<y1; ++y) for (let x=x0; x<x1; ++x) {
      const i = 3*(y*size+x);
      values.push(sample(data[i], data[i+1]));
    }
    values.sort((a,b) => a-b);
    return p => values[Math.floor(p*values.length)];
  };
}

test('M1911 has a continuous blank finish on both faces with visible pigment grain', async () => {
  const steel = await material('m1911', 'set1');
  const roughness = await chart(steel.getMetallicRoughnessTexture(), 1024, green);
  const pigment = await chart(steel.getBaseColorTexture(), 1024, green);
  const bend = await chart(steel.getNormalTexture(), 1024, relief);
  for (const box of [[503,312,538,690], [570,174,623,402]]) {
    const r = roughness(box), p = pigment(box);
    assert.ok(r(.5)>40 && r(.99)<65, 'Discontinuous roughness in a blank panel');
    assert.ok(p(.05)>60 && p(.95)-p(.05)>18, 'Missing base colour or flat fill');
  }
  const emblem = [855,714,892,754];
  assert.ok(bend(emblem)(.99)<9 && roughness(emblem)(.99)<65);
  assert.equal(finishFor('m1911','set2').tint, undefined, 'Tint leaked into the second material');
});

test('P226 normal relief is quiet in blank areas and retains both model inscriptions', async () => {
  const atlas = await material('p226', 'gun_atlas');
  const bend = await chart(atlas.getNormalTexture(), 2048, relief);
  for (const box of [[1335,18,1436,39], [1244,665,1340,694], [668,417,700,578], [61,98,90,401]]) {
    assert.ok(bend(box)(.99)<14, `Unexpected relief in ${box}`);
  }
  for (const box of [[1214,17,1326,40], [1346,667,1450,692]]) {
    assert.ok(bend(box)(.99)>24, `Model lettering lost in ${box}`);
  }
});
