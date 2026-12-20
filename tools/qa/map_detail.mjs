// Measure the actual submitted buffers after material merging and tile sorting.
// node tools/qa/map_detail.mjs [--profile] [mapId...]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { views } from '../../src/world/MapViews.js';
import { inspection } from './map_inspection.mjs';
import { loadMap } from './depot_fixture.mjs';
import { MAPS } from '../../src/world/Maps.js';

// StaticBatch appends alternate far indices to the same buffer. Inventory the
// authored geometry once, but validate all index bounds and charge all bytes.
const primaryCount = mesh => mesh.userData.mainCount ?? (mesh.geometry.index ?? mesh.geometry.attributes.position).count;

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
    triangles += primaryCount(mesh) / 3;
    bytes += index.array.byteLength;
    vertices += count;
  });
  assert(seen.size, 'No detail meshes on ' + id);
  assert.equal(zeroNormals, 0, id + ' degenerate normals');
  console.log(id, { batches: seen.size, triangles, vertices, bytes, zeroNormals });
  if (profile) {
    inventory(id, level.group);
    checkMotion(id, level);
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

// Check the full-detail single-range fallback used without BatchDraws. Reconstruct each rejected triangle's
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
      if (view.intersectsObject(mesh)) before += primaryCount(mesh) / 3;
      let start = 0, end = 0;
      if (mesh.intersectsFrustum(view)) {
        mesh.onBeforeRender(null, null, camera, g, mesh.material);
        start = g.drawRange.start;
        end = Math.min(index.count, start + g.drawRange.count);
        assert(end <= primaryCount(mesh), mesh.name + ' fallback range includes LOD indices');
        submitted += (end-start) / 3;
        mesh.onAfterRender(null, null, camera, g, mesh.material);
        assert.deepEqual(g.drawRange, {start:0, count:mesh.userData.mainCount ?? Infinity});
      }
      for (let i = 0, n = primaryCount(mesh); i < n; i += 3) {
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
    triangles += primaryCount(mesh) / 3;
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

// Exercise all the geometry outside the static visibility bake. Check what
// Three culls in mesh space, including each instance after its own transform.
function checkMotion(id, level) {
  const meshes = [], buffers = new Set();
  let triangles = 0;
  for (const {root} of level.motions) root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    assert(!Array.isArray(mesh.material) && !mesh.castShadow, mesh.name + ' adds extra passes');
    meshes.push(mesh);
    triangles += (g.index ?? g.attributes.position).count / 3 * (mesh.count ?? 1);
    for (const a of [...Object.values(g.attributes),g.index,mesh.instanceMatrix,mesh.instanceColor])
      if (a) buffers.add(a.array);
    if (mesh.isInstancedMesh) assert(mesh.boundingSphere, mesh.name);
    else if (!g.boundingSphere) g.computeBoundingSphere();
  });
  // Orchard displaces existing vertices in its material shaders. Tideway's
  // harbour surface and instanced wiper/clock arms are its two moving meshes.
  assert.equal(meshes.length, {depot:2, caldera:2, saffron:1, orchard:0, keel:3, tideway:2}[id], id);
  const point = new THREE.Vector3(), matrix = new THREE.Matrix4(), wind = new THREE.Vector3();
  function seek(t) {
    wind.set(2.2,0,.9).multiplyScalar(1 + .6*Math.sin(t));
    for (const {root, update} of level.motions) {
      update(t,wind);
      root.updateMatrixWorld();
    }
  }
  function state(mesh) {
    return [...mesh.matrixWorld.elements, ...(mesh.instanceMatrix?.array ?? mesh.geometry.attributes.position.array)];
  }
  seek(.4);
  const initial = meshes.map(state), moved = new Set();
  for (let frame = 0; frame < 32; frame++) {
    seek(.53 + frame*1.27);
    for (const [i,mesh] of meshes.entries()) {
      if (!moved.has(mesh) && state(mesh).some((v,k) => v !== initial[i][k])) moved.add(mesh);
      const {position} = mesh.geometry.attributes;
      const sphere = mesh.boundingSphere ?? mesh.geometry.boundingSphere;
      for (let j = 0; j < (mesh.count ?? 1); j++) {
        if (mesh.isInstancedMesh) mesh.getMatrixAt(j,matrix);
        for (let k = 0; k < position.count; k++) {
          point.fromBufferAttribute(position,k);
          if (mesh.isInstancedMesh) point.applyMatrix4(matrix);
          assert(point.distanceTo(sphere.center) <= sphere.radius + 1e-4, mesh.name + ' outside culling bounds');
        }
      }
    }
  }
  seek(.4);
  for (const [i,mesh] of meshes.entries()) {
    assert(moved.has(mesh), mesh.name + ' never moved');
    assert.deepEqual(state(mesh), initial[i], mesh.name + ' drifted on replay');
  }
  const bufferBytes = [...buffers].reduce((sum, a) => sum + a.byteLength, 0);
  console.log(id, 'motion', { meshes: meshes.length, triangles, bufferBytes });
}
