import { panelWidth, panelHeight } from './TidewayFormwork.js';

// Local extras are downloaded in parallel with the active level's props.
// Clamped sRGB atlases are the default. Tile scans and linear data opt in.
const textures = {
  depot: {
    freightAtlas:['Depot/freight'],
    veneerColor:['Depot/oak',true,true],
    veneerNormal:['Depot/oak_normal',false,true],
    veneerRoughness:['Depot/oak_roughness',false,true],
  },
  // adPhotos: CC0 photographs for the posters, read once into the sign atlases.
  tideway: {enamelScan:['BlueMetalPlate/packed',false,true], adPhotos:['TidewayAds/photos']},
  caldera: {
    ridgeAtlas:['Caldera/ridge'],
    basaltAtlas:['Caldera/basalt',true,true],
    railAtlas:['Caldera/rail',true,true],
  },
  saffron: {
    saffronPalm:['Saffron/palm'],
    saffronBark:['Saffron/bark',true,true],
    saffronBarkNormal:['Saffron/bark_normal',false,true],
    saffronGazania:['Saffron/gazania'],
    saffronFlowers:['Saffron/flowers'],
    saffronPlaster:['Saffron/plaster',true,true],
    saffronTimber:['Saffron/timber',true,true],
    saffronTimberNormal:['Saffron/timber_normal',false,true],
    saffronTimberRoughness:['Saffron/timber_roughness',false,true],
    saffronPlasterNormal:['Saffron/plaster_normal',false,true],
    saffronPlasterRoughness:['Saffron/plaster_roughness',false,true],
  },
  orchard: {
    valleyAtlas:['Orchard/valley'],
    branchAtlas:['Orchard/branches'],
    barkColor:['Orchard/bark',true,true],
    barkNormal:['Orchard/normal',false,true],
    barkRoughness:['Orchard/roughness',false,true],
    timberColor:['Orchard/timber',true,true],
    timberNormal:['Orchard/timber_normal',false,true],
    timberRoughness:['Orchard/timber_roughness',false,true],
  },
};

function formworkWorker() {
  return new Worker(new URL('./TidewayFormworkWorker.js', import.meta.url), { type: 'module' });
}

// Start alongside downloads. The hall takes the result once. If the
// worker was blocked or is still busy, cancel and use the sliced builder
// there, without adding a timeout or a new wait to the asset barrier.
export function startFormwork(factory = formworkWorker) {
  let worker, result;
  const stop = () => {
    worker?.terminate();
    worker = null;
  };
  const valid = a => a instanceof Uint8ClampedArray && a.length === panelWidth * panelHeight * 4;
  try {
    worker = factory();
    worker.onmessage = ({data}) => {
      if (worker && valid(data?.map) && valid(data?.normalMap)) result = data;
      stop();
    };
    worker.onerror = e => { e.preventDefault?.(); stop(); };
    worker.onmessageerror = stop;
  } catch {
    stop();
  }
  return () => {
    stop();
    const pixels = result;
    result = undefined;
    return pixels;
  };
}

export async function loadMapTextures(level, assets) {
  if (level.mapId === 'tideway' && typeof Worker !== 'undefined') level.takeFormwork = startFormwork();
  await Promise.all(Object.entries(textures[level.mapId] ?? {}).map(async ([key, [path,srgb=true,repeat=false]]) => {
    level[key] = await assets.texture('textures/' + path + '.webp', srgb, repeat);
  }));
}
