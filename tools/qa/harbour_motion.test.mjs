import assert from 'node:assert/strict';
import test from 'node:test';
import { Frustum, Matrix4, PerspectiveCamera, ShaderLib, Vector3 } from 'three';
import { loadMap } from './depot_fixture.mjs';

test('Tideway moving parts stay on their mounts', async t => {
  const { level, physics } = await loadMap('tideway');
  t.after(() => physics.world.free());
  const motion = name => level.motions.find(m => m.root.name === 'tideway-' + name);
  const matrix = new Matrix4(), point = new Vector3(), pivot = new Vector3();
  const { root: arms, update } = motion('wipers-and-clocks');

  await t.test('wipers park in dry weather and sweep only their own pane', () => {
    const p = arms.geometry.attributes.position;
    const sweep = new Float32Array(8);
    level.conditions = { weather: 'clear' };
    update(0);
    const parked = arms.instanceMatrix.array.slice(0,8*16);
    for (const weather of ['mist','clear','rain']) {
      level.conditions.weather = weather;
      for (let frame=0; frame<150; frame++) {
        update(frame/50);
        if (weather !== 'rain') {
          assert.deepEqual(arms.instanceMatrix.array.subarray(0,8*16),parked);
          continue;
        }
        for (let i=0; i<8; i++) {
          arms.getMatrixAt(i,matrix);
          pivot.setFromMatrixPosition(matrix);
          assert.deepEqual(matrix.elements.slice(12,15),Array.from(parked.slice(16*i+12,16*i+15)));
          sweep[i] = Math.max(sweep[i],Math.abs(matrix.elements[6]-parked[i*16+6]));
          const side = Math.sign(pivot.z-21.5);
          for (let j=0; j<p.count; j++) {
            point.fromBufferAttribute(p,j).applyMatrix4(matrix);
            const lateral = side*(point.z-21.5);
            assert(lateral>0.0265 && lateral<1.168, 'blade crossed the mullion or side trim');
            assert(point.y>1.28 && point.y<2.63, 'blade crossed the sill or header');
          }
        }
      }
    }
    assert(sweep.every(distance => distance > 0.6));
  });

  await t.test('the droplet layer uses the same clock and weather as all eight blades', () => {
    const glass = level.group.getObjectByName('tideway-paper');
    const { position, glass: type } = glass.geometry.attributes;
    let corners = 0;
    for (let i=0; i<type.count; i++) {
      if (Math.abs(type.getX(i)) !== 2) continue;
      assert.equal(type.getX(i), 2 * Math.sign(position.getX(i)));
      corners++;
    }
    assert.equal(corners, 8 * 4);
    const shader = { ...ShaderLib.standard, uniforms:{} };
    glass.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /phase - last/);
    for (const weather of ['rain','clear','mist','rain']) {
      level.conditions = { weather };
      update(1.23);
      assert.equal(shader.uniforms.wipeTime.value, weather === 'rain' ? 1.23 : -1);
    }
  });

  await t.test('both faces of the two clocks advance clockwise by one second', () => {
    assert.equal(arms.count,12);
    update(1);
    for (let i=8; i<arms.count; i++) {
      arms.getMatrixAt(i,matrix);
      pivot.setFromMatrixPosition(matrix);
      const side = Math.sign(pivot.x-15*Math.sign(pivot.x));
      point.set(0,1,0).transformDirection(matrix);
      assert(Math.abs(point.z+side*Math.sin(Math.PI/30))<1e-6);
      assert(Math.abs(point.y-Math.cos(Math.PI/30))<1e-6);
    }
  });

  await t.test('the floating marks ride the actual wave field under changing wind', () => {
    const { root, update } = motion('harbour');
    const marks = root.getObjectByName('tideway-buoys');
    const sea = root.getObjectByName('tideway-water');
    const { position, normal } = sea.geometry.attributes;
    const wind = new Vector3(), up = new Vector3();
    const camera = new PerspectiveCamera(50,16/9,0.1,200);
    camera.position.set(19,1.65,-25.05);
    for (const z of [-30,0]) {
      camera.lookAt(19,0,z);
      camera.updateMatrixWorld();
      const view = new Frustum().setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      assert.equal(sea.intersectsFrustum(view),z===-30);
    }
    assert.equal(marks.count,4);
    for (let i=0; i<marks.count; i++) {
      marks.getMatrixAt(i,matrix);
      pivot.setFromMatrixPosition(matrix);
      let j = 0;
      while (j<position.count && (position.getX(j)!==pivot.x || position.getZ(j)!==pivot.z)) j++;
      assert(j<position.count,'missing mooring point');
      let min = Infinity, max = -Infinity;
      for (let frame=0; frame<80; frame++) {
        update(frame/20,wind.set(2+Math.sin(frame/10),0,0.9));
        marks.getMatrixAt(i,matrix);
        pivot.setFromMatrixPosition(matrix);
        assert(sea.geometry.boundingBox.containsPoint(pivot));
        assert(point.fromBufferAttribute(position,j).distanceTo(pivot)<1e-6);
        up.set(0,1,0).transformDirection(matrix);
        assert(point.fromBufferAttribute(normal,j).normalize().distanceTo(up)<1e-6);
        min = Math.min(min,pivot.y);
        max = Math.max(max,pivot.y);
      }
      assert(max-min>0.12 && max-min<0.4);
    }
  });
});
