import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Texture } from 'three';
import { EffectPass } from 'postprocessing';
import { cameraGrade, dayResponse, nightResponse } from '../../src/render/CameraGrade.js';
import { cameraProfiles } from '../../src/render/CameraProfiles.js';
import { FsrPass } from '../../src/render/Fsr.js';

globalThis.window ??= {};
const { GradeEffect, Renderer } = await import('../../src/render/Renderer.js');

test('Tideway can configure its lamp halos independently of the camera response', () => {
  const bloom = {luminanceMaterial: {}, mipmapBlurPass: {}};
  Renderer.prototype.nightBloom.call({bloom});
  assert.equal(bloom.luminanceMaterial.threshold, 1.6);
  assert.equal(bloom.intensity, .3);
  assert.equal(bloom.mipmapBlurPass.radius, .45);
});

test('the camera effect reads the current frame meter, including cuts between night and day', () => {
  const grade = new GradeEffect();
  const renderer = { toneMappingExposure: 1 };
  const pass = new EffectPass(new PerspectiveCamera(), grade);
  pass.recompile();
  const shader = pass.fullscreenMaterial.fragmentShader;
  assert.match(shader, /e0Grade\(e0ExposeSensor\(inputColor\.rgb, uv\)\)/);
  assert.match(shader, /uniform vec3 e0CameraResponse/);
  assert.doesNotMatch(shader, /ACESFilmicToneMapping/);
  for (const night of [false, true, false]) for (const health of [0, 0.8, 1]) {
    grade.setNight(night);
    grade.lowHealth = health;
    for (const exposure of [0.4, 1, 2.6]) {
      renderer.toneMappingExposure = exposure;
      grade.update(renderer);
      const value = grade.uniforms.get('cameraResponse').value;
      const profile = night ? nightResponse : dayResponse;
      assert.equal(value.x, exposure * profile.scale);
      assert.equal(value.y, profile.white);
      assert.ok(Math.abs(value.z - (1 - 0.49 * health / (night ? 1 : 0.83))) < 1e-9);
    }
  }
  pass.dispose();
});

test('the output-resolution FSR viewmodel shares the complete camera response', () => {
  const fsr = new FsrPass();
  const grade = new GradeEffect();
  const renderer = {
    toneMappingExposure: 1, shadowMap: {}, getClearColor: c => c,
    getClearAlpha: () => 1, setClearColor() {}, clear() {}, setRenderTarget() {}, render() {},
  };
  const input = { texture: new Texture(), width: 160, height: 90 };
  fsr.setOutputSize(320, 180);
  fsr.viewmodel = { scene: new Scene(), camera: new PerspectiveCamera(), grade, vignette: { offset: 0.38, darkness: 0.45 } };
  assert.ok(fsr.rcasMat.fragmentShader.includes(cameraGrade));
  assert.match(fsr.rcasMat.fragmentShader, /vec3 g = grade\(exposeSensor\(vm\.rgb, uv\)\)/);
  assert.doesNotMatch(fsr.rcasMat.fragmentShader, /RRTAndODTFit/);
  for (const look of Object.values(cameraProfiles)) for (const night of [false, true]) for (const exposure of [0.4, 1.7]) {
    grade.look = look;
    grade.uniforms.get('cameraField').value = look === cameraProfiles.phone ? input.texture : null;
    grade.setNight(night);
    grade.lowHealth = 0.6;
    renderer.toneMappingExposure = exposure;
    grade.update(renderer);
    fsr.render(renderer, input);
    const uniforms = fsr.rcasMat.uniforms;
    assert.equal(uniforms.vmOn.value, 1);
    assert.deepEqual(uniforms.cameraResponse.value, grade.uniforms.get('cameraResponse').value);
    assert.deepEqual(uniforms.cameraCurve.value.toArray(), (night ? look.night : look.day).curve);
    assert.equal(uniforms.useCameraField.value, look === cameraProfiles.phone);
    assert.equal(uniforms.cameraField.value, grade.uniforms.get('cameraField').value);
    assert.equal(uniforms.vigDarkness.value, 0.45);
  }
  fsr.viewmodel = null;
  fsr.render(renderer, input);
  assert.equal(fsr.rcasMat.uniforms.vmOn.value, 0);
  fsr.dispose();
  grade.dispose();
  input.texture.dispose();
});
