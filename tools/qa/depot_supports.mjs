// Run with node tools/qa/depot_supports.mjs. Look for isolated assemblies
// before batching. A connected component may still intersect another object,
// touch it by a single vertex, or be supported by the wrong side of a wall.
// Inspect the actual load paths and bearings separately.
import assert from 'node:assert/strict';
import { Box3, Matrix4, Ray, Triangle, Vector3 } from 'three';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { Level } from '../../src/world/Level.js';
import { loadDepot } from './depot_fixture.mjs';

const parts = [];
function capture(geometry, material) {
  const position = geometry.attributes.position;
  if (!position?.count || material === 'decal' || material === 'blob') return;
  const box = new Box3().setFromBufferAttribute(position);
  // The source geometry can be altered or disposed by a subsequent batch.
  parts.push({ box, material, id: parts.length, geometry: geometry.clone() });
}
const push = Level.prototype._push, add = DetailLayer.prototype.add;
Level.prototype._push = function(m, g, ...args) {
  if (!m.transparent) capture(g, m.name);
  return push.call(this, m, g, ...args);
};
DetailLayer.prototype.add = function(g, c, m, ...args) {
  capture(g, 'detail-' + (m || 'paint'));
  return add.call(this, g, c, m, ...args);
};
try {
  const { level, physics } = await loadDepot();
  physics.world.free();
  const transform = new Matrix4();
  for (const m of level.propBatches) {
    for (let i = 0; i < m.instanceCount; i++) {
      m.getMatrixAt(i, transform);
      capture(m.geometry.clone().applyMatrix4(transform), m.name);
    }
  }
} finally {
  Level.prototype._push = push;
  DetailLayer.prototype.add = add;
}

const gap = .006;
const near = (a,b) => a.min.x <= b.max.x + gap && b.min.x <= a.max.x + gap &&
  a.min.y <= b.max.y + gap && b.min.y <= a.max.y + gap &&
  a.min.z <= b.max.z + gap && b.min.z <= a.max.z + gap;
function faces(g) {
  const { index, attributes: { position } } = g;
  const points = Array.from({length: position.count}, (_,n) => new Vector3().fromBufferAttribute(position,n));
  const at = i => points[index ? index.getX(i) : i];
  const result = [];
  for (let i = 0; i < (index?.count ?? position.count); i+=3) {
    const p = [at(i), at(i+1), at(i+2)];
    const triangle = new Triangle(...p);
    if (triangle.getArea() > 1e-13) result.push({ p, triangle, box: new Box3().setFromPoints(p) });
  }
  return result;
}
const ray = new Ray(), hit = new Vector3();
// A vertex within tolerance of the opposite face or a segment which
// pierces it. Skew edges within tolerance may need visual confirmation.
function touches(a,b) {
  for (let i = 0; i < 3; i++) {
    const p = a.p[i], q = a.p[(i+1)%3];
    if (b.triangle.closestPointToPoint(p,hit).distanceToSquared(p) < gap*gap) return true;
    ray.origin.copy(p);
    ray.direction.subVectors(q,p).normalize();
    if (ray.intersectTriangle(...b.p, false, hit) && hit.distanceToSquared(p) <= p.distanceToSquared(q)+1e-12) return true;
  }
  return false;
}
function connects(p,q) {
  p.faces ??= faces(p.geometry);
  q.faces ??= faces(q.geometry);
  if (p.faces.length > q.faces.length) [p,q] = [q,p];
  let candidates;
  for (const a of p.faces) {
    if (!near(a.box,q.box)) continue;
    candidates ??= q.faces.filter(b => near(b.box,p.box));
    for (const b of candidates) {
      if (near(a.box,b.box) && (touches(a,b) || touches(b,a))) return true;
    }
  }
  return false;
}

// Sweep along the x axis. Once parts are connected, skip narrow phase
// between them. This keeps the test practical for the loaded warehouse.
const parent = parts.map(p => p.id);
const root = i => parent[i] === i ? i : (parent[i] = root(parent[i]));
const active = [];
for (const p of parts.sort((a,b) => a.box.min.x - b.box.min.x)) {
  for (let j = active.length-1; j >= 0; j--) {
    const q = active[j];
    if (p.box.min.x > q.box.max.x + gap) {
      active[j] = active[active.length-1];
      active.pop();
      q.faces = null;
      continue;
    }
    if (!near(p.box,q.box) || root(p.id) === root(q.id)) continue;
    if (connects(p,q)) parent[root(q.id)] = root(p.id);
  }
  active.push(p);
}
const groups = new Map();
for (const p of parts) {
  const id = root(p.id);
  if (!groups.has(id)) groups.set(id, []);
  groups.get(id).push(p);
}
const [main, ...others] = [...groups.values()].sort((a,b) => b.length-a.length);
const detached = others.filter(group => !group.every(({ material, box }) =>
  material === 'detail-paint' && box.max.y < .04 && box.max.y - box.min.y < .011));
console.log(parts.length, 'parts,', main.length, 'in the main assembly,',
  others.length - detached.length, 'floor paint groups');
assert.deepEqual(detached.map(group => group.map(p => [p.material, ...p.box.getCenter(new Vector3()).toArray()])), []);
