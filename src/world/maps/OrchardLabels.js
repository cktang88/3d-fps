import * as THREE from 'three';

// From the receiving book to the tasting bench. The east and west sides
// of the store hold different wines. Serials identify individual vessels.
export const lots = [
  { name:'RÉSERVE', year:2017, code:'08', ink:'#723029', cap:0x702839 },
  { name:'BLANC', year:2019, code:'21', ink:'#294838', cap:0xb99a56 },
];

// Extra rows of the existing sign canvas hold paper tags, a price
// list and small door plates. Leave a gutter inside each cell for mips.
export function estatePrint(level, material, c, row) {
  const regions = new Map();
  const paper = '#d9c8a5', ink = '#2b2520', cream = '#f8e8be';
  function panel(key, x, y, w, h, back, colour, paint) {
    regions.set(key,[x,row+y,w,h]);
    c.save();
    c.translate(x,row+y);
    c.fillStyle=back;
    c.fillRect(0,0,w,h);
    c.strokeStyle=colour;
    c.lineWidth=2;
    c.strokeRect(8,8,w-16,h-16);
    c.textAlign='center';
    c.textBaseline='middle';
    const word=(s,v,px,col=colour,style='bold',family='Georgia, serif')=>{
      c.font=style+' '+px+'px '+family;
      c.fillStyle=col;
      c.fillText(s,w/2,v,w-26);
    };
    paint(word);
    c.restore();
  }
  // The visitor sign belongs on the path side of the counter. Its
  // smaller width leaves room in this row for the two entrance plates.
  panel('counter',0,0,348,93,'#552921',cream,word=>word('DÉGUSTATION',50,39));
  panel('welcome',350,0,162,64,'#254437',cream,word=>word('ACCUEIL',34,26));
  panel('office',350,64,162,64,'#3e2b22',cream,word=>word('BUREAU',34,26));
  row+=128;
  for (let side=0;side<2;side++) {
    const {name,year,code,ink:stamp}=lots[side];
    for(let i=0;i<3;i++) {
      const serial=code+'–0'+(i+1);
      panel(serial,i*168,side*90,168,90,i===1?'#c7b68f':paper,stamp,word=>{
        word(name+'  '+year,27,17);
        word('N° '+serial,59,29,ink,'bold','monospace');
      });
    }
    panel('case'+side,side*256,180,256,92,'#c49c69','#522f22',word=>{
      word(name+'  ·  '+year,32,24);
      word('6 × 75 cl    LOT '+code,65,19);
    });
  }
  panel('private',0,272,224,78,'#203b36',cream,word=>word('PRIVÉ',41,40));
  panel('workshop',224,272,288,78,'#412920',cream,word=>word('TONNELLERIE',42,33));
  panel('press',0,350,224,82,'#7c6441','#302417',word=>{
    word('PRESSOIR',30,27);
    word('N° 3   ·   1924',58,16);
  });
  panel('table',0,432,224,80,'#5f3021',cream,word=>word('DÉGUSTATION',43,26));
  panel('wines',224,350,288,162,'#272d29','#e9dfc2',word=>{
    word('VINS DU DOMAINE',30,23);
    word(lots[1].name+'   '+lots[1].year,72,26,cream,'italic');
    word(lots[0].name+'   '+lots[0].year,103,26,cream,'italic');
    word('2 × 5 cl    /    8 €',136,19);
  });
  for(const s of [-1,1]) {
    panel(s<0?'west':'east',s<0?0:256,512,256,256,'#d7c9aa','#433124',word=>{
      word('P L A N   D U   D O M A I N E',26,13);
      // Rotate the plan to the person facing this sign. The local
      // horizontal axis points north when entering from the east.
      const x=z=>124-s*z*3.03, y=u=>132+s*u*2.43;
      const box=(a,b,w,d,col)=>{
        c.fillStyle=col;
        c.fillRect(x(b)-1.515*d,y(a)-1.215*w,d*3.03,w*2.43);
      };
      box(0,3,68,53,'#ece0bf');
      for(const t of [-1,1]) {
        box(25*t,0,4,8,'#99764f');
        for(const k of [-1,1])box(24*t,11*k,4,8,'#99764f');
        box(10*t,0,5,15,'#c3a071');
        box(14*t,-12,11,4,'#b29b78');
      }
      box(0,-16,18,8,'#946d48');
      box(0,10,14,2,'#99764f');
      box(12,19,8,13,'#946d48');
      for(const t of [-17,-9,-3,3,18])box(t,18,1.8,9,'#758046');
      // Keep all lettering on the paper. The gap between the two
      // western vineyard rows leaves a 15 px strip clear for VIGNES.
      c.fillStyle='#412a1a';
      c.font='bold 13px Georgia, serif';
      c.fillText('CAVE',x(-28),y(0),38);
      c.fillText('COUR',x(0),y(0),43);
      c.fillText('VIGNES',x(21),y(-13),51);
      c.fillStyle='#9c3123';
      c.beginPath();
      c.arc(x(0),y(30*s),5,0,2*Math.PI);
      c.fill();
      word('•   VOUS ÊTES ICI',230,13,'#9c3123');
    });
  }

  return (key,x,y,z,width,yaw=0,tilt=0,roll=0) => {
    const [u,v,w,h]=regions.get(key);
    const g=new THREE.PlaneGeometry(width,width*h/w);
    const uv=g.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(u+3+(w-6)*uv.getX(i))/material.map.image.width,
        1-(v+3+(h-6)*(1-uv.getY(i)))/material.map.image.height);
    }
    g.rotateZ(roll).rotateX(tilt).rotateY(yaw).translate(x,y,z);
    level.mesh(material,g,{cast:false});
  };
}
