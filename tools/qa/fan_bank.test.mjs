import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { fanBank } from '../../src/world/FanBank.js';

test('a fan bank turns about each fixed shaft and stays inside its guard and culling bounds', () => {
  const motions = [];
  const level = {
    mats: { get: () => ({}), applyUnify() {} },
    addMotion(root, update) { motions.push({ root, update }); },
  };
  const mounts = [
    new Matrix4().makeRotationY(-Math.PI/4).setPosition(-7.127,2.263,0.127),
    new Matrix4().makeRotationY(3*Math.PI/4).setPosition(-2.873,2.263,-4.127),
  ];
  fanBank(level, 'coolers', mounts, 7, 0.453, 73);
  assert.equal(motions.length, 1);
  const [{ root, update }] = motions;
  assert(root.isInstancedMesh && root.count === mounts.length);
  const initial = root.instanceMatrix.array.slice();
  const { position } = root.geometry.attributes;
  const m = new Matrix4(), p = new Vector3();
  for (let i = 0; i < mounts.length; i++) {
    // A quarter turn advances the original X basis onto the original Y.
    const start = new Matrix4().fromArray(initial, i*16);
    update(15 / (73 + 2*i));
    root.getMatrixAt(i, m);
    assert(p.setFromMatrixColumn(m, 0).distanceTo(new Vector3().setFromMatrixColumn(start, 1)) < 1e-6);
    const inverse = mounts[i].clone().invert();
    for (let step = 0; step < 24; step++) {
      update(step / 24);
      root.getMatrixAt(i, m);
      for (let j = 0; j < position.count; j++) {
        p.fromBufferAttribute(position, j).applyMatrix4(m);
        assert(root.boundingSphere.containsPoint(p), 'blade outside the bank bounds');
        p.applyMatrix4(inverse);
        assert(Math.abs(p.z) < 0.03, 'blade beyond the bearing gap');
        assert(Math.hypot(p.x, p.y) < 0.49 - 0.023, 'blade touches a guard post');
      }
    }
  }
  update(0);
  assert.deepEqual(root.instanceMatrix.array, initial, 'seeking should restore every phase');
});
