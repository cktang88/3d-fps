// node tools/qa/depot_plates.mjs
// Measure the actual sign faces before batching, then probe the static scene.
// Use physical anchors so a sign moved off its post still fails at a new size.
import assert from 'node:assert/strict';
import { Box3, Raycaster, Vector3 } from 'three';
import { Level } from '../../src/world/Level.js';
import { loadDepot } from './depot_fixture.mjs';

const labels = [], exits = [];
// Stencilled route instructions use the decal sheet. They don't show
// up in the enamel batch, even at several metres across.
const decal = Level.prototype.decalA;
Level.prototype.decalA = function(key,...args) {
  assert(!key.startsWith('graf'),'Unexpected graffiti sheet');
  if (key==='tape') assert(args[3]<=.095,'Oversized hazard stripe');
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
  if (material.name === 'exitSign') {
    const b = new Box3().setFromBufferAttribute(g.attributes.position);
    const n = new Vector3().fromBufferAttribute(normal,0);
    const size = b.getSize(new Vector3()), point = b.getCenter(new Vector3());
    assert(Math.abs(size.y-.176)<1e-5 && Math.abs(Math.max(size.x,size.z)-.32)<1e-5);
    assert(n.dot(new Vector3(-2,point.y,38).sub(point))>4,'exit must face into the building');
    exits.push(point);
  }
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
  const diagram = office && w>1;
  const enamel = office ? .0008 : .002;
  const mount = office ? (diagram ? .021 : .004)+enamel : .026;
  const tolerance = office ? .0004 : .001;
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
assert.equal(exits.length,5,'each outside door has an inside exit light');
const faces=labels.filter(l=>l.office).sort((a,b)=>a.w-b.w);
assert.equal(faces.length,4,'check-in, staff only and two working diagrams');
const [staff,driver,...plans]=faces;
assert(staff.p.distanceTo(new Vector3(2.973,1.536,37.9202))<.001 && staff.n.z<-.999);
assert(driver.p.distanceTo(new Vector3(-2.4,3.35,29.3552))<.001 && driver.n.z<-.999);
assert(Math.abs(staff.w-.224)<1e-5 && Math.abs(driver.w-.56)<1e-5);
assert(plans.every(l=>Math.abs(l.w-1.16)<1e-5 && Math.abs(l.h-.5075)<1e-5));
for (const label of labels) testFace(label);
for (const kind of ['office', 'freight']) {
  const group = labels.filter(l => (l.office ? 'office' : 'freight') === kind);
  assert(group.length > 0, kind);
  console.log(kind, group.length, 'faces', group.reduce((r,l) => r + l.w*l.h, 0).toFixed(3), 'm²');
}
assert(labels.filter(l => !l.office).length <= 12, 'Check for redundant yard boards');
assert.deepEqual(issues, []);

// From each picking aisle, find paper, magnetic carrier and the steel beam
// behind it. The earlier rack labels hung 9 mm off the painted beam.
for (const rack of [-8,0,8]) for(const z of [-38.5,-32]) for(const side of [-1,1]) for(const bay of [-1,1]) {
  const point=new Vector3(rack+bay*1.5,1.3,z+.601*side);
  ray.set(point,new Vector3(0,0,-side));
  ray.near=0;
  ray.far=.03;
  const hits=ray.intersectObjects(solids,false);
  for (const depth of [.0212,.022,.026])
    assert(hits.some(hit=>Math.abs(hit.distance-depth)<.0001),
      'rack location label at '+point.toArray()+' needs backing at '+depth+' encountered '+hits.map(h=>h.distance));
}
