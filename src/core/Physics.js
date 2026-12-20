import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

// Collision groups: upper 16 bits = membership, lower 16 bits = filter.
export const G = {
  WORLD: 1 << 0,
  PLAYER: 1 << 1,
  BOT: 1 << 2,
  DEBRIS: 1 << 3,
  GLASS: 1 << 4,
};
export const groups = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);

export class Physics {
  static async create() {
    await RAPIER.init();
    return new Physics();
  }

  constructor() {
    this.R = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.accum = 0;
    this.colliderData = new Map(); // collider handle -> { material, object }
    this.dynamicLinks = []; // { body, object }
    this._sightDir = new THREE.Vector3();
    // Solid for a bullet: not a clip barrier, and not breakable glass
    // (world/GlassBreak.js traces panes itself and lets the round through).
    this._solidOnly = (handle) => { const d = this.colliderData.get(handle); return !d?.clip && !d?.glass; };
    this._ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    // Openings carved in solid boxes: broken glass set inside a façade or
    // car body collider (world/GlassBreak.js). Ray queries (shots, sight,
    // grenades, sound) pass through; the character controller does not.
    // handle -> [{ c, u, v, n, hu, hv, lo, hi }], all THREE.Vector3 / numbers.
    this.openings = new Map();
    this._initTrace();
  }

  /** Let rays through `region` of the cuboid collider `handle`. */
  addOpening(handle, region) {
    const list = this.openings.get(handle);
    if (list) list.push(region); else this.openings.set(handle, [region]);
  }

  clearOpenings() { this.openings.clear(); }

  _inOpening(list, x, y, z) { return !!this._openingAt(list, x, y, z); }

  _openingAt(list, x, y, z) {
    for (const r of list) {
      const dx = x - r.c.x, dy = y - r.c.y, dz = z - r.c.z;
      const s = dx * r.n.x + dy * r.n.y + dz * r.n.z;
      if (s < r.lo || s > r.hi) continue;
      if (Math.abs(dx * r.u.x + dy * r.u.y + dz * r.u.z) > r.hu) continue;
      if (Math.abs(dx * r.v.x + dy * r.v.y + dz * r.v.z) > r.hv) continue;
      return r;
    }
    return null;
  }

  // Distance from p (inside or on the box) along unit d to where it leaves
  // the cuboid collider, and the outward normal of that face.
  _boxExit(col, px, py, pz, d, normal) {
    const t = col.translation(), r = col.rotation(), h = col.halfExtents();
    const q = this._q ??= new THREE.Quaternion(), lp = this._lp ??= new THREE.Vector3(), ld = this._ld ??= new THREE.Vector3();
    q.set(r.x, r.y, r.z, r.w).invert();
    lp.set(px - t.x, py - t.y, pz - t.z).applyQuaternion(q);
    ld.copy(d).applyQuaternion(q);
    let best = Infinity, axis = 0;
    const he = [h.x, h.y, h.z], P = [lp.x, lp.y, lp.z], D = [ld.x, ld.y, ld.z];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(D[k]) < 1e-9) continue;
      const tk = ((D[k] > 0 ? he[k] : -he[k]) - P[k]) / D[k];
      if (tk < best) { best = tk; axis = k; }
    }
    if (normal) {
      normal.set(0, 0, 0).setComponent(axis, D[axis] > 0 ? 1 : -1);
      normal.applyQuaternion(q.invert());
    }
    return Math.max(0, best);
  }

  // First hit along the ray that is not inside an opening. `cast(o, len)`
  // returns a Rapier hit or null. Returns { t, collider, normal, backstop }
  // or null. An opening may carry the depth of the drawn room behind it
  // (stopPos / stopNeg along its normal): a ray through it ends there if
  // no collider stops it first.
  _castOpen(origin, dir, maxDist, cast) {
    const o = this._oo ??= new THREE.Vector3();
    o.copy(origin);
    let gone = 0, stopAt = Infinity, stopBy = null, stopN = null;
    for (let i = 0; i < 8; i++) {
      const lim = Math.min(maxDist, stopAt) - gone;
      const hit = lim > 0 ? cast(o, lim) : null;
      if (!hit) return stopAt < maxDist ? { t: stopAt, collider: stopBy, normal: stopN, backstop: true } : null;
      const t = hit.timeOfImpact, list = this.openings.get(hit.collider.handle);
      const px = o.x + dir.x * t, py = o.y + dir.y * t, pz = o.z + dir.z * t;
      const entry = list && this._openingAt(list, px, py, pz);
      if (!entry) return { t: gone + t, collider: hit.collider, normal: hit.normal };
      // In through the opening; out through the far face of the box.
      const n = new THREE.Vector3();
      const exit = this._boxExit(hit.collider, px, py, pz, dir, n);
      // A shallow shop interior can be drawn inside a much deeper solid
      // building. Account for the wall seen through the near opening
      // before testing the box exit, even if the ray ends inside the box.
      const dot = dir.x * entry.n.x + dir.y * entry.n.y + dir.z * entry.n.z;
      const depth = dot > 0 ? entry.stopPos : entry.stopNeg;
      if (Number.isFinite(depth) && Math.abs(dot) > 1e-3) {
        const along = (px-entry.c.x)*entry.n.x + (py-entry.c.y)*entry.n.y + (pz-entry.c.z)*entry.n.z;
        const wall = ((dot > 0 ? depth : -depth) - along) / dot;
        if (wall >= 0 && wall < exit && gone+t+wall < Math.min(maxDist,stopAt)) {
          n.copy(entry.n).multiplyScalar(dot > 0 ? -1 : 1);
          return { t: gone+t+wall, collider: hit.collider, normal: n, backstop: true };
        }
      }
      const ex = px + dir.x * exit, ey = py + dir.y * exit, ez = pz + dir.z * exit;
      if (gone + t + exit >= Math.min(maxDist, stopAt)) return stopAt < maxDist ? { t: stopAt, collider: stopBy, normal: stopN, backstop: true } : null;
      const r = this._openingAt(list, ex, ey, ez);
      if (!r) return { t: gone + t + exit, collider: hit.collider, normal: n.negate() };
      const dn = dir.x * r.n.x + dir.y * r.n.y + dir.z * r.n.z;
      const stop = dn > 0 ? r.stopPos : r.stopNeg;
      if (stop !== undefined && stop < Infinity && Math.abs(dn) > 1e-3) {
        const sE = (ex - r.c.x) * r.n.x + (ey - r.c.y) * r.n.y + (ez - r.c.z) * r.n.z;
        const ts = gone + t + exit + Math.max(0, ((dn > 0 ? stop : -stop) - sE) / dn);
        if (ts < stopAt) { stopAt = ts; stopBy = hit.collider; stopN = new THREE.Vector3().copy(r.n).multiplyScalar(dn > 0 ? -1 : 1); }
      }
      gone += t + exit + 1e-3;
      o.set(ex + dir.x * 1e-3, ey + dir.y * 1e-3, ez + dir.z * 1e-3);
    }
    return null;
  }

  // ---------------------------------------------------------------- hang forensics
  // Cheap ring buffer of the last TRACE_LEN physics frames (window.__physTrace). The QA runner reads it under
  // CDP Debugger.pause when a page hangs, so it must stay plain data and be complete *before* world.step().
  _initTrace() {
    this.traceFrame = 0;
    this._trace = [];
    this._cur = this._newTraceFrame();
    this.nColliders = 0; this.nBodies = 0;
    this.nSimBodies = 0; // non-fixed rigid bodies: while 0 there is nothing for world.step() to simulate
    this._dirty = false; // colliders/bodies added or removed since the last world.step()
    this.stepsTotal = 0; this.lateCreates = []; // colliders created after the first world.step()
    const w = this.world, self = this;
    const cc = w.createCollider.bind(w), rc = w.removeCollider.bind(w);
    const cb = w.createRigidBody.bind(w), rb = w.removeRigidBody.bind(w);
    w.createCollider = (desc, parent) => {
      self._validateDesc(desc, parent);
      const c = cc(desc, parent);
      self.nColliders++;
      self._dirty = true;
      if (self.stepsTotal > 0 && self.lateCreates.length < 64) self.lateCreates.push([self.traceFrame, c.handle, desc.shape?.type]);
      if (self._cur.ev.length < 16) self._cur.ev.push(['+c', c.handle, desc.shape?.type, parent ? parent.handle : -1]);
      return c;
    };
    w.removeCollider = (c, wake) => {
      self.nColliders--;
      self._dirty = true;
      if (self._cur.ev.length < 16) self._cur.ev.push(['-c', c.handle]);
      return rc(c, wake);
    };
    w.createRigidBody = (desc) => {
      const bad = Physics._badPose(desc.translation, desc.rotation);
      if (bad) throw new Error(`Physics: refusing rigid body with ${bad}`);
      const b = cb(desc);
      self.nBodies++;
      self._dirty = true;
      if (desc.status !== self.R.RigidBodyType.Fixed) self.nSimBodies++;
      if (self._cur.ev.length < 16) self._cur.ev.push(['+b', b.handle, desc.status]);
      return b;
    };
    w.removeRigidBody = (b) => {
      self.nBodies--;
      self._dirty = true;
      if (!b.isFixed()) self.nSimBodies--;
      if (self._cur.ev.length < 16) self._cur.ev.push(['-b', b.handle]);
      return rb(b);
    };
    if (typeof window !== 'undefined') {
      window.__physTrace = this._trace;
      window.__physRepro = () => this.reproBundle();
      window.__physInfo = () => ({ frame: this.traceFrame, steps: this.stepsTotal, lateCreates: this.lateCreates, colliders: this.nColliders, bodies: this.nBodies, accum: this.accum, cur: this._cur });
    }
  }

  _reproOn() {
    return typeof window !== 'undefined' && (window.__qaFixedDt !== undefined || window.__physRecord === true);
  }

  /** Replay bundle for the last ~120-240 physics frames: { checkpoints: [{ frame, snap (base64), log }] }. */
  reproBundle() {
    const enc = (u8) => { let b = ''; for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(b); };
    const cks = [this._ckAll, this._ckPrev, this._ck].filter(Boolean).map((c) => ({ frame: c.frame, all: c === this._ckAll, snap: enc(c.snap), log: c.log }));
    return { timestep: this.world.timestep, frame: this.traceFrame, checkpoints: cks };
  }

  // ---------------------------------------------------------------- input validation (defensive layer)
  // Every collider/body goes through these checks, so no non-finite or absurd geometry can reach Rapier: a
  // non-finite value makes Rapier panic (wasm trap; the world is then unusable) and absurd magnitudes break the
  // broad phase's float math.
  static LIMIT = 1e4;

  static _badVec(v, lim = Physics.LIMIT) {
    return !v || !(Math.abs(v.x) < lim && Math.abs(v.y) < lim && Math.abs(v.z) < lim);
  }

  static _badPose(t, r) {
    if (t && Physics._badVec(t)) return `translation ${JSON.stringify(t)}`;
    if (r && !(Number.isFinite(r.x) && Number.isFinite(r.y) && Number.isFinite(r.z) && Number.isFinite(r.w) &&
      Math.abs(Math.hypot(r.x, r.y, r.z, r.w) - 1) < 1e-3)) return `rotation ${JSON.stringify(r)}`;
    return null;
  }

  _validateDesc(desc, parent) {
    const R = this.R, sh = desc.shape, T = R.ShapeType;
    let bad = Physics._badPose(desc.translation, desc.rotation);
    if (!bad && sh) {
      if (sh.type === T.Cuboid) {
        const h = sh.halfExtents;
        if (Physics._badVec(h)) bad = `cuboid half-extents ${JSON.stringify(h)}`;
        else if (!(h.x > 0 && h.y > 0 && h.z > 0)) {
          // Zero/negative extents: clamp to a sliver (keeps the level building; reported once).
          this._warnOnce('cuboid', `Physics: non-positive cuboid half-extents ${JSON.stringify(h)} clamped`);
          h.x = Math.max(h.x, 1e-3); h.y = Math.max(h.y, 1e-3); h.z = Math.max(h.z, 1e-3);
        }
      } else if (sh.type === T.Capsule) {
        if (!(sh.halfHeight >= 0 && sh.halfHeight < 100 && sh.radius > 0 && sh.radius < 100)) bad = `capsule ${sh.halfHeight}/${sh.radius}`;
      } else if (sh.type === T.TriMesh || sh.type === T.ConvexPolyhedron) {
        const v = sh.vertices, ix = sh.indices;
        const type = sh.type === T.TriMesh ? 'trimesh' : 'convex hull';
        for (let i = 0; i < v.length && !bad; i++) if (!(Math.abs(v[i]) < Physics.LIMIT)) bad = `${type} vertex ${i} = ${v[i]}`;
        // Rapier generates the hull's faces from the point cloud.
        if (ix) {
          for (let i = 0; i < ix.length && !bad; i++) if (!(ix[i] < v.length / 3)) bad = `${type} index ${i} = ${ix[i]}`;
          if (!bad && ix.length % 3) bad = `${type} index count ${ix.length}`;
        }
      }
    }
    if (bad) {
      console.error(`Physics: refusing collider with ${bad}`, new Error().stack);
      throw new Error(`Physics: refusing collider with ${bad}`);
    }
  }

  _warnOnce(key, msg) {
    (this._warned ||= new Set());
    if (!this._warned.has(key)) { this._warned.add(key); console.warn(msg); }
  }

  _newTraceFrame() { return { f: this.traceFrame, dt: 0, accum: 0, steps: 0, done: false, nc: 0, nb: 0, pc: null, ev: [], kcc: [] }; }

  /** Player/KCC code reports its calls here (kept to a few entries per frame). */
  traceKcc(kind, a, b, c) {
    const k = this._cur.kcc;
    if (k.length < 12) k.push([kind, a, b, c]);
  }

  step(dt) {
    const tr = this._cur;
    tr.dt = dt;
    tr.nc = this.nColliders; tr.nb = this.nBodies;
    const pc = this.playerCollider;
    if (pc) { const t = pc.translation(); tr.pc = [t.x, t.y, t.z, pc.halfHeight()]; }
    this.accum += Math.min(dt, 0.1);
    // Nothing to simulate (only fixed bodies + the KCC-driven, parentless player capsule): skip world.step(). The
    // KCC and all queries read collider poses directly and the static colliders' broad-phase leaves never move, so
    // stepping would only refresh the player capsule's own leaf, which no query uses (every query filters on
    // G.WORLD and the KCC excludes the capsule). A step costs ~0.3-0.7 ms here, almost all of it rapier.js's
    // per-step JS bookkeeping (World.mapNewSoftBodies walks every body and collider handle). One step still runs
    // after colliders/bodies are added or removed, to insert them into the broad phase.
    if (this.nSimBodies === 0) this.accum = this._dirty ? Math.max(this.accum, this.world.timestep) : 0;
    tr.accum = this.accum;
    this._trace.push(tr);
    if (this._trace.length > 120) this._trace.shift();
    const rec = this._reproOn();
    if (rec && this._ck) {
      // Exact replay log: the only world mutation between steps is the player collider's pose/height.
      let a = this.accum, n = 0;
      const maxN = this.nSimBodies === 0 ? 1 : 8;
      while (a >= this.world.timestep && n < maxN) { a -= this.world.timestep; n++; }
      if (n > 0) {
        const e = tr.pc ? [...tr.pc, n] : [null, null, null, null, n];
        this._ck.log.push(e);
        if (this._ckAll && this._ckAll.log.length < 200000) this._ckAll.log.push(e);
      }
    }
    let steps = 0;
    const maxSteps = this.nSimBodies === 0 ? 1 : 8;
    while (this.accum >= this.world.timestep && steps < maxSteps) {
      tr.steps = steps + 1; // written before the call: a hang shows which sub-step never returned
      this.world.step();
      this._dirty = false;
      this.stepsTotal++;
      this.accum -= this.world.timestep;
      steps++;
    }
    tr.done = true;
    // Checkpoint (QA only, ~1 ms): a world snapshot taken between steps, plus the log above, lets a hang be
    // replayed deterministically offline (tools/qa/phys_replay.mjs).
    if (rec && steps > 0 && (!this._ck || this.traceFrame - this._ck.frame >= 120)) {
      this._ckPrev = this._ck;
      this._ck = { frame: this.traceFrame, snap: this.world.takeSnapshot(), log: [] };
      // window.__physRecordAll: also keep one long-lived checkpoint so a whole session can be replayed offline.
      if (!this._ckAll && window.__physRecordAll) this._ckAll = { frame: this.traceFrame, snap: this._ck.snap, log: [] };
    }
    this.traceFrame++;
    this._cur = this._newTraceFrame();
    for (const l of this.dynamicLinks) {
      const p = l.body.translation();
      const q = l.body.rotation();
      l.object.position.set(p.x, p.y, p.z);
      l.object.quaternion.set(q.x, q.y, q.z, q.w);
    }
  }

  tag(collider, data) {
    this.colliderData.set(collider.handle, data);
    return collider;
  }

  dataOf(collider) { return this.colliderData.get(collider.handle); }

  addStaticBox(center, half, quat, data = {}, group = G.WORLD) {
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z)
        .setRotation(quat ? { x: quat.x, y: quat.y, z: quat.z, w: quat.w } : { x: 0, y: 0, z: 0, w: 1 }),
    );
    const c = this.world.createCollider(
      this.R.ColliderDesc.cuboid(half.x, half.y, half.z).setCollisionGroups(groups(group, 0xffff)),
      body,
    );
    return this.tag(c, data);
  }

  // Static collider that exactly matches a mesh's oriented bounding box.
  addMeshBox(mesh, data = {}) {
    mesh.updateWorldMatrix(true, false);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
    mesh.matrixWorld.decompose(pos, quat, scl);
    const localCenter = bb.getCenter(new THREE.Vector3());
    const size = bb.getSize(new THREE.Vector3()).multiply(scl).multiplyScalar(0.5);
    const center = localCenter.multiply(scl).applyQuaternion(quat).add(pos);
    return this.addStaticBox(center, size, quat, data);
  }

  addTrimesh(mesh, data = {}, { convex = false } = {}) {
    mesh.updateWorldMatrix(true, false);
    const g = mesh.geometry;
    const posAttr = g.attributes.position;
    const verts = new Float32Array(posAttr.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      verts[i * 3] = v.x; verts[i * 3 + 1] = v.y; verts[i * 3 + 2] = v.z;
    }
    let shape;
    if (convex) {
      // Only for closed, convex geometry. A hull would fill openings
      // between rails or across a recess in a larger triangle batch.
      shape = this.R.ColliderDesc.convexHull(verts);
      if (!shape) throw new Error('Cannot build a solid hull from the mesh');
    } else {
      let idx;
      if (g.index) idx = new Uint32Array(g.index.array);
      else { idx = new Uint32Array(posAttr.count); for (let i = 0; i < idx.length; i++) idx[i] = i; }
      shape = this.R.ColliderDesc.trimesh(verts, idx);
    }
    const body = this.world.createRigidBody(this.R.RigidBodyDesc.fixed());
    const c = this.world.createCollider(shape.setCollisionGroups(groups(G.WORLD, 0xffff)), body);
    return this.tag(c, data);
  }

  addDynamicBox(object, half, mass = 1, velocity, angVel, group = G.DEBRIS) {
    const body = this.world.createRigidBody(
      this.R.RigidBodyDesc.dynamic()
        .setTranslation(object.position.x, object.position.y, object.position.z)
        .setRotation(object.quaternion)
        .setLinearDamping(0.1).setAngularDamping(0.4)
        .setCcdEnabled(true),
    );
    if (velocity) body.setLinvel(velocity, true);
    if (angVel) body.setAngvel(angVel, true);
    this.world.createCollider(
      this.R.ColliderDesc.cuboid(half.x, half.y, half.z).setMass(mass).setRestitution(0.35).setFriction(0.8)
        .setCollisionGroups(groups(group, G.WORLD | G.DEBRIS)),
      body,
    );
    const link = { body, object };
    this.dynamicLinks.push(link);
    return link;
  }

  removeDynamic(link) {
    const i = this.dynamicLinks.indexOf(link);
    if (i >= 0) this.dynamicLinks.splice(i, 1);
    this.world.removeRigidBody(link.body);
  }

  /**
   * Raycast against world geometry. Returns { point, normal, distance, collider, data } or null.
   * mask selects which membership groups are hit.
   */
  raycast(origin, dir, maxDist, mask = G.WORLD, exclude, skipClips = false) {
    this._ray.origin = origin;
    this._ray.dir = dir;
    // Apply mask and exclusion in Rapier. Only a shot that ignores clip
    // barriers pays for the JS predicate, and it skips every clip at once,
    // so overlapping clips cannot hide the solid surface behind them.
    const w = this.world;
    const cast = (o, len) => {
      this._ray.origin = o;
      let hit = w.broadPhase.castRayAndGetNormal(w.narrowPhase, w.bodies, w.colliders,
        this._ray, len, true, undefined, groups(0xffff, mask), exclude?.handle, undefined,
        skipClips ? this._solidOnly : undefined);
      // The practice carriers translate between physics steps. Rapier's
      // tree still covers their last bounds. Narrow-phase queries see the
      // current pose, including when the whole simulation is otherwise idle.
      if (this.translatingWorld && (mask & G.WORLD)) {
        for (const c of this.translatingWorld) {
          if (!c.isEnabled() || c.handle === exclude?.handle || (skipClips && !this._solidOnly(c.handle))) continue;
          const filter = c.collisionGroups();
          if (!(filter & 0xffff) || !((filter >>> 16) & mask)) continue;
          const other = c.castRayAndGetNormal(this._ray, hit?.timeOfImpact ?? len, true);
          if (other && (!hit || other.timeOfImpact < hit.timeOfImpact)) {
            hit = { collider: c, timeOfImpact: other.timeOfImpact, normal: other.normal };
          }
        }
      }
      return hit;
    };
    const hit = this.openings.size ? this._castOpen(origin, dir, maxDist, cast) : cast(origin, maxDist);
    if (!hit) return null;
    const t = hit.t ?? hit.timeOfImpact;
    return {
      point: new THREE.Vector3(origin.x + dir.x * t, origin.y + dir.y * t, origin.z + dir.z * t),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
      distance: t,
      collider: hit.collider,
      // A drawn back wall with no collider of its own: it stops a round.
      data: hit.backstop ? { ...this.dataOf(hit.collider), surface: 'concrete', backstop: true } : this.dataOf(hit.collider) || {},
    };
  }

  // Visibility only needs the first blocking hit. Avoid computing normals,
  // world-space hit points and surface metadata for this frequent query.
  lineOfSight(a, b) {
    const d = this._sightDir.subVectors(b, a);
    const len = d.length();
    if (len < 1e-4) return true;
    d.divideScalar(len);
    if (this.translatingWorld) return len <= .05 || !this.raycast(a, d, len - .05);
    this._ray.origin = a;
    this._ray.dir = d;
    // Bypass the World wrapper's per-call collider filter when only the
    // collision mask matters. BroadPhase accepts a missing predicate.
    const w = this.world;
    if (this.openings.size) {
      return !this._castOpen(a, d, len - 0.05, (o, l) => {
        this._ray.origin = o;
        return w.broadPhase.castRay(w.narrowPhase, w.bodies, w.colliders, this._ray, l, true, undefined, groups(0xffff, G.WORLD));
      });
    }
    return !w.broadPhase.castRay(w.narrowPhase, w.bodies, w.colliders, this._ray,
      len - 0.05, true, undefined, groups(0xffff, G.WORLD));
  }
}
