import * as THREE from 'three';
import { FP_K } from './FPRig.js';

/**
 * Detachable magazines in their wells (first-person rigs and bot props). Measured on the shipped meshes by
 * tools/qa/mag_fit.test.mjs, in true-size millimetres (the rigs are FP_K x true size, drawn gunScale x larger).
 *
 * MAG_WELL[model]:
 *  depth: length of the seated magazine inside the well, from its top down to the well's lower lip (mm). The
 *         magazine runs straight along the well axis over this length on the way out and in, and extended
 *         magazines are lengthened below it, so the part inside the well keeps its section.
 *  fit:   seat correction applied once to the authored magazine (and spare): off [x right, y up, z back] mm,
 *         rot [pitch, yaw, roll] deg about the magazine's pivot (its top), scale [x, z] of its section.
 *  tilt:  the well axis by hand (deg, bottom forward), where the magazine's section centres don't give it (VSS);
 *         otherwise the line through them over the lower part of the well.
 *  rock:  rock-in magazines (AK / RPK): the front hook ([y, z] mm from the pivot) the magazine turns about
 *         and the angle (deg) it turns through before it comes free of the hook.
 * The M4 stays as authored (0.5 mm aft, inside the tolerance): the fitted support glove holds it there at the seat.
 */
export const MAG_WELL = {
  m4a1: { depth: 66 },
  ak47: { depth: 31, fit: { off: [-0.35, 0, 0] }, rock: { hook: [0, -32], angle: 14 } },
  scarl: { depth: 67 },
  mp5a5: { depth: 57, tilt: 3, fit: { off: [0, 0, -1.19], rot: [-0.16, 0, 0], scale: [0.98, 0.924] } },
  vss: { depth: 19, tilt: 17, fit: { off: [-0.8, -1, 1.5], rot: [7, 0, 0], scale: [1.02, 1] } },
  awm: { depth: 48, fit: { off: [0, 0, 1.7], scale: [1.052, 1.129] } },
  p226: { depth: 4 },
  m1911: { depth: 106, fit: { off: [0.08, 0, -0.29], scale: [0.975, 1] } },
};

const MM = FP_K / 1000; // true mm -> rig (K-space) units
const DEG = Math.PI / 180;
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

/** Root-space offset / rotation / section scale for a magazine node (its parent may carry a uniform scale). */
export function applyMagFit(mag, root, fit) {
  if (!fit) return;
  root.updateMatrixWorld(true);
  const toParent = _m.copy(mag.parent.matrixWorld).invert().multiply(root.matrixWorld);
  if (fit.rot) mag.quaternion.premultiply(_q.setFromEuler(_e.set(fit.rot[0] * DEG, fit.rot[1] * DEG, fit.rot[2] * DEG, 'YXZ')));
  if (fit.off) {
    const o = _v.fromArray(fit.off).multiplyScalar(MM), zero = new THREE.Vector3().applyMatrix4(toParent);
    mag.position.add(o.applyMatrix4(toParent).sub(zero));
  }
  if (fit.scale) { mag.scale.x *= fit.scale[0]; mag.scale.z *= fit.scale[1]; }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _h = new THREE.Vector3();
const _q2 = new THREE.Quaternion(), _m2 = new THREE.Matrix4();

function forEachVertex(mag, frame, fn) {
  mag.traverseVisible((o) => {
    if (!o.isMesh) return;
    _m2.multiplyMatrices(frame, o.matrixWorld);
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) fn(_a.fromBufferAttribute(p, i).applyMatrix4(_m2));
  });
}

/** Centre (x, z) of the magazine's section by the plane y (frame space): the bounds of its triangles' crossings. */
function bandCentre(mag, frame, y) {
  const b = sectionBounds(mag, frame, y);
  return b && new THREE.Vector3((b.x0 + b.x1) / 2, y, (b.z0 + b.z1) / 2);
}

function sectionBounds(mag, frame, y) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const t = [_a, _b, _n], add = (p, q) => {
    if ((p.y < y) === (q.y < y) || p.y === q.y) return;
    const k = (y - p.y) / (q.y - p.y), x = p.x + (q.x - p.x) * k, z = p.z + (q.z - p.z) * k;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  };
  mag.traverseVisible((o) => {
    if (!o.isMesh) return;
    _m2.multiplyMatrices(frame, o.matrixWorld);
    const { index, attributes: { position } } = o.geometry, n = index ? index.count : position.count;
    for (let i = 0; i < n; i += 3) {
      for (let j = 0; j < 3; j++) t[j].fromBufferAttribute(position, index ? index.getX(i + j) : i + j).applyMatrix4(_m2);
      add(t[0], t[1]); add(t[1], t[2]); add(t[2], t[0]);
    }
  });
  return x0 === Infinity ? null : { x0, x1, z0, z1 };
}

/**
 * The well a seated magazine runs along, in `frame` space (the WeaponRoot, or a bot's gun): its pivot, the unit
 * axis pointing down out of the well (the line through the magazine's section centres inside the well) and the
 * engagement: how far the pivot travels along it before the magazine's top clears the lip. Call with the
 * magazine at home.
 */
export function wellOf(mag, frame, spec, scale = 1) {
  mag.updateWorldMatrix(true, true);
  let top = -Infinity;
  forEachVertex(mag, frame, (v) => { top = Math.max(top, v.y); });
  const pivot = new THREE.Vector3().setFromMatrixPosition(mag.matrixWorld).applyMatrix4(frame);
  const depth = spec.depth * MM * scale;
  const axis = new THREE.Vector3(0, -1, 0);
  if (spec.tilt !== undefined) {
    // Set by hand where the magazine's top is shaped differently from its body (VSS): bottom forward, degrees.
    axis.set(0, -Math.cos(spec.tilt * DEG), -Math.sin(spec.tilt * DEG));
  } else if (depth > 0.02 * scale) {
    // The line through its section centres in the lower part of the well (the feed lips above can differ).
    const c1 = bandCentre(mag, frame, top - depth * 0.4), c2 = bandCentre(mag, frame, top - depth * 0.95);
    if (c1 && c2) axis.subVectors(c2, c1).normalize();
  }
  const margin = 0.012 * scale, band = 0.06 * scale;
  // Half the magazine's section in the well (for guardWell).
  const sb = sectionBounds(mag, frame, top - Math.max(depth, 0.01 * scale) * 0.5);
  const half = sb ? { x: (sb.x1 - sb.x0) / 2, z: (sb.z1 - sb.z0) / 2 } : { x: 0.02 * scale, z: 0.04 * scale };
  const out = { pivot, axis, depth, band, reach: depth + margin, rock: null, half, wall: 0.012 * scale };
  if (spec.rock) {
    // Front hook in the frame, relative to the pivot; the magazine turns about the frame's x axis (bottom forward).
    const hook = new THREE.Vector3(0, spec.rock.hook[0], spec.rock.hook[1]).multiplyScalar(MM * scale);
    const angle = spec.rock.angle * DEG;
    const r = hook.length(), s1 = 2 * r * Math.sin(angle / 2);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle);
    const d1 = hook.clone().sub(hook.clone().applyQuaternion(turn)); // pivot displacement after the turn
    const a2 = axis.clone().applyQuaternion(turn); // then straight off the hook along the turned magazine
    // Off the hook once the hook has dropped below the lip.
    const t = (depth + margin) / Math.max(0.2, -a2.y);
    out.rock = { hook, angle, r, s1, d1, a2, turn };
    out.reach = d1.clone().addScaledVector(a2, t).length();
  }
  return out;
}

/**
 * Constrain an animated magazine delta to its well. `p` (pivot displacement, frame units) and `q` (rotation,
 * frame axes) come from the reload animation; inside the well they are replaced by the travel along the well
 * (keeping the distance from home, so the animation's timing marks stay put), and the animation's own path is
 * blended back in over `band` once the top is clear of the lip.
 */
export function followWell(well, p, q) {
  const s = p.length();
  if (s <= 1e-7) { q.identity(); return; }
  const free = Math.min(1, Math.max(0, (s - well.reach) / well.band)), w = free * free * (3 - 2 * free);
  if (w >= 1) return;
  const R = well.rock;
  if (R && s <= R.s1) {
    // Turn about the front hook.
    const angle = 2 * Math.asin(Math.min(1, s / (2 * R.r)));
    _q2.setFromAxisAngle(_n.set(1, 0, 0), angle);
    _a.copy(R.hook).sub(_h.copy(R.hook).applyQuaternion(_q2));
  } else if (R) {
    // Then straight off the hook: |d1 + a2 t| = s.
    const b = R.d1.dot(R.a2), t = -b + Math.sqrt(Math.max(0, b * b - R.d1.lengthSq() + s * s));
    _a.copy(R.d1).addScaledVector(R.a2, t);
    _q2.copy(R.turn);
  } else {
    _a.copy(well.axis).multiplyScalar(s);
    _q2.identity();
  }
  p.lerp(_a, 1 - w);
  q.slerp(_q2, 1 - w).normalize();
  if (w === 0) { p.copy(_a); q.copy(_q2); }
}

/**
 * Keep a magazine that is beside the well with its top above the lip (the vertical-grip return arc lifts it there)
 * clear of the receiver round the well: it is pushed out sideways until the two sections no longer overlap, by the
 * full amount once its top is a wall's thickness above the lip and not at all while its top is below the lip (so
 * there is no step as it lines up and goes in). On the axis it is left to followWell.
 * `d`: pivot displacement from home (frame units).
 */
export function guardWell(well, d) {
  const along = d.dot(well.axis), rise = (well.depth - along) / well.wall; // top above the lip, in walls
  if (rise <= 0) return d;
  const lat = _h.copy(d).addScaledVector(well.axis, -along), l = lat.length();
  if (l < 1e-6) return d;
  // Clear once the sections no longer overlap in the direction it is off: 2 x its half extent, plus the wall.
  const r = Math.min(1, rise), clear = (2 * (well.half.x * Math.abs(lat.x) + well.half.z * Math.abs(lat.z)) / l + well.wall) * r * r * (3 - 2 * r);
  const on = Math.min(1, l / (0.004 * (well.band / 0.06)));
  if (l < clear) d.addScaledVector(lat, ((clear - l) * on * on * (3 - 2 * on)) / l);
  return d;
}

/**
 * Extended magazine: lengthen the magazine below the well (from `depth` + 3 mm under its top) along its own line
 * there, by `extra` of its length, so the part in the well keeps its section. Each visible mesh is replaced by a
 * stretched copy beside it (the original is hidden). Returns the new geometries (owned by the caller).
 */
export function extendMagazine(mag, root, depthMm, extra = 0.15) {
  mag.updateWorldMatrix(true, true);
  const toNode = _m.copy(mag.matrixWorld).invert().clone();
  let top = -Infinity, bottom = Infinity;
  forEachVertex(mag, toNode, (v) => { top = Math.max(top, v.y); bottom = Math.min(bottom, v.y); });
  if (top === -Infinity) return [];
  // Node units per true mm (the node's world scale is the WeaponRoot's times any parent scale).
  const unit = MM * new THREE.Vector3().setFromMatrixScale(root.matrixWorld).y / new THREE.Vector3().setFromMatrixScale(mag.matrixWorld).y;
  const cut = Math.max(bottom + 0.2 * (top - bottom), top - (depthMm + 3) * unit);
  const c1 = bandCentre(mag, toNode, cut), c2 = bandCentre(mag, toNode, bottom + (top - bottom) * 0.06);
  const dir = c1 && c2 ? c2.clone().sub(c1).normalize() : new THREE.Vector3(0, -1, 0);
  if (dir.y > -0.3) dir.set(0, -1, 0);
  const k = (extra * (top - bottom)) / (cut - bottom); // extra length per unit of length below the cut
  const out = [], meshes = [];
  mag.traverseVisible((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    // A float copy (the rigs' positions / normals are quantized, normalized Int16 / Int8 clamped to [-1, 1]) on a
    // sibling mesh; the authored one stays, hidden, with its shared geometry (as the drum does).
    const src = o.geometry, g = new THREE.BufferGeometry();
    if (src.index) g.setIndex(src.index.clone());
    for (const [name, a] of Object.entries(src.attributes)) {
      const f = new THREE.BufferAttribute(new Float32Array(a.count * a.itemSize), a.itemSize), get = ['getX', 'getY', 'getZ', 'getW'];
      for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) f.array[i * a.itemSize + j] = a[get[j]](i);
      g.setAttribute(name, f);
    }
    for (const { start, count, materialIndex } of src.groups) g.addGroup(start, count, materialIndex);
    const pos = g.attributes.position, nor = g.attributes.normal;
    const toMesh = new THREE.Matrix4().multiplyMatrices(toNode, o.matrixWorld), fromMesh = toMesh.clone().invert();
    // v' = v + dir * k * (cut - v.y) / (-dir.y) below the cut; normals by its inverse transpose.
    const c = k / -dir.y;
    const J = new THREE.Matrix3().set(1, -c * dir.x, 0, 0, 1 - c * dir.y, 0, 0, -c * dir.z, 1);
    const JnodeInvT = J.clone().invert().transpose();
    const toMesh3 = new THREE.Matrix3().setFromMatrix4(toMesh), fromMesh3 = new THREE.Matrix3().setFromMatrix4(fromMesh);
    const N = toMesh3.clone().transpose().multiply(JnodeInvT).multiply(fromMesh3.clone().transpose());
    for (let i = 0; i < pos.count; i++) {
      _a.fromBufferAttribute(pos, i).applyMatrix4(toMesh);
      if (_a.y >= cut) continue;
      _a.addScaledVector(dir, c * (cut - _a.y)).applyMatrix4(fromMesh);
      pos.setXYZ(i, _a.x, _a.y, _a.z);
      if (nor) { _b.fromBufferAttribute(nor, i).applyMatrix3(N).normalize(); nor.setXYZ(i, _b.x, _b.y, _b.z); }
    }
    g.computeBoundingBox(); g.computeBoundingSphere();
    const ext = o.clone(false);
    ext.geometry = g;
    o.parent.add(ext);
    o.visible = false;
    out.push(g);
  }
  return out;
}

/** Section of the magazine's top `mm` (true size) in its node frame: { w, d, x, z } (node units). */
export function topSection(mag, root, mm) {
  mag.updateWorldMatrix(true, true);
  const toNode = _m.copy(mag.matrixWorld).invert().clone();
  const unit = MM * new THREE.Vector3().setFromMatrixScale(root.matrixWorld).y / new THREE.Vector3().setFromMatrixScale(mag.matrixWorld).y;
  let top = -Infinity;
  forEachVertex(mag, toNode, (v) => { top = Math.max(top, v.y); });
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  forEachVertex(mag, toNode, (v) => {
    if (v.y < top - mm * unit) return;
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
  });
  return { w: x1 - x0, d: z1 - z0, x: (x0 + x1) / 2, z: (z0 + z1) / 2, top };
}
