import * as THREE from 'three';
import { STATIC_SHADOW_LAYER } from './Lod.js';
import { ShadowVisibility } from './ShadowVisibility.js';
import { ShadowCover } from './ShadowCover.js';

export { STATIC_SHADOW_LAYER };

function cornerAxis(a, b, e, i, w) {
  const x = e[i], y = e[i + 4], z = e[i + 8];
  return (x * (x < 0 ? b.x : a.x) + y * (y < 0 ? b.y : a.y) + z * (z < 0 ? b.z : a.z) + e[i + 12]) * w;
}

// Round outwards and pad for projection and rasterization at texel boundaries.
// Keep the clipped coordinates so the area estimate matches the actual blit.
class ShadowRegion extends THREE.Box3 {
  pixels(w, h) {
    this.x0 = Math.max(0, Math.floor((this.min.x + 1) * w / 2) - 2);
    this.y0 = Math.max(0, Math.floor((this.min.y + 1) * h / 2) - 2);
    this.x1 = Math.min(w, Math.ceil((this.max.x + 1) * w / 2) + 2);
    this.y1 = Math.min(h, Math.ceil((this.max.y + 1) * h / 2) + 2);
    return Math.max(0, this.x1 - this.x0) * Math.max(0, this.y1 - this.y0);
  }

  copyDepth(gl) {
    const { x0, y0, x1, y1 } = this;
    if (x1 > x0 && y1 > y0) gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  }
}

/**
 * Track the rect the last dynamic pass could have written, including casters that have since moved,
 * disappeared or left the light frustum. The rest of the map still holds the baked depth. Collect
 * bounds from actual shadow draw calls, after three updates the skeleton and model-view matrix.
 */
class ShadowWrites {
  constructor() {
    this.bounds = new WeakMap();
    this.rect = new ShadowRegion();
    this.left = new ShadowRegion();
    this.right = new ShadowRegion();
    this.box = new THREE.Box3();
    this.part = new THREE.Box3();
    this.matrix = new THREE.Matrix4();
    this.bone = new THREE.Matrix4();
  }

  reset() {
    this.full = false;
    this.rect.makeEmpty();
    this.left.makeEmpty();
    this.right.makeEmpty();
  }

  // Use all vertices, including ones outside the current LOD/index range. Recompute on buffer updates.
  _bounds(geometry) {
    const { position, skinWeight, skinIndex } = geometry.attributes;
    if (!position || position.isGLBufferAttribute || skinWeight?.isGLBufferAttribute || skinIndex?.isGLBufferAttribute) return null;
    const pv = position.data?.version ?? position.version, wv = skinWeight?.data?.version ?? skinWeight?.version;
    const iv = skinIndex?.data?.version ?? skinIndex?.version;
    let b = this.bounds.get(geometry);
    if (b && b.position === position && b.pv === pv && b.skinWeight === skinWeight && b.wv === wv
      && b.skinIndex === skinIndex && b.iv === iv) return b;
    b = { position, pv, skinWeight, wv, skinIndex, iv, box: new THREE.Box3().setFromBufferAttribute(position) };
    if (skinWeight) {
      if (skinWeight.itemSize !== 4 || skinWeight.count !== position.count
        || skinIndex?.itemSize !== 4 || skinIndex.count !== position.count) return null;
      // Unweighted joints can have completely different units from the vertex skinning transforms.
      // Only expand each joint's box by vertices it can actually influence.
      const point = new THREE.Vector3();
      b.joints = [];
      b.maxWeight = 0;
      for (let i = 0; i < skinWeight.count; i++) {
        point.fromBufferAttribute(position, i);
        let sum = 0;
        for (let j = 0; j < 4; j++) {
          const weight = skinWeight.getComponent(i, j);
          if (weight === 0) continue;
          const id = skinIndex.getComponent(i, j);
          if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(id) || id < 0 || id > 65535) return null;
          (b.joints[id] ??= new THREE.Box3()).expandByPoint(point);
          sum += weight;
        }
        b.maxWeight = Math.max(b.maxWeight, sum);
      }
    }
    this.bounds.set(geometry, b);
    return b;
  }

  add(camera, geometry, material, object, visibility) {
    if (this.full) return;
    if (!object.isMesh || object.isInstancedMesh || object.customDepthMaterial
      || !material.isMeshDepthMaterial || material.displacementMap || material.wireframe
      || geometry.morphAttributes.position || !camera.isOrthographicCamera) {
      this.full = true;
      return;
    }
    const { box, part, matrix, bone } = this;
    const b = object.isBatchedMesh ? null : this._bounds(geometry);
    if (object.isBatchedMesh) {
      // Three resolves the active geometry IDs and current per-instance matrices, including LOD swaps.
      object.computeBoundingBox();
      box.copy(object.boundingBox);
    } else if (!b) { this.full = true; return; }
    else if (object.isSkinnedMesh) {
      // Linear skinning with non-negative weights is a convex combination of bone-transformed
      // positions, scaled by the sum of the weights. Include zero and the maximum sum, so this
      // also covers quantized weights and poses outside the bind-pose bounding sphere.
      const { bones, boneMatrices } = object.skeleton;
      if (!b.joints?.length || !boneMatrices || b.joints.length > bones.length) { this.full = true; return; }
      box.makeEmpty();
      for (let i = 0; i < b.joints.length; i++) {
        if (!b.joints[i]) continue;
        bone.fromArray(boneMatrices, i * 16);
        matrix.multiplyMatrices(object.bindMatrixInverse, bone).multiply(object.bindMatrix);
        const joint = b.joints[i], e = matrix.elements;
        // Each affine coordinate has one extremal corner in each direction.
        // Preserve the arithmetic order and homogeneous divide in Vector3.applyMatrix4.
        if (e[3] === 0 && e[7] === 0 && e[11] === 0 && e[15] > 0 && !joint.isEmpty()) {
          const lo = joint.min, hi = joint.max, w = 1 / e[15];
          part.min.set(cornerAxis(lo, hi, e, 0, w), cornerAxis(lo, hi, e, 1, w), cornerAxis(lo, hi, e, 2, w));
          part.max.set(cornerAxis(hi, lo, e, 0, w), cornerAxis(hi, lo, e, 1, w), cornerAxis(hi, lo, e, 2, w));
        } else part.copy(joint).applyMatrix4(matrix);
        box.union(part);
      }
      box.min.multiplyScalar(b.maxWeight).min(_zero);
      box.max.multiplyScalar(b.maxWeight).max(_zero);
    } else box.copy(b.box);

    matrix.multiplyMatrices(camera.projectionMatrix, object.modelViewMatrix);
    box.applyMatrix4(matrix);
    if (!Number.isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z)) this.full = true;
    else {
      if (visibility && !visibility.visible(box, geometry.name === 'actorShadow')) return false;
      this.rect.union(box);
      // Group by light-space center. Keep a caster spanning the middle
      // whole, even if that makes the two regions overlap.
      (box.min.x + box.max.x < 0 ? this.left : this.right).union(box);
    }
  }
}
const _zero = new THREE.Vector3();

/**
 * Static/dynamic sun-shadow split (docs/PERF.md). Bake STATIC_SHADOW_LAYER once and keep a private
 * copy. In three r186 the single-viewport PCF sun uses only its depth attachment. At the start of
 * the next shadow pass, replace its clear with a depth restore over the previous dynamic writes.
 * Redraw dynamic casters that can affect this view. Unknown types always
 * draw and require a full depth restore.
 */
export class StaticShadowCache {
  /** Install before Lod.installShadowProxyLayer so the proxy layer is enabled outside this wrapper. */
  constructor(renderer, scene, light = null) {
    this.r = renderer;
    this.scene = scene;
    this.light = light;
    this.enabled = true;
    this.dirty = true;
    this.rt = null;
    this.bakes = 0;
    this.restoredPixels = 0;
    this.writes = new ShadowWrites();
    this.visibility = new ShadowVisibility();
    this.cover = new ShadowCover();
    this.occlusion = true;
    this.cull = true;
    this._sun = new THREE.Matrix4();
    this._target = new THREE.Matrix4();
    this._projection = new THREE.Matrix4();
    this._up = new THREE.Vector3();
    this._install();
  }

  invalidate() { this.dirty = true; }

  _fb(rt) { return this.r.properties.get(rt).__webglFramebuffer; }

  _ensureRT() {
    const map = this.light.shadow.map;
    if (!map?.depthTexture) return false;
    if (!this.rt || this.rt.width !== map.width || this.rt.height !== map.height) {
      this.rt?.dispose();
      // Three requires a color attachment. R8 instead of RGBA8 saves 48 MiB at 4096².
      this.rt = new THREE.WebGLRenderTarget(map.width, map.height, {
        format: THREE.RedFormat, depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
      });
      this.rt.depthTexture = new THREE.DepthTexture(map.width, map.height, map.depthTexture.type);
      this.rt.depthTexture.format = map.depthTexture.format;
    }
    this.r.initRenderTarget(this.rt);
    return !!this._fb(this.rt);
  }

  /** The sun map is bound on entry and must remain bound in both GL and three's state cache. */
  _blit(toCache) {
    const gl = this.r.getContext(), map = this.light.shadow.map;
    const a = this._fb(map), b = this._fb(this.rt);
    if (!a || !b) return false;
    const w = map.width, h = map.height;
    const { rect, left, right, full } = this.writes;
    const partial = !toCache && !full;
    let pixels = partial ? rect.pixels(w, h) : w * h;
    if (!pixels) return true;
    // Keep a single blit for small restores and crowded scenes. A second
    // blit must avoid at least one megapixel and halve the transfer.
    let split = false;
    if (partial && pixels >= 1024 * 1024) {
      const pair = left.pixels(w, h) + right.pixels(w, h);
      if (pair * 2 <= pixels && pixels - pair >= 1024 * 1024) {
        pixels = pair;
        split = true;
      }
    }
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    if (scissor) gl.disable(gl.SCISSOR_TEST);
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, toCache ? a : b);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, toCache ? b : a);
      if (split) {
        left.copyDepth(gl);
        right.copyDepth(gl);
      } else if (partial) rect.copyDepth(gl);
      else gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      if (!toCache) this.restoredPixels = pixels;
      return true;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, a);
      if (scissor) gl.enable(gl.SCISSOR_TEST);
    }
  }

  _bake() {
    if (!this._ensureRT()) return;
    const r = this.r, light = this.light, { map, camera } = light.shadow;
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    try {
      r.setRenderTarget(map);
      if (!this._blit(true)) return;
      this._mapFB = this._fb(map);
      this._cacheFB = this._fb(this.rt);
      this._sun.copy(light.matrixWorld);
      this._target.copy(light.target.matrixWorld);
      this._projection.copy(camera.projectionMatrix);
      this._up.copy(camera.up);
      this.writes.reset(); // Freshly baked map is already complete. No copy back on this frame.
      this.cover.invalidate();
      this.dirty = false;
      this.bakes++;
    } finally {
      r.setRenderTarget(prev, face, mip);
    }
  }

  _install() {
    const sm = this.r.shadowMap, orig = sm.render, self = this;
    sm.render = function (lights, scene, camera) {
      const r = self.r, light = self.light, shadow = light?.shadow;
      const world = light && scene === self.scene && lights.includes(light);
      const viewport = world && shadow.getViewport(0);
      const mine = world && self.enabled && lights.length === 1 && light.isDirectionalLight
        && sm.type === THREE.PCFShadowMap && shadow.autoUpdate && shadow.getViewportCount() === 1
        && viewport.x === 0 && viewport.y === 0 && viewport.z === 1 && viewport.w === 1
        && shadow.getFrameExtents().x === 1 && shadow.getFrameExtents().y === 1 && !shadow.map?.samples;
      const mask = camera.layers.mask;
      if (!mine) {
        if (world) self.dirty = true; // A full render can overwrite any part of the cached map.
        camera.layers.enable(STATIC_SHADOW_LAYER);
        try { return orig.call(this, lights, scene, camera); } finally { camera.layers.mask = mask; }
      }
      if (!sm.enabled || !(sm.autoUpdate || sm.needsUpdate)) return orig.call(this, lights, scene, camera);
      const clear = r.clear, draw = r.renderBufferDirect;
      self.restoredPixels = 0;
      try {
        const { map, mapSize } = shadow;
        if (self.dirty || !self.rt || !map || self.rt.width !== map.width || self.rt.height !== map.height
          || self.rt.width !== mapSize.x || self.rt.height !== mapSize.y
          || self._mapFB !== self._fb(map) || self._cacheFB !== self._fb(self.rt)
          || !self._sun.equals(light.matrixWorld) || !self._target.equals(light.target.matrixWorld)
          || !self._projection.equals(shadow.camera.projectionMatrix) || !self._up.equals(shadow.camera.up)) {
          self.dirty = true;
          camera.layers.set(STATIC_SHADOW_LAYER);
          orig.call(this, lights, scene, camera);
          self._bake();
          camera.layers.mask = mask;
          sm.needsUpdate = true;
        }
        // Keep the normal static draw enabled until the exact sun clear is successfully replaced.
        // Missing FBOs or a changed three call sequence therefore use the ordinary full shadow pass.
        camera.layers.enable(STATIC_SHADOW_LAYER);
        if (self.dirty) return orig.call(this, lights, scene, camera);
        self.dirty = true;
        r.clear = function () {
          if (arguments.length === 0 && r.getRenderTarget() === shadow.map && self._mapFB === self._fb(shadow.map)
            && self._blit(false)) {
            r.clear = clear;
            r.state.buffers.depth.setMask(true);
            r.state.buffers.stencil.setMask(0xffffffff);
            camera.layers.disable(STATIC_SHADOW_LAYER);
            self.writes.reset();
            // Reflection probes and unrelated cameras require a full map.
            const active = self.cull && self.viewer === camera;
            const cover = active && self.occlusion && self.hasActors?.() ? self.cover : null;
            cover?.request(r, self.rt);
            const visibility = active ? self.visibility.begin(camera, shadow, self.scope?.(), cover) : null;
            r.renderBufferDirect = function (cam, sc, geo, mat, obj, group) {
              if (self.writes.add(cam, geo, mat, obj, visibility) === false) return;
              return draw.call(this, cam, sc, geo, mat, obj, group);
            };
            self.dirty = false;
            return;
          }
          return clear.apply(this, arguments);
        };
        return orig.call(this, lights, scene, camera);
      } catch (error) {
        self.dirty = true;
        throw error;
      } finally {
        camera.layers.mask = mask;
        r.clear = clear;
        r.renderBufferDirect = draw;
      }
    };
  }
}
