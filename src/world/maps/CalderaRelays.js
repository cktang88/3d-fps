import { service } from './CalderaService.js';

const sides = [-1,1];
const iron = 0x394344, steel = 0xa2a6a0, rubber = 0x202725;
const cold = 0, gallery = 3, turbines = 1, boiler = 2;

// Crossing the threshold, west operators face east and east operators
// face west. Give the next decision to the operator before the turn.
// z = ±19 is a wall along the route. Nobody approaches it head-on.
export function directory(side, bank) {
  const goals = bank<0 ? [[cold,-24],[gallery,-13],[turbines,0]] :
    [[turbines,0],[boiler,24]];
  return goals.map(([legend,target]) => ({
    legend, target, arrow:-side*Math.sign(target-bank),
  }));
}

// Beyond the first directory, place markers on the approach side of
// actual cross passages. The reverse side faces staff returning along
// the same bank. The short arm sits above head height.
export const blades = [[-11.19,gallery],[-23.18,cold],[23.18,boiler]];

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
        box(30.488,.062,u,.181,.124,1.142,rubber);
        d.box(...at(30.585,1.663,u),.041,2.437,.987,closed?0x7b8480:0x828780,'powder',.009);
        // The hinge projects past the door edge. A flush end would
        // overlap the folded sheet when viewed along the aisle.
        for (const y of [.785,2.53]) box(30.607,y,u+.468*s,.046,.165,.067,steel,'metal');
        box(30.619,1.377,u-.384*s,.046,.303,.076,rubber);
        box(30.649,1.386,u-.384*s,.032,.226,.039,steel,'metal');
        if (closed) {
          sign(service.caution,...at(30.608,2.07,u),face,.269,.209);
          for(let i=0; i<4; i++) box(30.612,2.57-.06*i,u,.043,.027,.648,iron);
        } else {
          sign(service.feeder,...at(30.609,1.598,u),face,.582,.393);
          if (!outer) {
            // An incoming line rises to the tray on the far door. Bring
            // the switched feed back through the wall on the near door.
            box(30.497,3.814,u,.16,.214,.195,iron);
            d.rod(at(30.501,3.415,u),at(30.501,3.725,u),.036,steel,'metal',8);
          }
        }
      }

      // Task light mounted on steel brackets, with a supply tail into
      // the corrugated wall. Keep the diffuser out of the printed area.
      const cx = outer?z:z-Math.sign(z)*.37;
      box(30.909,3.675,cx,.268,.147,1.59,iron);
      box(30.922,3.594,cx,.18,.044,1.442,0xfff4da,'light');
      for (const a of sides) box(30.626,3.67,cx+.574*a,.377,.065,.069,steel,'metal');
      d.rod(at(30.414,3.697,cx+.399),at(30.825,3.697,cx+.399),.021,rubber,'paint',6);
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
        const id = z>0?service.hot:service.water;
        box(30.518,1.64,z,.144,.224,.803,iron);
        sign(id,...at(30.595,1.64,z),face,.777,z>0?.137:.164);
        continue;
      }

      const rows = directory(s,z);
      const dy=.396, height=rows.length*dy;
      // Uprights catch the corrugations. Bolted rails put all plates
      // 112 mm off the wall. Each arrow sits at its travel end.
      for(const k of sides) {
        box(30.492,1.903,cx+k*.712,.116,height+.2,.086,steel,'metal');
        for(const a of sides) d.bolt(...at(30.55,1.903+a*(height/2+.05),cx+k*.712),.022,iron,s,0,0);
      }
      rows.forEach(({legend,arrow},i)=>{
        const y = 1.903+((rows.length-1)/2-i)*dy;
        box(30.573,y,cx,.056,.382,1.86,rubber);
        sign(legend,...at(30.604,y,cx+s*arrow*.183),face,1.431,.353);
        sign(arrow<0?service.left:service.right,...at(30.604,y,cx-s*arrow*.721),face,
          .35,.353,legend===gallery?'mirror':undefined);
      });
    }

    // The projection is transverse to the aisle. Travelers see the
    // destination while approaching, even when the wall is edge-on.
    for (const [z,legend] of blades) {
      box(30.458,3.065,z,.135,.692,.213,iron);
      box(31.18,3.285,z,1.43,.083,.087,iron);
      box(31.223,3.062,z,1.389,.321,.065,iron);
      for (const k of sides) {
        box(31.223+k*.489,3.235,z,.06,.064,.048,steel,'metal');
        const arrow = -s*k;
        const yaw = k>0?0:Math.PI;
        sign(legend,...at(31.359,3.063,z+k*.035),yaw,1.059,.268);
        sign(arrow<0?service.left:service.right,...at(30.681,3.063,z+k*.035),yaw,.259,.268);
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
      d.box(25.447*s,.784+.136*i,z,.127,.069,1.722,0x7e8381,'metal',0,0,0,-s*.333);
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
    box(22.497,1.284,z+.351*s,.05,.329,.064,rubber);
    box(22.459,1.284,z+.351*s,.028,.268,.038,steel,'metal');
    for(const y of [.568,2.147]) box(22.51,y,z-.393*s,.055,.136,.046,iron);
    if(i===1) {
      // Mirror the instruments of the generator served by this bank.
      sign(9,22.511*s,1.547,z,yaw,.603,.797,s<0?0:3);
    } else if (i===2) {
      sign(service.feeder,22.511*s,1.454,z,yaw,.54,.366);
    } else {
      sign(service.caution,22.511*s,1.791,z,yaw,.195,.149);
      for(let k=0;k<4;k++) box(22.509,.513+k*.048,z,.031,.024,.559,iron);
    }
  }
}
