import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PerspectiveCamera } from 'three';
import { ActorDetail, detailKey } from '../../src/render/ActorDetail.js';
import { actorFixture } from './bake_actor_shadows.mjs';

const bytes = Uint8Array.from(
  await readFile(new URL('../../public/assets/models/characters/detail.bin', import.meta.url))
);
function count(root) {
  let n = 0;
  root.traverseVisible((o) => {
    if (o.isMesh && o.layers.mask === 1)
      n += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
  });
  return n;
}

test('projected detail follows each view and keeps equipment, pose, skin and shadow inputs', async () => {
  const view = { settings: { quality: 1 }, internalSize: { h: 900 } };
  const detail = new ActorDetail(view);
  assert(detail.install(bytes.buffer));
  const { g, tpl } = await actorFixture(detail);
  const a = tpl.instance(1),
    spare = tpl.instance(1);
  const player = tpl.instance(1, { player: true });
  const c = view.camera,
    scope = new PerspectiveCamera(13, 1, 0.1, 300);
  const shadow = a.model.getObjectByName('shadowProxy');
  const caster = shadow.geometry;
  assert(!player.pivot.isLOD);
  assert.equal(detail.used, detail.entries.size);
  const sample = (z, zoom = 1) => {
    c.position.set(0, 1.6, z);
    c.zoom = zoom;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    a.pivot.update(c);
    a.weaponObj.update(c);
    return [count(a.model), count(a.weaponObj)];
  };
  for (const weapon of g.inventory) {
    a.attachWeapon({ weapon });
    a.root.updateMatrixWorld(true);
    const full = sample(4);
    assert.equal(full[0], 25943);
    const mid = sample(18),
      far = sample(45);
    assert(mid[0] < full[0] * 0.4 && mid[1] < full[1] * 0.65, weapon.id + ' mid ' + mid);
    assert(far[0] < mid[0] * 0.6 && far[1] < mid[1], weapon.id + ' far ' + far);
    assert.equal(shadow.geometry, caster);
    assert.equal(count(spare.model), full[0]);
    assert.equal(count(player.model), full[0]);
    for (const [o, source, medium, small] of a._geoLod.parts) {
      for (const name in source.attributes) {
        assert.equal(source.attributes[name], medium.attributes[name]);
        assert.equal(source.attributes[name], small.attributes[name]);
      }
      assert.equal(o.geometry, small);
    }
    a.pivot.update(scope);
    a.weaponObj.update(scope);
    assert.deepEqual([count(a.model), count(a.weaponObj)], full);
    assert.deepEqual(sample(45), far);
    assert.deepEqual(sample(45, 6), full);
    detail.enabled = false;
    assert.deepEqual(sample(45), full);
    detail.enabled = true;
    // The dropped gun moves independently after detaching.
    a.weaponObj.removeFromParent();
    a.weaponObj.position.z = 42;
    a.weaponObj.updateMatrixWorld(true);
    assert.deepEqual(sample(45), [far[0], full[1]]);
  }
  assert.equal(detail.used, detail.entries.size);
  const [o, full] = a._geoLod.parts[0];
  const revised = full.clone();
  revised.attributes.uv.array[0] += 0.25;
  assert.notEqual(detailKey(revised), detailKey(full));
  assert.equal(detail.levels(revised), undefined);
  assert(o);
});

test('malformed actor detail never replaces the ordinary distance switch', () => {
  const lib = new ActorDetail({});
  for (const buf of [bytes.slice(0, 6), bytes.slice(0, -1), new Uint8Array(524289)]) {
    assert(!lib.install(buf.buffer));
  }
  const broken = bytes.slice();
  broken[130] ^= 1;
  assert(!lib.install(broken.buffer));
  assert.equal(lib.entries.size, 0);
});
