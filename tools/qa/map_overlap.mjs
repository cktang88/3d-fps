// Offline triangle audit. Run with node tools/qa/map_overlap.mjs [map ...].
// --visible tests sightlines, --extended adds doorways, patrols and lower eye
// heights. --check fails on any visible pair. Unfiltered output includes buried faces.
// Clip triangles in a dominant-axis projection. Shared edges have zero area.
import { pathToFileURL } from 'node:url';
import { views } from '../../src/world/MapViews.js';
import { inspection, joins } from './map_inspection.mjs';
import { Ray, Box3, Vector3, Matrix4, FrontSide, DoubleSide, BackSide } from 'three';
import { loadMap } from './depot_fixture.mjs';
import { PracticeGallery, PRACTICE_SPAWN } from '../../src/game/PracticeGallery.js';
import { MOVE } from '../../src/game/Player.js';
import { SHADOW_PROXY_LAYER, STATIC_SHADOW_LAYER } from '../../src/render/Lod.js';
import { MAPS } from '../../src/world/Maps.js';

function cross(a, b, p) {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}
function overlap(first, second) {
  let poly = first;
  const sign = Math.sign(cross(...second));
  for (let i = 0; i < 3; i++) {
    const a = second[i],
      b = second[(i + 1) % 3],
      out = [];
    let prev = poly.at(-1),
      old = cross(a, b, prev) * sign;
    for (const pt of poly) {
      const d = cross(a, b, pt) * sign;
      if ((d < 0) !== (old < 0)) {
        const t = old / (old - d);
        out.push([prev[0] + t * (pt[0] - prev[0]), prev[1] + t * (pt[1] - prev[1])]);
      }
      if (d >= 0) out.push(pt);
      prev = pt;
      old = d;
    }
    if (out.length < 3) return;
    poly = out;
  }
  let twice = 0;
  for (let i = 2; i < poly.length; i++) twice += cross(poly[0], poly[i - 1], poly[i]);
  return { area: Math.abs(twice) / 2, poly };
}

// A small offline BVH makes the probe cost depend on visible surfaces,
// not on the product of candidate count, map triangles and camera count.
function buildTree(triangles) {
  const box = new Box3();
  for (const face of triangles) for (const vertex of face) box.expandByPoint(vertex);
  if (triangles.length <= 12) return { box, triangles };
  // Split by centroid bounds, otherwise the ground plane spanning the
  // map can trap an entire room's worth of tiny triangles in one leaf.
  const centres = new Box3(),
    centrePoint = new Vector3();
  for (const [a, b, c] of triangles)
    centres.expandByPoint(
      centrePoint
        .copy(a)
        .add(b)
        .add(c)
        .multiplyScalar(1 / 3),
    );
  const size = centres.getSize(new Vector3()).toArray();
  const axis = size.indexOf(Math.max(...size));
  const mid = centres.getCenter(new Vector3()).getComponent(axis);
  const left = [],
    right = [];
  for (const tri of triangles) {
    const [a, b, c] = tri;
    const centre = (a.getComponent(axis) + b.getComponent(axis) + c.getComponent(axis)) / 3;
    (centre < mid ? left : right).push(tri);
  }
  if (!left.length || !right.length) return { box, triangles };
  return { box, left: buildTree(left), right: buildTree(right) };
}

const ray = new Ray(),
  hit = new Vector3();
function hidden(node, distance) {
  if (!ray.intersectBox(node.box, hit)) return false;
  if (!node.box.containsPoint(ray.origin) && hit.distanceToSquared(ray.origin) > distance) return false;
  if (!node.triangles) return hidden(node.left, distance) || hidden(node.right, distance);
  // Cast from the candidate to the eye. Reverse the blocker winding
  // because the game sees the same segment in the other direction.
  for (const [a, b, c] of node.triangles) {
    if (ray.intersectTriangle(c, b, a, true, hit) && hit.distanceToSquared(ray.origin) < distance)
      return true;
  }
  return false;
}

function cameras(level, id, extended) {
  const eyes = new Map();
  for (const [name, x, y, z] of [...(views[id] || []), ...inspection[id]]) {
    // Match the standing clearance correction in map_photo.mjs.
    if (id === 'tideway' && name === 'ferry') {
      eyes.set('ferryStep', new Vector3(-19.55, 1.67, -15));
      continue;
    }
    eyes.set(name, new Vector3(x, y + 1.67, z));
  }
  for (const team of [0, 1, 'ffa']) {
    for (const [index, pad] of level.spawns[team].entries())
      eyes.set('start' + team + '-' + index, pad.pos.clone().add(new Vector3(0, 1.67, 0)));
  }
  if (extended) {
    for (const [name, x, y, z] of joins[id])
      eyes.set('join-' + name, new Vector3(x, y + 1.67, z));
    for (const [i, p] of level.patrolPoints.entries())
      eyes.set('patrol' + i, new Vector3(p.x, p.y + 1.67, p.z));
    for (const [i, d] of level.doors.entries())
      for (const side of [-1, 1])
        eyes.set('door' + i + ':' + side, new Vector3(d.x + side * d.nx, d.y0 + 1.67, d.z + side * d.nz));
    for (const [name, p] of [...eyes]) {
      eyes.set(name + '-low', p.clone().add(new Vector3(0, MOVE.eyeCrouch - MOVE.eyeStand, 0)));
      eyes.set(name + '-prone', p.clone().add(new Vector3(0, MOVE.eyeProne - MOVE.eyeStand, 0)));
    }
  }
  return eyes;
}

// Test a ray from the intersection back towards each eye. Pick the view
// with the largest projected area (in pixels at a 1,000 pixel focal length).
function bestView(tree, eyes, pos, normal, area) {
  let score = 0,
    view;
  for (const [name, eye] of eyes) {
    ray.origin.copy(pos);
    ray.direction.subVectors(eye, pos);
    const length = ray.direction.length();
    if (length < 0.05) continue;
    ray.direction.multiplyScalar(1 / length);
    const pixels = (1e6 * area * normal.dot(ray.direction)) / (length * length);
    if (pixels < 0.5 || pixels <= score) continue;
    ray.at(0.0002, ray.origin);
    if (hidden(tree, (length - 0.0002) ** 2)) continue;
    score = pixels;
    view = name;
  }
  return view ? [view, score.toFixed(1)] : null;
}

export function scan(level, eyes = null, extended = false) {
  const visible = !!eyes;
  const triangles = [];
  const groups = new Map(),
    rows = [];
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    ab = new Vector3(),
    n = new Vector3();
  const names = new Map(Object.entries(level.mats.mats).map(([name, m]) => [m, name]));
  level.group.updateMatrixWorld(true);
  level.group.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    // Shadow pass duplicates do not draw into the camera's depth buffer.
    if (!(mesh.layers.mask & ~((1 << SHADOW_PROXY_LAYER) | (1 << STATIC_SHADOW_LAYER)))) return;
    const mat = mesh.material,
      g = mesh.geometry,
      p = g.attributes.position,
      idx = g.index;
    if (!mat.depthWrite || mat.polygonOffset || mat.transparent || mat.name === 'berry') return;
    const tag = mesh.name || names.get(mat) || mat.name || 'mesh' + mesh.id;
    const matrix = new Matrix4();
    const instances = mesh.isBatchedMesh ? mesh.instanceCount : mesh.isInstancedMesh ? mesh.count : 1;
    for (let k = 0; k < instances; k++) {
      // A far LOD is an alternate draw of the same object.
      let start = 0,
        count = mesh.userData.mainCount ?? (idx || p).count;
      if (mesh.isBatchedMesh) {
        if (!mesh.getVisibleAt(k)) continue;
        ({ start, count } = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(k)));
      }
      if (mesh.isInstancedMesh || mesh.isBatchedMesh) {
        mesh.getMatrixAt(k, matrix);
        matrix.premultiply(mesh.matrixWorld);
      } else matrix.copy(mesh.matrixWorld);
      const at = (v, i) => v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(matrix);
      for (let i = start; i < start + count; i += 3) {
        at(a, i);
        at(b, i + 1);
        at(c, i + 2);
        n.subVectors(b, a).cross(ab.subVectors(c, a));
        if (visible && !mat.alphaTest && !mat.userData.windMargin) {
          if (mat.side !== BackSide) triangles.push([a.clone(), b.clone(), c.clone()]);
          if (mat.side !== FrontSide) triangles.push([c.clone(), b.clone(), a.clone()]);
        }
        if (n.lengthSq() < 4e-8) continue;
        n.normalize();
        const abs = n.toArray().map((x) => Math.abs(Math.round(x * 10000))),
          axis = abs.indexOf(Math.max(...abs));
        const u = (axis + 1) % 3,
          v = (axis + 2) % 3;
        const uv = [a, b, c].map((q) => [q.getComponent(u), q.getComponent(v)]);
        const face = {
          tag,
          uv,
          i: i / 3,
          n: n.clone(),
          d: n.dot(a),
          axis,
          u,
          v,
          x0: Math.min(...uv.map((q) => q[0])),
          x1: Math.max(...uv.map((q) => q[0])),
          y0: Math.min(...uv.map((q) => q[1])),
          y1: Math.max(...uv.map((q) => q[1])),
        };
        for (const side of mat.side === DoubleSide ? [1, -1] : [mat.side === BackSide ? -1 : 1]) {
          // Float32 storage can round two translated panels on the same
          // plane to different offsets. Group by direction, then compare
          // the plane equations over the actual intersection below.
          const key = [axis, ...n.toArray().map((x) => Math.round(x * side * 1000))].join('/');
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(side === 1 ? face : { ...face, n: n.clone().negate(), d: -face.d });
        }
      }
    }
  });
  const tree = visible ? buildTree(triangles) : null;
  for (const group of groups.values()) {
    group.sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < group.length; i++) {
      const f = group[i];
      for (let j = i + 1; j < group.length && group[j].x0 < f.x1 - 1e-6; j++) {
        const t = group[j];
        if (t.y1 <= f.y0 + 1e-6 || t.y0 >= f.y1 - 1e-6) continue;
        if (f.n.equals(t.n) && Math.abs(f.d - t.d) > 0.00005) continue;
        const hit = overlap(f.uv, t.uv);
        if (!hit || hit.area < 0.0001) continue;
        const point = new Vector3();
        const component = f.n.getComponent(f.axis);
        if (
          !hit.poly.every(([x, y]) => {
            point.setComponent(f.axis, 0).setComponent(f.u, x).setComponent(f.v, y);
            point.setComponent(f.axis, (f.d - point.dot(f.n)) / component);
            return Math.abs(t.n.dot(point) - t.d) <= 0.00005;
          })
        )
          continue;
        const pos = new Vector3();
        for (const [x, y] of hit.poly) {
          pos.setComponent(f.u, pos.getComponent(f.u) + x / hit.poly.length);
          pos.setComponent(f.v, pos.getComponent(f.v) + y / hit.poly.length);
        }
        pos.setComponent(f.axis, (f.d - pos.dot(f.n)) / component);
        const area = hit.area / Math.abs(component);
        let view = visible ? bestView(tree, eyes, pos, f.n, area) : [];
        // An upright or cap can obscure the centre without masking the
        // edges. Inset the probes to avoid rounding noise at shared edges.
        if (visible && !view && area >= 0.001 && extended) {
          for (const [x, y] of hit.poly) {
            const edge = new Vector3().setComponent(f.u, x).setComponent(f.v, y);
            edge.setComponent(f.axis, (f.d - edge.dot(f.n)) / component);
            view = bestView(tree, eyes, edge.lerp(pos, 0.12), f.n, area);
            if (view) {
              pos.copy(edge);
              break;
            }
          }
        }
        if (view) rows.push([area, f.tag, t.tag, ...pos.toArray(), ...f.n.toArray(), f.i, t.i, ...view]);
      }
    }
  }
  return rows.sort((a, b) => b[0] - a[0]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const extended = process.argv.includes('--extended');
  const check = process.argv.includes('--check');
  const visible = check || process.argv.includes('--visible') || extended;
  const selected = process.argv.slice(2).filter((m) => !['--visible', '--check', '--extended'].includes(m));
  for (const id of selected.length ? selected : Object.keys(MAPS)) {
    const range = id === 'range';
    if (!range && !Object.hasOwn(MAPS, id)) throw Error('Unknown map ' + id);
    const { level, physics, renderer } = await loadMap(range ? 'depot' : id);
    let eyes = null;
    if (range) {
      const gallery = new PracticeGallery(renderer.scene, physics);
      gallery.setActive(true);
      level.group.add(gallery.root);
      if (visible) {
        eyes = new Map();
        const { x, z } = PRACTICE_SPAWN.pos;
        for (const depth of [-3, 0, 5, 9, 14, 15, 23, 45, 51])
          for (const dx of [-3, 0, 3])
            for (const y of [MOVE.eyeStand, MOVE.eyeCrouch, MOVE.eyeProne])
              eyes.set([dx, depth, y].join('/'), new Vector3(x + dx, y + 0.02, z - depth));
      }
    } else if (visible) eyes = cameras(level, id, extended);
    if (visible) console.log(id, eyes.size, 'eye samples');
    const hits = scan(level, eyes, extended);
    console.log(
      id,
      hits.length,
      'pairs. area m² | materials | probe xyz | normal | triangles' +
        (visible ? ' | view | projected px²' : ''),
    );
    for (const [area, m1, m2, ...fields] of hits)
      console.log(area.toFixed(5), m1, m2, ...fields.map((v, i) => (i < 6 ? v.toFixed(4) : v)));
    if (check && hits.length) process.exitCode = 1;
    physics.world.free();
  }
}
