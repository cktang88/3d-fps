// Steelwork fitted to the existing concrete openings. All parts use the
// station's static detail batches and leave the door and stair widths clear.
import { ExtrudeGeometry, Shape, Vector2 } from 'three';

const sides = [-1,1];
const iron = 0x3b4447, zinc = 0xb2b4a9, gasket = 0x1c2327;
const blue = 0x347886, oxide = 0x9e3723, brass = 0xad8050, ochre = 0xcf8424;

export function stationJunctions(d) {
  for (const s of sides) {
    intake(d,s);
    turbinePortal(d,s);
  }
  serviceBore(d);
  boilerReturn(d);
}

// A pressure tap and an electrical isolator flank the intake plenum.
// The back plate stops at the raised colour band. A pipe continues down
// from the valve flange through a union and into the wall skirting.
function intake(d,s) {
  const enamel = s < 0 ? blue : oxide;
  const box = (x,y,z,w,h,depth,c,kind) => d.box(s*x,y,z,w,h,depth,c,kind);
  box(35.434,2.491,0,0.132,1.036,3.901,iron,'metal');
  box(35.519,3.049,0,0.339,0.091,4.024,zinc,'metal');
  box(35.473,4.606,0,0.368,0.224,8.07,iron);
  box(35.634,4.636,0,0.118,0.068,8.036,enamel);
  for (const a of sides) {
    const edge = a*2.015;
    box(35.435,2.287,edge,0.223,4.412,0.146,iron,'metal');
    box(35.535,1.22,edge,0.112,1.297,0.124,enamel);
    box(35.479,0.384,edge,0.281,0.72,0.282,iron);
    for (const h of [0.247,3.279,4.293]) d.bolt(s*(h<1?35.616:35.542),h,edge,0.041,zinc,s,0,0);
    // Continuous feed lines from the lower box into the upper raceway.
    const z = -2.73 + 0.209*a;
    d.rod([s*35.477,2.19,z],[s*35.477,4.566,z],0.049,a<0 ? iron : zinc,'metal',8);
    box(35.477,2.287,z,0.151,0.158,0.151,zinc,'metal');
    box(35.442,1.61,-2.73+a*0.547,0.185,1.539,0.115,iron);
    for (const h of [0.965,2.154]) d.bolt(s*35.532,h,-2.73+a*0.547,0.031,zinc,s,0,0);
  }
  for (const h of [2.847,3.926]) box(35.459,h,-2.73,0.216,0.084,0.791,enamel);
  box(35.461,1.575,-2.73,0.209,1.495,0.987,enamel,'powder');
  box(35.526,0.815,-2.73,0.286,0.127,1.217,iron);
  box(35.416,1.609,2.73,0.082,1.097,0.852,iron,'metal');
  d.rod([s*35.5,0.055,2.73],[s*35.5,1.31,2.73],0.102,enamel,'paint',10);
  for (const y of [0.58,0.739,1.086]) {
    d.rod([s*35.5,y-0.054,2.73],[s*35.5,y+0.054,2.73],0.136,zinc,'metal',10);
  }
  box(35.457,0.252,2.73,0.284,0.456,0.463,iron);
  for (const a of sides) {
    d.bolt(s*35.454,1.888,2.73+a*0.319,0.032,zinc,s,0,0);
    d.bolt(s*35.454,1.197,2.73+a*0.319,0.032,zinc,s,0,0);
  }
}

// The two relay rooms share a 4.25 m opening. A bent lintel spans
// the jambs and returns through the reveal as a single folded section.
function turbinePortal(d,s) {
  const x = 16*s;
  const profile = new Shape([[-2.313,2.965],[-2.035,2.965],[-1.512,3.476],
    [1.512,3.476],[2.035,2.965],[2.313,2.965],[2.313,3.736],[-2.313,3.736]]
    .map(p=>new Vector2(...p)));
  const header = new ExtrudeGeometry(profile,{depth:1.62,bevelEnabled:false});
  d.add(header.rotateY(-Math.PI/2).translate(x+0.81,0,0),iron,'metal');
  d.box(x,4.275,0,1.511,1.124,4.82,gasket);
  d.box(x,4.893,0,1.677,0.153,5.082,zinc,'metal');
  d.box(x,3.451,0,0.94,0.082,1.826,iron);
  d.box(x,3.407,0,0.476,0.035,1.748,0xffdda0,'light');
  for (const a of sides) {
    const z = 4.2*a;
    const tint = a<0 ? blue : oxide;
    d.box(x,1.535,2.182*a,1.565,3.043,0.211,iron);
    d.box(x,1.517,2.076*a,1.297,2.962,0.076,ochre);
    d.box(x,0.371,2.172*a,1.701,0.723,0.323,iron,'metal');
    d.box(x,3.351,1.842*a,1.673,0.113,0.755,ochre,'paint',0,0,a*0.775);
    for (const side of sides) {
      for (const h of [0.242,0.528]) d.bolt(x+side*0.847,h,2.151*a,0.049,zinc,side,0,0);
      d.box(x+side*0.736,4.258,2.19*a,0.143,0.987,0.268,ochre);
      for (const h of [3.976,4.534]) d.bolt(x+side*0.804,h,2.19*a,0.047,iron,side,0,0);
    }
    // The green field boxes sit between the service rails. Their feeds
    // turn up behind the painted beam instead of ending at bare concrete.
    const face = 16.71*s;
    d.box(16.662*s,2.012,z,0.109,1.663,1.417,iron);
    d.box(16.738*s,1.194,z,0.249,0.117,1.636,tint);
    d.box(16.715*s,2.893,z,0.235,0.166,2.358,tint);
    for (const k of sides) {
      const u = z+k*0.298;
      d.rod([face,2.548,u],[face,2.871,u],0.049,zinc,'metal',7);
      // The cable entries straddle the 0.96 m kick plate. Keep the
      // compression nuts below the rail, with the studs out to either side.
      d.box(16.726*s,0.937,u,0.196,0.166,0.278,iron,'metal');
      d.bolt(16.822*s,0.938,u+k*0.093,0.027,zinc,s,0,0);
      d.rod([face,1.015,u],[face,1.097,u],0.088,zinc,'metal',6);
      d.rod([face,1.092,u],[face,1.485,u],0.052,k<0?iron:brass,'metal',7);
      d.rod([face,1.376,u],[face,1.455,u],0.078,iron,'metal',6);
      d.box(16.755*s,1.334,z+k*0.609,0.098,0.134,0.126,zinc,'metal');
    }
    d.box(16.708*s,4.112,z,0.203,1.387,2.968,iron);
    d.box(16.811*s,4.113,z,0.063,1.14,2.755,gasket);
    for(let i=-3;i<=3;i++) d.box(16.842*s,4.104+0.148*i,z,0.128,0.062,2.706,zinc,'metal',0,0,0,0.37*s);
  }
}

// The pressure wall terminates in an extraction plenum under the low
// service roof. Its round grille faces the cool aisle between the pumps.
function serviceBore(d) {
  const x = -14.51, z = -20.7;
  const disc = (r,front,back,color) =>
    d.rod([x,3.392,z-back],[x,3.392,z-front],r,color,'metal',24);
  d.box(x,3.429,z-0.021,2.088,2.469,0.134,blue);
  disc(0.964,0.154,0.071,iron);
  disc(0.884,0.191,0.15,zinc);
  disc(0.817,0.206,0.186,gasket);
  for(let i=-5;i<=5;i++) {
    const y=i*0.137;
    d.box(x,3.392+y,z-0.238,2*Math.sqrt(0.838**2-y*y),0.065,0.112,
      0x81898a,'metal',0,0,0.31);
  }
  for (const k of sides) {
    d.box(x+k*0.413,3.393,z-0.29,0.054,1.512,0.051,iron);
    const u=x+k*0.978;
    d.box(u,2.697,z-0.047,0.146,5.377,0.179,iron,'metal');
    d.box(u,0.363,z-0.083,0.224,0.726,0.216,zinc,'metal');
    d.box(u,4.98,z-0.087,0.242,1.076,0.356,iron);
    for(const y of [0.4,2.439,4.381]) d.bolt(u,y,z-0.132,0.047,zinc,0,0,-1);
  }
  d.box(x,4.688,z-0.115,2.027,0.187,0.38,iron);
  d.box(x,4.596,z-0.231,1.566,0.055,0.105,0xbef5ff,'light');
  d.box(x,5.307,z-0.135,2.346,0.423,0.448,blue);
  // Cast saddles hang the cold main beneath both facings of the bore.
  for(const end of [-22.95,-8.7]) {
    d.box(end,5.254,-24.467,0.394,0.504,0.348,iron);
    d.box(end,4.587,-24.554,0.172,1.261,0.203,blue);
    d.box(end,4.043,-25.24,0.352,0.202,1.524,iron);
    d.box(end,4.37,-25.493,0.253,0.51,0.44,zinc,'metal');
    d.box(end,3.773,-25.96,0.482,1.093,0.276,blue);
    d.box(end,3.657,-25.497,0.161,1.026,0.143,iron,'metal',0,0,0.877);
  }
}

// Retaining collars on the return gallery turn with the steam main.
// The end bents take the load from the roof ties down to the rear risers.
function boilerReturn(d) {
  for (const x of [-23,-12]) {
    d.box(x,4.227,32.792,0.291,2.117,0.326,iron,'metal');
    d.box(x,3.384,32.802,0.421,0.267,0.376,oxide);
    d.box(x,4.417,32.341,0.178,1.69,0.152,iron,'metal',0,0,-0.516);
    d.box(x,5.008,31.844,0.385,0.279,0.654,zinc,'metal');
  }
  for (const x of [-28.65,-8.35]) {
    for (const z of [27.8,30.932]) {
      const a = x < -20 ? 1 : -1;
      d.box(x-0.28*a,1.386,z,0.168,2.791,0.237,iron);
      d.box(x+0.342*a,1.365,z,0.094,2.412,0.152,iron);
      for(const h of [0.221,2.516]) d.box(x, h,z,0.787,0.14,0.236,zinc,'metal');
      for(const y of [0.64,1.35,2.06]) {
        d.rod([x,y,z-0.079],[x,y,z+0.079],0.318,y>1?zinc:brass,'metal',10);
      }
    }
  }
  // Carry the service stripe around both external corners of the pump
  // housing. Each steel corner has a folded shoe and a cast head, with
  // a branch that enters the pressure housing above the door plate.
  for(const side of sides) {
    const x=-19.915+3.065*side;
    d.box(x,2.755,25.939,0.203,5.483,0.276,iron,'metal');
    d.box(x,0.347,25.938,0.327,0.694,0.386,zinc,'metal');
    d.box(x,1.399,25.94,0.246,1.032,0.316,oxide);
    d.box(x,4.98,25.929,0.388,1.067,0.414,iron);
    for (const h of [0.338,2.172,4.237]) d.bolt(x+0.101*side,h,25.937,0.044,zinc,side,0,0);
    const u = x-0.713*side;
    d.rod([u,4.51,25.961],[u,4.51,27.259],0.174,oxide,'paint',12);
    d.rod([u,4.51,26.163],[u,4.51,26.263],0.261,zinc,'metal',12);
    d.rod([u-0.243,4.51,27.25],[u+0.243,4.51,27.25],0.309,oxide,'paint',14);
    d.box(u,4.51,26.092,0.681,0.707,0.224,iron);
    d.box(x+side*0.057,2.957,21.372,0.155,1.074,3.936,iron,'metal');
    // The face band terminates against two raised conduit sleeves.
    for (const z of [19.174,23.57]) {
      d.rod([x+side*0.101,0.26,z],[x+side*0.101,5.51,z],0.069,brass,'metal',9);
      for(const y of [0.47,1.891,3.776,5.299]) {
        d.box(x+side*0.085,y,z,0.214,0.158,0.331,iron);
        d.bolt(x+side*0.19,y,z+0.099,0.035,zinc,side,0,0);
      }
    }
  }
  d.box(-19.915,5.253,26.115,6.061,0.506,0.251,iron,'metal');
}
