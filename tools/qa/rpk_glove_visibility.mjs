// CPU replay of a first-person glove against the opaque model. Optional diagnostic.
// node tools/qa/rpk_glove_visibility.mjs --frame 214 --check
// node tools/qa/rpk_glove_visibility.mjs --hz 30 --frame 124 --wide --optic holo
// --frame counts completed animation ticks. --check fails on any visible
// boundary pixel. Omit it to inspect all counts without requiring zero.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { BackSide, FrontSide, Matrix4, Ray, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { ATTACHMENTS, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

// Perspective projection preserves straight segments. Find the non-coplanar
// intersection by testing each projected triangle's edges against the other.
// Ignore tangencies and shared points. Screen x/y are pixels and z is NDC.
const ray = new Ray(), hit = new Vector3(), start = new Vector3(), end = new Vector3();
function edge(a, b, face, count) {
  ray.origin.copy(a);
  ray.direction.subVectors(b, a);
  const length = ray.direction.length();
  if (!length) return count;
  ray.direction.divideScalar(length);
  if (!ray.intersectTriangle(face.a, face.b, face.c, false, hit) || hit.distanceTo(a) > length + 1e-7) return count;
  if (count && start.distanceToSquared(hit) < 1e-12) return count;
  (count ? end : start).copy(hit);
  return count + 1;
}
function edges({ a, b, c }, face, count) {
  count = edge(a, b, face, count);
  count = edge(b, c, face, count);
  return count >= 2 ? count : edge(c, a, face, count);
}

function visibleCuts(rig, camera, width, height) {
  const { mesh } = rig.fp;
  camera.updateMatrixWorld(true);
  mesh.skeleton.update();
  // Share the same 8 px tiles for finding overlapping triangle bounds and
  // for depth testing each point on the shared edge against both meshes.
  const columns = Math.ceil(width / 8), tiles = [], glove = [], pixels = new Set();
  let modelFaces = 0;
  function add(a, b, c, side, prop, isGlove) {
    const determinant = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    // The pixel y axis is down.
    if (!determinant || (side === FrontSide && determinant > 0) || (side === BackSide && determinant < 0)) return;
    const x0 = Math.max(0, Math.min(a.x, b.x, c.x)), x1 = Math.min(width - 1e-6, Math.max(a.x, b.x, c.x));
    const y0 = Math.max(0, Math.min(a.y, b.y, c.y)), y1 = Math.min(height - 1e-6, Math.max(a.y, b.y, c.y));
    if (x0 > x1 || y0 > y1) return;
    const face = { a, b, c, determinant, prop, x0, y0, x1, y1,
      z0: Math.min(a.z, b.z, c.z), z1: Math.max(a.z, b.z, c.z), last: null };
    if (prop) modelFaces++;
    if (isGlove) glove.push(face);
    for (let y = y0 >> 3; y <= y1 >> 3; y++) for (let x = x0 >> 3; x <= x1 >> 3; x++) {
      (tiles[y * columns + x] ??= []).push(face);
    }
  }
  function project(p) {
    p.applyMatrix4(camera.projectionMatrix);
    return p.set((p.x + 1) * width / 2, (1 - p.y) * height / 2, p.z);
  }
  function draw(node) {
    if (!node.isMesh || !node.material.visible || node.material.transparent) return;
    const prop = node !== mesh, { index, attributes } = node.geometry;
    const modelView = new Matrix4().multiplyMatrices(camera.matrixWorldInverse, node.matrixWorld);
    const points = [], left = [], mirrored = modelView.determinant() < 0;
    const vertex = i => node.getVertexPosition(i, new Vector3()).applyMatrix4(modelView);
    for (let i = 0; i < attributes.position.count; i++) {
      const p = vertex(i);
      points.push(p.z <= -camera.near ? project(p) : null);
      // The shipped arms store the bone with the largest skin weight first.
      if (!prop) left.push(/^(Hand|Bone)_L/.test(mesh.skeleton.bones[attributes.skinIndex.getX(i)].name));
    }
    const at = i => index ? index.getX(i) : i;
    for (let t = 0; t < (index?.count ?? points.length); t += 3) {
      const i = at(t), j = at(t + (mirrored ? 2 : 1)), k = at(t + (mirrored ? 1 : 2));
      const a = points[i], b = points[j], c = points[k], hand = !prop && (left[i] || left[j] || left[k]);
      if (a && b && c) add(a, b, c, node.material.side, prop, hand);
      else if (a || b || c) {
        // An occluder can cross the near plane. Clip it before projection.
        const polygon = [];
        let prev = k;
        for (const curr of [i, j, k]) {
          if (!!points[prev] !== !!points[curr]) {
            const p = vertex(prev), q = vertex(curr);
            polygon.push(project(p.lerp(q, (-camera.near - p.z) / (q.z - p.z))));
          }
          if (points[curr]) polygon.push(points[curr]);
          prev = curr;
        }
        for (let n = 2; n < polygon.length; n++) add(polygon[0], polygon[n - 1], polygon[n], node.material.side, prop, hand);
      }
    }
  }
  draw(mesh);
  rig.gun.traverseVisible(draw);
  assert(modelFaces > 0, 'missing projected model');
  // WebGL depth interpolates linearly in screen space after projection.
  function exposed({ x, y, z }) {
    if (x < 0 || y < 0 || x >= width || y >= height || Math.abs(z) > 1) return false;
    for (const { a, b, c, determinant } of tiles[(y >> 3) * columns + (x >> 3)] ?? []) {
      const dx = x - c.x, dy = y - c.y;
      const u = ((b.y - c.y) * dx + (c.x - b.x) * dy) / determinant;
      const v = ((c.y - a.y) * dx + (a.x - c.x) * dy) / determinant;
      if (u < 0 || v < 0 || u + v > 1) continue;
      if (a.z * u + b.z * v + c.z * (1 - u - v) < z - 1e-7) return false;
    }
    return true;
  }
  let cuts = 0;
  const sample = new Vector3();
  for (const g of glove) {
    for (let y = g.y0 >> 3; y <= g.y1 >> 3; y++) for (let x = g.x0 >> 3; x <= g.x1 >> 3; x++) {
      for (const p of tiles[y * columns + x]) {
        if (!p.prop || p.last === g) continue;
        p.last = g;
        if (p.z0 > g.z1 || p.z1 < g.z0 || p.x0 > g.x1 || p.x1 < g.x0 || p.y0 > g.y1 || p.y1 < g.y0) continue;
        const n = edges(g, p, 0);
        if (n < 2 && edges(p, g, n) < 2) continue;
        cuts++;
        const steps = Math.ceil(5 * start.distanceTo(end)); // sample every 0.2 px or less
        for (let i = 0; i <= steps; i++) {
          sample.lerpVectors(start, end, i / steps);
          if (exposed(sample)) pixels.add(Math.floor(sample.y) * width + Math.floor(sample.x));
        }
      }
    }
  }
  return { faces: glove.length, cuts, pixels: pixels.size };
}

const { values } = parseArgs({ options: {
  hz: { type: 'string', default: '60' }, frame: { type: 'string' },
  optic: { type: 'string', default: WEAPONS.rpk.defaults.optic },
  wide: { type: 'boolean' }, check: { type: 'boolean' },
} });
const hz = Number(values.hz), optic = values.optic;
assert(Number.isInteger(hz) && hz >= 30 && hz <= 240, 'expected 30–240 Hz');
assert(WEAPONS.rpk.attachments.includes(optic) && ATTACHMENTS[optic].slot === 'optic', 'unsupported optic');
const { g, equip, move, tap } = await inputFixture(['rpk', 'p226']);
const view = g.viewmodel, camera = view.viewCam;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const models = new GunModels({});
for (const [key, mesh] of Object.entries(view.models.src)) models._prepGun(key, mesh);
const width = values.wide ? 1428 : 1088, height = 612;
g.settings.viewmodelFov = values.wide ? 70 : 52;
camera.aspect = width / height;
camera.updateProjectionMatrix();
function tick(n) { for (let i = 0; i < n; i++) g.update(1 / hz); }
for (const laser of [undefined, 'laser']) {
  g.inventory[0].setLoadout({ ...g.inventory[0].loadout, optic, laser });
  g.fpcam.resetForSpawn();
  const w = equip(), rig = view.rig;
  tick(hz);
  w.ammo = 0;
  assert(w.reload());
  const frame = Number(values.frame ?? Math.floor(0.745 * hz * w.stateDur));
  assert(Number.isInteger(frame) && frame > 0 && frame < hz * w.stateDur, 'frame outside animation');
  tick(frame);
  assert(view.reloading && rig.weapon.loadout.laser === laser && rig.weapon.loadout.optic === optic);
  const yaw = g.player.yaw;
  tap('Digit2');
  const counts = [];
  for (let i = 0; i < Math.ceil(hz * 0.17); i++) {
    if (i === Math.round(0.05 * hz)) tap('Digit1');
    move(1);
    tick(1);
    if (i === 0) assert(view.holstering, 'slot change did not start');
    assert.equal(g.slot, 0);
    counts.push(visibleCuts(rig, camera, width, height));
  }
  assert(counts.some(t => t.faces > 0), 'no visible glove faces in replay');
  assert.notEqual(g.player.yaw, yaw);
  assert(w.state === 'idle' && !view.holstering && !view.reloading, 'failed to return');
  // Count distinct pixels touched by a visible intersection line, not the
  // area of the triangles or the number of buried vertices.
  const visible = counts.map(t => t.pixels);
  console.log([optic, laser].filter(Boolean).join('/'), hz + ' Hz, frame', frame, width + '×' + height,
    'ticks with intersecting faces', counts.filter(t => t.cuts).length, 'visible boundary pixels by tick', visible.join(' '));
  if (values.check && visible.some(Boolean)) process.exitCode = 1;
}
