import * as THREE from 'three';
import { markGlass } from '../GlassBreak.js';
import { lots } from './OrchardLabels.js';

const tube=(points,n)=>new THREE.LatheGeometry(points.map(p=>new THREE.Vector2(...p)),n);

// A 75 cl bottle is about 30 cm tall. Shoulder, capsule, lip and label
// all follow the same axis. Orient the paper towards the reading side.
export function wineBottles(l,d,glass,print,contacts) {
  return (x,z,y,lot,opened=false) => {
    const table=z>0, loft=y>3;
    const height=lot?.316:.302;
    const r=lot?.039:.041;
    const shoulder=lot?.169:.188;
    const bottle=tube([[.031,0],[r,.005],[r,shoulder],[r-.003,shoulder+.012],
      [.017,.23],[.013,.24],[.013,height-.016],[.016,height-.014],[.016,height],[.01,height]],14);
    l.mesh(glass,bottle.translate(x,y,z),{cast:false});
    if(table&&!loft) contacts.push([x,z,r]);
    else l.blob(x,z,.153,.148,0,y+.004);
    const paper=new THREE.CylinderGeometry(r+.001,r+.001,.097,16,1,true);
    d.add(paper.translate(x,y+.104,z),lot?0xf0c993:0xf4e8c4,'paint');
    const yaw=(table?Math.PI:0)+.49*Math.sin(x*73+z*19);
    print('bottle'+lot,x,y+.104,z,.109,yaw,0,0,r+.0021);
    const reach=y+height-(opened?.023:0);
    d.rod([x,y+height-.053,z],[x,reach,z],.016,lots[lot].cap,'metal',12);
    if(opened)d.rod([x,y+height-.006,z],[x,y+height-.001,z],.01,0x130f0e,'paint',10);
  };
}

export function setTastingBench(l,d,print,bottle,contacts) {
  // A back row for the host. Guests on the path see the pair being poured,
  // the price and the clean glasses. Keep the host's narrow aisle clear.
  for(const [x,z,lot] of [[-5.37,18.14,0],[-5.242,18.1,0],[-5.272,18.25,0],
    [-5.411,18.274,0],[-2.71,18.33,1],[-2.58,18.34,1],[-2.62,18.218,1]])
    bottle(x,z,1.12,lot);
  bottle(-4.73,17.986,1.12,0,true);
  bottle(-3.221,18.039,1.12,1,true);
  d.rod([-4.914,1.131,18.147],[-4.877,1.131,18.159],.012,0xc49255,'wood',8);
  d.rod([-3.083,1.131,18.166],[-3.06,1.131,18.203],.012,0xb98543,'wood',8);
  contacts.push([-4.896,18.153,.014,.48],[-3.072,18.185,.014,.48]);
  const clear=new THREE.MeshStandardMaterial({
    color:0x8a9f9c,roughness:.087,transparent:true,
    opacity:.042,depthWrite:false,envMapIntensity:1.51,side:THREE.DoubleSide,
  });
  clear.name='tastingGlass';
  markGlass(clear,null);
  clear.forceSinglePass=true;
  // The stem and rolled lips bend the view of the pale counter away
  // from the eye. Use the turning profile to locate this narrow band.
  // Keep specular highlights through alpha blending in the same pass.
  const profile=[[.029,0],[.03,.003],[.006,.008],[.003,.014],[.003,.065],
    [.005,.07],[.021,.076],[.031,.088],[.033,.103],[.03,.132],[.023,.156],
    [.0218,.1565],[.0215,.154]];
  clear.onBeforeCompile=shader=>{
    const ring='varying float vGlassRing;\n';
    shader.vertexShader=ring+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vGlassRing=uv.y*${profile.length-1}.;
    `);
    shader.fragmentShader=ring+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float flank=1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      float thick=1.-smoothstep(5.,6.,vGlassRing);
      float lip=max(1.-smoothstep(1.,1.35,vGlassRing),smoothstep(9.88,10.1,vGlassRing));
      diffuseColor.a+=.45*flank*flank+.092*thick+.29*lip;
      vec3 glint=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
      outgoingLight=(outgoingLight-glint)*.16+glint*(.62/max(.14,diffuseColor.a));
      #include <opaque_fragment>
    `);
  };
  for(const [x,z,lot] of [[-4.954,17.82],[-4.817,17.724,0],[-4.661,17.767],[-3.147,17.721,1],[-3.291,17.844]]) {
    const stemware=tube(profile,18);
    l.mesh(clear,stemware.translate(x,1.121,z),{cast:false});
    // Unlike the sealed bottles, most of the skylight passes straight
    // through these clear feet. A poured glass blocks a little more.
    contacts.push([x,z,.029,lot===undefined?.16:.36]);
    if(lot!==undefined) {
      // A two-wine flight is in progress. At this bowl radius a fill
      // height of 22 mm above the heel gives approximately 50 ml.
      const sample=tube([[.002,.074],[.019,.076],[.029,.088],[.0303,.098],
        [.028,.097],[.001,.097]],18);
      d.add(sample.translate(x,1.121,z),lot?0xd7ab50:0x691831,'metal');
    }
  }
  // A small price card slips into a cut in a low wooden foot.
  d.box(-2.651,1.128,17.794,.124,.016,.047,0x614733,'wood',.002);
  for(let i=-2;i<=2;i++)contacts.push([-2.651+i*.024,17.794,.012,.44]);
  d.box(-2.651,1.175,17.794,.151,.087,.002,0xcabc9e,'paint');
  print('wines',-2.651,1.175,17.792,.15,Math.PI);
  // The host keeps a tear-off order pad and pencil on the working side,
  // away from wet rims. The card faces guests on the opposite edge.
  d.box(-4.222,1.126,18.306,.119,.012,.157,0xb4a993,'paint',0,.13);
  print('order',-4.222,1.133,18.306,.118,.13,-Math.PI/2);
  d.rod([-4.125,1.124,18.22],[-4.102,1.124,18.352],.004,0x885737,'wood',6);
  d.rod([-4.102,1.124,18.352],[-4.1,1.124,18.363],.004,0xba9974,'wood',6,.001);
  for(const s of [-1,1])contacts.push([-4.221,18.306+s*.031,.044,.32]);
  // A dark spittoon beside the host's end of the table.
  const bowl=tube([[.074,0],[.093,.012],[.113,.132],[.111,.171],
    [.119,.19],[.111,.194],[.042,.144],[.039,.103]],18);
  d.add(bowl.translate(-5.619,1.12,17.743),0x3c4446,'metal');
  d.rod([-5.619,1.19,17.743],[-5.619,1.21,17.743],.077,0x19191a,'paint');
  contacts.push([-5.619,17.743,.074]);
}
