import * as THREE from 'three';
import { yieldTask } from '../core/TaskBudget.js';
import { bootCompile } from './BootCompile.js';
import { pendingOriginalMaps } from './BotTextures.js';
import { watchPreparation } from './FrameStalls.js';

// Poll the fence without blocking the loading UI. Give up after the
// deadline so that an unresponsive fence cannot strand the loader.
export async function waitForUploads(gl, budget = 5000, current) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return;
  try {
    gl.flush();
    const deadline = performance.now() + budget;
    while (performance.now() < deadline && (!current || current())) {
      const result = gl.clientWaitSync(sync, 0, 0);
      if (result !== gl.TIMEOUT_EXPIRED) return result === gl.ALREADY_SIGNALED || result === gl.CONDITION_SATISFIED;
      await new Promise(resolve => setTimeout(resolve, 16));
    }
  } finally {
    gl.deleteSync(sync);
  }
}

// Three r186 uploads vertex attributes during projection and indices at
// binding time, even for a zero-count draw. Submit the heavy static meshes
// before real draws can fill the GPU queue and stall the next bufferData.
// Use fresh objects so no LOD, visibility, fast-render or material hook runs.
async function stageBuffers(root, r, current, fastRender) {
  const pending = new Map();
  root.traverse(o => {
    const g = o.geometry;
    if (g?.pages && fastRender?.pageStaging) {
      const stream = fastRender.pageStaging(g.pages);
      pending.set(stream, {bytes:stream.index.array.byteLength});
      return;
    }
    if (!o.isMesh || !g?.attributes.position || o.isSkinnedMesh || o.isBatchedMesh ||
        Object.keys(g.morphAttributes).length || pending.has(g)) return;
    let bytes = g.index?.array.byteLength ?? 0;
    const arrays = new Set(Object.values(g.attributes).map(a => a.array));
    for (const a of arrays) bytes += a?.byteLength ?? 0;
    // Allow room for a second copy of the index in the packed path.
    if (bytes >= 65536) pending.set(g, { bytes: bytes + (g.index?.array.byteLength ?? 0), object: o });
  });
  if (!pending.size) return;
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera();
  const material = new THREE.MeshBasicMaterial();
  const gl = r.getContext();
  function submit(group) {
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const ranges = [];
    try {
      for (const g of group) {
        const proxy = new THREE.Mesh(g, material);
        proxy.frustumCulled = false;
        proxy.boundingSphere = new THREE.Sphere();
        scene.add(proxy);
        ranges.push([g, g.drawRange.start, g.drawRange.count, g.index]);
        g.setDrawRange(0, 0);
        const {object} = pending.get(g);
        const packed = object && fastRender?.stagingIndex?.(object);
        if (packed) {
          const extra = proxy.clone();
          extra.boundingSphere = proxy.boundingSphere;
          extra.onBeforeRender = () => { g.index = packed; };
          scene.add(extra);
        }
      }
      r.setRenderTarget(target);
      r.render(scene, camera);
    } finally {
      for (const [g, start, count, index] of ranges) {
        g.index = index;
        g.setDrawRange(start, count);
      }
      scene.clear();
      r.setRenderTarget(prev, face, mip);
    }
  }
  try {
    let bytes = 0, group = [];
    for (const [geometry, { bytes: size }] of pending) {
      if (bytes && bytes + size > 4 * 1024 * 1024) {
        submit(group);
        await yieldTask();
        if (!current()) return;
        await waitForUploads(gl, 5000, current);
        if (!current()) return;
        group = []; bytes = 0;
      }
      group.push(geometry);
      bytes += size;
    }
    submit(group);
    await waitForUploads(gl, 5000, current);
  } finally {
    material.dispose();
    target.dispose();
  }
}

// A cold reflection capture draws most of the level before prepareFrame.
// Three resolves program metadata and uploads maps lazily. Do that work in
// short groups first, so the first cube face need not also pay for all of it.
export async function prepareProbeScene(game) {
  const view = game.renderer, r = view.renderer, gl = r.getContext(), epoch = r.info;
  const current = () => !game.recovery?.blocked && r.info === epoch && !gl.isContextLost?.();
  const timeout = view.gpuInfo?.software ? 30000 : 5000;
  if (!current()) return false;
  await waitForUploads(gl, timeout, current);
  await inBatches(epoch.programs, program => {
    if (program.program) program.getUniforms();
  }, current);
  if (!current()) return false;
  const textures = new Set();
  collectTextures(game.level.group, textures, r);
  await inBatches(textures, texture => r.initTexture(texture), current);
  if (!current()) return false;
  await waitForUploads(gl, timeout, current);
  if (current()) await stageBuffers(game.level.group, r, current, view.fastRender);
  return current();
}

// Prime the actual skinned material variants with the world lighting. The
// actor roster doesn't exist during loading, so compile on a detached copy
// without creating an animation mixer, a physics actor or a shadow caster.
export async function prepareFrame(game, keys) {
  const { renderer: view, charTemplate, viewmodel, materials } = game;
  const r = view.renderer, gl = r.getContext(), epoch = r.info;
  // A restored context has fresh capabilities and cannot resume this launch.
  const current = () => !game.recovery?.blocked && r.info === epoch;
  if (!current()) return;
  const actor = charTemplate.scene.clone();
  const textures = new Set();
  const skin = m => {
    const material = charTemplate.materials.enemy[m.name || m.uuid] || m;
    materials.applyIndoor(material);
    collectMaps(material, textures);
    return material;
  };
  actor.traverse(o => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(skin) : skin(o.material);
  });
  // Dormant animation-only skeletons are detached. Static fallback arms remain attached.
  for (const rig of viewmodel.rigs.values()) collectTextures(rig.root, textures);
  collectTextures(view.scene, textures);
  for (const mat of Object.values(charTemplate.materials.friendly)) collectMaps(mat, textures);

  // Let earlier world jobs drain while optional models stream in. On
  // software drivers shader linking can complete long before the GPU.
  const timeout = view.gpuInfo?.software ? 30000 : 5000;
  await waitForUploads(gl, timeout, current);
  if (!current()) return;
  // Props reuse the same materials and attributes after geometry batching.
  // Once geometry is ready, use the published roster. Its only visual
  // can be a fallback outside the usual model list.
  const roster = game._rigsReady ? charTemplate.botProps?.keys() : null;
  game.pendingPropKeys = [];
  for (const key of roster ?? keys) {
    const source = game.gunModels.src[key];
    if (!source) { game.pendingPropKeys.push(key); continue; }
    // Only compile the shaders. Uploading every optional texture would
    // keep hundreds of megabytes resident even in the solo range.
    actor.add(source.clone());
  }
  // PracticeGallery first appears after Play. Include its mapped basic
  // shader in the HDR compile, without building or uploading its canvas.
  const galleryMap = new THREE.Texture();
  galleryMap.colorSpace = THREE.SRGBColorSpace;
  // Three includes the presence of position and normal in the program key.
  const panel = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  actor.add(new THREE.Mesh(panel, new THREE.MeshBasicMaterial({ map: galleryMap })));
  // Each character adds its team armbands (Character._addArmbands) on spawn,
  // outside the template. Otherwise only the player's clipped copy compiles
  // here, and the first bot in view links the plain program in play.
  const band = panel.clone().setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  for (const set of [charTemplate.materials.enemy, charTemplate.materials.friendly]) {
    if (set?.__band) actor.add(new THREE.Mesh(band, set.__band));
  }
  const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  try {
    r.setRenderTarget(view.composer.inputBuffer);
    if (!await bootCompile(r, () => {
      r.compile(actor, view.camera, view.scene);
      if (r.shadowMap?.enabled) r.compile(actorShadows(view), view.camera);
    }, current)) return;
  } finally {
    if (r.info === epoch) r.setRenderTarget(target, face, mip);
  }

  // Three r186 queries the program log, uniforms and attributes lazily
  // together. Pay that cost here and yield to the loading UI between batches.
  await inBatches(epoch.programs, program => program.getUniforms(), current);
  await inBatches(textures, texture => r.initTexture(texture), current);
  if (!current()) return;
  // A material-only compile skips postprocessing and depth passes. Draw
  // once before a scope or probe can sample the global shadow map.
  view.render(0);
  view.warmGodRays?.();
  // Allocate the zoom target of a scoped loadout before its first hip draw.
  viewmodel.prepareScope?.();
  // A linked program still pays first-draw driver costs on SwiftShader.
  // Prime just the lower body in the bind pose before the existing fence.
  // This also covers Range, which never requests a bot roster.
  if (current() && needsActorPreview(view)) {
    const preview = actorPreview(view);
    if (view.features.name === 'Medium' && viewmodel.body) drawActors(game, preview, false);
    if (current()) actorPreviews.set(epoch, preview);
  }
  await waitForUploads(gl, timeout, current);
  // Most late arrivals are ready by the end of the first draw. Never
  // wait here for the network or for models the range doesn't use.
  await prepareStreamedProps(game, current);
  if (!current()) return;
  view.resetFrameTiming();
}

// Catch up with models that missed the first actor compile. A second call
// before a bot match covers downloads that outlasted the loader.
// Only compile detached clones: no actors, texture uploads or scene edits.
export async function prepareStreamedProps(game, current = () => true, launchDeadline) {
  const keys = game.pendingPropKeys;
  if (!keys?.length || !current()) return;
  const group = new THREE.Group(), remaining = [], count = keys.length;
  for (const key of keys) {
    const source = game.gunModels.src[key];
    if (source) group.add(source.clone());
    else if (!game._rigsReady) remaining.push(key);
  }
  if (group.children.length) {
    const view = game.renderer, r = view.renderer;
    const programs = new Set();
    watchPreparation(game, 'rosterSetup', () => {
      const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
      try {
        r.setRenderTarget(view.composer.inputBuffer);
        for (const m of r.compile(group, view.camera, view.scene)) {
          const program = r.properties.get(m).currentProgram;
          if (program) programs.add(program);
        }
      } finally {
        r.setRenderTarget(target, face, mip);
      }
    });
    // Let prior GPU work finish before Three's lazy linker and uniform
    // queries. Cancellation keeps the keys so a retry can finish the job.
    const deadline = launchDeadline ?? performance.now() + 5000;
    const parallel = r.extensions?.has('KHR_parallel_shader_compile');
    if (!parallel && !await waitForUploads(r.getContext(), deadline - performance.now(), current)) {
      // A slow loader fence can retry on Play. A driver with no usable
      // sync object must still allow Play, without forcing a blocking read.
      if (launchDeadline == null || !current()) return;
      programs.clear();
    }
    if (!await linkInSlices(game, programs, current, deadline, parallel)) return;
  }
  // A fallback can join the queue while this pass waits for the driver.
  if (current()) keys.splice(0, count, ...remaining);
}

// Run Three's lazy link queries for compiled programs in short slices.
// Returns false when the context changed or the deadline passed.
async function linkInSlices(game, programs, current, deadline, parallel) {
  let start = performance.now();
  for (const p of programs) {
    // A draw-free fence alone cannot confirm an asynchronous link.
    while (current() && p.program && parallel && !p.isReady()) {
      if (performance.now() >= deadline) return false;
      await new Promise(resolve => setTimeout(resolve, 16));
      start = performance.now();
    }
    if (!current() || performance.now() >= deadline) return false;
    if (!p.program) continue;
    watchPreparation(game, 'shaderUniforms', () => p.getUniforms());
    if (performance.now() - start > 6) {
      await new Promise(resolve => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
  return true;
}

// A model that streams in after the world compile would link its programs
// on its first draw. The Depot UH-60 first flies 18-30 s after the menu
// opens, so that draw often lands early in the first match. Compile it with
// the world lighting on arrival and link between frames instead.
export async function prepareLateModel(game, root) {
  const view = game.renderer, r = view?.renderer;
  if (!r?.compile || !view.composer?.inputBuffer) return;
  const gl = r.getContext(), epoch = r.info;
  const current = () => !game.recovery?.blocked && r.info === epoch && !gl.isContextLost?.();
  if (!current()) return;
  const programs = new Set();
  watchPreparation(game, 'shaderUniforms', () => {
    const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    try {
      // Both scene passes draw into the linear HDR target (see Game._compileScenes).
      // Keep both sides of double-sided transparent materials.
      const known = new Set(r.info.programs);
      r.setRenderTarget(view.composer.inputBuffer);
      r.compile(root, view.camera, view.scene);
      for (const p of r.info.programs) if (!known.has(p)) programs.add(p);
    } finally {
      r.setRenderTarget(target, face, mip);
    }
  });
  const textures = new Set();
  collectTextures(root, textures);
  while (current() && uploadBatch(view, textures, true)) await new Promise(resolve => setTimeout(resolve, 0));
  const deadline = performance.now() + 10000;
  const parallel = r.extensions?.has('KHR_parallel_shader_compile');
  if (!current() || (!parallel && !await waitForUploads(gl, 5000, current))) return;
  await linkInSlices(game, programs, current, deadline, parallel);
}

// The foreground sun uses a different light set from world shadows. Compile
// its rigid and skinned depth programs without drawing or binding a pose.
// Keep each selected arm geometry's actual corrective morph attributes.
export function viewShadowCasters(rigs) {
  const group = new THREE.Group(), map = new THREE.Texture();
  const rigid = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute([], 3))
    .setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  // PCF reverses single-sided surfaces and preserves double-sided ones.
  for (const side of [THREE.BackSide, THREE.DoubleSide]) {
    group.add(new THREE.Mesh(rigid, new THREE.MeshDepthMaterial({ side, map })));
  }
  for (const rig of rigs.values()) {
    const arms = rig.fp?.mesh;
    if (!arms) continue;
    group.add(new THREE.SkinnedMesh(arms.geometry, new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map })));
  }
  return group;
}

// Three r186's depth pass keeps the world's active lights but drops fog.
// Compile all five caster variants once. Empty attributes select the actual
// program keys without uploading any geometry or textures.
function actorShadows(view) {
  const scene = new THREE.Scene();
  view.scene.traverseVisible(o => {
    if (o.isLight && o.layers.test(view.camera.layers)) scene.add(o.clone(false));
  });
  const proxy = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  const prop = proxy.clone().setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  const back = THREE.BackSide, both = THREE.DoubleSide, map = new THREE.Texture();
  const batch = new THREE.BatchedMesh(1, 1, 3, new THREE.MeshDepthMaterial({ side: both, map }));
  batch.geometry = prop;
  scene.add(
    batch, // moving-shadow pass also includes transparent world batches
    new THREE.SkinnedMesh(proxy, new THREE.MeshDepthMaterial({ side: back })),
    new THREE.Mesh(proxy, new THREE.MeshDepthMaterial({ side: both })),
    new THREE.Mesh(prop, new THREE.MeshDepthMaterial({ side: both, map })),
    new THREE.Mesh(prop, new THREE.MeshDepthMaterial({ side: back, map })),
  );
  return scene;
}

async function inBatches(values, prepare, current) {
  if (!current()) return;
  let start = performance.now();
  for (const value of values) {
    prepare(value);
    if (performance.now() - start > 6) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!current()) return;
      start = performance.now();
    }
  }
}

function collectMaps(mat, textures) {
  for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap,
    mat.emissiveMap, mat.specularColorMap, mat.specularIntensityMap]) {
    if (t?.image && !t.isRenderTargetTexture) textures.add(t);
  }
}

function collectTextures(root, textures, renderer) {
  function collect(mat) {
    collectMaps(mat, textures);
    // Material hooks install the lamp volumes and shared surface maps as
    // shader uniforms. They have no corresponding material.map property.
    if (!renderer) return;
    const uniforms = renderer.properties?.get(mat)?.uniforms;
    if (uniforms) for (const { value } of Object.values(uniforms)) {
      if (value?.isTexture && value.image && !value.isRenderTargetTexture) textures.add(value);
    }
  }
  root.traverse(o => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material.forEach(collect);
    else collect(o.material);
  });
}

// An edit can supersede a pending compile but keep some of its programs.
// Forget disposed programs without retaining old materials or rigs.
const waiting = new WeakSet();

// Compile selected view materials while the menu is idle. An edit can
// replace both roots, and an optic can own a mesh on the view camera.
export async function prepareLoadout(game) {
  const { renderer: view, viewmodel: vm, inventory } = game, r = view.renderer, info = r.info;
  const current = () => game.paused && game.menu?.isOpen && !game.menu.el.inert &&
    !game.recovery?.blocked && !game._benchRunning && !game._loadoutRequest && game.inventory === inventory &&
    !document.hidden && r.info === info && !r.getContext().isContextLost();
  if (!current()) return;
  // Let the selection paint and coalesce rapid edits before allocating programs.
  await new Promise(resolve => setTimeout(resolve, 32));
  if (!current()) return;
  const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  const shadows = vm.vmSun.castShadow, before = new Set(info.programs), fresh = new Set();
  const compile = root => {
    for (const m of r.compile(root, view.viewCamera, view.viewScene)) {
      const p = r.properties.get(m).currentProgram;
      if (waiting.has(p)) fresh.add(p);
    }
  };
  watchPreparation(game, 'loadoutCompile', () => {
    try {
      r.setRenderTarget(view.composer.inputBuffer);
      for (const cast of (vm.vmShadowOn ?? shadows) ? [shadows, !shadows] : [false]) {
        vm.vmSun.castShadow = cast;
        compile(view.viewScene);
        for (const rig of vm.rigs.values()) if (!rig.root.parent) compile(rig.root);
      }
      // A magnified optic draws its lens at hip from the first frame.
      vm.prepareScope?.();
    } finally {
      vm.vmSun.castShadow = shadows;
      r.setRenderTarget(target, face, mip);
    }
  });
  for (const p of info.programs) if (!before.has(p)) {
    waiting.add(p);
    fresh.add(p);
  }
  // Choosing a previously compact bot model restores its original images.
  // Submit them while the menu is still open. A new edit can pick up any
  // remaining work. Neither Resume nor a slot change waits on this.
  // Include active bots. Two quick edits can remove a restored player
  // rig before its uploads start while another actor still uses its maps.
  const sources = new Set();
  for (const w of inventory ?? []) sources.add(game.gunModels?.src?.[w.stats.model]);
  for (const b of game.bots ?? []) {
    sources.add(b.model?._propSource);
    sources.add(b.corpse?._propSource);
  }
  for (const src of sources) {
    const textures = pendingOriginalMaps(src);
    while (textures?.size) {
      if (!current()) return;
      // A software driver can block the next upload for seconds behind
      // the previous draw. Poll outside the input path while still paused.
      if (view.gpuInfo?.software && (!await waitForUploads(r.getContext(), 5000, current) || !current())) return;
      watchPreparation(game, 'loadoutCompile', () => uploadBatch(view, textures, true));
      // Yield at model boundaries too so their budgets don't add together.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  if (!fresh.size || !current()) return;
  // Three r186 reads shader logs lazily. Without parallel compilation its
  // isReady() always returns true, so drain submitted work first.
  const budget = 1200, deadline = performance.now() + budget;
  if (!r.extensions.has('KHR_parallel_shader_compile') &&
      !await waitForUploads(r.getContext(), budget, current)) return;
  let start = performance.now();
  for (const p of fresh) {
    while (current() && p.program && !p.isReady()) {
      if (performance.now() >= deadline) return;
      await new Promise(resolve => setTimeout(resolve, 16));
      start = performance.now();
    }
    if (!current()) return;
    if (!p.program) continue;
    watchPreparation(game, 'shaderUniforms', () => p.getUniforms());
    waiting.delete(p);
    if (performance.now() - start > 6) {
      await new Promise(resolve => setTimeout(resolve, 0));
      start = performance.now();
    }
  }
}

// Remove each completed entry so even a superseding edit can continue.
function uploadBatch(view, textures, canYield) {
  const r = view.renderer, memory = canYield && view.gpuInfo?.software ? r.info.memory : null;
  const start = performance.now();
  let bytes = 0;
  for (const texture of textures) {
    const before = memory?.textures;
    r.initTexture(texture);
    textures.delete(texture);
    // Approximate RGBA8 base levels only for newly allocated software textures.
    if (memory && memory.textures > before) bytes += texture.image.width * texture.image.height * 4 || 0;
    // A single driver call cannot be interrupted. Yield even after the
    // last costly upload so a queued Escape can beat match activation.
    if (canYield && (performance.now() - start >= 6 || bytes >= 8 * 1024 * 1024)) return true;
  }
}

// One offscreen body and one copy of each active prop exercise driver pipelines
// that linking alone can leave cold. Only the first software round needs it.
const actorPreviews = new WeakMap();
function needsActorPreview(view) {
  const preset = view.features?.name;
  return view.gpuInfo?.software && (preset === 'Low' || preset === 'Medium');
}

function actorPreview(view) {
  const { type, format, colorSpace } = view.composer.inputBuffer.texture;
  const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 10);
  camera.position.set(0, 0.85, 2.5);
  return { scene: new THREE.Scene(), camera,
    rt: new THREE.WebGLRenderTarget(24, 24, { type, format, colorSpace }) };
}

function drawActors(game, preview, roster = true) {
  const { scene, camera, rt } = preview;
  const view = game.renderer, r = view.renderer, sm = r.shadowMap;
  scene.fog = view.scene.fog;
  scene.environment = view.scene.environment;
  scene.environmentIntensity = view.scene.environmentIntensity;
  scene.environmentRotation.copy(view.scene.environmentRotation);
  // Borrow references for this draw only. Keep the real scene graph and
  // the gameplay cameras and their detail thresholds separate.
  scene.matrixWorldAutoUpdate = false;
  view.scene.traverseVisible(o => { if (o.isLight) scene.children.push(o); });
  // A Low boot can switch to Medium before the first roster. Borrow a
  // fresh pivot once, without moving a posed actor back from a previous game.
  const body = view.features.name === 'Medium' && game.viewmodel?.body;
  const local = body && body !== preview.body && !body.ch.root.visible && body.clipY.value === 1e9;
  if (local) {
    body.ch.root.updateMatrixWorld(true);
    scene.children.push(body.ch.pivot);
  }
  if (roster) {
    const seen = new Set();
    for (const { model } of game.bots) {
      if (seen.has(model._propSource)) continue;
      model.root.updateMatrixWorld(true);
      const node = seen.size ? model.weaponObj : model.root;
      if (node) scene.children.push(node);
      seen.add(model._propSource);
    }
  }
  const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  const auto = sm.autoUpdate, needs = sm.needsUpdate;
  try {
    sm.autoUpdate = sm.needsUpdate = false;
    r.setRenderTarget(rt);
    r.clear();
    // In the bind pose this includes the first downward view on both
    // rigs, without submitting the upper arms or head on the main rig.
    if (local) body.clipY.value = body.ch.root.position.y + 1.24;
    r.render(scene, camera);
    if (local) preview.body = body;
  } finally {
    if (local) body.clipY.value = 1e9;
    scene.children.length = 0;
    sm.autoUpdate = auto;
    sm.needsUpdate = needs;
    try { r.setRenderTarget(target, face, mip); } finally { rt.dispose(); }
  }
}

// A hidden tab or a busy compositor can withhold animation callbacks.
// Whichever wakes us first must retire the other callback and abort hook.
function yieldLaunch(signal, frame = false) {
  signal?.throwIfAborted();
  return new Promise(resolve => {
    let id;
    const resume = () => {
      clearTimeout(timer);
      if (id != null) cancelAnimationFrame(id);
      signal?.removeEventListener('abort', resume);
      resolve();
    };
    const timer = setTimeout(resume, frame ? 32 : 0);
    if (frame && typeof requestAnimationFrame === 'function') id = requestAnimationFrame(resume);
    signal?.addEventListener('abort', resume, { once: true });
  });
}

// Keep the complete actor as the smallest cancellation unit. Each completed
// step is owned by Match and can be released safely by Match.abandon().
export function assembleRoster(game, steps, signal, deadline) {
  const r = game.renderer?.renderer, epoch = r?.info;
  const batch = () => {
    const until = performance.now() + 4;
    while (!steps.next().done) {
      if (performance.now() >= until) return true;
    }
  };
  if (!batch()) return;
  return (async () => {
    do {
      await yieldLaunch(signal, true);
      signal.throwIfAborted();
      if (document.hidden || game.recovery?.blocked || r?.info !== epoch || r?.getContext?.().isContextLost()) {
        throw new DOMException('Launch interrupted', 'AbortError');
      }
      if (performance.now() >= deadline) throw new DOMException('Match setup timed out', 'TimeoutError');
    } while (watchPreparation(game, 'rosterSetup', batch));
  })();
}

// The first live frame binds the new actors' vertex buffers and bone
// textures, uploads geometry that the lobby view never drew and re-bakes the
// static sun shadow when the conditions moved the sun. Submit one world pass
// from the spawn eye to the HDR target while the menu is still up. The next
// frame redraws that target. No simulation, animation, AI, input or match
// time advances here. Adapted from Ling Mo's prepareSpawnView (fork
// MoLing14725/Magdump), without its animation phase changes.
export function prepareSpawnView(game) {
  const view = game.renderer, r = view?.renderer, target = view?.composer?.inputBuffer;
  if (!target || !r?.render || !game.player || !game.fpcam?.update || window.__qaSkipRender) return;
  // Both are recomputed from the same state in the first live update.
  game.fpcam.update(0, game.player, game.currentWeapon);
  view.camera.updateMatrixWorld();
  game.pvs?.update();
  const sm = r.shadowMap, needs = sm.needsUpdate;
  const bound = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), epoch = r.info;
  try {
    sm.needsUpdate = true;
    r.setRenderTarget(target);
    r.clear();
    r.render(view.scene, view.camera);
  } finally {
    if (r.info === epoch) {
      sm.needsUpdate = needs;
      r.setRenderTarget(bound, face, mip);
    }
  }
}

// Load only this round's props, before a bot first comes into view. A solo
// session and unused loadouts should consume no additional GPU memory.
export function prepareRoster(game, signal, deadline = Infinity) {
  if (!game.bots?.length || !game.renderer?.renderer?.initTexture) return;
  const textures = new Set();
  for (const bot of game.bots) {
    if (bot.model?.weaponObj) collectTextures(bot.model.weaponObj, textures);
  }
  const r = game.renderer.renderer;
  const canYield = game.paused && !game.started;
  const batch = () => uploadBatch(game.renderer, textures, canYield);
  const epoch = r.info;
  const preview = canYield && !game._benchRunning && needsActorPreview(game.renderer) && actorPreviews.get(epoch);
  try { if (!batch() && !preview) return; } catch (e) {
    if (!canYield) throw e;
    return Promise.reject(e);
  }
  return (async () => {
    const check = () => {
      signal?.throwIfAborted();
      if (document.hidden || r.info !== epoch || r.getContext().isContextLost()) throw new DOMException('Launch interrupted', 'AbortError');
      if (performance.now() >= deadline) throw new DOMException('Match uploads timed out', 'TimeoutError');
    };
    do {
      await yieldLaunch(signal);
      check();
    } while (watchPreparation(game, 'rosterSetup', batch));
    // Skip optional work close to the Play deadline. Reserve time for
    // cancellation and activation even when the fence never signals.
    if (preview && deadline - performance.now() > 500) {
      // Do not retry the extra submission after a cancelled or failed draw.
      // Three replaces info when restoring the WebGL context.
      actorPreviews.delete(epoch);
      watchPreparation(game, 'rosterSetup', () => drawActors(game, preview));
      check();
      const gl = r.getContext();
      await waitForUploads(gl, Math.min(5000, deadline - performance.now() - 250),
        () => !signal?.aborted && !document.hidden && r.info === epoch && !gl.isContextLost());
      check();
    }
  })();
}
