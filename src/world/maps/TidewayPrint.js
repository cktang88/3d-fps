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
    // Fluorescent spill on the headlining fades above the seat backs.
    wash(0,0,128,128,['#e7bd7436','#eed09328','#15344526','#10223570']);
    wash(0,6,128,28,['#ffdb9133','#fffbe480','#ffdb9111','#ffdb9100']);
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

// Non-luminous printing. One extra 1K sheet for the whole terminal, separate
// from the backlit destination boards so scratches and torn edges can fade
// into the scan underneath. Atlas coordinates below are in pixels.
export function stationPaperwork() {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 1024;
  const c = sheet.getContext('2d'), cells = {};
  let state = 981454;
  const rand = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296;
  const navy = '#10273a', cream = '#f4e8c7', white = '#f7fbf7', gold = '#ffb534';
  function cell(id, x, y, w, h, draw) {
    cells[id] = [x, y, w, h];
    c.save();
    c.translate(x, y);
    c.beginPath(); c.rect(0, 0, w, h); c.clip();
    draw();
    c.restore();
  }
  function rect(x, y, w, h, color) {
    c.fillStyle = color; c.fillRect(x, y, w, h);
  }
  function label(text, x, y, size, color = navy, width = 360, font = 'bold') {
    c.fillStyle = color; c.font = font + ' ' + size + 'px sans-serif';
    c.fillText(text, x, y, width);
  }
  function wash(x, y, w, h, stops, across = false) {
    const g = c.createLinearGradient(x, y, x + (across ? w : 0), y + (across ? 0 : h));
    stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color));
    rect(x, y, w, h, g);
  }
  function disc(x, y, r, color) {
    c.fillStyle = color;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  function line(x, y, u, v, width, color) {
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke();
  }
  function grit(w, h, count) {
    for (let i = 0; i < count; i++) {
      rect(rand() * w, rand() * h, 0.4 + rand() ** 4 * 3, 0.7 + rand() * 1.3, i % 3 ? '#1a131239' : '#fff3d755');
    }
  }
  // Broken paint, a dark primer and a light exposed edge follow the same
  // motion. Chips cluster at the point of impact, tapering along the scratch.
  function abrasion(x, y, span, angle, count) {
    c.save(); c.translate(x, y); c.rotate(angle);
    for (let j = 0; j < count; j++) {
      const u = rand() ** 2, v = (rand() - 0.5) * 23 * (1.1 - u);
      const length = (0.004 + rand() ** 5 * 0.47) * span * (1 - u);
      const depth = (0.5 + rand() ** 3 * 3) * (1 - u);
      const offset = (rand() - 0.5) * length * 0.12;
      line(u * span, v, u * span + length, v + offset, depth + 1, '#2b211daf');
      line(u * span, v + 1, u * span + length, v + offset + 1, depth, j % 5 ? '#cdc4abac' : '#e2a2788a');
    }
    c.restore();
  }

  cell('fare', 0, 0, 384, 640, () => {
    wash(0, 0, 384, 640, ['#768188', '#bbbfba', '#abb5b4', '#d4d1c4', '#737a7f'], true);
    rect(6, 6, 372, 176, navy);
    rect(7, 7, 370, 7, '#48cbcc');
    label('T /  TIDEWAY    •    SELF SERVICE', 25, 47, 17, '#75d8d7', 332);
    label('Tickets', 20, 116, 74, white, 327);
    label('FERRY    /    TRAM    /    DAY PASS', 26, 155, 18, gold, 332);
    // The upper observation slit sits below the canopy, clear of the LCD.
    rect(8, 184, 368, 3, '#505357');
    for (let j = 0; j < 24; j++) rect(24 + 6 * j, 200, 3, 19, '#1c2e39');
    label('ASSISTANCE  •  610', 210, 216, 14);
    wash(17, 238, 254, 191, ['#24333a', '#85959a', '#eeeee3']);
    rect(24, 245, 240, 177, '#08131c');
    wash(31, 252, 226, 163, ['#23526a', '#103044', '#122537']);
    label('Pier 06', 41, 281, 24, white);
    label('19:42', 199, 280, 16, '#8bf6fa');
    label('Select a ticket', 41, 305, 14, white);
    for (const [i, text] of ['Single', 'Return', 'Day pass'].entries()) {
      const row = 314 + i * 28;
      rect(40, row, 207, 24, i === 1 ? '#2084a4' : '#38647b');
      label(text, 48, row + 18, 15, white);
      label(['2.50', '4.00', '6.50'][i], 196, row + 18, 15, white);
    }
    for (let j = 0; j < 80; j++) rect(31, 252 + j * 2, 226, 1, '#00000019');
    label('PAYMENT', 278, 251, 14, navy, 87);
    rect(276, 260, 91, 39, '#758583');
    rect(279, 262, 85, 35, navy);
    label('CARD', 297, 287, 17, white);
    for (let j = 0; j < 12; j++) {
      const x = 280 + j % 3 * 28, y = 310 + Math.floor(j / 3) * 29;
      rect(x, y, 26, 27, navy);
      wash(x + 1, y + 1, 24, 24, ['#f9fff6', '#c9c8b7', '#8a928c']);
      label('123456789×0›'[j], x + 8, y + 19, 17, j === 9 ? '#ab2519' : navy);
    }
    rect(18, 448, 348, 128, '#102738');
    label('TAP CARD', 33, 482, 25, white);
    label('Hold until tone', 33, 508, 16, '#b4dcdf');
    for (let j = 0; j < 5; j++) label('›', 38 + j * 27, 550, 31, gold);
    label('COLLECT TICKETS BELOW', 34, 614, 20, navy, 306);
    label('↓', 322, 619, 34);
    for (const x of [13, 371]) for (const y of [194, 435, 588, 628]) {
      disc(x, y, 4, '#5a6464'); disc(x + 0.6, y + 1, 3, '#d5cdb7');
      line(x - 1, y - 1, x + 2, y + 2, 1.5, '#3d4245');
    }
    wash(0, 0, 384, 640, ['#2b170c63', '#26190600', '#26190600', '#26190600', '#25170e64']);
    abrasion(9, 453, 64, 0.15, 37);
    abrasion(376, 569, 105, -2.94, 28);
    grit(384, 640, 3900);
  });
  cell('spray', 384, 0, 640, 224, () => {
    wash(0, 0, 640, 224, ['#21140e88', '#21140e0b', '#21140e00', '#2b221c48', '#131519d7']);
    // Road salt dries at the lower lip. A second, finer layer shoots up
    // from behind each wheel and catches in the join below the window.
    for (let i = 0; i < 79; i++) {
      const x = rand() * 640, h = 3 + rand() ** 3 * 206;
      wash(x, 0, 1 + rand() ** 3 * 12, h, ['#130e0d6b', '#44332409']);
      if (i % 6 === 0) wash(x + 2, 0, 1.4, h + 5, ['#d2af8544', '#bd915700']);
    }
    for (let j = 0; j < 5600; j++) {
      const x = rand() * 640, y = 224 - rand() ** 2.7 * (109 + 52 * Math.cos(x / 31));
      const r = 0.35 + rand() ** 4 * 2.4;
      disc(x, y, r, j % 5 ? '#180f0a6e' : '#d4bd985a');
    }
    abrasion(156, 93, 249, -0.064, 53);
    abrasion(185, 109, 132, -0.071, 17);
    abrasion(543, 176, 152, -3.19, 52);
    grit(640, 224, 2700);
  });
  cell('drizzle', 384, 224, 320, 288, () => {
    wash(0, 0, 320, 288, ['#140f13ae', '#41688808', '#779cbb0c', '#0c0c1e83']);
    for (let j = 0; j < 5; j++) line(122 + j * 11, 0, -15 + j * 11, 288, j ? 2 : 18, '#e6ffe815');
    for (let j = 0; j < 440; j++) {
      const x = 4 + rand() * 312, y = 4 + rand() * 280;
      const r = 0.6 + rand() ** 4 * 1.95;
      if (j % 11 === 0) wash(x - r / 2, y - 63, r, 63, ['#07152900', '#050e196d']);
      disc(x, y, r, '#03111f86'); disc(x, y + r * 0.53, r * 0.61, '#c2f2ff94');
    }
  });
  cell('paper', 704, 224, 320, 288, () => {
    rect(0, 0, 320, 288, '#ddd5bc');
    rect(8, 11, 304, 4, navy);
    label('THE QUAY', 12, 67, 55, navy, 281, '900');
    rect(9, 77, 302, 14, '#902c26');
    label('LATE EDITION     /     PORT NEWS      •      TUESDAY     /     1.20', 16, 87, 9, white, 284);
    label('Last boat to Lumen', 12, 125, 29, navy, 287);
    wash(12, 135, 189, 90, ['#456376', '#c4a78e', '#194158']);
    disc(152, 157, 15, '#f5ca82');
    rect(58, 162, 16, 27, navy); rect(42, 176, 98, 15, navy);
    rect(29, 189, 140, 13, navy); line(159, 201, 177, 184, 7, navy);
    for (let i = 0; i < 12; i++) rect(48 + i * 7, 179, 4, 4, cream);
    for (let i = 0; i < 20; i++) rect(17 + rand() * 126, 206 + rand() * 18, 3 + rand() * 51, 1, cream);
    for (let j = 0; j < 3; j++) for (let i = j < 2 ? 19 : 0; i < 29; i++) {
      rect(12 + j * 100, 135 + i * 5, 58 + rand() * 34, 2.5, '#172a34cc');
    }
    wash(0, 0, 320, 288, ['#00000000', '#00000000', '#3c2c2149', '#f3ecc755', '#00000000'], true);
    grit(320, 288, 2100);
  });
  cell('flysheets', 384, 512, 256, 384, () => {
    // Torn booking flyers cover the remains of an older show bill. The
    // lower two layers are only visible along the irregular, fibrous tear.
    c.translate(14, 10); c.rotate(0.083);
    rect(17, 0, 205, 329, '#88624f');
    rect(21, 3, 197, 322, '#e79543');
    label('DANCE', 26, 63, 52, navy, 180);
    for (let j = 0; j < 8; j++) rect(24, 219 + j * 12, 184, 4, '#652823');
    c.rotate(-0.14); c.translate(-12, 15);
    const tear = y => {
      c.beginPath(); c.moveTo(0, 12); c.lineTo(219, 12);
      for (let j = 219; j >= 0; j -= 2) c.lineTo(j, y + 15 * Math.cos(j * 0.11) + 27 * Math.sin(j * 0.041) + rand() * 19);
      c.closePath();
    };
    tear(254); c.fillStyle = '#cec6ac'; c.fill();
    c.save(); tear(239); c.clip();
    rect(6, 17, 206, 302, '#2c3346');
    label('EAST BANK  /  PIER 8', 15, 43, 15, '#c69971', 188);
    label('TIDAL', 12, 107, 67, '#ff8e64', 189, '900');
    label('SESSIONS', 15, 143, 33, white, 184);
    for (let i = 0; i < 23; i++) line(17 + 8 * i, 151, 17 + 8 * i, 219 + 35 * Math.sin(i / 3), 5, '#7093a0');
    label('SAT  /  17 AUG', 15, 248, 22, cream, 177);
    c.restore();
    for (const x of [8, 177]) rect(x, -3, 31, 35, '#cfbd8ca1');
    abrasion(48, 84, 59, -0.58, 14);
    grit(218, 303, 1130);
  });
  cell('repair', 640, 512, 256, 256, () => {
    c.translate(17, 16); c.rotate(-0.021);
    wash(3, 6, 217, 220, ['#aa865e','#e7dba9','#ecdfb8','#dec993','#a98961']);
    rect(12, 16, 199, 35, '#aa3924');
    label('SERVICE NOTICE', 19, 42, 22, white, 186);
    label('CARD ONLY', 13, 89, 34, navy, 194);
    label('Coin unit under repair', 17, 116, 17, navy, 190);
    label('Use the next machine', 17, 141, 15, navy, 182);
    label('for cash payments.', 17, 159, 15, navy, 182);
    label('TW-2198    /   08 AUG', 16, 202, 15, navy, 176, 'italic');
    for (const x of [11, 156]) rect(x, -10, 48, 46, '#b29e739e');
    rect(8, 121, 201, 2, '#3d2c233e');
    grit(213, 223, 1280);
  });
  cell('slip', 896, 512, 128, 256, () => {
    rect(0, 0, 128, 256, '#bcaf96');
    label('MOON', 9, 32, 31, navy, 110);
    label('ORDER    128', 9, 55, 16, navy, 110);
    rect(10, 64, 108, 1, navy);
    for (const [i, row] of ['2  FLAT WHITE', '1  COLD BREW', '1  CUSTARD', '', 'TOTAL    13.50', 'CARD   •••• 9104', '19:38:52'].entries()) {
      label(row, 10, 82 + i * 17, 12, '#1f2830', 108);
    }
    for (let i = 0; i < 36; i++) rect(10 + i * 3, 208, 1 + rand() * 2, 28, navy);
    wash(0, 0, 128, 256, ['#17273500', '#17273519', '#ffffff3f', '#17273500']);
    grit(128, 256, 460);
  });
  cell('spill', 0, 640, 384, 256, () => {
    for (const [x, y, a] of [[91, 133, 0.5], [104, 125, 2.8], [279, 93, 4.2]]) {
      c.lineWidth = 5; c.strokeStyle = '#3416097c';
      c.beginPath(); c.arc(x, y, 57, a, a + 4.89); c.stroke();
      for (let j = 0; j < 140; j++) {
        const t = a + rand() * 5.3, r = 53 + rand() * 9;
        disc(x + r * Math.cos(t), y + r * Math.sin(t), 0.8 + rand() * 2.1, '#93562b62');
      }
    }
    for (let i = 0; i < 87; i++) {
      const x = 11 + rand() * 355, y = 16 + rand() * 224, r = 1 + rand() ** 5 * 7;
      disc(x, y, r, '#341805bc'); disc(x + 0.6, y - r * 0.46, r * 0.43, '#e3a56980');
    }
  });
  cell('shadow', 0, 896, 96, 96, () => {
    const g = c.createRadialGradient(48, 48, 10, 48, 48, 47);
    g.addColorStop(0, '#060604ed'); g.addColorStop(0.4, '#110f10b3'); g.addColorStop(1, '#0b0a0900');
    rect(0, 0, 96, 96, g);
  });
  cell('claim', 0, 992, 128, 32, () => {
    rect(0, 0, 128, 32, '#beb99f'); rect(0, 0, 32, 32, '#126982');
    label('06', 6, 22, 15, cream);
    label('BAG   0847', 36, 22, 15, navy, 82);
  });
  cell('clear', 128, 896, 256, 128, () => {
    rect(0, 0, 256, 128, '#e4dabc'); rect(8, 7, 240, 42, '#b22e22');
    label('CAUTION', 20, 41, 35, white, 214);
    label('Sliding doors', 17, 83, 28, navy, 219);
    label('Stand clear of edges', 17, 111, 19, navy, 217);
    abrasion(3, 99, 49, 0.06, 23); grit(256, 128, 950);
  });
  for (const [i, code] of ['2741', '2716'].entries()) cell('unit' + i, 384 + 128 * i, 896, 128, 80, () => {
    rect(0, 0, 128, 80, '#dad3b7');
    label('T  /  LINK', 11, 21, 13);
    label(code, 8, 69, 46, navy, 110);
    grit(128, 80, 460);
  });
  cell('roast', 384, 976, 128, 48, () => {
    rect(0, 0, 128, 48, '#3c1f1c'); label('MOON', 9, 36, 34, cream, 109);
  });
  cell('inspect', 512, 976, 128, 48, () => {
    rect(0, 0, 128, 48, '#dad2bd');
    label('INSPECTED', 7, 21, 15, navy, 112);
    label('K15   /   06 AUG', 7, 39, 13, '#732517', 110);
  });
  cell('order', 640, 768, 256, 192, () => {
    rect(0, 0, 256, 192, '#112334'); rect(0, 0, 256, 41, '#743328');
    label('MOON   /   128', 14, 30, 21, cream);
    label('19:38', 181, 30, 18, cream);
    for (const [i, row] of ['2  Flat white         7.00', '1  Cold brew         4.00', '1  Custard             2.50'].entries()) {
      label(row, 15, 68 + i * 26, 19, white, 224);
    }
    rect(9, 136, 238, 45, '#13575d'); label('PAID    13.50', 23, 168, 28, '#9efbe9');
  });
  cell('edge', 640, 960, 384, 64, () => {
    rect(0, 0, 384, 64, '#161918');
    for (let i = -1; i < 8; i++) line(52 * i, 70, 52 * i + 42, -6, 21, '#d9a542');
    abrasion(320, 35, 139, Math.PI, 62); abrasion(51, 51, 157, -0.07, 49);
    grit(384, 64, 1420);
  });
  cell('tap', 896, 768, 128, 128, () => {
    rect(0, 0, 128, 128, '#0a1d28');
    c.strokeStyle = white; c.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      c.beginPath(); c.arc(25, 55, 26 + i * 14, -0.62, 0.62); c.stroke();
    }
    label('TAP', 35, 110, 25, '#6affd6');
    grit(128, 128, 365);
  });
  cell('open', 896, 896, 128, 64, () => {
    rect(0, 0, 128, 64, '#f8cb53');
    label('OPEN', 10, 43, 36, navy, 107);
    grit(128, 64, 410);
  });
  // Beside the contact shadow there is room for one drainage cover.
  cell('drain', 96, 896, 32, 96, () => {
    wash(0,0,32,96,['#374142','#b1a491','#665e51','#a3a198','#29302d'],true);
    for(let i=0;i<15;i++) {
      rect(7,4+i*6,19,5,'#cabaa0');
      rect(6,4+i*6,19,4,'#0a1116');
      rect(14,4+i*6,2,5,'#4c4b45');
    }
    grit(32,96,116);
  });
  return { sheet, cells };
}
