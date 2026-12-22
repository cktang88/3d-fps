// Scene probes end to end on the GPU (three r187+ PMREM environment, r186 cube-UV probe atlas):
// capture a probe through CubeUVPMREM, fill the atlas, light probe-patched materials with it, and
// compile the SSR trace pass that reads the same atlas.
import * as T from 'three';
import { setupProbes, applyProbes, probeGlass, captureProbes, probeUniforms } from '../../src/render/SceneProbes.js';
import { SsrPass } from '../../src/render/Ssr.js';

export function examine() {
  const renderer = new T.WebGLRenderer(), w = 96, h = 64;
  renderer.setSize(w, h);
  const target = new T.WebGLRenderTarget(w, h);
  const scene = new T.Scene();
  // A blue sky as the panorama: three r187+ prefilters it into a mip-mapped cube (ENVMAP_TYPE_PMREM).
  const sky = new T.Scene();
  sky.background = new T.Color(0.1, 0.2, 0.9);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(sky, 0, 0.1, 100, { size: 256 }).texture;
  // A room whose walls are red and green: only a probe can show them in a reflection.
  const room = new T.Group();
  const wall = (color, x) => {
    const m = new T.Mesh(new T.PlaneGeometry(6, 4), new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
    m.position.set(x, 1.5, 0); m.rotation.y = Math.PI / 2; room.add(m);
  };
  wall(0xff2010, -3); wall(0x10ff20, 3);
  const back = new T.Mesh(new T.PlaneGeometry(6, 4), new T.MeshBasicMaterial({ color: 0xff2010, side: T.DoubleSide }));
  back.position.set(0, 1.5, -3); room.add(back);
  const floorMat = new T.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.15 });
  const floor = new T.Mesh(new T.PlaneGeometry(6, 6), floorMat);
  floor.rotation.x = -Math.PI / 2; room.add(floor);
  const glassMat = probeGlass(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.3 }), { strength: 1.5 });
  const pane = new T.Mesh(new T.PlaneGeometry(1.5, 1.5), glassMat);
  pane.position.set(0, 1.2, 1); room.add(pane);
  scene.add(room);

  const camera = new T.PerspectiveCamera(60, w / h, 0.05, 50);
  camera.position.set(0, 1.4, 2.8); camera.lookAt(0, 0.4, -1);
  setupProbes([{ pos: [0, 1.2, 0], min: [-3, -0.5, -3], max: [3, 3.5, 3] }], 64);
  applyProbes(floorMat);
  applyProbes(glassMat);

  const errors = [];
  renderer.debug.onShaderError = (gl, program, vs, fs) => errors.push(gl.getProgramInfoLog(program) || 'shader error');
  const px = new Uint8Array(w * h * 4);
  const shot = () => {
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, px);
    renderer.setRenderTarget(null);
    // mean colour of the lower half (floor) and of the pane's centre
    const mean = (x0, x1, y0, y1) => {
      const c = [0, 0, 0]; let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; c[0] += px[i]; c[1] += px[i + 1]; c[2] += px[i + 2]; n++; }
      return c.map((v) => v / n);
    };
    return { floor: mean(0, w, 0, h / 4), pane: mean(w / 2 - 4, w / 2 + 4, h / 2 - 4, h / 2 + 4) };
  };
  const before = shot();

  const game = { renderer: { renderer, scene }, level: { group: room, sky: null, motions: [] }, lightPool: null, pvs: null };
  const capture = captureProbes(game, { passes: 2 });
  // the atlas holds the prefiltered room: read its brightest texel
  const atlasRT = probeUniforms.uProbeAtlas.value.userData.target;
  const ap = new Uint16Array(atlasRT.width * atlasRT.height * 4);
  renderer.readRenderTargetPixels(atlasRT, 0, 0, atlasRT.width, atlasRT.height, ap);
  let atlasLit = 0;
  for (let i = 0; i < ap.length; i += 4) if (T.DataUtils.fromHalfFloat(ap[i]) > 0.2 || T.DataUtils.fromHalfFloat(ap[i + 1]) > 0.2) atlasLit++;
  const after = shot();

  // The SSR trace program samples the same atlas with the cube-UV helpers.
  const ssr = new SsrPass(camera, scene);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), ssr._traceMaterial());
  quad.frustumCulled = false;
  const ssrScene = new T.Scene(); ssrScene.add(quad);
  renderer.setRenderTarget(target); renderer.render(ssrScene, new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(null);

  return { errors, capture: { draws: capture?.draws ?? 0, passes: capture?.passes ?? 0, atlas: capture?.atlas ?? null }, atlasLit, before, after, revision: T.REVISION };
}
