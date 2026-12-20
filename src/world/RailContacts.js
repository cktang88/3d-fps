import { Box3, Vector3 } from 'three';

// Build once, in world space, before the individual rail geometries are
// merged for shooting. Use the actual side rings so a bent grip has the
// same corner radius for fingers, falling characters and projectiles.
export function railContacts(parts) {
  const rails=[];
  for(const g of parts) {
    const p=g.attributes.position;
    const mean=(start,n)=>{
      const a=new Vector3();
      for(let i=start;i<start+n;i++) {
        a.x+=p.getX(i); a.y+=p.getY(i); a.z+=p.getZ(i);
      }
      return a.divideScalar(n);
    };
    const params=g.userData.stock??g.parameters;
    let radius,points;
    if(params?.radialSegments) {
      const n=params.radialSegments,rows=(params.tubularSegments??params.heightSegments)+1;
      radius=params.radius??Math.max(params.radiusBottom,params.radiusTop);
      points=Array.from({length:rows},(_,i)=>mean(i*(n+1),n));
    } else if(p.count===24 && g.index?.count===36) {
      // The three pairs of faces of a plain square spindle are still in
      // local order after rotation. Skip small flat foot plates on treads.
      const spans=[0,8,16].map(i=>[mean(i,4),mean(i+4,4)]);
      const length=([a,b])=>a.distanceTo(b);
      spans.sort((a,b)=>length(b)-length(a));
      if(length(spans[0])<.1 && length(spans[2])<.02) continue;
      if(length(spans[1])>.1 || length(spans[1])>1.5*length(spans[2]))
        throw Error('Expected a narrow spindle');
      points=spans[0];
      radius=.5*length(spans[1]);
    } else throw Error('Expected round or square rail stock');
    const segments=[];
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],axis=points[i].clone().sub(a);
      if(axis.lengthSq()>1e-12)segments.push({a,axis,scale:1/axis.lengthSq()});
    }
    // A finger-sized screw or washer should not displace a whole limb.
    if(points.length===2 && points[0].distanceTo(points[1])<.04)continue;
    if(!segments.length || !(radius>0))throw Error('Invalid rail stock');
    const bounds=new Box3().setFromPoints(points).expandByScalar(radius);
    rails.push({bounds,radius,segments});
  }
  // Local clusters reject whole runs of pickets before checking a
  // shoulder, elbow or ankle. Compute these once at map assembly.
  const groups=[];
  function split(items) {
    const bounds=new Box3();
    for(const rail of items)bounds.union(rail.bounds);
    if(items.length<=10) {
      groups.push({bounds,rails:items});
      return;
    }
    const size=bounds.getSize(new Vector3());
    const axis=size.x>size.z?'x':'z';
    const key=rail=>rail.bounds.min[axis]+rail.bounds.max[axis];
    items.sort((a,b)=>key(a)-key(b));
    const mid=items.length>>1;
    split(items.slice(0,mid));
    split(items.slice(mid));
  }
  if(rails.length)split(rails);
  return groups;
}
