// node --test tools/qa/keel_lights.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { loadMap } from './depot_fixture.mjs';

// Three's getDistanceAttenuation before surface angle, colour and BRDF.
function incident(light,d) {
  const cutoff = Math.max(0,1-(d/light.distance)**4);
  return light.intensity * cutoff**2 / Math.max(d**light.decay,.01);
}

test('Keel practical lights', async t => {
  const {level,physics} = await loadMap('keel');
  t.after(()=>physics.world.free());
  level.group.updateWorldMatrix(true,true);
  const glass = level.group.children.filter(o=>o.material?.userData.fixtureGlass);

  await t.test('the marker reaches the sculpted ice without flooding the cut', () => {
    const lamps = level.interiorLights.filter(l=>l.position.x < -20 && l.position.z < -30);
    assert.equal(lamps.length,1);
    const lamp = lamps[0];
    const ray = new Raycaster(lamp.position,new Vector3(0,0,-1),0,.3);
    const banks = level.group.children.filter(m=>m.name==='detail-stone' || m.name.startsWith('lvl_glacier@'));
    const [ice] = ray.intersectObjects(banks,false);
    assert(ice && ice.distance > .09,'The ice must clear the steel guard');
    const power = incident(lamp,ice.distance);
    assert(power > 2 && power < 5,'Check marker power against the visible ice at '+ice.distance);
    assert(incident(lamp,1.2)<.02,'The bend marker should only light the near wall');
    t.diagnostic('Wall '+ice.distance.toFixed(4)+' m, incident factor '+power.toFixed(2));
  });

  await t.test('both mill rows shine from inside their fittings and match the visible glass', () => {
    const housing = level.group.children.filter(o=>o.material?.name==='polar');
    for (const z of [18,26]) for (const x of [-16.5,-5,6.5]) {
      const lamps = level.interiorLights.filter(l=>l.position.x===x && l.position.z===z);
      assert.equal(lamps.length,1);
      const lamp = lamps[0];
      const up = new Raycaster(new Vector3(x,5.5,z),new Vector3(0,1,0),0,.5);
      const down = new Raycaster(new Vector3(x,6,z),new Vector3(0,-1,0),0,.5);
      const [base] = up.intersectObjects(housing,false);
      const [lens] = up.intersectObjects(glass,false);
      const [top] = down.intersectObjects(glass,false);
      assert(base && lens && top,'Missing mill lamp at '+[x,z]);
      assert(lens.point.y < base.point.y && base.point.y < lamp.position.y && lamp.position.y < top.point.y,
        'Point below its own housing or outside the diffuser at '+[x,z]);
      const tint = lens.object.material.emissive;
      assert.equal(tint.b>tint.r,z===26);
      assert.equal(lamp.color.b>lamp.color.r,tint.b>tint.r);
    }
  });
});
