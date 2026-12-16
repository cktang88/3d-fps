// Local extras are downloaded in parallel with the active level's props.
// Clamped sRGB atlases are the default. Tile scans and linear data opt in.
const textures = {
  depot: {freightAtlas:['Depot/freight']},
  tideway: {enamelScan:['BlueMetalPlate/packed',false,true]},
  caldera: {
    ridgeAtlas:['Caldera/ridge'],
    basaltAtlas:['Caldera/basalt',true,true],
    railAtlas:['Caldera/rail',true,true],
  },
  saffron: {
    saffronPalm:['Saffron/palm'],
    saffronPlaster:['Saffron/plaster',true,true],
    saffronTimber:['Saffron/timber',true,true],
  },
  orchard: {
    valleyAtlas:['Orchard/valley'],
    branchAtlas:['Orchard/branches'],
    barkColor:['Orchard/bark',true,true],
    barkNormal:['Orchard/normal',false,true],
    barkRoughness:['Orchard/roughness',false,true],
  },
};

export async function loadMapTextures(level, assets) {
  await Promise.all(Object.entries(textures[level.mapId] ?? {}).map(async ([key, [path,srgb=true,repeat=false]]) => {
    level[key] = await assets.texture('textures/' + path + '.webp', srgb, repeat);
  }));
}
