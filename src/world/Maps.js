// A map URL owns one physics world and one GPU scene. Switching locations
// releases the previous scene, including its workers and cached buffers.
export const MAPS = {
  depot: { name: 'Ironline Depot', district: 'Rail yard', zone: 'Courtyard', description: 'Cross the yard bridge or slip through the sidings beneath it.', color: '#e8b46b' },
  caldera: { name: 'Caldera', district: 'Power station', zone: 'Turbine hall', description: 'The ravine and boiler tunnel circle the turbines. Stairs lead to the gallery.', color: '#ff8054' },
  saffron: { name: 'Saffron', district: 'Old town', zone: 'Fountain court', description: 'Cross the fountain court, take the high terrace or wind through the covered market.', color: '#ffca64' },
  orchard: { name: 'Orchard', district: 'Vineyard', zone: 'Wine court', planScale: 20, description: 'Circle the estate by the loft and vines or enter the smaller court through the press gates.', color: '#b1dd73' },
  keel: { name: 'Keel', district: 'Arctic salvage', zone: 'Rib yard', planScale: 14, description: 'Find the stripped hull between the ice ridge and the salvage sheds.', color: '#9dd5ff' },
  tideway: { name: 'Tideway', district: 'Ferry terminal', zone: 'Concourse', description: 'The promenade overlooks the waterfront. The tram lane skirts the terminal.', color: '#62e4ee' },
};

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
