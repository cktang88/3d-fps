// Player feet followed by the look-at point. The first view on each map
// faces the central landmark and doubles as the scoped benchmark view.
export const views = {
  orchard: [
    ['chateau',-3,0,4,0,5,-16], ['loft',-6,3,-13,6,3.6,-13], ['arbour',-12,0,15,1,2,15],
    ['press',2,0,8,4,2,5], ['harvest',-1,0,16,-3,1.31,18], ['entry',-31.78,0,2.55,-26.66,2,5.37],
  ],
  keel: [
    ['ribs',-20,0,-7,0,5,0], ['ridge',-7,3.4,-20,8,6,-32], ['gantry',16,0,6.3,-3,6,-6],
    ['hall',-13,0,24.9,4,3,22], ['winch',-1.5,0,21.75,-6,1.65,18], ['ice',23,0,-25,0,6,-18],
  ],
  caldera: [
    ['turbines', -11,0,5, 1,3,0], ['gallery', 8,3.6,-10, -2,2,1],
    ['ravine', -22.5,0,-22.8, -13,2.05,-23], ['boiler', 13,0,21.2, 6.5,2.45,22.23],
    ['entry', -40.44,0,0.84, -35,1.62,5.65], ['drum', 0.3,0,3.8, 5,2.55,2],
  ],
  saffron: [
    ['tower', 3,0,4.6, -0.5,6,-9.7], ['stalls', -9,0,4, 7,2,-3], ['souk', 0,0,14, 2,2.3,24],
    ['arcade', -12.15,0,24, 1,2,23.5], ['terrace', 8,2.8,-22, -10,3,-13], ['alley', -29,0,-5, -15,2,1],
  ],
  tideway: [
    ['hall', -12,0,-2.3, 0,3,1], ['ferry', -18.85,0,-16.65, 0,5,-37], ['walk', -8,3,-18.9, 8,3,-11],
    ['tram', 20,0.25,16, -10,2.3,20], ['kiosk', -11,0,2, -7,1.9,6], ['underpass', -7,0,-19.9, 2,1.8,-20],
  ],
};

export function cameraPose([name, x, y, z, tx, ty, tz]) {
  return {
    name, pos: [x, y + 0.02, z],
    yaw: Math.atan2(x - tx, z - tz),
    pitch: Math.atan2(ty - y - 1.65, Math.hypot(x - tx, z - tz)),
  };
}
