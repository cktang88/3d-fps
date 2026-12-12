import * as THREE from 'three';

// All fields of the live prefix change together. Stream one interleaved record
// per billboard so the driver's first write and subsequent updates stay together.
export function particleGeometry(max, stretch, emissive = false) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.instanceCount = 0;

  const common = emissive ? 13 : 10, stride = common + (stretch ? 3 : 0);
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(max * stride), stride)
    .setUsage(THREE.DynamicDrawUsage);
  const field = (offset, size = 3) => new THREE.InterleavedBufferAttribute(data, size, offset);
  geo.setAttribute('iPos', field(0));
  geo.setAttribute('iMisc', field(3)); // size, rotation, atlas frame
  geo.setAttribute('iCol', field(6, 4));
  if (emissive) geo.setAttribute('iEmi', field(10));
  // Stretch is fixed for each pool. Feed the shared shader a single static
  // zero vector across the whole batch when velocity only affects simulation.
  geo.setAttribute('iVel', stretch ? field(common) :
    new THREE.InstancedBufferAttribute(new Float32Array(3), 3, false, max));
  return geo;
}
