import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { Effects } from '../../src/render/Effects.js';
import { ImpactFaces, ImpactMarks, impactMaterial } from '../../src/render/ImpactMarks.js';
import { drySide, drySideProfile } from '../../src/world/ContainerSkin.js';
import { depotBarrier } from '../../src/world/DepotBarrier.js';
import { Materials } from '../../src/world/Materials.js';
import { Level } from '../../src/world/Level.js';

const v = (x, y, z) => new T.Vector3(x, y, z);
const forward = v(0, 0, -1), front = v(0, 0, 1), up = v(0, 1, 0);
function fixture() {
  const m = {}, surfaceOf = new Map();
  for (const [name, tag] of Object.entries({
    containerRed: 'metal', metalDark: 'metal', woodDark: 'wood', concrete: 'concrete',
    concreteDirty: 'concrete', brick: 'brick', asphalt: 'asphalt', ground: 'dirt', blob: null, blobSoft: null,
  })) {
    m[name] = new T.MeshStandardMaterial({ name });
    if (tag) surfaceOf.set(m[name], tag);
  }
  const level = new Level({ mapId: 'depot', physics: { addStaticBox() {} } }, {
    get: key => m[key], surface: mat => surfaceOf.get(mat), surfaceOf,
  });
  return level;
}

test('a pressed sheet keeps the visible folds, normal interpolation and atlas footprint through a crease', () => {
  const level = fixture();
  const outer = level.mesh('containerRed', drySide(1, false, 0));
  const inner = level.mesh('containerRed', drySide(1, true, 0));
  const faces = new ImpactFaces(level);
  const p = v(0.028, 1.35, 1.22);
  const mark = new ImpactMarks(new T.Scene(), faces, 'metal', new T.MeshBasicMaterial(), 2);
  mark.add(p, front, 0.0575, { frame: 2, along: forward });
  assert.deepEqual(p.toArray(), [0.028, 1.35, 1.22]);
  assert.deepEqual(front.toArray(), [0, 0, 1]);
  assert.deepEqual(forward.toArray(), [0, 0, -1]);
  assert.equal(faces.hit.geometry, outer);
  assert(Math.abs(faces.hit.point.z - 1.178) < 1e-5);
  const { position, uv, normal } = mark.mesh.geometry.attributes;
  const indices = mark.mesh.geometry.index.array.slice(0, mark.mesh.geometry.drawRange.count);
  const vertices = new Set(indices);
  assert(vertices.size > 8 && vertices.size <= 64);
  let seenSlope = false;
  for (const i of vertices) {
    const x = position.getX(i);
    const j = drySideProfile.findIndex(([a]) => a >= x);
    const [x0, z0] = drySideProfile[j - 1], [x1, z1] = drySideProfile[j];
    const t = (x - x0) / (x1 - x0);
    const standOff = position.getZ(i) - (z0 + (z1 - z0) * t);
    assert(standOff > 0.00033 && standOff < 0.00057, 'less than 0.6 mm over actual steel');
    const original = outer.attributes.normal;
    const bend = v().fromBufferAttribute(original, 2 * j - 2).lerp(v().fromBufferAttribute(original, 2 * j), t).normalize();
    assert(v().fromBufferAttribute(normal, i).dot(bend) > 0.9999);
    if (bend.x < -0.15) seenSlope = true;
    assert(uv.getX(i) < 0.501 && uv.getY(i) > 0.499);
  }
  assert(seenSlope);
  const exit = faces.resolve(v(0, 1.24, 1.16), forward, forward, 'metal', true);
  assert.equal(exit.geometry, inner);
  assert(Math.abs(exit.point.z - 1.176) < 1e-5);
  assert(exit.normal.z < -0.99);
});

test('real container doors, barrier toe, raised pavement and oblique entry share one static query', () => {
  const level = fixture();
  level.container(0, 0, 0, 'containerRed', 0, false);
  depotBarrier(level, 51.53, 11.25);
  level.box('ground', 30, -0.25, -5, 300, 0.5, 300);
  level.box('asphalt', 30, 0.01, -5, 6, 0.02, 9, { collide: false });
  const faces = new ImpactFaces(level);
  let max = 0;
  for (let i = 0; i <= 120; i++) {
    const p = v(3.03, 0.16 + i * 2.29 / 120, 0.625);
    const hit = faces.resolve(p, v(1, 0, 0), v(-1, 0, 0), 'metal');
    assert(hit);
    max = Math.max(max, p.distanceTo(hit.point));
  }
  assert(max > 0.07 && max < 0.081);
  const toe = faces.resolve(v(51.09, 0.5, 11.25), up, v(0, -1, 0), 'concrete');
  assert(toe.point.y < 0.499 && toe.point.y > 0.46);
  const road = faces.resolve(v(30, 0, -5), up, v(0, -1, 0), 'dirt');
  assert(Math.abs(road.point.y - 0.02) < 1e-6);
  const p = v(0, 1.2, 1.22), along = v(0.5, -0.15, -1).normalize();
  const entry = faces.resolve(p, front, along, 'metal');
  assert(entry.point.clone().sub(p).normalize().dot(along) > 0.99999);
  assert.equal(faces.resolve(p, front, along, 'wood'), null);
});

test('wall corners trim the actual triangles and a cutout or glass sheet cannot capture the drawing', () => {
  const level = fixture();
  const wall = level.box('brick', 0, 1, -0.15, 2, 2, 0.3);
  for (const options of [{ transparent: true }, { alphaTest: 0.15 }, { polygonOffset: true },
    { depthWrite: false }, { displacementMap: new T.Texture() }, { visible: false }]) {
    const m = new T.MeshStandardMaterial(options);
    level.mats.surfaceOf.set(m, 'brick');
    level.box(m, 0, 1, 0.05, 3, 2, 0.01, { collide: false });
  }
  const faces = new ImpactFaces(level);
  assert.equal(faces.resolve(v(1.1, 1, 0), front, forward, 'concrete'), null);
  assert.equal(faces.resolve(v(0, 1, 0.11), front, forward, 'concrete'), null);
  const marks = new ImpactMarks(new T.Scene(), faces, 'concrete', new T.MeshBasicMaterial(), 3);
  marks.add(v(0.997, 1, 0), front, 0.1, { along: v(1, 0, -0.13).normalize(), stretch: 1.9 });
  assert.equal(faces.hit.geometry, wall);
  const g = marks.mesh.geometry;
  const x = Array.from(g.index.array.slice(0, g.drawRange.count), i => g.attributes.position.getX(i));
  assert(Math.min(...x) < 0.91 && Math.max(...x) === 1);
});

test('a densely tessellated patch keeps its centre, packed indices survive wraps and a rematch retires every mark', () => {
  const level = fixture();
  level.mesh('metalDark', new T.PlaneGeometry(0.08, 0.08, 20, 20));
  const pool = new ImpactMarks(new T.Scene(), new ImpactFaces(level), 'metal', new T.MeshBasicMaterial(), 3);
  const g = pool.mesh.geometry;
  const attrs = [...Object.values(g.attributes), g.index];
  pool.add(v(0.001, 0.002, 0), front, 0.07, { frame: 0, along: forward });
  const t = new T.Triangle();
  for (let j = 0; j < 3; j++) {
    const ix = g.index.getX(j);
    [t.a, t.b, t.c][j].set(g.attributes.uv.getX(ix), g.attributes.uv.getY(ix), 0);
  }
  assert(t.containsPoint(v(0.25, 0.25, 0)));
  assert(g.drawRange.count > 45 && g.drawRange.count <= 96);
  for (const a of attrs) a.onUploadCallback();
  for (let i = 0; i < 40; i++) {
    const x = i % 2 ? 1 : 0.002;
    pool.add(v(x, 0, 0), front, 0.06, { along: forward });
    const indices = g.index.array;
    let offset = 0;
    for (const [j, count] of pool.counts.entries()) {
      for (let k = 0; k < count; k++) assert.equal(indices[offset++] >> 6, j);
    }
    assert.equal(g.drawRange.count, offset);
    assert(g.drawRange.count <= 96 * 3);
  }
  for (const a of attrs) {
    assert.equal(a.updateRanges.length, 2);
    for (const r of a.updateRanges) assert(r.start + r.count <= a.array.length);
  }
  pool.reset();
  assert.equal(pool.next + pool.count + g.drawRange.count, 0);
  assert(!pool.mesh.visible);
  pool.add(v(2, 1, 0), front);
  assert.equal(g.drawRange.count, 6);
  assert(pool.mesh.visible);
  for (const [i, attr] of [...Object.values(g.attributes), g.index].entries()) assert.equal(attrs[i], attr);
});

test('live Effects use fitted marks and flip the canvas atlas once while preserving blood and scorch', t => {
  const original = globalThis.document;
  const gradient = () => ({ addColorStop() {} });
  globalThis.document = { createElement: () => {
    const canvas = { getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createLinearGradient: gradient, createRadialGradient: gradient, fillRect() {},
      putImageData: image => { canvas.data = image.data; },
    }) };
    return canvas;
  } };
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
  const level = fixture();
  level.mesh('containerRed', drySide(1, false, 0));
  const fx = new Effects({ level, renderer: { scene: new T.Scene() }, physics: { raycast: () => null } });
  fx.impact(v(0, 1.3, 1.22), front, 'metal', forward, { weight: 'light' });
  const marks = fx.decals.metal;
  assert(marks instanceof ImpactMarks && marks.count === 1);
  assert(marks.mesh.receiveShadow && !marks.mesh.material.depthWrite);
  assert(marks.mesh.geometry.attributes.position.getZ(0) < 1.18);
  const { map, normalMap } = marks.mesh.material;
  assert(map.flipY && normalMap.flipY);
  const centre = (col, row) => map.image.data[((192 - 128 * row) * 256 + col * 128 + 64) * 4];
  for (let col = 0; col < 2; col++) assert(centre(col, 0) > centre(col, 1) * 3);
  assert(fx.decals.blood.mesh.isInstancedMesh && fx.decals.scorch.mesh.isInstancedMesh);
  fx.reset();
  assert.equal(marks.mesh.geometry.drawRange.count, 0);
});

test('the cavity term is keyed separately and reads linear colour before the world grade', () => {
  const library = Object.create(Materials.prototype);
  const atlas = { map: new T.Texture(), normal: new T.Texture() };
  const steel = impactMaterial(library, 'metal', atlas);
  const brick = impactMaterial(library, 'concrete', atlas);
  const wood = impactMaterial(library, 'wood', atlas);
  assert.equal(steel.customProgramCacheKey(), brick.customProgramCacheKey());
  assert.notEqual(steel.customProgramCacheKey(), wood.customProgramCacheKey());
  for (const m of [steel, brick, wood]) {
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    m.onBeforeCompile(shader);
    const src = shader.fragmentShader;
    if (m === wood) assert(!src.includes('chipLight'));
    else {
      const at = src.indexOf('float chipLight');
      assert(at > src.indexOf('#include <map_fragment>') && at < src.indexOf('float uIndoorK'));
      assert.equal(src.split('outgoingLight *= chipLight').length, 2);
    }
    assert(m.userData.unify.alphaOK && m.userData.unify.wet > 0);
  }
});
