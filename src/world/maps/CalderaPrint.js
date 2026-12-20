// Logical texels. The four instrument doors occupy the right two thirds of
// the sheet at double density. Each projecting bezel shares its printed bounds.
import { ageSign } from './Signage.js';
import { printService } from './CalderaService.js';

const ink = '#1f292b', bone = '#eee8cd', black = '#111919';
const names = ['SYNCHRO', 'COOLING WATER', 'LUBE OIL', 'EXCITER'];
const controls = [
  { pilot:['SYNC','FAIL'], trim:['V TRIM','HZ SET','PHASE','ANGLE','DELAY','GAIN'], settings:[2,2,2,2,1,3] },
  { pilot:['PUMP A','PUMP B'], trim:['FLOW','LEVEL','INLET','BYPASS','DELAY','GAIN'], settings:[3,2,4,0,1,2] },
  { pilot:['PUMP A','PUMP B'], trim:['PRESS','TEMP','FEED','RETURN','DELAY','GAIN'], settings:[2,2,3,3,2,1] },
  { pilot:['FIELD','FAULT'], trim:['FIELD','VOLTS','TRIM','LIMIT','DELAY','GAIN'], settings:[3,2,2,3,1,2] },
];
const routes = [
  ['A','COLD RUN','#6ec9de','HEAT EXCHANGERS'],
  ['C','TURBINES','#edb24a','GENERATOR HALL'],
  ['D','BOILER','#ef7446','STEAM PLANT'],
  ['B','GALLERY','#c79bea','UPPER WALKWAY'],
  ['1','FLASH UNIT','#e9b544','STEAM SEPARATOR'],
  ['2','FLASH UNIT','#e9b544','STEAM SEPARATOR'],
  ['W','INTAKE','#93cdd6','WEST ACCESS'],
  ['E','OUTFLOW','#e59056','EAST ACCESS'],
];

// The projecting drum controls and printed rocker recesses use exactly
// the same switch centres, throw and indexed pilot lamp states.
export function switchPosition(id,row,col) {
  const u = 35.5+37*col, v = 216+42*row;
  // Running in automatic mode. The standby circuit, trip and reset
  // indicators must not light at random on the same running machine.
  const state = row===0 ? [2,0,0,0,2,0][col] :
    row===1 ? [2,0,2,0,0,0][col] : controls[id].settings[col];
  return {u,v,state,depth:row===2?0.019:state?0.013:0.008};
}

export function calderaPrint() {
  const canvas = document.createElement('canvas');
  canvas.width = 1792; canvas.height = 1344;
  const c = canvas.getContext('2d');
  const cells = [], instruments = [];
  const rect = (x,y,w,h,col) => { c.fillStyle=col; c.fillRect(x,y,w,h); };
  const text = (label,x,y,size,w,col=bone,font='bold',align='center') => {
    c.fillStyle=col; c.textAlign=align;
    c.font = font.includes('mono') ? 'bold '+size+'px monospace' : font+' '+size+'px Arial, sans-serif';
    c.fillText(label,x,y,w);
  };
  const dot = (x,y,r,col) => {
    c.fillStyle=col; c.beginPath(); c.arc(x,y,r,0,2*Math.PI); c.fill();
  };
  const line = (x,y,u,v,width,col) => {
    c.strokeStyle=col; c.lineWidth=width; c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); c.stroke();
  };
  const fade = (x,y,w,h,...colors) => {
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));
    rect(x,y,w,h,g);
  };
  const rim = (x,y,w,h) => {
    rect(x+1,y+2,w+0.8,h+1.3,'#09080787');
    fade(x,y,w,h,'#979890','#474b48','#2d3130','#121718','#737775');
    rect(x+1.4,y+1.4,w-2.8,h-2.8,black);
  };
  // Small physical inventory labels on the machine plates. Leave the
  // directional tile and the main legend clear of the smaller service text.
  const asset = (x,y,id) => {
    rect(x,y,67,26,'#d5d2bd');
    for(let j=0;j<21;j++) rect(x+3+j*2.9,y+2,0.8+(j*id%4)*0.53,12,ink);
    text('CG '+(4700+id),x+33,y+23,9,61,ink,'mono');
  };
  routes.forEach(([id,title,color,caption],i) => {
    const y=i*128, unit=i===4 || i===5;
    cells[i]=[0,y,512,128];
    c.save(); c.translate(0,y);
    rect(0,0,512,128,'#3d413e');
    rect(5,5,502,118,unit?'#ded8c4':'#213236');
    rect(6,6,108,116,color);
    rect(114,6,3,116,black); rect(117,6,1,116,'#fffbe189');
    text(id,60,96,93,83,ink);
    const fg=unit?ink:bone;
    text(title,134,82,66,i===3 ? 286 : 351,fg,'bold','left');
    if (i===3) {
      // Stairs identify the upper level. Leave travel direction to
      // the separate arrow beside the legend at each junction.
      for(let j=0;j<3;j++) {
        const u=431+16*j, v=78-15*j;
        rect(u,v,22,6,fg); rect(u+16,v-15,6,16,fg);
      }
      rect(479,33,19,6,fg);
    }
    rect(133,91,354,2.5,unit?'#914329':color);
    text(caption,135,110,14,220,fg,'bold','left');
    if (unit) {
      // Enamel safety strip, applied separately to each machine number.
      rect(305,97,117,17,'#984327');
      text('HOT SURFACE',363,110,13,106,bone);
      asset(420,95,Number(id));
    } else {
      text('CALDERA',486,110,12,108,color,'mono','right');
    }
    ageSign(c,0,0,512,128,225+i,unit?'salt':'enamel');
    c.restore();
  });

  // Scuffed, surface-applied hazard film has no return or visible screws.
  cells[8]=[0,1024,512,64];
  rect(0,1024,512,64,ink);
  for(let x=-64;x<512;x+=64) {
    c.fillStyle='#dfa329'; c.beginPath();
    c.moveTo(x,1088); c.lineTo(x+30,1024); c.lineTo(x+61,1024); c.lineTo(x+31,1088); c.fill();
  }
  ageSign(c,0,1024,512,64,316,'tape');
  // These are service identifiers used along a line. Serial numbers
  // belong on the individual machine, including its reverse face.
  ['CHILLER','SWITCHGEAR','CONDENSATE'].forEach((title,i)=>{
    const y=1088+i*84;
    cells[10+i]=[0,y,512,84];
    c.save(); c.translate(0,y);
    rect(0,0,512,84,'#323937');
    fade(4,4,504,76,'#bcbdae','#e0dbc6','#c5bfa9');
    const color=['#346975','#484841','#813e2b'][i];
    rect(5,5,95,74,color);
    if (i===1) {
      c.fillStyle=bone; c.beginPath();
      c.moveTo(55,13); c.lineTo(35,47); c.lineTo(52,47);
      c.lineTo(47,72); c.lineTo(72,35); c.lineTo(55,35); c.closePath(); c.fill();
    } else if (i===0) {
      c.save(); c.translate(53,42);
      for(let k=0;k<6;k++) {
        line(0,0,0,29,4,bone); line(0,18,8,12,3,bone); line(0,18,-8,12,3,bone);
        c.rotate(Math.PI/3);
      }
      c.restore();
    } else {
      for (const u of [31,53,75]) {
        c.beginPath(); c.moveTo(u,65);
        c.bezierCurveTo(u-18,47,u+18,37,u,18);
        c.strokeStyle=bone; c.lineWidth=4; c.stroke();
      }
    }
    text(title,113,53,45,359,ink,'bold','left');
    rect(113,58,356,1.5,color);
    text(['COOLING WATER','ELECTRICAL SERVICES','STEAM RETURN'][i],114,72,12,224,color,'bold','left');
    text('CALDERA',469,72,12,82,ink,'mono','right');
    ageSign(c,0,0,512,84,522+i,'salt');
    c.restore();
  });

  // Arc instruments have a separate pointer, pivot, fine divisions, overload
  // band, a unit legend and a calibration label below the glass.
  function meter(x,unit,maximum,reading) {
    rim(x-51,49,102,113);
    fade(x-45,56,90,80,'#aaa794','#efe9d1','#fffbe3','#d1cebc');
    const angle = t => (t-0.5)*1.29;
    const point = (a,r) => [x+Math.sin(a)*r,125-Math.cos(a)*r];
    for(let j=0;j<=30;j++) {
      const a=angle(j/30), major=j%5===0;
      const col=j>=26?'#a43521':ink;
      line(...point(a,61),...point(a,major?54:58),major?1.1:0.58,col);
      if(major) {
        const [u,v]=point(a,48);
        text(Math.round(maximum*j/30),u,v+2,5.4,10,col);
      }
    }
    text(unit,x,100,12,51,ink);
    text('CL 1.5',x,108,5,33,ink,'mono');
    line(x,126,...point(angle(reading),60),1.3,'#892819');
    dot(x,125,5,ink); dot(x,125,2.5,'#919188'); dot(x-1,124,0.9,'#fff');
    rect(x-35,143,70,11,'#b6b7ac');
    text(unit==='Hz'?'FREQUENCY':unit==='V'?'LINE VOLTS':unit==='bar'?'PRESSURE':'OIL TEMP',x,151,7.6,64,ink);
    for(const dx of [-40,40]) dot(x+dx,148,1.6,'#8b8a79');
    ageSign(c,x-45,56,90,80,330+x,'glass');
  }

  // Printed mimic diagrams on smoked panels. Small pilot lamps are local
  // highlights. The surrounding metal still receives the room's lighting.
  function mimic(id) {
    rim(15,46,226,123);
    const electric=id===3, color=electric?'#c7cbb3':'#9cc7c6';
    rect(19,50,218,114,electric?'#1a2a29':'#183138');
    text(electric?'FIELD SUPPLY':'PUMP HEADER',28,65,8.5,82,bone,'mono','left');
    text(electric?'110 V DC':'4.6 bar',227,65,9,56,'#b4dfa1','mono','right');
    rect(118,56,22,10,'#b8b6a7');
    text(electric?'E4':'P2',129,64,7.5,17,ink,'mono');
    line(129,66,129,81,1.8,color);
    line(48,81,207,81,2.4,color);
    const circuits=electric?['FIELD A','FIELD B','CHARGE','AUX DC']:['PUMP A','PUMP B','FILTER','RETURN'];
    circuits.forEach((name,j)=>{
      const u=48+j*53, standby=j===id;
      line(u,81,u,100,1.5,color); line(u,112,u,132,1.5,color);
      dot(u,81,2.5,color);
      text((electric?'K-':'P-')+(id*10+j+1),u-5,93,6.5,18,color,'mono','right');
      // Contact and pilot lens. The shaded ring is printed on the glass.
      rect(u-7,99,14,14,'#949689'); rect(u-6,100,12,12,black);
      line(u,111,u+(standby?5:0),101,1.8,bone);
      dot(u+13,106,4.7,'#0b1316');
      dot(u+13,106,3.2,standby?'#efb24f':'#70caa2');
      dot(u+12,105,1.3,'#ffffdb');
      dot(u,134,8,color); dot(u,134,6.7,'#142123');
      text(electric?'M':'P',u,137,8,11,color);
      text(name,u,156,8,48,bone,'mono');
    });
    ageSign(c,19,50,218,114,175+id,'glass');
  }

  for(const [id,title] of names.entries()) {
    const x=512+id%2*512, y=Math.floor(id/2)*672;
    const reliefs=[];
    instruments[id]={cell:[x,y,512,672],reliefs};
    // The UV inset on this 2x cell is four actual texels, two logical ones.
    const raised = (u,v,w,h,d) => reliefs.push([(u-2)/252,(v-2)/332,w/252,h/332,d]);
    c.save(); c.translate(x,y); c.scale(2,2);
    rect(0,0,256,336,['#68716e','#566862','#75695b','#626660'][id]);
    rim(23,13,210,25);
    text(title,34,31,15,131,bone,'bold','left');
    rect(173,17,54,17,'#dbd2b8'); text('C-0'+(id+1),200,30,11,47,ink,'mono');
    raised(23,13,210,25,0.006);
    if(id%2) {
      mimic(id);
      raised(15,46,226,123,0.019);
    } else {
      meter(74,id?'bar':'Hz',id?6:60,id?0.61:50/60);
      meter(182,id?'°C':'V',id?120:600,id?0.42:400/600);
      for(const u of [23,131]) raised(u,49,102,113,0.023);
    }
    rect(16,175,222,11,'#2c302b');
    text(id%2?'REMOTE INDICATION':'LOCAL CONTROL',22,183,7.4,125,bone,'mono','left');
    text('CAL.  07 / 2'+id,231,183,7.4,76,'#d5b377','mono','right');
    const labels=[
      ['RUN','HOLD','TEST','RESET','AUTO','MAN'],
      ['MAIN','AUX',...controls[id].pilot,'TRIP','ACK'],
      controls[id].trim,
    ];
    for(let row=0;row<3;row++) for(let col=0;col<6;col++) {
      const {u,v,state,depth}=switchPosition(id,row,col);
      const lamp=state===1?'#f8b14f':state===2?'#86d6aa':'#494e48';
      rim(u-16,v-24,32,39);
      // Printed legends slide into the holder above each rocker.
      rect(u-13.8,v-21.6,27.6,9,row===1 && col===4?'#d9945e':'#d1cbb1');
      text(labels[row][col],u,v-14.4,7.3,24.6,black);
      if(row===2) {
        dot(u,v+1,10.9,'#918e7c'); dot(u,v+1,9.3,'#242829');
        c.save(); c.translate(u,v+1); c.rotate((state-2)*0.55);
        rect(-2.9,-7.5,5.8,15,'#111617'); rect(-0.9,-8,1.8,6,'#eedfb9'); c.restore();
      } else {
        fade(u-10,v-9,20,21,state?'#808079':'#1b1c1b','#393c3c',state?'#131819':'#71776e');
        rect(u-8,v-7,16,6,lamp); rect(u-7.5,v-6.7,15,1.2,'#ffffed4b');
        for(let i=0;i<3;i++) rect(u-7,v+3+i*2,14,0.7,'#9d988c8c');
      }
      raised(u-12,v-10.5,24,23.5,depth);
    }
    ageSign(c,0,0,256,336,127+id);
    c.restore();
  }
  const relief = printService(c,cells,{rect,text,dot,line,rim,fade});
  return {canvas,cells,instruments,relief};
}
