// In your individual map module import { DetailLayer } from '../DetailLayer.js'.
// Use const d = new DetailLayer(level). Call d.finish() once before returning from build.
// Aim 40k-80k added triangles/map. Common static batches w/ built-in surface texture.
// Kinds: 'metal', 'paint' (default), 'stone', 'wood', 'glass', 'light', 'leaf'.
// d.add(geometry, color, kind = 'paint') takes world-space BufferGeometry + hex or Color.
// d.box(x,y,z, w,h,depth, color, kind = 'paint', radius = 0, ry = 0, rx = 0, rz = 0)
// d.rod([x,y,z], [x,y,z], radius, color, kind = 'metal', segments = 12, endRadius = radius)
// d.pipe([[x,y,z], ...], radius, color, kind = 'metal', radialSegments = 8, steps = points.length * 3)
// d.bolt(x, y, z, radius, color, nx = 0, ny = 0, nz = 1)
// d.finish() // if running headless tests no layer meshes in nav or PVS
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { prepareStaticBatch } from './StaticBatch.js';

const surfaces = {
  // Normal and roughness scans are reused from the base level.
  metal: ['metalPainted', 0.72, 0.54, 0.26],
  paint: ['metalPainted', 0.23, 0.73, 0.3],
  stone: ['concreteDirty', 0, 0.96, 0.48],
  wood: ['wood', 0, 0.87, 0.48],
  glass: [null, 0.55, 0.13, 0],
  leaf: [null, 0, 0.88, 0],
};
const up = new THREE.Vector3(0, 1, 0);
const vec = a => a.isVector3 ? a : new THREE.Vector3(...a);

function finishMaterial(level, kind) {
  if (kind === 'light') return new THREE.MeshBasicMaterial({ vertexColors: true });
  const [scan, metalness, roughness, relief] = surfaces[kind];
  const source = scan && level.mats.get(scan);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, metalness, roughness,
    side: kind === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
    normalMap: source?.normalMap ?? null, roughnessMap: source?.roughnessMap ?? null,
    normalScale: new THREE.Vector2(relief, relief),
  });
  if (scan) level.mats.applyUnify(material, 'prop');
  return material;
}

// Stream into final buffers once. Indexed tubes and non-indexed bevels can
// share a draw without expanding every face into three private vertices.
function combine(parts) {
  let vertices = 0, elements = 0;
  for (const { geometry: g } of parts) {
    vertices += g.attributes.position.count;
    elements += g.index?.count ?? g.attributes.position.count;
  }
  const index = vertices < 65535 ? new Uint16Array(elements) : new Uint32Array(elements);
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3), uv = new Float32Array(vertices * 2);
  let base = 0, offset = 0;
  for (const part of parts) {
    const { geometry: g, tint } = part;
    if (!g.attributes.normal) g.computeVertexNormals();
    const { position: p, normal: n, color: c } = g.attributes;
    g.computeBoundingBox();
    part.boundingBox = g.boundingBox;
    const count = g.index?.count ?? p.count;
    part.index = { count };
    for (let j = 0; j < count; j++) index[offset++] = base + (g.index ? g.index.getX(j) : j);
    for (let j = 0; j < p.count; j++, base++) {
      const k = 3 * base, x = p.getX(j), y = p.getY(j), z = p.getZ(j);
      position[k] = x; position[k+1] = y; position[k+2] = z;
      normal[k] = n.getX(j); normal[k+1] = n.getY(j); normal[k+2] = n.getZ(j);
      color[k] = tint.r * (c ? c.getX(j) : 1);
      color[k+1] = tint.g * (c ? c.getY(j) : 1);
      color[k+2] = tint.b * (c ? c.getZ(j) : 1);
      // Continuous oblique UVs across seams on turned parts.
      uv[2*base] = (x + 0.63*z) / 1.6;
      uv[2*base+1] = (y - 0.74*z) / 1.6;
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
      const mesh = new THREE.Mesh(combine(parts), finishMaterial(this.level, kind));
      mesh.name = mesh.material.name = 'detail-' + kind;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = kind !== 'light';
      prepareStaticBatch(mesh, parts);
      this.level.group.add(mesh);
    }
    this.batches.clear();
  }
}
