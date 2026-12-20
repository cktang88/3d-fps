import { readFile, writeFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshoptSimplifier as M } from 'three/addons/libs/meshopt_simplifier.module.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { lodReady } from '../../src/render/Lod.js';
import { inputFixture } from '../qa/input_fixture.mjs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { ActorShadows, casterKey } from '../../src/render/ActorShadows.js';
import { fingerprint } from '../../src/render/ForegroundDetail.js';
import { shadowHull, fitHull } from './shadow_hull.mjs';

const output = new URL('../../public/assets/models/characters/shadows.bin', import.meta.url);

// Reuse the production model assembly and transforms. No proxy data is
// installed until after we collect all the unmodified local-space inputs.
export async function actorFixture(detail) {
  const ids = Bot.modelKeys.map((key) => Object.keys(WEAPONS).find((id) => WEAPONS[id].model === key));
  const { g } = await inputFixture(ids);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function body(name) {
    const data = await readFile(
      new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url)
    );
    return loader.parseAsync(Uint8Array.from(data).buffer, '');
  }
  await lodReady;
  const tpl = (g.charTemplate = new CharacterTemplate(
    await body('soldier'),
    g.viewmodel.models,
    await body('soldier_tac')
  ));
  g.materials = { applyIndoor() {} };
  tpl.camera = new T.PerspectiveCamera(60, 1, 0.05, 1500);
  tpl.actorDetail = detail;
  if (detail) detail.view.camera = tpl.camera;
  await tpl.prepareBotModels(Bot.modelKeys);
  return { g, tpl };
}

export async function actorCasterSources() {
  const { g, tpl } = await actorFixture();
  const ch = tpl.instance(1);
  const sources = new Map([['body', ch.model.getObjectByName('shadowProxy')]]);
  for (const weapon of g.inventory) {
    ch.attachWeapon({ weapon });
    const proxy = ch.weaponObj.getObjectByName('shadowProxy');
    assert(proxy?.castShadow, weapon.id);
    sources.set(weapon.id, proxy);
  }
  return sources;
}

// Transfer all four influences together from a real vertex. Averaging
// across a nearby but independent limb would tear the posed outline.
function nearest(positions, x, y, z) {
  let dist = Infinity,
    best = -1;
  for (let j = 0; j < positions.length; j += 3) {
    const d = (positions[j] - x) ** 2 + (positions[j + 1] - y) ** 2 + (positions[j + 2] - z) ** 2;
    if (d < dist) {
      dist = d;
      best = j / 3;
    }
  }
  return best;
}

function encode(proxy) {
  const g = proxy.geometry;
  const { position, skinIndex, skinWeight } = g.attributes;
  const bones = proxy.skeleton?.bones.length ?? 0;
  const original = position.array;
  const idx = new Uint32Array(g.index.array);
  const tris = new Float32Array(idx.length * 3);
  for (let j = 0; j < idx.length; j++) tris.set(original.subarray(3 * idx[j], 3 * idx[j] + 3), j * 3);
  // The more aggressive fit needs a slightly fuller source silhouette.
  // At 200 faces the smaller grid pinched thin stocks and barrels.
  const hull = bones ? shadowHull(tris, 84) : shadowHull(tris, 300, 20, 2);
  const low = fitHull(hull, 200);
  // At 900 faces the original welded body retains the limb gaps and
  // weights better than the carved hull. Thin open guns still need a hull.
  const high = bones
    ? { p: original, ix: M.simplify(idx, original, 3, 900 * 3, 1, ['Prune'])[0] }
    : fitHull(shadowHull(tris, 280, 16, 1), 600);
  assert(
    low.ix.length >= 3 &&
      low.ix.length <= 600 &&
      high.ix.length >= low.ix.length &&
      high.ix.length <= (bones ? 2700 : 1800)
  );
  const pos = [],
    indices = [],
    skin = [],
    weights = [];
  for (const { p, ix } of [low, high]) {
    const remap = new Map();
    for (const i of ix) {
      if (!remap.has(i)) {
        remap.set(i, pos.length / 3);
        const x = p[3 * i],
          y = p[3 * i + 1],
          z = p[3 * i + 2];
        pos.push(x, y, z);
        if (bones) {
          const j = p === original ? i : nearest(original, x, y, z);
          skin.push(...skinIndex.array.subarray(j * 4, j * 4 + 4));
          weights.push(...skinWeight.array.subarray(j * 4, j * 4 + 4));
        }
      }
      indices.push(remap.get(i));
    }
  }
  assert(pos.length / 3 <= 4096 && skin.every((x) => x >= 0 && x < bones && x <= 255));
  if (indices.length % 2) indices.push(0);
  return Buffer.concat([
    words(casterKey(g), bones, pos.length / 3, low.ix.length, high.ix.length),
    Buffer.from(Float32Array.from(pos).buffer),
    Buffer.from(skin),
    Buffer.from(Float32Array.from(weights).buffer),
    Buffer.from(Uint16Array.from(indices).buffer),
  ]);
}

function words(...values) {
  return Buffer.from(Uint32Array.from(values).buffer);
}

async function run() {
  const sources = await actorCasterSources();
  const payload = Buffer.concat([words(sources.size), ...Array.from(sources.values(), encode)]);
  const file = Buffer.concat([words(1, fingerprint(payload)), payload]);
  const lib = new ActorShadows();
  assert(lib.install(Uint8Array.from(file).buffer), 'Actor shadow data failed runtime checks');
  for (const [name, proxy] of sources) {
    const before = proxy.geometry.index.count / 3;
    assert(lib.bind(proxy), name);
    lib.setResolution(2048);
    const low = proxy.geometry.drawRange.count / 3;
    lib.setResolution(4096);
    console.log(name, before, '->', low, proxy.geometry.drawRange.count / 3);
  }
  assert.equal(lib.used, sources.size);
  if (process.argv.includes('--check')) {
    assert(
      file.equals(await readFile(output)),
      'Run node tools/perf/bake_actor_shadows.mjs to regenerate shadows'
    );
  } else await writeFile(output, file);
  console.log(file.length, 'bytes');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await run();
