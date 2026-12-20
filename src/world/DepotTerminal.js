// Four applications share the right half of the office atlas. The left
// half contains the forms, keys, file cards and short-range switch labels.
export const terminals = ['reception', 'dispatch', 'shipping', 'control'];
export const terminalCell = i => [1064, i*512+4, 944, 504];

const sessions = [
  ['Visitor register', 'Driver check-in', 'Desk 03', 'New arrival', 'Signed copies'],
  ['Movement register', 'Train desk', 'Desk 01', 'Movements', 'Inspection log'],
  ['Packing list', 'Shipping', 'Desk 04', 'Open lots', 'Carton labels'],
  ['Switch panel', 'Control', 'Desk 07', 'Overview', 'Route requests'],
];
const hint = [
  ['Booking search', 'Waiting for scan', 'Read the reference', 'from the waybill.', 'Match the plate to', 'the booking before', 'issuing a pass.'],
  ['Handover', 'NY-024', 'Transfer road', 'Switch 203 blocked', 'Inspection needed', 'Hold in register', 'until confirmed.'],
  ['Output device', 'Label printer', '40 × 80 mm', 'Thermal roll', 'Queue empty', 'Ready for NY-165', 'Carton 07 of 08'],
  ['Active interlock', '203   Transfer', 'Route request held', 'Lot NY-024', 'Awaiting release', 'Dispatch notified', 'No override'],
];
const messages = [
  ['Gate reader connected', 'Waiting for a booking number'],
  ['Movement NY-024 held at 203', 'Inspection outstanding'],
  ['NY-165-06 printed', '2 cartons outstanding'],
  ['Inspection lock applied', '203 held by control'],
];

// A muted desktop with a selected task, navigation tree, inspector, event
// strip and keyboard commands. Keep the operational data in one drawing
// shared with the room's other records. No invented live date or clock.
export function terminal(c, index, drawTask) {
  const [u,v,w,h] = terminalCell(index);
  const [name,section,station,tab,other] = sessions[index];
  const rect = (x,y,w,h,color) => { c.fillStyle=color; c.fillRect(x,y,w,h); };
  const line = (x,y,s,color='#c6ced2',size=13,max=600) => {
    c.fillStyle=color;
    c.font=size+'px sans-serif';
    c.fillText(s,x,y,max);
  };
  c.save();
  c.translate(u,v);
  c.textAlign='left';
  c.textBaseline='middle';
  rect(0,0,w,h,'#151d23');
  rect(0,0,w,24,'#394854');
  rect(6,5,12,14,'#88a2a8');
  rect(8,9,8,2,'#253039');
  rect(8,13,6,2,'#253039');
  line(26,13,name+'   -   North yard   -   '+station,'#ced7db');
  line(w-74,12,'−     □     ×');
  rect(0,24,w,26,'#aeb7b9');
  line(9,37,'File       Edit       View       Records       Tools       Window       Help','#1a2228');
  rect(0,51,w,27,'#374148');
  line(9,65,'‹     ›       |       North yard      /      '+section+'      /      '+tab);
  line(819,65,'●   Connected','#abc8af');
  rect(0,79,156,398,'#252e34');
  line(11,94,'Workspace','#91a3ae',12);
  for (const [i,label] of ['North yard',section,tab,other,'Print queue','Reports','Previous shifts'].entries()) {
    const indent = i===0 ? 8 : i===2 || i===3 ? 39 : 23;
    if (i===2) rect(3,102+i*23,150,21,'#435b6a');
    rect(indent,109+i*23,8,8,i<2 ? '#aa9659' : '#73828b');
    line(indent+14,113+i*23,label,undefined,13,147-indent-14);
  }
  rect(157,78,787,26,'#2e393f');
  rect(161,80,144,24,'#435564');
  line(172,93,tab);
  line(321,93,other,'#a3b0b6');
  rect(161,109,546,293,'#101920');
  c.save();
  c.translate(161,109);
  c.scale(546/396,293/212);
  drawTask();
  c.restore();
  rect(712,109,227,293,'#20292f');
  rect(712,109,227,24,'#374349');
  for (const [i,label] of hint[index].entries()) {
    line(722,i===0 ? 122 : 133+i*24,label,i===1 ? '#d3b268' : '#b8c3c5',i===1?16:13);
  }
  const control = index===1 || index===3;
  // Indicators on the right follow actual switch 203 and lot 165.
  if (control) {
    rect(722,324,204,1,'#687880');
    line(722,340,'Inspection interlock');
    rect(723,358,10,10,'#d49b58');
    line(742,363,'203     Blocked');
    rect(723,379,10,10,'#749d8a');
    line(742,384,'304     Available');
  } else {
    rect(722,336,205,24,'#536168');
    line(733,348,index===0?'F2   Find booking':'F3   Print next label');
    line(733,377,'Esc   Cancel','#95a6ab');
  }
  rect(161,407,778,70,'#253037');
  rect(161,407,778,20,'#3b494f');
  line(169,418,'Event log     |     Current shift','#c1c9cf',12);
  for (const [i,m] of messages[index].entries()) {
    const y=440+i*22;
    rect(171,y-4,7,7,i===1&&control?'#d29b58':'#799284');
    line(193,y,section,'#91a5ad',12);
    line(331,y,m,undefined,12);
  }
  rect(0,480,w,24,'#47555b');
  line(9,492,'Ready      |      '+station+'     |     '+section+'     |     North yard');
  line(849,492,'NUM    INS','#adb7ba',12);
  c.restore();
}
