import * as THREE from 'three';

export function oliveBark(l) {
  const bark = new THREE.MeshStandardMaterial({
    color: l.barkColor ? 0xc7c8bd : 0x655444,
    map: l.barkColor ?? null, normalMap: l.barkNormal ?? null,
    normalScale: new THREE.Vector2(1.03,1.03), roughnessMap: l.barkRoughness ?? null,
    roughness: .98,
  });
  bark.name='oliveBark';
  return bark;
}

// Follow the centreline of each shoot from inside its parent right into
// the leaf spray. There is no cut cross-section at any of the visible forks.
export function oliveTree(level,bark,x,z,tips,spray) {
  const point=(u,y,w)=>new THREE.Vector3(x+u,y,z+w);
  function grow(path,base,sides,steps,seed,trunk=false) {
    const curve=new THREE.CatmullRomCurve3(path);
    const tube=new THREE.TubeGeometry(curve,steps,1,sides,false);
    const {position,normal,uv}=tube.attributes;
    const centre=new THREE.Vector3(), n=new THREE.Vector3();
    const distance=(i,j)=>Math.hypot(position.getX(i)-position.getX(j),
      position.getY(i)-position.getY(j),position.getZ(i)-position.getZ(j));
    const stride=sides+1, perimeter=new Float32Array(stride), bend=new Float32Array(stride);
    let before=0, along=0;
    for(let i=0;i<=steps;i++) {
      const t=i/steps, row=i*stride;
      curve.getPointAt(t,centre);
      const flare=trunk ? .54*Math.exp(-14*t)+.12*Math.exp(-90*(t-.295)**2)
        : sides>14 ? .162*Math.exp(-101*(t-.092)**2) : 0;
      const twist=seed+3.62*t+.36*Math.sin(t*7+seed);
      for(let j=0;j<=sides;j++){
        const k=row+j, a=j*2*Math.PI/sides;
        // Broad living buttresses pass through the shoulder. Finer flutes
        // appear only on the large wood where the arc can resolve them.
        const ridges=.143*Math.cos(2*a+twist)+.087*Math.cos(3*a-twist+seed)
          +(sides>=14 ? .058*Math.sin(5*a+twist*1.4) : 0)
          +(trunk ? .048*Math.cos(7*a+twist*2.3)+.023*Math.sin(10*a-twist) : 0);
        const r=(Math.max(.0045,base*.015)+base*(1-t)**.84)*(1+flare+ridges);
        n.fromBufferAttribute(normal,k).multiplyScalar(r).add(centre);
        position.setXYZ(k,n.x,n.y,n.z);
        if(j) perimeter[j]=perimeter[j-1]+distance(k,k-1);
      }
      // Match the scan density along each tapered limb to its local girth.
      // Measure the actual fluted perimeter. A short, decaying correction
      // accommodates the longer outside radius at each elbow.
      const length=perimeter[sides], scale=Math.max(.054,(before+length)*.5);
      let advance=0;
      if(i) for(let j=0;j<sides;j++) advance+=distance(row+j,row+j-stride)/sides;
      along+=advance/scale;
      for(let j=0;j<=sides;j++) {
        const k=row+j;
        if(i) bend[j]=.64*bend[j]+.72*(distance(k,k-stride)-advance)/scale;
        uv.setXY(k,perimeter[j]/length+seed+.012*Math.sin(3*t+seed),along+bend[j]+seed*.41);
      }
      before=length;
    }
    tube.computeVertexNormals();
    for(let i=0;i<=steps;i++){
      const a=i*(sides+1), b=a+sides;
      n.set(normal.getX(a)+normal.getX(b),normal.getY(a)+normal.getY(b),normal.getZ(a)+normal.getZ(b)).normalize();
      for(const k of [a,b])normal.setXYZ(k,n.x,n.y,n.z);
    }
    level.mesh(bark,tube);
    return curve;
  }
  const limbs=[];
  // The reaction wood at a fork is wider than either limb. Keep the
  // inside bend radius above the stem radius to avoid folding the bark.
  const sway=Math.sin(x*1.59-z), lean=Math.cos(x*.9+z*.39);
  const trunk=grow([point(0,.67,0),point(.08+.091*sway,1.16,-.062),
    point(.073,1.7,.054+.054*lean),point(.064-.16*sway,2.24,.235),
    point(.13*lean,2.88,.464),point(.02+.174*sway,3.35,.52),tips[0]],.298,34,41,x,true);
  limbs[0]=trunk;
  for(const j of [1,7]){
    const a=j*2.4+.39*Math.sin(z+j), u=Math.sin(a),w=Math.cos(a);
    const elbow=2.56+.18*Math.sin(x+j);
    const start=trunk.getPointAt((j===1 ? .27 : .347)+.035*lean);
    const top=point(.07+.77*u-.2*sway*w,elbow+.36,.77*w+.2*sway*u);
    const end=top.clone().lerp(tips[j],.48);
    end.y+=.054;
    limbs[j]=grow([start,point(.088+.41*u,elbow-.36,.41*w),
      point(.07+.669*u-.094*w,elbow,.669*w+.094*u),top,end,tips[j]],.17,18,23,z+j);
  }
  for(let j=0;j<tips.length;j++) {
    const tip=tips[j];
    if(!limbs[j]) {
      const parent=[0,1,7][Math.round(j*2.4*3/(2*Math.PI))%3];
      const a=limbs[parent].getPointAt((parent===0?.57:.39)+.075*Math.sin(x+j));
      const b=a.clone().lerp(tip,.39);
      b.x+=.15*Math.sin(j); b.z+=.13*Math.cos(j);
      limbs[j]=grow([a,b,b.clone().lerp(tip,.55).add(new THREE.Vector3(.095,0,-.087)),tip],.081,8,7,x+j);
    }
    spray?.(limbs[j],j,1);
    for(const s of [-1,1]) {
      const a=limbs[j].getPointAt(.67+.07*s);
      const end=tip.clone().add(new THREE.Vector3(.68*s*Math.sin(j*2.44),-.17,.68*s*Math.cos(j*2.44)));
      if(end.distanceToSquared(a)<.115)end.y+=.38;
      const joint=a.clone().lerp(end,.58); joint.y-=.115;
      const twig=grow([a,joint,end],.027,5,3,j+s);
      spray?.(twig,j+s*.32,.72);
    }
  }
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3+x,u=Math.cos(a),w=Math.sin(a);
    grow([trunk.getPointAt(.114),point(.29*u,1,.29*w),point(.46*u,.873,.46*w),point(.77*u,.755,.77*w)],.13,7,4,i+x);
  }
}
