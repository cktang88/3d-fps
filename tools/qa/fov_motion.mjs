// node tools/qa/fov_motion.mjs
// Read the actual camera projection after a resize, including zoom and sprint.
import assert from 'node:assert/strict';
import { inputFixture } from './input_fixture.mjs';

const { g, camera, p, equip } = await inputFixture(['m4']);
const { fpcam, settings } = g, view = fpcam.viewCamera;
const w = equip();
const tanHalf = degrees => Math.tan(degrees * Math.PI / 360);
const close = (value, expected, label) =>
  assert(Math.abs(value - expected) < 0.0005, label + ' got ' + value + ', expected ' + expected);
const halfHeight = () => 1 / camera.projectionMatrix.elements[5];
const halfWidth = () => 1 / camera.projectionMatrix.elements[0];
function settle() {
  for (let i = 0; i < 60; i++) fpcam.update(1 / 60, p, w);
}

close(tanHalf(fpcam.fovCurrent), tanHalf(settings.fov) * 9 / 16, 'initial vertical angle');
settings.viewmodelFov = 61;
for (const fov of [70, 100, 107, 120]) {
  settings.fov = fov;
  for (const aspect of [4 / 3, 16 / 10, 16 / 9, 21 / 9, 32 / 9, 9 / 16, 0.15]) {
    camera.aspect = view.aspect = aspect;
    camera.updateProjectionMatrix();
    view.updateProjectionMatrix();
    fpcam.resetForSpawn();
    const height = aspect > 16 / 9 ? tanHalf(fov) * 9 / 16
      : aspect < 4 / 3 ? tanHalf(fov) * 3 / 4 : tanHalf(fov) / aspect;
    close(tanHalf(fpcam.fovCurrent), height, 'spawn');
    settle();
    close(halfHeight(), height, 'vertical projection');
    close(halfWidth(), height * aspect, 'horizontal projection');
    if (aspect > 16 / 9) assert(halfWidth() > tanHalf(fov), 'lost peripheral view');
    assert.equal(view.fov, 61);
    w.adsT = 1;
    settle();
    close(halfHeight() * w.zoom(), height, 'zoom');
    assert.equal(view.fov, 61 - (w.vmAdsFovDrop ?? 10));
    w.adsT = 0;
    p.sprinting = p.tacSprint = true;
    settle();
    close(halfHeight() / height, tanHalf(fov + 8) / tanHalf(fov), 'sprint');
    p.sprinting = p.tacSprint = false;
    assert.equal(settings.fov, fov);
    assert.equal(settings.viewmodelFov, 61);
  }
}
console.log('World and view projections passed at 28 aspect and slider combinations, including zoom and sprint.');
