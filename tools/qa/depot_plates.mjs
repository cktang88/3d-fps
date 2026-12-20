// node tools/qa/depot_plates.mjs
// Measure the actual sign faces before batching, then probe the static scene.
// Use physical anchors so a sign moved off its post still fails at a new size.
import assert from 'node:assert/strict';
import { Box3, Raycaster, Vector3 } from 'three';
import { Level } from '../../src/world/Level.js';
import { loadDepot } from './depot_fixture.mjs';

const labels = [];
// Stencilled route instructions use the decal sheet. They don't show
// up in the enamel batch, even at several metres across.
const decal = Level.prototype.decalA;
Level.prototype.decalA = function(key,...args) {
  assert(!/^(?:stZone|stNoEntry|st07|sign\d+)$/.test(key), 'Unexpected yard stencil '+key);
  return decal.call(this,key,...args);
};
const push = Level.prototype._push;
Level.prototype._push = function(material, g, ...args) {
  const { uv, normal } = g.attributes;
  assert.notEqual(material.name, 'laneSigns', 'Unexpected game route signage');
  const office = material.name === 'officeSigns';
  const freight = material.name === 'depotPrint' && uv.count === 4 && uv.getY(2) > .61
    && uv.getX(1)-uv.getX(0) > .24;
  if (office || freight) {
    const bounds = new Box3().setFromBufferAttribute(g.attributes.position);
    const size = bounds.getSize(new Vector3());
    const key = office ? 'office' :
      Math.floor((1 - uv.getY(0)) * 2048 / 160) * 2 + Math.floor(uv.getX(0) * 4);
    labels.push({ key, n: new Vector3().fromBufferAttribute(normal, 0), p: bounds.getCenter(new Vector3()),
      w: Math.max(size.x, size.z), h: size.y, office });
  }
  return push.call(this, material, g, ...args);
};
const game = await loadDepot();
Level.prototype.decalA = decal;
Level.prototype._push = push;
const scene = game.renderer.scene;
scene.updateMatrixWorld(true);
const solids = [];
scene.traverse(o => {
  if (o.isMesh && o.material?.depthWrite && !o.material.transparent && !o.isInstancedMesh && !o.isSkinnedMesh) solids.push(o);
});
const ray = new Raycaster();
const issues = [];
const pos = new Vector3();
const tangent = new Vector3();
function testFace({ key, p, n, w, h, office }) {
  const report = msg => issues.push([key, ...p.toArray().map(a => a.toFixed(2)), msg].join(' '));
  const mount = office ? .041 : .026;
  const enamel = office ? .003 : .002;
  const tolerance = .001;
  if (w > (office ? 1.2 : 1.14)) report('Oversized face');
  tangent.set(n.z, 0, -n.x);
  for (const [u,v] of [[0,0], [-1,1], [1,1], [-1,-1], [1,-1]]) {
    pos.copy(p).addScaledVector(tangent, u*w*.45);
    pos.y += v*h*.45;
    ray.set(pos, n.clone().negate());
    ray.near = .0001;
    ray.far = mount + tolerance;
    const hits = ray.intersectObjects(solids, false);
    if (!hits.some(hit => Math.abs(hit.distance - enamel) < tolerance)) report('No tray behind print');
    if (!u && !v && !hits.some(hit => Math.abs(hit.distance - mount) < tolerance)) report('Missing bracket, post or wall');
    // Cast back towards the print. A one-sided front face also blocks a
    // viewer looking at the board square on.
    ray.ray.origin.copy(pos).addScaledVector(n, .72);
    ray.far = .719;
    const block = ray.intersectObjects(solids, false)[0];
    if (block) report('Hidden at ' + [u,v] + ' by ' + block.object.material.name + ' at ' + block.distance.toFixed(3));
  }
}
for (const label of labels) testFace(label);
for (const kind of ['office', 'freight']) {
  const group = labels.filter(l => (l.office ? 'office' : 'freight') === kind);
  assert(group.length > 0, kind);
  console.log(kind, group.length, 'faces', group.reduce((r,l) => r + l.w*l.h, 0).toFixed(3), 'm²');
}
assert(labels.filter(l => !l.office).length <= 12, 'Check for redundant yard boards');
assert.deepEqual(issues, []);
