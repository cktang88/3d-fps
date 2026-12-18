import * as THREE from 'three';

// All fields of the live prefix change together. Stream one interleaved record
// per billboard so the driver's first write and subsequent updates stay together.
// soft: null leaves out the contact plane (pools whose shader never reads
// it), false feeds a shared zero plane, true packs one per card (iPlane).
export function particleGeometry(max, stretch, emissive = false, soft = null) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.instanceCount = 0;

  const common = emissive ? 13 : 10, stride = common + (stretch ? 3 : 0) + (soft ? 4 : 0);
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
  if (soft !== null) {
    geo.setAttribute('iPlane', soft ? field(common + (stretch ? 3 : 0), 4) :
      new THREE.InstancedBufferAttribute(new Float32Array(4), 4, false, max));
  }
  return geo;
}

// The shader places these cards around iPos, independent of the unit quad's bounds.
// Reject an entire pool before Three uploads it only when every card misses this view.
const card = new THREE.Sphere(), identity = new THREE.Matrix4();
const viewNormal = new THREE.Vector3();

// A billboard is a rectangle in the camera's XY plane. Test the view slice
// at the card's depth against both pairs of edge normals. A sphere alone
// often touches a narrow pass even when the entire card is outside it.
function touchesView(view, center, size, aspect, rot) {
  const p = view.planes;
  if (!p) return true;
  const right = p[0].distanceToPoint(center), left = p[1].distanceToPoint(center);
  const bottom = p[2].distanceToPoint(center), top = p[3].distanceToPoint(center);
  if (Math.min(right, left, top, bottom) >= 0) return true;

  const c = Math.cos(rot), s = Math.sin(rot), u = Math.abs(c), v = Math.abs(s);
  const w = 0.5 * size, h = w * Math.abs(aspect), pad = 0.01;
  if (Math.min(left, right) < -w * u - h * v - pad ||
      Math.min(bottom, top) < -w * v - h * u - pad) return false;

  // Convert side-plane distances to in-plane lengths. Supports off-centre
  // perspective and orthographic views without relying on the main camera.
  const forward = p[5].normal;
  // Leave mirrored projections and almost parallel planes conservative.
  if (viewNormal.crossVectors(p[0].normal, p[3].normal).dot(forward) >= 0) return true;
  const lx = 1 - p[1].normal.dot(forward) ** 2, rx = 1 - p[0].normal.dot(forward) ** 2;
  const by = 1 - p[2].normal.dot(forward) ** 2, ty = 1 - p[3].normal.dot(forward) ** 2;
  if (Math.min(lx, rx, by, ty) < 1e-4) return true;
  const l = left / Math.sqrt(lx), r = right / Math.sqrt(rx);
  const b = bottom / Math.sqrt(by), t = top / Math.sqrt(ty);
  const x = (r - l) * 0.5, y = (t - b) * 0.5;
  const dx = (r + l) * 0.5, dy = (t + b) * 0.5;
  if (!(dx >= 0 && dy >= 0)) return true;
  return !(Math.abs(c * x + s * y) > w + u * dx + v * dy + pad ||
           Math.abs(c * y - s * x) > h + v * dx + u * dy + pad);
}

// Read the packed draw data, not the simulation arrays. A secondary camera can
// see a different set of cards, even before the next simulation update.
export function cullParticlePool(pool, stretchedRadius, stretchThreshold = 0) {
  const { mesh, mat, geo } = pool;
  // Preserve the first draw of each atlas for shader and texture preparation.
  let drawnAtlas = -1;
  mesh.onAfterRender = () => { if (geo.instanceCount) drawnAtlas = mat.uniforms.map.value?.id; };
  mesh.intersectsFrustum = function (view) {
    if (drawnAtlas !== mat.uniforms.map.value?.id || !this.matrixWorld.equals(identity)) return true;
    const { iPos, iMisc, iVel } = geo.attributes;
    const stretch = mat.uniforms.stretch.value, aspect = mat.uniforms.aspect?.value ?? 1;
    const stretched = stretch > stretchThreshold;
    const halfDiagonal = 0.5 * Math.sqrt(1 + aspect * aspect);
    for (let i = 0; i < geo.instanceCount; i++) {
      card.center.fromBufferAttribute(iPos, i);
      const size = Math.abs(iMisc.getX(i));
      let radius = size * halfDiagonal;
      if (stretched) {
        // The projected velocity cannot be longer than the full world velocity.
        const speed = Math.sqrt(iVel.getX(i) ** 2 + iVel.getY(i) ** 2 + iVel.getZ(i) ** 2);
        radius = stretchedRadius(size, speed, stretch);
      }
      card.radius = radius + 0.01;
      if (!view.intersectsSphere(card)) continue;
      if (stretched || touchesView(view, card.center, size, aspect, iMisc.getY(i))) return true;
    }
    return false;
  };
}
