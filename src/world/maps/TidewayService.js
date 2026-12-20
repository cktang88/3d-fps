// The port has suspended one sailing and delayed another during high
// winds. Passenger displays identify their last bulletin. The hands on
// the physical clocks keep advancing from that time in the match.
const startHour = 20, startMinute = 12;
export const bulletin = startHour + ':' + String(startMinute).padStart(2,'0');

export const sailings = [
  ['19:50','Lumen Island','MS Aurora','06','Departed'],
  ['20:15','Dune Pier','Shuttle','06','Delayed 20:40'],
  ['20:25','Westport','MS Petrel','04','Gate closed'],
  ['20:30','Petrel Bay','MS Halcyon','02','Check-in closed'],
  ['21:30','Bay Central','MV Skerry','05','Cancelled'],
  ['22:20','North Light','MV Gannet','06','On time'],
  ['22:50','Lumen Island','MS Aurora','06','On time'],
];

export const arrivals = [
  ['19:35','Westport','MS Petrel','04','Landed'],
  ['19:58','Dune Pier','Shuttle','06','Landed'],
  ['21:05','Dune Pier','Shuttle','02','Delayed'],
  // Leave Pier 06 clear while the late shuttle boards and sails.
  ['21:15','North Light','MV Gannet','06','On time'],
  ['21:55','Bay Central','MV Skerry','05','Cancelled'],
  ['22:45','Petrel Bay','MS Halcyon','02','On time'],
];

// Clockwise angles from 12 o'clock. The minute and hour hands move
// with elapsed time. The seconds hand clicks at the end of each second.
export function stationAngles(t, result = []) {
  const minute = startMinute + t/60;
  const phase = Math.max(0, (t%1-.92)/.08);
  result[0] = (Math.floor(t)+phase*phase*(3-2*phase)) * Math.PI/30;
  result[1] = minute * Math.PI/30;
  result[2] = (startHour%12 + minute/60) * Math.PI/6;
  return result;
}
