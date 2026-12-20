// One static draw per finish, with shadow reception and per-camera culling.
// All parts are placed in world space and merged once when the level loads.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { prepareStaticBatch } from './StaticBatch.js';
import { sheetWidth, wrapStock } from './RoundStock.js';
import { wireAA } from '../render/WireAA.js';

const tiles = {...sheetWidth, stone:2.35, wood:1.72, oak:.6, veneer:1, flute:.288};

const surfaces = {
  // Scan, metalness, roughness multiplier, relief, mean linear luminance, dry roughness floor.
  metal: ['metalDark', 0.74, 0.59, 0.81, 0.051, 0.21],
  // Overhead wires: the metal finish, kept at least a pixel wide (WireAA.js).
  wire: ['metalDark', 0.74, 0.59, 0.81, 0.051, 0.21],
  // Flat coated stock. The freight scan has a baked 286 mm corrugation
  // which would bend every handrail and door frame. Metal063 has a mean
  // roughness of 0.134, so keep the dry floor up for weathered paint.
  paint: ['metalPainted', 0.19, 1, 0.46, 0.156, 0.48],
  // Smooth vehicle enamel: a flat painted-steel scan with faint staining.
  enamel: ['metalPainted', 0.3, 0.6, 0.25, 0.156, 0.14],
  stone: ['concreteDirty', 0, 0.93, 0.87, 0.25, 0.49],
  wood: ['wood', 0, 0.93, 1.14, 0.215, 0.35],
  glass: [null, 0.55, 0.13, 0],
  // Clean interior laminate and moulded plastic.
  laminate: [null, 0, 0.48, 0],
  leaf: [null, 0, 0.88, 0],
  // Opt-in indoor finishes with no scan and no outdoor wear: brushed
  // stainless steel and a satin powder coat.
  stainless: [null, 1, 0.25, 0.03],
  powder: [null, 0, 0.5, 0],
  // Opt-in clean indoor oak: straight grain, oiled. Flute is the same oak
  // as D-section staves on 36 mm centres, drawn by a mipmapped normal
  // texture so distant staves average out instead of aliasing into arcs.
  oak: [null, 0, 0.55, 0],
  veneer: [null, 0, 0.94, 0.52],
  flute: [null, 0, 0.55, 1],
  // Moulded rubber (fenders, gaskets): no metal response, a dull sheen.
  rubber: [null, 0, 0.85, 0],
};

// Brushed grain: fine streaks along u, a little drift across them.
let brushed;
function brushedNormal() {
  if (brushed) return brushed;
  const n = 256, data = new Uint8Array(n * n * 4);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = Array.from({ length: n }, () => rand() - 0.5);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = rows[j] + 0.35 * Math.sin(i * 0.05 + j * 1.7), b = rows[(j + 1) % n] + 0.35 * Math.sin(i * 0.05 + (j + 1) * 1.7);
    const dy = (b - a) * 0.8, len = Math.hypot(dy, 1);
    const k = 4 * (j * n + i);
    data[k] = 128; data[k + 1] = Math.round(128 + 127 * dy / len); data[k + 2] = Math.round(255 / len); data[k + 3] = 255;
  }
  brushed = new THREE.DataTexture(data, n, n);
  brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  brushed.generateMipmaps = true;
  brushed.minFilter = THREE.LinearMipmapLinearFilter;
  brushed.needsUpdate = true;
  return brushed;
}
// Straight oak grain along v: fine dark lines of latewood in bands of
// varying width, and a faint ray fleck. Linear values around 0.9, so the
// vertex tint keeps its colour. The flute variant shades eight staves per
// tile with dark 6 mm gaps between them.
const oakTextures = {};
function oakTexture(kind) {
  if (oakTextures[kind]) return oakTextures[kind];
  const n = 256, data = new Uint8Array(n * n * 4);
  let seed = kind === 'flute' ? 11 : 5;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cols = new Float32Array(n);
  for (let i = 0, ring = 0; i < n; i++) {
    if (rand() < 0.09) ring = 1;
    cols[i] = 0.93 - 0.12 * ring + 0.05 * (rand() - 0.5);
    ring *= 0.55;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = 4 * (j * n + i);
    let v = cols[(i + Math.round(1.5 * Math.sin(j * 0.031 + i * 0.02))) & (n - 1)];
    if (kind === 'flute') {
      const u = (i % 32) / 32, gap = u < 0.09 || u > 0.91;
      v *= gap ? 0.32 : 0.86 + 0.14 * Math.sin(Math.PI * (u - 0.09) / 0.82);
    }
    const c = Math.round(255 * Math.min(1, v));
    data[k] = data[k + 1] = data[k + 2] = c; data[k + 3] = 255;
  }
  const map = new THREE.DataTexture(data, n, n);
  if (kind === 'flute') {
    // Normal map: a D-section across each 32 px stave, flat in the gaps.
    const nm = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = ((i % 32) + 0.5) / 32, t = (u - 0.5) / 0.41, k = 4 * (j * n + i);
      const slope = Math.abs(t) < 1 ? -t / Math.sqrt(1 - Math.min(0.92, t * t)) * 0.6 : 0;
      const len = Math.hypot(slope, 1);
      nm[k] = Math.round(128 + 127 * slope / len); nm[k + 1] = 128; nm[k + 2] = Math.round(255 / len); nm[k + 3] = 255;
    }
    map.userData.normal = new THREE.DataTexture(nm, n, n);
  }
  for (const t of [map, map.userData.normal].filter(Boolean)) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
  }
  return (oakTextures[kind] = map);
}
const up = new THREE.Vector3(0, 1, 0);
const vec = a => a.isVector3 ? a : new THREE.Vector3(...a);

export function detailMaterial(level, kind) {
  if (kind === 'light') return new THREE.MeshBasicMaterial({ vertexColors: true });
  const [scan, metalness, roughness, relief, mean, rmin] = surfaces[kind];
  const source = scan && level.mats.get(scan);
  if (kind === 'stainless' || kind === 'powder') {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness, roughness,
      normalMap: kind === 'stainless' ? brushedNormal() : null, normalScale: new THREE.Vector2(relief, relief) });
    level.mats.applyUnify(material, { grime: 0.03, wet: 0.15, rmin: roughness * 0.8, sat: 1, contact: 0.3, streaks: 0 });
    return material;
  }
  if (kind === 'veneer') {
    const m = new THREE.MeshStandardMaterial({vertexColors:true,metalness,roughness,
      map:level.veneerColor, normalMap:level.veneerNormal, roughnessMap:level.veneerRoughness});
    level.mats.applyUnify(m,{grime:.018,wet:0,rmin:.33,sat:1,contact:.42,streaks:0});
    m.normalScale.set(relief,relief);
    return m;
  }
  if (kind === 'oak' || kind === 'flute') {
    const map = oakTexture(kind);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness, roughness, map,
      normalMap: map.userData.normal ?? null, normalScale: new THREE.Vector2(relief, relief) });
    level.mats.applyUnify(material, { grime: 0.03, wet: 0.15, rmin: roughness * 0.8, sat: 1, contact: 0.3, streaks: 0 });
    material.normalScale.set(relief, relief);
    return material;
  }
  if (kind === 'rubber') {
    // Outdoor rubber: dull when dry, it takes the shared rain wetness.
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.85 });
    level.mats.applyUnify(material, { grime: 0.1, wet: 0.6, rmin: 0.3, sat: 1, contact: 0.4, streaks: 0.1 });
    return material;
  }
  if (kind === 'enamel') {
    // Vehicle paint: flat colour under a clear lacquer. The scan only adds
    // faint orange peel and roughness variation, never blotches of colour.
    const material = new THREE.MeshPhysicalMaterial({
      vertexColors: true, metalness: 0.08, roughness: 0.5,
      normalMap: source?.normalMap ?? null, roughnessMap: source?.roughnessMap ?? null,
      normalScale: new THREE.Vector2(0.1, 0.1), clearcoat: 0.75, clearcoatRoughness: 0.12,
    });
    level.mats.applyUnify(material, { grime: 0.12, wet: 0.7, rmin, sat: 0.97, contact: 0.6, streaks: 0.22 });
    return material;
  }
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, metalness, roughness,
    side: kind === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
    map: source?.map ?? null,
    normalMap: source?.normalMap ?? null, roughnessMap: source?.roughnessMap ?? null,
    normalScale: new THREE.Vector2(relief, relief),
  });
  // Interior laminate stays clean: no world-space grime or rain streaks.
  if (kind === 'laminate') level.mats.applyUnify(material, { grime: 0.04, wet: 0.2, rmin: 0.3, sat: 0.95, contact: 0.35, streaks: 0 });
  if (scan) level.mats.applyUnify(material, {
    wear: kind === 'metal' || kind === 'paint',
    grime: 0.39, wet: 0.7, rmin, sat: 0.94, contact: 0.8, streaks: 0.59, scanMean: mean,
  });
  if (kind === 'wire') wireAA(material, null);
  return material;
}

// Each face projects onto its broadest plane. A single oblique projection
// collapses triangles parallel to the projection ray. Per-vertex choices
// interpolate across unrelated charts, so split only the shared seam vertices.
export function combineDetail(parts, kind, ends) {
  let vertices = 0, elements = 0;
  for (const { geometry: g } of parts) {
    vertices += g.attributes.position.count;
    elements += g.index?.count ?? g.attributes.position.count;
  }
  const tile = tiles[kind];
  const charts = tile ? new Uint8Array(elements / 3) : null;
  const ids = new Uint32Array(vertices * (tile ? 3 : 1));
  let base = 0, offset = 0, count = 0, fixedVertices, partIndex = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const part of parts) {
    const g = part.geometry, p = g.attributes.position;
    if (g.userData.localGlyph) fixedVertices ??= count;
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
      if (tile && !(g.userData.detailUV && g.attributes.uv)) {
        a.fromBufferAttribute(p, i0);
        b.fromBufferAttribute(p, i1).sub(a);
        c.fromBufferAttribute(p, i2).sub(a);
        b.cross(c);
        const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z);
        axis = y >= x && y >= z ? 1 : x > z ? 2 : 0;
      }
      if (charts) charts[offset++] = axis;
      const start = base + axis * vertices;
      if (!ids[start+i0]) ids[start+i0] = ++count;
      if (!ids[start+i1]) ids[start+i1] = ++count;
      if (!ids[start+i2]) ids[start+i2] = ++count;
    }
    // Local lettering depends on the browser's font outlines. Keep the
    // actual boundaries after splitting projection seams, before tile sort.
    if (ends) ends[partIndex++] = count;
    base += p.count;
  }
  const index = count < 65536 ? new Uint16Array(elements) : new Uint32Array(elements);
  const position = new Float32Array(count * 3), normal = new Int16Array(count * 3);
  // Signed normalized shorts keep bevel normals smooth. Half floats
  // retain linear dark tones and HDR tints. Keep positions and tiled UVs
  // full precision to avoid snapping small parts at the map edges.
  const color = new THREE.Float16BufferAttribute(count * 3, 3);
  // Keep cables, overhead lines and spokes in one draw. A single assumed
  // radius can leave thin conductors dashed and inflate thicker cables.
  const radii = kind === 'wire' ? new THREE.Float16BufferAttribute(count, 1) : null;
  const uv = tile ? new Float32Array(count * 2) : null;
  base = offset = 0;
  for (const { geometry: g, tint, index: range } of parts) {
    const { position: p, normal: n, color: col } = g.attributes;
    const localUV = g.userData.detailUV && g.attributes.uv;
    const profile = radii && g.parameters;
    const radius = radii && (g.userData.wireRadius ?? profile?.tube ??
      profile?.radius ?? profile?.radiusBottom ?? .005);
    for (let j = 0; j < range.count; j++) {
      const axis = charts ? charts[Math.floor(offset / 3)] : 0;
      index[offset++] = ids[axis * vertices + base + (g.index ? g.index.getX(j) : j)] - 1;
    }
    for (let j = 0; j < p.count; j++, base++) {
      for (let axis = 0; axis < (tile ? 3 : 1); axis++) {
        const v = ids[axis * vertices + base] - 1;
        if (v < 0) continue;
        if (radii) radii.setX(v, radius);
        const k = 3*v, x = p.getX(j), y = p.getY(j), z = p.getZ(j);
        position[k] = x; position[k+1] = y; position[k+2] = z;
        normal[k] = Math.round(n.getX(j) * 32767);
        normal[k+1] = Math.round(n.getY(j) * 32767);
        normal[k+2] = Math.round(n.getZ(j) * 32767);
        color.setXYZ(v, tint.r * (col ? col.getX(j) : 1),
          tint.g * (col ? col.getY(j) : 1), tint.b * (col ? col.getZ(j) : 1));
        if (tile) {
          uv[2*v] = localUV ? localUV.getX(j) : (axis === 2 ? z : x) / tile;
          uv[2*v+1] = localUV ? localUV.getY(j) : (axis === 1 ? z : y) / tile;
        }
      }
    }
  }
  const merged = new THREE.BufferGeometry();
  if (fixedVertices !== undefined) merged.userData.fixedVertices = fixedVertices;
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
  merged.setAttribute('color', color);
  if (radii) merged.setAttribute('wireRadius', radii);
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(index, 1));
  return merged;
}

// All one-segment bevels have identical normals and topology. Size the
// inset core along each axis and offset along the shared unit normals.
// Discard the template's UV seams before welding, the material adds its own.
let bevelTemplate;
function bevelBox(w, h, depth, radius) {
  if (!bevelTemplate) {
    const unit = new RoundedBoxGeometry(2, 2, 2, 1, 0.5);
    unit.deleteAttribute('uv');
    bevelTemplate = mergeVertices(unit);
  }
  const r = Math.min(w/2, h/2, depth/2, radius);
  const { position, normal } = bevelTemplate.attributes;
  const g = new THREE.BufferGeometry();
  const p = position.clone();
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, Math.sign(p.getX(i)) * (w/2-r) + r * normal.getX(i),
      Math.sign(p.getY(i)) * (h/2-r) + r * normal.getY(i),
      Math.sign(p.getZ(i)) * (depth/2-r) + r * normal.getZ(i));
  }
  g.setIndex(bevelTemplate.index);
  g.setAttribute('position', p);
  g.setAttribute('normal', normal.clone());
  return g;
}

// The projected scans replace BoxGeometry UVs. Reuse the 12 triangles,
// leaving each box its own positions and normals for subsequent transforms.
let boxTemplate;
function plainBox(w, h, depth) {
  boxTemplate ??= new THREE.BoxGeometry();
  const g = new THREE.BufferGeometry(), p = boxTemplate.attributes.position.clone();
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i)*w, p.getY(i)*h, p.getZ(i)*depth);
  g.setIndex(boxTemplate.index);
  g.setAttribute('position', p);
  g.setAttribute('normal', boxTemplate.attributes.normal.clone());
  return g;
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
    const g = radius > 0 ? bevelBox(w,h,depth,radius) : plainBox(w,h,depth);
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
    // CylinderGeometry gives each end triangle a separate center for its
    // UVs. Projected caps can share one center and still keep a hard rim.
    for (const group of g.groups) {
      if (group.materialIndex === 0) continue;
      const center = g.index.getX(group.start + 2);
      for (let i = group.start + 5; i < group.start + group.count; i += 3) g.index.setX(i, center);
    }
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    g.translate(center.x,center.y,center.z);
    if (segments>=8) wrapStock(g,sheetWidth[kind]);
    return this.add(g,color,kind);
  }

  pipe(points, radius, color, kind = 'metal', radialSegments = 8, steps = points.length * 3) {
    const path = new THREE.CatmullRomCurve3(points.map(vec));
    const g = new THREE.TubeGeometry(path, steps, radius, radialSegments);
    return this.add(wrapStock(g,sheetWidth[kind]),color,kind);
  }

  bolt(x, y, z, radius, color, nx = 0, ny = 0, nz = 1) {
    const axis = new THREE.Vector3(nx,ny,nz).normalize();
    return this.rod([x,y,z], axis.multiplyScalar(radius * 0.74).add(new THREE.Vector3(x,y,z)), radius, color, 'metal', 6);
  }

  finish() {
    for (const [kind, parts] of this.batches) {
      // Local glyphs follow all geometry with fixed vertex order. One
      // material and one draw serve both portions of the buffer.
      if (parts.some(p=>p.geometry.userData.localGlyph))
        parts.sort((a,b) => Number(!!a.geometry.userData.localGlyph)-Number(!!b.geometry.userData.localGlyph));
      const pending = this.level.pendingDetails;
      const mesh = new THREE.Mesh(pending ? undefined : combineDetail(parts, kind), detailMaterial(this.level, kind));
      mesh.name = mesh.material.name = 'detail-' + kind;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = kind !== 'light';
      if (pending) pending.push({mesh, parts, kind});
      else {
        prepareStaticBatch(mesh, parts, {lod:true});
        markDetailBatch(mesh, kind, this.level.mapId);
      }
      this.level.group.add(mesh);
    }
    this.batches.clear();
  }
}

export function markDetailBatch(mesh, kind, mapId) {
  if (mapId !== 'tideway' || mesh.material.userData.windMargin) return;
  // Wires must retain their original blend order. Cull only groups
  // outside the widened projection, never individual triangles.
  if (kind === 'wire') mesh.userData.clusterRun = [0,mesh.geometry.index.count];
  else if (mesh.userData.drawRuns) mesh.userData.rigidDetail = true;
}
