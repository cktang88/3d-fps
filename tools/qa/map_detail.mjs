// Measure the actual submitted buffers after material merging and tile sorting.
// node tools/qa/map_detail.mjs [--profile] [mapId...]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { views } from '../../src/world/MapViews.js';
import { inspection } from './map_inspection.mjs';
import { loadMap } from './depot_fixture.mjs';
import { MAPS } from '../../src/world/Maps.js';

const profile = process.argv.includes('--profile');
const selected = process.argv.slice(2).filter(k => k !== '--profile');
const maps = selected.length ? selected : Object.keys(MAPS);
for (const id of maps) {
  const { level, physics } = await loadMap(id);
  const seen = new Set(), batches = [];
  let triangles = 0, bytes = 0, vertices = 0, zeroNormals = 0;
  level.group.traverse(mesh => {
    if (!mesh.name.startsWith('detail-')) return;
    assert(!seen.has(mesh.name), 'Multiple draws for ' + mesh.name);
    seen.add(mesh.name);
    batches.push(mesh);
    const { attributes, index } = mesh.geometry;
    const count = attributes.position.count;
    const required = ['position', 'normal', 'color'];
    if (mesh.material.map || mesh.material.normalMap || mesh.material.roughnessMap) required.push('uv');
    for (const key of required) assert(attributes[key], id + ' missing ' + key);
    for (const [key, attrib] of Object.entries(attributes)) {
      assert.equal(attrib.count, count);
      assert(attrib.array.every(Number.isFinite), id + ' invalid ' + key);
      bytes += attrib.array.byteLength;
    }
    const n = attributes.normal, colors = attributes.color;
    for (let i = 0; i < count; i++) {
      assert(Number.isFinite(colors.getX(i) + colors.getY(i) + colors.getZ(i)), id + ' invalid color');
      if (n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2 < 0.01) zeroNormals++;
    }
    assert(index.array.every(i => i < count));
    assert.equal(index.count % 3, 0);
    if (required.includes('uv')) checkCharts(mesh);
    triangles += index.count / 3;
    bytes += index.array.byteLength;
    vertices += count;
  });
  assert(seen.size, 'No detail meshes on ' + id);
  assert.equal(zeroNormals, 0, id + ' degenerate normals');
  console.log(id, { batches: seen.size, triangles, vertices, bytes, zeroNormals });
  if (profile) {
    inventory(id, level.group);
    checkDraws(id, batches);
  }
  physics.world.free();
}

// Reject collapsed texture coordinates on nondegenerate faces. Such triangles
// lose the tangent basis the normal map needs, even if the normals are valid.
function checkCharts(mesh) {
  const {index, attributes: {position, uv}} = mesh.geometry;
  const u = new THREE.Vector2(), v = u.clone(), w = u.clone();
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  for (let i = 0; i < index.count; i += 3) {
    const x = index.getX(i), y = index.getX(i+1), z = index.getX(i+2);
    u.fromBufferAttribute(uv, x);
    v.fromBufferAttribute(uv, y).sub(u);
    w.fromBufferAttribute(uv, z).sub(u);
    if (v.cross(w) !== 0) continue;
    a.fromBufferAttribute(position, x);
    b.fromBufferAttribute(position, y).sub(a);
    c.fromBufferAttribute(position, z).sub(a);
    assert(b.cross(c).lengthSq() < 1e-18, mesh.name + ' collapsed UVs on triangle ' + i/3);
  }
}

// Count only DetailLayer submissions. Reconstruct each rejected triangle's
// bounds independently, using the two camera projections in alternating order.
function checkDraws(id, batches) {
  const clip = new THREE.Matrix4(), view = new THREE.Frustum();
  const box = new THREE.Box3(), point = new THREE.Vector3();
  const locations = [...(views[id] ?? []), ...inspection[id]];
  let before = 0, submitted = 0, checked = 0;
  const cameras = [66, 19].map(fov => new THREE.PerspectiveCamera(fov, 16/9, 0.05, 350));
  for (const [name,x,y,z,tx,ty,tz] of locations) for (const camera of cameras) {
    camera.position.set(x,y+1.67,z);
    camera.lookAt(tx,ty,tz);
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for (const mesh of batches) {
      const g = mesh.geometry, {index, attributes: {position}} = g;
      if (view.intersectsObject(mesh)) before += index.count / 3;
      let start = 0, end = 0;
      if (mesh.intersectsFrustum(view)) {
        mesh.onBeforeRender(null, null, camera, g, mesh.material);
        start = g.drawRange.start;
        end = Math.min(index.count, start + g.drawRange.count);
        submitted += (end-start) / 3;
        mesh.onAfterRender(null, null, camera, g, mesh.material);
        assert.deepEqual(g.drawRange, {start:0, count:Infinity});
      }
      for (let i = 0; i < index.count; i += 3) {
        if (i >= start && i < end) continue;
        box.makeEmpty();
        for (let j = 0; j < 3; j++) box.expandByPoint(point.fromBufferAttribute(position,index.getX(i+j)));
        assert(!view.intersectsBox(box), id + '/' + name + ' lost ' + mesh.name + ' triangle ' + i/3);
        checked++;
      }
    }
  }
  console.log(id, locations.length * cameras.length, 'views', { before, submitted, checked });
}

// Count the entire static level, including printed signs outside DetailLayer.
// Count shared buffers once. These totals precede culling and instance expansion.
function inventory(id, group) {
  const arrays = new Set(), canvases = new Set();
  let meshes = 0, triangles = 0, bufferBytes = 0, canvasPixels = 0;
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    meshes++;
    triangles += (geometry.index ?? geometry.attributes.position).count / 3;
    for (const attr of [...Object.values(geometry.attributes), geometry.index]) {
      if (!attr || arrays.has(attr.array)) continue;
      arrays.add(attr.array);
      bufferBytes += attr.array.byteLength;
    }
    for (const mat of Array.isArray(material) ? material : [material]) {
      if (!mat.map?.isCanvasTexture || canvases.has(mat.map)) continue;
      canvases.add(mat.map);
      canvasPixels += mat.map.image.width * mat.map.image.height;
    }
  });
  console.log(id, 'level', { meshes, triangles, bufferBytes, canvasPixels });
}
