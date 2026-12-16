// One static draw per finish, with shadow reception and per-camera culling.
// All parts are placed in world space and merged once when the level loads.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { prepareStaticBatch } from './StaticBatch.js';

const surfaces = {
  // Scan, metalness, roughness multiplier, relief, mean linear luminance, dry roughness floor.
  metal: ['metalDark', 0.74, 0.59, 0.81, 0.051, 0.21],
  paint: ['containerRed', 0.19, 0.54, 0.46, 0.065, 0.24],
  stone: ['concreteDirty', 0, 0.93, 0.87, 0.25, 0.49],
  wood: ['wood', 0, 0.93, 1.14, 0.215, 0.35],
  glass: [null, 0.55, 0.13, 0],
  leaf: [null, 0, 0.88, 0],
};
const up = new THREE.Vector3(0, 1, 0);
const vec = a => a.isVector3 ? a : new THREE.Vector3(...a);

export function detailMaterial(level, kind) {
  if (kind === 'light') return new THREE.MeshBasicMaterial({ vertexColors: true });
  const [scan, metalness, roughness, relief, mean, rmin] = surfaces[kind];
  const source = scan && level.mats.get(scan);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, metalness, roughness,
    side: kind === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
    map: source?.map ?? null,
    normalMap: source?.normalMap ?? null, roughnessMap: source?.roughnessMap ?? null,
    normalScale: new THREE.Vector2(relief, relief),
  });
  if (scan) level.mats.applyUnify(material, {
    grime: 0.39, wet: 0.7, rmin, sat: 0.94, contact: 0.8, streaks: 0.59, scanMean: mean,
  });
  return material;
}

// Each face projects onto its broadest plane. A single oblique projection
// collapses triangles parallel to the projection ray. Per-vertex choices
// interpolate across unrelated charts, so split only the shared seam vertices.
function combine(parts, kind) {
  let vertices = 0, elements = 0;
  for (const { geometry: g } of parts) {
    vertices += g.attributes.position.count;
    elements += g.index?.count ?? g.attributes.position.count;
  }
  const tile = { metal: 0.86, paint: 1.34, stone: 2.35, wood: 1.72 }[kind];
  const charts = new Uint8Array(elements / 3);
  const ids = new Uint32Array(vertices * 3);
  let base = 0, offset = 0, count = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const part of parts) {
    const g = part.geometry, p = g.attributes.position;
    if (!g.attributes.normal) g.computeVertexNormals();
    g.computeBoundingBox();
    part.boundingBox = g.boundingBox;
    const n = g.index?.count ?? p.count;
    part.index = { count: n };
    for (let j = 0; j < n; j += 3) {
      const i0 = g.index ? g.index.getX(j) : j;
      const i1 = g.index ? g.index.getX(j+1) : j+1;
      const i2 = g.index ? g.index.getX(j+2) : j+2;
      let axis = 0;
      if (tile) {
        a.fromBufferAttribute(p, i0);
        b.fromBufferAttribute(p, i1).sub(a);
        c.fromBufferAttribute(p, i2).sub(a);
        b.cross(c);
        const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z);
        axis = y >= x && y >= z ? 1 : x > z ? 2 : 0;
      }
      charts[offset++] = axis;
      const start = base + axis * vertices;
      if (!ids[start+i0]) ids[start+i0] = ++count;
      if (!ids[start+i1]) ids[start+i1] = ++count;
      if (!ids[start+i2]) ids[start+i2] = ++count;
    }
    base += p.count;
  }
  const index = count < 65536 ? new Uint16Array(elements) : new Uint32Array(elements);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  base = offset = 0;
  for (const { geometry: g, tint, index: range } of parts) {
    const { position: p, normal: n, color: col } = g.attributes;
    for (let j = 0; j < range.count; j++) {
      const axis = charts[Math.floor(offset / 3)];
      index[offset++] = ids[axis * vertices + base + (g.index ? g.index.getX(j) : j)] - 1;
    }
    for (let j = 0; j < p.count; j++, base++) {
      for (let axis = 0; axis < (tile ? 3 : 1); axis++) {
        const v = ids[axis * vertices + base] - 1;
        if (v < 0) continue;
        const k = 3*v, x = p.getX(j), y = p.getY(j), z = p.getZ(j);
        position[k] = x; position[k+1] = y; position[k+2] = z;
        normal[k] = n.getX(j); normal[k+1] = n.getY(j); normal[k+2] = n.getZ(j);
        color[k] = tint.r * (col ? col.getX(j) : 1);
        color[k+1] = tint.g * (col ? col.getY(j) : 1);
        color[k+2] = tint.b * (col ? col.getZ(j) : 1);
        if (tile) {
          uv[2*v] = (axis === 2 ? z : x) / tile;
          uv[2*v+1] = (axis === 1 ? z : y) / tile;
        }
      }
    }
  }
  const merged = new THREE.BufferGeometry();
  for (const [key, a] of Object.entries({ position, normal, color, uv })) {
    merged.setAttribute(key, new THREE.BufferAttribute(a, key === 'uv' ? 2 : 3));
  }
  merged.setIndex(new THREE.BufferAttribute(index, 1));
  return merged;
}

export class DetailLayer {
  constructor(level) {
    this.level = level;
    this.batches = new Map();
  }

  add(geometry, color, kind = 'paint') {
    if (kind !== 'light' && !Object.hasOwn(surfaces, kind)) throw new Error('Unknown detail surface ' + kind);
    if (!this.batches.has(kind)) this.batches.set(kind, []);
    this.batches.get(kind).push({ geometry, tint: new THREE.Color(color) });
    return geometry;
  }

  box(x, y, z, w, h, depth, color, kind = 'paint', radius = 0, ry = 0, rx = 0, rz = 0) {
    const g = radius > 0 ? new RoundedBoxGeometry(w,h,depth,1,radius) : new THREE.BoxGeometry(w,h,depth);
    if (rz) g.rotateZ(rz);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    return this.add(g.translate(x,y,z), color, kind);
  }

  rod(a, b, radius, color, kind = 'metal', segments = 12, endRadius = radius) {
    const start = vec(a), axis = vec(b).clone().sub(start);
    if (axis.lengthSq() < 1e-12) return;
    const center = start.clone().addScaledVector(axis, 0.5);
    const g = new THREE.CylinderGeometry(endRadius, radius, axis.length(), segments);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    return this.add(g.translate(center.x,center.y,center.z), color, kind);
  }

  pipe(points, radius, color, kind = 'metal', radialSegments = 8, steps = points.length * 3) {
    const path = new THREE.CatmullRomCurve3(points.map(vec));
    return this.add(new THREE.TubeGeometry(path, steps, radius, radialSegments), color, kind);
  }

  bolt(x, y, z, radius, color, nx = 0, ny = 0, nz = 1) {
    const axis = new THREE.Vector3(nx,ny,nz).normalize();
    return this.rod([x,y,z], axis.multiplyScalar(radius * 0.74).add(new THREE.Vector3(x,y,z)), radius, color, 'metal', 6);
  }

  finish() {
    for (const [kind, parts] of this.batches) {
      const mesh = new THREE.Mesh(combine(parts, kind), detailMaterial(this.level, kind));
      mesh.name = mesh.material.name = 'detail-' + kind;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = kind !== 'light';
      prepareStaticBatch(mesh, parts);
      this.level.group.add(mesh);
    }
    this.batches.clear();
  }
}
