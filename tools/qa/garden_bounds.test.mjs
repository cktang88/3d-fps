import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {prepareStaticBatch} from '../../src/world/StaticBatch.js';
import {windMaterial} from '../../src/world/maps/GardenWind.js';

test('wind can bring a frond into view before the rest pose crosses a frustum edge',()=>{
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);
  const view=new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  for(const tiled of [false,true]) {
    const parts=[new THREE.PlaneGeometry(.1,.1,20,20).translate(1.24,0,-1)];
    if(tiled) parts.push(parts[0].clone().translate(12,0,0));
    for(const part of parts)part.computeBoundingBox();
    for(const moving of [false,true]){
      const mesh=new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial());
      if(moving)windMaterial({},mesh.material,'palmFronds','');
      prepareStaticBatch(mesh,parts);
      assert.equal(mesh.intersectsFrustum(view),moving);
      if(tiled && moving) {
        mesh.onBeforeRender(null,null,camera,mesh.geometry);
        assert.equal(mesh.geometry.drawRange.count,parts[0].index.count);
      }
      assert.ok(parts[0].boundingBox.min.x>1);
    }
  }
});
