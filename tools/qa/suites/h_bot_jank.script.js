// (h) Bot animation jank metrics — logic only. Runs a live TDM for SIM seconds at 60 Hz with every bot forced to
// full-rate animation (LOD off) and measures, per bot: planted-foot slide, action-weight pops, chest-vs-hips
// twist, barrel-vs-aim error when firing, hands-apart (T-pose / gun not in hands), floating / sinking feet,
// bot-bot and bot-wall interpenetration, lingering corpses. Thresholds in TH; result.fails lists violations.
(() => {
  const g = window.__game, Q = window.__qa, out = { fails: [], warn: [] };
  const SIM = window.__jankSeconds || 75, dt = 1 / 60; // 60 Hz: toe |vy| test is noisy at 30 Hz
  const TH = { stanceSlideP95: 0.03, stanceSlideWarn: 0.02, supportP95: 0.05, yawRateP99: 540, moveAimP95: 2, deathGroundLo: 0.6, deathGroundHi: 1.3, deathDisp: 0.3, deathJitter: 0.01, slideP95: 0.35, slideWarn: 0.2, ratioLo: 0.8, ratioHi: 1.25, popsPerMin: 6, twistDeg: 100, aimP90Deg: 10, handsApart: 0.95, handsApartT: 0.3, floatM: 0.15, sinkM: -0.1, floatT: 0.5, botBotM: 0.45, corpseS: 30 };
  out.thresholds = TH;
  const heads = out.headPoses = { observed: 0, running: 0, inverted: 0 };
  Q.god(); Q.releaseAll();
  // Park the player out of the way (top of the guard tower) so bots fight each other.
  const park = [-48, 4.3, -40.5];
  const V = g.player.position.constructor;
  const bots = g.bots;
  const TPL = bots[0]?.model?.tpl || g.charTemplate; const tplFR = TPL?.forceFullRate; if (TPL) TPL.forceFullRate = true; out.tplSame = TPL === g.charTemplate; // every Character incl. respawn spares animates fully
  const S = bots.map(() => ({ stance: [[], []], stanceAcc: [0, 0], stanceOn: [false, false], support: [], yawRate: [], lastChestYaw: null, moveAim: [], deaths: [], dth: null, ratio: [], slide: [], pops: 0, popList: [], twistMax: 0, aimErr: [], apartT: 0, apartMax: 0, tpose: 0, floatT: 0, floatMax: 0, sinkMin: 0, floatEv: 0, inside: 0, deadT: 0, corpseMax: 0, lastToe: null, lastW: new Map(), aliveT: 0 }));
  // LOD: rely on tpl.forceFullRate (set below), which also enables runtime foot locking.
  const wp = (o, v = new V()) => o.getWorldPosition(v);
  const yawOf = (o) => { const d = new V(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new o.quaternion.constructor())); return Math.atan2(d.x, d.z); };
  const angDiff = (a, b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map((a) => new V(...a));
  out.footMetrics = {
    planted: 'Observed peak horizontal excursion (m) of a fully pinned heel or toe during continuous sole contact, body speed <2.2 m/s.',
    unlockedGrounded: 'Unvalidated low, unlocked or blending foot. Can include a roll or swing. Re-steps excluded.',
    ground: 'Sparse skinned boot vertices vs local downward ray per foot. Missing mesh or ground breaks the sample.',
    stanceSlideP95: 'Legacy ankle path length (m), slide and toe slip velocities (m/s) use rolling height heuristics.',
  };
  const probeCache = new WeakMap(), v = new V(), down = new V(0, -1, 0);
  // Sample shallow pitch, steep pitch and diagonal roll in bind space. The lowest
  // point on a rounded sole often lies between its flat bottom and outermost edge.
  const slopes = [[0, 0], [0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3]];
  for (const d of [0.2, 0.5, 1]) slopes.push([d, 0], [-d, 0], [0, d], [0, -d]);
  // Skin just these vertices at the final pose. A moving ankle alone cannot tell us if a toe is down.
  function bootProbes(m) {
    const cached = probeCache.get(m);
    if (cached && cached.low === m._geoLod?.low) return cached.boots;
    const edges = [[[], []], [[], []]];
    m.model.traverse((o) => {
      if (!o.isSkinnedMesh || o.layers.mask !== 1) return;
      const { position, skinIndex } = o.geometry.attributes;
      for (let i = 0; i < skinIndex.count; i++) {
        const name = o.skeleton.bones[skinIndex.getX(i)].name;
        if (!/Foot|Toe/.test(name)) continue;
        const toe = +/Toe/.test(name), group = edges[/Left/.test(name) ? 0 : 1][toe];
        v.fromBufferAttribute(position, i).applyMatrix4(o.bindMatrix);
        const sample = { o, i, toe };
        slopes.forEach(([x, z], j) => {
          const score = v.y + x * v.x + z * v.z;
          if (!group[j] || score < group[j].score) group[j] = { score, sample };
        });
      }
    });
    const boots = edges.map((groups) => [...new Set(groups.flat().map((edge) => edge.sample))]);
    probeCache.set(m, { low: m._geoLod?.low, boots });
    return boots;
  }
  function groundAtBoot(probes) {
    let low = Infinity, x, z, toe;
    for (const p of probes) {
      p.o.getVertexPosition(p.i, v).applyMatrix4(p.o.matrixWorld);
      if (v.y < low) { low = v.y; x = v.x; z = v.z; toe = p.toe; }
    }
    if (!Number.isFinite(low)) return null;
    const hit = g.physics.raycast(v.set(x, low + 0.35, z), down, 1.5);
    return hit ? { toe, y: hit.point.y, gap: low - hit.point.y } : null;
  }
  const xz = (p) => p ? [Q.r(p.x, 3), Q.r(p.z, 3)] : null;
  function endContact(s, k) {
    const c = s.current[k];
    if (c?.n >= 2) s[c.mode].push(c);
    s.current[k] = null;
  }
  function endLegacy(s, k) {
    if (s.stanceOn[k]) s.stance[k].push(s.stanceAcc[k]);
    s.stanceAcc[k] = 0; s.stanceOn[k] = false;
  }
  function resetContacts(s) {
    for (let k = 0; k < 2; k++) { endContact(s, k); endLegacy(s, k); }
    s.lastToe = s.lastToes = s.lastBY = s.fh = s.th = s.prevRoot = null;
    s.floatT = s.floatSign = 0;
  }
  const sceneAt = (b) => ({ t: Q.r(g.time, 3), goal: b.goal, crouch: Q.r(b.crouch ?? 0),
    root: b.position.toArray().map((n) => Q.r(n, 3)), velocity: xz(b.velocity), yaw: Q.r(b.model.bodyYaw ?? b.yaw) });
  function sampleContact(s, k, b, foot, toe, ground, speed) {
    const m = b.model;
    const f = m._fl?.[k];
    if (!ground || ground.gap > 0.02 || ground.gap < TH.sinkM || speed >= 2.2 || f?.step) {
      endContact(s, k); return;
    }
    const pinned = m._footLockOn && f?.locked && f.w >= 0.99;
    const mode = pinned ? 'planted' : 'unlockedGrounded', anchor = pinned ? f.anchor : ground.toe;
    const p = anchor ? toe : foot; // final rendered position, never the requested IK target
    let c = s.current[k];
    if (!c || c.mode !== mode || c.anchor !== anchor || Math.abs(c.y - ground.y) > 0.035) {
      endContact(s, k);
      c = s.current[k] = { mode, anchor, foot: k ? 'R' : 'L', start: p, t: g.time, n: 0, peak: 0 };
    }
    c.n++; c.y = ground.y;
    const d = Math.hypot(p.x - c.start.x, p.z - c.start.z);
    if (d > c.peak || c.n === 1) {
      c.peak = d;
      c.trace = { ...sceneAt(b), at: xz(p), target: xz(f?.P), locked: !!f?.locked, w: Q.r(f?.w ?? 0),
        speed: Q.r(speed), ground: Q.r(ground.y, 3), clearance: Q.r(ground.gap, 3) };
    }
  }
  for (const s of S) Object.assign(s, { current: [null, null], planted: [], unlockedGrounded: [], floatFrames: 0, floatTrace: [], missingGround: 0 });
  function recordDeath(s, respawned = false) {
    const d = s.dth;
    d.done = true;
    s.deaths.push({ head: d.head, mode: d.mode, cause: d.cause, ground: d.ground == null ? null : Q.r(d.ground, 3),
      rootSlide: Q.r(d.rootSlide, 3), requestedSlide: Q.r(d.requestedSlide, 3), slideLimit: Q.r(d.slideLimit, 3),
      disp: Q.r(d.disp || 0, 3), jitter: d.jitFrames ? Q.r(d.jit, 3) : null, jitterFrames: d.jitFrames,
      ...(respawned ? { respawnedAt: Q.r(d.t, 3) } : {}) });
  }
  let botBot = 0, botBotPairs = new Set();
  const lastHead = new Map(); const _ok = g.onActorKilled; g.onActorKilled = function (v, k, info) { lastHead.set(v, !!info?.headshot); return _ok.call(this, v, k, info); };
  const dumps = bots.map(() => []), excs = bots.map(() => []); let tick = 0;
  for (const b of bots) { if (!b._qaUpd) { b._qaUpd = b.update; const i = bots.indexOf(b); b.update = function (d) { try { return b._qaUpd.call(this, d); } catch (e) { if (excs[i].length < 3) excs[i].push(String(e.stack || e).slice(0, 300)); } }; } }
  Q.sim(SIM, dt, () => {
    g.player.position.set(...park); g.player.velocity.set(0, 0, 0);
    bots.forEach((b, i) => {
      const s = S[i], m = b.model; if (!m?.bones?.lToe) { resetContacts(s); return; }
      if (m !== s.lastModel) { s.lastModel = m; resetContacts(s); } // models swap on respawn (corpse hand-off)
      if (m._lodAcc > 0) s.staleF = (s.staleF || 0) + 1; // pose not refreshed this frame (LOD)
      if (!b.alive) {
        // Death: time for the hips to reach the ground, hips displacement, settle jitter 3-4 s after death.
        if (m.bones?.hips && m.root.visible) {
          m.root.updateMatrixWorld(true); const hp = wp(m.bones.hips);
          if (!s.dth) {
            const cause = m.lastHit?.type ?? (m.lastHit?.weapon ? 'projectile' : null);
            s.dth = { head: lastHead.get(b) || false, cause, frames: 0, p0: hp.clone(), ground: null,
              last: hp.clone(), jit: 0, jitFrames: 0, y0: b.position.y };
          }
          const d = s.dth; d.t = ++d.frames * dt; d.mode ??= m.dying?.mode;
          if (m.dying) {
            d.rootSlide = m.dying.slid;
            d.requestedSlide = m.dying.slide;
            d.slideLimit = m.dying.maxSlide;
          }
          if (d.ground == null && hp.y - d.y0 < 0.32) d.ground = d.t;
          if (d.t > 3 && d.t <= 4) { d.jit = Math.max(d.jit, hp.distanceTo(d.last) / dt); d.jitFrames++; }
          if (d.t <= 3) d.disp = Math.hypot(hp.x - d.p0.x, hp.z - d.p0.z);
          d.last.copy(hp);
          // Respawn is at 4 s. Never wait for an extra dead frame to save the 3–4 s interval.
          if (d.t >= 4 && !d.done) recordDeath(s);
        }
        s.deadT += dt; if (m.root.visible) s.corpseMax = Math.max(s.corpseMax, s.deadT); resetContacts(s); s.apartT = 0; return;
      }
      if (s.dth && !s.dth.done && s.dth.t > 1.5) recordDeath(s, true);
      if (s.dth || s.aliveT === 0) s.spawnT = 0; s.spawnT = (s.spawnT || 0) + dt;
      s.dth = null; s.deadT = 0; s.aliveT += dt;
      if (m._hidden) { s.hiddenF = (s.hiddenF || 0) + 1; resetContacts(s); return; } // LOD-hidden: no aim/IK pass by design
      m.root.updateMatrixWorld(true);
      const B = m.bones;
      // The head's local +Y axis points toward the crown. A negative
      // vertical component caught a bad throw even with stable foot locks.
      if (B.head) {
        heads.observed++;
        if (m.runMode) heads.running++;
        if (B.head.matrixWorld.elements[5] < 0) {
          heads.inverted++;
          heads.first ??= { bot: i, time: Q.r(g.time, 3), action: m.oneShot?.name ?? b.goal };
        }
      }
      const feet = [wp(B.lFoot), wp(B.rFoot)], toesNow = [wp(B.lToe), wp(B.rToe)];
      const bodyV = Math.hypot(b.velocity.x, b.velocity.z);
      const validPose = !(m._lodAcc > 0 || b.jumpY > 0.01 || b.groundContact === false || !m.root.visible);
      if (!validPose || s.prevRoot?.distanceTo(b.position) > 0.5) resetContacts(s);
      if (validPose) {
        s.prevRoot = b.position.clone();
        const grounds = bootProbes(m).map(groundAtBoot);
        for (let k = 0; k < 2; k++) sampleContact(s, k, b, feet[k], toesNow[k], grounds[k], bodyV);
        // A step can be higher than the floor under the other boot. Count distinct sustained
        // episodes, keeping the old above-threshold frame count separately.
        if (grounds[0] && grounds[1]) {
          const low = Math.min(grounds[0].gap, grounds[1].gap);
          const sign = low > TH.floatM ? 1 : low < TH.sinkM ? -1 : 0;
          s.floatT = sign ? (sign === s.floatSign ? s.floatT + 1 : 1) : 0;
          s.floatSign = sign;
          if (s.floatT * dt > TH.floatT) {
            if ((s.floatT - 1) * dt <= TH.floatT) {
              s.floatEv++;
              if (s.floatTrace.length < 3) s.floatTrace.push({ ...sceneAt(b),
                ground: grounds.map((v) => Q.r(v.y, 3)), clearance: grounds.map((v) => Q.r(v.gap, 3)) });
            }
            s.floatFrames++;
          }
          s.floatMax = Math.max(s.floatMax, low); s.sinkMin = Math.min(s.sinkMin, low);
        } else { s.floatT = s.floatSign = 0; s.missingGround++; }
      }
      // Retain the old hips ray, rolling ankle path length and toe speeds for comparison.
      const hipsW = wp(B.hips);
      const gh = g.physics.raycast(new V(hipsW.x, b.position.y + 0.9, hipsW.z), new V(0, -1, 0), 3);
      const groundY = gh ? gh.point.y : b.position.y;
      // Bots-engineer contact definition: per foot, ankle within 3.5 cm of its own 1 s minimum height, |vy| < 0.15,
      // body speed < 2.2 m/s (the run clip has a flight phase).
      s.fh = s.fh || [[], []];
      if (s.lastToe) for (let k = 0; k < 2; k++) {
        const h = feet[k].y - groundY; s.fh[k].push(h); if (s.fh[k].length > 60) s.fh[k].shift();
        const vy = (feet[k].y - s.lastToe[k].y) / dt, floorK = Math.min(...s.fh[k]);
        const planted = bodyV < 2.2 && h < floorK + 0.035 && Math.abs(vy) < 0.15;
        const dxz = Math.hypot(feet[k].x - s.lastToe[k].x, feet[k].z - s.lastToe[k].z);
        if (planted) { s.slide.push(dxz / dt); s.stanceAcc[k] += dxz; s.stanceOn[k] = true; }
        else endLegacy(s, k);
      }
      // Tighter contact test (bots engineer): TOE within 2 cm of its 1 s minimum, |vy| < 0.1, body speed < 2.2.
      s.th = s.th || [[], []]; s.toeSlip = s.toeSlip || [];
      if (s.lastToes) for (let k = 0; k < 2; k++) {
        const h = toesNow[k].y - groundY; s.th[k].push(h); if (s.th[k].length > 60) s.th[k].shift();
        const vy = (toesNow[k].y - s.lastToes[k].y) / dt;
        if (bodyV < 2.2 && h < Math.min(...s.th[k]) + 0.02 && Math.abs(vy) < 0.1) {
          const slip = Math.hypot(toesNow[k].x - s.lastToes[k].x, toesNow[k].z - s.lastToes[k].z) / dt;
          s.toeSlip.push(slip);
          // Locomotion class for the per-class split (bots engineer request).
          const by = m.bodyYaw ?? b.yaw, sp = m.speedS ?? bodyV;
          const yr = s.lastBY == null ? 0 : angDiff(by, s.lastBY) / dt;
          let cls = 'idle';
          if (sp < 0.3) cls = yr > 1 ? 'turn' : 'idle';
          else { const vAng = Math.atan2(-b.velocity.x, -b.velocity.z); const rel = angDiff(vAng, by) * 57.3; cls = rel < 45 ? 'fwd' : rel <= 135 ? 'strafe' : 'back'; }
          (s.cls = s.cls || {}); (s.cls[cls] = s.cls[cls] || []).push(slip);
          if ((cls === 'back' || cls === 'turn') && slip > 0.5 && (s.backDump = s.backDump || []).length < 3) {
            const vAng = Math.atan2(-b.velocity.x, -b.velocity.z);
            s.backDump.push({ t: +g.time.toFixed(2), cls, slip: Q.r(slip), foot: k ? 'R' : 'L', velRel: Q.r(angDiff(vAng, by) * 57.3, 0), speedS: Q.r(sp), runMode: m.runMode, backward: m.backward, camDist: Q.r(b.position.distanceTo(g.renderer.camera.position), 1), fl: (m._fl || []).map((f) => ({ locked: f?.locked, w: Q.r(f?.w ?? 0), anchor: f?.anchor ?? null, target: xz(f?.P), step: !!f?.step })) });
          }
        }
      }
      if (validPose) { s.lastToes = toesNow; s.lastBY = m.bodyYaw ?? b.yaw; s.lastToe = feet; }
      // Action weight pops.
      for (const a of m.mixer._actions) {
        if (a === m.hitAction || a === m.deathAction || a === m.toppleLoAction || a === m.toppleUpAction) continue;
        const w = a.getEffectiveWeight(), w0 = s.lastW.get(a);
        if (w0 !== undefined && Math.abs(w - w0) > 0.35 && s.spawnT > 0.5) { s.pops++; if (s.popList.length < 5) s.popList.push((a.getClip()?.name || '?') + ' ' + w0.toFixed(2) + '->' + w.toFixed(2)); }
        s.lastW.set(a, w);
      }
      // Chest vs hips twist.
      s.twistMax = Math.max(s.twistMax, Math.abs(m.twist ?? 0) * 57.3);
      // Gait playback ratio: ground speed / blended natural clip speed (moving only).
      if ((m.speedS ?? 0) > 0.8) { let ws = 0, ns = 0; for (const [k, gk] of Object.entries(m.tpl?.gait || {})) { const a = m.lowerActions?.[k]; if (!a) continue; const w = a.getEffectiveWeight(); ws += w; ns += w * gk.speed; } if (ws > 0.5) s.ratio.push(m.speedS / (ns / ws)); }
      // Support palm vs its grip target (outside reload / throw).
      if (m.lGripWorld && !(m.reloadW > 0.1) && !(m.oneShotW > 0) && !m.oneShot) { const gw = typeof m.lGripWorld === 'function' ? m.lGripWorld(b) : m.lGripWorld; if (gw?.isVector3) { const palm = B.lMid ? wp(B.lHand).lerp(wp(B.lMid), 0.5) : wp(B.lHand); s.support.push(palm.distanceTo(gw)); } }
      // Upper-body yaw rate.
      if (B.spine2) { const cy = yawOf(B.spine2); if (s.lastChestYaw != null) s.yawRate.push(angDiff(cy, s.lastChestYaw) * 57.3 / dt); s.lastChestYaw = cy; }
      // Muzzle steadiness while moving and aiming (engaged, not firing, not reloading).
      if (b.goal === 'engage' && (m.speedS ?? 0) > 0.5 && m.weaponObj && !(m.reloadW > 0.1) && !(m.oneShotW > 0) && (b.lastFiredTime === undefined || g.time - b.lastFiredTime > 0.15)) {
        const br = new V(0, 0, -1).applyQuaternion(m.weaponObj.getWorldQuaternion(new m.weaponObj.quaternion.constructor()));
        const am = new V(-Math.sin(b.yaw) * Math.cos(b.pitch), Math.sin(b.pitch), -Math.cos(b.yaw) * Math.cos(b.pitch));
        s.moveAim.push(Math.acos(Math.max(-1, Math.min(1, br.dot(am)))) * 57.3);
      }
      // Hands apart (T-pose / support hand off the gun).
      const apart = wp(B.lHand).distanceTo(wp(B.rHand)); s.apartMax = Math.max(s.apartMax, apart);
      if (apart > TH.handsApart && !m.dying && !m.oneShot && !(m.oneShotW > 0)) { s.apartT += dt; if (s.apartT > TH.handsApartT) s.tpose++; } else s.apartT = 0;
      // Barrel vs aim right after a shot.
      if (b.lastFiredTime !== undefined && g.time - b.lastFiredTime < dt * 1.01) {
        const mz = m.muzzleWorld?.(b);
        if (mz && m.weaponObj && !(m.oneShotW > 0) && !(m.reloadW > 0.1)) {
          const barrel = new V(0, 0, -1).applyQuaternion(m.weaponObj.getWorldQuaternion(new m.weaponObj.quaternion.constructor()));
          const aim = new V(-Math.sin(b.yaw) * Math.cos(b.pitch), Math.sin(b.pitch), -Math.cos(b.yaw) * Math.cos(b.pitch));
          s.aimErr.push(Math.acos(Math.max(-1, Math.min(1, barrel.dot(aim)))) * 57.3);
        }
      }
      // Inside static geometry (solid ray from the chest has zero length).
      const c = new V(b.position.x, b.position.y + 1.0, b.position.z);
      for (const d of DIRS) { const h = g.physics.raycast(c, d, 0.2); if (h && h.distance < 0.005) { s.inside++; break; } }
    });
    if (tick++ % 60 === 0) bots.forEach((b, i) => { const c = b.model; if (!c || dumps[i].length > 70) return; dumps[i].push({ t: +g.time.toFixed(0), same: c === b.spareModel, hasWrap: !!c.weaponObj, wrapParentIsRoot: c.weaponObj?.parent === c.root, rootInScene: !!c.root?.parent, hidden: c._hidden, osw: c.oneShotW, oneShot: c.oneShot?.name, reloadW: c.reloadW, wstate: b.weapon?.state, alive: b.alive, lodAcc: c._lodAcc, animDt: c._animDt, frame: c._frame, matrixFrame: c._matrixFrame, deadTime: c.deadTime, dying: !!c.dying, grip: !!c.lGripWorld, wrapParentType: c.weaponObj?.parent?.type, handOff: c.handOff, rootVisible: c.root?.visible }); });
    // Bot-bot interpenetration
    for (let i = 0; i < bots.length; i++) for (let j = i + 1; j < bots.length; j++) {
      const a = bots[i], b = bots[j]; if (!a.alive || !b.alive) continue;
      if (Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) < TH.botBotM && Math.abs(a.position.y - b.position.y) < 1) { botBot++; botBotPairs.add(i + '-' + j); }
    }
  });
  if (TPL) TPL.forceFullRate = tplFR;
  for (const b of bots) for (const m of [b.model, b.spareModel, b.corpse]) if (m?._qaLod) { m._lodInterval = m._qaLod; delete m._qaLod; }
  const pct = (arr, p) => { if (!arr.length) return 0; const a = arr.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
  function summarize(contacts) {
    const distances = contacts.map((c) => c.peak);
    const worst = contacts.sort((a, b) => b.peak - a.peak).slice(0, 3).map((c) => ({
      foot: c.foot, anchor: c.anchor ? 'toe' : 'heel', startT: Q.r(c.t, 3), frames: c.n,
      start: xz(c.start), peak: Q.r(c.peak, 3), ...c.trace,
    }));
    return { n: contacts.length, p95: distances.length ? Q.r(pct(distances, 0.95), 3) : null,
      overSpec: distances.filter((d) => d > TH.stanceSlideWarn).length, worst };
  }
  out.bots = S.map((s, i) => {
    resetContacts(s); // flush contacts still in progress at the end of the replay
    const stance = s.stance[0].concat(s.stance[1]);
    const byCls = {}; for (const [c, a] of Object.entries(s.cls || {})) byCls[c] = { n: a.length, p50: Q.r(pct(a, 0.5)), p90: Q.r(pct(a, 0.9)) };
    const r = { i, stalePoseFrames: s.staleF || 0, backDump: s.backDump, toeByClass: byCls, toeSlipP50: Q.r(pct(s.toeSlip || [], 0.5)), toeSlipP90: Q.r(pct(s.toeSlip || [], 0.9)), toeN: (s.toeSlip || []).length, hiddenFrames: s.hiddenF || 0, team: bots[i].team, weapon: bots[i].weapon?.id, stanceSlideP95: Q.r(pct(stance, 0.95), 3), stanceN: stance.length, supportP95: Q.r(pct(s.support, 0.95), 3), supportN: s.support.length, yawRateP99: Q.r(pct(s.yawRate, 0.99), 0), moveAimP95: Q.r(pct(s.moveAim, 0.95), 1), moveAimN: s.moveAim.length, deaths: s.deaths, ratioP5: Q.r(pct(s.ratio, 0.05)), ratioP95: Q.r(pct(s.ratio, 0.95)), ratioN: s.ratio.length, aliveS: Q.r(s.aliveT, 1), slideP95: Q.r(pct(s.slide, 0.95)), slideN: s.slide.length, popsPerMin: Q.r(s.pops / Math.max(1e-3, s.aliveT) * 60, 1), pops: s.popList, twistMax: Q.r(s.twistMax, 0), aimP90: Q.r(pct(s.aimErr, 0.9), 1), aimN: s.aimErr.length, handsApartMax: Q.r(s.apartMax), tposeEvents: s.tpose, floatMax: Q.r(s.floatMax), sinkMin: Q.r(s.sinkMin), floatEvents: s.floatEv, insideFrames: s.inside, corpseMaxS: Q.r(s.corpseMax, 1) };
    r.planted = summarize(s.planted); r.unlockedGrounded = summarize(s.unlockedGrounded);
    r.floatFrames = s.floatFrames; r.floatTrace = s.floatTrace; r.missingGroundFrames = s.missingGround;
    const F = (m) => out.fails.push(`bot${i}: ${m}`);
    if (r.toeN > 60 && r.toeSlipP90 > 0.7) F(`legacy toe slip p90 ${r.toeSlipP90} m/s > 0.7 (p50 ${r.toeSlipP50})`); else if (r.toeN > 60 && r.toeSlipP50 > 0.25) out.warn.push(`bot${i}: [unvalidated] toe slip p50 ${r.toeSlipP50}`);
    if (!r.planted.n && s.aliveT > 1) out.warn.push(`bot${i}: [unvalidated] no sustained pinned contact measured`);
    if (r.planted.n > 10 && r.planted.p95 > TH.stanceSlideP95) out.warn.push(`bot${i}: [observed] planted slide p95 ${r.planted.p95} m per contact > ${TH.stanceSlideP95} (spec ≤0.02)`); else if (r.planted.n > 10 && r.planted.p95 > TH.stanceSlideWarn) out.warn.push(`bot${i}: [observed] planted slide p95 ${r.planted.p95} m`);
    if (r.supportN > 30 && r.supportP95 > TH.supportP95) F(`support hand off grip p95 ${r.supportP95} m > ${TH.supportP95}`);
    if (r.yawRateP99 > TH.yawRateP99) F(`upper-body yaw rate p99 ${r.yawRateP99}°/s > ${TH.yawRateP99}`);
    if (r.moveAimN > 20 && r.moveAimP95 > TH.moveAimP95) F(`muzzle off aim while moving aimed p95 ${r.moveAimP95}° > ${TH.moveAimP95}`);
    for (const d of s.deaths) {
      if (d.head) continue; // headshots drop instantly by design
      if ((d.ground == null && !(d.respawnedAt < 1.5)) || d.ground < TH.deathGroundLo || d.ground > TH.deathGroundHi) F(`death: hips grounded at ${d.ground == null ? 'never (within ' + (d.respawnedAt ?? 4) + ' s)' : d.ground + ' s'} (spec 0.7-1.1)`);
      if (d.jitter != null && d.jitter > TH.deathJitter) F(`death: corpse jitter ${d.jitter} m/s at 3-4 s`);
    }
    out._deaths = (out._deaths || []).concat(s.deaths);
    if (r.ratioN > 30 && (r.ratioP5 < TH.ratioLo || r.ratioP95 > TH.ratioHi)) F(`gait playback ratio p5..p95 ${r.ratioP5}..${r.ratioP95} outside ${TH.ratioLo}..${TH.ratioHi}`);
    if (r.popsPerMin > TH.popsPerMin) F(`${r.popsPerMin} weight pops/min (${s.popList.join('; ')})`);
    if (r.twistMax > TH.twistDeg) F(`chest twist ${r.twistMax}° > ${TH.twistDeg}`);
    if (r.aimN >= 5 && r.aimP90 > TH.aimP90Deg) F(`barrel-vs-aim p90 ${r.aimP90}° over ${r.aimN} shots`);
    if (r.tposeEvents) F(`hands apart > ${TH.handsApart} m for > ${TH.handsApartT}s (${r.tposeEvents} frames; max ${r.handsApartMax} m)`);
    if (r.floatEvents) out.warn.push(`bot${i}: [unvalidated] feet floating/sinking > ${TH.floatT}s (max ${r.floatMax}, min ${r.sinkMin})`);
    if (r.insideFrames > 15) F(`chest inside static geometry for ${r.insideFrames} frames`);
    if (r.corpseMaxS > TH.corpseS) F(`corpse visible ${r.corpseMaxS}s`);
    return r;
  });
  const D = out._deaths || []; delete out._deaths;
  const dispLimit = Q.r(TH.deathDisp + 0.15, 3); // 0.30 + 0.15 rounds below 0.45 in binary
  const far = D.filter((d) => d.disp > dispLimit).length;
  out.deathSummary = { n: D.length, dispOver045: far, groundTimes: D.map((d) => d.ground),
    jitterFull: D.filter((d) => d.jitterFrames * dt >= 1).length };
  if (D.length >= 5 && far / D.length > 0.3) out.fails.push(`deaths: ${far}/${D.length} displace hips > ${dispLimit} m (spec ≤0.3; allowance 30% for backward-fall variant + shotgun/grenade knockback)`);
  if (Object.prototype.hasOwnProperty.call(g, 'onActorKilled')) delete g.onActorKilled;
  for (const b of bots) if (b._qaUpd) { b.update = b._qaUpd; delete b._qaUpd; }
  out.updateExceptions = excs.map((e, i) => e.length ? { i, e } : null).filter(Boolean);
  if (heads.inverted) out.fails.push(`Head inverted on ${heads.inverted} live poses, first on bot ${heads.first.bot} at ${heads.first.time}s`);
  out.dumps = out.bots.map((r, i) => (r.aimP90 > 8 || r.moveAimP95 > 4 || r.supportP95 > 1) ? { i, dump: dumps[i] } : null).filter(Boolean);
  const agg = {}; S.forEach((s) => { for (const [c, a] of Object.entries(s.cls || {})) (agg[c] = agg[c] || []).push(...a); });
  const tot = Object.values(agg).reduce((t, a) => t + a.length, 0) || 1;
  out.toeSlipByClass = Object.fromEntries(Object.entries(agg).map(([c, a]) => [c, { share: Q.r(a.length / tot), n: a.length, p50: Q.r(pct(a, 0.5)), p90: Q.r(pct(a, 0.9)) }]));
  out.botBotFrames = botBot; out.botBotPairs = [...botBotPairs].slice(0, 10);
  if (botBot > 30) out.fails.push(`bot-bot interpenetration ${botBot} pair-frames (${out.botBotPairs.join(',')})`);
  out.kills = g.mode.score; out.nan = Q.nanScan(); if (out.nan.length) out.fails.push('NaN ' + out.nan);
  return out;
})()
