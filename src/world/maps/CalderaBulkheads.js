// Pressure boundaries of the station. All distances in metres. The return
// manifold has its own low roof. The gallery deck covers the cold passage.
import { ExtrudeGeometry, Mesh, Shape, Vector3 } from 'three';

const sides = [-1, 1];
const dark = 'metalDark', steel = 'steel', wall = 'concreteWall';
const overhead = { map: false, nav: false };
const p = (x,y,z) => new Vector3(x,y,z);

// The boiler main, cabinets and their fasteners all follow the same wall.
export const boilerOffset = x => x < -8 && x > -29 ? 7 : 0;
const eastPumps = [[14,-9.5],[18.36,-9.5]];
export const coldPumps = side => side < 0 ? [[17,0]] : eastPumps;
export const coldPosts = side => side<0 ? [4,13,21,28] : [5,12.5,21,28];
// Allow the 1.05 m pipe flanges to clear both the lower chord and
// diagonal members. The first window beyond the pier starts at 6.775 m.
export const gantryStations = [6.384,14,26.5];
// Five glazed openings per wall, between the vertical truss supports.
// Share their center, width and height between concrete and steelwork.
export const highWindows = [[-21,8],[-10,6.45],[0,6.45],[10,6.45],[21,8]];
export const windowCenter = 9.315;

export function upperWall(l,z) {
  const sill=windowCenter-.84, head=windowCenter+.84;
  const fill=(a,b,bottom,top,uv=3.1) => l.box(wall,(a+b)/2,(bottom+top)/2,z,b-a,top-bottom,.8,
    { ...overhead,collide:false,uv });
  // Keep the pressure wall's original solid spans and doorway clearances.
  // Each pane cuts its own part of the host for sight, sound and rounds
  // when shot. Draw only the concrete around the openings.
  const pier=(a,b,bottom=0,uv=3.1)=>{
    l.box(wall,(a+b)/2,(bottom+12)/2,z,b-a,12-bottom,.8,
      { ...(bottom ? overhead : {}),render:false,uv });
    fill(a,b,bottom,sill,uv);
  };
  let left=-30;
  for(const [x,w] of highWindows) {
    fill(left,x-w/2,sill,head);
    left=x+w/2;
  }
  fill(left,30,sill,head);
  fill(-30,30,head,12);
  return pier;
}

// Number the chillers west to east. One side of each is an inaccessible
// riser, so the controller, its cable and the drain belong on the other.
export function coldUnits(side) {
  return [
    {x:6*side, z:-19.2+2*side, front:-side, number:side<0?2:3, flanks:sides},
    {x:17*side, z:-21-2*side, front:side, number:side<0?1:4, flanks:[side]},
  ];
}

export function buildBulkheads(l, { sign, trim, teal, red, hot, ice, gold }) {
  const box = l.box.bind(l);
  // Wall centre line, with elbows and their service pipes on the same
  // bearing. Both dimensions are horizontal. Positive n faces into the aisle.
  function cheek(ax,az,bx,bz,h,color,n,thick=0.9) {
    const length=Math.hypot(bx-ax,bz-az), yaw=Math.atan2(az-bz,bx-ax);
    const sn=Math.sin(yaw), cs=Math.cos(yaw), x=(ax+bx)/2, z=(az+bz)/2;
    box(wall,x,h/2,z,length,h,thick,{ rot:yaw, uv:3.15 });
    const point=(u,y,d) => p(x+cs*u+sn*n*(d+thick/2), y, z-sn*u+cs*n*(d+thick/2));
    const face=(m,u,y,d,w,height,depth)=>trim(m,...point(u,y,d).toArray(),w,height,depth,yaw);
    face(dark,0,0.239,0.02,length-0.02,0.478,0.116);
    face(color,0,1.43,0.013,length-0.035,0.636,0.102);
    face(steel,0,1.815,0.02,length-0.048,0.059,0.096);
    const count=Math.ceil(length/3.5);
    const service = h < 5 && n*(bx-ax)>0;
    for(let k=0;k<count;k++) {
      const u=length*((k+0.5)/count-0.5);
      face(steel,u,1.511,0.08,0.144,3.022,0.157);
      if (service) face(dark,u,2.369,.191,.083,.282,.114);
      else face(steel,u,2.95,.089,.302,.103,.185);
    }
    // The roof battens light these narrow passages. Take instrument
    // conduit along one side to a terminal box at each change of bearing.
    if (service) {
      for (const a of sides) {
        const u=a*(length/2-.43);
        face(steel,u,2.369,.121,.376,.451,.276);
        face(dark,u,2.369,.264,.305,.379,.022);
        face(steel,u,2.369,.283,.273,.348,.032);
        const y=2.369+a*.084;
        l.cyl(a<0 ? dark:steel,point(.411-length/2,y,.193),point(length/2-.411,y,.193),.032,6,{cast:false});
      }
    }
    if(h>5) for(const y of [3.23,3.712]) {
      l.cyl(y<3.5?color:steel,point(-length/2,y,0.19),point(length/2,y,0.19),0.173,12);
      for (const a of sides) face(dark,a*(length/2-0.257),y,0.162,0.212,0.431,0.472);
    }
  }
  // Cast the infill behind an inclined pressure face. Each segment ends
  // inside the angled box so collision, occlusion and the visible face
  // agree at the corners. A hollow triangle would trap standing probes.
  function fork(ax,az,bx,bz,back,h,color,facing) {
    cheek(ax,az,bx,bz,h,color,Math.sign(bx-ax)*facing);
    const count = Math.ceil(Math.abs(bz-az)/0.61);
    const width = (bx-ax)/count;
    for(let i=0;i<count;i++) {
      const z = az+(bz-az)*(i+0.5)/count;
      if ((z-back)*facing<=0.08) continue;
      box(wall,ax+width*(i+0.5),(h-0.085)/2,(back+z)/2,
        Math.abs(width),h-0.085,Math.abs(z-back));
    }
  }
  // A continuous retaining wall with the raised leaves captured above
  // the opening. Clearance and door probes follow the actual jambs.
  function pressureWall(z, extent, depth, height, openings, color, lamp, route) {
    const half = 1.57, top = 2.69;
    let start = -extent;
    for (const x of openings) {
      box(wall, (start+x-half)/2, height/2, z, x-half-start, height, depth);
      box(dark, x, (height+top)/2, z, 2*half, height-top, depth, overhead);
      start = x+half;
      l.doors.push({ name: 'Turbine lock', x, z, nx: 0, nz: 1, y0: 0, top, w: 2*half });
      for (const a of sides) {
        // Stepped outer frame, gasket, retaining shoes and interior ribs.
        const u = x+a*(half+0.19);
        trim(dark, u, 1.57, z, 0.45, 3.14, depth+0.24);
        trim(color, u, 1.58, z, 0.295, 3.11, depth+0.336);
        trim(steel, u, 0.21, z, 0.48, 0.42, depth+0.389);
        trim(steel, x+1.55*a, 1.33, z, 0.107, 2.66, 0.31);
        const face = d => z+a*(depth/2+d);
        trim(steel, x, 2.933, face(0.099), 4.03, 0.542, 0.293);
        trim(dark, x, 2.948, face(0.259), 3.49, 0.458, 0.072);
        trim(lamp, x, 2.627, face(0.133), 1.71, 0.074, 0.127);
        const yaw = a > 0 ? 0 : Math.PI;
        sign(a === Math.sign(z) ? 1 : route, x, 2.949, face(0.302), yaw, 1.95, 0.426);
        for (const b of sides) {
          const edge = x+b*(half+0.19);
          trim(dark, edge, 1.793, face(0.18), 0.066, 1.31, 0.041);
          // On the hot side the inner jamb dies into an inclined wall.
          if (z<0 || a<0 || b*x>0) sign(8, edge, 0.701, face(0.177), yaw, 0.289, 0.28);
          trim(gold, edge, 2.54, face(0.192), 0.36, 0.094, 0.092);
          l.beam(steel,p(x+b*1.077,2.66,face(0.065)),p(x+b*1.563,2.208,face(0.065)),0.12,0.217);
          trim(steel, x+1.319*b, 2.947, face(0.312), 0.432, 0.134, 0.049);
        }
      }
      l.interiorLight(x,2.364,z, z<0 ? 0xb8ecff : 0xffd3a1,17,6.5);
    }
    box(wall, (start+extent)/2, height/2, z, extent-start, height, depth);
  }

  // Under the gallery the two cold doors at x = ±9 feed one opening.
  // On the opposite side of the plant, the double turn works in reverse.
  pressureWall(-7.86,12,0.96,3.54,[0],teal,ice,0);
  pressureWall(7.85,15.16,1.1,5.48,[-10,10],red,hot,2);
  // Seal above the rear duct, away from the gallery walking surface.
  box('corrugated',0,4.615,-12.65,24,2.87,1.9,overhead);
  box('concreteDirty',0,4.465,11,50.7,0.43,5.2,overhead);
  // The switchgear now backs onto the deep west return.
  box(dark,-23.947,1.097,32.528,1.934,2.194,0.946);

  // Plated service chase with a recessed equipment bay.
  // One face follows the corridor and the other runs inside the hall.
  function trunk(x,z,width,facing,color) {
    const face = d => z+facing*d;
    trim(dark,x,0.288,face(0.023),width-0.04,0.576,0.128);
    trim(color,x,1.211,face(0.019),width-0.07,1.31,0.106);
    trim(steel,x,1.896,face(0.027),width-0.09,0.072,0.124);
    trim(dark,x,1.357,face(0.084),2.48,1.409,0.11);
    trim('corrugated',x,1.383,face(0.143),2.267,1.181,0.057);
    for(let i=-3;i<=3;i++) {
      trim(steel,x,1.352+0.139*i,face(0.194),2.149,0.066,0.096);
    }
    for (const a of sides) {
      const u=x+a*(width*0.5-0.235);
      trim(dark,u,1.517,face(0.094),0.21,3.034,0.173);
      trim(steel,u,1.533,face(0.184),0.103,2.981,0.048);
    }
    trim(dark,x,2.38,face(0.099),2.21,0.226,0.337);
    trim(steel,x,2.299,face(0.268),2.192,0.051,0.037);
  }

  // Only the eastern pump house protrudes into the ravine. The open
  // cliff walk and the service bore end at opposite sides of the trench.
  const floor = new Shape();
  floor.moveTo(5.781,26.5).lineTo(11.88,36).lineTo(20.55,36)
    .lineTo(26.345,26.5).closePath();
  const pad = new ExtrudeGeometry(floor,{depth:0.5,bevelEnabled:false})
    .rotateX(-Math.PI/2).translate(0,-0.5,0);
  l.game.physics.addTrimesh(new Mesh(pad), {surface:'concrete'});
  l.navGeos.push(pad);
  l.mesh('concreteFloor',pad,{worldUV:3.5});
  box(wall,-18.04,5,-26.4,47.92,10,0.8);
  box(wall,34.095,5,-26.4,15.81,10,0.8);
  box(wall,16.215,5,-36,9.05,10,1);
  cheek(5.46,-26,11.88,-36,10.17,teal,1,1);
  cheek(20.55,-36,26.65,-26,10.23,teal,1,1);
  box(wall,16.88,4.772,-28.031,9.98,9.544,4.062);
  box(wall,14.51,3.061,-20.2,2.126,6.122,11.6);
  trunk(16.88,-30.062,9.77,-1,teal);
  sign(0,16.88,3.37,-30.078,Math.PI,3.6);
  for(const x of [13.234,20.461]) {
    trim(steel,x,4.56,-30.04,0.277,9.12,0.333);
    trim(ice,x,2.56,-30.215,0.079,2.973,0.044);
  }
  l.patrolPoints.push(p(16,0,-33), p(10,0,-27.5));
  l.interiorLight(16,3.36,-33.941,0xc1e9ff,49,9.6);

  // At the western base of the ridge a low concrete roof spans the two
  // exchangers. Leave a passage between the pump grille and this wall.
  box(wall,-14.51,2.763,-17.55,2.126,5.526,6.3);
  box('concreteDirty',-15.825,5.9,-20.2,14.65,0.8,11.6,overhead);
  for (const x of [-22.95,-18.98,-13.85,-8.7]) {
    trim(steel,x,5.27,-19.43,0.31,0.484,10.102);
    trim(dark,x,4.968,-22.83,0.41,0.22,3.242);
    trim('lightCool',x,4.833,-22.83,0.24,0.086,3.061);
    l.interiorLight(x,4.191,-22.83,0xbfecff,30,8);
  }
  for (const x of [-23.187,-8.463]) {
    trim(teal,x,5.763,-22.333,0.145,0.458,7.316);
    sign(0,x+(x < -16 ? -0.087 : 0.087),5.784,-22.33,x < -16 ? -Math.PI/2 : Math.PI/2,3.418,0.624);
  }
  trim(dark,-14.51,0.31,-20.722,2.189,0.62,0.127);
  trim(teal,-14.51,1.523,-20.734,2.174,0.814,0.144);
  sign(8,-14.51,1.522,-20.816,Math.PI,1.712,0.215);
  l.patrolPoints.push(p(-16,0,-23),p(-9.2,0,-21.6));

  // A full-height boiler housing sends the west approach around the
  // service side of the steam mains. The east boiler path stays short.
  box(wall,-19.915,2.75,20.207,6.13,5.5,11.614);
  trunk(-19.915,26.014,5.991,1,red);
  sign(12,-19.915,3.287,26.032,0,3.8);
  for(const a of sides) {
    const face = -19.915+a*3.065;
    trim(dark,face,0.244,20.193,0.149,0.488,11.651);
    trim(red,face,1.44,20.215,0.118,0.91,11.55);
    sign(2,face+a*0.142,2.962,21.372,a*Math.PI/2,3.666);
    for (const z of [15.12,18.237,24.866]) {
      trim(steel,face+a*0.035,2.075,z,0.23,4.15,0.32);
      trim(red,face+a*0.158,2.09,z,0.033,2.64,0.077);
    }
  }
  l.patrolPoints.push(p(-26,0,28.5),p(-17,0,29),p(-11,0,27.5));

  for (const s of sides) {
    // Route two conduits overhead from the intake to the far relay
    // room. Batch the long runs with structural steel so their bounds
    // do not force small equipment to draw from across the station.
    for (const a of sides) {
      trim(dark,32.855*s,.176,17.045*a,.107,.352,17.78);
      for(const k of sides) {
        const y=2.987+k*.109, x=32.746*s;
        l.cyl(k<0?dark:steel,p(x,y,8.61*a),p(x,y,25.19*a),.058,8,{cast:false});
      }
      for(const u of [8.59,25.22]) {
        trim(dark,32.779*s,2.987,u*a,.254,.587,.382);
        trim(steel,32.635*s,2.987,u*a,.054,.513,.327);
      }
      for(const u of [10.74,13.78,16.82,19.86,22.9]) {
        trim(dark,32.821*s,2.987,u*a,.138,.454,.096);
        trim(steel,32.683*s,2.987,u*a,.048,.378,.057);
      }
    }
    // Short returns on the relay wall offset both exits from the hall.
    for (const a of sides) {
      const cx = 31.453*s;
      const z = a*3.13;
      box(wall,cx,3.5,z,2.285,7,1.13);
      trim(dark,cx,0.312,z,2.38,0.624,1.218);
      trim(s<0?teal:red,cx,1.524,z,2.333,0.498,1.176);
      trim(steel,cx+1.115*s,1.759,z,0.19,3.418,1.237);
      trim(s<0?ice:hot,cx+1.224*s,1.744,z,0.043,1.891,0.114);
    }

    // The block between the stairwell and the turbine passage runs all
    // the way back to the intake court. The opposite block carries steam.
    box(wall,18.675*s,6,-7.25,13.35,12,2.02);
    box(wall,20.255*s,6,7.246,10.19,12,2.308);
    box('concreteDirty',20.98*s,5.42,-0.074,8.74,0.52,12.332,overhead);
    box('corrugated',24*s,4.479,0,2.62,1.454,5.17,overhead);
    for (const a of sides) {
      const z=4.37*a;
      l.wire(p(16*s,5.16,z),p(25.35*s,5.16,z),0.41);
      trim(dark,20.949*s,5.021,z,8.76,0.372,0.46);
      trim('lightCool',20.913*s,4.809,z,2.446,0.088,0.21);
      const left=a<0;
      const face=left?-6.24:6.092;
      trunk(20.94*s,face,7.44,-a,left?teal:red);
      trim(steel,25.313*s,2.319,a*7.274,0.209,4.638,1.944);
      trim(left?teal:red,25.419*s,1.573,a*7.274,0.064,1.238,1.693);
      sign(8,25.455*s,1.714,a*7.274,s*Math.PI/2,1.543,.177);
    }
    // Six radial faces fan out from the twin generators. Below the deck
    // the cold circuit converges; beyond the hall the paired hot chutes
    // split around a central riser and meet at the boiler door.
    fork(9.1*s,-7.72,15.72*s,-2.85,-7.46,5.58,teal,1);
    fork(12.35*s,7.47,15.68*s,3.15,7.41,5.44,red,-1);
    fork(0,-11.33,6.91*s,-13.88,-13.6,3.18,teal,1);
    fork(2.32*s,-8.07,11.98*s,-10.92,-8.34,3.18,teal,-1);
    fork(0,10.98,8.08*s,8.18,8.4,4.25,red,1);
    fork(2.19*s,13.89,12.86*s,10.7,13.6,4.25,red,-1);
    trunk(5.525*s,-7.38,6.36,1,teal);
    trunk(4.117*s,7.3,7.891,-1,red);
    trunk(22.535*s,-8.26,5.021,-1,teal);
    sign(3,22.54*s,3.33,-8.275,Math.PI,3.549);

    // The low pipeway turns outboard around the boiler-side cabinets.
    box('concreteDirty',21.97*s,2.125,12.226,2.54,4.25,2.748);
    trunk(s*21.97,10.852,2.54,-1,red);
    for(const a of sides) {
      const u=s*21.97+1.27*a;
      trim(steel,u,2.06,12.226,0.142,4.12,2.57);
      trim(dark,u+a*0.066,1.317,12.226,0.091,2.371,2.097);
      sign(12,u+a*0.121,2.116,12.226,a*Math.PI/2,1.832);
      sign(8,u+a*0.122,0.574,12.226,a*Math.PI/2,1.921,0.238);
    }
    for(const x of [2.21,10,17.8,24.182]) {
      const u=x*s;
      trim(steel,u,4.057,11,0.268,0.437,5.22);
      trim('light',u,3.808,10.893,0.193,0.085,1.925);
      l.interiorLight(u,3.316,10.924,0xffcd9b,19,7.1);
    }

    // Back each condenser into a solid riser cabinet. Alternating which
    // bank is embedded forces a winding route along the open-air trench.
    for(const {x,z,front} of coldUnits(s)) {
      const bank=-front;
      const start = z+bank*1.593;
      const end = bank>0 ? -14.4 : -26;
      const depth = Math.abs(end-start);
      const center = (start+end)/2;
      box('concreteDirty',x,2.69,center,2.742,5.38,depth);
      trim(steel,x,5.446,center,2.963,0.17,depth+0.097);
      for(const a of sides) {
        trim(teal,x+a*1.355,1.802,center,0.112,1.4,depth-0.06);
        trim(dark,x+a*1.376,0.364,center,0.127,0.728,depth-0.045);
      }
    }
    // Large inlet casings narrow the forecourts before the first turn.
    const edge = s<0 ? 18.45 : 20.27;
    const x = s*(edge+24.71)/2;
    box(wall,x,3.192,-16.64,24.71-edge,6.384,4.48);
    trunk(x,-18.88,24.58-edge,-1,teal);
    sign(10,x,3.689,-18.895,Math.PI,3.247);
    for(const a of sides) {
      const u = s*(a>0?24.71:edge);
      trim(dark,u,3.181,-18.472,0.276,6.363,0.47);
      trim(teal,u,3.392,-18.468,0.355,1.73,0.362);
      trim(ice,u+s*a*0.18,3.3,-18.471,0.043,1.418,0.093);
    }
  }
  // The short approach on the east meets the original boiler baffle.
  box('concreteDirty',20.671,2.75,16.72,4.642,5.5,4.615);
  trunk(20.686,19.0275,4.441,1,red);
  sign(12,20.686,3.293,19.045,0,3.365);
}
