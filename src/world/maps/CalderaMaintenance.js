// A single lit sheet of labels and surface marks. The fine
// print faces the same way as the piece it is fastened to. Positions are
// supplied at that surface, leaving the depth offset to the material.
import * as THREE from 'three';

// Three pitches of welded mesh per tile. Keep each edge inside the rolled
// intake lip (inner radius 473 mm, outer radius 544 mm). The guard and
// its rim are static. The rotor is free to turn on the other side.
function screen(tile) {
  const positions=[], uv=[], indices=[];
  for(let i=-11;i<=11;i++) for(let j=-11;j<=11;j++) {
    if(Math.hypot(i,j)*tile>.506) continue;
    const k=positions.length/3;
    for(let t=0;t<=1;t++) for(let s=0;s<=1;s++) {
      positions.push((i+s-.5)*tile,(j+t-.5)*tile,0);
      uv.push(s,t);
    }
    indices.push(k,k+1,k+3,k,k+3,k+2);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function plantMarks(level) {
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d'), cells = new Map();
  let seed = 4702;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const ink = '#18262a', paper = '#f6ebcf', red = '#b1331c', biro = '#214782';
  const rect = (x,y,w,h,color) => { c.fillStyle=color; c.fillRect(x,y,w,h); };
  function text(word,x,y,px,color=ink,font='bold monospace',width=500) {
    c.fillStyle = color;
    c.font = font.replace(' ', ' '+px+'px ');
    c.fillText(word,x,y,width);
  }
  function line(x,y,u,v,w,color) {
    c.strokeStyle=color; c.lineWidth=w;
    c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); c.stroke();
  }
  function cell(name, x,y,w,h, draw) {
    cells.set(name,[x,y,w,h]);
    c.save(); c.translate(x,y);
    c.beginPath(); c.rect(0,0,w,h); c.clip();
    draw();
    c.restore();
  }
  function age(w,h) {
    for(let i=0;i<w*h/55;i++) {
      const x=rand()*w, y=rand()*h, edge=Math.min(x,y,w-x,h-y);
      rect(x,y,1+rand()**5*(edge<9?15:4),0.6+rand()*2,
        i%3===0?'#fff7d942':edge<9?'#30211777':'#40352729');
    }
  }

  // 0–16 bar, 80 divisions over a 270° sweep. A physical pointer sits
  // above this dial so its height and shadow survive an oblique view.
  cell('gauge',0,0,352,352,()=>{
    c.translate(176,176);
    const rim = c.createRadialGradient(-15,20,76,0,0,176);
    rim.addColorStop(0,'#e7e1c6'); rim.addColorStop(0.78,'#c5bd9e'); rim.addColorStop(1,'#595443');
    rect(-176,-176,352,352,rim);
    c.textAlign='center';
    for(let j=0;j<=80;j++) {
      const a=(j/80-0.5)*Math.PI*1.5, x=Math.sin(a), y=-Math.cos(a);
      const major=j%10===0, minor=j%5===0, color=j>=65?red:ink;
      const r=major?114:minor?124:138;
      line(x*r,y*r,x*151,y*151,major?10:minor?4.8:2.25,color);
      if (major) text(j/5,x*101,y*101+10,28,color,'bold sans-serif');
    }
    c.beginPath(); c.arc(0,0,156,-0.098,0.785); c.lineWidth=12; c.strokeStyle=red; c.stroke();
    text('bar',0,-39,25);
    text('CALDERA',0,67,19,ink,'bold sans-serif');
    text('EN 837-1',0,90,13);
    text('CL 1.6',0,111,13);
    c.translate(-176,-176);
    age(352,352);
  });

  // The same job number appears on the clipped log and the tied card.
  cell('ticket',352,0,200,352,()=>{
    rect(0,0,200,352,'#dec997');
    rect(9,10,182,332,'#f5e8c4');
    rect(9,55,182,64,red);
    text('SERVICE',16,101,40,paper,'bold sans-serif',168);
    text('WO  0472',17,155,31);
    text('RETURN  /  2B',18,186,20);
    rect(18,197,162,2,ink);
    text('Check seal',15,232,29,biro,'italic serif',166);
    text('18:00   R.V.',18,267,27,biro,'italic serif',166);
    for(let i=0;i<65;i++) rect(20+i*2.45,287,rand()*2+0.4,34,ink);
    age(200,352);
  });
  for (let j=0;j<2;j++) cell('plate'+j,552,120*j,472,120,()=>{
    rect(0,0,472,120,'#b7b69e');
    rect(7,6,458,108,ink);
    rect(18,19,114,83,j?'#eec562':'#8ac1bd');
    text(j?'T2':'T1',33,86,69,ink,'bold sans-serif');
    text('CALDERA / TURBINE',146,48,26,paper,'bold monospace',288);
    rect(144,57,300,2,paper);
    text('S/N   '+(j?'0507-B':'0216-A')+'   •   25 MW',146,90,20,paper,'bold monospace',288);
    age(472,120);
  });
  cell('hot',552,240,472,112,()=>{
    rect(0,0,472,112,'#f9c653');
    for(let i=0;i<3;i++) line(31*i,112,31*i+52,0,15,ink);
    text('HOT RETURN',137,72,43,ink,'bold sans-serif',310);
    age(472,112);
  });

  cell('log',0,352,480,672,()=>{
    const shade=c.createLinearGradient(0,0,340,672);
    shade.addColorStop(0,'#d8cba7'); shade.addColorStop(0.44,'#fffae2'); shade.addColorStop(1,'#cfbf97');
    rect(0,0,480,672,shade);
    text('FORM 17',21,44,18); text('REV 4',392,44,18);
    rect(18,68,444,61,'#254454');
    text('SHIFT LOG',31,112,43,paper,'bold sans-serif');
    text('02',384,112,48,paper);
    text('TURBINE HALL   /   RETURN 2B',24,163,23);
    rect(22,183,436,38,'#baad8a');
    text('TIME     bar    °C    CHECK   BY',31,210,21);
    for (const x of [22,123,212,285,380,457]) rect(x,183,1.6,272,ink);
    for(let i=0;i<=6;i++) {
      const y=221+i*39;
      rect(22,y,436,1.5,ink);
      if (i>=5) continue;
      const by=i<3?'AU':'RV';
      text((8+i*2)+':00',35+rand()*5,y+30,27,biro,'italic serif');
      text([9.8,9.7,10.1,10.2,10.6][i].toFixed(1),133+rand()*6,y+28,27,biro,'italic serif');
      text([81,81,83,84,86][i],228,y+30,26,biro,'italic serif');
      text(by,394,y+27,27,biro,'italic serif');
      line(308,y+16,318,y+26,4,biro);
      line(318,y+26,347+rand()*20,y+2,4,biro);
    }
    text('WORK ORDER    0472',25,490,24,red);
    for (const y of [537,578,619]) rect(24,y,428,1,'#476477');
    c.save(); c.translate(36,536); c.rotate(-0.042);
    text('Oil at flange again.',0,0,36,biro,'italic serif');
    text('Check seal at 18:00',14,40,36,biro,'italic serif');
    c.restore();
    c.save(); c.translate(310,591); c.rotate(-0.15);
    c.strokeStyle=red; c.lineWidth=4; c.strokeRect(0,0,146,50);
    text('RECHECK',7,35,31,red,'bold sans-serif',130);
    c.restore();
    c.beginPath(); c.arc(463,430,79,1.8,4.14);
    c.strokeStyle='#89550e55'; c.lineWidth=6; c.stroke();
    for (let i=0;i<26;i++) rect(443-rand()*48,420+rand()*102,rand()*5,rand()*5,'#77330f50');
    line(1,355,479,351,6,'#70552e24');
    line(1,357,479,353,2,'#fff5cf8f');
    age(480,672);
  });

  // Streaks start at the top edge under a pipe or casting. Scuffs cluster
  // around the leading edge of the tread and become finer away from it.
  cell('runoff',480,352,272,384,()=>{
    for(let i=0;i<68;i++) {
      const x=135+(rand()-rand())*118, length=332*rand()**2+12, drift=rand()*18-7;
      const w=rand()*7+2;
      c.globalAlpha=0.15+0.65*Math.max(0,1-Math.abs(x-135)/99);
      const fade = c.createLinearGradient(0,0,0,length);
      fade.addColorStop(0,i%5?'#53361eb0':'#ab5d279c');
      fade.addColorStop(0.72,'#71381e36'); fade.addColorStop(1,'#86482100');
      line(x,0,x+drift,length,w,fade);
      if (i%3===0) line(x-1,0,x+drift,length*0.96,1.6,'#47291766');
    }
    c.globalAlpha=0.47;
    for(let i=0;i<750;i++) rect(133+(rand()-rand())*107,rand()**3*303,rand()*3,rand()*6,'#ab572a6e');
  });
  cell('grease',752,352,272,384,()=>{
    for(let i=0;i<105;i++) {
      const x=130+(rand()-rand())*88, y=170+(rand()-rand())*120;
      const r=rand()*42+10, gradient=c.createRadialGradient(x,y,0,x,y,r);
      gradient.addColorStop(0,'#261b14a0'); gradient.addColorStop(1,'#24151400');
      rect(x-r,y-r,2*r,2*r,gradient);
    }
    for(let i=0;i<520;i++) {
      c.fillStyle=i%3?'#1d1815af':'#98531aa2';
      c.beginPath(); c.arc(130+(rand()-rand())*120,186+(rand()-rand())*170,rand()**4*5+1,0,2*Math.PI); c.fill();
    }
  });
  cell('scrape',480,736,544,144,()=>{
    for(let i=0;i<175;i++) {
      const x=25+rand()*410, y=72+(rand()-rand())*54;
      const length=3+rand()**4*84, w=1+rand()**3*6;
      line(x,y,x+length,y-length*0.11,w+1.5,'#2e2319a5');
      line(x,y+2,x+length*0.8,y+2-length*0.1,w,i%3?'#a79a8799':'#d1c8adc9');
    }
  });
  cell('note',480,880,288,144,()=>{
    rect(0,0,288,144,'#edd281');
    text('Return line',16,51,42,biro,'italic serif');
    text('2B  /  18:00',26,106,40,biro,'italic serif');
    line(11,114,228,108,3,biro);
    age(288,144);
  });
  // At the gallery each wire projects to 0.19 px. Filter the 2.6 mm
  // mesh at 14.8 mm pitch on the same sheet as the dials. Give each
  // edge 40 extra texels of periodic bleed for the downsampled levels.
  cell('screen',832,896,128,128,()=>{
    for(let n=0;n<=128;n+=16) rect(n-1.4,0,2.8,128,'#344149');
    for(let n=0;n<=128;n+=16) {
      rect(0,n-1.4,128,2.8,'#344149');
      rect(0,n-1.3,128,.5,'#687477');
    }
  });
  cells.set('screen',[869,933,54,54]);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({
    map, roughness: 0.79, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  material.name = 'calderaMaintenance';
  level.mats.applyUnify(material, { grime: 0.13, wet: 0.23, rmin: 0.32, sat: 1, contact: 0.3, alphaOK: true });
  return (name, position, w,h, yaw=0, spin=0, flat=false) => {
    const g = name==='screen' ? screen(w) : name==='gauge' ? new THREE.CircleGeometry(w/2,32) : new THREE.PlaneGeometry(w,h);
    const [x,y,width,height]=cells.get(name), uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(x+3+(width-6)*uv.getX(i))/size,1-(y+3+(height-6)*(1-uv.getY(i)))/size);
    }
    g.rotateZ(spin);
    if (flat) g.rotateX(-Math.PI/2);
    level.mesh(material,g.rotateY(yaw).translate(...position),{cast:false});
  };
}
