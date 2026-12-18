import * as THREE from 'three';

/**
 * Reflection occlusion field (render owner). Wet roads, puddles and polished
 * floors reflect the sky panorama or a probe captured from one point, so,
 * with no specular occlusion, the strip of wet ground at the foot of a
 * container, a kerb, a plinth or a wall mirrored open sky right up to the
 * contact line and the object looked as if it floated. In a photograph that
 * strip mirrors the object itself: dark, attached at the base, and as long
 * as the object is tall over the grazing angle.
 *
 * At load, the static colliders are rasterised top-down into one small
 * RGBA half-float texture over the map, one texel per cell (about 25 cm):
 *   r  top of the solid run that rises from the column's lowest point
 *      (ground, and whatever stands on it: kerb, container, wall, plinth)
 *   g  bottom of the next solid above (a ceiling, canopy or overhang)
 *   b  its top
 *   a  1 where there is such an overhead (its mips: the covered share)
 * Colliders model what bullets and players meet, so they match what is
 * seen; clip barriers and glass are left out. The unify pass (Materials.js)
 * marches the reflected ray of up-facing surfaces through this height field
 * (bilinear, so edges are soft) and swaps the occluded share of the
 * environment reflection for the occluder's own dim ambient radiance.
 * One texture and one sampler, filled once per map; no programs or
 * render targets are created.
 */
export const OCC_EMPTY_LOW = -64;
export const OCC_EMPTY_HIGH = 256;

const blank = new THREE.DataTexture(new Uint16Array([
  THREE.DataUtils.toHalfFloat(OCC_EMPTY_LOW), THREE.DataUtils.toHalfFloat(OCC_EMPTY_HIGH), THREE.DataUtils.toHalfFloat(OCC_EMPTY_HIGH), THREE.DataUtils.toHalfFloat(0),
]), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
blank.needsUpdate = true;

export const occUniforms = {
  uOccTex: { value: blank },
  // x0, z0, 1 / width, 1 / depth (metres)
  uOccBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uOccOn: { value: 0 },
  uOccCell: { value: 0.25 },
  // March steps for mirror-like floors (render quality: 0 off on Low, Medium 6, High 8,
  // Ultra 12); damp films take 3, and far floors fewer (Materials.js).
  uOccSteps: { value: 8 },
};

let info = null;
export const occFieldInfo = () => info;

const CAP = 4; // intervals kept per column
const JOIN = 0.06; // gaps smaller than this close up

/**
 * Column interval store: each cell keeps up to CAP sorted, disjoint [lo, hi]
 * intervals; an overflow merges the pair with the smallest gap.
 */
class Columns {
  constructor(nx, nz) {
    this.nx = nx; this.nz = nz;
    this.v = new Float32Array(nx * nz * CAP * 2);
    this.n = new Uint8Array(nx * nz);
  }

  add(c, lo, hi) {
    const v = this.v, base = c * CAP * 2;
    let n = this.n[c];
    // Merge with every interval it touches.
    for (let i = 0; i < n; i++) {
      const a = v[base + 2 * i], b = v[base + 2 * i + 1];
      if (lo <= b + JOIN && hi >= a - JOIN) {
        lo = Math.min(lo, a); hi = Math.max(hi, b);
        for (let j = i; j < n - 1; j++) { v[base + 2 * j] = v[base + 2 * j + 2]; v[base + 2 * j + 1] = v[base + 2 * j + 3]; }
        n--; i = -1;
      }
    }
    // Insert sorted.
    let at = n;
    while (at > 0 && v[base + 2 * (at - 1)] > lo) at--;
    if (n === CAP) {
      // Make room: close the smallest gap among the existing intervals and the new one.
      const tmp = [];
      for (let i = 0; i < n; i++) tmp.push([v[base + 2 * i], v[base + 2 * i + 1]]);
      tmp.splice(at, 0, [lo, hi]);
      let best = 0, gap = Infinity;
      for (let i = 0; i < tmp.length - 1; i++) { const g = tmp[i + 1][0] - tmp[i][1]; if (g < gap) { gap = g; best = i; } }
      tmp.splice(best, 2, [tmp[best][0], Math.max(tmp[best][1], tmp[best + 1][1])]);
      for (let i = 0; i < tmp.length; i++) { v[base + 2 * i] = tmp[i][0]; v[base + 2 * i + 1] = tmp[i][1]; }
      this.n[c] = tmp.length;
      return;
    }
    for (let j = n; j > at; j--) { v[base + 2 * j] = v[base + 2 * j - 2]; v[base + 2 * j + 1] = v[base + 2 * j - 1]; }
    v[base + 2 * at] = lo; v[base + 2 * at + 1] = hi;
    this.n[c] = n + 1;
  }
}

const _q = new THREE.Quaternion(), _m = new THREE.Matrix3(), _e = new THREE.Matrix4();

/**
 * Build the field from the static colliders of `physics` (core/Physics.js).
 * opt.cell: metres per texel (raised on large maps to keep under maxCells).
 * Returns stats; installs the texture into occUniforms.
 */
export function buildOccField(physics, { cell = 0.25, maxCells = 1.1e6, margin = 4, skip } = {}) {
  const t0 = performance.now();
  const world = physics?.world, R = physics?.R;
  if (!world || !R) { occUniforms.uOccOn.value = 0; return (info = null); }
  const items = [];
  const ext = [Infinity, Infinity, -Infinity, -Infinity];
  world.forEachCollider((c) => {
    const body = c.parent();
    if (body && !body.isFixed()) return;
    const data = physics.colliderData.get(c.handle);
    if (data?.clip || data?.glass || data?.noOcclusion) return;
    if (skip?.(data, c)) return;
    // Glass and debris groups.
    const member = (c.collisionGroups() >>> 16) & 0xffff;
    if (member && !(member & 1)) return;
    const type = c.shapeType();
    if (type === R.ShapeType.Cuboid) {
      const h = c.halfExtents(), p = c.translation(), r = c.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      _e.makeRotationFromQuaternion(_q);
      _m.setFromMatrix4(_e);
      const e = _m.elements; // column-major: axis i = (e[3i], e[3i+1], e[3i+2])
      const hx = h.x, hy = h.y, hz = h.z;
      const rx = Math.abs(e[0]) * hx + Math.abs(e[3]) * hy + Math.abs(e[6]) * hz;
      const rz = Math.abs(e[2]) * hx + Math.abs(e[5]) * hy + Math.abs(e[8]) * hz;
      items.push({ kind: 0, p: [p.x, p.y, p.z], e: e.slice(), h: [hx, hy, hz], rx, rz });
      if (rx < 150 && rz < 150) {
        ext[0] = Math.min(ext[0], p.x - rx); ext[1] = Math.min(ext[1], p.z - rz);
        ext[2] = Math.max(ext[2], p.x + rx); ext[3] = Math.max(ext[3], p.z + rz);
      }
    } else if (type === R.ShapeType.TriMesh) {
      const vs = c.vertices(), is = c.indices();
      if (!vs?.length || !is?.length) return;
      items.push({ kind: 1, vs, is });
      for (let i = 0; i < vs.length; i += 3) {
        ext[0] = Math.min(ext[0], vs[i]); ext[1] = Math.min(ext[1], vs[i + 2]);
        ext[2] = Math.max(ext[2], vs[i]); ext[3] = Math.max(ext[3], vs[i + 2]);
      }
    }
  });
  if (!items.length || !(ext[2] > ext[0])) { occUniforms.uOccOn.value = 0; return (info = null); }
  const x0 = ext[0] - margin, z0 = ext[1] - margin;
  let W = ext[2] - ext[0] + 2 * margin, D = ext[3] - ext[1] + 2 * margin;
  W = Math.min(W, 400); D = Math.min(D, 400);
  cell = Math.max(cell, Math.sqrt((W * D) / maxCells));
  const nx = Math.ceil(W / cell), nz = Math.ceil(D / cell);
  const cols = new Columns(nx, nz);
  const half = cell * 0.5 + 0.01;
  let boxes = 0, tris = 0;
  for (const it of items) {
    if (it.kind === 0) {
      boxes++;
      const { p, e, rx, rz } = it;
      // A plate thinner than a cell would fall between cell centres: give
      // its near-horizontal axes at least half a cell.
      const h = it.h.slice();
      // A post (lamp standard, bollard, rack upright) collides wider than
      // it is drawn: halve the plan of tall slender boxes.
      const up = [0, 1, 2].reduce((m, k) => (Math.abs(e[3 * k + 1]) > Math.abs(e[3 * m + 1]) ? k : m), 0);
      if (Math.abs(e[3 * up + 1]) > 0.9 && h[up] > 0.75 && [0, 1, 2].every(k => k === up || h[k] < 0.35)) {
        for (let k = 0; k < 3; k++) if (k !== up) h[k] *= 0.5;
      }
      for (let k = 0; k < 3; k++) if (Math.abs(e[3 * k + 1]) < 0.7) h[k] = Math.max(h[k], half);
      const rxx = rx + half, rzz = rz + half;
      const i0 = Math.max(0, Math.floor((p[0] - rxx - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((p[0] + rxx - x0) / cell));
      const k0 = Math.max(0, Math.floor((p[2] - rzz - z0) / cell)), k1 = Math.min(nz - 1, Math.floor((p[2] + rzz - z0) / cell));
      // Vertical line through the cell centre, in box space: a + t * b, b the box-space up.
      const b = [e[1], e[4], e[7]];
      for (let k = k0; k <= k1; k++) {
        const z = z0 + (k + 0.5) * cell - p[2];
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * cell - p[0];
          let lo = -Infinity, hi = Infinity;
          for (let a = 0; a < 3 && lo <= hi; a++) {
            // Box-space coordinate along axis a of the point (x, -p.y, z) and its rate in t (world y).
            const ca = e[3 * a] * x + e[3 * a + 1] * -p[1] + e[3 * a + 2] * z, ba = b[a];
            if (Math.abs(ba) < 1e-6) { if (Math.abs(ca) > h[a]) lo = Infinity; continue; }
            let ta = (-h[a] - ca) / ba, tb = (h[a] - ca) / ba;
            if (ta > tb) { const s = ta; ta = tb; tb = s; }
            lo = Math.max(lo, ta); hi = Math.min(hi, tb);
          }
          if (lo <= hi) cols.add(i + nx * k, lo, hi);
        }
      }
    } else {
      const { vs, is } = it;
      for (let t = 0; t < is.length; t += 3) {
        tris++;
        const a = is[t] * 3, bb = is[t + 1] * 3, c = is[t + 2] * 3;
        const ax = vs[a], ay = vs[a + 1], az = vs[a + 2];
        const ux = vs[bb] - ax, uy = vs[bb + 1] - ay, uz = vs[bb + 2] - az;
        const wx = vs[c] - ax, wy = vs[c + 1] - ay, wz = vs[c + 2] - az;
        const nxv = uy * wz - uz * wy, nyv = uz * wx - ux * wz, nzv = ux * wy - uy * wx;
        const nl = Math.hypot(nxv, nyv, nzv);
        if (nl < 1e-9) continue;
        if (Math.abs(nyv / nl) >= 0.5) {
          // Floors, ramps, roofs: every cell whose centre the triangle covers, at the plane's height.
          const bx = vs[bb], bz = vs[bb + 2], cx = vs[c], cz = vs[c + 2];
          const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell));
          const k0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / cell)), k1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / cell));
          const det = ux * wz - uz * wx;
          for (let k = k0; k <= k1; k++) {
            const pz = z0 + (k + 0.5) * cell - az;
            for (let i = i0; i <= i1; i++) {
              const px = x0 + (i + 0.5) * cell - ax;
              const fu = (px * wz - pz * wx) / det, fw = (ux * pz - uz * px) / det;
              if (fu < -1e-4 || fw < -1e-4 || fu + fw > 1.0001) continue;
              const y = ay + uy * fu + wy * fw;
              cols.add(i + nx * k, y - 0.06, y);
            }
          }
          continue;
        }
        // Walls and other steep faces: sample in 3D at under half a cell and
        // mark a short vertical run at each sample.
        const lu = Math.hypot(ux, uy, uz), lw = Math.hypot(wx, wy, wz);
        const su = Math.max(1, Math.ceil(lu / (cell * 0.5))), sw = Math.max(1, Math.ceil(lw / (cell * 0.5)));
        if (su * sw > 4e5) continue;
        const th = cell * 0.35;
        for (let iu = 0; iu <= su; iu++) {
          for (let iw = 0; iw <= sw; iw++) {
            const fu = iu / su, fw = iw / sw;
            if (fu + fw > 1.0001) break;
            const x = ax + ux * fu + wx * fw, y = ay + uy * fu + wy * fw, z = az + uz * fu + wz * fw;
            const i = Math.floor((x - x0) / cell), k = Math.floor((z - z0) / cell);
            if (i < 0 || k < 0 || i >= nx || k >= nz) continue;
            cols.add(i + nx * k, y - th, y + th);
          }
        }
      }
    }
  }
  // Encode: r the top of the lowest run, g/b the next interval (or open).
  const H = THREE.DataUtils.toHalfFloat;
  const N = nx * nz;
  const lvl0 = new Float32Array(N * 4);
  let filled = 0;
  for (let c = 0; c < N; c++) {
    const n = cols.n[c], base = c * CAP * 2, o = c * 4;
    if (n) filled++;
    lvl0[o] = n ? cols.v[base + 1] : OCC_EMPTY_LOW;
    lvl0[o + 1] = n > 1 ? cols.v[base + 2] : OCC_EMPTY_HIGH;
    lvl0[o + 2] = n > 1 ? cols.v[base + 3] : OCC_EMPTY_HIGH;
    lvl0[o + 3] = n > 1 ? 1 : 0;
  }
  // Mips. r: mean height, so a long step or a wide lobe reads the average
  // over its footprint and thin solids fade with range instead of being
  // stepped over (a saw-tooth along their reflections). g/b: the span of
  // the overheads present (lowest bottom, highest top), a: the share of the
  // footprint that has one, so a slim beam or a leaning pole overhead
  // reflects as a faint continuous line, not broken dashes.
  const toHalf = (f) => { const u = new Uint16Array(f.length); for (let i = 0; i < f.length; i++) u[i] = H(f[i]); return u; };
  const mips = [{ data: toHalf(lvl0), width: nx, height: nz }];
  for (let src = lvl0, w = nx, h = nz; w > 1 || h > 1;) {
    const w2 = Math.max(1, w >> 1), h2 = Math.max(1, h >> 1), dst = new Float32Array(w2 * h2 * 4);
    for (let k = 0; k < h2; k++) for (let i = 0; i < w2; i++) {
      let r = 0, a = 0, lo = OCC_EMPTY_HIGH, hi = -Infinity;
      for (let dk = 0; dk < 2; dk++) for (let di = 0; di < 2; di++) {
        const o = (Math.min(w - 1, 2 * i + di) + w * Math.min(h - 1, 2 * k + dk)) * 4;
        r += src[o]; a += src[o + 3];
        if (src[o + 3] > 0) { lo = Math.min(lo, src[o + 1]); hi = Math.max(hi, src[o + 2]); }
      }
      const o = (i + w2 * k) * 4;
      dst[o] = r / 4; dst[o + 3] = a / 4;
      dst[o + 1] = lo; dst[o + 2] = hi > -Infinity ? hi : OCC_EMPTY_HIGH;
    }
    mips.push({ data: toHalf(dst), width: w2, height: h2 });
    src = dst; w = w2; h = h2;
  }
  const out = mips[0].data;
  const tex = new THREE.DataTexture(out, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mipmaps = mips;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.name = 'OccField';
  tex.needsUpdate = true;
  const prev = occUniforms.uOccTex.value;
  if (prev && prev !== blank) prev.dispose();
  occUniforms.uOccTex.value = tex;
  occUniforms.uOccBox.value.set(x0, z0, 1 / (nx * cell), 1 / (nz * cell));
  occUniforms.uOccCell.value = cell;
  occUniforms.uOccOn.value = 1;
  info = { nx, nz, cell, x0, z0, boxes, tris, filled, ms: Math.round(performance.now() - t0) };
  return info;
}

/** Height-field lookups, for QA and tests: [r, g, b] at world x, z (nearest texel). */
export function occFieldAt(x, z) {
  const t = occUniforms.uOccTex.value, d = t?.image?.data, b = occUniforms.uOccBox.value;
  if (!d || t === blank) return null;
  const { width: nx, height: nz } = t.image;
  const i = Math.floor((x - b.x) * b.z * nx), k = Math.floor((z - b.y) * b.w * nz);
  if (i < 0 || k < 0 || i >= nx || k >= nz) return null;
  const F = THREE.DataUtils.fromHalfFloat, o = (i + nx * k) * 4;
  return [F(d[o]), F(d[o + 1]), F(d[o + 2])];
}

export function clearOccField() {
  const prev = occUniforms.uOccTex.value;
  if (prev && prev !== blank) prev.dispose();
  occUniforms.uOccTex.value = blank;
  occUniforms.uOccOn.value = 0;
  info = null;
}

/*
 * GLSL for the unify pass. occReflect(P, R, rough, steps) returns the share of
 * the reflection lobe that meets a solid within reach:
 *   P world position of an up-facing surface, R the world reflection vector.
 * Up to fourteen steps (uOccSteps by quality), packed toward the surface (the contact line is where it shows),
 * reaching until the ray is 3.2 m above the start or 18 m out.
 */
export const OCC_GLSL = /* glsl */`
uniform highp sampler2D uOccTex; uniform vec4 uOccBox; uniform float uOccOn; uniform float uOccCell; uniform float uOccSteps;
float occReflect(vec3 P, vec3 R, float rough, float steps) {
  float reach = clamp(3.2 / max(R.y, 0.04), 1.2, 18.0);
  float occ = 0.0, dPrev = 0.0;
  for (int i = 0; i < 14; i++) {
    if (float(i) >= steps) break;
    float f = float(i + 1) / steps;
    float d = reach * pow(f, 1.6);
    float seg = d - dPrev;
    // Test the step's middle: the edge of a solid lies somewhere within it.
    vec3 Q = P + R * (d - 0.5 * seg);
    vec2 uv = (Q.xz - uOccBox.xy) * uOccBox.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
    // The step's length, or the lobe's width at this range if wider, sets
    // the footprint the solid's height is averaged over.
    float foot = max(0.8 * seg, d * (0.03 + 0.6 * rough * rough));
    float lod = clamp(log2(foot / uOccCell), 0.0, 6.0);
    vec4 m = textureLod(uOccTex, uv, lod);
    // Soft over the height the ray climbs in the step, and the lobe's
    // spread: a rough film sees a solid's edge as a gradient, not a cut.
    float wB = max(0.06 + d * (0.05 + 0.5 * rough * rough), 0.6 * R.y * seg);
    // Solid below: ignore the start's own floor (and a collider a few cm
    // proud of the drawn surface); a kerb or a step still counts.
    float below = smoothstep(-wB, wB, m.r - Q.y) * smoothstep(P.y + 0.05, P.y + 0.1, m.r);
    // Solid overhead (a ceiling, canopy, or the upper part of a wall on a
    // raised floor), only once the ray is high enough to pass under one
    // and the footprint holds one. Its span is read from the nearest texel
    // of that level (spans do not interpolate), weighted by the share of
    // the footprint covered.
    float above = 0.0;
    if (m.a > 0.004 && Q.y > P.y + 0.9) {
      int L = int(lod);
      ivec2 sz = textureSize(uOccTex, L);
      vec2 over = texelFetch(uOccTex, clamp(ivec2(uv * vec2(sz)), ivec2(0), sz - 1), L).gb;
      above = smoothstep(-wB, wB, Q.y - over.x) * smoothstep(-wB, wB, over.y - Q.y) * min(1.0, 1.6 * m.a);
    }
    // Far solids blur into the rough lobe: their share fades past 8 m.
    occ = max(occ, max(below, above) * (1.0 - 0.45 * smoothstep(8.0, 18.0, d)));
    dPrev = d;
    if (occ > 0.985) break;
  }
  return occ * uOccOn;
}`;
