import * as THREE from 'three';

/**
 * Point-light virtualisation (perf, docs/PERF.md). Every PointLight in the scene costs every lit fragment, even at
 * intensity 0, and changing the light count recompiles programs. Owners keep creating and animating their
 * PointLights as before (level interiors, fires, flares, muzzle-flash pool). `adopt()` moves those *logical* lights
 * to a layer no camera renders, and a fixed pool of N *physical* lights (N by quality) copies the N most relevant
 * logical lights each frame: lit, in or near the view frustum, nearest first. So the shader loop is N lights, not 12+,
 * and the count never changes. Steady lights normally fade out over ~0.12 s. Short pulses that win
 * the same ranking can take a retiring slot immediately and return it as soon as the pulse ends.
 */
export const LOGICAL_LIGHT_LAYER = 5;

/**
 * Copy a logical light into a physical slot (its position aside). A baked lamp
 * (world/LampBake.js) already lights the diffuse, so the slot carries a
 * negative cutoff and adds its specular only; the fitting's radius rides above
 * the decay for a soft highlight (Materials bakedLightsChunk, POOL_DECODE).
 */
export function copyToSlot(L, src, scale = 1) {
  L.color.copy(src.color);
  L.intensity = src.intensity * scale;
  L.distance = src.userData.baked ? -(src.distance || 1e4) : src.distance;
  // Tag permanent fixtures only. All lit materials restore the positive
  // exponent, and mapped surfaces also apply the soft lamp visibility.
  L.decay = src.decay;
  if (src.userData.baked && src.decay < 4) L.decay += 4 * Math.min(60, Math.round((src.userData.lampRadius || 0) / 0.05));
  if (src.userData.contactShadow) L.decay = -L.decay;
}

export class LightPool {
  constructor(scene, camera, n) {
    this.scene = scene;
    this.camera = camera;
    this.logical = [];
    this.slots = [];
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 1, 2);
      l.castShadow = false;
      l.name = 'lightPool' + i;
      l.userData.lightPool = true;
      l.userData.vmIgnore = true; // the viewmodel mirrors the logical lights itself
      scene.add(l);
      this.slots.push({ light: l, src: null, fade: 0 });
    }
    this.all = this.slots;
    this.active = n;
    this._frustum = new THREE.Frustum();
    this._m = new THREE.Matrix4();
    this._sph = new THREE.Sphere();
    this._p = new THREE.Vector3();
    this._lastEye = camera.position.clone();
    this.enabled = true;
  }

  /**
   * Use only the first n physical lights (graphics presets / adaptive quality / benchmark). The others are hidden,
   * so the shader light loop shrinks; this recompiles lit programs once, so call it on settings changes only.
   */
  setActive(n) {
    n = Math.max(0, Math.min(this.all.length, n | 0));
    if (n === this.active) return;
    this.active = n;
    this.all.forEach((s, i) => { s.light.visible = i < n; if (i >= n) { s.src = null; s.fading = false; s.light.intensity = 0; } });
    this.slots = this.all.slice(0, n);
  }

  /** Take over every PointLight currently in the scene (call after all content exists; again if lights are added). */
  adopt() {
    this.scene.traverse((o) => {
      if (!o.isPointLight || o.userData.lightPool || this.logical.includes(o)) return;
      o.layers.set(LOGICAL_LIGHT_LAYER);
      this.logical.push(o);
    });
  }

  _visibleChain(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }

  update(dt) {
    if (!this.enabled) return;
    // Amortised: re-select every 3rd frame; the copy/fade below runs every frame (flicker, muzzle flashes).
    this._tick = (this._tick || 0) + 1;
    // On respawn or a camera cut, retiring lamps from the previous room
    // can occupy every slot and leave the new room dark for several frames.
    // Four metres in one update is well beyond a normal movement step.
    const cut = this.camera.position.distanceToSquared(this._lastEye) > 16;
    this._lastEye.copy(this.camera.position);
    if (cut) {
      for (const s of this.slots) { s.src = null; s.fading = false; }
    }
    if (cut || this._tick % 3 === 0 || this._lightChanged()) this._select();
    this._apply(dt);
  }

  // Select on both edges of a pulse so the displaced lamp returns without a dark frame.
  _lightChanged() {
    for (const l of this.logical) {
      const on = l.intensity > 0;
      if ((on || l.userData.transient) && on !== l.userData._poolOn) return true;
    }
    return false;
  }

  _select() {
    const cam = this.camera;
    this._frustum.setFromProjectionMatrix(this._m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const cp = cam.position;
    // Score candidates: lit + influence sphere touches the (slightly inflated) frustum. Lower score = more relevant.
    const cands = [];
    for (const l of this.logical) {
      l.userData._poolOn = l.intensity > 0;
      if (!l.userData._poolOn || !this._visibleChain(l)) continue;
      const p = l.getWorldPosition(this._p);
      const range = l.distance > 0 ? l.distance : 1e4;
      this._sph.set(p, range + 2);
      if (!this._frustum.intersectsSphere(this._sph)) continue;
      const d = p.distanceTo(cp);
      if (l.distance > 0 && d > range + 40) continue; // too far to light anything we can resolve
      cands.push({ l, score: Math.max(0, d - range * 0.5) - Math.min(30, l.intensity) * 0.05, pos: p.clone() });
    }
    cands.sort((a, b) => a.score - b.score);
    const want = new Set(cands.slice(0, this.slots.length).map((c) => c.l));
    // Reserve returning lamps before assigning newcomers. A pulse already
    // supplies its own falloff and must not hold a slot for another fade.
    for (const s of this.slots) {
      s.fading = !!s.src && !want.has(s.src);
      if (s.fading && s.src.userData.transient) { s.src = null; s.fading = false; }
    }
    for (const c of cands) {
      if (!want.has(c.l)) continue;
      let s = this.slots.find((x) => x.src === c.l);
      if (!s) s = this.slots.find((x) => !x.src) || this.slots.find((x) => x.fading && x.fade <= 0.35);
      if (!s && c.l.userData.transient) s = this.slots.find(x => x.fading);
      if (!s) continue;
      s.src = c.l;
      s.fade = 1;
      s.fading = false;
      s.pos = c.pos;
    }
  }

  _apply(dt) {
    for (const s of this.slots) {
      const L = s.light;
      if (!s.src) { L.intensity = 0; continue; }
      if (s.fading) { s.fade -= dt / 0.12; if (s.fade <= 0) { s.src = null; s.fading = false; L.intensity = 0; continue; } }
      const src = s.src;
      copyToSlot(L, src, Math.max(0, Math.min(1, s.fade)));
      if (s.fading && s.pos) L.position.copy(s.pos); else src.getWorldPosition(L.position); // movers (flares) track every frame
    }
  }
}
