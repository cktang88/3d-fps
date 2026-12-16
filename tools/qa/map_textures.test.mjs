import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { loadMapTextures } from '../../src/world/maps/MapTextures.js';

test('local textures stay on their own map, and data channels stay linear', async () => {
  for (const mapId of ['depot','caldera','tideway','orchard','saffron','keel']) {
    const level = {mapId};
    const folder = mapId === 'tideway' ? 'bluemetalplate' : mapId;
    await loadMapTextures(level, {texture(path,srgb,repeat) {
      assert.equal(path.split('/')[1].toLowerCase(), folder);
      assert.ok(existsSync(new URL('../../public/assets/'+path, import.meta.url)), path);
      return {srgb, repeat};
    }});
    if (mapId === 'orchard') {
      assert.deepEqual(level.branchAtlas,{srgb:true,repeat:false});
      assert.deepEqual(level.barkColor,{srgb:true,repeat:true});
      for (const channel of [level.barkNormal,level.barkRoughness])
        assert.deepEqual(channel,{srgb:false,repeat:true});
    }
    if (mapId === 'tideway') assert.deepEqual(level.enamelScan,{srgb:false,repeat:true});
  }
});
