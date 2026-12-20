import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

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

// WebGL decodes an <img> synchronously inside texImage2D, on the main
// thread: about 30 ms a megapixel, over 2 s for Tideway's scans in the QA
// runner. createImageBitmap decodes a Blob off the main thread. These
// options give the texels three uploads from the <img> (UNPACK_FLIP_Y true,
// no premultiply, no colour conversion).
const DECODE = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

const loadImage = (blob) => new Promise((resolve, reject) => {
  const img = document.createElement('img'), url = URL.createObjectURL(blob);
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
  img.src = url;
});

/**
 * Decode a texture's file off the main thread while the level builds. The
 * texture keeps its <img>; once the copy is decoded and until three first
 * uploads the texture, the copy stands in, so that upload only copies
 * texels. Afterwards the texture gets its <img> back and the copy is closed:
 * nothing decoded stays in memory, and any later upload (needsUpdate, a
 * clone with other sampler settings) reads the <img> as it always did.
 * `pending` holds the function that ends this early (Assets.releaseDecoded).
 */
function decodeAhead(texture, blob, pending, stats) {
  const img = texture.image, previous = texture.onUpdate;
  let done = false;
  const release = (uploaded = false) => {
    if (done) return;
    done = true;
    pending.delete(release);
    if (texture.onUpdate === onUpdate) texture.onUpdate = previous;
    const bitmap = texture.image;
    if (bitmap !== img) { texture.image = img; bitmap.close?.(); }
    stats[!uploaded ? 'released' : bitmap !== img ? 'fromBitmap' : 'fromImage']++;
  };
  const onUpdate = function (t) { release(true); previous?.call(this, t); };
  texture.onUpdate = onUpdate;
  pending.add(release);
  stats.started++;
  createImageBitmap(blob, DECODE).then((bitmap) => {
    if (done || texture.image !== img) bitmap.close();
    else texture.image = bitmap;
  }, () => { /* the <img> still serves */ });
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
    // Full resolution: decode each texture off the main thread before its first upload (decodeAhead).
    this.decodeAhead = !this.reducedTextures && typeof createImageBitmap === 'function' && typeof HTMLImageElement === 'function' &&
      typeof URL.createObjectURL === 'function';
    this._files = new Map(); // texture source -> [texture, file] until releaseDecoded
    this._decoding = new Set(); // decodes not yet uploaded (decodeAhead)
    this.decodeStats = { started: 0, fromBitmap: 0, fromImage: 0, released: 0 };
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
      if (!t && !this.textureBudget && this.decodeAhead) t = await this._decodedAhead(BASE + path);
      t ??= await this.tex.loadAsync(BASE + path);
      if (this.textureBudget) {
        // Retain colour detail while limiting the auxiliary wood maps.
        const woodData = !srgb && (path.startsWith('textures/Orchard/') ||
          path.startsWith('textures/Depot/oak_'));
        const limit = woodData ? 512 :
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

  /**
   * Decode off the main thread the loaded textures that the materials under
   * `root` use (decodeAhead), before their first upload. A scan that no
   * material there uses (the material library serves every map) is left to
   * the <img>, as before.
   */
  decodeAheadFor(root) {
    if (!this._files.size) return;
    const used = new Set();
    const add = (v) => { if (v?.isTexture) used.add(v.source); };
    root.traverse((o) => {
      for (const m of [o.material].flat()) {
        if (!m) continue;
        for (const v of Object.values(m)) add(v);
        for (const u of Object.values(m.uniforms ?? {})) add(u?.value);
      }
    });
    for (const [source, [texture, file]] of this._files) {
      if (!used.has(source)) continue;
      this._files.delete(source);
      decodeAhead(texture, file, this._decoding, this.decodeStats);
    }
  }

  /** Close the decoded copies not uploaded yet (the textures keep their <img>) and forget the files. */
  releaseDecoded() {
    for (const release of [...this._decoding]) release(false);
    this._files.clear();
  }

  /** One request: the file becomes the texture's <img>, kept for an off-thread decode (decodeAheadFor). Null on failure. */
  async _decodedAhead(path) {
    const url = this.manager.resolveURL(path);
    this.manager.itemStart(url);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(response.status);
      const blob = await response.blob();
      const t = new THREE.Texture(await loadImage(blob));
      t.needsUpdate = true;
      this._files.set(t.source, [t, blob]);
      return t;
    } catch {
      return null; // TextureLoader tries once more and reports a failure
    } finally { this.manager.itemEnd(url); }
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

  async hdri(path, decode) {
    this.total++;
    try {
      if (decode) {
        const files = new THREE.FileLoader(this.manager).setResponseType('arraybuffer');
        return await decode(await files.loadAsync(BASE + path));
      }
      const t = await this.hdr.loadAsync(BASE + path);
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    } finally { this._tick(path); }
  }
}
