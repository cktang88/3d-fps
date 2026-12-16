// A map URL owns one physics world and one GPU scene. Switching locations
// releases the previous scene, including its workers and cached buffers.
export const MAPS = {
  depot: { ffa: true, name: 'Ironline Depot', district: 'Rail yard', zone: 'Courtyard', description: 'Cut through Repair and Parcels or take the long way around the rail yards.', color: '#e8b46b' },
  caldera: { name: 'Caldera', district: 'Power station', zone: 'Turbine hall', planScale: 14, description: 'Cross from the tunnel to the open ravine or follow the dogleg past the boilers.', color: '#ff8054' },
  saffron: { name: 'Saffron', district: 'Old town', zone: 'Fountain court', description: 'Wind between the gatehouses to the fountain or follow the bends of the silk market.', color: '#ffca64' },
  orchard: { name: 'Orchard', district: 'Vineyard', zone: 'Wine court', planScale: 16, description: 'Circle the estate by the loft and vines or enter the smaller court through the press gates.', color: '#b1dd73' },
  keel: { name: 'Keel', district: 'Arctic salvage', zone: 'Rib yard', planScale: 14, description: 'Pick a long run along the ridge, the ship or the mill. Watch for cuts through the hull.', color: '#9dd5ff' },
  tideway: { name: 'Tideway', district: 'Ferry terminal', zone: 'Concourse', description: 'Cross the diagonal halls beneath the departures board or slip between the trams.', color: '#62e4ee' },
};

// Free-for-all needs a separate set of distributed, protected starts.
export const supportsRound = (id, mode) => Object.hasOwn(MAPS, id) &&
  (mode !== 'ffa' || MAPS[id].ffa === true);

export const mapIdFrom = search => {
  const id = new URLSearchParams(search).get('map');
  return Object.hasOwn(MAPS, id) ? id : 'depot';
};

export function mapURL(id, current = globalThis.location?.href) {
  if (!current) return id === 'depot' ? './' : '?map=' + id;
  const url = new URL(current);
  if (id === 'depot') url.searchParams.delete('map');
  else if (Object.hasOwn(MAPS, id)) url.searchParams.set('map', id);
  return url.href;
}
