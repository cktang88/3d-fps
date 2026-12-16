import * as THREE from 'three';
import { MeshoptSimplifier as meshopt } from 'three/addons/libs/meshopt_simplifier.module.js';
import { cachedPropIndices, lodErrors, simplifiedGeometry, triCount } from './Lod.js';

// 3d-world-objects' screen-error approach, adapted for static BatchedMesh instances.
// Use metres after Level has applied the GLB node transforms. Cap error across the
// entire prop so a large panel gets no more leeway than its fittings.
const BUDGETS = [
  { fraction: 0.25, relative: 0.012, metres: 0.010 },
  { fraction: 0.08, relative: 0.030, metres: 0.024 },
];

function reduce(src, positions, attrs) {
  const scale = meshopt.getScale(positions, 3);
  const remap = meshopt.generatePositionRemap(positions, 3);
  const seam = new Uint8Array(remap.length);
  for (let i = 0; i < remap.length; i++) {
    const r = remap[i];
    // meshopt's Protect flag lets a seam simplify along its length, never across it.
    if (attrs[5 * i + 3] !== attrs[5 * r + 3] || attrs[5 * i + 4] !== attrs[5 * r + 4]) seam[r] = seam[i] = 2;
  }
  const levels = [];
  let count = src.length;
  for (const b of BUDGETS) {
    const target = Math.max(24, Math.floor(src.length / 3 * b.fraction));
    const tolerance = Math.min(b.relative * scale, b.metres);
    const [index, error] = meshopt.simplifyWithAttributes(src, positions, 3, attrs, 5,
      [0.1, 0.1, 0.1, 0.4, 0.4], seam, 3 * target, tolerance, ['ErrorAbsolute', 'Permissive', 'Prune']);
    // Both reductions start at the original mesh, so their errors do not accumulate.
    if (index.length > count * 0.85 || index.length < 12 || !Number.isFinite(error)) continue;
    // Very flat surfaces can report near-zero position error even when normal detail changes.
    levels.push({ index, error: Math.max(error, tolerance * 0.65) });
    count = index.length;
  }
  return levels;
}

// BatchedMesh copies each level's vertex data into its own storage. Drop unreferenced
// vertices first, preserving all original normalized, quantized and interleaved values.
function compact(src, indices) {
  const geo = new THREE.BufferGeometry(), index = indices.slice();
  const [map, count] = meshopt.compactMesh(index);
  for (const [key, a] of Object.entries(src.attributes)) {
    const size = a.itemSize, array = new a.array.constructor(count * size);
    const stride = a.isInterleavedBufferAttribute ? a.data.stride : size;
    const offset = a.isInterleavedBufferAttribute ? a.offset : 0;
    for (let i = 0; i < map.length; i++) {
      if (map[i] >= count) continue;
      for (let c = 0; c < size; c++) array[map[i] * size + c] = a.array[i * stride + offset + c];
    }
    geo.setAttribute(key, new THREE.BufferAttribute(array, size, a.normalized));
  }
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  return geo;
}

export function propLevels(full, material) {
  const levels = [{ geo: full, error: 0 }];
  const { position, normal, uv } = full.attributes;
  if (!normal || !uv || triCount(full) < 120 || full.groups.length > 1) return levels;
  const positions = new Float32Array(position.count * 3), attrs = new Float32Array(position.count * 5);
  for (let i = 0; i < position.count; i++) {
    for (let c = 0; c < 3; c++) {
      positions[3 * i + c] = position.getComponent(i, c);
      attrs[5 * i + c] = normal.getComponent(i, c);
    }
    attrs[5 * i + 3] = uv.getX(i);
    attrs[5 * i + 4] = uv.getY(i);
  }
  try {
    const reduced = cachedPropIndices(full.index.array, positions, attrs, reduce);
    for (const { index, error } of reduced) {
      const geo = compact(full, index);
      // Do this after the cache lookup so prior cached reductions are safe.
      if (material?.side === THREE.DoubleSide) removeFoldedFaces(geo);
      levels.push({ geo, error });
    }
  } catch (e) {
    lodErrors.push(String(e?.message || e).slice(0, 200));
  }
  return levels;
}

// Collapsing the two sides of a thin board can leave reversed copies
// with different UV indices. On a double-sided scan the first face covers
// both directions. Keep its vertices intact, including UV and normal splits.
export function removeFoldedFaces(geo) {
  const p=geo.attributes.position, src=geo.index.array;
  if(geo.groups.length||p.count>65535)return;
  const coords=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    coords[i*3]=p.getX(i);coords[i*3+1]=p.getY(i);coords[i*3+2]=p.getZ(i);
  }
  const remap=meshopt.generatePositionRemap(coords,3);
  const seen=new Set();
  let result=null,end=0;
  for(let i=0;i<src.length;i+=3){
    const a=remap[src[i]],b=remap[src[i+1]],c=remap[src[i+2]];
    const lo=Math.min(a,b,c),hi=Math.max(a,b,c);
    // Three 16-bit indices pack exactly into a JS number.
    const key=(lo*65536+(a+b+c-lo-hi))*65536+hi;
    if(seen.has(key)){
      result??=src.slice();
      continue;
    }
    seen.add(key);
    if(result){
      result[end]=src[i];result[end+1]=src[i+1];result[end+2]=src[i+2];
    }
    end+=3;
  }
  if(result)geo.setIndex(new THREE.BufferAttribute(result.subarray(0,end),1));
}

// The depot's static instance IDs are dense. When PVS hides every instance,
// reject the batch before Three uploads its geometry and two data textures.
function intersectsPropBatch(frustum) {
  if (!frustum.intersectsObject(this)) return false;
  for (let i = 0; i < this.instanceCount; i++) if (this.getVisibleAt(i)) return true;
  return false;
}

/** Select against the actual render camera, including the narrower, separate scope camera. */
export function propBatch(full, material, matrices, casts) {
  // Only derived meshes can acquire folds here. Original scans are cleaned
  // offline. Do this once per batch, never on an instance or a camera change.
  if (full.userData.lodOf && material.side === THREE.DoubleSide) removeFoldedFaces(full);
  const levels = propLevels(full, material);
  const vertices = levels.reduce((n, l) => n + l.geo.attributes.position.count, 0);
  const indices = levels.reduce((n, l) => n + l.geo.index.count, 0);
  const bm = new THREE.BatchedMesh(matrices.length, vertices, indices, material);
  const ids = levels.map(l => bm.addGeometry(l.geo));
  for (const m of matrices) bm.setMatrixAt(bm.addInstance(ids[0]), m);
  bm.intersectsFrustum = intersectsPropBatch;
  bm.castShadow = casts;
  bm.receiveShadow = true;
  if (casts) {
    // The sun has its own consolidated caster. Keep its indices out of the visible batch.
    bm.userData.shadowGeo = simplifiedGeometry(full, Math.max(40, Math.round(triCount(full) * 0.12)), 0.02);
  }
  if (levels.length === 1) return bm;

  if (!full.boundingSphere) full.computeBoundingSphere();
  const bounds = matrices.map(m => full.boundingSphere.clone().applyMatrix4(m));
  const scales = matrices.map(m => m.getMaxScaleOnAxis());
  const errors = levels.map(l => l.error);
  const byCamera = new WeakMap(), eye = new THREE.Vector3();
  const before = bm.onBeforeRender;
  bm.onBeforeRender = function (renderer, scene, camera, geometry, mat, group) {
    if (camera.isPerspectiveCamera) {
      let previous = byCamera.get(camera);
      if (!previous) byCamera.set(camera, previous = new Uint8Array(bounds.length));
      const height = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
      const focal = 0.5 * height * camera.projectionMatrix.elements[5];
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.copy(this.matrixWorld).invert());
      for (let i = 0; i < bounds.length; i++) {
        if (!this.getVisibleAt(i)) continue;
        const available = bounds[i].distanceToPoint(eye);
        let l = errors.length - 1;
        // Stay under one projected pixel at the nearest surface. A 12% dead band
        // keeps a small camera bob from toggling between levels every step.
        while (l && available < errors[l] * scales[i] * focal * (l > previous[i] ? 1.12 : 1)) l--;
        previous[i] = l;
        if (this.getGeometryIdAt(i) !== ids[l]) this.setGeometryIdAt(i, ids[l]);
      }
    }
    before.call(this, renderer, scene, camera, geometry, mat, group);
  };
  return bm;
}

const inverse = new THREE.Matrix4();
