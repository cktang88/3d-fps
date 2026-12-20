// Only geometry crosses the worker boundary. Shaders, material instances,
// animations and the order of objects in the scene belong to the game.
import { Box3, BufferAttribute, BufferGeometry, Float16BufferAttribute, Sphere } from 'three';
import { bindStaticBatch } from './StaticBatch.js';

function streams(g, input = false) {
  const data = {};
  for (const [name, a] of Object.entries(g.attributes)) {
    if (input && name !== 'position' && name !== 'normal' && name !== 'color' &&
        !(name === 'uv' && g.userData.detailUV)) continue;
    if (a.isInterleavedBufferAttribute) throw Error('Interleaved detail geometry');
    data[name] = [a.array, a.itemSize, a.normalized, !!a.isFloat16BufferAttribute];
  }
  return { data, indices: g.index?.array };
}

function geometry({ data, indices }) {
  const g = new BufferGeometry();
  for (const [key, [array, size, normalized, half]] of Object.entries(data)) {
    // The half-float constructor copies the array. Keep the transferred
    // bits (including HDR tints) and avoid allocating a second large buffer.
    const attr = half ? new Float16BufferAttribute(0, size, normalized) : new BufferAttribute(array, size, normalized);
    if (half) { attr.array = array; attr.count = array.length / size; }
    g.setAttribute(key, attr);
  }
  if (indices) g.setIndex(new BufferAttribute(indices, 1));
  return g;
}

export function packPart({geometry:g, tint}) {
  const { localGlyph, detailUV, wireRadius } = g.userData;
  const p = g.parameters;
  return { ...streams(g, true), tint, localGlyph, detailUV,
    wireRadius: wireRadius ?? p?.tube ?? p?.radius ?? p?.radiusBottom };
}

export function unpackPart(p) {
  const g = geometry(p);
  const {localGlyph, detailUV, wireRadius} = p;
  g.userData = {localGlyph, detailUV, wireRadius};
  return {geometry:g, tint:p.tint};
}

// Each range corresponds to a box in the same order. Avoid cloning a tree
// of vectors or rounding bounds (especially around a visibility cell seam).
export function packBatch({geometry:g, userData:u}) {
  const {data, indices} = streams(g);
  const boxes = new Float64Array(u.drawBounds.length * 6);
  for (const [i,b] of u.drawBounds.entries()) {
    b.min.toArray(boxes, i*6);
    b.max.toArray(boxes, i*6+3);
  }
  const ranges = u.batchRanges?.map(({box, ...range}) => range);
  const buffers = new Set([indices.buffer, boxes.buffer]);
  for (const [array] of Object.values(data)) buffers.add(array.buffer);
  return { payload:{ data, indices, boxes, ranges, mainCount:u.mainCount,
    fixed:g.userData.fixedVertices, sphere:g.boundingSphere }, transfer:[...buffers] };
}

export function installBatch(mesh, payload) {
  const {boxes, ranges, mainCount, fixed, sphere} = payload;
  const g = geometry(payload);
  if (fixed !== undefined) g.userData.fixedVertices = fixed;
  if (sphere) g.boundingSphere = new Sphere().copy(sphere);
  if (mainCount !== undefined) {
    mesh.userData.mainCount = mainCount;
    g.setDrawRange(0, mainCount);
  }
  const bounds = [];
  for (let i=0; i<boxes.length; i+=6) {
    const b = new Box3();
    b.min.fromArray(boxes,i);
    b.max.fromArray(boxes,i+3);
    bounds.push(b);
  }
  ranges?.forEach((r,i) => { r.box = bounds[i]; });
  mesh.geometry = g;
  bindStaticBatch(mesh, bounds, ranges);
}
