// The receiving doors, panes and taped consignments share one depot-only
// sheet. These are local details, independent of the baked shell and props.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { prepareStaticBatch } from './StaticBatch.js';

const sides = [-1, 1], halfTurn = Math.PI, right = halfTurn / 2;
const zinc = 0xc0b8a4, rust = 0x9b6237, grey = 0x596065, dark = 0x222523;
const white = 0xeee4ce;

function batch(level, parts, material, name) {
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.name = mesh.material.name = name;
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = material.isMeshStandardMaterial === true;
  for (const g of parts) g.computeBoundingBox();
  prepareStaticBatch(mesh, parts);
  level.group.add(mesh);
}

// Map a sub-rectangle in sheet coordinates (origin at upper left). Keep
// padding for bilinear taps near a border between two different materials.
function panel(w,h,[x,y,u,v],tint,segments=1) {
  const g = new THREE.PlaneGeometry(w,h,segments,segments);
  const {uv} = g.attributes, colours = [];
  for (let i=0;i<uv.count;i++) {
    uv.setXY(i,x+u*uv.getX(i),1-y-v*(1-uv.getY(i)));
    colours.push(tint.r,tint.g,tint.b);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  return g;
}

// The carton scan bulges up to 5 cm beyond its bottom seam. Fit each
// reusable wrap to the parcel before copying it to the individual loads.
// Only the two templates are sampled, and only when constructing Depot.
function wrapCarton(prop,k) {
  const mesh = new THREE.Mesh(prop.parts[0].geo,prop.parts[0].mat);
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0,0,-k);
  const g = panel(.296,.264,[0,0,1,1],new THREE.Color(white),4)
    .rotateY(k<0?halfTurn:0).translate(0,.157,0);
  const p = g.attributes.position;
  for (let i=0;i<p.count;i++) {
    ray.ray.origin.set(p.getX(i),p.getY(i),k);
    const hit=ray.intersectObject(mesh,false)[0];
    if (!hit) return null;
    p.setZ(i, hit.point.z+k*.0045);
  }
  g.computeVertexNormals();
  return g;
}

// Keep labels upright and sample three different folds of the packing
// paper. The full print, arrows and address each have a different finish.
function printedWrap(wrap,style) {
  const [x,y,w,h,colour] = [
    [.508,.508,.484,.484,0xffe7c6],
    [.508,.533,.303,.425,0xb3bcad],
    [.637,.571,.355,.394,0xfffcf4],
  ][style];
  const g=wrap.clone(), {uv,color}=g.attributes;
  const tint=new THREE.Color(colour).multiplyScalar(style===2 ? 1.28 : 1);
  for (let i=0;i<uv.count;i++) {
    uv.setXY(i,x+w*uv.getX(i),1-y-h*(1-uv.getY(i)));
    color.setXYZ(i,tint.r,tint.g,tint.b);
  }
  return g;
}

function freightSkins(level, layer) {
  const map = level.freightAtlas;
  const panels = [], panes = [];
  // Flush door faces sit 4 mm above the existing steel panels, underneath
  // the four locking bars. Each handle closes toward the centre of its leaf.
  for (const [i,[x,y,z,yaw]] of level.freightDoors.entries()) {
    const world = new THREE.Matrix4().makeRotationY(yaw).setPosition(x,y,z);
    const blue = y>0 || i%4===0;
    const tint = new THREE.Color(blue ? 0xe1e8ff : 0xffebc6).multiplyScalar(1.54);
    if (map) panels.push(panel(2.23,2.37,[blue ? .006 : .506,.006,.488,.488],tint)
      .rotateY(right).translate(3.034,1.295,0).applyMatrix4(world));
    for (const k of sides) for (const t of sides) {
      const u=k*(.61+t*.3172);
      const cast=(y0,w,h,d,a,col)=>layer.add(new THREE.BoxGeometry(w,h,d)
        .translate(3.071,y0,u+a).applyMatrix4(world),col);
      cast(1.29,.042,2.39,.041,0,i%3===1?0xb4a694:0xe4ded0);
      cast(1.067,.048,.046,.249,-k*t*.116,zinc);
      // The bearing straps share the full-depth bar behind them.
      for (const h of [.253,2.325]) layer.add(new THREE.PlaneGeometry(.081,.075)
        .rotateY(right).translate(3.095,h,u).applyMatrix4(world),t===1 ? rust : grey);
    }
  }
  // Baked tint approximates the dull exterior and a brighter interior
  // view of the same pane. Mullions are part of the existing dark frame.
  for (const s of sides) {
    const z=s<0?-34:-36;
    for (let i=0;i<12;i++) for (let j=0;j<3;j++) {
      const u=z-2.75+.5*i, y=5.73+.82*j;
      const tone = [0xd8c9a7,0xccc9b1,0xb4bbb7,0x979890][(i*5+j*i)%4];
      if (!map) {
        layer.box(18*s,y,u,.409,.768,.457,tone,'light');
        continue;
      }
      for (const k of sides) {
        const exposure = k<0 ? 1.64 : .38;
        const tint = new THREE.Color(tone).multiplyScalar(exposure*(1+.18*Math.sin(397*i+95*j)));
        const a=.046*(i%4), b=.082*((i+2*j)%3);
        panes.push(panel(.457,.768,[.008+a,.508+b,.48-a,.48-b],tint)
          .rotateY(s*k*right).translate(s*(18+.209*k),y,u));
      }
    }
  }
  // Attach wrappings in the source mesh's local space. The cartons and
  // transversely loaded timber crates use different authoring axes.
  for (const key of ['cardboard','rackCrate']) {
    const prop=level.props?.[key];
    if (!prop) continue;
    const carton=key==='cardboard', {bb}=prop;
    const wraps=map && carton ? sides.map(k=>wrapCarton(prop,k)) : [];
    for (const part of prop.parts) {
      part.mat=part.mat.clone();
      part.mat.color.multiplyScalar(carton ? 1.38 : 2.35);
    }
    // Turn two opposite parcels on each four-box pallet around the
    // scanned bounds centre, preserving the footprint of the whole stack.
    const turn=new THREE.Matrix4().makeRotationY(halfTurn)
      .setPosition(prop.center.x*2,0,prop.center.z*2);
    for (const [i,m] of level.propInst[key].entries()) {
      if (m.elements[14]>-27) continue;
      if (carton && (i%4===1 || i%4===2)) m.multiply(turn);
      const top=bb.max.y;
      for (const k of sides) {
        const wrap=wraps[k<0 ? 0 : 1];
        const tint=new THREE.Color(i%3===2?0xffefdb:0xf2f4ef).multiplyScalar(1.35);
        if (wrap && i%3!==0) panels.push(printedWrap(wrap,Math.floor(i*2/3)%3).applyMatrix4(m));
        if (map && !carton && (i+k)%3!==0) {
          // Printed labels sit on the tapered side panels, inset from
          // both the bounding box and the thicker lid and bottom rails.
          panels.push(panel(.137,.145,[.824,.62,.155,.185],tint)
            .rotateY(k*right).rotateZ(k*.067).translate(k*.233,.25,i%2 ? .23 : -.18).applyMatrix4(m));
        }
      }
      if (!carton) {
        // Open U-shaped hoops follow the lid and fold down both sides.
        for (const k of sides) {
          const z=k*.373;
          const band=i%4===0 ? 0x587d5c : 0x968874;
          for (const side of sides) {
            const face=side<0?bb.min.x:bb.max.x;
            layer.add(new THREE.PlaneGeometry(.033,prop.size.y)
              .rotateY(side*right).translate(face+side*.004,prop.center.y,z).applyMatrix4(m),band);
          }
          layer.add(new THREE.PlaneGeometry(prop.size.x+.008,.033)
            .rotateX(-right).translate(prop.center.x,top+.002,z).applyMatrix4(m),band);
        }
      }
    }
  }
  if (panels.length) {
    const mat=new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.73});
    level.mats.applyUnify(mat,{grime:.22,wet:.5,rmin:.27,sat:.95,contact:.38,streaks:.48});
    batch(level,panels,mat,'freightPanels');
  }
  if (panes.length) batch(level,panes,new THREE.MeshBasicMaterial({map,vertexColors:true}),'freightGlass');
}

// Cable drops, pressings and safety plates are measured from the existing
// cabinet, door and bridge positions. Keep them off the walking surfaces.
function services(level,layer) {
  const sheet=document.createElement('canvas');
  sheet.width=sheet.height=512;
  const c=sheet.getContext('2d'), plates=[];
  c.fillStyle='#edaa27'; c.fillRect(0,0,512,256);
  c.fillStyle='#1f231f'; c.fillRect(4,4,184,184);
  c.fillStyle='#ffe5ac'; c.fillRect(8,8,176,176);
  c.fillStyle='#f8b82b'; c.strokeStyle='#271f1b'; c.lineWidth=8; c.lineJoin='round';
  c.beginPath(); c.moveTo(96,18); c.lineTo(158,124); c.lineTo(34,124);
  c.closePath(); c.fill(); c.stroke();
  c.fillStyle='#191617';
  c.beginPath(); c.moveTo(94,48); c.lineTo(111,48); c.lineTo(95,78);
  c.lineTo(111,78); c.lineTo(86,117); c.lineTo(94,87); c.lineTo(78,87);
  c.closePath(); c.fill();
  c.font='bold 29px sans-serif'; c.fillText('DANGER',26,159,140);
  c.fillRect(200,4,308,80); c.fillRect(200,94,308,80);
  c.fillStyle='#ffb130'; c.fillRect(203,7,302,74); c.fillRect(203,97,302,74);
  c.fillStyle='#1b1b16'; c.font='bold 50px sans-serif';
  c.fillText('SWL 5 TONNES',215,63,271); c.fillText('No. 4872',223,152,253);
  c.fillStyle='#172427'; c.fillRect(0,195,512,61);
  c.fillStyle='#e8ded0'; c.font='bold 37px monospace';
  c.fillText('NORTH YARD   /   INBOUND',9,239,489);
  const legend=(x,y,z,w,h,angle,cell)=>{
    const rect=[[.012,.024,.344,.686],[.397,.023,.59,.297],[.397,.379,.59,.286],[.008,.776,.978,.21]][cell];
    const [a,b,u,v]=rect;
    plates.push(panel(w,h,[a,b*.5,u,v*.5],new THREE.Color(white)).rotateY(angle).translate(x,y,z));
  };
  // Patch-painted registration codes give each closed box its own identity
  // on the doors and both sidewalls. Keep the old weight stencils visible.
  for (const [i,[x,y,z,yaw]] of level.freightDoors.entries()) {
    const u=i%4*128, v=256+Math.floor(i/4)*40;
    const code=String(3264807+((i*17051)%642591));
    c.fillStyle=['#263432','#563523','#3a4544','#4c322e'][i%4];
    c.fillRect(u,v,128,40);
    c.fillStyle=i%3===0 ? '#cdc59f' : '#e7dbba';
    c.font='bold 20px monospace';
    c.fillText('ILNU '+code,u+5,v+26,117);
    c.fillStyle='rgba(40,32,22,.32)';
    for (let j=0;j<34;j++) c.fillRect(u+(j*83+i*65)%123,v+(j*31+i*13)%37,1+j%4,1+j%2);
    const stamp=(w,h)=>panel(w,h,[(u+2)/512,(v+2)/512,124/512,36/512],new THREE.Color(white));
    const world=new THREE.Matrix4().makeRotationY(yaw).setPosition(x,y,z);
    plates.push(stamp(.882,.195).rotateY(right).translate(3.037,2.179,-.565).applyMatrix4(world));
    for (const k of sides) {
      plates.push(stamp(1.076,.291).rotateY(k<0?halfTurn:0)
        .translate(k*2.036,1.954,1.226*k).applyMatrix4(world));
    }
    if (i%3!==1) plates.push(stamp(.938,.255).rotateY(-right).translate(-3.037,2.085,.453).applyMatrix4(world));
  }
  const box=(x,y,z,w,h,d,col)=>layer.box(x,y,z,w,h,d,col);
  const pipe=(points,r,col)=>layer.pipe(points,r,col,'paint',6,points.length*2);
  for (const k of sides) {
    // Bright bridge channels with worn gussets and a looped festoon feed.
    const x=11.14+k*.48;
    legend(x+k*.156,6,-40.495,.786,.295,k*right,1);
    legend(x+k*.156,6,-36.166,.778,.295,k*right,2);
    box(x,6.33,-38.35,.46,.045,7.4,zinc);
    for (let i=0;i<5;i++) {
      const a=-41.62+i*.668;
      pipe([[x,5.658,a],[x,5.29,a+.074],[x,5.08+.104*Math.sin(i*1.45),a+.334],
        [x,5.29,a+.58],[x,5.658,a+.668]],.019,dark);
      box(x,5.63,a,.24,.12,.084,grey);
    }
    const side=11.14+k*.79;
    layer.rod([side,5.28,-37.28],[side+k*.13,5.28,-37.28],.285,zinc,'paint',12);
    layer.rod([side+k*.13,5.28,-37.28],[side+k*.172,5.28,-37.28],.166,grey,'paint',10);
    box(side,5.456,-37.616,.22,.41,.32,0x819397);
    // Tubular services below the south clerestory. A 5 m header
    // carries both drops over the raised shutter on the west side.
    layer.rod([-17.83,5.47+.131*k,-27.818],[17.83,5.47+.131*k,-27.818],.038,0x8c8371,'paint',6);
  }
  for (const n of [-15,-9,-3,3,9,15]) box(n,5.47,-27.717,.129,.457,.322,grey);
  for (const x of [-11,1,13]) {
    box(x,5.647,-27.795,.556,.82,.396,zinc);
    box(x,5.67,-28.007,.455,.72,.045,0xada998);
    legend(x,5.73,-28.032,.239,.239,halfTurn,0);
  }
  // Conduit enters the power panel via two gasketed junction boxes.
  for (const [a,z] of [[1,-41.34],[-1,-38.73]]) {
    for (let j=0;j<3;j++) {
      const u=z+.126*j*a;
      pipe([[32.315,.06,u],[32.315,2.82,u],[32.315,3.46-j*.125,u],
        [32.315,3.73-j*.125,u+.079*a],[32.315,3.78-j*.125,u+.36*a],
        [32.315,3.78-j*.125,-40]],.038,j===0?grey:zinc);
    }
    box(32.323,1.58,z+.126*a,.232,.676,.526,grey);
    layer.box(32.447,1.58,z+.126*a,.092,.618,.493,0xb7b6a6,'paint',.025);
    if (a>0) legend(32.496,1.607,z+.126*a,.262,.262,right,0);
    else for (let j=0;j<4;j++) box(32.495,1.656+.057*j,z+.126*a,.031,.025,.29,dark);
    level.decalA('leak2',new THREE.Vector3(32.269,.622,z+.126*a),
      new THREE.Vector3(1,0,0),.651,1.223,0,{lift:.005});
    for (const y of [.41,2.15,3.15]) box(32.333,y,z+.126*a,.117,.063,.411,rust);
  }
  // The central isolator has a pull, a status panel and a faded
  // inspection sticker. The high voltage symbol stays on the incoming feed.
  box(32.51,1.656,-40.414,.037,.291,.314,0xbdc3b0);
  for (let j=0;j<3;j++) box(32.531,1.714-.054*j,-40.414,.01,.022,.22,dark);
  box(32.532,1.77,-40.414,.01,.044,.227,0xbc3524);
  box(32.51,1.264,-40,.043,.087,1.274,grey);
  for (const u of [-40.622,-40.16]) box(32.53,1.735,u,.045,.371,.056,dark);

  // Exterior cable trunking, downspouts and seam flashings. Stay below
  // the working upper panes, and above the 3.6 m receiving clearance.
  for (const s of sides) {
    const z=s<0?-34:-36;
    box(s*18.218,9.087,-38,.321,.223,22.54,zinc);
    for (const k of sides) {
      const u=z+4.294*k;
      layer.rod([18.328*s,.113,u],[18.328*s,9.093,u],.105,zinc,'paint',9);
      for (const y of [.37,2.412,4.28,6.209,8.59]) box(s*18.285,y,u,.377,.126,.266,grey);
      box(18.22*s,1.627,u,.377,.843,.728,grey);
      box(18.419*s,1.627,u,.064,.789,.646,0xb1ac9d);
      if (k<0) legend(s*18.456,1.68,u,.34,.34,s*right,0);
      else box(s*18.463,1.672,u,.032,.218,.377,0x495246);
      level.decalA(k<0?'leak1':'leak3',new THREE.Vector3(s*18.152,2.218,u-.319),
        new THREE.Vector3(s,0,0),1.596,3.118,0,{lift:.007});
      const f=z+k*2.979;
      box(s*18.366,2.468,f,.107,.578,.419,grey);
      if (k>0) legend(s*18.424,2.468,f,.405,.537,s*right,0);
      for (let j=0;j<3;j++) {
        const h=3.367+j*.126;
        const end=k>0 ? -27.22 : -48.773;
        layer.rod([s*18.242,h,u],[s*18.242,h,end],.044,j===1?grey:zinc,'paint',7);
      }
      box(s*18.276,3.466,u+1.278*k,.249,.484,.111,grey);
      // Tie rods above the access canopy.
      pipe([[s*18.22,5.86,f],[s*19.581,5.16,f],[s*20.545,4.99,f]],.034,grey);
    }
    for (const u of [-47.531,-40.103,-32.19,-30.67,-27.785])
      box(s*18.184,4.832,u,.116,8.489,.133,0x928c80);
    box(18.282*s,8.061,z,.35,.152,6.641,grey);
    box(18.37*s,5.201,z,.36,.148,6.649,zinc);
    legend(s*18.704,4.356,z,2.94,.262,s*right,3);
  }
  const map=new THREE.CanvasTexture(sheet);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  batch(level,plates,new THREE.MeshStandardMaterial({map,roughness:.57,vertexColors:true}),'freightLegends');
}

// Keep markings inside the existing decal batches. A narrow fork truck
// takes the aisles, while the longer wheelbase outside swings into Receiving.
function crossings(level) {
  for (const z of [-35.25,-41.2,-28.9]) {
    for (let i=0;i<5;i++) {
      const x=5.33*(i-2), sweep=.196*Math.sin(.3*x+z);
      for (const k of sides) {
        const length=3.28+.946*Math.sin(4.5*i+z+1.7*k);
        level.groundDecal('tyre',x+k*.38,z+.707*k+sweep,length,.214,-.048*Math.cos(.3*x+z),{flip:i%2===0});
      }
    }
  }
  for (const [x,z,yaw] of [[23.4,-35.96,-.033],[29.1,-35.63,-.074],[34.6,-34.875,-.198],
    [40.1,-33.458,-.317],[45.1,-31.38,-.53]]) {
    for (const k of sides) {
      level.groundDecal('tyre',x+k*Math.sin(yaw),z+k*Math.cos(yaw),6.97,.57,yaw);
    }
  }
  for (const [x,z,w,spin,key] of [[23,-34.7,3.2,.28,'crack'],[31.5,-35.3,2.9,-.43,'patch'],
    [37,-32.2,3.9,1.32,'crack'],[39.1,-35.6,2.35,.31,'oil1'],[42.1,-34.5,2.2,-.7,'patch'],
    [34.6,-37.4,1.9,.18,'oil0'],[33.52,-31.6,1.5,.31,'oil0'],[45,-32.28,4.11,.434,'crack'],
    [8.1,-35.232,1.8,.71,'oil1'],[4.39,-34.66,1.69,1.38,'crack'],[-3.65,-36,1.816,.211,'oil1']]) {
    level.groundDecal(key,x,z,w,w*(key==='crack' ? .48 : .855),spin);
  }
}

// Sleeve the existing steel uprights. The open slots in each channel are
// indicated with inset marks on both long sides of the rack.
function rackChannels(layer) {
  for (const a of [-8,0,8]) for (const b of [-38.5,-32]) {
    for (const dx of [-3,0,3]) for (const k of sides) {
      const x=a+dx, z=b+k*.55;
      layer.box(x,1.511,z,.102,2.161,.105,dx===0 ? 0x426987 : 0x3876aa);
      for (let j=0;j<11;j++) {
        const y=.546+j*.177;
        if (Math.abs(y-1.31)<.104) continue;
        layer.add(new THREE.PlaneGeometry(.03,.061).rotateY(k<0 ? halfTurn : 0)
          .translate(x,y,z+k*.054),dark);
      }
      for (const y of [1.362,2.477])
        layer.box(x,y,z,.125,.133,.117,y<2 ? 0xe89743 : zinc);
    }
  }
}

// The wheel paths carry fine grit into the low spots on the receiving
// apron. Reuse the existing weather noise, including its Medium+ guard,
// so that exposed patches break up both the colour and the reflections.
function apronFinish(mat) {
  const compile=mat.onBeforeCompile;
  const cache=mat.customProgramCacheKey()+'|depotApron';
  mat.customProgramCacheKey=()=>cache;
  mat.onBeforeCompile=(shader,renderer)=>{
    compile.call(mat,shader,renderer);
    // Modify the field before the shared soaked edge and water tests.
    // Both thresholds belong to the weather shader.
    shader.fragmentShader=shader.fragmentShader.replace('soak = smoothstep(',`
      float yard = 1.0-smoothstep(.03,.09,P.y);
      float apron = smoothstep(16.0,22.0,P.x)*(1.0-smoothstep(-28.0,-24.0,P.z))*yard;
      float lane = smoothstep(51.2,52.0,P.x)*(1.0-smoothstep(57.7,58.2,P.x))
        * (1.0-smoothstep(16.0,17.0,abs(P.z))) * yard;
      // The concrete overlay sits 28 mm above bare ground. Ignore that
      // small height bias in the puddle mask where the materials meet.
      pf += lane * P.y * 1.5;
      float grit = clamp(.57*n2.r+.43*n2.g,0.0,1.0);
      float raised = smoothstep(.48,.64,grit)*(apron+lane);
      // Both breaks in the plinth interrupt the sheltered strip.
      float footing = smoothstep(1.33,1.63,min(abs(P.z+7.5),abs(P.z-9.0)));
      float edge = lane*footing*(1.0-smoothstep(51.99,52.54+.26*(n2.g-.5),P.x));
      pf += (apron+lane)*(.09*(.5-n2.a)+.06*(.5-n2.g))-.032*raised;
      pf -= .14*edge;
      wet *= 1.0-.22*raised-.26*edge;
      roughnessFactor = mix(roughnessFactor, .89, edge);
      diffuseColor.rgb *= (1.0+.21*raised)*(1.0-.31*edge);
      soak = smoothstep(`);
  };
}

// At the low preview sun angle the upper window beams reach the far
// wall. Add the broader indirect return from the south doors and high
// glazing to the concrete, fading the response under the pallet racks.
// The light colour and strength follow match conditions.
function hallFloor(level) {
  const mat=level.mats.get('concreteFloor');
  const compile=mat.onBeforeCompile;
  const cache=mat.customProgramCacheKey()+'|depotHallFloor';
  mat.customProgramCacheKey=()=>cache;
  mat.onBeforeCompile=(shader,renderer)=>{
    compile.call(mat,shader,renderer);
    // Retain the filtered fine wear channels already used for patina.
    shader.fragmentShader=shader.fragmentShader
      .replace('float patina =', 'vec2 scuffs = vec2(.5); float patina =')
      .replace('float wash =', 'scuffs = grain.ag; float wash =')
      .replace('uIndoorK = ind;',`
      vec2 footprint = min(fwidth(P.xz),vec2(.15));
      #if NUM_DIR_LIGHTS > 0
        if (uUnifyMode < .5 && P.z < -27.0 && ind > .0 && up > .5) {
          float depthIn = -27.0-P.z;
          float door = min(abs(P.x-8.0)/1.6,abs(P.x+9.0)/3.0);
          float opening = 1.0-smoothstep(.3,1.4+.23*depthIn,door);
          // Clerestory centres projected onto the floor of the aisle.
          vec4 dx = abs(vec4(P.x)-vec4(-15.0,-2.0,3.0,14.0));
          float bay = min(min(dx.x,dx.y),min(dx.z,dx.w));
          float paneGain = 1.0-smoothstep(.0,3.7,bay);
          float nearRack = min(abs(P.z+32.0),abs(P.z+38.5));
          float shelf = 1.0-smoothstep(.45,1.1,nearRack);
          shelf *= 1.0-smoothstep(2.82,3.49,min(abs(P.x),abs(abs(P.x)-8.0)));
          float skylight = opening*(1.0-smoothstep(.0,8.6,depthIn))
            + paneGain*.71*(1.0-smoothstep(.0,7.8,abs(depthIn-5.2)));
          float clearFloor = (1.0-.93*shelf)*ind*up;

          // Traffic darkens and polishes patches of concrete between
          // rough saw cuts. Fade the 12 mm edges under minification.
          vec2 cut = abs(fract(P.xz/vec2(3.3,3.55)+.5)-.5)*vec2(3.3,3.55);
          vec2 width = vec2(.012)+.61*footprint;
          vec2 seam = .012/width*(1.0-smoothstep(vec2(.0),width,cut));
          float joint = max(seam.x,seam.y);
          float polish = smoothstep(.32,.69,n2.g*.31+n2.a*.27+scuffs.y*.42);
          diffuseColor.rgb *= mix(vec3(1.),vec3(.64,.81,1.08)*
            (1.08-.46*polish)*(1.0-.66*joint),ind);
          roughnessFactor = mix(roughnessFactor,.34,polish*clearFloor);
          vec3 sun = directionalLights[0].color;
          uFillAcc += sun*clearFloor*skylight*vec3(.32,.34,.39);

          // Reflect the high east/west panes and the two aisle doors in
          // the trowelled finish. Trace each reflected ray to the wall.
          vec3 ray = P-cameraPosition;
          ray.y = -ray.y;
          float face = sign(ray.x);
          float hit = max(0.,18.-face*P.x)/max(.01,abs(ray.x));
          vec2 wall = P.zy+hit*ray.zy;
          // Scatter reflections with the scan normal and the grazed areas.
          vec2 slope = (vec4(normal,0.)*viewMatrix).xz;
          vec2 ripple = n2.rg-.5+(scuffs-.5)*vec2(2.35,2.14)+slope*3.1;
          vec2 frame = wall+vec2(35.+face,-6.55)+ripple;
          vec2 pane = 1.-smoothstep(vec2(2.25,.63),vec2(3.55,1.76),abs(frame));
          vec2 portal = 1.-smoothstep(vec2(1.1,1.),vec2(2.4,2.6),abs(frame+vec2(.0,4.89)));
          float spill = .67*pane.x*pane.y+portal.x*portal.y;
          // The low sun hits the opposite wall before it hits the floor.
          // The visible bright patch is a reflection of the sky beyond.
          float gloss = .19 + .86*smoothstep(.32,.72,scuffs.x+.4*slope.x);
          float sheen = (.07+.93*polish)*gloss*(1.-joint)*clearFloor;
          totalEmissiveRadiance += sun*vec3(.13,.177,.24)*sheen*spill;
        }
      #endif
      uIndoorK = ind;`);
  };
}

// Lift only the sawn lumber on the two rack rows. Preserve the deeper
// pockets under loads and the contrast between slats and support blocks.
function rackTimber(mat) {
  const compile=mat.onBeforeCompile;
  const cache=mat.customProgramCacheKey()+'|depotTimber';
  mat.customProgramCacheKey=()=>cache;
  mat.onBeforeCompile=(shader,renderer)=>{
    compile.call(mat,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('uIndoorK = ind;',`
      if (abs(P.x)<11.1 && P.y<2.6 && min(abs(P.z+32.),abs(P.z+38.5))<.71) {
        float face = max(abs(N.z),abs(N.x)*.74);
        float board = (.074+n2.g*.139)*(1.0-patina);
        diffuseColor.rgb = diffuseColor.rgb*1.48 + vec3(1.,.79,.54)*board*(.35+.65*face);
        uFillAcc += vec3(.16,.145,.13)*face;
      }
      uIndoorK = ind;`);
  };
}

export function dressFreight(level,layer) {
  freightSkins(level,layer);
  services(level,layer);
  crossings(level);
  rackChannels(layer);
  for (const surface of ['ground','concreteDirty','asphalt']) apronFinish(level.mats.get(surface));
  for (const surface of ['planks','woodDark']) rackTimber(level.mats.get(surface));
  hallFloor(level);
}
