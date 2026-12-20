import * as THREE from 'three';
import { G, groups } from '../core/Physics.js';

// The usual pose cone covers ordinary views. Very wide displays can see past it.
// Use the actual projection with a half-metre edge allowance for the body.
const eyeSpace = new THREE.Vector3();
export function inPoseView(camera, position, minFacing = 0.3) {
  const p = eyeSpace.copy(position).applyMatrix4(camera.matrixWorldInverse);
  if (p.z >= 0) return false;
  if (p.z * p.z >= minFacing * minFacing * p.lengthSq()) return true;
  const m = camera.projectionMatrix.elements;
  return Math.abs(p.x) * m[0] <= 0.5 - p.z && (Math.abs(p.y) - 2) * m[5] <= -p.z;
}

// Side offset, fraction of head height and extra height. Keep the head first
// so a clear sample can end the test without preparing any other points.
const SAMPLES = [[0, 1, 0.12], [0, 0.78, 0], [1, 0.72, 0], [-1, 0.72, 0], [0, 0.5, 0], [0, 0.22, 0]];

/**
 * Conservative occlusion culling for bots (perf, docs/PERF.md). A bot's ~15 draw calls are skipped when the
 * level geometry fully hides it from the camera. Up to 6 rays per test go from the eye to sample points on the body
 * (head, chest left/centre/right, hips, knees). They only count hits on *thick* static boxes (min half-extent ≥ 8 cm:
 * walls, containers, crates), so fences, glass, grates and shards never occlude. The bot is hidden only if every ray
 * is blocked for 2 consecutive tests, and shown again as soon as any ray is clear. Its merged shadow proxy keeps
 * casting while it is hidden, so shadows around corners still read.
 */
export class BotOcclusion {
  constructor(game) {
    this.game = game;
    this.enabled = true;
    this._occ = new Map(); // collider handle -> is occluder
    this._ray = null;
    this._filter = c => this._isOccluder(c);
    this._blocker = null;
    this._o = new THREE.Vector3(); this._d = new THREE.Vector3(); this._p = new THREE.Vector3(); this._r = new THREE.Vector3();
    this.hiddenCount = 0;
  }

  _isOccluder(c) {
    let v = this._occ.get(c.handle);
    if (v === undefined) {
      const h = c.shapeType() === 1 ? c.halfExtents() : null; // Cuboid
      v = !!h && Math.min(h.x, h.y, h.z) >= 0.08 && c.parent()?.isFixed?.() !== false;
      this._occ.set(c.handle, v);
    }
    return v;
  }

  _blocked(eye, p) {
    const ph = this.game.physics;
    const d = this._d.subVectors(p, eye);
    const len = d.length();
    if (len < 1.5) return false;
    d.divideScalar(len);
    if (!this._ray) this._ray = new ph.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this._ray.origin = eye;
    this._ray.dir = d;
    const limit = Math.fround(len - 0.35);
    // Adjacent samples often cross the same static box. Retest it directly.
    // Rapier's collider test includes the exact endpoint. Leave ties to the world query.
    if (this._blocker) {
      const t = this._blocker.castRay(this._ray, limit, true);
      if (t >= 0 && t < limit) return true;
    }
    const hit = ph.world.castRay(this._ray, limit, true, undefined, groups(0xffff, G.WORLD), undefined, undefined, this._filter);
    this._blocker = hit?.collider;
    return !!hit;
  }

  _setHidden(bot, hide) {
    const model = bot.model;
    if (hide === !!model._occHidden) {
      // The camera can turn onto a low-rate pose without crossing a wall.
      if (!hide && model._hidden && bot.alive && model.root.visible &&
          inPoseView(this.game.renderer.camera, bot.position)) model.updatePose(bot);
      return;
    }
    if (hide) {
      const list = [];
      model.root.traverse((o) => {
        if (!o.isMesh || !o.visible || o.layers.mask !== 1) return;
        // A single-part weapon carries its caster as a child. Suppress
        // the color draw without stopping traversal of the shadow layer.
        if (o.children.some(child => child.name === 'shadowProxy')) o.layers.disable(0);
        else o.visible = false;
        list.push(o);
      });
      model._occHidden = list;
    } else {
      for (const o of model._occHidden) {
        if (o.layers.mask === 0) o.layers.enable(0);
        else o.visible = true;
      }
      model._occHidden = null;
      // The simulation ran with the previous camera. Resolve a newly visible bot's pose now,
      // consuming only unsampled animation time, so its first visible frame includes IK.
      if (bot.alive && model._hidden) model.updatePose(bot);
    }
  }

  update() {
    const g = this.game, cam = g.renderer.camera;
    let hidden = 0;
    const eye = this._o.setFromMatrixPosition(cam.matrixWorld);
    // Amortised: visible bots are re-tested every 2nd frame (alternating halves; hiding late is harmless), hidden
    // bots every frame (so a bot coming round a corner is never drawn late).
    this._tick = (this._tick || 0) + 1;
    for (let i = 0; i < g.bots.length; i++) {
      const b = g.bots[i], m = b?.model;
      if (!m?.root) continue;
      if (!this.enabled || !b.alive || !m.root.visible) { this._setHidden(b, false); m._occFrames = 0; continue; }
      if (((i + this._tick) & 1) && !m._occHidden && m._occFrames !== undefined) {
        if (m._hidden) this._setHidden(b, false);
        continue;
      }
      // Right vector perpendicular to the view ray, for the shoulder samples.
      const base = b.position, top = b.head.y - base.y;
      const r = this._r.subVectors(base, eye).setY(0);
      if (r.lengthSq() < 1e-6) r.set(1, 0, 0); else r.normalize();
      r.set(-r.z, 0, r.x).multiplyScalar(0.38);
      let allBlocked = true;
      this._blocker = null;
      for (let j = 0; j < SAMPLES.length; j++) {
        const sample = SAMPLES[j], s = sample[0], y = top * sample[1] + sample[2];
        const p = this._p.set(base.x + r.x * s, base.y + y, base.z + r.z * s);
        if (!this._blocked(eye, p)) { allBlocked = false; break; }
      }
      m._occFrames = allBlocked ? (m._occFrames || 0) + 1 : 0;
      this._setHidden(b, m._occFrames >= 2);
      if (m._occHidden) hidden++;
    }
    this.hiddenCount = hidden;
  }
}
