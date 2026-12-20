import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Triangle, Vector3 } from 'three';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { ceramicRows, potteryRack, waterShelf } from '../../src/world/maps/SaffronPottery.js';

const bounds=g=>new Box3().setFromBufferAttribute(g.attributes.position);

// Measure against the actual triangles. A radial estimate misses the
// narrower chord between two sample points on the turning.
function clearance(g,point) {
  const t=new Triangle(), n=new Vector3(), q=new Vector3();
  let best=Infinity;
  for(let i=0;i<g.index.count;i+=3) {
    t.setFromAttributeAndIndices(g.attributes.position,g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2));
    t.closestPointToPoint(point,q);
    const distance=q.distanceTo(point);
    if(distance<Math.abs(best)) best=q.sub(point).dot(t.getNormal(n))>0 ? -distance : distance;
  }
  return best;
}

function fired(g) {
  const {uv}=g.attributes;
  for(let i=0;i<uv.count;i++) {
    const u=2*uv.getX(i), v=ceramicRows*(1-uv.getY(i));
    assert(v>4 && v<ceramicRows,'tableware on a wall tile');
    for (const t of [u,v]) assert(Math.abs(t-Math.round(t))>.06,'glaze meets grout');
  }
}

test('each plate has a turned rim, a foot against the wall and two cord ends in that foot',()=>{
  for(const side of [-1,1]) for(const pattern of [0,1,2,3]) {
    const fronts=[], cords=[];
    const level={mesh(_,g){fronts.push(g);}}, d=new DetailLayer(level);
    const rod=d.rod.bind(d);
    d.rod=(a,b,r,...args)=>{
      if (r<.002) cords.push({a:new Vector3(...a),b:new Vector3(...b),r});
      return rod(a,b,r,...args);
    };
    potteryRack(level,d,'glaze',side,side*1.37,pattern);
    const backs=d.batches.get('stone'), rail=bounds(d.batches.get('wood')[0].geometry);
    assert.equal(fronts.length,3);
    assert.equal(backs.length,3);
    assert.equal(cords.length,6);
    for (const [i,front] of fronts.entries()) {
      const foot=backs[i].geometry, face=bounds(front), back=bounds(foot);
      fired(front);
      assert(Math.abs(face.max.z-face.min.z-(i===1 ? .26 : .20))<.004);
      assert(face.max.x-face.min.x>.016 && face.max.x-face.min.x<.03);
      assert(Math.abs((side>0?back.max.x:back.min.x)-29.85*side)<.00001);
      assert(face.min.y>1.63 && face.max.y<rail.min.y-.032);
      const pair=cords.slice(2*i,2*i+2);
      assert(pair[0].a.equals(pair[1].a) && pair[0].b.distanceTo(pair[1].b)>.04);
      for(const {a,b,r} of pair) {
        assert(rail.distanceToPoint(a)<.01);
        assert(Math.abs(clearance(foot,b))<r,'loose hanger at '+b.toArray());
      }
    }
  }
});

test('the shelf carries three open vessels with usable handles attached within the clay',()=>{
  const parts=[], d=new DetailLayer({mesh(mat,g){
    if(mat==='glaze') fired(g);
    parts.push({mat,g});
  }});
  waterShelf(d,'glaze',6.6,1.35,-14.48);
  const board=bounds(d.batches.get('wood')[0].geometry);
  let last=board.min.x;
  for(const [i,height] of [.20,.257,.22].entries()) {
    const mat=i===1 ? 'terracotta' : 'glaze';
    const take=()=>{
      const part=parts.shift();
      assert.equal(part.mat,mat);
      return part.g;
    };
    const body=take(), inner=take(), box=bounds(body);
    assert(Math.abs(box.min.y-board.max.y)<.00001);
    assert(Math.abs(box.max.y-board.max.y-height)<.001);
    assert(bounds(inner).min.y-board.max.y<.019,'shallow or filled mouth');
    assert(bounds(inner).max.y>box.max.y-.006);
    for(let k=0;k<(i===1?2:1);k++) {
      const handle=take(), p=handle.attributes.position;
      const stride=handle.parameters.radialSegments+1;
      box.union(bounds(handle));
      let clear=0;
      for(let row=0;row<p.count;row+=stride) {
        let space=Infinity;
        for(let j=0;j<stride-1;j++) {
          const q=new Vector3().fromBufferAttribute(p,row+j);
          const outside=clearance(body,q);
          if(row===0 || row+stride===p.count) {
            assert(outside<-.0005 && clearance(inner,q)<-.001,'exposed grip end at '+q.toArray());
          }
          space=Math.min(space,outside);
        }
        if(space>.03) clear++;
      }
      assert(clear>=4,'grip too close to the bowl');
    }
    assert(box.min.z>board.min.z+.02 && box.max.z<board.max.z-.01);
    assert(box.min.x>last+.05 && box.max.x<board.max.x-.05);
    last=box.max.x;
  }
  assert.equal(parts.length,0);
});
