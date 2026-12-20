import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { loadMapTextures } from '../../src/world/maps/MapTextures.js';
import { Level } from '../../src/world/Level.js';

test('the terminal only requests the three collision props and the estate needs none of the depot catalogue', async () => {
  for (const [mapId, expected] of [
    ['tideway', ['prop_barrier', 'prop_trashCan', 'prop_trashbag']],
    ['orchard', []],
  ]) {
    const keys = [];
    await Level.prototype.loadProps.call({mapId}, {
      model(key) { keys.push(key); },
      texture() {},
    });
    assert.deepEqual(keys, expected);
  }
});

test('local textures stay on their own map, and data channels stay linear', async () => {
  for (const mapId of ['depot','caldera','tideway','orchard','saffron','keel']) {
    const level = {mapId};
    // Tideway shares the CC0 enamel scan and keeps its poster photographs in their own folder.
    const folders = mapId === 'tideway' ? ['bluemetalplate','tidewayads'] : [mapId];
    await loadMapTextures(level, {texture(path,srgb,repeat) {
      assert.ok(folders.includes(path.split('/')[1].toLowerCase()), path);
      assert.ok(existsSync(new URL('../../public/assets/'+path, import.meta.url)), path);
      return {srgb, repeat};
    }});
    if (mapId === 'depot') {
      assert.deepEqual(level.veneerColor,{srgb:true,repeat:true});
      for (const channel of [level.veneerNormal,level.veneerRoughness])
        assert.deepEqual(channel,{srgb:false,repeat:true});
    }
    if (mapId === 'orchard') {
      assert.deepEqual(level.branchAtlas,{srgb:true,repeat:false});
      assert.deepEqual(level.barkColor,{srgb:true,repeat:true});
      for (const channel of [level.barkNormal,level.barkRoughness])
        assert.deepEqual(channel,{srgb:false,repeat:true});
    }
    if (mapId === 'tideway') {
      assert.deepEqual(level.enamelScan,{srgb:false,repeat:true});
      assert.deepEqual(level.adPhotos,{srgb:true,repeat:false});
    }
  }
});

test('Auto Medium halves the four estate data maps without losing color resolution', async t => {
  const {Assets} = await import('../../src/core/Assets.js');
  const {Texture} = await import('three');
  const saved=Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap');
  let closed=0;
  globalThis.createImageBitmap=async (_,opts)=>({width:opts.resizeWidth,height:opts.resizeHeight});
  t.after(()=>{
    if(saved)Object.defineProperty(globalThis,'createImageBitmap',saved);
    else delete globalThis.createImageBitmap;
  });
  for(const [quality,qualityAuto,expected] of [[1,true,512],[1,false,1024],[2,true,1024]]){
    const level={mapId:'orchard'};
    const assets=new Assets({capabilities:{getMaxAnisotropy:()=>4}}, {quality,qualityAuto});
    const full=()=>({width:1024,height:1024,close(){closed++;}});
    if(assets.bitmaps)assets.bitmaps.loadAsync=async ()=>full();
    assets.tex.loadAsync=async ()=>new Texture(full());
    await loadMapTextures(level,assets);
    for(const key of ['barkNormal','barkRoughness','timberNormal','timberRoughness']){
      assert.equal(level[key].image.width,expected);
      assert.equal(level[key].image.height,expected);
    }
    for(const key of ['barkColor','timberColor','branchAtlas','valleyAtlas'])
      assert.equal(level[key].image.width,1024);
  }
  assert.equal(closed,4);
});
