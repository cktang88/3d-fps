// A sparse half-metre index lets a surface find fittings immediately
// above it. Count occupied cells rather than vertices so hard normals,
// split UVs and triangle order do not affect the score.
// Keep offsets into the same world-space triangles seen by the tracer.
// This includes separately instanced tools and props, with no second
// traversal of the visual LODs. The final triple stores reflectance.
export function furnish(faces,charts,[boundX,boundZ]){
  const points=new Map();
  const cell=k=>Math.floor(k*2);
  const span=4*Math.max(boundX,boundZ)+25;
  const cellID=(x,y,z)=>x+span*(z+span*y);
  for(let i=0;i<faces.length;i+=12)for(let j=i;j<i+9;j+=3) {
    const x=faces[j],y=faces[j+1],z=faces[j+2];
    if(y<.25 || y>6.35 || Math.abs(x)>boundX || Math.abs(z)>boundZ)continue;
    const k=cellID(cell(x),cell(y),cell(z));
    let bin=points.get(k);
    if(!bin)points.set(k,bin=[]);
    bin.push(j);
  }
  const selected=[];
  let budget=0;
  for(const q of charts){
    if(q.n.y<.9999 || q.origin.y<.25 || q.origin.y>6.25 || q.w*q.h>4 || q.h<.085 || q.w>5 || 12*q.h<q.w) continue;
    const {x,y,z}=q.origin,u=q.u,v=q.v;
    const ax=u.x*q.w,bx=v.x*q.h,az=u.z*q.w,bz=v.z*q.h;
    const xl=cell(x+Math.min(0,ax)+Math.min(0,bx)),xh=cell(x+Math.max(0,ax)+Math.max(0,bx));
    const zl=cell(z+Math.min(0,az)+Math.min(0,bz)),zh=cell(z+Math.max(0,az)+Math.max(0,bz));
    const near=new Set(), high=new Set(), zones=new Set();
    for(let a=xl;a<=xh;a++)for(let b=zl;b<=zh;b++)for(let c=cell(y);c<=cell(y+.095);c++){
      const bin=points.get(cellID(a,c,b));
      if(!bin) continue;
      for(const i of bin){
        const d=faces[i+1]-y;
        if(d<.001 || d>.095) continue;
        const dx=faces[i]-x,dz=faces[i+2]-z;
        const s=dx*u.x+dz*u.z,t=dx*v.x+dz*v.z;
        if(s<.001 || s>q.w-.001 || t<.001 || t>q.h-.001) continue;
        (d<.028?near:high).add(Math.floor(180*s)+2048*Math.floor(180*t));
        zones.add(Math.floor(s*16/q.w)+16*Math.floor(t*16/q.h));
      }
    }
    if(near.size<6 || zones.size<6) continue;
    // Fittings within 28 mm of the top receive most of the weight.
    // A second, lighter band catches the legs of equipment on standoffs.
    const area=q.w*q.h;
    const score=(near.size+high.size*.24)/Math.pow(area,.72);
    if(score<24) continue;
    const target=Math.min(640,42+11.5*Math.sqrt(score*Math.min(1,zones.size/32)));
    if(target<=q.density) continue;
    selected.push({q,target});
    budget+=area*(target*target-q.density*q.density);
  }
  // Only scale additional work. Leave the foundation, walls and distant
  // panels on their usual grid. Round to portable integer densities.
  const fraction=Math.min(1,1550000/Math.max(1,budget));
  for(const {q,target} of selected) {
    q.density=Math.max(q.density,Math.floor(Math.sqrt(q.density**2*(1-fraction)+target**2*fraction)));
    q.furnished=true;
  }
  return selected.length;
}
