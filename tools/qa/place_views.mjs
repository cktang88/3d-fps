import { views } from '../../src/world/MapViews.js';
import { inspection } from './map_inspection.mjs';

// Supplement the existing cameras with approaches to the quieter side streets,
// machinery and upper floors. Same feet and look-at convention as MapViews.
const approaches = {
  depot: [
    ['power',14,0,-45,13,2,-45], ['upperOffice',3,3.4,42,0,5,40],
    ['outsideAC',-5,0,45,-4,4,44], ['westRail',-47,0,-8,-52,2,-12],
    ['pumpHouse',14,0,-15,16,2,-17],
  ],
  caldera: [
    ['pump',17.8,0,-33,17.81,2,-35.06], ['eastIntake',39,0,0,35.63,3,0],
    ['westBoiler',-10.4,0,17.77,-7.76,3,17.77], ['westIntake',-39,0,0,-35.63,3,0], ['innerWest',-5,0,18,-7,3,17], ['innerEast',5,0,22,7,3,23],
  ],
  saffron: [
    ['westShop',-19,0,16.8,-19,2,15.1], ['eastShop',19,0,16.8,19,2,15.1],
    ['westAC',-25,0,-8,-25,3,-12], ['eastAC',26.86,0,-14.12,25,3,-12],
    ['westPalm',-22,0,-25,-20,3,-26], ['eastPalm',22.4,0,-24.2,22,3,-26],
  ],
  orchard: [
    ['westCorner',-23,0,-20,-20,4,-21],
    ['cooperage',11.95,0,30.8,12.55,2.84,23.3],
  ],
  keel: [['westPower',-14,0,4,-13,2,7], ['eastPower',13,0,-4,13,2,-7]],
  tideway: [
    ['westTram',-12,0.25,19,-9,2,20], ['vent',-32,0,0,-33,3,-2],
    ['westPier',-23,0,-24,-25,1,-26],
  ],
};

export function listeningPositions(id) {
  // The two framing shots below intersect scenery at standing height.
  return [...(views[id] ?? []), ...inspection[id], ...approaches[id]]
    .filter(([name]) => !(id === 'orchard' && name === 'press' || id === 'tideway' && name === 'ferry'));
}
