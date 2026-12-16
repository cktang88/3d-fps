import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const BASE = './assets/';

// The ten first-person GLBs reference the same two external WebPs. Keep the
// decoder GLTFLoader chose for this browser and share the decoded Source across
// models, leaving sampler and UV settings local to each cloned Texture.
function sharedArmMaps({ textureLoader, options: { manager } }) {
  if (!manager.getHandler('arms_normal.webp')) {
    const cache = new Map();
    manager.addHandler(/^arms_(?:basecolor|normal)\.webp$/, {
      load(url, done, progress, fail) {
        if (!cache.has(url)) {
          const pending = textureLoader.loadAsync(url, progress).then((image) =>
            textureLoader.isImageBitmapLoader ? new THREE.Texture(image) : image);
          cache.set(url, pending);
          pending.catch(() => cache.delete(url));
        }
        cache.get(url).then((texture) => done(texture.clone()), fail);
      },
    });
  }
  return { name: 'SharedArmMaps' };
}

// Bound decoded memory and the mip chain before a texture is ever uploaded. Keep fine
// cutouts and close-up first-person surfaces sharper than general scenery on Low.
function textureBudget(settings) {
  if (settings?.quality === 0) return { scenery: 512, prop: 512, bot: 256, detail: 1024 };
  if (settings?.quality === 1 && settings.qualityAuto === true) return { scenery: 1024, prop: 512, bot: 512, detail: Infinity };
  return null;
}

export async function scaledBitmap(texture, limit) {
  const image = texture.image;
  if (!image || image.data || !image.width || !image.height || typeof createImageBitmap !== 'function') return;
  const scale = limit / Math.max(image.width, image.height);
  if (scale >= 1) return;
  const options = {
    resizeWidth: Math.max(1, Math.round(image.width * scale)),
    resizeHeight: Math.max(1, Math.round(image.height * scale)),
    resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
  };
  // WebGL ignores UNPACK_FLIP_Y for ImageBitmap. TextureLoader's standalone maps
  // need the flip baked in, whereas glTF images already use top-left UVs.
  if (texture.flipY) options.imageOrientation = 'flipY';
  try { return await createImageBitmap(image, options); }
  catch { return; } // A browser without bitmap resizing can still display the original.
}

async function fitTexture(texture, limit) {
  const image = texture.image;
  const resized = await scaledBitmap(texture, limit);
  if (!resized) return;
  texture.image = resized;
  texture.needsUpdate = true;
  image.close?.();
}

/** Central asset cache + loading progress. */
export class Assets {
  constructor(renderer, settings) {
    this.renderer = renderer;
    // The initial preset selects source resolution for the lifetime of this asset cache.
    this.textureBudget = textureBudget(settings);
    this.reducedTextures = !!this.textureBudget;
    this.manager = new THREE.LoadingManager();
    this.gltf = new GLTFLoader(this.manager);
    this.gltf.register(sharedArmMaps);
    this.gltf.setMeshoptDecoder(MeshoptDecoder); // EXT_meshopt_compression (perf: ~3x smaller geometry)
    this.tex = new THREE.TextureLoader(this.manager);
    // Keep decoded originals out of the browser's HTML image cache on constrained devices.
    if (this.reducedTextures && typeof createImageBitmap === 'function') {
      this.bitmaps = new THREE.ImageBitmapLoader(this.manager).setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    }
    this.hdr = new HDRLoader(this.manager);
    this.models = {};
    this.textures = {};
    this.loadingTextures = new Map();
    this.materialsets = {};
    this.onProgress = null;
    this.total = 0;
    this.done = 0;
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
  }

  _tick(label) {
    this.done++;
    this.onProgress?.(this.done / Math.max(1, this.total), label);
  }

  async model(key, path) {
    this.total++;
    try {
      const g = await this.gltf.loadAsync(BASE + path);
      const budget = this.textureBudget;
      const limit = path.startsWith('models/props/') ? budget?.prop : budget?.detail;
      // glTF often binds one image to multiple material slots and cloned textures.
      // Replace the shared Source once, including the parser's cached copies.
      const sources = Number.isFinite(limit) ? new Map() : null;
      // Perf: any KHR_materials_transmission material makes three re-render every opaque object into a
      // transmission buffer each frame (2x the world pass draw calls) — two tiny prop glasses did exactly that.
      // Glass becomes plain alpha-blended glass instead (docs/PERF.md).
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (sources && m) for (const t of Object.values(m)) if (t?.isTexture) sources.set(t.source, t);
          if (!(m?.transmission > 0)) continue;
          m.transmission = 0;
          m.transparent = true;
          m.opacity = Math.min(m.opacity ?? 1, 0.35);
          m.depthWrite = false;
          m.needsUpdate = true;
        }
      });
      if (sources) await Promise.all(Array.from(sources.values(), (t) => fitTexture(t, limit)));
      // All dependencies are resolved. The parser would retain the GLB binary
      // and intermediate buffers alongside the live meshes and animation tracks.
      delete g.parser;
      this.models[key] = g;
      return g;
    } catch (e) {
      console.error('model failed', path, e);
      return null;
    } finally { this._tick(path); }
  }

  async texture(path, srgb = true, repeat = true) {
    if (this.textures[path]) return this.textures[path];
    if (this.loadingTextures.has(path)) return this.loadingTextures.get(path);
    const pending = this._loadTexture(path, srgb, repeat);
    this.loadingTextures.set(path, pending);
    try { return await pending; }
    finally { this.loadingTextures.delete(path); }
  }

  async _loadTexture(path, srgb, repeat) {
    this.total++;
    try {
      let t;
      if (this.bitmaps) {
        try {
          t = new THREE.Texture(await this.bitmaps.loadAsync(BASE + path));
          t.flipY = false;
          t.needsUpdate = true;
        } catch { /* Fall back to the regular HTML decoder. */ }
      }
      t ??= await this.tex.loadAsync(BASE + path);
      if (this.textureBudget) {
        // Orchard's four auxiliary bark and timber maps can use lower
        // resolution than their color scans on memory-limited presets.
        const estateData = !srgb && path.startsWith('textures/Orchard/');
        const limit = estateData ? 512 :
          path.endsWith('/ColorA.webp') ? this.textureBudget.detail : this.textureBudget.scenery;
        await fitTexture(t, limit);
      }
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(16, this.maxAniso);
      this.textures[path] = t;
      return t;
    } catch (e) {
      console.error('texture failed', path, e);
      return null;
    } finally { this._tick(path); }
  }

  /** PBR set from textures/<name>/{Color,NormalGL,Roughness}.webp */
  async materialSet(name) {
    if (this.materialsets[name]) return this.materialsets[name];
    const [map, normalMap, roughnessMap] = await Promise.all([
      this.texture(`textures/${name}/Color.webp`, true),
      this.texture(`textures/${name}/NormalGL.webp`, false),
      this.texture(`textures/${name}/Roughness.webp`, false),
    ]);
    const set = { map, normalMap, roughnessMap };
    this.materialsets[name] = set;
    return set;
  }

  async hdri(path) {
    this.total++;
    try {
      const t = await this.hdr.loadAsync(BASE + path);
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    } finally { this._tick(path); }
  }
}
