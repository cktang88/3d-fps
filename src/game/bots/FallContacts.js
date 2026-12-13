import { Box3, Matrix4, Plane, Quaternion, Triangle, Vector3 } from 'three';
import { ShapeType } from '@dimforge/rapier3d-compat';
import { G } from '../../core/Physics.js';

const REST = 0.003;
const local = new Vector3(), closest = new Vector3(), normal = new Vector3();

function snapshotBox(center, rotation, shape) {
  const half = new Vector3().copy(shape.halfExtents);
  const bounds = new Box3(half.clone().negate(), half.clone());
  bounds.applyMatrix4(new Matrix4().makeRotationFromQuaternion(rotation).setPosition(center));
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

/** Take one read-only snapshot per fall. Solver iterations never call Rapier. */
export class FallContacts {
  constructor(physics, origin) {
    this.solids = [];
    const world = physics?.world;
    if (!world?.collidersWithAabbIntersectingAabb) {
      this.floor = origin.y;
      return;
    }
    const center = new Vector3(origin.x, origin.y - 3.5, origin.z);
    world.collidersWithAabbIntersectingAabb(center, new Vector3(4, 6.5, 4), c => {
      if (!(c.collisionGroups() >>> 16 & G.WORLD) || c.isSensor() || !c.isEnabled()) return true;
      const body = c.parent();
      if (body && !body.isFixed()) return true;
      const shape = c.shape;
      if (shape.type !== ShapeType.Cuboid && shape.type !== ShapeType.TriMesh) return true;
      const p = c.translation(), q = new Quaternion().copy(c.rotation()).normalize();
      this.solids.push(shape.type === ShapeType.Cuboid ? snapshotBox(p, q, shape) : snapshotRamp(p, q, shape));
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
      const solid = this.solids[i], { min, max } = solid.bounds;
      if (pos.y < min.y - reach || pos.y > max.y + reach ||
          pos.x < min.x - reach || pos.x > max.x + reach ||
          pos.z < min.z - reach || pos.z > max.z + reach) continue;
      const d = solid.faces ? rampDistance(solid, pos, reach) : boxDistance(solid, pos);
      if (d > reach) continue;
      if (d < radius) pos.addScaledVector(normal, radius - d);
      if (normal.y > 0.5) supported = true;
    }
    return supported;
  }
}
