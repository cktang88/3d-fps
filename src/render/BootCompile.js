import { Group } from 'three';
import { TaskBudget } from '../core/TaskBudget.js';

export class BootCompileTimeout extends Error {
  constructor() {
    super('Shader compilation did not finish after 60 seconds.');
    this.name = 'BootCompileTimeout';
  }
}

// Three r186 compiles hidden renderables too. Give it the original scene
// as the lighting target, and a flat view of each batch as the first
// argument. The empty group contributes no extra lights during the
// separate traverseVisible pass. We never reparent, hide or clone a mesh.
export function* worldPrograms(r, scene, camera) {
  const draws = [];
  scene.traverse(o => {
    if (o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) draws.push(o);
  });
  const size = 4;
  if (draws.length <= size) {
    r.compile(scene, camera);
    yield;
    return;
  }
  const group = new Group();
  for (let i = 0; i < draws.length; i += size) {
    const end = Math.min(i + size, draws.length);
    group.traverse = visit => {
      for (let j = i; j < end; j++) visit(draws[j]);
    };
    r.compile(group, camera, scene);
    yield;
  }
}

// Submit a single job or a sequence of small batches. Three r186's
// compileAsync starts a private polling loop which cannot be cancelled.
// Wait for every live program, including both sides of transparent materials
// and variants no longer referenced by a material's currentProgram.
export async function bootCompile(r, submit, current = () => true) {
  const epoch = r.info, gl = r.getContext(), canvas = r.domElement, page = globalThis.document;
  const active = () => r.info === epoch && current() && !gl.isContextLost?.();
  if (!active()) return false;
  const jobs = submit();
  if (jobs?.next) {
    const budget = new TaskBudget();
    for (const _ of jobs) {
      if (budget.spent) await budget.pause();
      if (!active()) return false;
    }
  }
  if (!active()) return false;

  const parallel = r.extensions.has('KHR_parallel_shader_compile');
  let remaining = 60000, start = page?.hidden ? null : performance.now();
  return new Promise((resolve, reject) => {
    let timer, done = false;
    function finish(settle, value) {
      done = true;
      clearTimeout(timer);
      page?.removeEventListener?.('visibilitychange', visibility);
      canvas?.removeEventListener?.('webglcontextlost', lost);
      settle(value);
    }
    function lost() { finish(resolve, false); }
    function poll() {
      if (done) return;
      try {
        if (!active()) return finish(resolve, false);
        // isReady reads only COMPLETION_STATUS_KHR, and caches success.
        // A destroyed program has no handle and must never be queried.
        let ready = true;
        if (parallel) for (const p of epoch.programs) {
          if (p.program && !p.isReady()) ready = false;
        }
        if (ready) return finish(resolve, true);
        // Hidden tabs can still finish loading. Only visible waits count.
        if (start === null) {
          timer = setTimeout(poll, 1000);
          return;
        }
        const left = remaining - (performance.now() - start);
        if (left <= 0) return finish(reject, new BootCompileTimeout());
        timer = setTimeout(poll, Math.min(left, 10));
      } catch (error) {
        finish(reject, error);
      }
    }
    function visibility() {
      clearTimeout(timer);
      const now = performance.now();
      if (start !== null) remaining -= now - start;
      start = page.hidden ? null : now;
      poll();
    }
    if (parallel) page?.addEventListener?.('visibilitychange', visibility);
    canvas?.addEventListener?.('webglcontextlost', lost);
    // Preserve Three's short yield when no nonblocking status query exists.
    if (parallel) poll();
    else timer = setTimeout(poll, 10);
  });
}

// Three draws a transparent double-sided material twice, back faces then
// front faces, and so links two programs for it. Where every mesh using it
// is a single plane facing one way, each pixel of a mesh sees only back
// faces or only front faces (one ray crosses parallel planes with the same
// sign), so a single double-sided pass draws the same triangles in the same
// order. Merge those; keep two passes for slabs, boxes, lenses and anything
// with several facets. A map that has judged its views can pass `all` to
// merge every depthWrite-free one as well (Tideway: world/maps/tideway.js).
export function mergeFlatTransparent(root, all = false) {
  const users = new Map();
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m?.transparent || m.side !== 2 || m.forceSinglePass) continue; // THREE.DoubleSide
      (users.get(m) ?? users.set(m, []).get(m)).push(o);
    }
  });
  const merged = [];
  for (const [m, meshes] of users) {
    if (!(all && !m.depthWrite) && !meshes.every(facesOneWay)) continue;
    m.forceSinglePass = true;
    m.needsUpdate = true;
    merged.push(m);
  }
  return merged;
}

// Local space suffices: an affine transform keeps parallel planes parallel
// and flips every winding together. Instances each have their own matrix.
function facesOneWay(o) {
  if (o.isBatchedMesh || o.isSkinnedMesh || o.morphTargetInfluences?.length) return false;
  const geo = o.geometry, pos = geo?.attributes.position, index = geo?.index;
  if (!pos || pos.isInterleavedBufferAttribute) return false;
  const count = index ? index.count : pos.count;
  const instances = o.isInstancedMesh ? o.count : 1;
  const p = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let rx = 0, ry = 0, rz = 0, have = false;
  for (let k = 0; k < instances; k++) {
    const e = o.isInstancedMesh ? o.instanceMatrix.array.subarray(k * 16, k * 16 + 16) : null;
    for (let t = 0; t + 2 < count; t += 3) {
      for (let v = 0; v < 3; v++) {
        const i = index ? index.getX(t + v) : t + v;
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        p[v * 3] = e ? e[0] * x + e[4] * y + e[8] * z + e[12] : x;
        p[v * 3 + 1] = e ? e[1] * x + e[5] * y + e[9] * z + e[13] : y;
        p[v * 3 + 2] = e ? e[2] * x + e[6] * y + e[10] * z + e[14] : z;
      }
      const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (!(len > 1e-12)) continue; // degenerate: draws nothing
      nx /= len; ny /= len; nz /= len;
      if (!have) { rx = nx; ry = ny; rz = nz; have = true; continue; }
      // Opposite windings (a slab's two faces) need the back-then-front order.
      if (nx * rx + ny * ry + nz * rz < 0.9999) return false;
    }
  }
  return true;
}

/**
 * Keep program source identical from load to load. WebGL has no program
 * binaries: the browser's GPU program cache (Chrome keeps one on disk) is
 * the only shader cache, and it hits only on identical source. Three writes
 * `#define SHADER_NAME <material.name>` from whichever material first asks
 * for a shared program, and the order in which models stream in decides
 * that (a Depot crate or a barrel, one load or the next). Drop the line from
 * the source the driver sees. Nothing reads it; WebGLProgram.name keeps
 * the name for diagnostics.
 */
export function stableShaderSource(gl) {
  if (!gl?.shaderSource || gl.shaderSource.stable) return;
  const source = gl.shaderSource;
  const stable = function (shader, text) {
    return source.call(this, shader, typeof text === 'string' ? text.replace(SHADER_NAME, '') : text);
  };
  stable.stable = true;
  gl.shaderSource = stable;
}
const SHADER_NAME = /^#define SHADER_NAME .*\n/m;
