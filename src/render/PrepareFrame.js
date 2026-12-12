import * as THREE from 'three';

// Poll the fence without blocking the loading UI. Give up after the
// deadline so that an unresponsive fence cannot strand the loader.
export async function waitForUploads(gl, budget = 5000) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return;
  try {
    gl.flush();
    const deadline = performance.now() + budget;
    while (performance.now() < deadline && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
      await new Promise(resolve => setTimeout(resolve, 16));
    }
  } finally {
    gl.deleteSync(sync);
  }
}

// Prime the actual skinned material variants with the world lighting. The
// actor roster doesn't exist during loading, so compile on a detached copy
// without creating an animation mixer, a physics actor or a shadow caster.
export async function prepareFrame(game, keys) {
  const { renderer: view, charTemplate, viewmodel, materials } = game;
  const r = view.renderer, gl = r.getContext();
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
  // Authored rigs take poses from the reload skeleton but never draw its
  // meshes. Keep the maps warm if any static fallback can use those meshes.
  const donor = game.gunModels.armsRifle || game.gunModels.armsPistol ? null : viewmodel.reloadArms;
  for (const rig of viewmodel.rigs.values()) {
    if (donor?.parent === rig.root) {
      for (const child of rig.root.children) if (child !== donor) collectTextures(child, textures);
    } else collectTextures(rig.root, textures);
  }
  collectTextures(view.scene, textures);
  for (const mat of Object.values(charTemplate.materials.friendly)) collectMaps(mat, textures);

  // Let earlier world jobs drain while optional models stream in. On
  // software drivers compileAsync can complete long before the GPU.
  await waitForUploads(gl);
  // Props reuse the same materials and attributes after geometry batching.
  // Compile only the bot choices which have finished streaming.
  for (const key of keys) {
    const source = game.gunModels.src[key];
    if (!source) continue;
    // Only compile the shaders. Uploading every optional texture would
    // keep hundreds of megabytes resident even in the solo range.
    actor.add(source.clone());
  }
  const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  try {
    r.setRenderTarget(view.composer.inputBuffer);
    const jobs = [r.compileAsync(actor, view.camera, view.scene)];
    if (r.shadowMap?.enabled) jobs.push(r.compileAsync(actorShadows(view), view.camera));
    await Promise.all(jobs);
  } finally {
    r.setRenderTarget(target, face, mip);
  }

  // Three r186 queries the program log, uniforms and attributes lazily
  // together. Pay that cost here and yield to the loading UI between batches.
  await inBatches(r.info.programs, program => program.getUniforms());
  await inBatches(textures, texture => r.initTexture(texture));
  // A material-only compile skips postprocessing and depth passes. Draw
  // once before a scope or probe can sample the global shadow map.
  view.render(0);
  await waitForUploads(gl, view.gpuInfo?.software ? 10000 : 5000);
  view.resetFrameTiming();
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

async function inBatches(values, prepare) {
  let start = performance.now();
  for (const value of values) {
    prepare(value);
    if (performance.now() - start > 6) {
      await new Promise(resolve => setTimeout(resolve, 0));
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

function collectTextures(root, textures) {
  root.traverse(o => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) {
      for (const m of o.material) collectMaps(m, textures);
    } else collectMaps(o.material, textures);
  });
}

// Load only this round's props, before a bot first comes into view. A solo
// session and unused loadouts should consume no additional GPU memory.
export function prepareRoster(game) {
  if (!game.bots?.length || !game.renderer?.renderer?.initTexture) return;
  const textures = new Set();
  for (const bot of game.bots) {
    if (bot.model?.weaponObj) collectTextures(bot.model.weaponObj, textures);
  }
  for (const texture of textures) game.renderer.renderer.initTexture(texture);
}
