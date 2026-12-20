import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, PlaneGeometry, ShaderLib, Vector3 } from 'three';
import { canvasDocument, loadMap } from './depot_fixture.mjs';
import { GlassBreak } from '../../src/world/GlassBreak.js';
import { Materials } from '../../src/world/Materials.js';
import { streetLayers } from '../../src/world/maps/TidewayStreet.js';
import { drinkBottle, drinkCooler, drinkCrop, drinkPrint, editions, foldedPaper, newsPrint, stockShelves } from '../../src/world/maps/TidewayNews.js';

function record() {
  const paintings=[], solids=[], glass=[];
  const P={ goods:'goods',drinks:'drinks', add:(kind,g)=>paintings.push({g,kind}) };
  const d={ add:(g,color,kind)=>solids.push({g,color,kind}) };
  const fixture={ mesh:(_,g)=>glass.push(g) };
  stockShelves(d,P,c=>c);
  drinkCooler(d,P,c=>c,fixture,null);
  for (const {g} of [...paintings,...solids]) g.computeBoundingBox();
  return {paintings,solids,glass};
}

test('Harbour News has a unique front for each edition and uses consistent prices',()=>{
  const c=canvasDocument().createElement('canvas').getContext('2d'), words=[];
  c.fillText=s=>words.push(String(s));
  newsPrint(c,null);
  assert.equal(editions.length,new Set(editions.map(row=>row[0])).size);
  for(const [name] of editions) assert.ok(words.includes(name),name);
  assert.ok(words.includes('STORM DELAYS FERRY'));
  assert.ok(words.includes('USB-C cable'));
  words.length=0;
  drinkPrint(c);
  for (const drink of ['Port Cola','Still','Tonic'])
    assert.equal(words.filter(s=>s===drink).length,2,'a label and its ticket');
  assert.equal(words.filter(s=>s.startsWith('£')).length,8);
  assert(!words.includes('CHILLED DRINKS'));
  assert(words.includes('3.6°C'));
});

test('Magazine covers are complete, tilted and fit between the uprights',()=>{
  const {paintings,solids}=record();
  const titles=new Map();
  const uprights=solids.filter(({g})=>g.boundingBox.getSize(new Vector3()).y>1.75 &&
    g.boundingBox.getSize(new Vector3()).x<.03 && g.boundingBox.min.z>9);
  assert.equal(uprights.length,7);
  for(const {g,kind} of paintings) {
    const uv=g.attributes.uv;
    for (const t of uv.array) assert.ok(t>0&&t<1);
    if(kind!=='goods'||g.boundingBox.min.z<9.4) continue;
    const x=Math.min(...Array.from({length:uv.count},(_,i)=>uv.getX(i)))*1024;
    const y=(1-Math.max(...Array.from({length:uv.count},(_,i)=>uv.getY(i))))*2048;
    if(y>=512&&y<1792) continue;
    assert.equal((x-2)%170,0);
    const id=x+'/'+y;
    titles.set(id,(titles.get(id)??0)+1);
    const n=g.attributes.normal;
    assert.ok(n.getZ(0)<-.95 && n.getY(0)>.12);
    for(const post of uprights) assert.ok(!post.g.boundingBox.intersectsBox(g.boundingBox));
  }
  assert.equal(titles.size,editions.length);
  for(const n of titles.values()) assert.equal(n,4);
});

test('Chilled drinks sit on a shelf or a can, clear of the doors and the top rail',()=>{
  const {paintings,solids,glass}=record();
  const stock=paintings.filter(({g})=>g.isLatheGeometry||g.type==='LatheGeometry').map(({g})=>g.boundingBox);
  const shelves=solids.filter(({g})=>Math.abs(g.boundingBox.getSize(new Vector3()).z-1.318)<1e-5);
  assert.equal(glass.length,2);
  assert.equal(shelves.length,5);
  assert.ok(stock.length>60);
  const touches=(a,b)=>Math.abs(a-b)<1e-5;
  for (const b of stock) {
    assert.ok(b.min.x>10.87 && b.max.y<1.78);
    const onShelf=shelves.some(({g})=>touches(g.boundingBox.max.y,b.min.y));
    const onCan=stock.some(a=>touches(a.max.y,b.min.y)&&touches(a.min.x,b.min.x)&&touches(a.min.z,b.min.z));
    assert.ok(onShelf || onCan);
  }
  const lamps=solids.filter(row=>row.kind==='light');
  assert.equal(lamps.filter(({g})=>g.boundingBox.min.y<1).length,2,'only the two cooler jambs reach below the counter');
});

test('A folded edition rests on each copy below it and reaches the tray lip',()=>{
  const counts=[];
  for(let i=0;i<3;i++) {
    const solids=[], covers=[];
    foldedPaper({add:g=>solids.push(g)},{add:(_,g)=>covers.push(g)},new Matrix4(),i);
    assert.equal(covers.length,1);
    for(const g of [...solids,...covers]) g.computeBoundingBox();
    const sheets=solids.filter(g=>g.type==='BoxGeometry');
    counts.push(sheets.length);
    let z=0;
    for(const g of sheets) {
      const b=g.boundingBox;
      assert(Math.abs(b.min.z-z)<1e-6,'paper rests on the previous face');
      assert(b.min.x>-.14 && b.max.x<.14 && b.max.z<.033,'sheet clears the divider and front lip');
      z=b.max.z;
    }
    for(const g of solids.filter(g=>g.type==='CylinderGeometry'))
      assert(Math.abs(g.boundingBox.min.y+.175)<1e-6,'fold meets the tray stop');
    assert(Math.abs(covers[0].boundingBox.max.z-z)<.001,'ink follows top curl');
  }
  assert.equal(new Set(counts).size,3,'editions sell through at different rates');
});

test('Snack bags are closed at the crimp with volume and shelf contact',()=>{
  const {paintings}=record();
  const bags=paintings.filter(({g,kind})=>kind==='goods' && g.boundingBox.min.y<.16);
  assert(bags.length>30);
  for(const {g} of bags) {
    const b=g.boundingBox, size=b.getSize(new Vector3());
    assert(Math.abs(b.min.y-.152)<1e-5);
    assert(Math.min(size.x,size.z)>.07,'two puffed faces');
    if(b.min.z>9) assert(b.min.z>9.502,'behind the long retention rail');
    else assert(b.min.x>11.222,'behind the short retention rail');
    const vertex=n=>new Vector3().fromBufferAttribute(g.attributes.position,g.index.getX(n)).toArray().join(',');
    const edges=new Map(), faces=new Set();
    for(let i=0;i<g.index.count;i+=3) {
      const corners=[vertex(i),vertex(i+1),vertex(i+2)].sort();
      const key=corners.join('/');
      assert(!faces.has(key),'the seam does not double back onto a face');
      faces.add(key);
      for(const [a,b] of [[0,1],[1,2],[0,2]]) {
        const edge=corners[a]+'/'+corners[b];
        edges.set(edge,(edges.get(edge)??0)+1);
      }
    }
    assert([...edges.values()].every(n=>n===2),'every edge joins two faces');
  }
});

test('Street and news coolers share labels and shelf tickets for every stock shape',()=>{
  for(let k=0;k<8;k++) {
    const [a,b,w,h]=drinkCrop(k), [x,y,p,q]=drinkCrop(k,true);
    assert(a===x && w===p && b+h<y && y+q<1 && x+p<1 && x>0 && b>0);
    for(const sides of [8,10]) {
      const g=drinkBottle(k,sides);
      g.computeBoundingBox();
      const {min,max}=g.boundingBox;
      assert(Math.abs(min.y)<1e-6 && max.y<=.24);
      assert(min.z<-.029 && max.z>.029);
    }
  }
});

test('Street cooler finishes cover the curved wraps and stop before the paper tickets',t=>{
  const doc=globalThis.document;
  globalThis.document=canvasDocument();
  t.after(()=>{globalThis.document=doc;});
  const group=new Group(), {print,lit,finish}=streetLayers({group,mats:new Materials({})});
  const samples=[];
  function add(g,crop,kind) {
    const height=g.attributes.uv.clone();
    print.shape('fridge',g,crop);
    samples.push({uv:g.attributes.uv,height,kind});
  }
  for(let k=0;k<8;k++) {
    add(drinkBottle(k,8),drinkCrop(k),k<6?'bottle':'can');
    add(new PlaneGeometry(),drinkCrop(k,true),'paper');
  }
  lit.shape('fridge',new PlaneGeometry(),drinkCrop(-1));
  finish();
  const compile=name=>{
    const material=group.getObjectByName('tideway-street-'+name).material;
    const shader={...ShaderLib.standard,uniforms:{}};
    material.onBeforeCompile(shader);
    return { ...shader, key:material.customProgramCacheKey() };
  };
  const stock=compile('print'), display=compile('lit');
  assert.notEqual(stock.key,display.key);
  assert(!display.uniforms.uDrinkBounds);
  const s=stock.fragmentShader;
  const at=s.indexOf('roughnessFactor = mix(bottle');
  assert(at>s.indexOf('#include <roughnessmap_fragment>') && at<s.indexOf('fwidth(normal)'));
  const b=stock.uniforms.uDrinkBounds.value, row=stock.uniforms.uDrinkRow.value;
  for (const {uv,height,kind} of samples) for(let i=0;i<uv.count;i++) {
    const x=(uv.getX(i)-b.x)*b.z, y=(uv.getY(i)-b.y)*b.w;
    const lower=y>=(1+row)/2, drop=y-(lower?row:0);
    const active=Math.abs(x-.5)<.5 && Math.abs(drop-.5)<.51;
    assert.equal(active,kind!=='paper');
    if (!active) continue;
    assert.equal(lower&&x>=.5,kind==='can');
    assert(Math.abs(drop-(1-height.getY(i)))<1e-5);
  }
});

test('The newsagent closes behind plate glass and the hours notice leaves with the door pane',async t=>{
  const game=await loadMap('tideway');
  t.after(()=>game.physics.world.free());
  const glass=new GlassBreak(game);
  const paneAt=(x,z,y)=>glass.panes.find(p=>p.c.distanceTo(new Vector3(x,y,z))<.004);
  const upper=paneAt(7.329,7.555,1.546), window=paneAt(6.224,8.35,1.52);
  assert.equal(upper.type,'plate');
  assert.equal(window.type,'plate');
  assert(upper.attached.some(s=>s.mesh.material.name==='hallServiceSigns'));
  assert(window.attached.some(s=>s.mesh.material.name==='tideway-manifestation'));
  const points=p=>p.attached.flatMap(({attr,verts})=>Array.from(verts,i=>[attr.getX(i),attr.getY(i),attr.getZ(i)]));
  const notice=points(upper), film=points(window);
  glass.shatter(upper);
  const collapsed=points(upper);
  assert(collapsed.every(v=>v.every((n,i)=>n===collapsed[0][i])));
  assert.deepEqual(points(window),film);
  glass.reset();
  assert.deepEqual(points(upper),notice);
});
