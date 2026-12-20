import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { sheetWidth } from './RoundStock.js';

// Sweep round stock through straight runs joined with circular bends.
// The input points are intersections of the straight axes, in metres.
// Leave the ends open for a socket, wall return or welded tee.
export function bentStock(points,radius,{bend=.09,sides=12,quarter=6,tile=sheetWidth.metal}={}) {
  const path=points.map(p=>p.isVector3?p:new Vector3(...p));
  if(path.some(p=>![p.x,p.y,p.z].every(Number.isFinite)))
    throw Error('Invalid stock coordinate');
  const pts=path.filter((p,i,a)=>!i || p.distanceToSquared(a[i-1])>1e-14);
  if(pts.length<2 || !(radius>0 && bend>radius && tile>0) ||
      ![radius,bend,tile].every(Number.isFinite) ||
      !Number.isInteger(sides) || sides<3 || !Number.isInteger(quarter) || quarter<1)
    throw Error('Invalid stock dimensions or path');
  const rows=[];
  const axis=(a,b)=>b.clone().sub(a).normalize();
  // Parallel transport avoids a flip on a vertical return. Touching
  // elbows share one ring and its tangent.
  function station(p,t) {
    const last=rows.at(-1);
    if(last && p.distanceToSquared(last.p)<1e-14)return;
    const n=last ? last.n.clone() : new Vector3(Math.abs(t.y)>.95?1:0,-1,0);
    if(last) {
      const k=last.t.clone().cross(t);
      if(k.lengthSq()>1e-14)n.applyAxisAngle(k.normalize(),last.t.angleTo(t));
    }
    n.addScaledVector(t,-n.dot(t)).normalize();
    rows.push({p,t,n,b:n.clone().cross(t)});
  }
  station(pts[0],axis(pts[0],pts[1]));
  for(let i=1;i<pts.length-1;i++) {
    const p=pts[i], a=axis(pts[i-1],p), b=axis(p,pts[i+1]);
    const turn=a.angleTo(b);
    if(turn<1e-6)continue;
    // The tangent of the half-angle gives the setback from each
    // intersection. The preceding bend already used part of this leg.
    const cut=bend*Math.tan(turn/2);
    if(cut>p.distanceTo(rows.at(-1).p)+1e-7 || cut>p.distanceTo(pts[i+1])+1e-7)
      throw Error('Insufficient straight stock for bend at '+p.toArray());
    const k=a.clone().cross(b).normalize();
    const offset=a.clone().cross(k).multiplyScalar(bend);
    const centre=p.clone().addScaledVector(a,-cut).sub(offset);
    const steps=Math.ceil(quarter*turn/(Math.PI/2));
    for(let j=0;j<=steps;j++) {
      const t=turn*j/steps;
      station(centre.clone().add(offset.clone().applyAxisAngle(k,t)),a.clone().applyAxisAngle(k,t));
    }
  }
  station(pts.at(-1),axis(pts.at(-2),pts.at(-1)));

  // Pick the seam with least upward exposure, weighting each tangent
  // span by its length. Short, densely sampled turns should count less
  // than the unbroken grip between them.
  let downN=0,downB=0,longest=0,origin=0;
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1], b=rows[i], span=a.p.distanceTo(b.p);
    downN-=(a.n.y+b.n.y)*span;
    downB-=(a.b.y+b.b.y)*span;
    if(span>longest) {longest=span; origin=i;}
  }
  const seam=Math.atan2(downB,downN);
  const p=[],norm=[],uv=[],ix=[],step=sides+1;
  const chord=2*radius*Math.sin(Math.PI/sides);
  const start=pts[0],u=(start.x+.31*start.y+.19*start.z)/tile;
  const v=(start.z+.43*start.y-.29*start.x)/tile;
  for(const row of rows) for(let j=0;j<=sides;j++) {
    const angle=seam+(j%sides)*2*Math.PI/sides;
    const dir=row.n.clone().multiplyScalar(Math.cos(angle)).addScaledVector(row.b,Math.sin(angle));
    const i=p.length/3;
    p.push(...row.p.clone().addScaledVector(dir,radius).toArray());
    norm.push(...dir.toArray());
    uv.push(u,v+j*chord/tile);
    if(i>=step && j)ix.push(i-step-1,i-1,i-step, i-step,i-1,i);
  }
  // Measure each strip outwards from the longest straight. The inside
  // and outside of a bend consume different lengths of sheet.
  for(const sign of [-1,1]) for(let i=origin+sign;i>=0 && i<rows.length;i+=sign) {
    for(let j=0;j<=sides;j++) {
      const a=i*step+j,b=a-sign*step;
      const d=Math.hypot(p[3*a]-p[3*b],p[3*a+1]-p[3*b+1],p[3*a+2]-p[3*b+2]);
      uv[2*a]=uv[2*b]+sign*d/tile;
    }
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(p,3));
  g.setAttribute('normal',new Float32BufferAttribute(norm,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.userData.detailUV=true;
  // Expose the ring layout before a rail batch merges its parts.
  g.userData.stock={radialSegments:sides,tubularSegments:rows.length-1,radius};
  return g.setIndex(ix);
}
