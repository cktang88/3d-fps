import { Vector3 } from 'three';

export const ROTATION_SECONDS = 45;

// The y coordinate is the scoring floor. A second floor in the same
// footprint (e.g. the path below Cellar Loft) must remain a separate route.
const site = (name, z, radius, y = 0, x = 0) => ({ name, center: new Vector3(x, y, z), radius });
const sites = {
  depot: [site('Courtyard', 4, 7), site('Warehouse', -41.5, 6, 0, 3), site('Dispatch', 38, 5, 0, 4.1)],
  caldera: [site('Turbine hall', 0, 6), site('North ravine', -21, 4.5), site('Boiler tunnel', 20, 4.5, 0, 3.1)],
  saffron: [site('Fountain court', 0, 6), site('Cistern walk', -22, 2.4, 2.8, -3.4), site('Silk souk', 21, 4.5, 0, 2.6)],
  tideway: [site('Concourse', 0, 6), site('Quayside', -14, 4), site('Tram lane', 18, 4.5)],
  orchard: [site('Wine Court', 0, 4.5), site('Cellar Loft', -13, 3.2, 3, -2), site('Vine Arbour', 15.7, 4.5, 0, 4.5)],
  keel: [site('Rib yard', 0, 5), site('Ridge', -21, 5, 0, 2.6), site('Machine Hall', 22, 5, 0, -2.6)],
};

export function rotationSites(mapId) {
  return sites[mapId] ?? sites.depot;
}

// Cache the nearest half of the home pads once per move. Keep references
// to the original pads so spawn cooldowns survive the change of objective.
export function selectSite(control, index, spawns) {
  const { sites } = control;
  const { center, name, radius } = sites[index];
  control.center.copy(center);
  control.radius = radius;
  control.index = index;
  control.site = name;
  control.nextSite = sites[(index + 1) % sites.length].name;
  control.remaining = ROTATION_SECONDS;
  control.enteredTeams = 0;
  control.preferred = [0, 1].map(team => {
    const pads = [...spawns[team]].sort((a, b) => a.pos.distanceToSquared(center) - b.pos.distanceToSquared(center));
    return pads.slice(0, Math.ceil(pads.length / 2));
  });
}
