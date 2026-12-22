import * as T from 'three';
import { daylight } from '../../src/render/Daylight.js';
import { setupProbes, probeUniforms } from '../../src/render/SceneProbes.js';
import { Materials } from '../../src/world/Materials.js';
import { ImpactFaces, ImpactMarks, impactMaterial } from '../../src/render/ImpactMarks.js';
import { bulletHoleTextures } from '../../src/render/ProcTex.js';

// Photograph a 16 cm strip of the same wall through several lighting
// changes. The blocker is out of frame and casts a real directional shadow.
export function examine() {
  const renderer = new T.WebGLRenderer(), w = 320, h = 160;
  const scene = new T.Scene();
  const cam = new T.OrthographicCamera(-0.08, 0.08, 0.04, -0.04, 0.01, 4);
  cam.position.set(0, 1, 0.56);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const sun = new T.DirectionalLight(0xffffff, 2.25);
  sun.position.set(2, 2, 3);
  sun.target.position.set(0, 1, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(256, 256);
  Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.01, far: 8 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0001;
  const blocker = new T.Mesh(new T.BoxGeometry(0.55, 0.55, 0.06), new T.MeshBasicMaterial());
  blocker.position.set(0.5, 1.25, 0.75);
  blocker.castShadow = true;
  scene.add(sun, sun.target, blocker, new T.HemisphereLight(0xffffff, 0xcccccc, 0.66));
  const out = new T.WebGLRenderTarget(w, h, { type: T.FloatType });
  renderer.setRenderTarget(out);
  const u = Materials.unify;
  u.indoorMin.value[0].set(-2, -1, -2);
  u.indoorMax.value[0].set(2, 3, 2);
  u.indoorFill.value[0].setScalar(0.001);
  u.indoorAmount.value = 0.7;
  u.uNoise.value = new T.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
  u.uNoise.value.needsUpdate = true;
  // Synthetic constant fields exercise the production transport and
  // reflection code without a capture or any level's baked data.
  daylight.uDayGrid.value = new T.Data3DTexture(new Uint8Array([
    255, 128, 255, 128, 0, 0, 0, 0, 128, 128, 128, 0,
  ]), 1, 3, 1);
  daylight.uDayGrid.value.needsUpdate = true;
  daylight.uDayExtent.value.setScalar(40);
  daylight.uDayOrigin.value.setScalar(-20);
  daylight.uDaySky.value.set(0.54, 0.69, 0.92);
  daylight.uDayStrength.value = 0;
  setupProbes([{ min: [-2, -1, -2], max: [2, 3, 2], pos: [0, 1, 0.5], interior: true }], 128);
  // A black PMREM (three r187+ prefilters into a mip-mapped cube): the probe code needs an environment map.
  scene.environment = new T.PMREMGenerator(renderer).fromScene(new T.Scene(), 0, 0.1, 100, { size: 256 }).texture;
  probeUniforms.uProbeAtlas.value = new T.DataTexture(new Uint8Array([64, 64, 64, 255]), 1, 1);
  probeUniforms.uProbeAtlas.value.needsUpdate = true;
  const mats = new Materials({});
  const face = new T.BoxGeometry(0.5, 0.5, 0.04).translate(0, 1, -0.02);
  const paint = new T.MeshStandardMaterial({ color: 0x8d807a, roughness: 0.72 });
  mats.applyUnify(paint, { grime: 0, wet: 0.4, puddle: 0, rmin: 0, sat: 1, contact: 0, streaks: 0, occ: false });
  const wall = new T.Mesh(face, paint);
  wall.receiveShadow = true;
  scene.add(wall);
  const batches = new Map([[paint, { geos: [{ g: face }] }]]);
  const result = {};
  const data = new Float32Array(w * h * 4);
  function sample(shadow = false, room = false, wet = false, lite = false) {
    blocker.visible = shadow;
    u.indoorCount.value = room ? 1 : 0;
    u.uUnifyMode.value = lite ? 1 : 0;
    u.uRain.value = u.uWet.value = wet ? 1 : 0;
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(out, 0, 0, w, h, data);
    function region(cx, low, high) {
      let sum = 0, count = 0;
      for (let y = 54; y < 106; y++) for (let x = cx - 26; x < cx + 26; x++) {
        const r = Math.hypot(x + 0.5 - cx, y + 0.5 - h / 2);
        if (r < low || r >= high) continue;
        const i = 4 * (y * w + x);
        sum += data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
        ++count;
      }
      return sum / count;
    }
    return { wall: region(160, 0, 9), dent: region(96, 0, 3), hole: region(224, 0, 3), rim: region(224, 9, 16) };
  }
  // Fixed orientations give the dry/wet and shadow comparisons the same pixels.
  const random = Math.random;
  let seed = 253;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const family of ['metal', 'concrete']) {
    mats.surfaceOf.set(paint, family);
    const material = impactMaterial(mats, family, bulletHoleTextures(family));
    const faces = new ImpactFaces({ batches, mats });
    const marks = new ImpactMarks(scene, faces, family, material, 2);
    const n = new T.Vector3(0, 0, 1);
    const shoot = (x, frame) => marks.add(new T.Vector3(x, 1, 0), n, 0.0575, { frame });
    const blank = sample();
    shoot(-0.032, 0);
    shoot(0.032, 2);
    const dry = sample(), wet = sample(false, false, true);
    const shadow = sample(true), room = sample(true, true);
    const lite = sample(false, false, true, true);
    daylight.uDayStrength.value = 1;
    const sky = sample(true);
    daylight.uDayStrength.value = 0;
    probeUniforms.uProbeOn.value = 1;
    const probe = sample(true, true);
    probeUniforms.uProbeOn.value = 0;
    shoot(0.032, 1);
    const wrap = sample();
    marks.reset();
    const empty = sample();
    shoot(0.032, 3);
    const resumed = sample();
    result[family] = { blank, dry, wet, shadow, room, sky, probe, lite, wrap, empty, resumed };
    scene.remove(marks.mesh);
  }
  Math.random = random;
  result.error = renderer.getContext().getError();
  return result;
}
