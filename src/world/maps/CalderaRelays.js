import { service, disconnect, voltageLabel } from './CalderaService.js';

const sides = [-1,1];
const iron = 0x394344, steel = 0xa2a6a0, rubber = 0x202725;
export function relayFittings(d,sign) {
  for(const s of sides) {
    const at = (x,y,z) => [x*s,y,z];
    const box = (x,y,z,dx,h,w,c,kind='paint') => d.box(...at(x,y,z),dx,h,w,c,kind);
    const face = s*Math.PI/2;
    switchRoom(d,sign,s);
    for(const z of [-19,-7,7,19]) {
      const outer = Math.abs(z)>12;
      // The raised transformer apron serves the two local power panels.
      // A sealed door and a rotary isolator replace repeated excitation
      // diagrams. Swing clearance stays in front of the cabinets.
      for(const k of sides) {
        const u = z+2.51*k;
        const closed = k===Math.sign(z);
        // The pressed sheet is smooth even though the backing wall is
        // corrugated. Recess the toe plinth behind the louvered kickplate.
        box(30.488,.062,u,.181,.124,.969,rubber);
        d.box(...at(30.585,1.467,u),.041,2.052,.805,closed?0x7b8480:0x828780,'powder',.009);
        // The hinge projects past the door edge. A flush end would
        // overlap the folded sheet when viewed along the aisle.
        for (const y of [.651,2.291]) box(30.607,y,u+.391*s,.025,.072,.031,steel,'metal');
        box(30.619,1.263,u-.327*s,.032,.174,.032,rubber);
        box(30.64,1.27,u-.327*s,.016,.134,.016,steel,'metal');
        if (closed) {
          sign(service.caution,...at(30.608,1.74,u),face,...voltageLabel);
          for(let i=0; i<4; i++) box(30.612,2.31-.05*i,u,.026,.01,.416,iron);
        } else {
          sign(service.feeder,...at(30.609,1.478,u),face,...disconnect);
          if (!outer) {
            // An incoming line rises to the tray on the far door. Bring
            // the switched feed back through the wall on the near door.
            box(30.497,3.814,u,.16,.214,.195,iron);
            d.rod(at(30.501,2.678,u),at(30.501,3.725,u),.015,steel,'metal',8);
          }
        }
      }

      // A single short batten serves each pair of doors. Mount it
      // on two angle brackets with a 12 mm flexible supply cable.
      box(30.752,3.164,z,.112,.069,1.224,iron);
      box(30.752,3.121,z,.086,.034,1.182,0xfff4da,'light');
      for (const a of sides) box(30.586,3.17,z+.469*a,.296,.032,.023,steel,'metal');
      d.rod(at(30.441,3.164,z+.527),at(30.704,3.164,z+.527),.006,rubber,'paint',6);
      if(outer) {
        // Outside the vestibules the back wall carries the heating or
        // cooling return. Bring both lines down into the cable trench.
        for(const j of sides) {
          const u = z+j*.52;
          const tint = z>0?0x9d4931:0x347384;
          const c = j===1?tint:0x99968a;
          d.rod(at(30.597,.018,u),at(30.597,3.19,u),.086,c,'paint',8);
          for(const y of [.212,2.782]) {
            box(30.526,y,u,.208,.105,.281,iron);
            d.rod(at(30.597,y-.047,u),at(30.597,y+.047,u),.114,steel,'metal',8);
          }
          box(30.523,3.213,u,.286,.192,.283,iron);
        }
      }
    }
  }
}

// The switch room has two different faces. Cooling air enters through
// the rear grilles. In the hall, operators work at shallow relay cabinets
// below the distribution trunk. Set meters and handles within reach.
function switchRoom(d,sign,s) {
  const box=(x,y,z,dx,h,w,c,kind='paint')=>d.box(x*s,y,z,dx,h,w,c,kind);
  for(const a of sides) {
    const z=a*1.052;
    box(25.371,1.394,z,.079,1.584,1.894,iron);
    box(25.417,1.394,z,.036,1.467,1.754,rubber);
    for(let i=0;i<10;i++) {
      d.box(25.447*s,.784+.136*i,z,.126,.014,1.722,0x7e8381,'metal',0,0,0,-s*.333);
    }
    box(25.508,1.398,z-.256*a,.039,1.465,.048,iron);
    box(24,1.818,2.615*a,2.791,3.635,.147,iron);
    box(25.324,1.817,2.521*a,.159,3.577,.113,steel,'metal');
    box(22.552,1.817,2.521*a,.225,3.612,.134,steel,'metal');
  }
  const yaw = -s*Math.PI/2;
  box(22.624,1.346,0,.135,2.127,3.538,rubber);
  box(22.573,2.427,0,.289,.107,3.719,iron);
  for(let i=0;i<4;i++) {
    const z=s*(i-1.5)*.87;
    d.box(22.544*s,1.357,z,.053,1.989,.852,i===3?0x898e87:0xa19e90,'powder',.009);
    box(22.501,1.284,z+.351*s,.041,.173,.041,rubber);
    box(22.477,1.284,z+.351*s,.015,.142,.019,steel,'metal');
    for(const y of [.568,2.147]) box(22.51,y,z-.393*s,.037,.084,.028,iron);
    if(i===1) {
      // Mirror the instruments of the generator served by this bank.
      sign(9,22.511*s,1.547,z,yaw,.356,.468,s<0?0:3);
    } else if (i===2) {
      sign(service.feeder,22.511*s,1.454,z,yaw,...disconnect);
    } else {
      sign(service.caution,22.515*s,1.791,z,yaw,...voltageLabel);
      for(let k=0;k<4;k++) box(22.509,.513+k*.048,z,.026,.011,.501,iron);
    }
  }
}
