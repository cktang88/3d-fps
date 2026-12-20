// Probe the actual reflection occlusion function and mip chain in the QA browser.
// node tools/qa/reflection_field.mjs keel walk --crop=235,397,365,197 --stride=1 --lift=.009
// node tools/qa/reflection_field.mjs depot warehouse --roughness=.2
// node tools/qa/reflection_field.mjs orchard entry --set=joins --print
// node tools/qa/reflection_field.mjs orchard --pose=-3,0,4,0,5,-16 --size=1920x1080 --print
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { OCC_GLSL } from '../../src/render/OccField.js';
import { cameraPose, views } from '../../src/world/MapViews.js';
import { inspection, joins } from './map_inspection.mjs';

// Runs after the screenshot. Keep the game's render targets and GL state untouched.
// The independent WebGL2 context uses the same function, data and sampler settings.
function measureReflectionField(cfg, source) {
  const g = window.__game, camera = g.renderer.camera;
  const shader = { uniforms: {}, vertexShader: '#include <common>', fragmentShader: '#include <common>' };
  g.materials.get('metalDark').onBeforeCompile(shader, g.renderer.renderer);
  if (!shader.fragmentShader.includes(source)) throw Error('Shader changed since submission. Rebuild this job.');
  const { uOccTex, uOccBox, uOccOn, uOccCell } = shader.uniforms;
  if (!uOccOn?.value || !uOccTex?.value.mipmaps.length) throw Error('Missing reflection field');
  const [x0, y0, width, height] = cfg.crop;
  const cols = Math.ceil(width / cfg.stride), rows = Math.ceil(height / cfg.stride);
  const size = cols * rows;
  const samples = new Float32Array(size * 4), truth = new Float32Array(size);
  const eye = camera.position.clone(), right = eye.clone().setFromMatrixColumn(camera.matrixWorld, 0);
  const ray = eye.clone(), start = eye.clone();
  const cast = (p, d, reach) => g.physics.raycast(p, d, reach, undefined, undefined, true);
  let count = 0;
  // Compare a common wet film on each visible horizontal physics surface. Omit decorative
  // geometry, sky, non-horizontal hits and actors. Lift permits a thin visual cap on a collider.
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const x = x0 + col * cfg.stride + .5, y = y0 + row * cfg.stride + .5;
    ray.set(2 * x / cfg.w - 1, 1 - 2 * y / cfg.h, .5).unproject(camera).sub(eye).normalize();
    if (ray.y >= 0) continue;
    const face = cast(eye, ray, 160);
    if (!face || face.normal.y < .999 || face.data.noOcclusion) continue;
    const t = face.distance + cfg.lift / ray.y;
    if (t <= 0) continue;
    const k = row * cols + col;
    start.copy(eye).addScaledVector(ray, t);
    start.toArray(samples, k * 4);
    samples[k * 4 + 3] = 1;
    count++;
    start.y += .02;
    ray.y = -ray.y;
    const hit = cast(start, ray, Math.min(18, 3.2 / Math.max(.04, ray.y)));
    if (hit && !hit.data.noOcclusion) {
      const d = Math.min(1, Math.max(0, (hit.distance - 8) / 10));
      truth[k] = 1 - .45 * d * d * (3 - 2 * d);
    }
  }
  if (!count) throw Error('No horizontal world hits in this crop');

  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: false });
  if (!gl) throw Error('WebGL2 unavailable for the reflection probe');
  const program = gl.createProgram(), textures = [];
  function compile(stage, text) {
    const handle = gl.createShader(stage);
    gl.shaderSource(handle, text);
    gl.compileShader(handle);
    if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(handle));
    gl.attachShader(program, handle);
    gl.deleteShader(handle);
  }
  function texture(unit, filter, levels, format, type) {
    const tex = gl.createTexture();
    textures.push(tex);
    gl.activeTexture(gl.TEXTURE0 + unit);
    const target = gl.TEXTURE_2D;
    gl.bindTexture(target, tex);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    levels.forEach(({ width, height, data }, i) =>
      gl.texImage2D(target, i, format, width, height, 0, gl.RGBA, type, data));
  }
  const steps = cfg.roughness < .3 ? [6, 8, 12] : [3];
  const result = steps.map(n => ({ steps: n, mean: 0, mae: 0, jumps: 0, delta: 0, maxDelta: 0 }));
  const bytes = new Uint8Array(size * 4), last = new Uint8Array(bytes.length);
  try {
    compile(gl.VERTEX_SHADER, `#version 300 es
    void main() {
      vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
    }`);
    compile(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    ${source}
    uniform highp sampler2D samples;
    uniform vec3 eye;
    uniform float rough;
    out vec4 outColor;
    void main() {
      vec4 p = texelFetch(samples, ivec2(gl_FragCoord.xy), 0);
      if (p.w < 0.5) { outColor = vec4(0.0); return; }
      vec3 r = reflect(normalize(p.xyz - eye), vec3(0.0, 1.0, 0.0));
      vec3 q = p.xyz + vec3(0.0, 0.02, 0.0);
      outColor = vec4(${[0,1,2].map(i => i < steps.length ? 'occReflect(q, r, rough, ' + steps[i] + '.0)' : '0.0').join(', ')}, 1.0);
    }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.disable(gl.DITHER);
    const loc = name => gl.getUniformLocation(program, name);
    texture(0, false, [{ width: cols, height: rows, data: samples }], gl.RGBA32F, gl.FLOAT);
    texture(1, true, uOccTex.value.mipmaps, gl.RGBA16F, gl.HALF_FLOAT);
    gl.uniform1i(loc('samples'), 0);
    gl.uniform1i(loc('uOccTex'), 1);
    gl.uniform1f(loc('uOccOn'), 1);
    gl.uniform1f(loc('uOccCell'), uOccCell.value);
    gl.uniform4fv(loc('uOccBox'), uOccBox.value.toArray());
    gl.uniform1f(loc('rough'), cfg.roughness);
    const mid = cfg.frames >> 1;
    for (let f = 0; f < cfg.frames; f++) {
      gl.uniform3fv(loc('eye'), eye.clone().addScaledVector(right, (f - mid) * .015).toArray());
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw Error('Reflection probe GL error ' + error);
      for (let k = 0; k < size; k++) {
        if (!samples[4 * k + 3]) continue;
        for (let i = 0; i < steps.length; i++) {
          const offset = 4 * k + i, r = result[i], value = bytes[offset];
          if (f === mid) {
            r.mean += value / 255;
            r.mae += Math.abs(value / 255 - truth[k]);
          }
          if (f > 0) {
            const delta = Math.abs(value - last[offset]);
            r.delta += delta;
            if (delta > 100) r.jumps++;
            r.maxDelta = Math.max(delta, r.maxDelta);
          }
        }
      }
      last.set(bytes);
    }
  } finally {
    gl.deleteProgram(program);
    for (const tex of textures) gl.deleteTexture(tex);
  }
  const round = v => +v.toFixed(6);
  const pairs = count * (cfg.frames - 1);
  for (const r of result) {
    r.mean = round(r.mean / count);
    r.mae = round(r.mae / count);
    r.delta = pairs ? round(r.delta / pairs) : null;
  }
  return { ...cfg, eye: eye.toArray(), forward: camera.getWorldDirection(ray).toArray(),
    field: [uOccTex.value.image.width, uOccTex.value.image.height, uOccCell.value],
    count, pairs, referenceMean: round(truth.reduce((a, b) => a + b, 0) / count), result };
}

const { values, positionals: [map, name, extra] } = parseArgs({ allowPositionals: true, options: {
  set: { type: 'string' },
  pose: { type: 'string' }, size: { type: 'string', default: '1088x612' }, crop: { type: 'string' },
  stride: { type: 'string', default: '4' }, roughness: { type: 'string', default: '.146' },
  lift: { type: 'string', default: '0' }, frames: { type: 'string', default: '17' }, print: { type: 'boolean' },
} });
// Some sets share a name but differ in aim, such as Orchard's two entry views.
const sets = { views, inspection, joins };
if (values.set !== undefined && (!Object.hasOwn(sets, values.set) || values.pose))
  throw Error('Use --set=views, --set=inspection or --set=joins with a named camera');
const sources = values.set ? [sets[values.set]] : Object.values(sets);
const poses = sources.flatMap(source => Object.hasOwn(source, map) ? source[map] : []);
if (!values.set && map === 'keel') poses.push(['walk', -7.61, 3.4, -21.58, 8, 4.2, -21.94]);
const pose = values.pose ? ['custom', ...values.pose.split(',').map(Number)] : poses.find(p => p[0] === name);
if (!poses.length || extra || (values.pose && name) || !pose || ![7,8].includes(pose.length) ||
  !pose.slice(1).every(Number.isFinite)) throw Error('Expected map and named view, or --pose=x,y,z,tx,ty,tz[,horizontalFov]');
const [w, h, bad] = values.size.split('x').map(Number);
const crop = values.crop ? values.crop.split(',').map(Number) : [0,0,w,h];
const [x,y,width,height] = crop;
const frames = Number(values.frames), stride = Number(values.stride), roughness = Number(values.roughness);
const lift = Number(values.lift), fov = pose[7] ?? 95;
if (bad !== undefined || crop.length !== 4 || ![w,h,...crop,stride,frames].every(Number.isInteger)
  || x < 0 || y < 0 || width < 1 || height < 1 || w > 4096 || h > 4096 || x + width > w || y + height > h
  || stride < 1 || frames < 1 || frames % 2 !== 1 || frames > 65 || !(roughness >= 0 && roughness < .5)
  || Math.abs(lift) > .1 || !Number.isFinite(lift) || fov < 10 || fov >= 170)
  throw Error('Check the image size, crop x,y,w,h, stride, odd frame count, lift and roughness');
const cfg = { w, h, crop, stride, frames, roughness, lift, fov };
const job = {
  map, tag: 'reflectionField', match: false, w, h,
  bootSettings: { quality: 1, qualityAuto: false, dynamicRes: false, adaptiveQuality: false,
    upscaling: 'off', upscalingAuto: false, fpsCounter: false },
  setup: "{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='clear';g.level.beginConditions();}",
  views: [{ ...cameraPose(pose), frames: 5, eval: '__game.ambience.time=0;__game.settings.fov=' + fov,
    read: '(' + measureReflectionField.toString() + ')(' + JSON.stringify(cfg) + ',' + JSON.stringify(OCC_GLSL) + ')' }],
};
if (values.print) console.log(JSON.stringify(job));
else console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs', 'maps', JSON.stringify(job), '--nowait'], { encoding: 'utf8' }).trim());
