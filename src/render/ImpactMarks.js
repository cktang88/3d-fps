import * as THREE from 'three';
import { LOOKS, lookName } from './ImpactLook.js';

// Permanent bullet marks only. Ballistics owns the event, the point and the
// surface. Fit the artwork to nearby static render geometry along the same ray.
// Level retains the world-space pieces after batching. No scene traversal,
// collision queries, or dependence on the visible PVS or the viewer's pose.
const REACH = 0.18, DEPTH = 0.09;
const cell = x => Math.floor(x / 2);
const key = (x, z) => x * 65536 + z;
const V = THREE.Vector3;
const a = new V(), b = new V(), c = new V(), face = new V();
const ray = new THREE.Ray(), intersection = new V(), delta = new V();

function triangle(g, i) {
  const p = g.attributes.position, indices = g.index;
  a.fromBufferAttribute(p, indices.getX(i));
  b.fromBufferAttribute(p, indices.getX(i + 1));
  c.fromBufferAttribute(p, indices.getX(i + 2));
}

export class ImpactFaces {
  constructor(level) {
    this.cells = new Map();
    this.large = [];
    this.hit = { point: new V(), normal: new V(), geometry: null, offset: -1 };
    for (const [material, { geos }] of level.batches) {
      const surface = level.mats.surfaceOf.get(material);
      if (!surface || !material.visible || material.transparent || !material.depthWrite ||
        material.alphaTest || material.alphaMap || material.displacementMap ||
        material.polygonOffset || material.opacity < 1) continue;
      const family = LOOKS[lookName(surface)].decal;
      if (!family) continue;
      for (const { g } of geos) {
        // Cap per-piece work. Exclude dense decorative scenery and anything
        // outside the regular static geometry pipeline.
        if (!g.index || g.index.count > 4096 || !g.attributes.position) continue;
        if (!g.boundingBox) g.computeBoundingBox();
        const { min, max } = g.boundingBox;
        if (!Number.isFinite(min.x + min.y + min.z + max.x + max.y + max.z)) continue;
        const x0 = cell(min.x - REACH), x1 = cell(max.x + REACH);
        const z0 = cell(min.z - REACH), z1 = cell(max.z + REACH);
        const item = { g, family };
        if ((x1 - x0 + 1) * (z1 - z0 + 1) > 1024) {
          this.large.push(item);
          continue;
        }
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
          const k = key(x, z);
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, list = []);
          list.push(item);
        }
      }
    }
  }

  // The returned scratch record is valid until the next lookup.
  resolve(p, n, along, family, exit = false) {
    const nearby = this.cells.get(key(cell(p.x), cell(p.z)));
    const h = this.hit;
    h.geometry = null;
    // Exit events supply the outgoing path as their normal. Approach their
    // visible face backwards. At extreme grazes use a local normal projection.
    const normalCast = !along || Math.abs(along.dot(n)) < 0.06;
    ray.direction.copy(normalCast ? n : along).multiplyScalar(normalCast || exit ? -1 : 1).normalize();
    ray.origin.copy(p).addScaledVector(ray.direction, -REACH);
    let distanceSq = 4 * REACH * REACH;
    for (let pass = 0; pass < 2; pass++) {
      const list = pass ? this.large : nearby;
      if (!list) continue;
      for (const { g, family: other } of list) {
        // A paved strip can sit over a shared ground collider.
        if (other !== family && !(family === 'dirt' && n.y > 0.8 && other === 'concrete')) continue;
        if (g.boundingBox.distanceToPoint(p) > REACH || !ray.intersectsBox(g.boundingBox)) continue;
        for (let i = 0; i < g.index.count; i += 3) {
          triangle(g, i);
          if (!ray.intersectTriangle(a, b, c, true, intersection)) continue;
          const d = ray.origin.distanceToSquared(intersection);
          if (d >= distanceSq) continue;
          THREE.Triangle.getNormal(a, b, c, face);
          if (face.dot(n) < (exit ? 0.04 : 0.35)) continue;
          if (Math.abs(delta.subVectors(intersection, p).dot(exit ? face : n)) > DEPTH) continue;
          distanceSq = d;
          h.point.copy(intersection);
          h.normal.copy(face);
          h.geometry = g;
          h.offset = i;
        }
      }
    }
    return h.geometry ? h : null;
  }
}

export function impactMaterial(mats, family, texture) {
  const steel = family === 'metal';
  const strength = steel ? 1.03 : family === 'concrete' ? 1.02 : 1.5;
  const material = new THREE.MeshStandardMaterial({
    map: texture.map, normalMap: texture.normal, normalScale: new THREE.Vector2(strength, strength),
    roughness: steel ? 0.61 : family === 'dirt' ? 1 : 0.9, metalness: steel ? 0.76 : 0,
    transparent: true, alphaTest: 1 / 255, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -0.3, polygonOffsetUnits: -2,
  });
  if (mats?.applyUnify && (steel || family === 'concrete')) {
    // The world palette has a reflectance floor. In the atlas only the deep
    // cavities are below 1% linear before grading. Retain their self-shadow,
    // including on the reflected sky, without darkening exposed chip faces.
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          float chipLight = mix(0.24, 1.0, smoothstep(0.0015, 0.011,
            dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))));`)
        .replace('#include <opaque_fragment>', 'outgoingLight *= chipLight;\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey = () => 'impactCavity1';
  }
  // Use the wall's sky grade, room light and weather. Fresh chips have no
  // accumulated streaks, puddle pattern, or pre-existing ground dirt.
  mats?.applyUnify?.(material, {
    alphaOK: true, grime: 0, wet: 0.12, puddle: 0, rmin: 0, sat: 1,
    contact: 0, streaks: 0, occ: false,
  });
  return material;
}

// Clip the supporting triangles against a small oriented box in mark space.
// A triangle clipped by six planes has at most nine vertices.
const left = Array.from({ length: 10 }, () => new V()), right = left.map(() => new V());
const x = new V(), y = new V(), up = new V(0, 1, 0), side = new V(1, 0, 0);
const u = new V(), v = new V(), bary = new V(), shading = new V();

function project(q, world, p, n) {
  delta.subVectors(world, p);
  q.set(delta.dot(u), delta.dot(v), delta.dot(n));
}

function cut(src, n, dst, axis, sign, bound) {
  let count = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const p = src[j], q = src[i];
    const s = sign * p[axis], t = sign * q[axis];
    if ((s <= bound) !== (t <= bound)) dst[count++].lerpVectors(p, q, (bound - s) / (t - s));
    if (t <= bound) dst[count++].copy(q);
  }
  return count;
}

// One subrange per consecutive run, or two across a wrap. Ranges are in
// array elements and can have different lengths from one mark to the next.
function writer(attr) {
  attr.setUsage(THREE.DynamicDrawUsage);
  attr.onUpload(attr.clearUpdateRanges);
  const spans = [{ start: 0, count: 0 }, { start: 0, count: 0 }];
  return (first, end) => {
    const ranges = attr.updateRanges;
    let last = ranges[ranges.length - 1];
    if (!last || first < last.start) {
      last = spans[ranges.length];
      last.start = first;
      last.count = 0;
      ranges.push(last);
    }
    last.count = Math.max(last.count, end - last.start);
    attr.needsUpdate = true;
  };
}

const VERTICES = 64, INDICES = 32 * 3;
const scratch = new Uint16Array(INDICES);

/** Fixed vertex slots with a packed index stream. One draw per family.
 * A replacement only moves the tail of the small index buffer. */
export class ImpactMarks {
  constructor(scene, faces, family, material, max) {
    this.faces = faces;
    this.family = family;
    this.max = max;
    this.counts = new Uint8Array(max);
    const g = new THREE.BufferGeometry();
    this.positions = new THREE.Float32BufferAttribute(max * VERTICES * 3, 3);
    this.normals = new THREE.Int16BufferAttribute(max * VERTICES * 3, 3, true);
    this.uvs = new THREE.Uint16BufferAttribute(max * VERTICES * 2, 2, true);
    this.indices = new THREE.Uint16BufferAttribute(max * INDICES, 1);
    this.sendPositions = writer(this.positions);
    this.sendNormals = writer(this.normals);
    this.sendUV = writer(this.uvs);
    this.sendIndices = writer(this.indices);
    g.setAttribute('position', this.positions);
    g.setAttribute('normal', this.normals);
    g.setAttribute('uv', this.uvs);
    g.setIndex(this.indices);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    // Allow the first empty preparation draw to compile and upload. Once
    // warmed, an empty pool can stay out of the transparent render list.
    this.mesh.onAfterRender = () => { if (!this.count) this.mesh.visible = false; };
    this.reset();
    scene.add(this.mesh);
  }

  reset() {
    if (this.count) this.mesh.visible = false;
    this.next = this.count = 0;
    this.counts.fill(0);
    this.mesh.geometry.setDrawRange(0, 0);
    for (const a of [this.positions, this.normals, this.uvs, this.indices]) a.clearUpdateRanges();
  }

  _polygon(len, p, n, normal, lift, g, offset) {
    if (this.vertices + len > VERTICES || this.used + (len - 2) * 3 > INDICES) return false;
    const start = this.base + this.vertices;
    const normals = g?.attributes.normal;
    for (let j = 0; j < len; j++) {
      const q = left[j], i = this.base + this.vertices++;
      delta.copy(p).addScaledVector(x, q.x * this.width).addScaledVector(y, q.y * this.height).addScaledVector(n, q.z);
      // A rolled corner can have smooth shading across multiple physical
      // facets. Match that interpolation before applying the chip normal map.
      shading.copy(normal);
      if (normals && THREE.Triangle.getBarycoord(delta, a, b, c, bary)) {
        const ids = g.index;
        THREE.Triangle.getInterpolatedAttribute(normals, ids.getX(offset), ids.getX(offset + 1), ids.getX(offset + 2), bary, shading);
        if (shading.dot(normal) <= 0) shading.copy(normal);
        shading.normalize();
      }
      delta.addScaledVector(n, lift);
      this.positions.setXYZ(i, delta.x, delta.y, delta.z);
      this.normals.setXYZ(i, shading.x, shading.y, shading.z);
      this.uvs.setXY(i, (q.x + 0.5 + this.col) * 0.5, (q.y + 0.5 + this.row) * 0.5);
      if (j > 1) {
        scratch[this.used++] = start;
        scratch[this.used++] = i - 1;
        scratch[this.used++] = i;
      }
    }
    return true;
  }

  _clip({ point: p, normal: n, geometry: g, offset }, lift) {
    u.copy(x).divideScalar(this.width);
    v.copy(y).divideScalar(this.height);
    const r = 0.5 * Math.hypot(this.width, this.height, 0.06);
    const x0 = p.x - r, x1 = p.x + r, y0 = p.y - r, y1 = p.y + r, z0 = p.z - r, z1 = p.z + r;
    // Always include the struck face first. A dense curved detail can use up
    // a slot at the fringe, but must never drop the centre of the mark.
    for (let j = -3; j < g.index.count; j += 3) {
      if (j === offset) continue;
      const i = j < 0 ? offset : j;
      triangle(g, i);
      if ((a.x < x0 && b.x < x0 && c.x < x0) || (a.x > x1 && b.x > x1 && c.x > x1) ||
          (a.y < y0 && b.y < y0 && c.y < y0) || (a.y > y1 && b.y > y1 && c.y > y1) ||
          (a.z < z0 && b.z < z0 && c.z < z0) || (a.z > z1 && b.z > z1 && c.z > z1)) continue;
      THREE.Triangle.getNormal(a, b, c, face);
      if (face.dot(n) < 0.35) continue;
      project(left[0], a, p, n);
      project(left[1], b, p, n);
      project(left[2], c, p, n);
      let k = cut(left, 3, right, 'x', -1, 0.5);
      k = cut(right, k, left, 'x', 1, 0.5);
      if (k < 3) continue;
      k = cut(left, k, right, 'y', -1, 0.5);
      k = cut(right, k, left, 'y', 1, 0.5);
      if (k < 3) continue;
      k = cut(left, k, right, 'z', -1, 0.03);
      k = cut(right, k, left, 'z', 1, 0.03);
      if (k >= 3 && !this._polygon(k, p, n, face, lift, g, i)) break;
    }
  }

  add(point, normal, size, { frame = -1, along = null, stretch = 1, exit = false } = {}) {
    if (size == null) {
      const [min, max] = LOOKS[this.family].size;
      size = min + Math.random() * (max - min);
    }
    const hit = this.faces.resolve(point, normal, along, this.family, exit);
    const n = hit ? hit.normal : normal;
    x.crossVectors(Math.abs(n.y) > 0.95 ? side : up, n).normalize();
    y.crossVectors(n, x);
    let angle = Math.random() * 2 * Math.PI;
    if (along && stretch > 1.02 && along.lengthSq() - along.dot(normal) ** 2 > 1e-6) {
      angle = Math.atan2(along.dot(y), along.dot(x)) + (Math.random() - 0.5) * 0.24;
    }
    x.applyAxisAngle(n, angle);
    y.crossVectors(n, x);
    const slot = this.next, bias = Math.random();
    if (frame < 0) frame = Math.floor(Math.random() * 4);
    this.col = frame % 2;
    this.row = frame >> 1;
    this.base = slot * VERTICES;
    this.vertices = this.used = 0;
    this.width = size * (along ? stretch : 1);
    this.height = size;
    if (hit) this._clip(hit, 0.00035 + bias * 0.0002);
    if (this.used === 0) {
      // Preserve the existing oriented quad for unsupported prop surfaces.
      left[0].set(-0.5, -0.5, 0);
      left[1].set(0.5, -0.5, 0);
      left[2].set(0.5, 0.5, 0);
      left[3].set(-0.5, 0.5, 0);
      this._polygon(4, point, normal, normal, 0.004 + bias * 0.002);
    }

    let start = 0;
    for (let j = 0; j < slot; j++) start += this.counts[j];
    const prior = this.counts[slot], range = this.mesh.geometry.drawRange;
    const buffer = this.indices.array;
    if (prior !== this.used && range.count > start + prior) {
      buffer.copyWithin(start + this.used, start + prior, range.count);
    }
    for (let j = 0; j < this.used; j++) buffer[start + j] = scratch[j];
    range.count += this.used - prior;
    this.counts[slot] = this.used;
    this.sendPositions(this.base * 3, (this.base + this.vertices) * 3);
    this.sendNormals(this.base * 3, (this.base + this.vertices) * 3);
    this.sendUV(this.base * 2, (this.base + this.vertices) * 2);
    this.sendIndices(start, prior === this.used ? start + this.used : range.count);
    this.next = (slot + 1) % this.max;
    this.count = Math.min(this.max, this.count + 1);
    this.mesh.visible = true;
  }
}
