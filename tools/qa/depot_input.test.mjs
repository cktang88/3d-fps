import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, DoubleSide, Matrix4, Mesh, Raycaster, ShaderLib, Texture, Vector3 } from 'three';
import { contacts } from '../../src/render/ContactAtlas.js';
import { inputDevices, mouseShell } from '../../src/world/DepotInput.js';
import { officeDesks } from '../../src/world/DepotOffice.js';
import { terminals } from '../../src/world/DepotTerminal.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { Materials } from '../../src/world/Materials.js';

const desks=officeDesks.filter(({job})=>terminals.includes(job));
const noop=()=>{};
const box=g=>new Box3().setFromBufferAttribute(g.attributes.position);
function parts(desk,level) {
  const layer=new DetailLayer(level);
  inputDevices(layer,desk,noop,noop);
  return layer.batches.get('laminate').map(p=>p.geometry);
}

test('the button split ends at the hinge and the full tread clears the moulding', () => {
  const shell=new Mesh(mouseShell());
  shell.material.side=DoubleSide;
  const ray=new Raycaster();
  const height=(x,z)=>{
    ray.set(new Vector3(x,.05,z),new Vector3(0,-1,0));
    return ray.intersectObject(shell,false)[0].point.y;
  };
  for(const z of [-.049,-.016,0,.002]) assert.ok(height(.001,z)-height(0,z)>.0008);
  for(const z of [.004,.017,.042]) assert.ok(Math.abs(height(.001,z)-height(0,z))<.00005);

  const desk=desks.find(d=>d.side===1);
  const g=parts(desk).find(g=>g.attributes.color && box(g).getSize(new Vector3()).z<.03);
  const inverse=new Matrix4().makeRotationY(-.087)
    .setPosition(desk.x+.542,desk.top+.002,desk.z+.18).invert();
  const p=g.applyMatrix4(inverse).attributes.position;
  // Collect the highest land of each running radius. Check a full turn,
  // including the regions hidden under the cover and rounded shoulders.
  const radii=new Map();
  for(let i=0;i<p.count;i++) {
    const x=Math.round(p.getX(i)*1e5)/1e5;
    const radius=Math.hypot(p.getY(i)-.02052,p.getZ(i)+.03145);
    radii.set(x,Math.max(radii.get(x)??0,radius));
  }
  assert.ok(radii.size>=5);
  assert.ok(Math.max(...radii.values())>.0105);
  for(const [x,r] of radii) for(let i=0;i<72;i++) {
    const a=i*Math.PI/36;
    ray.set(new Vector3(x,.02052,-.03145),new Vector3(0,Math.cos(a),Math.sin(a)));
    ray.far=r+.0001;
    assert.equal(ray.intersectObject(shell,false).length,0);
  }
});

test('the mat supports the mouse and its cable returns to each desk gland', () => {
  const tops=[],materials=new Set();
  const level={
    mats:{surfaceOf:new Map(),applyUnify:Materials.prototype.applyUnify},
    mesh(m,g) { materials.add(m); tops.push(g); }
  };
  for(const d of desks) {
    const pieces=parts(d,level);
    const [rim,shell]=pieces.filter(g=>g.attributes.color)
      .sort((a,b)=>box(b).getSize(new Vector3()).z-box(a).getSize(new Vector3()).z);
    const cloth=tops.at(-1);
    assert.ok(box(rim).getSize(new Vector3()).distanceTo(new Vector3(.23,.00215,.2))<.00001);
    assert.ok(Math.abs(box(cloth).max.y-box(shell).min.y)<.000002);
    assert.ok((box(rim).getCenter(new Vector3()).x-d.x)*d.side-.115>.235+.367/2);
    const lead=pieces.find(g=>g.parameters?.path && (g.parameters.path.getPoint(0).x-d.x)*d.side>.5);
    const start=lead.parameters.path.getPoint(0);
    assert.ok(pieces.some(g=>g.type==='CylinderGeometry' && box(g).containsPoint(start)));
    const {position:p}=lead.attributes;
    for(let i=0;i<p.count;i++) {
      const onMat=(p.getZ(i)-d.z)*d.side>.08;
      assert.ok(p.getY(i)>=d.top+(onMat ? .002 : 0)-.00001);
    }
    const end=lead.parameters.path.getPoint(1);
    assert.ok(Math.hypot(end.x-d.x-d.side*.032,end.z-d.z+d.side*.296)<.03);
    assert.ok(end.y+lead.parameters.radius<d.top+.005);
  }
  assert.equal(tops.length,4);
  assert.equal(materials.size,1);
  const [m]=materials;
  assert.ok(m.map.generateMipmaps && m.roughness>.8);
  const previous=contacts.uContactMap.value;
  const atlas=new Texture(), keys=new Set();
  try {
    m.userData.hasContacts=true;
    for(const active of [false,true]) {
      contacts.uContactMap.value=active?atlas:null;
      const sh={...ShaderLib.standard,uniforms:{}};
      m.onBeforeCompile(sh,{});
      keys.add(m.customProgramCacheKey());
      assert.equal(sh.fragmentShader.match(/texture2D\(uContactMap/g)?.length??0,active?4:0);
    }
    assert.equal(keys.size,2);
  } finally {
    contacts.uContactMap.value=previous;
    atlas.dispose();
  }
});
