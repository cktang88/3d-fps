// Player feet followed by the look-at point. The first view on each map
// faces the central landmark and doubles as the scoped benchmark view.
export const views = {
  caldera: [
    ['turbines', -11,0,5, 1,3,0], ['gallery', 8,3.6,-10, -2,2,1],
    ['ravine', -22.5,0,-21, 0,2.7,-21], ['boiler', 13,0,21.2, 6.5,2.45,22.23],
    ['entry', -40.6,0,4, -34,2,6.7], ['drum', 0.3,0,3.8, 5,2.55,2],
  ],
  saffron: [
    ['tower', 3,0,4.6, -0.5,6,-9.7], ['stalls', -9,0,4, 7,2,-3], ['souk', 0,0,14, 2,2.3,24],
    ['arcade', -12,0,21, 1,2,21], ['terrace', 8,2.8,-22, -10,3,-13], ['alley', -29,0,-5, -15,2,1],
  ],
  tideway: [
    ['hall', -12,0,-2.3, 0,3,1], ['ferry', -20,0,-15, 0,5,-37], ['walk', -8,3,-18.9, 8,3,-11],
    ['tram', 20,0,16, -10,2.3,20], ['kiosk', -11,0,2, -7,1.9,6], ['underpass', -7,0,-19.9, 2,1.8,-20],
  ],
};

export function cameraPose([name, x, y, z, tx, ty, tz]) {
  return {
    name, pos: [x, y + 0.02, z],
    yaw: Math.atan2(x - tx, z - tz),
    pitch: Math.atan2(ty - y - 1.65, Math.hypot(x - tx, z - tz)),
  };
}
