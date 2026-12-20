import * as THREE from 'three';
import { windMaterial } from './GardenWind.js';

const S=[-1,1], P=Math.PI;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);

// Layer leafy cutouts in the trellises and olive trees. A single local
// atlas avoids a mesh per leaf and keeps the branches visible at arm's length.
function fallbackBranches() {
  let seed=153;
  const rand=()=>(seed=seed*16807%2147483647)/2147483647;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d');
  c.scale(2,2);
  for (let i=0; i<4; i++) {
    c.save(); c.translate(128+256*(i%2),128+256*Math.floor(i/2));
    const autumn = i===1;
    for (let j=0; j<380; j++) {
      // A torn crown edge leaves gaps between radial sprays even when
      // three folded cutouts overlap. Preserve the atlas gutter at mip zero.
      const a=j*2.39996;
      const radius = i<2 ? 84+13*Math.sin(7*a+i)+10*Math.sin(3*a-i)+6*Math.cos(14*a) : 103;
      const r=radius*Math.sqrt(rand());
      const x=r*Math.cos(a), y=r*Math.sin(a);
      // Tie the fringe to interior shoots. Draw under the blades so a
      // narrow stem survives gaps in the alpha mask at grazing angles.
      if (i<2 && r>49) {
        c.save(); c.globalCompositeOperation='destination-over';
        c.strokeStyle=autumn?'#72512a':'#535221'; c.lineWidth=1.14;
        c.beginPath(); c.moveTo(x*.41-y*.09,y*.41+x*.09);
        c.quadraticCurveTo(x*.83,y*.75,x,y); c.stroke(); c.restore();
      }
      c.save(); c.translate(x,y); c.rotate(a+rand());
      const hue = autumn ? 39+rand()*40 : (i===3?93:72)+rand()*30;
      const light = 13+rand()*11+16*j/380-y*.079;
      const w=(i<2?5.3:10)+rand()*(i<2?6.3:9), t=i===2?3:(i<2?3.4:6)+rand()*4;
      c.scale(w/18,t/9);
      const color=(bias)=>'hsl('+hue+','+(i===2?24:47)+'%,'+(light+bias)+'%)';
      for(const s of S){
        c.fillStyle=color(s*3);
        c.beginPath(); c.moveTo(-16,0);
        if(i===2) c.bezierCurveTo(-4,s*10,5,s*9,19,0);
        else if(i===3) {
          for(let j=0;j<7;j++){
            c.lineTo(j*4-14,0); c.lineTo(j*4-5,s*(10-j)); c.lineTo(j*4-7,s*1.1);
          }
          c.lineTo(20,0);
        } else {
          for(const [u,v] of [[-16,8],[-10,7],[-12,12],[-4,10],[0,15],[4,9],[9,11],[8,6],[14,6],[13,3],[21,0]]) c.lineTo(u,s*v);
        }
        c.closePath(); c.fill();
      }
      c.strokeStyle='#d9e79840'; c.lineWidth=.47;
      c.beginPath();c.moveTo(-19,0);c.lineTo(15,0);
      if(i<2)for(const s of S)for(let k=0;k<3;k++){
        c.moveTo(-12+7*k,0); c.lineTo(-6+8*k,s*(9-2*k));
      }
      c.stroke();
      c.restore();
    }
    c.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy=4;
  return map;
}

// Follow the shadow lookup of the directional sun. Local fixtures and
// the sky already contribute to the diffuse shading of these sheets.
function leavesInSun(chunk) {
  const sun=chunk.indexOf('getDirectionalLightInfo(');
  const diffuse=chunk.indexOf('RE_Direct(',sun);
  if(sun<0 || diffuse<0)return chunk;
  return chunk.slice(0,diffuse)+`
    {
      float underside = max(0.,-dot(geometryNormal,directLight.direction));
      float through = max(0.,-dot(geometryViewDir,directLight.direction));
      // Wax and a silver, hairy underside scatter much of the light
      // reflected by olives. A thick spray of scales passes still less.
      float olive=max(0.,vLeafTint.w);
      float spire=max(0.,-vLeafTint.w);
      vec3 passage=mix(vec3(.42,.56,.15),vec3(.14,.26,.048),olive);
      passage=mix(passage,vec3(.066,.112,.026),spire);
      float glow = through*through*through*through;
      vec3 backlight=directLight.color*passage*(underside+.26*glow);
      reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseContribution) * backlight;
    }
  `+chunk.slice(diffuse);
}

// The four quadrants hold two grape shoots, olive and cypress. Keep the
// branch mesh identical in offline visibility bakes and in the browser.
export function foliage(l,detail) {
  const map = l.branchAtlas || fallbackBranches();
  // Store exposure in the integer part of u, one value per spray.
  // The shadow pass uses this same sampler and sees the original cutout.
  map.wrapS=THREE.RepeatWrapping;
  // Fine olive shoots cover about 32% of their tile. Preserve these
  // when the whole shoot falls into a low-resolution mip level.
  const leaves = new THREE.MeshStandardMaterial({
    map, side:THREE.DoubleSide, alphaTest:.31, roughness:.83,
  });
  leaves.name = 'vineCanopy';
  // Small leaves transmit sunlight even with the waxy front facing away.
  // Use shadowed incident light so the underside still responds to clouds,
  // masonry and other sprays. Vary chlorophyll between adjacent shoots.
  leaves.onBeforeCompile = shader => {
    const lights=leavesInSun(THREE.ShaderChunk.lights_fragment_begin);
    // Shade tight whorls beneath the crown, leaving sunlit fringe leaves
    // silver. Work per vertex and let the folded surfaces interpolate it.
    const canopy='varying vec4 vLeafTint;\n';
    shader.vertexShader=canopy+shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      float tip=fract(uv.y*2.);
      float shoot=.5+.5*sin(dot(position,vec3(4.61,3.33,1.7)));
      float oldTree=step(uv.y,.5)*step(fract(uv.x),.5);
      float spire=step(uv.y,.5)-oldTree;
      float ripe=step(.5,uv.y)*step(.5,fract(uv.x));
      float openSky=.39+.60*floor(uv.x)/15.+.135*tip+.12*shoot;
      vec3 green=mix(vec3(.81,.92,.81),vec3(.54,.68,.66),ripe);
      green=mix(green,vec3(.74,.91,.87),spire);
      vec3 olive=mix(vec3(.69,.79,.72),vec3(1.,1.12,1.04),shoot*.72+tip*.28);
      vLeafTint=vec4(mix(green,olive,oldTree)*openSky,oldTree-spire);
    `);
    shader.fragmentShader = canopy+shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vLeafTint.rgb;')
      .replace('#include <lights_fragment_begin>',lights)
      .replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        // Wax on each small blade catches light independently. Keep the
        // glancing highlight of a single folded sheet from reading as foil.
        reflectedLight.directSpecular *= .28 + .56*smoothstep(.04,.63,dot(geometryNormal,geometryViewDir));
      `);
  };
  windMaterial(l,leaves,'vineCanopy',`
    // Anchor the lower edge of each shoot to its twig.
    float tree=step(uv.y,.5);
    float spire=tree*step(.5,fract(uv.x));
    float flex=smoothstep(.05,.95,fract(uv.y*2.))*(.54+.42*smoothstep(.5,3.8,position.y));
    flex*=1.-.3*tree-.31*spire;
    float gust = sin(2.35*breezeTime - dot(position.xz,vec2(.94,.39)) + .42*position.y);
    float flutter = sin(6.8*breezeTime - dot(position,vec3(1.73,2.02,1.41)));
    bend.xz = wind*flex*(.011*gust + .0035*flutter);
    bend.y = strength*flex*(.016*flutter + .007*gust);
  `);
  return planting(l,leaves,detail);
}

// Sample the actual root of each isolated shoot in branches.webp. Each
// stem in the cutout sits off centre, especially on the two tree cutouts.
const roots=[[.410,.03],[.276,.032],[.231,.026],[.214,.016]];
const up=v(0,1,0);

function shoots(level,material) {
  const batches=[0,1].map(()=>({positions:[],normals:[],uv:[],indices:[]}));
  function blade(root,axis,width,height,tile,phase,exposure,cast) {
    const {positions,normals,uv,indices}=batches[+cast];
    const [x,y]=roots[tile], base=positions.length/3;
    const across=v(Math.cos(phase),.15*Math.sin(phase*.82),Math.sin(phase)).normalize();
    if(Math.abs(across.dot(axis))>.965)across.copy(up);
    const n=across.cross(axis).normalize();
    across.crossVectors(axis,n);
    const curl=.117*Math.sin(phase*3.33+axis.y), shade=Math.round(15*THREE.MathUtils.clamp(exposure,0,1));
    for(let k=0;k<4;k++){
      const u=k&1,t=k>>1;
      const p=root.clone().addScaledVector(axis,height*(t-y)).addScaledVector(across,width*(u-x));
      // Only the far corner bends. The root lies in the fixed triangle.
      p.addScaledVector(n,k===3 ? curl*width : 0);
      const normal=n.clone().addScaledVector(across,.29*(u-.5)-curl*t)
        .addScaledVector(axis,.32*(t-.5)-curl*u).normalize();
      positions.push(p.x,p.y,p.z);
      normals.push(normal.x,normal.y,normal.z);
      uv.push(shade+((tile%2)+.006+.988*u)*.5,((tile<2?1:0)+.006+.988*t)*.5);
    }
    indices.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  function flush() {
    for(const [cast,{positions,normals,uv,indices}] of batches.entries()){
      if(!indices.length)continue;
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      g.setIndex(indices);
      level.mesh(material,g,{cast:!!cast});
      positions.length=normals.length=uv.length=indices.length=0;
    }
  }
  return {blade,flush};
}

function planting(level,material,detail) {
  const {blade,flush}=shoots(level,material);
  const twig=(a,b,r)=>level.cyl('woodDark',a,b,r,3,{r2:.41*r,open:true,cast:false});
  function vine(x,y,z,w,h,i=0,angle=0,cane=false,canopy=false,soil=null) {
    // Clusters grow on either side of a cane or drape over the edge of
    // a wall. Width and height describe the group, never a single blade.
    const low=soil!==null;
    const near=Math.abs(x)<28 && Math.abs(z)<23 && y<9;
    const count=low?14:Math.min(near?20:15,Math.ceil(6+5.25*w*h));
    const bundled=!low && !canopy && !cane;
    const arms=Math.ceil(count/4), grow=angle+x+.73*z;
    const seed=x*11.17+y*3.39+z*9.19+angle;
    const ca=Math.cos(angle),sa=Math.sin(angle);
    for(let q=0;q<count;q++){
      const a=q*2.39996+seed, r=Math.sqrt(q/count), u=Math.cos(a)*r,t=Math.sin(a)*r;
      const phase=seed+q*5.71;
      const turn=Math.sin(phase*3.43), across=w*(cane ? .32 : .4)*u;
      const root=v(x+across*ca,y+h*t*.32,z-across*sa);
      if(cane) root.set(x+across,y,z);
      if(canopy) root.set(x+across, y-.023+.03*across, z+.021+.034*across);
      if(low){
        // Use both axes of the spiral so neighboring stalks do not grow
        // through one another in a single line along the bed.
        root.x+=.1*t*sa;
        root.z+=.1*t*ca;
        root.y=soil-.007;
        const stock=root.clone();
        root.y+=(soil>.75 ? .094 : .165)*(.85+.45*turn);
        twig(stock,root,.005);
      }
      if(bundled){
        // Distribute the shoots along actual branches. Only close vines
        // need individually modeled petioles and forked canes.
        const arm=q%arms, bud=Math.floor(q/arms), total=1+Math.floor((count-arm-1)/arms);
        const b=grow+2*P*(arm+.23*Math.sin(arm+x))/arms;
        const stalk=v(.365*w*ca*Math.cos(b),.36*h*Math.sin(b),-.365*w*sa*Math.cos(b));
        const base=v(x,y,z);
        if(!bud&&near)twig(base,base.clone().add(stalk),.0065);
        root.copy(base).addScaledVector(stalk,(bud+1)/total);
      }
      const start=root.clone();
      if(canopy)root.z+=t*h*.32;
      if(cane)root.add(v(0,t*h*.31,turn*.167));
      if((canopy||cane)&&root.distanceToSquared(start)>.0004)twig(start,root,.006);
      for(let side=0;side<2;side++){
        const dir=a+side*P;
        const axis=v(Math.cos(dir)*ca+.46*turn*sa,Math.sin(dir),-Math.cos(dir)*sa+.46*turn*ca);
        if(canopy) axis.set(Math.cos(dir),-.12+.4*turn,Math.sin(dir));
        if(low)axis.y=.59+.32*Math.sin(dir);
        const tile=low?(q&1):(Math.abs(i)+side+(turn>.3?1:0))%2;
        const size=(low ? .355 : near ? .380 : .392)+.034*Math.sin(phase+side*2.35);
        blade(root,axis.normalize(),size,size*1.047,tile,phase+side*1.45,
          .21+.47*r+.22*t+.11*turn,canopy||q%2===0);
      }
    }
    flush();
  }
  vine.spur=(bud,tip,spur,side)=>{
    // Each cane curves under a bunch's own weight. Grow the leaves on
    // the ends of those same bent shoots, clear of the hanging fruit.
    const seed=bud[0]*3.56+bud[2]*5.86;
    for(const [i,p] of [bud,tip,spur].entries())for(const sign of S){
      const a=seed+2.39996*i+sign;
      const axis=v(sign*.71,.55+.28*Math.sin(a),.44*side*Math.cos(a)).normalize();
      const size=.331+.047*Math.sin(2.61*a);
      blade(v(...p),axis,size,size,i===0?1:0,a,.68+.21*axis.y,sign===1);
    }
    flush();
  };
  vine.olive=(limb,index,size)=>{
    const end=limb.getPointAt(1);
    const seed=end.x*10.06+end.z*5.38+index;
    const count=(size>.8?8:5)+(Math.sin(seed*2.3)>-.18?1:0);
    for(let j=0;j<count;j++) {
      const a=seed+2.39996*j, r=.51+.39*Math.sin(j*4.72+seed);
      const start=j===0?end:limb.getPointAt(.73+.24*(j/count));
      const axis=v(Math.sin(a),.28+.73*Math.cos(seed+j*3.17),Math.cos(a)).normalize();
      const delta=axis.multiplyScalar(size*(.54+.23*r));
      twig(start,start.clone().add(delta),.006);
      // Several smaller sprays on each twig keep a fine, porous edge.
      for(let k=0;k<8;k++){
        const t=.125+.125*k, b=a+k*2.39996,phase=seed+j*4.92+k*2.94;
        const root=start.clone().addScaledVector(delta,t);
        const dir=delta.clone().add(v(.56*Math.sin(b),.18+.46*Math.cos(phase),.56*Math.cos(b))).normalize();
        const span=.300+.032*Math.sin(phase*4.36);
        blade(root,dir,span,span*1.114,2,phase,.18+.44*t+.22*dir.y+.19*r,k%2===0);
      }
    }
    flush();
  };
  vine.cypress=(x,z,h,base,phase,potted)=>{
    // A fastigiate habit. Upright sprays overlap around the leader.
    // The lower branches almost reach the soil and the head tapers.
    const count=potted?132:72;
    const breadth=(potted?1.05:1.09)+.054*Math.sin(x*.81+z*1.27);
    for(let k=0;k<count;k++){
      const t=k/(count-1), a=k*2.39996+phase;
      const r=Math.sin(phase+k*4.19),height=(.071+.842*t)*h;
      const profile=breadth*(.12+.88*Math.pow(Math.max(0,1-t*t),.6));
      const root=v(x,base+height,z);
      const reach=profile*(.216+.059*r);
      const lean=.052*Math.sin(phase)*t;
      const dir=v(Math.sin(a)*reach+lean,1,Math.cos(a)*reach).normalize();
      const width=h*profile*(.124+.011*r);
      const length=h*Math.min(.18+.025*Math.cos(a*1.68),.084+.27*(1-t));
      blade(root,dir,width,length,3,.84-a,.25+.16*r+.39*t,k%3===0);
    }
    flush();
  };
  vine.ledge=(x,y,z,index)=>{
    // One planter at each end of the portico. A trained cane runs out
    // from it along the apron, with shorter shoots overhanging the edge.
    const s=Math.sign(x), seed=2.58*x+.41;
    const pot=s*4.71;
    if(index===0) {
      const brown=0x87513c;
      detail.box(pot,y+.112,z-.245,1.23,.224,.354,brown,'stone',.014);
      detail.box(pot,y+.231,z-.245,1.226,.018,.333,0x4f3826,'stone');
      for(const side of S){
        detail.box(pot,y+.23,z-.245+.17*side,1.25,.052,.026,brown,'stone');
        detail.box(pot+.612*side,y+.23,z-.245,.026,.052,.321,brown,'stone');
        const origin=v(pot+.34*side,y+.224,z-.22);
        twig(origin,v(pot+.71*side,y+.024,z-.044),.017);
      }
      twig(v(pot-2.56,y+.018,z-.044),v(pot+2.56,y+.018,z-.044),.016);
    }
    const arms=5+Math.round(Math.sin(seed)*1.34);
    for(let j=0;j<arms;j++) {
      const turn=seed+5.26*j;
      const start=v(x+1.22*(j+.27)/arms-.59,y+.018,z-.044);
      const joint=start.clone().add(v(.094*Math.sin(turn),.011,.115));
      const end=joint.clone().add(v(.194*Math.cos(turn),-.399-.271*Math.sin(turn*3.46),.074));
      twig(start,joint,.007);
      twig(joint,end,.006);
      for(let k=0;k<6;k++){
        const axis=v(Math.sin(turn+k*2.4),k<2?.41:-.61,.21+.31*Math.cos(k+turn)).normalize();
        const position=joint.clone().lerp(end,k*.198);
        const size=.342+.037*Math.sin(4*turn+k);
        blade(position,axis,size,size,(k+index)&1,turn+.92*k,.67-.037*k,k%2===0);
      }
    }
    flush();
  };

  return vine;
}
