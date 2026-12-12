import { TextureSource } from 'three';
import { scaledBitmap } from '../core/Assets.js';

// One set of material and texture objects serves both scenes. Hold on to
// the original decoded pixels until the player first selects this model.
const models = new WeakMap();

export function pendingOriginalMaps(src) {
  return models.get(src)?.pending;
}

export function keepOriginalMaps(src) {
  if (!src) return;
  const state = models.get(src);
  // A second menu edit can rebuild the rig before preparation finishes.
  // Keep the remaining uploads on the source model across those edits.
  if (state?.selected) return;
  const pending = state?.maps.length ? new Set() : undefined;
  models.set(src, { selected: true, pending });
  if (!state) return;
  for (const { textures, source, image } of state.maps) {
    for (const t of textures) {
      // Release the old immutable GL storage while it still owns the compact Source.
      t.dispose();
      t.source = source;
      pending.add(t);
      t.needsUpdate = true;
    }
    image.close?.();
  }
}

export function lockBotMaps(src) {
  const state = models.get(src);
  if (state && !state.selected) state.active = true;
}

// Resize only unselected, rigid glTF subtrees. Never touch shared arm maps,
// samplers, UV transforms or materials. Play can start during preparation.
export async function prepareBotMaps(fp, limit) {
  const src = fp?.gun;
  if (!limit || !src || models.has(src)) return;
  const state = { maps: [], active: false };
  models.set(src, state);
  const groups = new Map();
  src.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const t of Object.values(m)) {
        if (!t?.isTexture || t.flipY || t.isRenderTargetTexture || t.mipmaps.length) continue;
        if (!groups.has(t.source)) groups.set(t.source, new Set());
        groups.get(t.source).add(t);
      }
    }
  });
  fp.root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const t of Object.values(m)) if (t?.isTexture) groups.delete(t.source);
    }
  });
  for (const [source, textures] of groups) {
    const image = await scaledBitmap(textures.values().next().value, limit);
    if (state.active || models.get(src) !== state) { image?.close?.(); return; }
    if (!image) continue;
    const compact = new TextureSource(image);
    state.maps.push({ textures, source, image });
    for (const t of textures) {
      t.source = compact;
      t.needsUpdate = true;
    }
  }
}
