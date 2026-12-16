import test from 'node:test';
import assert from 'node:assert/strict';
import { DirectionalLight, Vector3 } from 'three';
import { fitMapSun } from '../../src/world/MapSun.js';

test('courts, gallery roofs and spawn corners stay inside the sun shadow at every rotation', () => {
  const sun=new DirectionalLight();
  const camera=sun.shadow.camera;
  for (const [map,x,z] of [['orchard',33,23],['caldera',42,36],['tideway',41,26],['keel',45,34],['saffron',42,31]]) {
    for (const el of [6,10,14,35,47,51]) for (let step=0;step<24;step++) {
      const dir=new Vector3().setFromSphericalCoords(1,(90-el)*Math.PI/180,step*Math.PI/12);
      sun.position.copy(dir).multiplyScalar(160);
      sun.updateMatrixWorld();
      fitMapSun(sun.shadow,dir,map);
      sun.shadow.updateMatrices(sun);
      assert.ok(camera.right<84);
      for(const u of [-x,x]) for(const v of [-z,z]) for(const h of [-3,0,21]){
        const p=new Vector3(u,h,v).project(camera);
        assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<1,map);
      }
    }
  }
  fitMapSun(sun.shadow,sun.position,'depot');
  assert.equal(camera.right,84);
});
