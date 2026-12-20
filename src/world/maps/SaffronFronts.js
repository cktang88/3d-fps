import * as THREE from 'three';
import { cutWall, shopInterior } from './SaffronApertures.js';

const sides = [-1, 1], stone = 0xe4c294, iron = 0x403a32, brass = 0xc09855;

// Neighbouring plots meet at different heights. Defer the apertures
// until both sides of each party wall have been laid out. Test the full
// surround and landing so a shutter cannot end half-way through a roof.
export function streetPlan(level,glass) {
  const buildings = [], windows = [];
  function box(material,x,y,z,w,h,d,options = {}) {
    if (options.collide!==false && !options.rot && !options.baseGround) {
      const wall = { material,x,y,z, rx:w/2, ry:h/2, rz:d/2 };
      buildings.push(wall);
      if (options.render!==false && h>3 && Math.min(w,d)>2.3 &&
          ['plaster','plasterGreen','plasterWhite','ochre','rose'].includes(material)) {
        const geometry=level.box(material,x,y,z,w,h,d,{...options,render:false});
        Object.assign(wall,{geometry,options,openings:[]});
        return geometry;
      }
    }
    return level.box(material,x,y,z,w,h,d,options);
  }
  function support(x,y,z,yaw,full=true) {
    const nx=Math.round(Math.sin(yaw)), nz=Math.round(Math.cos(yaw));
    return buildings.find(b=>(!full || b.openings) &&
      Math.abs(nx*(x-b.x)+nz*(z-b.z)-(nx?b.rx:b.rz))<.001 &&
      Math.abs(nz*(x-b.x)-nx*(z-b.z))+(full?1.18:.61)<(nx?b.rz:b.rx) &&
      Math.abs(y-b.y)+1.075<b.ry);
  }
  function cut(pane) {
    const wall=support(pane.x,pane.y,pane.z,pane.yaw);
    if (!wall) throw new Error('No full-depth wall at '+pane.x+', '+pane.z);
    wall.openings.push(pane);
  }
  function entrance(d,print,x,z,face,number,style='home',sideWall=false) {
    door(d,print,x,z,face,number,style,sideWall,glass,cut);
  }
  function window(...args) { windows.push(args); }
  function finish(attach) {
    for (const [x,y,z,yaw,balcony,n] of windows) {
      const nx = Math.round(Math.sin(yaw)), nz = Math.round(Math.cos(yaw));
      const clear = (half,low,high,reach) => {
        // The first 10 mm are the bedding against the supporting wall.
        const offset = (reach+.01)/2, depth = offset-.01;
        const sx = x+nx*offset, sy = y+(low+high)/2, sz = z+nz*offset;
        const rx = nx?depth:half, ry = (high-low)/2, rz = nz?depth:half;
        return !buildings.some(b=>Math.abs(b.x-sx)<b.rx+rx &&
          Math.abs(b.z-sz)<b.rz+rz && Math.abs(b.y-sy)<b.ry+ry);
      };
      if (!clear(.846,-1.108,1.14,.337)) continue;
      attach(x,y,z,yaw,balcony&&clear(1.259,-1.985,.056,1.327),n,
        clear(.788,-1.594,-.44,.875),
        clear(1.22,-1.067,1.138,.153) && !!support(x,y,z,yaw),
        support(x,y,z,yaw,false)?.material);
    }
    for (const wall of buildings) {
      if (wall.geometry) cutWall(level,wall);
    }
  }
  return { box, window, finish, entrance, cut };
}

// Center the door and shade on the exposed part of each plot. The
// returns are asymmetric where the two pottery lanes meet the shops.
export function citrusFront(side) {
  const center = side < 0 ? -18.08 : 20.47;
  return { center, windows: sides.map(f => center + 2.44 * f) };
}

// Local u runs to the viewer's right. All ground floor openings here are
// closed and their fittings are shallower than the adjoining window sills.
function door(d, print, x, z, face, number, style, sideWall, glass, cut) {
  const yaw = sideWall ? face*Math.PI/2 : face<0 ? Math.PI : 0;
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  const storage = style === 'goods', shop = style === 'shop';
  const w = storage ? 1.88 : shop ? 1.44 : .95;
  const h = storage ? 2.52 : shop ? 2.31 : 2.12;
  const palette = [0x426a60, 0x784029, 0x305864, 0x8d522e, 0x794338];
  const paint = palette[number % palette.length];
  // Set the closed leaves back into a shallow casing. Keep enough
  // relief on the stops for the holdfasts to catch the light.
  const reveal=.62;
  const p = (u,y,v) => [x+u*nz+v*nx*reveal,y,z+v*nz*reveal-u*nx];
  const box = (u, y, v, width, height, depth, color, kind = 'wood') =>
    d.box(...p(u,y,v), width, height, depth*reveal, color, kind, 0, yaw);
  const pin = (u, y, v, size = .007) => d.bolt(...p(u,y,v), size, brass, nx, 0, nz);

  d.box(...p(0,.028,.126),w+.24,.056,.181,0xb19778,'stone',0,yaw);
  if (shop) {
    shopInterior(d,glass,cut,x,z,yaw,number);
    for (const s of sides) box(s*.662,1.526,.052,.098,1.194,.059,0x281f18);
    box(0,1.172,.042,.061,2.227,.149,paint);
    box(0,.465,.052,w+.05,.93,.059,0x281f18);
    box(0,2.216,.052,w+.05,.188,.059,0x281f18);
    // The fixed stop sits between the stile tops and the stone lintel.
    box(0,h-.01425,.131,w-.036,.0225,.045,paint);
  } else box(0, h/2, .052, w + .05, h, .059, 0x281f18);
  for (const s of sides) {
    box(s * (w/2 + .043), h/2 + .029, .083, .094, h, .19, stone, 'stone');
    box(s * (w/2 + .043), .142, .108, .119, .178, .198, 0xc69b6c, 'stone');
  }
  box(0, h + .056, .096, w + .244, .118, .239, stone, 'stone');
  if (storage) {
    // A continuous crimped steel shutter under a rolled head box. The
    // slats change angle at each fold, catching light above the lock rail.
    const slats = 28, g = new THREE.PlaneGeometry(w, h, 1, slats * 3);
    const pos = g.attributes.position, colors = new Float32Array(pos.count*3);
    for (let i = 0; i < pos.count; i++) {
      const row = i >> 1;
      pos.setY(i, h - .05 - (h - .245) * (Math.floor(row/3) + [0,.14,.84][row%3]) / slats);
      pos.setZ(i,reveal*[.095,.124,.127][row%3]);
      // Dust collects inside the folds and road spray darkens the bottom.
      // The upper lip rubs clean as the shutter winds around the drum.
      const clean = .68 + .32 * Math.min(1, pos.getY(i)/.8);
      colors.fill([.64,1.22,.98][row%3] * clean, i*3, i*3+3);
    }
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    g.computeVertexNormals();
    d.add(g.rotateY(yaw).translate(x,0,z), number%2 ? 0x81988c : 0xa69a81, 'metal');
    for (const s of sides) {
      box(s * (w/2 - .027), h/2, .13, .061, h-.119, .056, iron, 'metal');
      box(s * .47, .215, .158, .212, .032, .081, iron, 'metal');
    }
    box(0, h - .021, .133, w+.026, .142, .143, 0x585d54, 'metal');
    box(0, .145, .119, w-.063, .145, .051, 0x44463f, 'metal');
    pin(0,.152,.15,.014);
  } else {
    // Tall pivot stile, short lower panel and a sill clear of the kick.
    // Double leaves open for deliveries. Homes have a single lock stile.
    const leaves = shop ? 2 : 1, span = w/leaves - .036;
    for (let i=0; i<leaves; i++) {
      const u = shop ? (i-.5)*w/2 : 0;
      if (shop) {
        box(u,.509,.092,span-.016,.826,.048,paint);
        for (const s of sides) {
          box(u+s*(span/2-.092),1.526,.064,.018,1.196,.177,paint);
          box(u,1.526+s*.58,.064,span-.196,.027,.177,paint);
        }
        box(u,1.78,.065,span-.197,.029,.18,paint);
      } else box(u,h/2+.037,.092,span-.016,h-.115,.048,paint);
      for (const s of sides) box(u+s*(span/2-.042),h/2+.035,shop ? .068 : .134,.084,h-.121,shop ? .184 : .051,paint);
      for (const y of [.184,.866]) box(u,y,.133,span-.169,.142,.049,paint);
      // Fit a separate head rail to each leaf, flush with the stile tops.
      const top=shop ? h-.0255 : h-.062;
      box(u,(h-.204+top)/2,.133,span-.169,top-(h-.204),.049,paint);
      box(u,.553,.11,span-.252,.456,.056,paint);
      if (!shop) box(u,(h+.734)/2,.11,span-.252,h-1.252,.056,paint);
      const grip = u+(shop ? (i? -1:1) : 1)*(span/2-.054);
      if (shop) {
        // Vertical pull, screwed through the lock stile at both returns.
        box(grip,1.082,.169,.039,.264,.021,iron,'metal');
        for (const y of [1.044,1.192])
          d.rod(p(grip,y,.172),p(grip,y,.244),.009,brass,'metal',7);
        d.rod(p(grip,1.034,.244),p(grip,1.202,.244),.011,brass,'metal',9);
      } else {
        box(grip,1.038,.169,.041,.159,.023,iron,'metal');
        d.rod(p(grip,1.073,.169),p(grip,1.073,.254),.011,brass,'metal',10,.024);
      }
      pin(grip,.979,.188);
    }
    if (!shop) {
      box(0,.864,.168,.266,.052,.028,brass,'metal');
      box(0,.86,.181,.231,.019,.01,0x2f2116,'metal');
    }
  }
  // The wide loading shutter has a more oblique approach across the
  // jamb. Give the number another hand's breadth of painted plaster.
  const u = w/2+(storage ? .376 : .316);
  box(u,1.856,.008,.15,.1,.023,stone,'stone');
  print('number'+number, ...p(u,1.856,.022), .144,.094,yaw);
}

// Wall plate, hinge and the diagonal stay all meet the same outer beam.
export function shadeStays(d, x, z, face, width, y, reach, end = .173) {
  for (const s of sides) {
    const u = x+s*(width/2-end), p = (h,v) => [u,y+h,z+face*v];
    d.box(...p(-.175,.012),.041,.792,.032,iron,'metal');
    d.rod(p(-.48,.023),p(0,reach),.011,iron,'metal',6);
    d.rod(p(0,.023),p(0,reach),.011,iron,'metal',6);
    d.rod(p(-.297,.023),p(0,reach*.34),.006,brass,'metal',5);
    d.bolt(...p(.112,.028),.006,brass,0,0,face);
    d.bolt(...p(-.534,.028),.006,brass,0,0,face);
  }
}

// Paired openings below the bell. Each half-round grows out of a
// square springer with a narrow central shaft and dark timber louvres.
export function bellVent(d, x, z, yaw) {
  const add = (g, color, kind = 'stone') => d.add(g.rotateY(yaw).translate(x,0,z),color,kind);
  const part = (u,y,v,w,h,depth,color,kind) =>
    add(new THREE.BoxGeometry(w,h,depth).translate(u,y,v),color,kind);
  const spring = 8.935, bottom = 7.42, r = .483;
  for (const s of sides) {
    const u = s*.602;
    part(u,(spring+bottom)/2,.031,2*r,spring-bottom,.06,0x30251c,'wood');
    add(new THREE.CircleGeometry(r,16,0,Math.PI).translate(u,spring,.061),0x30251c,'wood');
    for (let i=0; i<11; i++) {
      const y = bottom+.092+i*.171;
      const half = Math.sqrt(r*r-Math.max(0,y+.091-spring)**2);
      add(new THREE.BoxGeometry(2*half-.012,.127,.053).rotateX(-.52).translate(u,y,.076),
        i%2 ? 0x64422a : 0x734c32,'wood');
    }
    for (let i=0;i<9;i++) {
      const a = Math.PI/9;
      const block = new THREE.Shape();
      block.absarc(0,0,r+.12,i*a+.004,(i+1)*a-.004,false);
      block.absarc(0,0,r,(i+1)*a-.004,i*a+.004,true);
      block.closePath();
      const arch = new THREE.ExtrudeGeometry(block,{depth:.161,bevelEnabled:false,curveSegments:1});
      add(arch.translate(u,spring,.024),i%2?stone:0xffdbac);
    }
    part(1.147*s,(spring+bottom)/2,.083,.125,spring-bottom,.203,stone);
  }
  for (const u of [-1.147,0,1.147]) {
    part(u,spring-.039,.099,.308,.114,.258,0xf5d7ad);
    part(u,bottom+.106,.096,.287,.192,.241,0xcb986c);
  }
  add(new THREE.CylinderGeometry(.094,.109,spring-bottom,10).translate(0,(spring+bottom)/2,.101),stone);
  part(0,bottom-.038,.122,2.78,.164,.329,0xf4d1a2);
}

// Draw-off point on the old reservoir. A covered return to the wall
// keeps the basin and spout within the existing parapet's footprint.
export function cisternTap(d, print) {
  const bronze = 0xb78c5d, limestone = 0xe0ba8c;
  d.box(0,4.265,-24.45,.892,1.09,.136,0xc89765,'stone');
  d.box(0,4.226,-24.388,.741,.979,.096,0xbb9a76,'stone');
  d.box(0,4.826,-24.38,.966,.074,.297,limestone,'stone');
  d.box(0,4.487,-24.337,.198,.13,.011,limestone,'stone');
  print('Acqua',0,4.487,-24.33,.192,.124);
  // Closed bibcock with a 30 mm body, a threaded nozzle and a short
  // cross-handle. The drain and the spout share a centerline.
  d.rod([0,4.144,-24.344],[0,4.144,-24.324],.041,bronze,'metal',14,.034);
  d.pipe([[0,4.144,-24.33],[0,4.144,-24.18],[0,4.123,-24.15],[0,4.076,-24.148]],
    .015,brass,'metal',10,10);
  d.rod([0,4.139,-24.24],[0,4.186,-24.24],.024,bronze,'metal',10,.018);
  d.rod([0,4.18,-24.24],[0,4.224,-24.24],.007,brass,'metal',10);
  d.rod([-.044,4.219,-24.24],[.044,4.219,-24.24],.006,0xd8b476,'metal',10);
  d.rod([0,4.089,-24.148],[0,4.058,-24.148],.018,bronze,'metal',10);
  d.rod([0,4.059,-24.148],[0,4.056,-24.148],.013,iron,'metal',10);
  d.box(0,3.761,-24.208,.732,.059,.339,limestone,'stone');
  d.box(0,3.839,-24.06,.741,.124,.051,limestone,'stone');
  for (const s of sides) d.box(.337*s,3.839,-24.212,.065,.128,.275,limestone,'stone');
  d.rod([0,3.79,-24.149],[0,3.795,-24.149],.027,iron,'metal',10);
}

// The alley screens are only 1.3 m deep. Sample plates can hang on
// either face without suggesting a room inside the stone partition.
// Map the glaze across the concave face using the local tile patterns.
export function potteryRack(level,d,ceramic,side,z,pattern) {
  const p = (u,h,v) => [side*(29.85-v),h,z+side*u];
  const rail = pattern===2 ? 2.114 : 1.961;
  d.box(...p(0,rail,.024),.058,.047,.917,0x76472c,'wood');
  for (const s of sides) {
    d.bolt(...p(.409*s,rail,.052),.006,brass,-side,0,0);
    d.box(...p(.353*s,rail-.056,.021),.033,.141,.041,iron,'metal');
  }
  for (const [i,u] of [-.306,0,.306].entries()) {
    const r = (i===1 ? .131 : .10)+.006*Math.sin(z+i*1.62);
    const y = rail-.074-r;
    const at = (a,b,c) => p(u+a,y+b,c);
    d.rod(at(0,0,.021),at(0,0,.052),r*.537,0xc39256,'stone',10,r*.676);
    d.rod(at(0,r*.46,.022),at(0,r+.083,.022),.003,iron,'metal',5);
    // Three rings define a shallow bowl with a raised gold rim.
    const g = new THREE.BufferGeometry(), segments = i===1 ? 22 : 18;
    const positions = [], coords = [], indices = [];
    const tile = (i+pattern)%2, row = i===1 ? 0 : pattern;
    const vertex = (x,b,depth) => {
      positions.push(r*x,r*b,depth);
      coords.push((tile+.5+.437*x)/2,1-(row+.5-.437*b)/4);
    };
    vertex(0,0,0);
    for (const [scale,depth] of [[.67,0],[.85,.011],[1,.027]]) {
      const base = positions.length/3;
      for (let j=0;j<segments;j++) {
        const a = j*Math.PI*2/segments, x = Math.cos(a)*scale, b = Math.sin(a)*scale;
        const k = base+j, next = base+(j+1)%segments;
        vertex(x,b,depth);
        if (base===1) indices.push(0,k,next);
        else indices.push(k-segments,k,next,k-segments,next,next-segments);
      }
    }
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
    g.setIndex(indices);
    g.computeVertexNormals();
    // An open conical foot closes the visible underside between the
    // recessed mount and the lip without duplicating the painted face.
    const band = (outer,inner,depth,thickness,tint) => {
      const shell = new THREE.CylinderGeometry(outer,inner,thickness,segments,1,true);
      d.add(shell.rotateY(Math.PI/2).rotateX(Math.PI/2).rotateY(-side*Math.PI/2)
        .translate(...at(0,0,depth)),tint,'paint');
    };
    band(r,r*.64,.062,.026,stone);
    band(r,r,.078,.006,0xd79536);
    level.mesh(ceramic,g.rotateY(-side*Math.PI/2).translate(...at(0,0,.054)),{cast:false});
  }
}
