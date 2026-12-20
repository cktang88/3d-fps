// Adapted from cktang88/fastrender (MIT, see LICENSE).
// Optional CPU work for vertex-bound WebGL2 games. Keep the original vertex streams,
// triangle order and shader. Compact just the indices, after the game selected its
// drawRange and Three computed modelViewMatrix (including for shadow cameras).
import { readPosition } from './StaticPages.js';
import { BackSide, DoubleSide, Material, Matrix4, StreamDrawUsage, Vector4 } from 'three';

function eligible(o, m, g, rigid) {
  const p = g.attributes.position, ix = g.index;
  return o.isMesh && !o.isInstancedMesh && !o.isBatchedMesh && !o.isSkinnedMesh &&
    !g.isInstancedBufferGeometry && !g.morphAttributes.position && (g.pages ||
      (p?.itemSize === 3 && !p.isInterleavedBufferAttribute && p.array instanceof Float32Array)) &&
    ix && (ix.array instanceof Uint16Array || ix.array instanceof Uint32Array) &&
    !m.wireframe && !m.displacementMap && !m.isShaderMaterial && !m.isNodeMaterial &&
    (m.onBeforeCompile === Material.prototype.onBeforeCompile || rigid?.(o, m) === true);
}

// Pages have a sparse address space. Retain projections in a fixed-size
// cache shared across streams. Two spare slots handle a triangle whose
// vertices alias within that cache.
const CACHE = 32768;

// Project each referenced vertex once. An entire triangle outside one clip plane
// can be dropped. For single-sample targets a bounding interval between pixel
// centres also contains no samples. Retain near-eye and uncertain triangles.
function filter(state, matrix, positions, indices, start, end, side, viewport) {
  const { xy, codes, stamp, output, tags, point } = state;
  const dst = output.array;
  const w = viewport.z, h = viewport.w, guard = w ? 0.0625 : 1e-4;
  const sx = (w || 2) / 2, sy = (h || 2) / 2;
  const tick = ++state.tick;
  let n = 0;
  for (let i = start; i < end; i += 3) {
    const ia = indices[i], ib = indices[i+1], ic = indices[i+2];
    let a = ia, b = ib, c = ic;
    if (tags) {
      a &= CACHE - 1; b &= CACHE - 1; c &= CACHE - 1;
      if (b === a) b = CACHE;
      if (c === a || c === b) c = CACHE + 1;
    }
    for (let j = 0; j < 3; j++) {
      const slot = j === 0 ? a : j === 1 ? b : c;
      const id = indices[i+j];
      if (stamp[slot] === tick && (!tags || tags[slot] === id)) continue;
      stamp[slot] = tick;
      let p = positions, k = 3 * id;
      if (tags) {
        tags[slot] = id;
        readPosition(positions, id, point);
        p = point;
        k = 0;
      }
      const x = p[k], y = p[k + 1], z = p[k + 2];
      const u = matrix[0]*x + matrix[4]*y + matrix[8]*z + matrix[12];
      const v = matrix[1]*x + matrix[5]*y + matrix[9]*z + matrix[13];
      const q = matrix[3]*x + matrix[7]*y + matrix[11]*z + matrix[15];
      const edge = q * 1.0001 + 0.0001;
      codes[slot] = !(q > 0.001) ? 16 :
        (u < -edge ? 1 : u > edge ? 2 : 0) | (v < -edge ? 4 : v > edge ? 8 : 0);
      xy[2*slot] = (u / q + 1) * sx;
      xy[2*slot+1] = (v / q + 1) * sy;
    }
    if (codes[a] & codes[b] & codes[c] & 15) continue;
    if (!((codes[a] | codes[b] | codes[c]) & 16)) {
      const ax = xy[2*a], ay = xy[2*a+1], bx = xy[2*b], by = xy[2*b+1], cx = xy[2*c], cy = xy[2*c+1];
      const left = Math.min(ax, bx, cx), right = Math.max(ax, bx, cx);
      const bottom = Math.min(ay, by, cy), top = Math.max(ay, by, cy);
      const dx = right - left, dy = top - bottom;
      if (w && ((dx < 1 && Math.floor(left + 0.5 - guard) === Math.floor(right + 0.5 + guard)) ||
                (dy < 1 && Math.floor(bottom + 0.5 - guard) === Math.floor(top + 0.5 + guard)))) continue;
      const area = (bx-ax)*(cy-ay) - (by-ay)*(cx-ax);
      if (side * area < -4 * guard * (dx + dy + guard)) continue;
    }
    dst[n++] = ia; dst[n++] = ib; dst[n++] = ic;
  }
  return n;
}

/** Install before game-specific wrappers around renderBufferDirect. Use
 * rigid(object, material) to vouch for position-preserving onBeforeCompile hooks.
 * Set enabled=false to bypass the filter without disturbing later wrappers. */
export function installTriangleFilter(renderer, { minTriangles = 800, rigid, pixelCenters = false } = {}) {
  const states = new WeakMap(), matrix = new Matrix4(), viewport = new Vector4();
  const original = renderer.renderBufferDirect;
  if (!renderer.isWebGLRenderer || !original || !renderer.getContext?.())
    throw new TypeError('installTriangleFilter requires a WebGLRenderer');
  const stats = { enabled: true, triangles: true, tested: 0, removed: 0, uploads: 0, reused: 0 };
  const msaa = renderer.getContext().getContextAttributes()?.antialias;
  renderer.renderBufferDirect = function (camera, scene, g, m, o, group) {
    if (!stats.enabled || !stats.triangles || group || !g.index || g.index.count < minTriangles * 3 ||
        renderer.xr?.isPresenting || (!camera.isPerspectiveCamera && !camera.isOrthographicCamera))
      return original.apply(this, arguments);
    const ix = g.index, range = g.drawRange, pos = g.pages ?? g.attributes.position;
    const start = range.start, count = range.count, end = Math.min(start + count, ix.count);
    if (start < 0 || !Number.isInteger(start) || end - start < minTriangles * 3 || (end - start) % 3 || !eligible(o, m, g, rigid))
      return original.apply(this, arguments);

    const target = renderer.getRenderTarget();
    if (pixelCenters && !(target ? target.samples : msaa)) renderer.getCurrentViewport(viewport);
    else viewport.set(0, 0, 0, 0);
    matrix.multiplyMatrices(camera.projectionMatrix, o.modelViewMatrix);
    const sign = o.matrixWorld.determinant() < 0 ? -1 : 1;
    const side = m.side === DoubleSide ? 0 : m.side === BackSide ? -sign : sign;
    // The stream is rewritten before every draw. Compact it in place,
    // avoiding a second GPU buffer and a second copy of the vertex pool.
    const arena = g.pages?.arena;
    if (arena && !start && ix.array === arena.output) {
      const n = arena.filter(g.pages, end, matrix.elements, side, viewport.z, viewport.w);
      stats.tested += end / 3;
      stats.removed += (end - n) / 3;
      if (!n) return;
      ix.clearUpdateRanges();
      ix.addUpdateRange(0, n);
      range.count = n;
      try { return original.apply(this, arguments); }
      finally { range.count = count; }
    }

    const slots = g.pages ? CACHE + 2 : pos.count;
    let s = states.get(ix);
    if (!s || s.stamp.length < slots || s.tick === 0xffffffff) {
      s = { tick: 0, matrix: new Matrix4(), viewport: new Vector4(), xy: new Float64Array(slots * 2), codes: new Uint8Array(slots),
        tags:g.pages && new Uint32Array(slots), point:g.pages && new Float32Array(3),
        stamp: new Uint32Array(slots), output: ix.clone().setUsage(StreamDrawUsage) };
      states.set(ix, s);
    }
    const reuse = s.pos === pos && s.pv === pos.version && s.iv === ix.version &&
      s.start === start && s.end === end && s.side === side && s.matrix.equals(matrix) && s.viewport.equals(viewport);
    if (!reuse) {
      s.n = filter(s, matrix.elements, g.pages ?? pos.array, ix.array, start, end, side, viewport);
      s.pos = pos; s.pv = pos.version; s.iv = ix.version;
      s.start = start; s.end = end; s.side = side;
      s.matrix.copy(matrix); s.viewport.copy(viewport);
    } else stats.reused++;
    const n = s.n;
    stats.tested += (end - start) / 3;
    // Page draws upload the stream even when almost every face survives.
    if (!g.pages && n > (end - start) * 0.9) return original.apply(this, arguments);
    stats.removed += (end - start - n) / 3;
    if (n === 0) return;
    const out = s.output;
    if (!reuse) {
      out.clearUpdateRanges();
      out.addUpdateRange(0, n);
      out.needsUpdate = true;
      stats.uploads++;
    }
    g.index = out;
    range.start = 0;
    range.count = n;
    try { return original.apply(this, arguments); }
    finally { g.index = ix; range.start = start; range.count = count; }
  };
  return stats;
}
