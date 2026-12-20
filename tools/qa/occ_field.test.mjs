import test from 'node:test';
import assert from 'node:assert/strict';
import { DataUtils, Mesh, BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { buildOccField, clearOccField, occFieldAt, occUniforms, OCC_EMPTY_HIGH } from '../../src/render/OccField.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// The reflection occlusion field (render/OccField.js) is a top-down height
// field of the static colliders: r the top of the run standing on the
// ground, g/b the next solid overhead. Clip barriers and glass are not in it.
test('occlusion field: ground, container, roof, thin wall, clip and glass', async t => {
  const physics = await Physics.create();
  t.after(() => { physics.world.free(); clearOccField(); });
  physics.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(30, 0.5, 30), null, { surface: 'concrete' });
  // A container standing on the ground, turned 30 degrees.
  physics.addStaticBox(new Vector3(5, 1.3, 0), new Vector3(3, 1.3, 1.2), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 6), { surface: 'metal' });
  // A roof slab over an open hall.
  physics.addStaticBox(new Vector3(-10, 6.15, -10), new Vector3(5, 0.15, 5), null, { surface: 'concrete' });
  // A 4 cm partition: thinner than a cell, it must still register.
  physics.addStaticBox(new Vector3(-10, 1.5, 10), new Vector3(3, 1.5, 0.02), null, { surface: 'metal' });
  // Neither a clip barrier nor glass occludes.
  physics.addStaticBox(new Vector3(10, 10, 10), new Vector3(2, 10, 0.3), null, { surface: 'concrete', clip: true });
  physics.addStaticBox(new Vector3(10, 1.5, -10), new Vector3(2, 1.5, 0.05), null, { surface: 'glass', glass: true });
  // A ramp as a trimesh.
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([20, 0, -2, 26, 1.5, -2, 26, 1.5, 2, 20, 0, -2, 26, 1.5, 2, 20, 0, 2], 3));
  physics.addTrimesh(new Mesh(g), { surface: 'concrete' });
  physics.step(1 / 60);

  const info = buildOccField(physics, { cell: 0.25 });
  assert.ok(info && info.boxes === 4 && info.tris === 2, JSON.stringify(info));
  assert.equal(occUniforms.uOccOn.value, 1);

  // Open ground: its top, nothing overhead.
  const open = occFieldAt(0, -20);
  near(open[0], 0, 0.02, 'open ground top');
  assert.equal(open[1], OCC_EMPTY_HIGH);
  // On the container (centre and along its turned long axis).
  near(occFieldAt(5, 0)[0], 2.6, 0.02, 'container top');
  near(occFieldAt(5 + 2.5 * Math.cos(Math.PI / 6), -2.5 * Math.sin(Math.PI / 6))[0], 2.6, 0.02, 'container end');
  // Beside it, the ground again.
  near(occFieldAt(5, 2.4)[0], 0, 0.02, 'beside container');
  // Under the roof: the ground, then the slab overhead.
  const hall = occFieldAt(-10, -10);
  near(hall[0], 0, 0.02, 'hall floor');
  near(hall[1], 6, 0.02, 'roof underside');
  near(hall[2], 6.3, 0.02, 'roof top');
  // The thin partition shows at its line.
  near(occFieldAt(-10, 10)[0], 3, 0.02, 'partition');
  // Clip barrier and glass leave the ground.
  near(occFieldAt(10, 10)[0], 0, 0.02, 'clip barrier ignored');
  near(occFieldAt(10, -10)[0], 0, 0.02, 'glass ignored');
  // The ramp is a surface over the ground: a thin solid overhead there,
  // rising along x.
  const ramp = occFieldAt(23, 0);
  near(ramp[0], 0, 0.02, 'ground under ramp');
  near(ramp[2], 0.75, 0.08, 'ramp middle');
  near(occFieldAt(25.5, 0)[2], 1.375, 0.08, 'ramp high end');
});

test('a partly covered reflection mip retains the height of a thin slab', async t => {
  const physics = await Physics.create();
  t.after(() => { physics.world.free(); clearOccField(); });
  physics.addStaticBox(new Vector3(0, -0.5, 0), new Vector3(8, 0.5, 8));
  physics.addStaticBox(new Vector3(0, 3.2, 0), new Vector3(1.35, 0.2, 1.75));
  physics.step(1 / 60);
  buildOccField(physics, { cell: 0.25 });

  // If empty samples contributed a sentinel to the filtered heights,
  // the underside would shoot up at the edge of every overhang.
  let partial = 0;
  const half = DataUtils.fromHalfFloat;
  for (const { data } of occUniforms.uOccTex.value.mipmaps) {
    for (let i = 0; i < data.length; i += 4) {
      const coverage = half(data[i + 3]);
      if (coverage === 0) {
        assert.equal(half(data[i + 1]), 0);
        assert.equal(half(data[i + 2]), 0);
      } else {
        if (coverage < 1) partial++;
        near(half(data[i + 1]) / coverage, 3, 0.01, 'underside');
        near(half(data[i + 2]) / coverage, 3.4, 0.01, 'top');
      }
    }
  }
  assert(partial > 0, 'No partially covered texels in test slab');
});
