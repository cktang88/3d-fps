import * as THREE from 'three';

const black=0x202728, grey=0x425052, rubber=0x151919, zinc=0x8f9590;

// All dimensions in metres. The desk coordinate frame looks from the
// operator towards the wall. A monitor's cable entry is left of its foot.
export function officeHardware(solid, desk, slab, inset, cabled) {
  const { x,z,top,base,side:s,job }=desk, yaw=s===1?0:Math.PI;
  const point=(u,v,w)=>[x+u*s,top+v,z+w*s];
  const cord=(points,r=.004,colour=rubber,steps=10)=>
    solid.pipe(points.map(p=>point(...p)),r,colour,'laminate',5,steps);

  if (cabled || job==='radio') {
    const h=top-base;
    // A floor outlet beneath the desktop. Conduit runs up the pedestal's
    // rear corner to a protected socket strip on the steel cross rail.
    slab(-.188,-h+.006,-.24,.165,.012,.135,zinc,'metal');
    slab(-.188,-h+.016,-.24,.09,.012,.074,black);
    slab(-.121,-.117,-.295,.226,.071,.066,black,'powder',.005);
    slab(-.121,-.078,-.295,.156,.026,.04,zinc,'metal');
    for (const u of [-.188,-.122,-.056]) {
      slab(u,-.119,-.255,.049,.047,.017,0x727876,'laminate',.003);
      slab(u,-.119,-.24,.03,.031,.022,black,'laminate',.003);
    }
    cord([[-.188,-h+.018,-.24],[-.211,-h+.079,-.23],[-.227,-.236,-.23],[-.188,-.12,-.23]],.009,grey);
    // The floor box is close to the left edge, outside the chair's legs.
    if (cabled) {
      // Compact computer slots into a two-piece cradle below the grommet.
      slab(.235,-.159,-.263,.29,.127,.104,0x343e40,'powder',.006);
      slab(.235,-.159,-.21,.279,.116,.006,black);
      for(const u of [.118,.352]) {
        slab(u,-.08,-.264,.033,.031,.106,zinc,'metal');
        slab(u,-.161,-.32,.033,.19,.01,zinc,'metal');
        slab(u,-.23,-.263,.034,.015,.106,zinc,'metal');
      }
      for(let i=0;i<8;i++) slab(.139+i*.022,-.172,-.206,.011,.036,.003,rubber);
      slab(.352,-.146,-.204,.021,.016,.008,0x929894,'metal');
      cord([[.032,-.04,-.296],[.032,-.105,-.31],[.043,-.158,-.302],[.098,-.165,-.3]]);
      cord([[-.122,-.12,-.232],[-.102,-.18,-.212],[.005,-.2,-.24],[.097,-.176,-.248]]);
    }
  }

  if (job==='dispatch') {
    // A glazed mug, rounded lip and visible inner wall above the drink.
    const [mx,my,mz]=point(-.49,0,.047);
    const profile=[[.032,0],[.037,.002],[.039,.009],[.042,.094],[.041,.097],
      [.038,.098],[.037,.095],[.035,.027],[0,.013]].map(([r,y])=>new THREE.Vector2(r,y));
    solid.add(new THREE.LatheGeometry(profile,24).translate(mx,my,mz),0x4b8581,'laminate');
    solid.add(new THREE.TorusGeometry(.026,.0055,7,18).scale(.87,1.11,1)
      .translate(mx+.048,my+.051,mz),0x4b8581,'laminate');
    // Coffee has a dark body and a narrow specular meniscus at the rim.
    solid.add(new THREE.CircleGeometry(.0366,32).rotateX(-Math.PI/2)
      .translate(mx,my+.072,mz),0x27190e,'laminate');
    solid.add(new THREE.TorusGeometry(.0357,.00095,5,32).rotateX(-Math.PI/2)
      .translate(mx,my+.072,mz),0x634429,'glass');
    // The closed ledger sits beyond the mug at the back of the desk.
    slab(-.48,.0125,-.233,.316,.025,.19,0x374944,'laminate',.003);
    slab(-.48,.012,-.136,.301,.018,.006,0xd3c9ad);
  }

  if (job==='radio') {
    // Inclined channel head, handset with a raised central grip, slotted
    // loudspeaker and a coiled cord with strain relief at either end.
    const u=.088, w=-.084, y=.081, pitch=-1.09;
    const local=new THREE.Matrix4().makeRotationY(yaw)
      .multiply(new THREE.Matrix4().makeRotationX(pitch)).setPosition(...point(u,y,w));
    slab(u,.01,w,.317,.02,.202,black,'laminate',.005);
    slab(u,.047,w-.049,.258,.086,.052,grey,'powder');
    solid.add(new THREE.BoxGeometry(.322,.178,.041).applyMatrix4(local),grey,'powder');
    const [a,b,d]=point(u,y+.021*Math.sin(-pitch),w+.021*Math.cos(pitch));
    inset(a,b,d,.307,.163,802,1834,218,115,yaw,pitch,true);
    const [lx,ly,lz]=point(u-.049,y+.022*Math.sin(-pitch)+.043*Math.cos(pitch),
      w+.022*Math.cos(pitch)+.043*Math.sin(pitch));
    inset(lx,ly,lz,.138,.033,804,1955,208,50,yaw,pitch,false);
    for(const sign of [-1,1]) {
      solid.add(new THREE.CylinderGeometry(.015,.017,.018,14).rotateX(Math.PI/2)
        .translate(sign*.023-.036,-.042,.029).applyMatrix4(local),rubber,'laminate');
      const v=.081*sign;
      slab(.327,.016,w+v,.092,.032,.077,grey,'powder',.006);
      slab(.327,.051,w+v,.077,.043,.063,black,'laminate',.013);
    }
    slab(.327,.076,w,.046,.034,.18,black,'laminate',.014);
    const spring=[[.325,.045,w+.112],[.305,.026,.098]];
    for(let j=0;j<=70;j++) {
      const a=j*Math.PI/3.5;
      spring.push([.296-j*.0026,.014+.009*Math.cos(a),.119+.009*Math.sin(a)]);
    }
    spring.push([.104,.025,.084],[.143,.026,w+.078]);
    cord(spring,.0028,rubber,82);
    solid.rod(point(.014,0,-.299),point(.014,.006,-.299),.028,black,'laminate');
    cord([[.04,.034,w-.09],[.029,.011,-.229],[.014,.009,-.295],[.014,-.07,-.3],
      [-.048,-.165,-.206],[-.056,-.119,-.231]],.0045,rubber,15);
  }

  if (job==='handover') {
    // Slots for signed and unsigned copies. A loose set is ready to sign.
    for (const [j,col] of [0x536866,0x8d5536].entries()) {
      const y=.006+.081*j;
      slab(.23,y,-.039,.297,.012,.367,col,'powder');
      slab(.23,y+.04,-.218,.295,.069,.01,col,'powder');
      for(const side of [-1,1]) slab(.23+side*.143,y+.04,-.039,.01,.069,.35,col,'powder');
      slab(.23,y+.018,-.045,.218,.024,.301,0xd9ceb7);
      inset(...point(.228,y+.031,-.04),.21,.291,j?160:480,1833,154,212,yaw,-Math.PI/2,true);
    }
    solid.rod(point(-.224,.006,.017),point(-.265,.006,.166),.005,inkBlue,'laminate',8);
  }
}

const inkBlue=0x285173;
