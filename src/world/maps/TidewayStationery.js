import * as THREE from 'three';
import { pierService, sailings, stops, tramFares } from './TidewayService.js';

// Low-profile compact keyboards leave the transaction slot and the
// operator's knees clear. All stations use the same key wells and caps.
const rows = [
  ['Esc', ...'1234567890-=', ['Back', 2]],
  [['Tab', 1.5], ...'QWERTYUIOP[]', ['↵', 1.5]],
  [['Caps', 1.75], ..."ASDFGHJKL;'#", ['Enter', 1.25]],
  [['Shift', 1.25], ...'\\ZXCVBNM,./', ['Shift', 1.75], '↑'],
  [['Ctrl', 1.25], ['Fn', 1.25], ['Alt', 1.25], ['', 6.25], 'Alt', 'Ctrl', '←', '↓', '→'],
];
const pitch = 22;
function layout(draw) {
  for (const [i, row] of rows.entries()) {
    let x = 11;
    for (const key of row) {
      const [label, units] = Array.isArray(key) ? key : [key, 1];
      draw(x, 1 + i * pitch, units * pitch, label);
      x += units * pitch;
    }
  }
}

// Make the key faces and bevels one indexed surface in the existing
// printed batch. The UVs line up with the painted keys, even on Enter.
export function keycaps(w, h) {
  const pos = [], uv = [], idx = [];
  layout((x, y, width) => {
    const first = pos.length / 3;
    for (const inset of [0.5, 2.1]) {
      for (const [u,v] of [[x+inset,y+inset], [x+inset,y+pitch-inset],
        [x+width-inset,y+pitch-inset], [x+width-inset,y+inset]]) {
        pos.push((u/352-.5)*w, (.5-v/112)*h, inset < 1 ? 0 : .0045);
        uv.push(u/352, 1-v/112);
      }
    }
    idx.push(first+4, first+5, first+6, first+4, first+6, first+7);
    for (let j=0; j<4; j++) {
      const a = first+j, b = first+(j+1)%4;
      idx.push(a,b,b+4, a,b+4,a+4);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function terminalPrint(cell, rect, text, disc, poly) {
  // Last 128 px of the service atlas. Keep the sign batch and sampler.
  cell('keys', 0,896,352,112, () => {
    rect(0,0,352,112,'#17191a');
    layout((x, y, w, label) => {
      const k = label.length > 1;
      rect(x+1,y+1,w-2,20,'#323638');
      rect(x+2,y+2,w-4,17,k ? '#46494a' : '#54575a');
      rect(x+3,y+2,w-6,1,'#7a7c7d');
      if (label) text(label,x+w/2,y+14,k ? 8 : 12,'#e1ded5','center','normal',w-6);
    });
  });
  cell('paperBack',0,1008,64,16, () => {
    rect(0,0,64,16,'#d6d7d0');
  });
  // Share thirteen glyphs along the vacant edge below the keyboard.
  [...'0123456789SML'].forEach((ch,i) => cell('locker'+ch,64+i*20,1008,20,16, () => {
    rect(0,0,20,16,i<10?'#e8e5d9':'#20465a');
    text(ch,10,13,14,i<10?'#141b21':'#fcfaf2','center');
  }));
  cell('folder',352,896,52,128, () => {
    rect(0,0,52,128,'#18394e');
    rect(5,8,42,77,'#e2e3dc');
    rect(7,20,38,2,'#de8e2a');
    text('PORT',26,18,9,'#233743','center');
    text('Shift',26,36,11,'#203645','center');
    text('log',26,48,11,'#203645','center');
    text('PM',26,72,12,'#223e54','center');
    for (const [r,col] of [[10,'#a3a69e'], [8,'#3e443e'], [6,'#101618']]) disc(26,106,r,col);
  });
  cell('phone',404,896,120,104, () => {
    rect(0,0,120,104,'#1d2327');
    rect(8,6,104,21,'#788882');
    text('Port   213',60,21,14,'#182127','center');
    for (let i=0; i<12; i++) {
      const x = 10+34*(i%3), y = 30+17*Math.floor(i/3);
      rect(x,y,31,15,'#828580');
      rect(x,y,31,2,'#afb2ab');
      text('123456789*0#'[i],x+15,y+12,12,'#171c1e','center');
    }
  });
  const routes = [
    [pierService[1], 'Pier ' + pierService[3], '#235c77'],
    [sailings[0][1], 'Pier ' + sailings[0][3], '#934c42'],
    [sailings[2][1], 'Pier ' + sailings[2][3], '#2d6258'],
    [sailings[3][1], 'Pier ' + sailings[3][3], '#495574'],
    ['Night Line', stops.at(-1), '#5b4675'],
    ['Day ticket', tramFares[2][1], '#9a591e'],
  ];
  routes.forEach(([title,detail,ink],i) => cell('guide'+i,524+82*i,896,82,128, () => {
    rect(0,0,82,128,'#ecebe4');
    rect(0,0,82,18,ink);
    text('Tideway',6,13,11,'#faf8ee');
    text(title,6,34,12,ink,'left','bold',70);
    text(detail,6,48,11,'#243742');
    rect(0,55,82,46,'#98b7bd');
    const hill = (8+11*i)%50;
    poly([[0,80],[hill,61],[82,77],[82,101],[0,101]],ink);
    if (i < 4) {
      rect(26,75,30,7,'#f5f5ee');
      poly([[11,82],[71,82],[61,89],[19,89]],'#faf9ee');
    } else {
      rect(31,63,20,29,'#e6e5da');
      rect(33,68,16,13,ink);
      for (const x of [36,46]) disc(x,86,2,ink);
    }
    rect(0,89,82,12,'#577988');
    text(i<4 ? 'Ferry guide' : 'Tram guide',6,117,10,ink);
  }));
}
