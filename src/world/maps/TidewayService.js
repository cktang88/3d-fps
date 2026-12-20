// The port has suspended one sailing and delayed another during high
// winds. Passenger displays identify their last bulletin. The hands on
// the physical clocks keep advancing from that time in the match.
const startHour = 20, startMinute = 12;
export const bulletin = startHour + ':' + String(startMinute).padStart(2,'0');
export const cafeOpens = '05:30', cafeCloses = '20:00';
export const cafeHours = cafeOpens + ' – ' + cafeCloses;
export const salesHours = '06:00 – 20:00';

// The pay station, door plates and status lamps describe one snapshot of
// the left-luggage facility. Number from the top down, then left to right.
function luggagePlan() {
  const rows = { S:6, M:3, L:2 };
  let total=0, free=0;
  const banks = ['LMSSMMSSML','MSSLMSMSSL'].map(plan => Array.from(plan,size =>
    Array.from({length:rows[size]},() => {
      const finish=(total*19+3)%17, available=(total*37+11)%23>=9;
      if (available) free++;
      const number=String(++total).padStart(2,'0');
      return {size,number,available,finish};
    })));
  return {banks,total,free,summary:free+' of '+total+' free'};
}
export const luggage = luggagePlan();

export const vesselName = 'Stella Nord';
export const vesselDrums = 11;
export const vesselLabel = name => name.replace(/^(MS|MV) /,'').toUpperCase();
export const tramFares = [['Single', '£2.50', 'One journey'], ['Return', '£4.00', 'Back today'],
    ['Day ticket', '£6.50', 'Trams all day'], ['Ferry + tram', '£8.50', 'Best value']];
export const stops = ['Old Port', 'East Bank', 'Pier 06', 'Palace', 'Victoria', 'Junction'];
export const junctionCallingAt = stops.slice(stops.indexOf('Pier 06') + 1, -1).join(' · ');

// Pier 06 sits between Junction and Old Port. Offset opposite directions
// by seven minutes, with a fifteen minute headway on each platform.
export const nightLine = Array.from({length:6}, (_, i) => {
  const m = 14 + (i%2)*7 + Math.floor(i/2)*15;
  return ['20:'+m, i%2 ? stops[0] : stops.at(-1), 'Night Line', i%2 ? 'B' : 'A',
    i===0 ? 'Boarding' : 'On time'];
});

export const sailings = [
  ['19:50','Lumen Island','MS Aurora','06','Departed'],
  ['20:15','Dune Pier',vesselName,'06','Delayed 20:40'],
  ['20:25','Westport','MS Petrel','04','Gate closed'],
  ['20:30','Petrel Bay','MS Halcyon','02','Check-in closed'],
  ['21:30','Bay Central','MV Skerry','05','Cancelled'],
  ['22:20','North Light','MV Gannet','06','On time'],
  ['22:50','Lumen Island','MS Aurora','06','On time'],
];

// The shut boarding doors, the help desk and the portrait displays
// all identify the same delayed departure.
export const pierService = sailings.find(([, , ship]) => ship === vesselName);

export const arrivals = [
  ['19:35','Westport','MS Petrel','04','Landed'],
  ['19:58','Dune Pier',vesselName,'06','Landed'],
  // The inbound boat is still at the far end. Stella Nord cannot make
  // the crossing, turn round and return in 25 minutes in a high wind.
  ['21:05','Dune Pier','MS Tern','02','Delayed'],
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
