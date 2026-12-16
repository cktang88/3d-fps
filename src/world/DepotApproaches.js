import * as THREE from 'three';

const steel=0xa9a998, iron=0x4d4d42, dark=0x282822;
const sides=[-1,1];

// Work from the OUTSIDE face of each precast panel. These shallow fittings
// stay within the 35 cm shoulder of the existing plinth. Break the conduits
// at returns and gaps so they never pass through an open route.
export function dressApproaches(level,layer,box) {
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  for (const [x,zc,s] of level.spawnPanels) {
    const n=v(s,0,0);
    const j=Math.round((zc-.75)/1.5);
    // Vertical sealant joints and local drips from the lifting sockets.
    const face=(u,y,z,w,h,tone)=>layer.add(new THREE.PlaneGeometry(w,h)
      .rotateY(s*Math.PI/2).translate(x+s*u,y,z),tone);
    face(.003,1.949,zc-.733,.025,2.894,iron);
    face(.004,.527,zc,1.47,.041,0x554b3d);
    if (j%3!==0) level.decalA('leak'+Math.abs(j%4),v(x,2.103,zc-.118),n,
      1.32,2.558,0,{lift:.006,flip:j%2===0});
    for(const y of [1.08,2.136]) for (const k of sides) {
      face(.008,y,zc+.502*k,.029,.034,dark);
    }
    const bracket=zc+.593;
    box(iron,x+s*.01,.69,bracket,.02,.279,.177);
    for (const y of [.617,.758]) {
      layer.add(new THREE.CircleGeometry(.031,6).rotateY(s*Math.PI/2)
        .translate(x+s*.022,y,bracket),j%2===0?0x9c623b:steel);
    }
    if (j%3===0) {
      // Rust grows outwards from the fixing rather than across the slab.
      level.decalA('leak1',v(x,.649,bracket-.04),n,.289,.279,0,{lift:.025});
    }
  }

  for (const [x,s,a,b] of [
    [-50,-1,-22.5,-2.41],[-50,-1,2.419,16.583],[-50,-1,16.914,23.999],
    [51.5,1,-20.997,-9.003],[51.5,1,-5.996,7.493],[51.5,1,10.504,16.579],
    [51.5,1,16.93,20.99],
  ]) {
    const rail=x+s*.294;
    for (const y of [2.691,2.807]) layer.rod([rail,y,a],[rail,y,b],.026,steel,'paint',6);
    for(let z=a+.38;z<b;z+=1.48) box(iron,x+s*.231,2.749,z,.201,.273,.065);
    for (const k of sides) {
      const z=k<0?a+.089:b-.089;
      box(iron,rail,2.748,z,.213,.34,.223);
      box(steel,rail+s*.11,2.748,z,.039,.281,.176);
    }
    // Down-facing lamps in angled hoods. Emission shares the signage
    // sheet, with no dynamic lights or extra shadow pass.
    const spacing=s>0 ? 4.54 : 5.25;
    for(let z=a+(s>0 ? 1.13 : 1.96);z<b-.74;z+=spacing) {
      box(iron,x+s*.221,2.469,z,.172,.635,.165);
      box(dark,x+s*.335,2.382,z,.254,.18,.536);
      layer.box(x+s*.327,2.50,z,.319,.109,.582,0x80796b,'paint',0,0,0,-s*.218);
      box(0xffdc92,x+s*.341,2.281,z,.221,.032,.448,0,true);
      for (const k of sides) box(iron,x+s*.317,2.321,z+k*.253,.263,.151,.038);
      const u=x+s*.194;
      box(iron,u,3.078,z,.151,.265,.397);
      for (let j=0;j<4;j++) box(steel,u+s*.084,2.982+.063*j,z,.038,.024,.376);
    }
  }

  // The throat of a drain meets the asphalt just before the road kerb.
  // Shape the ribs as single faces rather than hundreds of boxes.
  for (const [x,z] of [[-51.34,9.095],[-51.36,3.383],[52.989,-10.697],
    [52.948,-1.324],[53.255,11.22],[-51.264,-13.706]]) {
    const y=level.groundTop(x,z);
    box(dark,x,y+.006,z,.603,.014,.506);
    for (const k of sides) {
      box(iron,x,y+.017,z+k*.229,.588,.012,.039);
      box(iron,x+k*.277,y+.017,z,.042,.012,.419);
    }
    for(let i=0;i<8;i++) {
      layer.add(new THREE.PlaneGeometry(.032,.418).rotateX(-Math.PI/2)
        .translate(x-.231+i*.066,y+.022,z),i%3===0?0x84664e:0x71746a);
    }
    level.groundDecal('crack',x,z,1.638,.953,z*.62);
  }
  for (const [a,b,z] of [[-57.3,-50.62,8.843],[52.22,57.357,-8.93],
    [52.2,57.398,8.861],[-56.94,-50.81,-15.42]]) {
    for(let x=a+.3;x<b-.2;x+=.69)
      layer.add(new THREE.PlaneGeometry(.46+.063*Math.sin(x*19),.105)
        .rotateX(-Math.PI/2).translate(x,level.groundTop(x,z)+.009,z),0xddac53);
  }
}
