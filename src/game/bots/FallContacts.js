import { Box3, Matrix4, Plane, Quaternion, Triangle, Vector3 } from 'three';
import { ShapeType } from '@dimforge/rapier3d-compat';
import { G } from '../../core/Physics.js';

const REST = 0.003;
const local = new Vector3(), closest = new Vector3(), normal = new Vector3();

function snapshotBox(center, rotation, shape) {
  const half = new Vector3().copy(shape.halfExtents);
  const bounds = new Box3(half.clone().negate(), half.clone());
  // Rapier translations are plain vectors. Matrix4.setPosition expects
  // either a THREE.Vector3 or three numbers.
  bounds.applyMatrix4(new Matrix4().makeRotationFromQuaternion(rotation).setPosition(center.x, center.y, center.z));
  return { bounds, center, half, rotation, inverse: rotation.clone().invert() };
}

function snapshotRamp(center, rotation, shape) {
  // Level stairs and yard inclines are convex slabs. Retain the underside and side
  // faces so the same snapshot works on the ramp and in the passage below it.
  const bounds = new Box3(), vertices = [], faces = [];
  for (let i = 0; i < shape.vertices.length; i += 3) {
    const v = new Vector3().fromArray(shape.vertices, i).applyQuaternion(rotation).add(center);
    vertices.push(v);
    bounds.expandByPoint(v);
  }
  const indices = shape.indices;
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = new Triangle(vertices[indices[i]], vertices[indices[i + 1]], vertices[indices[i + 2]]);
    const plane = triangle.getPlane(new Plane());
    if (plane.normal.lengthSq() > 0) faces.push({ triangle, plane });
  }
  return { bounds, faces };
}

// Return signed distance and write the outward contact direction to normal.
function boxDistance(box, pos) {
  const h = box.half;
  local.subVectors(pos, box.center).applyQuaternion(box.inverse);
  const x = Math.abs(local.x) - h.x, y = Math.abs(local.y) - h.y, z = Math.abs(local.z) - h.z;
  const distance = Math.max(x, y, z);
  if (distance <= 0) {
    // A constraint can move a centre inside a solid. Exit by its nearest face.
    if (distance === y) normal.set(0, local.y < 0 ? -1 : 1, 0);
    else if (distance === x) normal.set(local.x < 0 ? -1 : 1, 0, 0);
    else normal.set(0, 0, local.z < 0 ? -1 : 1);
    normal.applyQuaternion(box.rotation);
    return distance;
  }
  normal.set(
    Math.max(0, x) * Math.sign(local.x),
    Math.max(0, y) * Math.sign(local.y),
    Math.max(0, z) * Math.sign(local.z),
  );
  const length = normal.length();
  normal.multiplyScalar(1 / length).applyQuaternion(box.rotation);
  return length;
}

function rampDistance(ramp, pos, reach) {
  // Reject using face planes first. Inside the mesh, the nearest plane is
  // the shortest exit, even when the particle has crossed the surface.
  let distance = -Infinity;
  for (let i = 0; i < ramp.faces.length; i++) {
    const plane = ramp.faces[i].plane;
    const d = plane.distanceToPoint(pos);
    if (d > reach) return Infinity;
    if (d > distance) {
      distance = d;
      normal.copy(plane.normal);
    }
  }
  if (distance === -Infinity) return Infinity;
  // Keep the face normal for points on the surface instead of normalizing zero.
  if (distance < 1e-8) return distance;

  // Outside, use one closest point for the entire mesh. Resolving the two
  // triangles independently would snag a sliding limb on their shared diagonal.
  let best = Infinity;
  for (let i = 0; i < ramp.faces.length; i++) {
    const face = ramp.faces[i];
    if (face.plane.distanceToPoint(pos) < 0) continue;
    face.triangle.closestPointToPoint(pos, closest);
    const d2 = closest.distanceToSquared(pos);
    if (d2 < best) {
      best = d2;
      normal.subVectors(pos, closest);
    }
  }
  const length = Math.sqrt(best);
  normal.multiplyScalar(1 / length);
  return length;
}

function closeEnough({min, max}, p, r) {
  return p.y >= min.y-r && p.y <= max.y+r && p.x >= min.x-r && p.x <= max.x+r && p.z >= min.z-r && p.z <= max.z+r;
}

function railDistance(rail, pos, reach) {
  // A rolled corner is a short chain of capsules. Push from its closest
  // axis exactly once, even where two spans meet on the inside of a bend.
  let best = Infinity;
  for (const s of rail.segments) {
    const x = pos.x-s.a.x, y = pos.y-s.a.y, z = pos.z-s.a.z;
    const d = s.axis;
    const t = Math.max(0,Math.min(1,(x*d.x+y*d.y+z*d.z)*s.scale));
    const dx = x-t*d.x, dy = y-t*d.y, dz = z-t*d.z;
    const distance = dx*dx+dy*dy+dz*dz;
    if (distance < best) {
      best = distance;
      if (best > 1e-16) normal.set(dx,dy,dz);
      else {
        // Pick a deterministic perpendicular for a point on the axis.
        normal.set(0,1,0);
        if (d.y*d.y*s.scale > .99) normal.set(1,0,0);
        normal.addScaledVector(d,-normal.dot(d)*s.scale);
      }
    }
  }
  const span = reach + rail.radius;
  if (best > span*span) return Infinity;
  normal.normalize();
  return Math.sqrt(best) - rail.radius;
}

/** Take one read-only snapshot per fall. Solver iterations never call Rapier. */
export class FallContacts {
  constructor(physics, origin) {
    this.solids = [];
    this.rails = [];
    const world = physics?.world;
    if (!world?.collidersWithAabbIntersectingAabb) {
      this.floor = origin.y;
      return;
    }
    const center = new Vector3(origin.x, origin.y - 3.5, origin.z);
    const half = new Vector3(4, 6.5, 4);
    world.collidersWithAabbIntersectingAabb(center, half, c => {
      if (!(c.collisionGroups() >>> 16 & G.WORLD) || c.isSensor() || !c.isEnabled()) return true;
      const body = c.parent();
      if (body && !body.isFixed()) return true;
      // The triangles of separate rails do not bound one convex
      // solid. Reuse their short spans and leave shot geometry intact.
      const rails = physics.dataOf?.(c)?.fallRails;
      if (rails) {
        for (const group of rails) {
          const { min, max } = group.bounds;
          if (max.x >= center.x - half.x && min.x <= center.x + half.x &&
              max.z >= center.z - half.z && min.z <= center.z + half.z &&
              max.y >= center.y - half.y && min.y <= center.y + half.y) this.rails.push(group);
        }
        return true;
      }
      const shape = c.shape;
      const hull = shape.type === ShapeType.ConvexPolyhedron;
      if (shape.type !== ShapeType.Cuboid && shape.type !== ShapeType.TriMesh && !hull) return true;
      const p = c.translation(), q = new Quaternion().copy(c.rotation()).normalize();
      // The input point cloud has no indices. Query the constructed
      // hull for its reduced vertex list and matching face indices.
      const geometry = hull ? { vertices: c.vertices(), indices: c.indices() } : shape;
      this.solids.push(shape.type === ShapeType.Cuboid ? snapshotBox(p, q, shape) : snapshotRamp(p, q, geometry));
      return true;
    });
  }

  /** Depenetrate a world-space sphere, returning whether it has support for friction. */
  resolve(pos, radius) {
    if (this.floor !== undefined) {
      pos.y = Math.max(pos.y, this.floor + radius);
      return pos.y <= this.floor + radius + REST;
    }
    let supported = false;
    const reach = radius + REST;
    for (let i = 0; i < this.solids.length; i++) {
      const solid = this.solids[i];
      if (!closeEnough(solid.bounds, pos, reach)) continue;
      const d = solid.faces ? rampDistance(solid, pos, reach) : boxDistance(solid, pos);
      if (d > reach) continue;
      if (d < radius) pos.addScaledVector(normal, radius - d);
      if (normal.y > 0.5) supported = true;
    }
    // First keep the body clear of the main stair and guard, then
    // resolve projecting grips. A nearby batch can span an entire deck.
    for (let i = 0; i < this.rails.length; i++) {
      const group = this.rails[i];
      if (!closeEnough(group.bounds, pos, reach)) continue;
      for (const rail of group.rails) {
        if (!closeEnough(rail.bounds, pos, reach)) continue;
        const d = railDistance(rail, pos, reach);
        if (d > reach) continue;
        if (d < radius) pos.addScaledVector(normal, radius - d);
        if (normal.y > 0.5) supported = true;
      }
    }
    return supported;
  }
}
