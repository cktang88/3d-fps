import * as THREE from 'three';
import { clerestoryFinish } from './KeelWeather.js';
import { airGrille } from './KeelVents.js';

// Behind the screen is the crew room. Its ceiling at 5.445 m supports
// the enclosed air plant, with a row of high lights over the trusses.
// The outer stores have lower eaves and a blank wall facing the ice.
const sides = [-1, 1];
const trim = { collide:false, map:false, nav:false, cast:false };
const steel = 'steel', iron = 'metalDark';
export const berthPitch = 4.83;
export const intakeOffset = 2.43;

export function berthExterior(level, { snow, white, teal }) {
  const pitch = berthPitch;
  const box = (m,x,y,z,w,h,d) => level.box(m,x,y,z,w,h,d,trim);
  const stack = (m,x,a,b,z,r) => level.cyl(m,
    new THREE.Vector3(x,a,z), new THREE.Vector3(x,b,z), r, 8, trim);
  const pane = new THREE.MeshStandardMaterial({
    name:'berthGlass', color:0x344553, roughness:.31, metalness:.04, envMapIntensity:1.55,
  });
  level.mats.applyUnify(pane, { grime:.14, wet:.35, contact:.67, rmin:.17, streaks:.39 });
  clerestoryFinish(pane,pitch);

  for (const s of sides) {
    // The roof slopes away from the taller rear wall into the box
    // gutter. The end sheets return around each corner over the stores.
    // Continuous flashing and gutter carry past the middle truss.
    const roof = new THREE.BoxGeometry(8.42,.133,47.31);
    level.mesh(snow,roof.rotateZ(s*.077).translate(s*40.32,8.829,0),trim);
    box(iron,36.23*s,8.429,0,.433,.233,47.31);
    box(white,36.02*s,8.505,0,.074,.167,47.33);
    box(snow,44.72*s,11.043,0,.74,.158,67.83);
    box(iron,44.47*s,10.886,0,.274,.169,67.83);
    for (const t of sides) {
      for(const z of [12.075,21.735]) {
        // Downpipes turn into the buried drain at the wall. At the
        // gate return the canopy takes the discharge on its own roof.
        const h=z<16?5.101:.071;
        box(steel,36.139*s,8.191,t*z,.247,.411,.36);
        stack(steel,36.152*s,h,8.04,t*z,.088);
        for(let y=h+.37;y<7.79;y+=2.84)
          box(iron,36.197*s,y,t*z,.282,.087,.219);
      }
      // Lower roof edge and fascia above the solid end store.
      box(iron,38.33*s,7.056,t*28.58,12.58,.262,10.097);
      box(snow,38.33*s,7.217,t*28.58,12.64,.122,10.12);
      box(white,32.057*s,7.061,t*28.58,.078,.121,10.143);
      // Close the gable between the sloping and flat roofs. The fire
      // wall through the low store continues above the roof as a parapet.
      const gable = new THREE.BoxGeometry(7.748,1,.157);
      const p = gable.attributes.position;
      for(let i=0;i<p.count;i++) {
        const x=p.getX(i)+40.634*s;
        p.setXYZ(i,x,p.getY(i)>0 ? 8.78+.077*(x*s-40.32) : 6.562,
          p.getZ(i)+23.562*t);
      }
      gable.computeVertexNormals();
      level.mesh(teal,gable,{...trim,worldUV:2.6});
      box(iron,36.602*s,8.484,t*28.596,.668,.138,10.072);
      box(snow,36.6*s,8.582,t*28.596,.696,.098,10.075);
      for(const z of [23.73,28.58,33.36])
        box(steel,36.271*s,7.834,t*z,.143,1.264,.131);
      for(const z of [23.78,28.55,33.36]) box(steel,32.163*s,3.47,t*z,.164,6.956,.131);
      for(const x of [32.42,36.07]) box(steel,x*s,3.47,t*23.572,.139,6.956,.168);
      // Butt the long plinth into the return at the corner.
      box(iron,32.163*s,.278,t*28.61525,.189,.58,9.8595);
      box(iron,34.236*s,.278,t*23.591,4.161,.58,.189);
      box(white,34.236*s,5.07,t*23.58,4.159,.244,.115);
      // The narrow cheek of the shed lies beyond the blast screen.
      box(iron,s*36.274,.281,t*20.345,.154,.593,6.626);
      box(teal,s*36.287,5.438,t*17.73,.117,.644,11.55);
      box(white,s*36.249,5.095,t*17.73,.113,.107,11.56);
      for(const z of [12.17,16.91,21.76,23.46]) {
        const h=z<17.16?5.10:0;
        box(steel,36.283*s,4.19+h/2,t*z,.119,8.38-h,.111);
      }
      box(steel,s*36.225,7.806,t*17.81,.197,.13,11.429);
    }

    // Every joint picks up a real roof truss. Two rows of wired panes
    // sit above a continuous sill, clear of the sheltered approaches.
    box(iron,s*36.242,7.16,0,.148,1.527,24.25);
    // The infill seats 16 mm inside the return. The white flashing
    // closes the entire underside against the corrugated shed wall.
    box(teal,s*36.265,5.775,0,.124,1.274,24.18);
    box(white,s*36.243,5.095,0,.155,.118,24.22);
    box(steel,s*36.125,7.911,0,.246,.121,24.23);
    box(steel,s*36.126,6.424,0,.306,.122,24.24);
    box(snow,s*36.003,6.494,0,.162,.051,24.21);
    for(let i=-2; i<=2; i++) {
      const z = pitch*i;
      const g = new THREE.PlaneGeometry(4.32,1.36);
      level.mesh(pane,g.rotateY(-s*Math.PI/2).translate(s*36.154,7.16,z),trim);
      box(steel,s*36.123,7.16,z,.057,.047,4.398);
      for(const k of [-2,-1,1,2])
        box(steel,s*36.118,7.16,z+k*1.08,.082,1.399,.066);
      box(steel,s*36.096,6.736,z,.134,3.326,.129);
      for(const t of sides)
        box(iron,s*36.128,7.16,z+2.292*t,.124,1.399,.186);
    }
    // Outside face of the intake connected to the heater inside.
    // A weather hood and sloped blades exclude direct falling snow.
    const z=intakeOffset*s;
    box(iron,s*36.274,2.19,z,.108,1.594,2.718);
    box(steel,s*36.167,3.021,z,.412,.103,2.916);
    box(snow,s*36.151,3.108,z,.448,.089,2.969);
    airGrille(level,s*36.22,2.19,z,-s,0,2.612,18,.083);
    for(const t of sides) box(steel,s*36.214,2.19,z+t*1.319,.205,1.594,.032);
    box(steel,s*36.236,1.387,z,.196,.113,2.736);
    box(iron,s*36.273,.278,0,.136,.591,8.721);
    for(const t of sides) box(steel,s*36.261,2.44,t*4.248,.181,4.99,.141);
    // Hooded exhaust above the plant. The smaller outlet serves the
    // adjacent utility chase. Orient both with the interior supply.
    for(const [v,r,h] of [[z,.49,10.93],[-z,.293,10.28]]) {
      box(iron,s*38.416,8.706,v,r*2.83,.38,r*2.83);
      stack(steel,s*38.416,8.802,h,v,r);
      stack(iron,s*38.416,h-.074,h+.097,v,r*1.111);
      stack(iron,s*38.416,h+.082,h+.315,v,r*.892);
      stack(steel,s*38.416,h+.306,h+.42,v,r*1.338);
      stack(snow,s*38.416,h+.411,h+.499,v,r*1.391);
    }
  }
}
