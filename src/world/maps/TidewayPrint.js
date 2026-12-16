// The last 128 rows of the existing timetable atlas hold the miniature
// carriage interiors and platform markings. All dimensions here are texels.
export function platformPrint(ctx, tile, rect, type) {
  let seed = 14073;
  const random = () => ((seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296);
  function wash(x,y,w,h,colors,horizontal=false) {
    const g=ctx.createLinearGradient(x,y,x+(horizontal?w:0),y+(horizontal?0:h));
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    rect(x,y,w,h,g);
  }
  for(let i=0;i<5;i++) tile('car'+i,128*i,1920,128,128,()=>{
    const door=i===2;
    const amber=i===1||i===4;
    wash(0,0,128,128,['#192339','#8d9fa3','#4f5f66','#142132']);
    rect(0,11,128,5,amber?'#ffeec9':'#c5e5ee');
    rect(0,19,128,3,'#172936');
    for(let j=0;j<3;j++) {
      const u=4+j*42;
      rect(u,24,37,12,['#35485c','#94675d','#4b7a8c'][(j+i)%3]);
      rect(u+3,26,7,8,'#ffe5be');
      rect(u+13,27,18,2,'#c3c8bf');
      rect(u+13,31,8,1,'#c3c8bf');
    }
    rect(0,39,128,48,'#13212c');
    for(let j=0;j<2;j++){
      const x=6+60*j;
      wash(x,43,55,40,['#133446','#365063','#152332']);
      for(let k=0;k<9;k++) rect(x+random()*50,49+random()*22,1+random()*4,2,random()>.5?'#daaf8a':'#75a6b4');
      rect(x,54,55,2,'#17222a');
    }
    if (door) {
      rect(59,22,10,106,'#22313d');
      rect(63,22,2,106,'#bac4ba');
      rect(0,83,128,6,'#cfa263');
    } else {
      rect(0,89,128,39,'#202331');
      for(let j=0;j<3;j++) {
        const x=j*42+1;
        wash(x,90,39,33,amber?['#9f5153','#743e4a','#34263b']:['#46818c','#33546b','#1b2c43']);
        wash(x,90,39,33,['#050e20b0','#75839129','#7693a124','#03121db0'],true);
        rect(x+2,91,35,2,'#dae4df4a');
        rect(x+3,93,33,11,'#18142280');
        wash(x+3,93,33,8,['#695c53','#ccbb99','#c3b9a7','#978971','#645547'],true);
        rect(x+6,93,27,1,'#f0e2c2');
        for(const inset of [5,32]) rect(x+inset,103,1,20,'#0b172066');
      }
    }
    for (const x of [12+i*4,114-i*3]) wash(x,18,4,110,['#28303d','#d9be83','#394550'],true);
    // Slanted reflections and a few condensed drops. The window seal and
    // grips project in front, so they occlude this rear layer as the eye moves.
    ctx.save();
    ctx.transform(1,0,-0.43,1,0,0);
    for (let j=0;j<4;j++) rect(20+i*7+j*13,0,j===0?11:3,128,'#c1f3ff16');
    ctx.restore();
    for(let j=0;j<96;j++) {
      const x=4+random()*120,y=4+random()*120;
      rect(x,y,0.95,random()*3,'#10273988');
      rect(x,y,0.75,0.8,'#f3fffd91');
    }
    wash(0,0,128,128,['#08192bc0','#13324221','#15344540','#10223588']);
  });
  tile('step',640,1920,384,128,()=>{
    rect(0,0,384,128,'#b69a52');
    for(let x=0;x<384;x+=128) {
      rect(x,0,4,128,'#56453a');
      for(let i=0;i<5;i++) for(let j=0;j<5;j++){
        const a=x+18+i*23,b=18+j*23;
        for(const [r,y,c] of [[7,2,'#736037'],[6,-1,'#e7c66a'],[5,0,'#c8a550']]) {
          ctx.beginPath();ctx.arc(a,b+y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();
        }
      }
    }
    for(let i=0;i<850;i++) rect(random()*384,random()*128,1+random()**5*7,1.7,'#3a332855');
    rect(0,0,384,4,'#514838'); rect(0,124,384,4,'#514838');
  });
  tile('queue',1024,1920,512,128,()=>{
    rect(0,0,512,128,'#cec3ab');
    rect(6,6,500,116,'#972e4b');
    type('03   /   BOARD HERE',26,83,54,'#eee4cb',453);
    for(let i=0;i<1350;i++) rect(random()*512,random()*128,1+random()**5*15,random()*3,'#211e2988');
  });
  tile('priority',1536,1920,256,128,()=>{
    rect(4,4,248,120,'#f7f4db'); rect(7,7,242,47,'#12617b');
    type('PRIORITY',18,43,36,'#ffffdc',211);
    type('SEATING',18,102,44,'#15374b',211);
  });
  tile('bean',1792,1920,256,128,()=>{
    wash(0,0,256,128,['#3e1920','#bc6c36','#572825']);
    rect(12,12,232,104,'#291822'); rect(12,91,232,3,'#d8a06e');
    type('MOON',31,76,64,'#fed6a1',190);
    type('HOUSE   /   ROAST',31,110,14,'#ffd3c7',190);
  });
}

// Four smaller travel prints occupy the old beach pass cell. The full-size
// timetable, route and café artwork keep their original resolution.
export function travelPrints(ctx,tile,rect,type) {
  const circle = (x,y,r,tint) => {
    ctx.fillStyle=tint;
    ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
  };
  const gold='#ffe3a3', navy='#101f37', coral='#fb6452';
  tile('ad4',768,896,256,512,()=>{
    const bg=ctx.createLinearGradient(0,0,210,512);
    bg.addColorStop(0,'#a71d3a'); bg.addColorStop(1,'#ec673d');
    rect(0,0,256,512,bg);
    type('T  /  EAST BANK',17,36,16,gold,218);
    type('JAZZ',12,116,88,gold,229);
    type('NIGHT  /  20:30',18,150,22,gold,221);
    circle(95,324,144,navy);
    for(let j=0;j<35;j++){
      ctx.strokeStyle=j%5?'#3a4457':'#607287';
      ctx.beginPath();ctx.arc(95,324,49+j*2.62,0,Math.PI*2);ctx.stroke();
    }
    circle(95,324,46,gold);circle(95,324,7,navy);
    ctx.save();ctx.translate(220,160);ctx.rotate(0.24);
    rect(-5,0,10,194,gold);rect(-10,177,20,43,coral);circle(0,0,16,navy);
    ctx.restore();
    type('DOCKSIDE   /   LIVE',16,489,19,gold,220);
  });
  tile('ad5',512,1408,256,512,()=>{
    rect(0,0,256,512,'#8fdacc');
    type('T  /  NORTH LIGHT',16,34,16,navy,218);
    type('AURORA',14,108,67,navy,224);
    type('Northern crossing',16,138,22,navy,223);
    circle(159,251,72,'#eff8d2');
    for(let i=0;i<4;i++){
      ctx.fillStyle=['#539ba1','#337688','#244965',navy][i];ctx.beginPath();
      for(let j=0;j<36;j++){
        const y=305+i*34+38*Math.sin(j*0.19+2*i)+12*Math.sin(j*1.6+i*1.4);
        ctx.lineTo(j*8,y);
      }
      ctx.lineTo(256,512);ctx.lineTo(0,512);ctx.closePath();ctx.fill();
    }
    type('OVERNIGHT   /   22:20',16,486,17,'#e5f4ef',218);
  });
  tile('ad6',768,1408,256,512,()=>{
    rect(0,0,256,512,'#172745');
    type('T  /  OLD PORT',17,37,16,gold,216);
    type('PALACE',12,113,74,gold,233);
    type('Evening gardens',17,146,23,'#ffd8b3',219);
    circle(128,281,95,coral);
    for(let i=-2;i<=2;i++){
      const x=128+46*i,h=224+Math.abs(i)*36;
      rect(x-19,h,38,242,navy);
      for(let j=0;j<5;j++)rect(x-22+j*4,h-4-j*6,44-j*8,7,navy);
      rect(x-1,h-56,2,35,gold);
      for(let j=0;j<3;j++)rect(x-12+j*10,h+10,4,15,gold);
    }
    for(let i=0;i<19;i++) rect(15+(i*37)%106,387+i*3,37+(17*i)%87,1.6,i%2?coral:gold);
    type('GARDEN PASS  /  04',19,483,19,gold,219);
  });
}
