import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { canvasDocument } from './depot_fixture.mjs';
import { drinkCooler, drinkPrint, editions, newsPrint, stockShelves } from '../../src/world/maps/TidewayNews.js';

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
