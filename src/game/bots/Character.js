import * as THREE from 'three';
import { inPoseView } from '../../render/Occlusion.js';
import { prepareBotMaps, lockBotMaps, keepOriginalMaps } from '../../render/BotTextures.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { damp, clamp, DEG, smoothstep } from '../../core/MathUtil.js';
import { MOVE } from '../Player.js';
import { WEAPONS } from '../weapons/WeaponDefs.js';
import { alignEffectOrigin, measureEffectOrigin } from '../weapons/FPRig.js';
import { MAG_WELL, applyMagFit, followWell, wellOf } from '../weapons/MagWell.js';
import { POSES, RELOAD_PHASES } from '../weapons/GunModels.js';
import { G } from '../../core/Physics.js';
import { Ragdoll } from './Ragdoll.js';
import { WallPose } from './WallPose.js';
import { rigidLodTemplate, addMergedShadowProxy, simplifyObject, DistanceLod } from '../../render/Lod.js';

/*
 * Third-person soldier: Bamen military soldier (CC-BY 4.0) with retargeted Mixamo-named clips.
 *
 * Animation stack (per bot):
 *   lower body  idle / walk / run / sprint / crouch idle / crouch walk / jump, blended by actual ground
 *               speed. Moving clips share one distance-driven gait phase (stride lengths are measured
 *               from the clips at load), so feet never slide whatever the speed; backpedal reverses it.
 *   upper body  aim (standing / crouched) with reload + throw one-shots and an additive hit flinch.
 *   procedural  spine twist + pitch toward the aim, lean into turns, fire recoil, directional flinch,
 *               left hand IK onto the weapon's support grip, gun locked to the right palm along the aim.
 *   death       pose-driven ragdoll, independent prop drop, ground settling and a late sink.
 *   LOD         distant / off-screen bots evaluate their skeleton at a reduced rate.
 */

const DIRECTIONS = ['F', 'L', 'B', 'R'];
const UPPER = /Spine|Neck|Head|Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Pinky/;

// A smooth collision ramp can be a full riser below the rendered step.
// Check the actor's storey first so a path below a landing stays on its floor.
function footSurface(level, p) {
  if (!level?.footSurfaces) return null;
  for (const s of level.footSurfaces) {
    const x = p.x - s.x, z = p.z - s.z;
    if (Math.abs(x * s.dz - z * s.dx) > s.width / 2) continue;
    const d = x * s.dx + z * s.dz;
    if (d < -0.75 || d > s.run + 0.75) continue;
    if (Math.abs(p.y - s.y - s.rise * clamp(d / s.run, 0, 1)) < 0.42) return s;
  }
  return null;
}

function treadHeight(s, d, swing) {
  if (!s.steps) return s.y + s.rise * clamp((d + 0.03 * swing) / s.run, 0, 1);
  // Ease the boot up before its leading edge reaches the vertical face.
  const step = (d + 0.016 + 0.05 * swing) * s.steps / s.run, i = Math.floor(step);
  const up = smoothstep(clamp(1 - (i + 1 - step) / (0.05 + 0.4 * swing), 0, 1));
  return s.y + s.rise * clamp((i + 1 + up) / s.steps, 0, 1);
}

// The free ankle rolls forward as the jump clip blends in and out.
// Check the heel, ball and toe against the floor at that pitch.
function soleHeight(foot, tip) {
  const drop = tip ? foot.matrixWorld.elements[13] - tip.matrixWorld.elements[13] : 0;
  return Math.max(0.115, 0.08 + 0.55 * drop, 0.046 + drop);
}

function treadSupport(s, d, span, drop, swing) {
  const heelY = treadHeight(s, d - 0.27 * span, swing) + 0.115;
  const ballY = treadHeight(s, d + 0.55 * span, swing) + 0.08 + 0.55 * drop;
  const toeY = treadHeight(s, d + span, swing) + 0.056 + drop;
  const edgeY = treadHeight(s, d + 1.22 * span, swing) + 0.021 + drop;
  return Math.max(heelY, toeY, ballY, edgeY);
}

// Three samples every track at any positive weight. End bot fades near
// float32 precision while leaving the action clocks running for re-entry.
const sampledWeight = (w, player) => !player && w < 1e-7 ? 0 : w;

function splitClip(clip, upper) {
  const tracks = clip.tracks.filter((t) => {
    const bone = t.name.split('.')[0];
    if (bone.includes('Hips')) return !upper; // hips belong to locomotion
    return upper ? UPPER.test(bone) : !UPPER.test(bone);
  });
  return new THREE.AnimationClip(clip.name + (upper ? '_up' : '_lo'), clip.duration, tracks);
}

// The throw contains opposing 60° head and neck keys one sample apart.
// Keep the gaze layer in control. Ease the change of direction at the
// shoulders over the neighbouring keys without changing the arm timing.
function botThrowClip(clip, aim) {
  const q = new THREE.Quaternion(), neighbour = q.clone();
  const tracks = clip.tracks.map(t => {
    if (/Neck|Head/.test(t.name)) return aim.tracks.find(a => a.name === t.name) || t;
    if (!/Spine.*\.quaternion$/.test(t.name)) return t;
    const eased = t.clone();
    for (let i = 0; i < t.times.length; i++) {
      q.fromArray(t.values, 4 * i);
      let weight = 3;
      for (let offset = -2; offset <= 2; offset++) {
        if (!offset || i + offset < 0 || i + offset >= t.times.length) continue;
        const w = 3 - Math.abs(offset);
        weight += w;
        q.slerp(neighbour.fromArray(t.values, 4 * (i + offset)), w / weight);
      }
      q.toArray(eased.values, i * 4);
    }
    return eased;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

// Both idle loops open with three unrelated leg poses. Hold their closing keys
// through that lead-in so the feet don't kick out each time the clip wraps.
// Standing toe-out per boot against the pelvis (degrees). Relaxed standing feet sit flat and turn out
// about 5–10° each (the Fick angle); the rear boot of a staggered rifle stance a little more.
const STAND_TOE_OUT = { Left: [3, 8], Right: [5, 13] };
/**
 * Plant a standing clip's boots: flatten each one's roll about its length and limit its toe-out
 * against the pelvis, key by key, keeping its pitch and the ankle where it is. The shipped idle stood
 * the rear boot 31° toes-out and rolled 20° onto its inner edge (user report: "duck feet").
 */
function standFeet(clip, scene) {
  const bn = {}; scene.traverse((o) => { if (o.isBone && !bn[boneKey(o.name)]) bn[boneKey(o.name)] = o; });
  const chain = ['Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
  if (!chain.every((k) => bn[k]) || !bn.Hips.parent) return;
  const tracks = {};
  for (const t of clip.tracks) {
    const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(t.name), k = boneKey(nodeName);
    if (chain.includes(k)) tracks[k + '.' + propertyName] = t;
  }
  const saved = chain.map((k) => [bn[k].quaternion.clone(), bn[k].position.clone()]);
  const interp = {}; for (const key in tracks) interp[key] = tracks[key].createInterpolant();
  const qf = new THREE.Quaternion(), qp = new THREE.Quaternion(), r = new THREE.Quaternion(), prev = new THREE.Quaternion();
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Xf = new THREE.Vector3(), hl = new THREE.Vector3(), l = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  for (const s of ['Left', 'Right']) {
    const ft = tracks[s + 'Foot.quaternion'], foot = bn[s + 'Foot'], [lo, hi] = STAND_TOE_OUT[s], side = s === 'Left' ? 1 : -1;
    if (!ft) continue;
    for (let i = 0; i < ft.times.length; i++) {
      for (const k of chain) {
        const q = interp[k + '.quaternion'], p = interp[k + '.position'];
        if (q) bn[k].quaternion.fromArray(q.evaluate(ft.times[i]));
        if (p) bn[k].position.fromArray(p.evaluate(ft.times[i]));
      }
      bn.Hips.updateMatrixWorld(true);
      foot.getWorldQuaternion(qf); foot.parent.getWorldQuaternion(qp);
      // Roll: turn the boot about its length until its lateral axis (Mixamo foot X) lies level.
      X.set(1, 0, 0).applyQuaternion(qf); Y.set(0, 1, 0).applyQuaternion(qf);
      Xf.set(-Y.z, 0, Y.x); // level and square to the boot's length
      if (Xf.lengthSq() < 1e-6) continue;
      Xf.normalize(); if (Xf.dot(X) < 0) Xf.negate();
      qf.premultiply(r.setFromUnitVectors(X, Xf));
      // Toe-out: the boot's heading (up × lateral) against the pelvis's (up × the left → right hip line).
      hl.setFromMatrixPosition(bn.RightUpLeg.matrixWorld).sub(l.setFromMatrixPosition(bn.LeftUpLeg.matrixWorld));
      const out = side * (Math.atan2(-Xf.x, -Xf.z) - Math.atan2(-hl.x, -hl.z));
      const a = Math.atan2(Math.sin(out), Math.cos(out)), want = clamp(a, lo * DEG, hi * DEG);
      qf.premultiply(r.setFromAxisAngle(UP, side * (want - a)));
      qf.premultiply(qp.invert());
      if (i && qf.dot(prev) < 0) qf.set(-qf.x, -qf.y, -qf.z, -qf.w);
      prev.copy(qf); qf.toArray(ft.values, i * 4);
    }
  }
  chain.forEach((k, i) => { bn[k].quaternion.copy(saved[i][0]); bn[k].position.copy(saved[i][1]); });
  scene.updateMatrixWorld(true);
}

function idleLoop(clip, scene, lift = 0, plantFeet = false) {
  const lower = splitClip(clip, false).clone();
  if (plantFeet) standFeet(lower, scene);
  for (const track of lower.tracks) {
    const { times, values } = track, size = track.getValueSize();
    for (let i = 0; i < times.length && times[i] < 3 / 30; i++) {
      values.copyWithin(i * size, values.length - size);
    }
    if (!lift || !track.name.endsWith('.position')) continue;
    const hips = scene.getObjectByName(THREE.PropertyBinding.parseTrackName(track.name).nodeName);
    if (!hips?.parent || boneKey(hips.name) !== 'Hips') continue;
    const up = new THREE.Vector3(0, lift, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(hips.parent.matrixWorld.clone().invert()));
    for (let i = 0; i < values.length; i += 3) {
      values[i] += up.x; values[i + 1] += up.y; values[i + 2] += up.z;
    }
  }
  return lower;
}

// The shipped crawl begins with a tumble and ends with both knees tucked. Build a closed
// cycle from its stable reach and knee bend, offsetting opposite limbs by half a stride.
// Resample once, leaving the original tracks and the shared prone death pose intact.
function crawlCycle(clip) {
  const steps = 32;
  const times = Float32Array.from({ length: steps + 1 }, (_, i) => i / steps);
  const tracks = clip.tracks.map((track) => {
    const leg = /Leg|Foot|Toe/.test(track.name), arm = /Arm|Hand|Shoulder/.test(track.name);
    const offset = (leg ? /Right/ : /Left/).test(track.name) ? 0.5 : 0;
    const sample = track.createInterpolant(), size = track.getValueSize();
    const values = new Float32Array(times.length * size);
    for (let i = 0; i <= steps; i++) {
      const phase = (times[i] + offset) * 2 * Math.PI;
      const flex = (1 - Math.cos(phase)) / 2;
      // Source frames at 30 Hz. Keep the torso low through both half-strides.
      const frame = leg ? 12 + flex * 20 : arm ? 12 - flex * 6.5 : 12 + Math.sin(phase) ** 2 * 6;
      values.set(sample.evaluate(frame / 30), i * size);
    }
    return new track.constructor(track.name, times, values);
  });
  return new THREE.AnimationClip('player_crawl', 1, tracks);
}

const BONES = {
  hips: 'mixamorigHips', spine: 'mixamorigSpine', spine1: 'mixamorigSpine1', spine2: 'mixamorigSpine2', neck: 'mixamorigNeck', head: 'mixamorigHead', headTop: 'mixamorigHeadTop_End',
  lSh: 'mixamorigLeftShoulder', rSh: 'mixamorigRightShoulder', lArm: 'mixamorigLeftArm', lFore: 'mixamorigLeftForeArm', lHand: 'mixamorigLeftHand', lMid: 'mixamorigLeftHandMiddle1',
  rArm: 'mixamorigRightArm', rFore: 'mixamorigRightForeArm', rHand: 'mixamorigRightHand', rMid: 'mixamorigRightHandMiddle1',
  lUp: 'mixamorigLeftUpLeg', lLeg: 'mixamorigLeftLeg', lFoot: 'mixamorigLeftFoot', lToe: 'mixamorigLeftToeBase',
  rUp: 'mixamorigRightUpLeg', rLeg: 'mixamorigRightLeg', rFoot: 'mixamorigRightFoot', rToe: 'mixamorigRightToeBase',
  lToeEnd: 'mixamorigLeftToe_End', rToeEnd: 'mixamorigRightToe_End',
};
/** Rig-independent bone key: 'mixamorig:LeftArm', 'mixamorigLeftArm', 'mixamorigLeftArm_033' → 'LeftArm'. */
const boneKey = (n) => n.replace(/^mixamorig:?/, '').replace(/_\d+$/, '');
function findBones(root) {
  const out = {};
  const byKey = new Map(Object.entries(BONES).map(([k, n]) => [boneKey(n), k]));
  root.traverse((o) => { if (o.isBone) { const k = byKey.get(boneKey(o.name)); if (k && !out[k]) out[k] = o; } });
  return out;
}

/**
 * Retarget clips between two Mixamo-convention rigs (identical bone-local axes, different proportions
 * and rest poses): local rotations transfer as-is; the hips rotation/translation are re-expressed
 * through each rig's armature transform and the translation scaled by leg length. Bone translation /
 * scale tracks are dropped so the target keeps its own proportions.
 */
/**
 * The 100STYLE cycles carry their own hips height (different capture skeleton), which on our rigs left
 * every mocap gait floating ~13 cm (crouch-walk hips even above standing). Sample each mocap clip's FK on
 * the actual rig and shift its hips track so the lowest foot/toe over the cycle sits exactly where it
 * does in the idle clip (feet planted on the ground plane).
 */
const RUN_BOB = 0.048; // target hips bob of the run cycles (m); trained runners carry ~4-5 cm
function groundMocapClips(scene, clips, refClip, spinePitch) {
  const bn = {}; scene.traverse((o) => { if (o.isBone && !bn[boneKey(o.name)]) bn[boneKey(o.name)] = o; });
  const hips = bn.Hips, feet = ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'].map((k) => bn[k]).filter(Boolean);
  const mocap = clips.filter((c) => /^mocap_/.test(c.name));
  if (!hips?.parent || !feet.length || !refClip || !mocap.length) return;
  const saved = []; scene.traverse((o) => { if (o.isBone) saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]); });
  const mixer = new THREE.AnimationMixer(scene), v = new THREE.Vector3();
  const minFoot = (clip, n) => {
    const a = mixer.clipAction(clip); a.reset().play();
    let mn = Infinity;
    for (let i = 0; i < n; i++) {
      mixer.setTime((clip.duration * i) / n); scene.updateMatrixWorld(true);
      for (const f of feet) mn = Math.min(mn, f.getWorldPosition(v).y);
    }
    a.stop(); mixer.uncacheAction(clip);
    return mn;
  };
  const ref = minFoot(refClip, 8);
  scene.updateMatrixWorld(true);
  const toLocal = new THREE.Matrix3().setFromMatrix4(hips.parent.matrixWorld.clone().invert());
  const top = bn.HeadTop_End || bn.Head;
  const unit = top ? 1.8 / Math.max(1e-6, top.getWorldPosition(new THREE.Vector3()).y - ref) : 1; // scene units → metres (approx.)
  const upL = new THREE.Vector3(0, 1, 0).applyMatrix3(toLocal).normalize();
  for (const clip of mocap) {
    const tr = clip.tracks.find((t) => t.name.endsWith('.position') && boneKey(THREE.PropertyBinding.parseTrackName(t.name).nodeName) === 'Hips');
    if (!tr) continue;
    if (/^mocap_run/.test(clip.name)) {
      // Runs: compress the vertical hips oscillation to a ~4.8 cm bob (captured runs bounce 8-9 cm on our rigs).
      const a = mixer.clipAction(clip); a.reset().play();
      // Splitting the clip at the waist loses the runner's natural counter-rotation.
      // Bake it alongside the height samples. The source faces +Z, the game faces -Z.
      const n = 48, curve = new Float32Array(n + 1);
      let lo = Infinity, hi = -Infinity, meanPitch = 0;
      for (let i = 0; i < n; i++) {
        mixer.setTime((clip.duration * i) / n); scene.updateMatrixWorld(true);
        const e = hips.matrixWorld.elements;
        lo = Math.min(lo, e[13]); hi = Math.max(hi, e[13]);
        const pitch = Math.asin(clamp(e[9] / Math.hypot(e[8], e[9], e[10]), -1, 1));
        // Cancel most pelvic pitch and part of the forward surge (0.8 rad/m).
        curve[i] = -0.9 * pitch + 0.8 * e[14] * unit;
        meanPitch += curve[i];
      }
      // Preserve the authored average lean and interpolate continuously across foot strikes.
      for (let i = 0; i < n; i++) curve[i] -= meanPitch / n;
      curve[n] = curve[0];
      spinePitch.set(clip, curve);
      a.stop(); mixer.uncacheAction(clip);
      const bob = (hi - lo) * unit;
      if (bob > RUN_BOB) {
        const k = RUN_BOB / bob, vals = tr.values, n = vals.length / 3;
        let mean = 0;
        for (let i = 0; i < n; i++) mean += vals[i * 3] * upL.x + vals[i * 3 + 1] * upL.y + vals[i * 3 + 2] * upL.z;
        mean /= n;
        for (let i = 0; i < n; i++) {
          const d = (vals[i * 3] * upL.x + vals[i * 3 + 1] * upL.y + vals[i * 3 + 2] * upL.z - mean) * (1 - k);
          vals[i * 3] -= upL.x * d; vals[i * 3 + 1] -= upL.y * d; vals[i * 3 + 2] -= upL.z * d;
        }
      }
    }
    const dy = minFoot(clip, 48) - ref;
    if (!(Math.abs(dy) > 1e-4)) continue;
    const d = v.set(0, -dy, 0).applyMatrix3(toLocal), vals = tr.values;
    for (let i = 0; i < vals.length; i += 3) { vals[i] += d.x; vals[i + 1] += d.y; vals[i + 2] += d.z; }
  }
  mixer.stopAllAction(); mixer.uncacheRoot(scene);
  for (const [o, p, q, s] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); }
  scene.updateMatrixWorld(true);
}

function retargetClips(clips, srcScene, dstScene) {
  srcScene.updateMatrixWorld(true); dstScene.updateMatrixWorld(true);
  const S = new Map(), D = new Map();
  srcScene.traverse((o) => { if (o.isBone && !S.has(boneKey(o.name))) S.set(boneKey(o.name), o); });
  dstScene.traverse((o) => { if (o.isBone && !D.has(boneKey(o.name))) D.set(boneKey(o.name), o); });
  const sh = S.get('Hips'), dh = D.get('Hips');
  const wp = (o) => o.getWorldPosition(new THREE.Vector3());
  const legS = wp(sh).y - wp(S.get('LeftFoot')).y, legD = wp(dh).y - wp(D.get('LeftFoot')).y;
  const k = legD / legS;
  const PsQ = sh.parent.getWorldQuaternion(new THREE.Quaternion()), PdQ = dh.parent.getWorldQuaternion(new THREE.Quaternion());
  const convQ = PdQ.clone().invert().multiply(PsQ);
  const Ps = sh.parent.matrixWorld.clone(), PdInv = dh.parent.matrixWorld.clone().invert();
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  return clips.map((clip) => {
    const tracks = [];
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf('.');
      const node = t.name.slice(0, dot), prop = t.name.slice(dot + 1);
      const key = boneKey(node), d = D.get(key);
      if (!d) continue;
      if (prop === 'quaternion') {
        const vals = t.values.slice();
        if (key === 'Hips') for (let i = 0; i < vals.length; i += 4) { q.fromArray(vals, i).premultiply(convQ).toArray(vals, i); }
        tracks.push(new THREE.QuaternionKeyframeTrack(d.name + '.quaternion', t.times.slice(), vals));
      } else if (prop === 'position' && key === 'Hips') {
        const vals = t.values.slice();
        for (let i = 0; i < vals.length; i += 3) { v.fromArray(vals, i).applyMatrix4(Ps).multiplyScalar(k).applyMatrix4(PdInv).toArray(vals, i); }
        tracks.push(new THREE.VectorKeyframeTrack(d.name + '.position', t.times.slice(), vals));
      }
    }
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  });
}

/**
 * Each 100STYLE cycle is one stride of one performer: its two legs differ (the run's left hip extends
 * 11° further, its left support lasts 38% of the cycle and the right 43%) and the cycles do not share a
 * phase convention (the backpedals strike 10-15% early). Blended, these read as a limp. Do what gait
 * labs do with a single trial (and the CMU reference cycles in docs/references.md): average each leg with
 * the mirrored opposite leg half a stride later, so both sides have the same timing, reach and knee curve.
 * Sidesteps average with the mirror of the opposite sidestep. Finally shift every cycle so the left foot
 * lands at phase 0 and record the support phases (`userData.gait`) for the runtime layers.
 * All work is in the scene's world frame (travel along ±Z, lateral = X), where the mirror is x → -x.
 */
const GAIT_KEYS_PER_S = 30;
// Largest stance toe-out per boot (degrees) by gait, on the source cycle's median over support. The
// foot lock then holds each boot at its touch-down heading, which lands the planted boots at about 7°
// walking, 3–7° running and 9° in a crouched walk: adults walk at ~5–8° (foot progression angle) and
// turn in a little as they speed up; the crouch's wider base turns out a little more.
const TOE_OUT = { walk: 6, jog: 7, run: 11, run2: 8, crouch: 9 };
function symmetrizeMocap(scene, clips) {
  const bn = {}; scene.traverse((o) => { if (o.isBone && !bn[boneKey(o.name)]) bn[boneKey(o.name)] = o; });
  const LEG = ['UpLeg', 'Leg', 'Foot'];
  const chain = ['Hips', ...LEG.map((k) => 'Left' + k), ...LEG.map((k) => 'Right' + k)];
  if (!chain.every((k) => bn[k]) || !bn.Hips.parent || !bn.LeftToeBase || !bn.RightToeBase) return clips;
  scene.updateMatrixWorld(true);
  const Pw = bn.Hips.parent.matrixWorld.clone(), PwInv = Pw.clone().invert();
  const Pq = new THREE.Quaternion(); Pw.decompose(new THREE.Vector3(), Pq, new THREE.Vector3());
  const PqInv = Pq.clone().invert();
  const M = new THREE.Matrix4().makeScale(-1, 1, 1);
  const rest = {}, restM = new THREE.Matrix4();
  for (const k of chain) {
    const q = new THREE.Quaternion(); bn[k].matrixWorld.decompose(new THREE.Vector3(), q, new THREE.Vector3());
    rest[k] = q;
  }
  // Axis map between a bone's local frame and its mirror image (exact signed permutation from the rest pose).
  const axisMap = (from, to) => {
    const m = new THREE.Matrix4().makeRotationFromQuaternion(rest[from]).transpose()
      .multiply(M).multiply(restM.makeRotationFromQuaternion(rest[to]));
    const e = m.elements;
    for (let c = 0; c < 3; c++) {
      let best = 0;
      for (let r = 1; r < 3; r++) if (Math.abs(e[c * 4 + r]) > Math.abs(e[c * 4 + best])) best = r;
      for (let r = 0; r < 3; r++) e[c * 4 + r] = r === best ? Math.sign(e[c * 4 + r]) : 0;
    }
    return m;
  };
  const D = { Hips: axisMap('Hips', 'Hips') };
  for (const k of LEG) { D['Left' + k] = axisMap('Right' + k, 'Left' + k); D['Right' + k] = axisMap('Left' + k, 'Right' + k); }
  const swap = (k) => k.startsWith('Left') ? 'Right' + k.slice(4) : k.startsWith('Right') ? 'Left' + k.slice(5) : k;
  const parentOf = (k) => k === 'Hips' ? null : k.endsWith('UpLeg') ? 'Hips' : k.endsWith('Foot') ? k.slice(0, -4) + 'Leg' : k.slice(0, -3) + 'UpLeg';
  const restLocal = {};
  for (const k of chain) restLocal[k] = bn[k].quaternion.clone();
  const hipsRestPos = bn.Hips.position.clone();
  const toeLocal = { Left: new THREE.Matrix4().compose(bn.LeftToeBase.position, bn.LeftToeBase.quaternion, bn.LeftToeBase.scale), Right: new THREE.Matrix4().compose(bn.RightToeBase.position, bn.RightToeBase.quaternion, bn.RightToeBase.scale) };
  const leg = bn.Hips.getWorldPosition(new THREE.Vector3()).y - bn.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), v = new THREE.Vector3();

  // Sample a clip at N phases → world rotations + hips world position per phase.
  const samplePose = (clip, N) => {
    const find = (k, prop) => clip.tracks.find((t) => t.name.endsWith('.' + prop) && boneKey(THREE.PropertyBinding.parseTrackName(t.name).nodeName) === k);
    const tracks = {}; for (const k of chain) tracks[k] = find(k, 'quaternion');
    const posTrack = find('Hips', 'position');
    const interp = {}; for (const k of chain) if (tracks[k]) interp[k] = tracks[k].createInterpolant();
    const posI = posTrack?.createInterpolant();
    const frames = [];
    for (let i = 0; i < N; i++) {
      const t = (clip.duration * i) / N, f = { W: {}, p: new THREE.Vector3() };
      const local = (k) => interp[k] ? new THREE.Quaternion().fromArray(interp[k].evaluate(t)) : restLocal[k].clone();
      f.p.copy(posI ? v.fromArray(posI.evaluate(t)) : hipsRestPos).applyMatrix4(Pw);
      f.W.Hips = Pq.clone().multiply(local('Hips'));
      for (const s of ['Left', 'Right']) {
        let parent = f.W.Hips;
        for (const k of LEG) { parent = f.W[s + k] = parent.clone().multiply(local(s + k)); }
      }
      frames.push(f);
    }
    return { frames, posTrack, tracks };
  };
  // Forward kinematics (world) of the ankles and balls of the feet.
  const feet = (f) => {
    const hipsLocal = PqInv.clone().multiply(f.W.Hips);
    const hp = v.copy(f.p).applyMatrix4(PwInv);
    const out = {};
    for (const s of ['Left', 'Right']) {
      m1.copy(Pw).multiply(m2.compose(hp, hipsLocal, bn.Hips.scale));
      let parentQ = f.W.Hips;
      for (const k of LEG) {
        const b = bn[s + k], lq = parentQ.clone().invert().multiply(f.W[s + k]);
        m1.multiply(m2.compose(b.position, lq, b.scale));
        parentQ = f.W[s + k];
      }
      const ankle = new THREE.Vector3().setFromMatrixPosition(m1);
      const toe = new THREE.Vector3().setFromMatrixPosition(m1.multiply(toeLocal[s]));
      out[s] = { ankle, toe };
    }
    return out;
  };
  const mirrorFrame = (f, centreX) => {
    const g = { W: {}, p: f.p.clone() };
    g.p.x = 2 * centreX - g.p.x;
    for (const k of chain) {
      const src = f.W[swap(k)];
      m1.makeRotationFromQuaternion(src).premultiply(M).multiply(D[k]);
      g.W[k] = new THREE.Quaternion().setFromRotationMatrix(m1);
    }
    return g;
  };
  // Foot roll. The retarget (tools/bots_mocap/retarget.mjs) took each foot's direction from the ankle
  // and toe markers, but its roll about that direction from world up alone. When the foot points steeply
  // down in swing that reference spins, or flips as the toe passes under the heel, so the boots twisted
  // about their length and flapped sideways. Keep the measured foot direction (toe-out and pitch are data)
  // and the clip's roll while the foot is near level (flat soles in support); as it points down, take the
  // roll from the shank's knee axis instead (the ankle hinges across the shin).
  const footDir0 = {}, side0 = {};
  for (const s of ['Left', 'Right']) {
    footDir0[s] = bn[s + 'ToeBase'].getWorldPosition(new THREE.Vector3()).sub(bn[s + 'Foot'].getWorldPosition(new THREE.Vector3())).normalize();
    side0[s] = new THREE.Vector3(1, 0, 0).applyQuaternion(rest[s + 'Leg']); // Mixamo knees flex about the shin's X
    side0[s].addScaledVector(footDir0[s], -side0[s].dot(footDir0[s])).normalize();
  }
  const basis = (d, r, out) => {
    const x = r.clone().addScaledVector(d, -r.dot(d)).normalize(), z = new THREE.Vector3().crossVectors(x, d);
    return out.makeBasis(x, d, z);
  };
  const fixFeet = (frames) => {
    const q = new THREE.Quaternion(), fd = new THREE.Vector3(), knee = new THREE.Vector3(), side = new THREE.Vector3(), b0 = new THREE.Matrix4(), b1 = new THREE.Matrix4();
    for (const f of frames) for (const s of ['Left', 'Right']) {
      q.copy(rest[s + 'Foot']).invert().premultiply(f.W[s + 'Foot']); // world change from the bind pose
      fd.copy(footDir0[s]).applyQuaternion(q);
      side.copy(side0[s]).applyQuaternion(q); // the clip's roll
      knee.set(1, 0, 0).applyQuaternion(f.W[s + 'Leg']);
      if (side.dot(knee) < 0) side.negate(); // (the flipped frames)
      const level = smoothstep(clamp((Math.hypot(fd.x, fd.z) - 0.5) / 0.35, 0, 1)); // 1 while the foot is near level
      basis(fd, knee.lerp(side, level), b1).multiply(basis(footDir0[s], side0[s], b0).transpose());
      f.W[s + 'Foot'] = q.setFromRotationMatrix(b1).clone().multiply(rest[s + 'Foot']);
    }
    return frames;
  };
  const at = (frames, u) => frames[((Math.round(u) % frames.length) + frames.length) % frames.length];
  const blendFrames = (a, b, w) => {
    const g = { W: {}, p: a.p.clone().lerp(b.p, w) };
    for (const k of chain) g.W[k] = a.W[k].clone().slerp(b.W[k], w);
    return g;
  };
  // Phase (0..1) at which a foot reaches its furthest point along travel (start of support).
  const DIRV = { F: [0, 1], B: [0, -1], L: [1, 0], R: [-1, 0] }; // world (x, z) travel of the source (faces +Z)
  const landing = (frames, side, dir) => {
    const [dx, dz] = DIRV[dir], N = frames.length;
    const reach = frames.map((f) => { const p = feet(f)[side].ankle; return (p.x - f.p.x) * dx + (p.z - f.p.z) * dz; });
    let best = 0; for (let i = 1; i < N; i++) if (reach[i] > reach[best]) best = i;
    // Parabolic refinement around the discrete maximum.
    const a = reach[(best - 1 + N) % N], b = reach[best], c = reach[(best + 1) % N], den = a - 2 * b + c;
    return ((best + (Math.abs(den) > 1e-9 ? clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0)) / N + 1) % 1;
  };
  // Support phases measured on the final cycle: contact = ankle or ball within 2.4% leg length of its lowest.
  const supports = (frames) => {
    const N = frames.length, fk = frames.map(feet), out = {};
    for (const s of ['Left', 'Right']) {
      const ay = fk.map((x) => x[s].ankle.y), ty = fk.map((x) => x[s].toe.y);
      const amin = Math.min(...ay), tmin = Math.min(...ty);
      // A crouched shuffle barely lifts its boots: tighten the tolerance until a swing shows.
      let c, used;
      for (let tol = 0.024 * leg; tol > 0.002 * leg; tol *= 0.5) {
        c = ay.map((y, i) => y < amin + tol || ty[i] < tmin + tol); used = tol;
        if (c.filter(Boolean).length < 0.9 * N) break;
      }
      // Centre of the heel (ankle-low) contact: the loading of the flat foot, before the long roll onto
      // the ball (the trunk dips over the leg as it takes the weight).
      let hx = 0, hz = 0;
      ay.forEach((y, i) => { if (y < amin + used) { hx += Math.cos(2 * Math.PI * i / N); hz += Math.sin(2 * Math.PI * i / N); } });
      const heel = (Math.atan2(hz, hx) / (2 * Math.PI) + 1) % 1;
      let on = -1; for (let i = 0; i < N; i++) if (c[i] && !c[(i - 1 + N) % N]) { on = i; break; }
      let off = on; if (on >= 0) { while (c[(off + 1) % N] && (off + 1) % N !== on) off = (off + 1) % N; }
      out[s] = on < 0 ? { on: 0, off: 1, duty: 1, heel } : { on: on / N, off: ((off + 1) % N) / N, duty: c.filter(Boolean).length / N, heel };
    }
    return out;
  };
  const build = (name, dur, frames, src) => {
    const N = frames.length, times = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) times[i] = (dur * i) / N;
    const tracks = [];
    if (src.posTrack) {
      const vals = new Float32Array((N + 1) * 3);
      for (let i = 0; i <= N; i++) v.copy(frames[i % N].p).applyMatrix4(PwInv).toArray(vals, i * 3);
      tracks.push(new THREE.VectorKeyframeTrack(src.posTrack.name, times, vals));
    }
    for (const k of chain) {
      const t = src.tracks[k]; if (!t) continue;
      const vals = new Float32Array((N + 1) * 4), parent = parentOf(k);
      const q = new THREE.Quaternion(), prev = new THREE.Quaternion();
      for (let i = 0; i <= N; i++) {
        const f = frames[i % N];
        q.copy(parent ? f.W[parent] : Pq).invert().multiply(f.W[k]);
        if (i && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w); // keep the keys in one hemisphere
        prev.copy(q).toArray(vals, i * 4);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(t.name, times, vals));
    }
    return new THREE.AnimationClip(name, dur, tracks);
  };

  // Toe-out. Each boot's heading in support against the body's forward (+Z), measured from its lateral
  // axis: the source subject planted his boots up to 23° toes-out (the run), more in the crouch and the
  // sidesteps. Adults walk at about 5–8° (foot progression angle) and turn in a little as they speed up.
  // Above that, turn the boot in about its shin (tibial rotation) by a constant angle over the cycle,
  // keeping a level boot's lateral axis level (a turn about a leaning shin would tip the sole).
  const yawOf = (x, z) => Math.atan2(-x, -z);
  const limitToeOut = (frames, kind, dir) => {
    const max = (TOE_OUT[kind] ?? 8) + (dir === 'L' || dir === 'R' ? 6 : 0);
    const g = supports(frames), N = frames.length, X = new THREE.Vector3(), fd = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion();
    const ax = new THREE.Vector3(), side = new THREE.Vector3(), flat = new THREE.Vector3(), b0 = new THREE.Matrix4(), b1 = new THREE.Matrix4();
    const turns = {};
    for (const s of ['Left', 'Right']) {
      const sgn = s === 'Left' ? 1 : -1, outs = [];
      for (let i = 0; i < N; i++) {
        const u = ((i / N - g[s].on) % 1 + 1) % 1;
        if (u > g[s].duty) continue;
        X.set(1, 0, 0).applyQuaternion(frames[i].W[s + 'Foot']);
        const a = yawOf(X.x, X.z) - yawOf(-1, 0); // (body right is -X)
        outs.push(sgn * Math.atan2(Math.sin(a), Math.cos(a)));
      }
      turns[s] = outs.length ? Math.min(0, max * DEG - outs.sort((x, y) => x - y)[outs.length >> 1]) : 0;
    }
    // A forward or backward cycle is its own mirror: turn both boots alike to keep it so.
    if (dir === 'F' || dir === 'B') turns.Left = turns.Right = (turns.Left + turns.Right) / 2;
    for (const s of ['Left', 'Right']) {
      const sgn = s === 'Left' ? 1 : -1, turn = turns[s];
      if (!turn) continue;
      basis(footDir0[s], side0[s], b0).transpose();
      for (const f of frames) {
        q.copy(rest[s + 'Foot']).invert().premultiply(f.W[s + 'Foot']);
        ax.set(0, 1, 0).applyQuaternion(f.W[s + 'Leg']); // Mixamo shin Y runs along the shin
        if (ax.y < 0) ax.negate();
        r.setFromAxisAngle(ax, sgn * turn);
        fd.copy(footDir0[s]).applyQuaternion(q);
        const level = smoothstep(clamp((Math.hypot(fd.x, fd.z) - 0.5) / 0.35, 0, 1));
        // A level boot turns about the vertical (its toe height and sole stay as they were), a steep
        // one with its shin.
        flat.copy(fd).applyAxisAngle(UP, sgn * turn);
        fd.applyQuaternion(r).lerp(flat, level).normalize();
        side.copy(side0[s]).applyQuaternion(q);
        flat.copy(side).applyAxisAngle(UP, sgn * turn);
        side.applyQuaternion(r);
        basis(fd, side.lerp(flat, level), b1).multiply(b0);
        f.W[s + 'Foot'] = q.setFromRotationMatrix(b1).clone().multiply(rest[s + 'Foot']);
      }
    }
  };

  const parsed = clips.map((c) => ({ c, m: /^mocap_([a-z0-9]+)_([FBLR])@([\d.]+)$/.exec(c.name) }));
  const byKey = new Map(parsed.filter((p) => p.m).map((p) => [p.m[1] + '_' + p.m[2], p]));
  const done = new Map();
  for (const p of parsed) {
    if (!p.m || done.has(p.c)) continue;
    const [, kind, dir, spd] = p.m;
    const partnerDir = { L: 'R', R: 'L' }[dir];
    const partner = partnerDir && byKey.get(kind + '_' + partnerDir);
    const dur = partner ? (p.c.duration + partner.c.duration) / 2 : p.c.duration;
    const N = 2 * Math.max(8, Math.round(dur * GAIT_KEYS_PER_S / 2)); // even: the mirror is exactly half a cycle away
    const A = samplePose(p.c, N); fixFeet(A.frames);
    const centre = A.frames.reduce((s, f) => s + f.p.x, 0) / N;
    let sym;
    if (!partnerDir) {
      // Left leg at u with the mirrored right leg half a stride later.
      sym = A.frames.map((f, i) => blendFrames(f, mirrorFrame(at(A.frames, i + N / 2), centre), 0.5));
    } else if (partner) {
      const B = samplePose(partner.c, N); fixFeet(B.frames);
      const cB = B.frames.reduce((s, f) => s + f.p.x, 0) / N;
      const mirB = B.frames.map((f) => mirrorFrame(f, cB));
      mirB.forEach((f) => { f.p.x += centre - cB; });
      // Line up the lead foot's landing: the partner's right foot becomes the mirror's left foot.
      const shift = Math.round((landing(mirB, 'Left', dir) - landing(A.frames, 'Left', dir)) * N);
      sym = A.frames.map((f, i) => blendFrames(f, at(mirB, i + shift), 0.5));
    } else sym = A.frames;
    limitToeOut(sym, kind, dir);
    // Left foot contact at phase 0, so blended cycles plant the same foot together.
    const s0 = Math.round(supports(sym).Left.on * N);
    sym = sym.map((_, i) => at(sym, i + s0));
    // Ground speed: how fast the supporting foot sweeps back through the in-place cycle (median over the
    // middle of the support). The stored slip-fit speed ran up to 13% fast, so a locked foot fell behind
    // its pose every step and the knee locked straight at push-off. A walk rolls over the flat foot; a
    // run is carried on the ball while the ankle pivots above it: take the faster of the two sweeps.
    const gait = supports(sym), [tx, tz] = DIRV[dir], sweep = { ankle: [], toe: [] };
    for (let i = 0; i < N; i++) {
      const u = ((i / N - gait.Left.on) % 1 + 1) % 1;
      if (u < 0.2 * gait.Left.duty || u > 0.8 * gait.Left.duty) continue;
      const fa = feet(at(sym, i)).Left, fb = feet(at(sym, i + 1)).Left;
      for (const k in sweep) sweep[k].push(-((fb[k].x - fa[k].x) * tx + (fb[k].z - fa[k].z) * tz) * N / dur / leg); // in-place: the ground moves back
    }
    const median = (a) => a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 0;
    const swept = Math.max(median(sweep.ankle), median(sweep.toe));
    const speed = gait.Left.duty < 0.95 && swept > 0 ? swept : partner ? ((+spd) + (+partner.m[3])) / 2 : +spd;
    const out = build(`mocap_${kind}_${dir}@${speed.toFixed(4)}`, dur, sym, A);
    out.userData.gait = gait;
    done.set(p.c, out);
    if (partner) {
      // The opposite sidestep is the exact mirror, re-phased to its own left (trailing) landing.
      let mir = sym.map((f) => mirrorFrame(f, centre));
      const s1 = Math.round(supports(mir).Left.on * N);
      mir = mir.map((_, i) => at(mir, i + s1));
      const outB = build(`mocap_${kind}_${partnerDir}@${speed.toFixed(4)}`, dur, mir, A);
      outB.userData.gait = supports(mir);
      done.set(partner.c, outB);
    }
  }
  return clips.map((c) => done.get(c) || c);
}

// Mid-support phase of the left foot (the right one is half a cycle later in a symmetric cycle); with
// `heel`, the centre of its flat-foot loading instead.
function supportPhase(clip, heel = false) {
  const g = clip.userData?.gait, l = g?.Left, r = g?.Right;
  if (!l) return 0.17;
  const mid = (x) => (heel && x.heel !== undefined ? x.heel : x.on + x.duty / 2);
  if (!r) return mid(l) % 1;
  // Both feet (the right half a cycle later): a one-key difference in the measured supports of a
  // mirrored cycle must not shift the timing.
  const a = 2 * Math.PI * mid(l), b = 2 * Math.PI * (mid(r) - 0.5);
  return (Math.atan2(Math.sin(a) + Math.sin(b), Math.cos(a) + Math.cos(b)) / (2 * Math.PI) + 1) % 1;
}

/** Merge skinned meshes that share skeleton + material into one draw call each. */
function mergeSkinnedByMaterial(scene) {
  const groups = new Map();
  scene.traverse((o) => { if (o.isSkinnedMesh && !Array.isArray(o.material)) { const key = o.material.uuid + '|' + o.skeleton.bones[0].uuid + o.skeleton.bones.length + '|' + o.parent.uuid; (groups.get(key) || groups.set(key, []).get(key)).push(o); } });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const base = list[0];
    if (!list.every((m) => m.bindMatrix.equals(base.bindMatrix) && m.matrix.equals(base.matrix))) continue;
    const names = Object.keys(base.geometry.attributes).sort().join();
    if (!list.every((m) => Object.keys(m.geometry.attributes).sort().join() === names && !!m.geometry.index === !!base.geometry.index)) continue;
    const merged = mergeGeometries(list.map((m) => m.geometry), false);
    if (!merged) continue;
    base.geometry = merged;
    for (const m of list.slice(1)) m.parent.remove(m);
  }
}

// ---------------------------------------------------------------------------------------------
// Materials: believable PBR soldier kit. Object-space (rest pose) triplanar detail so the weave and
// dirt stick to the cloth while it deforms: fabric twill bump, macro blotching, worn armour edges,
// dust gradient up boots and trousers. Team identity is carried by the uniform palette (friendly =
// ranger green / coyote, enemy = charcoal / urban grey) plus a team-coloured armband on both arms.
// ---------------------------------------------------------------------------------------------
let _detailTex = null;
function detailTex() {
  if (_detailTex) return _detailTex;
  const N = 256, data = new Uint8Array(N * N * 4);
  let s = 1337;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const P = 64, lat = new Float32Array(P * P);
  for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  const vn = (x, y, f) => { // periodic value noise, f cells per tile
    const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const L = (a, b) => lat[(((b % f) + f) % f) * P + (((a % f) + f) % f)];
    const a = L(xi, yi), b = L(xi + 1, yi), c = L(xi, yi + 1), d = L(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const fbm = (u, v, f0, oct) => { let r = 0, amp = 0.5, n = 0; for (let o = 0; o < oct; o++) { const f = f0 << o; r += amp * vn(u * f, v * f, f); n += amp; amp *= 0.5; } return r / n; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = (y * N + x) * 4;
    // 2/2 twill: diagonal ribs with alternating thread crossings.
    const t = (x + y) % 8, cross = ((x >> 2) + (y >> 2)) & 1;
    const twill = 0.5 + 0.5 * Math.sin((t / 8) * Math.PI * 2) * (cross ? 1 : 0.7);
    const det = fbm(u, v, 8, 4);
    const blot = fbm(u, v, 2, 5);
    const scratch = Math.pow(fbm(u, v, 16, 3), 3);
    data[i] = Math.round(twill * 255); data[i + 1] = Math.round(det * 255);
    data[i + 2] = Math.round(clamp((blot - 0.5) * 1.8 + 0.5, 0, 1) * 255); data[i + 3] = Math.round(clamp(scratch * 3, 0, 1) * 255);
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return (_detailTex = t);
}

// Per-material look: colour (linear), roughness, metalness, weave bump, weave scale (tiles / m), dirt.
const PALETTES = {
  friendly: {
    Soldier_Clothes: [[0.055, 0.068, 0.048], 0.86, 0, 1.0, 22, 1.0],
    Soldier_Fabric: [[0.135, 0.118, 0.080], 0.9, 0, 1.0, 26, 1.0],
    Soldier_Armor: [[0.105, 0.095, 0.066], 0.62, 0.02, 0.35, 14, 0.7],
    Soldier_Elements: [[0.035, 0.040, 0.034], 0.55, 0.05, 0.25, 30, 0.5],
  },
  enemy: {
    Soldier_Clothes: [[0.030, 0.031, 0.033], 0.86, 0, 1.0, 22, 1.0],
    Soldier_Fabric: [[0.060, 0.060, 0.058], 0.9, 0, 1.0, 26, 1.0],
    Soldier_Armor: [[0.042, 0.043, 0.045], 0.6, 0.02, 0.35, 14, 0.7],
    Soldier_Elements: [[0.020, 0.021, 0.022], 0.55, 0.05, 0.25, 30, 0.5],
  },
  common: {
    Soldier_Iron: [[0.09, 0.095, 0.092], 0.42, 0.8, 0.1, 40, 0.3],
    Soldier_Metal: [[0.16, 0.165, 0.16], 0.38, 0.75, 0.1, 40, 0.3],
    Soldier_Flesh: [[0.33, 0.21, 0.14], 0.62, 0, 0.12, 60, 0.15],
    Soldier_Shoes: [[0.030, 0.027, 0.023], 0.74, 0, 0.4, 35, 1.4],
    Soldier_Boots: [[0.038, 0.031, 0.024], 0.72, 0, 0.45, 35, 1.4],
    Soldier_Glass: [[0.012, 0.016, 0.016], 0.12, 0.6, 0, 1, 0],
    Soldier_Skin: [[0.022, 0.024, 0.023], 0.78, 0, 0.7, 30, 0.6], // gloves / balaclava
  },
};
const CAMO = {
  friendly: { a: [0.11, 0.085, 0.052], b: [0.028, 0.032, 0.022] }, // coyote blotches + dark olive spots
  enemy: { a: [0.012, 0.012, 0.013], b: [0.075, 0.075, 0.072] }, // black blotches + grey spots
};
const TEAM_COLORS = { friendly: new THREE.Color(0.08, 0.32, 1.0), enemy: new THREE.Color(1.0, 0.11, 0.06) };

function soldierMaterial(src, look, camo = null) {
  const m = new THREE.MeshStandardMaterial({ name: src.name, side: THREE.FrontSide });
  const [col, rough, metal, weave, scale, dirt] = look;
  m.color.setRGB(col[0], col[1], col[2], THREE.LinearSRGBColorSpace);
  m.roughness = rough; m.metalness = metal; m.envMapIntensity = 0.85;
  m.userData.character = true;
  const uDet = { value: new THREE.Vector4(weave, scale, dirt, metal > 0.5 ? 1 : 0) };
  const uCamoA = { value: new THREE.Color().setRGB(...(camo?.a || col), THREE.LinearSRGBColorSpace) };
  const uCamoB = { value: new THREE.Color().setRGB(...(camo?.b || col), THREE.LinearSRGBColorSpace) };
  const uCamoK = { value: camo ? 1 : 0 };
  if (globalThis.__noSoldierShader) return m;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSoldierTex = { value: detailTex() };
    sh.uniforms.uSoldierDet = uDet;
    sh.uniforms.uCamoA = uCamoA; sh.uniforms.uCamoB = uCamoB; sh.uniforms.uCamoK = uCamoK;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aRest; attribute vec3 aRestN; varying vec3 vRest; varying vec3 vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest; vRestN = aRestN;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uSoldierTex; uniform vec4 uSoldierDet; varying vec3 vRest; varying vec3 vRestN;
        uniform vec3 uCamoA; uniform vec3 uCamoB; uniform float uCamoK;
        vec4 sTri(vec3 p, vec3 w, float s) {
          return texture2D(uSoldierTex, p.zy * s) * w.x + texture2D(uSoldierTex, p.xz * s) * w.y + texture2D(uSoldierTex, p.xy * s) * w.z;
        }
        vec3 sPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
          vec3 vSigmaX = normalize(dFdx(surf_pos.xyz)); vec3 vSigmaY = normalize(dFdy(surf_pos.xyz));
          vec3 vN = surf_norm; vec3 R1 = cross(vSigmaY, vN); vec3 R2 = cross(vN, vSigmaX);
          float fDet = dot(vSigmaX, R1) * faceDirection;
          vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
          return normalize(abs(fDet) * surf_norm - vGrad);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 sN = normalize(vRestN);
        vec3 sW = pow(abs(sN), vec3(4.0)); sW /= (sW.x + sW.y + sW.z + 1e-4);
        vec4 sFine = sTri(vRest, sW, uSoldierDet.y);
        vec4 sMacro = sTri(vRest, sW, 1.7);
        float sH = clamp(vRest.y / 1.78, 0.0, 1.0);
        float sDirt = uSoldierDet.z * (1. - smoothstep(0.02, 0.42, sH + (sMacro.g - 0.5) * 0.18)) * (0.55 + 0.6 * sMacro.b);
        sDirt = clamp(sDirt, 0.0, 0.85);
        // Disruptive camo: large blotches + smaller spots (two extra tones over the base colour).
        float sCa = smoothstep(0.56, 0.6, sMacro.b + (sFine.g - 0.5) * 0.08);
        float sCb = smoothstep(0.62, 0.66, sMacro.g + (sFine.g - 0.5) * 0.06) * (1.0 - sCa);
        diffuseColor.rgb = mix(diffuseColor.rgb, uCamoA, sCa * uCamoK);
        diffuseColor.rgb = mix(diffuseColor.rgb, uCamoB, sCb * uCamoK);
        diffuseColor.rgb *= 0.9 + 0.18 * sMacro.b + 0.1 * (sFine.g - 0.5);
        // Cheap cavity / underside occlusion from the rest-pose normal.
        diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(-0.9, 0.35, sN.y));
        diffuseColor.rgb *= 1.0 - 0.12 * uSoldierDet.x * (1.0 - sFine.r);
        // worn edges / scuffs on hard kit
        float sWear = sFine.a * (1.0 - uSoldierDet.x * 0.6) * 0.6;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.6 + 0.02, sWear * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.21, 0.15), sDirt * 0.6);
        float sHeight = (sFine.r * uSoldierDet.x + (sFine.g - 0.5) * 0.35) * 0.0035;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (0.9 + 0.2 * sMacro.g) + sDirt * 0.25 - sWear * 0.15, 0.06, 1.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = sPerturb(-vViewPosition, normal, vec2(dFdx(sHeight), dFdy(sHeight)) * (uSoldierDet.w > 0.5 ? 0.3 : 1.0) * 60.0 * 0.02, faceDirection);`);
  };
  m.customProgramCacheKey = () => 'soldier';
  return m;
}

const legacyPropTips = new WeakMap();

// Keep the moving magazine out of the rigid material batches. Lod.js caches
// the simplified geometry, merged parts and shadow geometry by source mesh.
function makeBotProp(src, shadows) {
  const gun = rigidLodTemplate(src, 3000, 0.006, /^(SpareMagazine|Magazine)$/, shadows ? 600 : 0).clone(true);
  const srcMag = src.getObjectByName('Magazine');
  const mag = srcMag && simplifyObject(srcMag.clone(true), 400, 0.01);
  return { gun, srcMag, mag };
}

export class CharacterTemplate {
  /**
   * @param gltf      clip source (Mixamo-named rig with the full clip set)
   * @param meshGltf  optional different Mixamo-convention body; clips are retargeted onto it
   */
  constructor(gltf, gunModels, meshGltf = null) {
    this.gltf = gltf;
    this.gunModels = gunModels;
    this.sunShadows = true;
    const g = (meshGltf || gltf).scene;
    this.scene = g;
    this.textured = false;
    g.traverse((o) => { if (o.isMesh && o.material?.map) this.textured = true; });
    let clips = gltf.animations;
    if (meshGltf && meshGltf !== gltf) clips = retargetClips(clips, gltf.scene, g);
    const spinePitch = new Map();
    if (clips.some((c) => /^mocap_/.test(c.name))) {
      // Ground the mocap cycles on this rig (copies, so a shared source gltf is never mutated twice).
      clips = clips.map((c) => (/^mocap_/.test(c.name) ? c.clone() : c));
      if (CharacterTemplate.symmetricGait) clips = symmetrizeMocap(g, clips);
      groundMocapClips(g, clips, clips.find((c) => c.name === 'aim_idle') || clips.find((c) => c.name === 'idle'), spinePitch);
    }
    this.clips = new Map(clips.map((c) => [c.name, c]));
    // Pitch of each toe segment (ball → toe tip) on the bind pose's flat soles: a toe on the ground lies there.
    this.toePitch0 = ['Left', 'Right'].map((s) => {
      let toe, tip; g.traverse((o) => { if (o.isBone && boneKey(o.name) === s + 'ToeBase') toe ||= o; if (o.isBone && boneKey(o.name) === s + 'Toe_End') tip ||= o; });
      if (!toe || !tip) return null;
      g.updateMatrixWorld(true);
      const d = new THREE.Vector3().setFromMatrixPosition(tip.matrixWorld).sub(new THREE.Vector3().setFromMatrixPosition(toe.matrixWorld));
      return Math.asin(clamp(d.y / (d.length() || 1), -1, 1));
    });
    if (meshGltf) mergeSkinnedByMaterial(g);
    const targets = new Set();
    for (const clip of clips) for (const track of clip.tracks) targets.add(track.name);
    this.animatedNodes = new Set(Array.from(targets, name => THREE.PropertyBinding.parseTrackName(name).nodeName));
    // The tactical body's headset is authored floating above the cap (user report: "hovers above the
    // head") — drop it rather than ship a visibly wrong prop.
    { const rm = []; g.traverse((o) => { if (o.isMesh && /Headphone/i.test(o.material?.name || '')) rm.push(o); }); for (const o of rm) o.parent?.remove(o); }
    g.updateMatrixWorld(true);
    // Measure standing height from the skeleton (head top) rather than the mesh bounds, which include
    // T-pose sockets / straps.
    const bb = new THREE.Box3().setFromObject(g);
    let headTop = null;
    g.traverse((o) => {
      if (!headTop && o.isBone && boneKey(o.name) === 'HeadTop_End') headTop = o;
      // SkinnedMesh.copy clones these bind-pose bounds. Skin the vertices once per template
      // instead of repeating the full calculation when each bot and spare body spawns.
      if (o.isSkinnedMesh) o.computeBoundingSphere();
    });
    const topY = headTop ? headTop.getWorldPosition(new THREE.Vector3()).y : bb.max.y;
    this.height = topY - bb.min.y;
    this.scale = 1.8 / this.height;
    this.yOffset = -bb.min.y * this.scale;
    this.armRadius = this._measureArmRadius(g);
    this.materials = {};
    if (this.textured) this._teamTexturedMaterials(g);
    else this._bakeRestAttribute(g);
    for (const team of this.textured ? [] : ['friendly', 'enemy']) {
      const set = {};
      g.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (set[m.name]) continue;
          const look = PALETTES[team][m.name] || PALETTES.common[m.name] || [[0.1, 0.1, 0.1], 0.7, 0, 0.3, 25, 0.5];
          const camo = /Clothes|Fabric/.test(m.name) ? CAMO[team] : null;
          set[m.name] = soldierMaterial(m, look, camo);
        }
      });
      const tc = TEAM_COLORS[team];
      set.__band = new THREE.MeshStandardMaterial({ color: tc.clone().multiplyScalar(0.55), emissive: tc, emissiveIntensity: 0.18, roughness: 0.7 });
      set.__band.userData.noUnify = true;
      this.materials[team] = set;
    }
    const pick = (...names) => names.map((n) => this.clips.get(n)).find(Boolean);
    const full = {
      walk: pick('aim_walk', 'walk'), run: pick('aim_run', 'run'), sprint: pick('aim_sprint', 'sprint', 'aim_run'),
      crouchWalk: pick('aim_crouch_walk', 'crouch_walk'), jump: pick('jump_loop', 'aim_idle'),
    };
    // The aim pose is frozen mid-stride. Use the planted idle below the waist,
    // accounting for the tactical rig's 4 cm deeper boots in the retargeted clip.
    this.lower = {
      idle: idleLoop(pick('idle', 'aim_idle'), g, meshGltf ? 0.04 / this.scale : 0, true),
      crouchIdle: idleLoop(pick('aim_crouch_idle', 'crouch_idle'), g),
    };
    for (const [k, c] of Object.entries(full)) this.lower[k] = splitClip(c, false);
    this.playerLower = {};
    for (const [key, name] of Object.entries({ jumpStart: 'jump_start', jumpLand: 'jump_land', slide: 'slide_start' })) {
      const clip = pick(name);
      if (clip) this.playerLower[key] = splitClip(clip, false);
    }
    this.upper = {
      aim: splitClip(pick('aim_idle'), true),
      aimCrouch: splitClip(pick('aim_crouch_idle', 'aim_idle'), true),
      reload: splitClip(pick('reload'), true),
      throw: splitClip(pick('throw'), true),
    };
    this.botThrow = botThrowClip(this.upper.throw, this.upper.aim);
    // The clip always folds forward. Keep its shoulder movement, but let
    // the impact direction drive the spine and neck in world space.
    // (clone first: the GLTF loader shares keyframe arrays between clips, and makeClipAdditive edits in place)
    const hitUp = splitClip(pick('hit'), true).clone();
    hitUp.tracks = hitUp.tracks.filter(t => /Shoulder/.test(t.name));
    this.hitAdd = THREE.AnimationUtils.makeClipAdditive(hitUp, 0);
    this.death = pick('death');
    this.downed = pick('downed', 'aim_crouch_idle');
    // Forward crumple: knees from the crouch, arms from mid-way through the death clip.
    this.toppleLo = splitClip(pick('aim_crouch_idle', 'crouch_idle'), false);
    this.toppleUp = splitClip(this.death, true);
    this.prone = pick('prone_idle', 'prone_crawl'); // face-down rest pose for knee-buckle collapses
    const crawl = pick('prone_crawl');
    this.crawl = crawl && pick('prone_idle') ? crawlCycle(crawl) : null;
    // Mocap lower-body locomotion (100STYLE, CC BY 4.0): directional walk / jog / crouch cycles named
    // 'mocap_<kind>_<dir>@<speed in leg-lengths per second>', all starting on a left-foot strike.
    this.mocap = null;
    {
      const bn = {}; g.traverse((o) => { if (o.isBone) bn[boneKey(o.name)] = o; });
      const leg = bn.Hips && bn.LeftFoot ? (bn.Hips.getWorldPosition(new THREE.Vector3()).y - bn.LeftFoot.getWorldPosition(new THREE.Vector3()).y) * this.scale : 0.9;
      const mc = {};
      for (const [name, clip] of this.clips) {
        const m = /^mocap_([a-z0-9]+)_([FBLR])@([\d.]+)$/.exec(name);
        if (!m) continue;
        (mc[m[1]] ||= {})[m[2]] = { clip: splitClip(clip, false), speed: +m[3] * leg, dur: clip.duration, spinePitch: spinePitch.get(clip), support: supportPhase(clip), load: supportPhase(clip, true) };
      }
      if (mc.walk?.F && mc.walk?.B && mc.walk?.L && mc.walk?.R) {
        for (const set of Object.values(mc)) for (const d of Object.values(set)) d.stride = d.speed * d.dur;
        this.mocap = mc;
      }
    }
    // Gait table: natural ground speed of each in-place clip (planted-foot travel, measured offline from
    // the clips) and the phase where the left foot is furthest forward, so blended clips stay in step.
    const G = { walk: [1.2, 0.02], run: [4.8, 0.03], sprint: [6.2, 0.05], crouchWalk: [0.8, 0] };
    this.gait = {};
    for (const [k, [speed, offset]] of Object.entries(G)) { const dur = full[k].duration; this.gait[k] = { speed, dur, stride: speed * dur, offset }; }
  }

  /**
   * Authored PBR kit: keep the textures, one material set per side. Friendly keep the green / tan
   * scheme; the enemy kit is re-dyed darker and cooler so silhouettes read apart at range. Both get a
   * team armband (see Character._addArmbands).
   */
  _teamTexturedMaterials(g) {
    const srcMats = new Map();
    g.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) srcMats.set(m.name || m.uuid, m); });
    for (const team of ['friendly', 'enemy']) {
      const set = {};
      for (const [name, m] of srcMats) {
        const c = m.clone();
        c.userData.character = true;
        c.envMapIntensity = 0.85;
        c.side = THREE.FrontSide;
        if (c.roughness !== undefined && !c.roughnessMap) c.roughness = Math.max(0.55, c.roughness);
        if (team === 'enemy' && !/Eye|Head$|Skin|Flesh/i.test(name)) c.color.setRGB(0.5, 0.52, 0.56, THREE.LinearSRGBColorSpace);
        set[name] = c;
      }
      const tc = TEAM_COLORS[team];
      set.__band = new THREE.MeshStandardMaterial({ color: tc.clone().multiplyScalar(0.55), emissive: tc, emissiveIntensity: 0.18, roughness: 0.7 });
      set.__band.userData.noUnify = true;
      this.materials[team] = set;
    }
  }

  /** Upper-arm sleeve radius (metres, 90th percentile) so armbands sit on the cloth for any body. */
  _measureArmRadius(g) {
    const bones = findBones(g);
    if (!bones.lArm || !bones.lFore) return 0.06;
    g.updateMatrixWorld(true);
    const a = bones.lArm.getWorldPosition(new THREE.Vector3()), f = bones.lFore.getWorldPosition(new THREE.Vector3());
    const seg = new THREE.Line3(a, f), v = new THREE.Vector3(), cp = new THREE.Vector3(), ds = [];
    g.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.skeleton.update();
      const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i++) {
        if (o.skeleton.bones[si.getX(i)] !== bones.lArm || sw.getX(i) < 0.6) continue;
        o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
        const t = seg.closestPointToPointParameter(v, true);
        if (t < 0.2 || t > 0.45) continue;
        ds.push(seg.closestPointToPoint(v, true, cp).distanceTo(v));
      }
    });
    if (ds.length < 8) return 0.06;
    ds.sort((x, y) => x - y);
    return ds[(ds.length * 0.9) | 0] * this.scale + 0.004;
  }

  /** Rest-pose (bind) object-space positions in metres, feet at y=0, for triplanar detail. */
  _bakeRestAttribute(scene) {
    const v = new THREE.Vector3();
    scene.traverse((o) => {
      if (!o.isSkinnedMesh || o.geometry.attributes.aRest) return;
      const pos = o.geometry.attributes.position, n = pos.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        o.getVertexPosition(i, v);
        v.applyMatrix4(o.matrixWorld).multiplyScalar(this.scale);
        arr[i * 3] = v.x; arr[i * 3 + 1] = v.y + this.yOffset; arr[i * 3 + 2] = v.z;
      }
      o.geometry.setAttribute('aRest', new THREE.BufferAttribute(arr, 3));
      // Smooth rest-pose normals for the triplanar weights (no derivative-of-derivative in the shader).
      const tmp = new THREE.BufferGeometry();
      tmp.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      if (o.geometry.index) tmp.setIndex(o.geometry.index);
      tmp.computeVertexNormals();
      o.geometry.setAttribute('aRestN', tmp.attributes.normal);
    });
  }

  async prepareBotModels(keys, defer, pending) {
    // Yield before every batch, including the first. If practice starts,
    // return the cursor without leaving a timer or a promise waiting on UI.
    const batches = pending ?? this._botModelBatches(keys);
    do {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (defer?.()) return batches;
    } while (!batches.next().done);
  }

  *_botModelBatches(keys) {
    // Game shares one preparation promise across menu, Play and rematches. Warm
    // both caches on a detached clone, yielding between the two mesh batches.
    // addMergedShadowProxy mutates the hierarchy, so never use the source rig.
    const model = SkeletonUtils.clone(this.scene);
    if (this.sunShadows) {
      model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      const caster = addMergedShadowProxy(model, 2000);
      this.actorShadows?.bind(caster);
    }
    yield;
    if (!this.actorDetail?.collect(model)) new DistanceLod(model, 0.3, 0.01);

    // A respawn can select a model absent from the initial roster. Fill the
    // geometry caches in separate menu tasks without keeping extra actors.
    this.botProps = new Map();
    for (const key of keys) {
      if (!this.gunModels.src[key]) continue;
      yield;
      this.prepareBotProp(key);
    }
    // The player's primary may be the only loaded model outside the bot roster.
    if (!this.botProps.size) {
      const fallback = Object.values(WEAPONS).find(w => w.slot === 'primary' && this.gunModels.src[w.model]);
      if (fallback) this.prepareBotProp(fallback.model);
    }
  }

  // Publish only prepared visuals. A late download may complete after the menu closed.
  prepareBotProp(key) {
    const src = this.gunModels.src[key];
    if (!this.botProps || !src || this.botProps.get(key)?.src === src) return;
    const { gun, mag } = makeBotProp(src, this.sunShadows);
    this.actorShadows?.bind(gun.getObjectByName('shadowProxy'));
    this.actorDetail?.collect(gun);
    if (mag) this.actorDetail?.collect(mag);
    const pose = Object.values(WEAPONS).find(w => w.model === key)?.pose;
    this.botProps.set(key, { src, pose });
    prepareBotMaps(this.gunModels.fp?.[key], this.gunModels.assets?.textureBudget?.bot).catch(() => keepOriginalMaps(src));
  }

  instance(team, { player = false } = {}) {
    return new Character(this, team, player);
  }
}

// ----------------------------------------------------------------------------------------------
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3(), _v7 = new THREE.Vector3();
const _rq1 = new THREE.Quaternion(), _rq2 = new THREE.Quaternion(), _rv = new THREE.Vector3(), _rs = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ'), _e2 = new THREE.Euler();
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _wm = new THREE.Matrix4(), _wg = new THREE.Vector3(), _wd = new THREE.Vector3(), _wq = new THREE.Quaternion(); // _reloadHand's well
const V3 = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _ik = { a: V3(), b: V3(), c: V3(), t: V3(), ac: V3(), ab: V3(), acN: V3(), abN: V3(), bcN: V3(), atN: V3(), ax0: V3(), ax1: V3(), tmp: V3(), qa: Q(), qb: Q(), r0: Q(), r1: Q(), r2: Q() };
const UP = new THREE.Vector3(0, 1, 0), UP_NEG = new THREE.Vector3(0, -1, 0);
const DEFAULT_MAG_GRAB = new THREE.Vector3(0, -0.12, -0.1);
const smooth = (t) => t * t * (3 - 2 * t);
const FLINCH_PEAK = 0.08, FLINCH_END = 0.33, FLINCH_RESET = 0.5;
/**
 * Dead blending (D. Holden, 2023): on a discrete animation switch, keep extrapolating the last output
 * pose with decaying velocity and smoothstep-crossfade to the live pose. Needs only the current pose.
 */
const _dbq = new THREE.Quaternion(), _dbq2 = new THREE.Quaternion(), _dbv = new THREE.Vector3();
function quatLog(q, out) {
  const s = Math.hypot(q.x, q.y, q.z), w = q.w < 0 ? -1 : 1;
  if (s < 1e-8) return out.set(2 * q.x * w, 2 * q.y * w, 2 * q.z * w);
  const ang = 2 * Math.atan2(s, Math.abs(q.w));
  return out.set(q.x, q.y, q.z).multiplyScalar((w * ang) / s);
}
function quatExp(v, out) {
  const a = v.length();
  if (a < 1e-8) return out.set(v.x * 0.5, v.y * 0.5, v.z * 0.5, 1).normalize();
  const s = Math.sin(a * 0.5) / a;
  return out.set(v.x * s, v.y * s, v.z * s, Math.cos(a * 0.5));
}
class DeadBlend {
  constructor(bones, halflife = 0.05) {
    this.bones = bones; this.halflife = halflife; this.t = Infinity; this.dur = 0.2;
    this.prev = bones.map((b) => b.quaternion.clone());
    this.vel = bones.map(() => new THREE.Vector3());
    this.extQ = bones.map(() => new THREE.Quaternion());
    this.extV = bones.map(() => new THREE.Vector3());
    this.primed = false;
  }
  trigger(dur = 0.2) {
    if (!this.primed) return;
    for (let i = 0; i < this.bones.length; i++) { this.extQ[i].copy(this.prev[i]); this.extV[i].copy(this.vel[i]); }
    this.t = 0; this.dur = dur;
  }
  reset() { this.t = Infinity; this.primed = false; }
  apply(dt) {
    const blending = this.t < this.dur;
    let alpha = 1, decay = 1;
    if (blending) {
      this.t += dt; const x = Math.min(1, this.t / this.dur); alpha = x * x * (3 - 2 * x);
      decay = Math.exp((-Math.LN2 * dt) / this.halflife);
    }
    const idt = 1 / Math.max(dt, 1 / 120);
    for (let i = 0; i < this.bones.length; i++) {
      const q = this.bones[i].quaternion;
      if (blending) {
        const v = this.extV[i].multiplyScalar(decay);
        quatExp(_dbv.copy(v).multiplyScalar(dt), _dbq);
        this.extQ[i].premultiply(_dbq);
        // slerpQuaternions copies its first input into the receiver, which
        // would erase the new pose in q and hold the old one until blend end.
        q.slerp(this.extQ[i], 1 - alpha);
      }
      if (this.primed) { _dbq2.copy(this.prev[i]).invert().premultiply(q); quatLog(_dbq2, this.vel[i]).multiplyScalar(idt); }
      this.prev[i].copy(q);
    }
    this.primed = true;
  }
}

/** Exact critically-damped spring (D. Holden, "Spring-It-On", MIT idea): s = {x, v}. Stable for large dt. */
function springDamperExact(s, goal, halflife, dt) {
  const y = (4 * Math.LN2) / (halflife + 1e-5) / 2, j0 = s.x - goal, j1 = s.v + j0 * y, e = Math.exp(-y * dt);
  s.x = e * (j0 + j1 * dt) + goal; s.v = e * (s.v - j1 * y * dt);
}
// Hot-path world transforms read straight from matrixWorld (callers keep matrices current).
const _wv = new THREE.Vector3(), _ws = new THREE.Vector3();
const _tf = { q: new THREE.Quaternion(), r: new THREE.Quaternion(), i: new THREE.Quaternion(), d: new THREE.Vector3(), x: new THREE.Vector3() };
const _fk = { r: new THREE.Vector3(), o: new THREE.Vector3(), down: new THREE.Vector3(0, -1, 0), d: new THREE.Vector3(), t: new THREE.Vector3(), f: new THREE.Vector3(), q: new THREE.Quaternion(), q2: new THREE.Quaternion(), m: new THREE.Matrix4(), n: new THREE.Matrix3() };
const _cl = { lp: new THREE.Vector3(), rp: new THREE.Vector3(), d: new THREE.Vector3(), pole: new THREE.Vector3(), lq: new THREE.Quaternion(), rq: new THREE.Quaternion(), q: new THREE.Quaternion(), m: new THREE.Matrix4(), n: new THREE.Matrix3() };
const wpos = (o, out) => out.setFromMatrixPosition(o.matrixWorld);
const wquat = (o, out) => { o.matrixWorld.decompose(_wv, out, _ws); return out; };
const wrapPi = (a) => THREE.MathUtils.euclideanModulo(a + Math.PI, 2 * Math.PI) - Math.PI;
// Upper body over the gait cycle for a rifleman at low ready, as semi-amplitudes in degrees at these ground
// speeds (m/s). Thorax yaw follows Pontzer et al. 2009 (shoulders 8° peak to peak walking at 1.5 m/s, 17.5°
// running at 3 m/s with weighted arms, 24° with free arms, 36° with the arms held to the chest); a rifle ties
// both arms to a 3.5 kg mass in front, so its inertia is close to the weighted-arms case. Roll (the stance-side
// shoulder dipping) follows the CMU cycles in super-shot's stride.js (±1.7° walking, ±2.9° running). Pitch is
// the trunk flexing as each step loads (Seay 2011: a rifle shrinks sagittal trunk motion); shrug is the
// clavicles dropping under the arms' and rifle's inertia at loading; gunPitch the muzzle dip with each step.
// lean adds forward trunk inclination with speed (7° self-selected at 3.4 m/s, Teng & Powers 2014).
// Sources and measured values: tools/qa/gait_symmetry.test.mjs.
const UB_SPEEDS = [0.5, 1.2, 2.0, 3.3, 5.5];
const UB = {
  yaw: [1.5, 3, 4.5, 6.5, 8],
  roll: [0.8, 1.6, 2, 2.6, 3],
  pitch: [0.3, 0.7, 1, 1.4, 1.8],
  shrug: [0.5, 1, 1.6, 2.5, 3],
  gunPitch: [0.3, 0.6, 0.8, 1.1, 1.5],
  lean: [1.5, 8, 4, 2.5, 0],
};
function ubAmp(row, sp) {
  const s = UB_SPEEDS;
  if (sp <= s[0]) return row[0] * DEG * Math.max(0, sp / s[0]);
  for (let i = 1; i < s.length; i++) if (sp < s[i]) return (row[i - 1] + (row[i] - row[i - 1]) * (sp - s[i - 1]) / (s[i] - s[i - 1])) * DEG;
  return row[s.length - 1] * DEG;
}
const GAIT_KEYS =['walk', 'run', 'sprint', 'crouchWalk'];
const PLAYER_POSE_KEYS = ['jump', 'jumpStart', 'jumpLand', 'slide'];

// Between animation samples only the placement of the body changes.
// Keep Three's own update for skinned meshes (including their inverse
// bind matrices), custom nodes and attachments.
function carryPose(node) {
  if (node.isMesh || !node.matrixWorldAutoUpdate || node.updateMatrixWorld !== THREE.Object3D.prototype.updateMatrixWorld) {
    node.updateMatrixWorld(true);
    return;
  }
  node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix);
  node.matrixWorldNeedsUpdate = false;
  const children = node.children;
  for (let i = 0; i < children.length; i++) carryPose(children[i]);
}

// The secondary cameras and the main color pass share one set of bot
// transforms. Only reuse during explicit draws, never during simulation,
// hit tests or the intermediate bone updates inside a new pose.
class BotRoot extends THREE.Group {
  _poseRoot = new THREE.Matrix4();
  _drawSerial = 0;

  markBody(frame) {
    this._drawFrame = undefined;
    this._poseFrame = frame;
    this._poseRoot.copy(this.matrixWorld);
  }

  updateMatrixWorld(force) {
    const frame = this.parent?._botDrawFrame;
    if (frame !== undefined && frame === this._drawFrame) return;
    // The fall solver owns the body until it settles. During the rest
    // interval the joints stay fixed. Preserve the draw serial so the
    // shadow and colour passes can keep the uploaded bone texture too.
    if (frame !== undefined && this._settled && this._drawnSettled) {
      this.updateWorldMatrix(false, false, force);
      if (this.matrixWorld.equals(this._poseRoot)) {
        for (const child of this.children) if (child !== this._bodyPivot) child.updateMatrixWorld(true);
        this._drawFrame = frame;
        return;
      }
    }
    if (frame !== undefined && frame === this._poseFrame) {
      // The full pose already propagated the body. The root and attached
      // props can still change, including the carried mag after hand IK.
      this.updateWorldMatrix(false, false, force);
      const skip = this.matrixWorld.equals(this._poseRoot) ? this._bodyPivot : null;
      for (const child of this.children) if (child !== skip) child.updateMatrixWorld(true);
    } else if (frame !== undefined && frame === this._heldFrame) {
      this.updateWorldMatrix(false, false, force);
      for (const child of this.children) {
        if (child === this._bodyPivot) carryPose(child);
        else child.updateMatrixWorld(true);
      }
    } else super.updateMatrixWorld(force);
    this._poseFrame = undefined;
    this._drawFrame = frame;
    this._drawnSettled = frame !== undefined && this._settled;
    if (this._drawnSettled) this._poseRoot.copy(this.matrixWorld);
    if (frame !== undefined) this._drawSerial++;
  }
}

// Three can flatten one skin for multiple cameras and again for shadows.
// A reveal can refresh the body in the same game tick. Follow completed
// matrix traversals, and never cache a simulation or independent update.
function bindBotSkin(skin, root) {
  let last;
  skin.update = function () {
    const frame = root._drawFrame;
    const serial = frame !== undefined && frame === root.parent?._botDrawFrame ? root._drawSerial : undefined;
    if (serial !== undefined && serial === last) return;
    // Resolve at call time so the optional texture ring still owns each write.
    THREE.Skeleton.prototype.update.call(this);
    last = serial;
  };
  skin.dispose = function () {
    last = undefined;
    THREE.Skeleton.prototype.dispose.call(this);
  };
}

// Three visits the pivot before collecting each skinned draw. Swapping in a
// mesh's onBeforeRender would leave the first view using the previous indices.
function bindBodyLod(pivot, root, lod) {
  const low = new WeakSet();
  pivot.update = camera => {
    if (!camera.isPerspectiveCamera || camera.fov <= 0) return;
    const distance = _wv.setFromMatrixPosition(root.matrixWorld).distanceTo(_ws.setFromMatrixPosition(camera.matrixWorld));
    // Projection scale is zoom / tan(fov / 2). Keep separate hysteresis for the scope.
    const far = distance > (low.has(camera) ? lod.near : lod.far) * camera.projectionMatrix.elements[5];
    if (far) low.add(camera); else low.delete(camera);
    lod.set(far);
  };
}

// A bone-only branch cannot add a draw to a color or shadow pass. Visibility
// does not gate matrix propagation or skinning. Keep every attachment path
// (including the eyes and both armbands) and leave bot props on the root.
function skipBoneDraws(node) {
  let bonesOnly = node.isBone;
  for (const child of node.children) if (!skipBoneDraws(child)) bonesOnly = false;
  if (bonesOnly && node.children.length) node.visible = false;
  return bonesOnly;
}

export class Character {
  constructor(tpl, team, player = false) {
    this.tpl = tpl;
    this.team = team;
    this.player = player;
    this.root = player ? new THREE.Group() : new BotRoot();
    this.root.rotation.order = 'YXZ';
    // Pivot at the feet: used for whole-body topples on death.
    this.pivot = !player && tpl.camera ? new THREE.LOD() : new THREE.Group();
    this.root.add(this.pivot);
    const model = SkeletonUtils.clone(tpl.scene);
    model.scale.setScalar(tpl.scale);
    model.position.y = tpl.yOffset;
    model.rotation.y = Math.PI; // glTF faces +Z; game yaw 0 looks toward -Z
    this.model = model;
    if (this.pivot.isLOD) this.pivot.addLevel(model);
    else this.pivot.add(model);
    const side = team === 0 ? 'friendly' : 'enemy';
    const mats = tpl.materials[side];
    const skinByInverses = new Map();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => mats[m.name || m.uuid] || m) : (mats[o.material.name || o.material.uuid] || o.material);
      o.castShadow = tpl.sunShadows;
      o.receiveShadow = true;
      if (o.isSkinnedMesh) {
        // SkeletonUtils clones the same skin once per clothing mesh. Share
        // its bone texture only within this actor and with the same bone order.
        const sk = o.skeleton, prior = skinByInverses.get(sk.boneInverses);
        if (!prior) skinByInverses.set(sk.boneInverses, sk);
        else if (prior.bones.length === sk.bones.length && prior.bones.every((b, i) => b === sk.bones[i])) {
          o.skeleton = prior;
        }
        if (!player && o.skeleton.update === THREE.Skeleton.prototype.update) bindBotSkin(o.skeleton, this.root);
        // Generous static bounds so off-screen bots are culled (incl. their shadow pass) without
        // re-skinning the bounds every frame.
        o.boundingSphere.radius *= 2.2; // cover extended limbs in the live pose
        o.frustumCulled = true;
      }
    });
    // Perf: the body's ~11 skinned parts cast one merged, simplified shadow (1 shadow draw instead of 11).
    if (tpl.sunShadows) {
      const caster = addMergedShadowProxy(model, 2000);
      tpl.actorShadows?.bind(caster);
    }
    // Keep the regular distance switch for custom rigs or a missing file.
    this._geoLod = this.pivot.isLOD && tpl.actorDetail?.bind(this.pivot, model);
    if (!this._geoLod) {
      this._geoLod = new DistanceLod(model, 0.3, 0.01);
      if (this.pivot.isLOD) bindBodyLod(this.pivot, this.root, this._geoLod);
      else if (tpl.camera) this._geoLod.bindCamera(tpl.camera, this.root);
    }
    this.bones = findBones(model);
    this._addArmbands(mats.__band);
    // Unanimated leaves (pads, pouches, mesh origins) still follow their
    // parents. Leave sockets and ancestors live for partial world updates.
    if (!player) {
      this.root._bodyPivot = this.pivot;
      skipBoneDraws(model);
      this._skinBounds = [];
      const controlled = new Set(Object.values(this.bones));
      model.traverse(node => {
        if (node.isSkinnedMesh) this._skinBounds.push({ mesh: node, live: node.boundingSphere, fallen: new THREE.Sphere() });
        if (node.children.length || !(node.isMesh || node.isBone) || !node.matrixAutoUpdate) return;
        if (controlled.has(node) || tpl.animatedNodes.has(node.name)) return;
        node.updateMatrix();
        node.matrixAutoUpdate = false;
      });
    }

    // ---- animation layers ----
    this.mixer = new THREE.AnimationMixer(model);
    this.lowerActions = {};
    const lower = player ? { ...tpl.lower, ...tpl.playerLower } : tpl.lower;
    for (const [k, c] of Object.entries(lower)) {
      const a = this.mixer.clipAction(c);
      a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0);
      if (GAIT_KEYS.includes(k) || (player && PLAYER_POSE_KEYS.includes(k))) a.timeScale = 0;
      this.lowerActions[k] = a;
    }
    this.mocapActions = [];
    this._moves = {};
    if (tpl.mocap) for (const [kind, set] of Object.entries(tpl.mocap)) for (const [dir, d] of Object.entries(set)) {
      const a = this.mixer.clipAction(d.clip);
      a.play(); a.setEffectiveWeight(0); a.timeScale = 0;
      const m = { kind, dir, a, d, w: 0, target: 0 };
      this.mocapActions.push(m);
      (this._moves[kind] ||= {})[dir] = m;
    }
    this._weighted = this.mocapActions.slice();
    this._moveCount = 0;
    this.upperActions = {};
    for (const [k, c] of Object.entries(tpl.upper)) {
      const a = this.mixer.clipAction(!player && k === 'throw' ? tpl.botThrow : c);
      a.play(); a.setEffectiveWeight(k === 'aim' ? 1 : 0);
      if (k === 'reload' || k === 'throw') a.timeScale = 0;
      this.upperActions[k] = a;
    }
    this.hitAction = this.mixer.clipAction(tpl.hitAdd);
    this.hitAction.blendMode = THREE.AdditiveAnimationBlendMode;
    this.hitAction.setLoop(THREE.LoopOnce, 1); this.hitAction.clampWhenFinished = true;
    this.hitAction.setEffectiveWeight(0);
    this.deathAction = this.mixer.clipAction(tpl.death);
    this.deathAction.setLoop(THREE.LoopOnce, 1); this.deathAction.clampWhenFinished = true;
    this.toppleLoAction = this.mixer.clipAction(tpl.toppleLo);
    this.toppleUpAction = this.mixer.clipAction(tpl.toppleUp);
    this.toppleUpAction.setLoop(THREE.LoopOnce, 1); this.toppleUpAction.clampWhenFinished = true;
    this.proneAction = tpl.prone ? this.mixer.clipAction(tpl.prone) : null;
    this.crawlAction = player && tpl.crawl ? this.mixer.clipAction(tpl.crawl) : null;
    this.proneAmount = this.crawlPhase = this.crawlWeight = 0;

    this.gaitPhase = Math.random();
    this.speedS = 0; this._tvx = 0; this._tvz = 0; this._travel = 0; this._lastX = undefined;
    this.bodyYaw = 0;
    this.yawRate = 0;
    this.twist = 0;
    this.lean = 0;
    this.fwdLean = 0;
    this.prevSpeed = 0;
    this.hitAge = Infinity;
    this.hitBend = V3(); this.hitBendFrom = V3(); this.hitBendTo = V3();
    this.hitNeck = V3(); this.hitNeckFrom = V3(); this.hitNeckTo = V3();
    this.hitDrop = this.hitWeight = 0;
    this.fireKick = 0;
    this.kickRoll = 0;
    // Gait-driven upper body (radians, recomputed each posed frame by _gaitUpper).
    this.gu = { yaw: 0, roll: 0, pitch: 0, shrug: 0, gunYaw: 0, gunPitch: 0, gunRoll: 0 };
    this._pyC = this._pyS = 0; // running estimate of the pelvis yaw's first harmonic over the gait phase
    this._pelvisBins = new Float32Array(32); // pelvis yaw and tilt over the last cycle, 16 phase bins each
    this._fireAge = 9; this.steadyW = 0;
    this.oneShot = null; // { name, t, dur, rate }
    this._toeQ = [0, 1].map(() => ({ base: new THREE.Quaternion(), set: new THREE.Quaternion(), init: false })); // (_toeFlex)
    this._fl = [0, 1].map(() => ({ A: new THREE.Vector3(), AQ: new THREE.Quaternion(), P: new THREE.Vector3(), TA: new THREE.Vector3(), Ap: new THREE.Vector3(), TAp: new THREE.Vector3(), fin: new THREE.Vector3(), vInit: false, arc: 0, hT: 0, minT: 0, anchor: 0, yaw: 0, ay: 0, w: 0, tipLift: 0, ankleVy: 0, onSurface: false, locked: false, step: null, init: false, minH: 0, h: 0, gy: 0, gyT: 0, gx: 1e9, gz: 0 }));
    this._pelvis = 0;
    this.oneShotW = 0;
    this.deadTime = 0;
    this.dying = null;
    this.lastHit = null;
    this.weaponObj = null;
    this.weaponId = null;
    this.muzzleObj = null;
    this.gripLocal = new THREE.Vector3(); // support grip in wrap space
    this.buttLocal = new THREE.Vector3(0, 0.05, 0.25);
    this.boreY = 0.06;
    this.reloadW = 0; // procedural reload blend
    // Per-soldier variation so a squad never moves in lockstep (stance, posture, timing).
    this.stanceYaw = Character.STANCE_YAW + (Math.random() * 2 - 1) * 6 * DEG; // hips vs aim when standing (negative = toward the firing side)
    this.gaitPhase = Math.random();
    this.twistTrim = Character.TWIST_TRIM; // leave the shoulders slightly bladed
    this.rc = { pitch: { x: 0, v: 0 }, yaw: { x: 0, v: 0 }, back: { x: 0, v: 0 } }; // recoil springs
    this.handOff = null; // grip-relative hand rotations, captured from the settled hold
    this.magsDropped = [];
    this.handRelPos = new THREE.Vector3(); this.handRelQ = new THREE.Quaternion(); // gun relative to palm
    this._lodAcc = 0;
    this._strideWarp = 0;
    this._animated = false;
    this._hbFrame = -1;
    this._hb = null;
    this._frame = 0;
  }

  // Only a forced legacy fall uses this pose. Normal clip and forward
  // topple deaths keep all their tracks bound before the match starts.
  get downedAction() { return this._downedAction ??= this.mixer.clipAction(this.tpl.downed); }
  set downedAction(action) { this._downedAction = action; }

  _addArmbands(mat) {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    for (const [arm, fore] of [['lArm', 'lFore'], ['rArm', 'rFore']]) {
      const a = this.bones[arm], f = this.bones[fore];
      if (!a || !f) continue;
      // Work in bone-local space: band axis along the upper arm, 30% toward the elbow.
      const dir = f.position.clone();
      const band = new THREE.Mesh(geo, mat);
      band.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
      band.position.copy(dir).multiplyScalar(0.3);
      band.castShadow = false;
      a.add(band);
      this[arm + 'Band'] = band;
    }
    // Size bands in metres once the world scale is known.
    this.model.updateMatrixWorld(true);
    for (const arm of ['lArm', 'rArm']) {
      const band = this[arm + 'Band'];
      if (!band) continue;
      const ws = this.bones[arm].getWorldScale(_v1).x;
      const r = this.tpl.armRadius;
      band.scale.set(r / ws, 0.06 / ws, r / ws);
    }
  }

  // ---------------- weapon in hand ----------------
  get wallLower() { return this.wallPose?.amount ?? 0; }
  get wallBlocked() { return this.wallPose?.blocked ?? false; }

  attachWeapon(bot) {
    const { id, stats } = bot.weapon, props = this.tpl.botProps;
    // While an optional model is missing, borrow an already prepared visual and its pose.
    const prop = props?.get(stats.model) ?? props?.values().next().value;
    const src = props ? prop?.src : this.tpl.gunModels.src[stats.model];
    if (this.weaponId === id && this._propSource === src && this.weaponObj) { this._resetWeaponParent(); return; }
    if (this.weaponObj) this.weaponObj.parent?.remove(this.weaponObj);
    this.weaponObj = null; this.muzzleObj = null; this.wallPose = null;
    this.mag = this.magHome = this.magGrabLocal = this.magWell = null;
    this.weaponId = id;
    this.handOff = null; this._settle = 0;
    if (this._propSource !== src && this.magsDropped.length) {
      this._retireDroppedMags();
      this.magsDropped.length = 0; // clones belong to the previous visual
    }
    this._propSource = src;
    if (!src || !this.bones.rHand) return;
    const { gun, srcMag, mag } = makeBotProp(src, this.tpl.sunShadows);
    this.tpl.actorShadows?.bind(gun.getObjectByName('shadowProxy'));
    lockBotMaps(src);
    // Steel-tide rifles are authored ~1.75 units long; 0.47 gives real-world length.
    const s = 0.47;
    const detail = !this.player && this.tpl.camera && this.tpl.actorDetail;
    const wrap = detail ? new THREE.LOD() : new THREE.Group();
    if (detail) wrap.addLevel(gun);
    else wrap.add(gun);
    gun.scale.setScalar(s);
    const pose = POSES[prop?.pose ?? stats.pose] || POSES.m4a1;
    const gp = pose.primary, sp = pose.support;
    gun.position.set(-gp[0] * s, -gp[1] * s, -gp[2] * s); // primary grip at the wrap origin
    this.gripLocal.set((sp[0] - gp[0]) * s, (sp[1] - gp[1]) * s, (sp[2] - gp[2]) * s);
    this.weaponObj = wrap;
    const socket = gun.getObjectByName('MuzzleDeviceTip') || gun.getObjectByName('MuzzleSocket');
    wrap.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(gun); // wrap space (wrap is at the origin here)
    // Detachable magazine (kept out of the merged LOD so the left hand can strip and seat it).
    if (mag) {
      src.updateMatrixWorld(true);
      mag.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = true; } });
      _m1.copy(src.matrixWorld).invert().multiply(srcMag.matrixWorld); // magazine in gun space
      _m1.decompose(mag.position, mag.quaternion, mag.scale);
      gun.add(mag);
      // The first-person rig's model (gun units are its FP_K x true-size units): the same seat fit and well.
      const spec = props?.get(stats.model) === prop || !props ? MAG_WELL[stats.model] : null;
      if (spec?.fit) applyMagFit(mag, gun, spec.fit);
      mag.updateMatrixWorld(true);
      const mb = new THREE.Box3().setFromObject(mag);
      this.mag = mag;
      this.magHome = { p: mag.position.clone(), q: mag.quaternion.clone(), s: mag.scale.clone() };
      this.magGrabLocal = new THREE.Vector3((mb.min.x + mb.max.x) / 2, mb.min.y + 0.03, (mb.min.z + mb.max.z) / 2); // wrap space
      // Straight along the well (no AK rock at bot distances), so the palm can lead the magazine exactly.
      this.magWell = spec ? wellOf(mag, new THREE.Matrix4().copy(gun.matrixWorld).invert(), { ...spec, rock: null }) : null;
    }
    const mz = socket ? socket.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, gun.position.y + 0.03, bb.min.z);
    // Butt plate: bore height, rear of the stock (wrap space). The weapon is hung from the shoulder here.
    this.buttLocal.set(0, Math.min(mz.y, bb.max.y) - 0.03, bb.max.z - 0.02);
    this.boreY = mz.y;
    // Preserve the original pose. Match the actual clone, which may be a
    // placeholder for a different loadout while its model is streaming.
    if (gun.name.startsWith('Gun_') && socket) {
      alignEffectOrigin(gun.name.slice(4), gun.worldToLocal(mz));
      gun.localToWorld(mz);
    } else if (!socket || Math.abs(mz.z - bb.min.z) > 0.002) {
      // Cache a local point per source so subsequent bot spawns skip the vertex scan.
      let tip = legacyPropTips.get(src);
      if (!tip) {
        tip = measureEffectOrigin(gun, gun, gun.worldToLocal(mz.clone()), 0.0015 / s);
        legacyPropTips.set(src, tip);
      }
      gun.localToWorld(mz.copy(tip));
    }
    this.muzzleObj = socket || new THREE.Object3D();
    if (!socket) wrap.add(this.muzzleObj);
    this.muzzleObj.position.copy(this.muzzleObj.parent.worldToLocal(mz));
    if (!this.player) this.wallPose = new WallPose(this.mag ? bb.expandByObject(this.mag) : bb);
    if (detail) detail.bind(wrap, wrap);
    this.root.add(wrap);
    this._resetWeaponParent();
  }

  _resetWeaponParent() {
    const w = this.weaponObj;
    if (!w) return;
    if (w.parent !== this.root) { w.parent?.remove(w); this.root.add(w); }
    w.visible = true;
    this.drop = null;
  }

  muzzleWorld(bot, target = new THREE.Vector3()) {
    if (!this.muzzleObj || !this.weaponObj?.visible) return null;
    this.muzzleObj.updateWorldMatrix(true, false);
    return target.setFromMatrixPosition(this.muzzleObj.matrixWorld);
  }

  // ---------------- events ----------------
  onSpawn(bot) {
    if (this.dying?.mode === 'ragdoll') {
      for (const { mesh, live } of this._skinBounds) mesh.boundingSphere = live;
    }
    this.lastHit = null;
    this.deadTime = 0; this._hidden = false;
    this.root._settled = this.root._drawnSettled = false;
    this.wallPose?.reset();
    this.root._drawFrame = this.root._poseFrame = this.root._heldFrame = undefined;
    this._resetFootContacts();
    this.dying = null;
    this.mixer.stopAllAction();
    this.proneAmount = this.crawlPhase = this.crawlWeight = 0;
    if (this.crawlAction) {
      this.proneAction.reset().play().setEffectiveWeight(0);
      this.crawlAction.reset().play().setEffectiveWeight(0);
      this.crawlAction.timeScale = 0;
    }
    for (const [k, a] of Object.entries(this.lowerActions)) {
      a.reset().play();
      a.setEffectiveWeight(k === 'idle' ? 1 : 0);
      if (GAIT_KEYS.includes(k) || (this.player && PLAYER_POSE_KEYS.includes(k))) a.timeScale = 0;
    }
    for (const m of this.mocapActions) { m.a.reset().play(); m.a.setEffectiveWeight(0); m.a.timeScale = 0; m.w = 0; }
    for (const [k, a] of Object.entries(this.upperActions)) { a.reset().play(); a.setEffectiveWeight(k === 'aim' ? 1 : 0); if (k === 'reload' || k === 'throw') a.timeScale = 0; }
    this.hitAction.stop(); this.hitAction.setEffectiveWeight(0);
    this.oneShot = null; this.oneShotW = 0;
    this.hitAge = Infinity; this.hitWeight = this.hitDrop = 0;
    this.hitBend.setScalar(0); this.hitNeck.setScalar(0);
    this.fireKick = 0;
    this.dblend?.reset(); this._dbSig = undefined; this._procSaved = false;
    this.bodyYaw = bot ? bot.yaw + this.stanceYaw : 0;
    this.twist = 0; this.lean = 0; this.fwdLean = 0; this.yawRate = 0;
    this._pyC = this._pyS = 0; this._pelvisYaw = this._pelvisTilt = undefined; this._fireAge = 9; this.steadyW = 0;
    this.speedS = 0; this._tvx = 0; this._tvz = 0; this._travel = 0; this._lastX = undefined;
    this.root.visible = true;
    this.root.rotation.set(0, this.bodyYaw, 0);
    this.pivot.position.set(0, 0, 0);
    this.pivot.quaternion.identity();
    this.model.position.set(0, this.tpl.yOffset, 0);
    this._lodAcc = 1; // first update after spawn always samples a pose
    this._strideWarp = 0;
    this._resetWeaponParent();
  }

  onFire(bot) {
    this.fireKick = 1;
    this._fireAge = 0;
    this.kickRoll = (Math.random() * 2 - 1);
    // Recoil impulses on the weapon root (critically damped springs; the IK'd arms ride along).
    const st = bot?.weapon?.stats;
    const heavy = st ? (st.pellets > 1 ? 2.2 : st.cls === 'Sniper Rifle' || st.cls === 'Marksman Rifle' ? 1.8 : st.cls === 'SMG' ? 0.7 : 1) : 1;
    const r = this.rc;
    r.pitch.v += 1.5 * heavy * (0.8 + 0.4 * Math.random());
    r.yaw.v += (Math.random() * 2 - 1) * 0.9 * heavy;
    r.back.v += 0.9 * heavy;
  }

  onHit(bot, info) {
    this.lastHit = info || null;
    // Damage is applied before this callback. Keep the final contact for
    // the fall, and treat simultaneous contacts as one living reaction.
    if (bot?.alive === false || bot?.health <= 0 || this.hitAge === 0) return;
    const strength = this.hitAge < FLINCH_RESET ? 0.6 : 1;
    const { dir, point, part } = info || {};
    const axis = _v1.set(dir?.z ?? 0, 0, -(dir?.x ?? 0)); // up × travel
    if (axis.lengthSq() > 1e-6) axis.normalize();
    else axis.set(Math.cos(this.bodyYaw), 0, -Math.sin(this.bodyYaw));

    // Start a fresh arc at the current pose. Even a reversal between
    // consecutive hits should neither snap the torso nor stack rotations.
    this.hitBendFrom.copy(this.hitBend);
    this.hitNeckFrom.copy(this.hitNeck);
    this.hitDropFrom = this.hitDrop;
    const bend = part === 'legs' ? 6 : part === 'arms' || part === 'head' ? 8 : 11;
    this.hitBendTo.copy(axis).multiplyScalar(bend * DEG * strength);
    this.hitNeckTo.copy(axis).multiplyScalar((part === 'head' ? 9 : 2) * DEG * strength);
    this.hitDropTo = part === 'legs' ? 0.055 * strength : 0;
    if (part === 'arms' && point && bot?.position) {
      const offset = _v2.subVectors(point, bot.position).dot(axis);
      this.hitBendTo.y = -clamp(offset / 0.22, -1, 1) * 10 * DEG * strength;
    }
    this.hitAge = 0;
    this.hitAction.reset().play();
  }

  _updateFlinch(dt) {
    this.hitAge += dt;
    const attack = smooth(Math.min(1, this.hitAge / FLINCH_PEAK));
    const recovery = 1 - smooth(clamp((this.hitAge - FLINCH_PEAK) / (FLINCH_END - FLINCH_PEAK), 0, 1));
    this.hitBend.lerpVectors(this.hitBendFrom, this.hitBendTo, attack).multiplyScalar(recovery);
    this.hitNeck.lerpVectors(this.hitNeckFrom, this.hitNeckTo, attack).multiplyScalar(recovery);
    this.hitDrop = THREE.MathUtils.lerp(this.hitDropFrom, this.hitDropTo, attack) * recovery;
    this.hitWeight = attack * recovery;
  }

  onThrow() { this.playUpper('throw', 1.15); }

  playUpper(name, rate = 1) {
    const a = this.upperActions[name];
    if (!a) return;
    this.oneShot = { name, t: 0, dur: a.getClip().duration, rate };
  }

  // ---------------- per frame ----------------
  update(dt, bot) {
    dt = dt > 0 ? Math.min(dt, 0.1) : 0; // never step backwards (first-frame dt can be negative)
    // Detached props still move when the pose is skipped or the body has fallen.
    if (this.magsDropped.length) this._updateDroppedMags(dt);
    const root = this.root;
    this._frame++;
    root._poseFrame = root._heldFrame = undefined;
    if (!bot.alive) { this._updateDead(dt, bot); return; }
    root.position.copy(bot.position);
    root.position.y += bot.jumpY || 0;
    if (this.hitAge < FLINCH_RESET) this._updateFlinch(dt);
    root.position.y -= this.hitDrop;

    // --- Body yaw (legs follow movement, upper body twists toward the aim) ---
    const v = bot.velocity;
    const speed = Math.hypot(v.x, v.z);
    const prone = this.proneAmount = this.crawlAction ? smoothstep(clamp(bot.proneAmount ?? (bot.prone ? 1 : 0), 0, 1)) : 0;
    // Actual ground travel (crowd corrections and accelerations included) drives the stride wheel and the
    // travel direction, so planted feet track the root exactly; bot.velocity is smoothed and lags it.
    if (dt > 0) {
      // The local player's mesh sits behind the camera. Turning or changing posture moves
      // that visual offset without taking an actual step.
      const pos = bot.travelPosition || bot.position;
      let tx = 0, tz = 0;
      if (this._lastX !== undefined) {
        tx = pos.x - this._lastX; tz = pos.z - this._lastZ;
        if (tx * tx + tz * tz > 1) { // teleport
          tx = tz = this._tvx = this._tvz = this._travel = 0;
          this._resetFootContacts();
        }
      }
      this._lastX = pos.x; this._lastZ = pos.z;
      const kt = 1 - Math.exp(-30 * dt);
      this._tvx += (tx / dt - this._tvx) * kt; this._tvz += (tz / dt - this._tvz) * kt;
      this._travel += Math.hypot(this._tvx, this._tvz) * dt;
    }
    // Locomotion follows the root's real motion as soon as it moves (bot.velocity is smoothed twice and
    // lags starts / sharp turns, which left the idle pose gliding with the root).
    this.speedS = damp(this.speedS, Math.max(speed, Math.hypot(this._tvx, this._tvz)), 14, dt);
    const sp = this.speedS;
    const aimYaw = bot.yaw;
    const useTv = Math.hypot(this._tvx, this._tvz) > speed, mvx = useTv ? this._tvx : v.x, mvz = useTv ? this._tvz : v.z;
    let moveYaw = sp > 0.25 ? Math.atan2(-mvx, -mvz) : aimYaw;
    // Legs run along the movement (forward gait) or against it (backpedal). Clearly forward / clearly
    // backward movement decides by itself; for strafes either works, so keep whichever needs the least
    // hip rotation — ADAD strafing then reads as stepping back and forth, not a body spinning 180°.
    const relF = Math.abs(wrapPi(moveYaw - aimYaw));
    if (sp <= 0.25) this.backward = false;
    else if (relF < 65 * DEG) this.backward = false;
    else if (relF > 115 * DEG) this.backward = true;
    else {
      const costF = Math.abs(wrapPi(moveYaw - this.bodyYaw)), costB = Math.abs(wrapPi(moveYaw + Math.PI - this.bodyYaw));
      if (this.backward ? costF + 0.5 < costB : costB + 0.5 < costF) this.backward = !this.backward;
    }
    if (this.backward) moveYaw += Math.PI;
    // Bladed stance: standing, the hips sit ~30° to the firing side of the aim line (TC 3-22.9);
    // moving, the legs follow the travel direction.
    const stance = this.stanceYaw * (1 - clamp(sp / 1.5, 0, 1));
    let targetBody = sp > 0.25 ? moveYaw + stance : this._idleBodyYaw(aimYaw + stance);
    // With directional mocap cycles the hips stay on the aim (slightly bladed) and the legs pick the
    // walk direction from the blend space; only fast running turns the body into the travel line.
    if (this.tpl.mocap) {
      // The run cycle is forward-only: retreating fast stays in the 4-way regime (jog-back cycle) instead
      // of playing the run backwards (moonwalk).
      const runTarget = sp > 2.15 + (this.runMode ? -0.25 : 0.25) && relF < (this.runMode ? 125 : 105) * DEG;
      this.runMode = runTarget;
      // The forward run stays active through a wide strafe. Never flip its
      // playback while waiting to switch to the dedicated backpedal cycle.
      if (!this.player && runTarget && this.backward) {
        this.backward = false;
        targetBody = moveYaw - Math.PI + stance;
      }
      if (!this.runMode) {
        this.backward = false;
        // A walking rifleman squares his hips to the travel line and keeps the blade in the chest.
        // Holding the standing blade turns a straight walk into a 10° crab, mixing a sidestep (with
        // its own leading leg) into every forward step: one leg reaches further than the other.
        const blade = this.stanceYaw * 0.35 * (1 - smoothstep(clamp((sp - 0.25) / 0.5, 0, 1)));
        targetBody = sp > 0.25 ? aimYaw + blade : this._idleBodyYaw(aimYaw + stance);
        if (sp > 1.2) {
          // Jog speeds: line the hips up with the travel line (forward or backpedal, ≤85°) so the jog
          // cycles apply cleanly; the chest twist keeps the weapon on the aim.
          const rel = wrapPi(Math.atan2(-mvx, -mvz) - aimYaw);
          // Forward under 60°, backpedal over 120°; in between keep whichever needs less hip rotation
          // (a lateral reversal switches jog-forward ↔ backpedal instead of swinging the hips 170°).
          if (Math.abs(rel) < 60 * DEG) this._alBack = false;
          else if (Math.abs(rel) > 120 * DEG) this._alBack = true;
          else {
            const cur = wrapPi(this.bodyYaw - aimYaw - blade);
            const dF = Math.abs(wrapPi(clamp(rel, -85 * DEG, 85 * DEG) - cur)), dB = Math.abs(wrapPi(clamp(wrapPi(rel - Math.PI), -85 * DEG, 85 * DEG) - cur));
            if (this._alBack ? dF + 25 * DEG < dB : dB + 25 * DEG < dF) this._alBack = !this._alBack;
          }
          const al = this._alBack ? wrapPi(rel - Math.PI) : rel;
          const jogBlend = clamp((sp - 1.2) / 0.5, 0, 1);
          // Fade out the idle hip bias as the feet line up with the jog.
          let alignment = clamp(al, -85 * DEG, 85 * DEG);
          if (!this.player && sp > 1.6) {
            const square = clamp(al, -90 * DEG, 90 * DEG) - blade;
            alignment += (square - alignment) * smoothstep(clamp((sp - 1.6) / 0.1, 0, 1));
          }
          targetBody += alignment * jogBlend;
        }
      }
    }
    if (bot.motion?.yaw != null) targetBody = bot.motion.yaw;
    if (prone) targetBody += wrapPi(aimYaw - targetBody) * prone;
    const prevBody = this.bodyYaw;
    // At a run/backpedal switch the two hip headings can be half a turn
    // apart. Turn bots through their aim line so the neck stays upright.
    const dy = this.player ? wrapPi(targetBody - prevBody)
      : wrapPi(targetBody - aimYaw) - wrapPi(prevBody - aimYaw);
    const maxTurn = sp < 0.3 && this._footLockOn ? 5 : 8.4; // hips pivot ≤ ~480°/s (≤ ~290°/s stepping in place)
    const turn = clamp(dy * Math.min(1, dt * (sp > 0.25 ? 9 : 6)), -maxTurn * dt, maxTurn * dt);
    this.bodyYaw = wrapPi(this.bodyYaw + turn);
    if (bot.proneBack) {
      // The prone head projects ahead of the hips. Offset along this frame's capped
      // body heading so the head stays below the camera even during a fast turn.
      root.position.x += Math.sin(this.bodyYaw) * bot.proneBack;
      root.position.z += Math.cos(this.bodyYaw) * bot.proneBack;
    }
    this.yawRate = damp(this.yawRate, turn / Math.max(dt, 1e-4), 8, dt);
    // Chest follows the aim with a human turn-rate cap (≤ ~500°/s), legs absorb the rest.
    const chestT = this.bodyYaw + clamp(wrapPi(aimYaw - this.bodyYaw) + this.twistTrim, -100 * DEG, 100 * DEG);
    const chestNow = prevBody + this.twist; // last frame's chest (the legs' turn this frame must not drag it)
    const dc = wrapPi(chestT - chestNow), maxStep = 8.0 * dt; // ≤ ~460°/s
    this.twist = clamp(wrapPi(chestNow + clamp(dc * Math.min(1, dt * 16), -maxStep, maxStep) - this.bodyYaw), -100 * DEG, 100 * DEG);
    const tvs = Math.hypot(this._tvx, this._tvz);
    this.velRel = sp > 0.05 ? wrapPi((tvs > 0.25 ? Math.atan2(-this._tvx, -this._tvz) : Math.atan2(-v.x, -v.z)) - this.bodyYaw) : 0; // travel direction relative to the legs
    // Lean into turns and with acceleration (small, speed-scaled).
    const accel = (sp - this.prevSpeed) / Math.max(dt, 1e-4);
    this.prevSpeed = sp;
    this.lean = damp(this.lean, clamp(this.yawRate * sp * 0.035, -0.2, 0.2), 6, dt);
    this.fwdLean = damp(this.fwdLean, clamp(accel * 0.012 + sp * 0.012 * (this.backward ? -0.5 : 1), -0.08, 0.14), 5, dt);
    // The slide clip already pitches the body back. Run lean would drive the extended foot into the ground.
    const gaitLean = (1 - (this.lowerActions.slide?.getEffectiveWeight() ?? 0)) * (1 - prone);
    // On a direction change the hips are already rotating under the chest.
    // Limit the extra tilt at the feet so the head stays over the stride.
    const turnLean = this.player ? 1 : 0.55 * (1 - 0.5 * bot.crouch);
    root.rotation.set(-this.fwdLean * gaitLean * turnLean, this.bodyYaw, this.lean * gaitLean * turnLean);

    this.fireKick = Math.max(0, this.fireKick - dt * 12);
    this._fireAge += dt;

    // --- LOD: distant / off-screen bots animate at a reduced rate ---
    this._lodAcc += dt;
    this.updatePose(bot);
  }

  /** Can also be called on reveal, after the camera moves but before drawing the bot. */
  updatePose(bot) {
    // A reveal can resample between camera passes. Require a draw since
    // the last sample, as a hidden pose can finish without a full traversal.
    const drawn = this.root._drawFrame !== undefined;
    this.root._drawFrame = this.root._poseFrame = this.root._heldFrame = undefined;
    const wasHidden = this._hidden;
    const interval = this._lodInterval(bot);
    if (this._hidden && !wasHidden) {
      this.wallPose?.reset();
      // Hidden poses skip IK. Their old planted feet and blend velocities are no longer valid
      // when the bot returns, potentially several metres from its last visible position.
      this._resetFootContacts();
      this.dblend?.reset();
    }
    if (this._lodAcc < interval && !(wasHidden && !this._hidden)
        && (this._hidden || !this.wallPose?.needsPose(bot.game?.physics?.world, this.root, this.weaponObj))) {
      if (drawn) this.root._heldFrame = bot.game?.frame;
      this._matrixFrame = -1; // lazy refresh by the renderer or hitboxes
      return;
    }
    const adt = Math.min(this._lodAcc, 0.25);
    this._lodAcc = 0;
    this._animate(adt, bot, this.speedS);
    this._afterPose(bot);
  }

  _idleBodyYaw(aimYaw) {
    // Standing still the feet only re-plant when the aim drifts far from them (no constant pivoting).
    const d = wrapPi(aimYaw - this.bodyYaw);
    if (Math.abs(d) > 60 * DEG || this._turningInPlace) {
      this._turningInPlace = Math.abs(d) > 8 * DEG;
      return aimYaw;
    }
    return this.bodyYaw;
  }

  _lodInterval(bot) {
    this._hidden = false;
    if (this.tpl.forceFullRate) return 0; // QA / tooling: every bot, every frame
    const cam = bot.game?.renderer?.camera;
    if (!cam) return 0;
    const dx = bot.position.x - cam.position.x, dy = bot.position.y - cam.position.y, dz = bot.position.z - cam.position.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (!this.tpl.camera) this._geoLod?.update(Math.sqrt(d2) * Math.tan(cam.fov * DEG * 0.5));
    const occluded = !!this._occHidden; // BotOcclusion stores the hidden meshes on the Character
    if (d2 < 15 * 15 && !occluded) return 0; // close: every frame
    const d = Math.sqrt(d2);
    // The game updates its shared eye once per frame. Standalone actors can
    // be driven by a camera that moved since the last render.
    if (this.tpl.camera !== cam) cam.updateWorldMatrix(true, false);
    if (occluded || !inPoseView(cam, bot.position)) { this._hidden = true; return d < 30 ? 1 / 15 : 1 / 8; } // off-screen / occluded: no IK, low rate
    const k = d * Math.tan(cam.fov * DEG * 0.5); // apparent-size metric (zoom aware)
    if (k < 12) return 1 / 30;
    if (k < 24) return 1 / 20;
    return 1 / 12;
  }

  /**
   * three's PropertyMixer only writes a bone when the sampled value differs from what it wrote last
   * time, so procedural edits would accumulate on constant poses. Save the post-mixer locals of every
   * bone we touch and restore them before the next mixer update.
   */
  _saveProc() {
    const bs = this._procBones || (this._procBones = ['hips', 'lUp', 'lLeg', 'lFoot', 'rUp', 'rLeg', 'rFoot', 'spine', 'spine1', 'spine2', 'neck', 'head', 'lSh', 'rSh', 'lArm', 'lFore', 'lHand', 'rArm', 'rFore', 'rHand'].map((k) => this.bones[k]).filter(Boolean));
    const sv = this._procSave || (this._procSave = bs.map(() => new THREE.Quaternion()));
    for (let i = 0; i < bs.length; i++) sv[i].copy(bs[i].quaternion);
    if (this.bones.hips) (this._hipsSave ||= new THREE.Vector3()).copy(this.bones.hips.position); // pelvis drops move it
    this._procSaved = true;
  }

  _restoreProc() {
    if (!this._procSaved) return;
    const bs = this._procBones, sv = this._procSave;
    // Quaternion.copy also recomputes the bone's Euler angles. Skip only
    // exact matches so even small procedural offsets are restored.
    for (let i = 0; i < bs.length; i++) {
      const q = bs[i].quaternion;
      if (!q.equals(sv[i])) q.copy(sv[i]);
    }
    if (this._hipsSave) this.bones.hips.position.copy(this._hipsSave);
    this._procSaved = false;
  }

  // Keep stride accumulation in selection order. A missing crouch cycle
  // contributes to the corresponding walk, so add that action only once.
  _addMove(m, weight) {
    if (!weight) return;
    if (!m.target) this._weighted[this._moveCount++] = m;
    m.target += weight;
  }

  _animate(dt, bot, sp) {
    const tpl = this.tpl, gait = tpl.gait;
    this._restoreProc();
    const prone = this.proneAmount, upright = 1 - prone;
    if (this.crawlAction) {
      this.crawlWeight = damp(this.crawlWeight, clamp((sp - 0.04) / 0.45, 0, 1), 13, dt);
      if (prone && bot.groundContact !== false) {
        // Use real displacement, independent of the shuffle used for standing turns.
        const reverse = Math.cos(this.velRel) < -0.5;
        this.crawlPhase += (reverse ? -1 : 1) * this._travel / MOVE.crawlCycle;
        this.crawlPhase -= Math.floor(this.crawlPhase);
      }
      this.crawlAction.time = this.crawlPhase;
      this.crawlAction.setEffectiveWeight(prone * this.crawlWeight);
      this.proneAction.setEffectiveWeight(prone * (1 - this.crawlWeight));
    }
    // Turning on the spot: shuffle the feet (drive the walk cycle from the turn rate) instead of
    // pivoting on planted soles.
    const sp0 = sp;
    if (sp < 0.3 && !this._footLockOn) sp = Math.max(sp, clamp(Math.abs(this.yawRate) * 0.32 - 0.15, 0, 1.1)); // (foot lock steps instead)
    const travel = this._travel + (sp - sp0) * dt; // real ground travel + the turn shuffle's virtual steps
    this._travel = 0;
    const c = clamp(bot.crouch, 0, 1);

    // --- Lower body weights by speed (standing: idle → walk → run → sprint; crouched: idle → walk) ---
    const W = this._w || (this._w = {});
    for (const k in this.lowerActions) W[k] = 0;
    const vw = gait.walk.speed, vr = gait.run.speed, vs = gait.sprint.speed, vc = gait.crouchWalk.speed;
    const st = 1 - c;
    if (sp < 0.15) W.idle = st;
    else if (sp < vw) { const k = clamp((sp - 0.15) / (vw * 0.6), 0, 1); W.idle = st * (1 - k); W.walk = st * k; }
    else if (sp < vr) { const k = (sp - vw) / (vr - vw); W.walk = st * (1 - k); W.run = st * k; }
    else if (sp < vs) { const k = (sp - vr) / (vs - vr); W.run = st * (1 - k); W.sprint = st * k; }
    else W.sprint = st;
    const kc = clamp((sp - 0.1) / (vc * 0.5), 0, 1);
    W.crouchIdle = c * (1 - kc); W.crouchWalk = c * kc;
    // Mocap regime: replace the walking part of the standing / crouched blend with directional cycles.
    const set = this._moves;
    for (let i = 0; i < this._moveCount; i++) this._weighted[i].target = 0;
    this._moveCount = 0;
    if (this.mocapActions.length) {
      const mocapK = this.runMode ? clamp(1 - (sp - 1.9) / 0.5, 0, 1) : 1; // fade to the run cycle at speed
      const moveK = clamp((sp - 0.12) / 0.45, 0, 1);
      const stand = (1 - c) * moveK * mocapK, crouchM = c * moveK;
      {
        const mv = W.walk + W.run + W.sprint;
        const legacyMove = (1 - c) * moveK * (1 - mocapK);
        const slow = set.run2?.F, run = set.run?.F;
        if (slow && run) {
          // Running uses mocap runs (realistic ~8 cm hip bob, short flight) instead of the cartoon
          // bounding UAL jog/sprint: Neutral FR → Rushed FR by speed, played at stride-matched rate.
          W.walk = W.run = W.sprint = 0;
          const kr = clamp((sp - slow.d.speed) / Math.max(0.1, run.d.speed - slow.d.speed), 0, 1);
          if (legacyMove > 0) { this._addMove(slow, legacyMove * (1 - kr)); this._addMove(run, legacyMove * kr); }
        } else if (mv > 1e-4) { const f = legacyMove / mv; W.walk *= f; W.run *= f; W.sprint *= f; }
        else { W.walk = W.run = W.sprint = 0; W.run = legacyMove; }
        W.idle = (1 - c) * (1 - moveK);
        W.crouchIdle = c * (1 - moveK); W.crouchWalk = 0;
        // 4-way direction weights (F=0, L=+90°, B=180°, R=-90°)
        const a = ((this.velRel / (Math.PI / 2)) % 4 + 4) % 4, i0 = Math.floor(a) % 4, i1 = (i0 + 1) % 4, f = a - Math.floor(a);
        const jog = clamp((sp - 1.15) / 0.6, 0, 1);
        for (let i = 0; i < DIRECTIONS.length; i++) {
          const weight = i === i0 ? 1 - f : i === i1 ? f : 0;
          if (!weight) continue;
          const d = DIRECTIONS[i], wd = weight * stand;
          if (set.jog?.[d] && jog > 0) {
            this._addMove(set.jog[d], wd * jog);
            this._addMove(set.walk[d], wd * (1 - jog));
          } else this._addMove(set.walk[d], wd);
          if (crouchM > 0) this._addMove(set.crouch?.[d] || set.walk[d], weight * crouchM);
        }
      }
    }
    const motion = bot.motion;
    const pose = motion ? motion.clip : 'jump';
    const poseWeight = motion?.weight ?? clamp((bot.jumpY || 0) / 0.18, 0, 1);
    if (poseWeight > 0 && this.lowerActions[pose]) {
      for (const k in W) W[k] *= 1 - poseWeight;
      W[pose] = poseWeight;
      for (let i = 0; i < this._moveCount; i++) this._weighted[i].target *= 1 - poseWeight;
      if (motion) {
        const a = this.lowerActions[pose];
        a.time = motion.phase * a.getClip().duration;
      }
    }

    // --- Shared gait phase, advanced by distance travelled ---
    let wsum = 0, stride = 0;
    for (const k of GAIT_KEYS) { wsum += W[k]; stride += W[k] * gait[k].stride; }
    for (let i = 0; i < this._moveCount; i++) {
      const m = this._weighted[i];
      wsum += m.target; stride += m.target * m.d.stride;
    }
    if (wsum > 1e-3 && bot.groundContact !== false) {
      stride /= wsum;
      const advance = travel / Math.max(0.3, stride);
      if (!this.player && this.mocapActions.length) {
        // Short backpedal and sideways clips cannot keep scaling up with
        // travel speed. One cycle contains two footfalls.
        const fast = this._moves.run?.F?.target ?? 0;
        const rate = 2.1 + 0.3 * fast;
        const phase = this.gaitPhase - this._strideWarp + Math.min(advance, dt * rate);
        // A sprint lengthens the flight phase. Pass through the two foot
        // plants at the original travel speed so the boots keep their grip.
        // Advance fastest at each mid-support (left, then right half a cycle later) and slowest in flight.
        const stretch = fast * clamp(sp / (rate * stride) - 1, 0, 0.65);
        const mid = this._moves.run?.F?.d.support ?? 0.17;
        this._strideWarp = stretch ? stretch * Math.sin(4 * Math.PI * (phase - mid)) / (4 * Math.PI) : 0;
        this.gaitPhase = phase + this._strideWarp;
      } else this.gaitPhase += advance * (this.backward ? -1 : 1);
      this.gaitPhase -= Math.floor(this.gaitPhase);
    }
    // Weights glide toward their targets (no frame-to-frame pops), then renormalise the layer to 1.
    const lam = 1 - Math.exp(-(bot.groundContact === false ? 20 : 14) * dt);
    let tot = 0;
    for (const k in this.lowerActions) { const a = this.lowerActions[k]; const w = a.getEffectiveWeight(); W[k] = w + (W[k] - w) * lam; tot += W[k]; }
    for (const m of this.mocapActions) { const w = m.a.getEffectiveWeight(); m.w = w + (m.target - w) * lam; tot += m.w; }
    const norm = tot > 1e-4 ? upright / tot : 1;
    for (const k in W) W[k] *= norm;
    for (const m of this.mocapActions) m.w *= norm;
    for (const k in this.lowerActions) {
      const a = this.lowerActions[k];
      a.setEffectiveWeight(sampledWeight(W[k], this.player));
      if (gait[k]) { const p = this.gaitPhase + gait[k].offset; a.time = (p - Math.floor(p)) * gait[k].dur; }
    }
    for (const m of this.mocapActions) {
      const w = m.w < 1e-3 ? 0 : m.w;
      m.a.setEffectiveWeight(w);
      if (w > 0) m.a.time = this.gaitPhase * m.d.dur;
    }

    // --- Upper body: aim stance + one-shots (reload / throw) ---
    const w = bot.weapon;
    // (Reloads are procedural: the weapon stays on the shoulder and the left hand runs the magazine
    // path by IK — see _placeWeapon / _reloadHand.)
    let osw = 0;
    for (const k of ['reload', 'throw']) this.upperActions[k].setEffectiveWeight(0);
    if (this.oneShot) {
      const o = this.oneShot;
      o.t += dt * o.rate;
      if (o.t >= o.dur) this.oneShot = null;
      else {
        const a = this.upperActions[o.name];
        a.time = o.t;
        osw = Math.min(1, o.t / 0.15, (o.dur - o.t) / 0.25);
        a.setEffectiveWeight(osw * upright);
      }
    }
    this.oneShotW = osw;
    // (crouch upper pose glides like the lower layer)
    const ua = this.upperActions.aim, uc = this.upperActions.aimCrouch, lamU = 1 - Math.exp(-14 * dt);
    let wa = ua.getEffectiveWeight(), wc = uc.getEffectiveWeight();
    wa += ((1 - c) * (1 - osw) - wa) * lamU; wc += (c * (1 - osw) - wc) * lamU;
    const sU = (wa + wc) > 1e-4 ? (1 - osw) / (wa + wc) : 1;
    ua.setEffectiveWeight(sampledWeight(wa * sU * upright, this.player));
    uc.setEffectiveWeight(sampledWeight(wc * sU * upright, this.player));
    this.hitAction.setEffectiveWeight(this.hitWeight * 0.25);
    this.mixer.update(dt);
    this._animated = true;
    this._animDt = dt;
  }

  /**
   * Upper body over the gait cycle, from the legs as posed this frame (bots only; the player's body
   * keeps the clip). Writes this.gu (radians):
   *   yaw, roll  added to the spine so the thorax turns against the pelvis (leading it slightly; Preece
   *              et al. 2016) and dips toward the stance side, instead of riding the pelvis;
   *   pitch      forward lean with speed plus the trunk flexing as each step loads;
   *   shrug      clavicle elevation (negative = shoulders drop under the rifle at loading);
   *   gun*       what the rifle takes of that: the arms absorb most of it, so the muzzle traces a small
   *              figure-8 (yaw once per stride, pitch once per step) that grows with speed.
   * Aiming steadies the trunk and nearly freezes the gun; firing freezes it.
   */
  _gaitUpper(bot, prone) {
    const gu = this.gu, b = this.bones, dt = this._animDt || 1 / 60;
    gu.yaw = gu.roll = gu.pitch = gu.shrug = gu.gunYaw = gu.gunPitch = gu.gunRoll = 0;
    if (this.player || !b.lUp || !b.rUp) return gu;
    // Pelvic rotation and obliquity from the hip joints, about their running means. The spine inherits
    // both from the hips, so they are cancelled before the thorax gets its own motion.
    const l = b.lUp.matrixWorld.elements, r = b.rUp.matrixWorld.elements;
    const swing = wrapPi(Math.atan2(l[14] - r[14], r[12] - l[12]) - this.bodyYaw);
    const tilt = Math.atan2(l[13] - r[13], Math.hypot(r[12] - l[12], r[14] - l[14])); // + = left hip higher
    const reset = this._pelvisYaw === undefined || Math.abs(swing - this._pelvisYaw) > 0.6 || Math.abs(tilt - this._pelvisTilt) > 0.4;
    this._pelvisYaw = reset ? swing : damp(this._pelvisYaw, swing, 1.5, dt);
    this._pelvisTilt = reset ? tilt : damp(this._pelvisTilt, tilt, 1.5, dt);
    // Locomotion weight and the left foot's loading phase (heel-contact centre), blended over the active cycles.
    let w = 0, sc = 0, ss = 0;
    for (const m of this.mocapActions) {
      if (m.w < 0.001) continue;
      const a = 2 * Math.PI * (m.d.load ?? m.d.support ?? 0.17);
      w += m.w; sc += m.w * Math.cos(a); ss += m.w * Math.sin(a);
    }
    const sp = this.speedS, th = 2 * Math.PI * this.gaitPhase;
    const mid = w > 0.001 ? Math.atan2(ss, sc) : 2 * Math.PI * 0.17;
    const move = smoothstep(clamp((sp - 0.3) / 0.6, 0, 1)) * Math.min(1, w) * (1 - prone);
    // While walking, the means come from the last cycle sampled over the gait phase (a running average
    // lets a quarter of a slow stride's rotation through); standing, from the running average.
    const bins = this._pelvisBins, bi = Math.floor(this.gaitPhase * 16) % 16;
    if (reset) { bins.fill(swing, 0, 16); bins.fill(tilt, 16); }
    bins[bi] = swing; bins[16 + bi] = tilt;
    let my = 0, mt = 0;
    for (let i = 0; i < 16; i++) { my += bins[i]; mt += bins[16 + i]; }
    const oy = clamp(swing - (my / 16 * move + this._pelvisYaw * (1 - move)), -0.3, 0.3);
    const ot = clamp(tilt - (mt / 16 * move + this._pelvisTilt * (1 - move)), -0.2, 0.2);
    // First harmonic of the pelvic rotation over the gait phase (~0.5 s memory): its phase is what the
    // thorax opposes, whatever the blend of cycles (forward, backpedal, sidestep).
    const k = 1 - Math.exp(-2 * dt), c = Math.cos(th), s = Math.sin(th);
    this._pyC += (2 * oy * c - this._pyC) * k;
    this._pyS += (2 * oy * s - this._pyS) * k;
    // Steadiness: shouldered at the ready, more so while firing (the shooter drives the gun onto the aim).
    const alert = bot.aimUp !== false;
    this.steadyW = damp(this.steadyW, alert ? (this._fireAge < 0.6 ? 1 : 0.75) : 0, 8, dt);
    const steady = this.steadyW, torso = 1 - 0.5 * steady, gunK = (1 - steady) * (1 - this.oneShotW);
    const crouch = 1 - 0.3 * this.crouchMove;
    // Thorax yaw (world): opposed to the pelvis, leading it by 30° walking → 50° running.
    const amp = Math.hypot(this._pyC, this._pyS);
    const lead = (30 + 20 * clamp((sp - 1.2) / 2.1, 0, 1)) * DEG;
    const wave = amp > 1e-4 ? -(this._pyC * Math.cos(th + lead) + this._pyS * Math.sin(th + lead)) / amp : 0;
    const fwd = Math.abs(Math.cos(this.velRel || 0)); // sidesteps barely rotate the trunk
    const yawT = ubAmp(UB.yaw, sp) * wave * smoothstep(clamp(amp / (1.5 * DEG), 0, 1)) * (0.35 + 0.65 * fwd) * move * torso * crouch;
    // Thorax roll (world, + = left shoulder higher): the stance-side shoulder dips, deepest at mid-support.
    const rollT = -ubAmp(UB.roll, sp) * Math.cos(th - mid) * move * torso * crouch;
    gu.yaw = yawT - oy * (1 - prone);
    gu.roll = rollT - ot * (1 - prone);
    // Trunk flexion: lean with speed, plus a flex at each loading (twice per stride).
    const load = Math.cos(2 * (th - mid));
    gu.pitch = (ubAmp(UB.lean, sp) + ubAmp(UB.pitch, sp) * load * torso) * move * (1 - 0.6 * this.crouchMove);
    gu.shrug = -ubAmp(UB.shrug, sp) * Math.cos(2 * (th - mid) - 0.4) * move * (1 - 0.6 * steady);
    // Rifle: the arms pass on ~40% of the thorax yaw and half its roll; the muzzle dips as each step
    // lands. The sprint carry hangs from the sling hand and swings more.
    const carry = this.carryW || 0;
    gu.gunYaw = yawT * (0.4 + 0.3 * carry) * gunK;
    gu.gunRoll = -rollT * (0.5 + 0.5 * carry) * gunK;
    gu.gunPitch = -ubAmp(UB.gunPitch, sp) * Math.cos(2 * (th - mid) - 0.6) * (1 + 0.5 * carry) * move * gunK;
    return gu;
  }

  /** Procedural layer applied on top of the sampled pose, then weapon + IK + matrices. */
  _afterPose(bot) {
    if (this._hidden) {
      // Off-screen / occluded: mixer pose only, no aim/IK pass, but keep the crouch pelvis drop so the
      // hitboxes of a bot crouch-walking behind low cover stay as low as its visible pose.
      this._matrixFrame = -1;
      this._saveProc();
      let cw = 0;
      if (bot.crouch > 0.01) for (const m of this.mocapActions) if (m.kind === 'crouch') cw += m.w;
      this.crouchMove = cw;
      if (cw > 0.01) { this.root.updateMatrixWorld(true); this._crouchLegs(cw); }
      return;
    }
    const root = this.root, b = this.bones;
    this._saveProc();
    // Dead blending over discrete switches (run/walk regime, crouch, one-shots, carry state).
    if (!this.dblend) this.dblend = new DeadBlend(this._procBones, 0.05);
    const sig = (this.runMode ? 1 : 0) | (bot.crouch > 0.5 ? 2 : 0) | (this.oneShot ? 4 : 0) | (this.backward ? 8 : 0);
    const prone = this.proneAmount;
    if (this._dbSig !== undefined && sig !== this._dbSig && bot.groundContact !== false && !prone) this.dblend.trigger(this._animDt > 0.06 ? 0.25 : 0.2);
    this._dbSig = sig;
    this.dblend.apply(this._animDt || 1 / 60);
    this._refreshLegs();
    const slideWeight = this.lowerActions.slide?.getEffectiveWeight() ?? 0;
    if ((slideWeight > 0.01 || prone) && b.hips?.parent) {
      // Leave clearance for the soles in a slide and for the vest when lying down.
      _cl.n.setFromMatrix4(_cl.m.copy(b.hips.parent.matrixWorld).invert());
      b.hips.position.add(_cl.d.set(0, 0.05 * slideWeight + 0.016 * prone, 0).applyMatrix3(_cl.n));
      this._refreshLegs();
    }
    // Crouched locomotion: the 100STYLE "Crouched" cycles barely bend the knees on our rigs (hips at
    // walking height), so drop the pelvis and solve both legs back onto their animated feet.
    let cw = 0, walk = 0, balance = 0, runBlend = 0;
    for (const m of this.mocapActions) {
      if (m.kind === 'crouch') cw += m.w;
      else if (m.kind === 'walk' || m.kind === 'jog') walk += m.w;
      if (!this.player && m.w > 0.001 && m.d.spinePitch) {
        const curve = m.d.spinePitch, t = this.gaitPhase * (curve.length - 1), j = Math.floor(t);
        balance += m.w * (curve[j] + (curve[j + 1] - curve[j]) * (t - j));
        runBlend += m.w;
      }
    }
    if (!this.player) {
      // These clips have different resting inclines. Blend the corrections
      // with the same weights so crossing the jog threshold never snaps the
      // torso. Keep the deepest lean for a sustained sprint.
      const sprint = smoothstep(clamp((this.speedS - 2.2) / 3.4, 0, 1));
      balance += runBlend * (1 - sprint) * 0.205;
      balance += this.lowerActions.idle.getEffectiveWeight() * 0.21 - walk * 0.11;
      balance += this.lowerActions.crouchIdle.getEffectiveWeight() * 0.28 + cw * 0.09;
    }
    this.crouchMove = cw;
    if (cw > 0.01) this._crouchLegs(cw);
    // Foot locking: planted feet stay put in the world (no skating), follow stairs/slopes, and re-step
    // when the body turns in place. Only while near the camera and in contact with the ground.
    this._footLock(bot, slideWeight, walk + cw, runBlend);
    // (The mirrored run cycle plants both soles on the floor at mid-support, so the old one-sided
    // 26 / 13 mm pelvis settle that compensated the source asymmetry is gone.)
    const pitch = clamp(bot.pitch, -70 * DEG, 70 * DEG);
    const aimYaw = bot.yaw;
    this.leanIn = damp(this.leanIn || 0, Character.LEAN_IN * (1 - clamp(this.speedS / 2, 0, 1)) * (1 - bot.crouch), 6, this._animDt || 0.016);
    // Procedural rotations: each bone's own matrixWorld is refreshed in place as we go down the chain
    // (no subtree updates); the whole skeleton is refreshed once at the end.
    _v5.set(Math.cos(aimYaw), 0, -Math.sin(aimYaw)); // aim right axis (world) for pitching the chest
    const chain = [b.spine, b.spine1, b.spine2];
    const share = [0.3, 0.33, 0.37];
    // The clips key the spine's rotation only. Restore its fixed offset
    // before posing so repeated leans never accumulate on the bind pose.
    if (this._spineOffset) b.spine.position.copy(this._spineOffset);
    // Upper body over the gait cycle (thorax counter-rotation, stance-side dip, loading flexion, lean).
    const gu = this._gaitUpper(bot, prone);
    _v6.set(-Math.sin(aimYaw), 0, -Math.cos(aimYaw)); // aim forward (flat): roll axis
    for (let i = 0; i < 3; i++) {
      const bone = chain[i];
      // Twist about up, pitch about aim-right, plus recoil.
      // Part of the aim pitch (the arms carry the rest), plus an aggressive forward lean when planted.
      let p = (pitch * 0.45 - this.leanIn - Character.CROUCH_LEAN * this.crouchMove - gu.pitch) * share[i] * (1 - prone);
      if (i === 2) p += this.fireKick * 0.05;
      _q3.setFromAxisAngle(UP, (this.twist * (1 - prone) + gu.yaw) * share[i]);
      _q4.setFromAxisAngle(_v5, p);
      _q3.premultiply(_q4);
      if (gu.roll) _q3.premultiply(_q4.setFromAxisAngle(_v6, gu.roll * share[i]));
      // Balance over the legs before twisting toward the target, even while strafing.
      if (i === 0 && balance) _q3.multiply(_q4.setFromAxisAngle(_v3.setFromMatrixColumn(root.matrixWorld, 0), balance));
      if (i === 2 && this.fireKick > 0) { _q4.setFromAxisAngle(UP, this.kickRoll * this.fireKick * 0.03); _q3.premultiply(_q4); }
      this._rotateW(bone, _q3);
    }
    // Finish the aim twist first. Otherwise the next bone turns the
    // impulse sideways when the bot is running across its line of sight.
    if (this.hitAge < FLINCH_END) {
      for (let i = 0; i < 3; i++) this._rotateW(chain[i], quatExp(_v4.copy(this.hitBend).multiplyScalar(share[i]), _q4));
    }
    // Chest yaw-rate guard in world space (what the eye reads): whatever the mix (clip blends, dead blending,
    // flinch, re-plants), the chest never spins faster than ~480°/s between consecutive full-rate frames.
    if (!prone && b.spine && b.spine1 && b.spine2 && b.spine1.parent === b.spine && b.spine2.parent === b.spine1) {
      const e = b.spine2.matrixWorld.elements, cy = Math.atan2(e[8], e[10]), dtA = this._animDt || 1 / 60;
      if (this._chestYawW !== undefined && this._chestFrame === this._frame - 1 && dtA < 0.05) {
        const d = wrapPi(cy - this._chestYawW), mx = 8.4 * dtA;
        if (Math.abs(d) > mx) {
          const corr = (Math.abs(d) - mx) * Math.sign(d);
          _q4.setFromAxisAngle(UP, -corr); this._rotateW(b.spine, _q4); this._refreshW(b.spine1); this._refreshW(b.spine2);
          this._chestYawW = wrapPi(cy - corr);
        } else this._chestYawW = cy;
      } else this._chestYawW = cy;
      this._chestFrame = this._frame;
    }
    // Pivot the player's spine at the waist, keeping the pelvis and feet
    // planted. Counter-rotate the neck and head to soften the tilt.
    if (this.player && bot.lean && !prone && b.neck && b.head) {
      const bend = bot.lean * 34 * DEG;
      _v3.set(-Math.sin(aimYaw), 0, -Math.cos(aimYaw));
      this._spineOffset ??= b.spine.position.clone();
      _v4.copy(_v3).transformDirection(_cl.m.copy(b.spine.parent.matrixWorld).invert());
      b.spine.position.applyAxisAngle(_v4, bend);
      this._rotateW(b.spine, _q4.setFromAxisAngle(_v3, bend));
      this._refreshW(b.spine1);
      this._refreshW(b.spine2);
      this._rotateW(b.neck, _q4.setFromAxisAngle(_v3, -bend * 0.18));
      this._rotateW(b.head, _q4.setFromAxisAngle(_v3, -bend * 0.42));
    }
    // Head looks along the aim (the aim clip buries the chin in the stock; keep a slight cheek weld).
    const lookWeight = !this.player && this.oneShot?.name === 'throw' ? 1 : 1 - this.oneShotW * 2;
    if (b.head && b.neck && b.head.parent === b.neck && b.neck.parent === b.spine2 && lookWeight > 0) {
      const tp = pitch - 0.15;
      let gaze = aimYaw;
      if (!this.player && this._chestFrame === this._frame) {
        // Chest forward is +Z in the rig. Limit neck twist relative to that
        // pose, easing back to centre as a fast turn passes directly behind.
        const error = wrapPi(aimYaw - this._chestYawW + Math.PI);
        const limit = Math.min(65 * DEG, Math.PI - Math.abs(error));
        gaze += clamp(error, -limit, limit) - error;
      }
      _v2.set(-Math.sin(gaze) * Math.cos(tp), Math.sin(tp), -Math.cos(gaze) * Math.cos(tp));
      const k = lookWeight * (1 - prone);
      // Cheek weld: roll the head toward the stock so the eye sits over the sights.
      _v3.set(-Math.sin(gaze), 0, -Math.cos(gaze));
      _q4.setFromAxisAngle(_v3, -0.14 * k);
      this._rotateW(b.neck, _q4);
      for (const [bone, share] of [[b.neck, 0.4], [b.head, 0.75]]) {
        this._refreshW(b.neck); this._refreshW(b.head);
        b.head.matrixWorld.decompose(_v1, _q1, _v3);
        _v1.set(0, 0, 1).applyQuaternion(_q1); // face direction (Mixamo head +Z)
        _q3.setFromUnitVectors(_v1, _v2); _q4.identity().slerp(_q3, share * k);
        this._rotateW(bone, _q4);
      }
      if (this.hitAge < FLINCH_END) this._rotateW(b.neck, quatExp(this.hitNeck, _q4));
    }
    if (prone) {
      root.updateMatrixWorld(true);
      this._proneContacts(prone);
    }
    // IK reads the two arm chains and the wrap only. Finish the skeleton,
    // fingertips and prop together before hitboxes or a carried mag read them.
    if (this.weaponObj) {
      if (b.spine.parent !== b.hips || b.spine1.parent !== b.spine || b.spine2.parent !== b.spine1) {
        b.spine2.updateWorldMatrix(true, false);
      }
      this._refreshArm(b.rSh, b.rArm, b.rFore, b.rHand);
      this._refreshArm(b.lSh, b.lArm, b.lFore, b.lHand);
      if (gu.shrug) { this._shrug(b.rSh, b.rArm, b.rFore, b.rHand, gu.shrug); this._shrug(b.lSh, b.lArm, b.lFore, b.lHand, gu.shrug); }
    }
    const rw = this._placeWeapon(bot, pitch, aimYaw);
    root.updateMatrixWorld(true);
    this._matrixFrame = this._frame;
    if (rw !== undefined) this._updateMag(bot, rw);
    if (!this.player && bot.game?.frame !== undefined) root.markBody(bot.game.frame);
  }

  /** Raise (+) or drop (−) a shoulder by turning its clavicle toward / away from up. */
  _shrug(sh, arm, fore, hand, angle) {
    if (!sh || sh.parent !== this.bones.spine2 || arm?.parent !== sh) return;
    wpos(arm, _v1).sub(wpos(sh, _v2));
    _v1.crossVectors(_v1, UP);
    if (_v1.lengthSq() < 1e-8) return;
    // (clavicle × up) turns the clavicle toward up for a positive angle
    _q4.setFromAxisAngle(_v1.normalize(), angle);
    this._rotateW(sh, _q4);
    this._refreshLimb(arm, fore, hand);
  }

  _refreshArm(sh, arm, fore, hand) {
    if (sh && sh.parent === this.bones.spine2 && arm?.parent === sh && fore && hand) {
      this._refreshW(sh);
      this._refreshLimb(arm, fore, hand);
    } else hand?.updateWorldMatrix(true, false);
  }

  // The pelvis passes only read the hips and legs. The torso is solved
  // from the hips afterwards and _afterPose refreshes all descendants once.
  _refreshLegs() {
    const { hips, lUp, rUp, spine } = this.bones;
    if (this._hidden || !hips || lUp?.parent !== hips || rUp?.parent !== hips || spine?.parent !== hips) {
      this.root.updateMatrixWorld(true);
      return;
    }
    hips.updateWorldMatrix(true, false);
    lUp.updateMatrixWorld(true);
    rUp.updateMatrixWorld(true);
  }

  /** Rotate `bone` about its pivot by world rotation q (parent's matrixWorld must be current). */
  _rotateW(bone, q) {
    bone.parent.matrixWorld.decompose(_rv, _rq2, _rs);
    _rq1.copy(_rq2).invert().multiply(q).multiply(_rq2);
    bone.quaternion.premultiply(_rq1);
    this._refreshW(bone);
  }

  /** Recompute just this bone's matrixWorld from its (current) parent. */
  _refreshW(bone) {
    bone.updateMatrix();
    bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix);
  }

  // Direct chains only need the three joints during IK. Fingers refresh
  // alongside the legs at the end of _afterPose. Hidden
  // crouches skip the final body pass, so keep their full leg refresh.
  _refreshLimb(A, B, C) {
    const b = this.bones;
    const direct = C === b.lHand || C === b.rHand || (!this._hidden && (C === b.lFoot || C === b.rFoot));
    if (direct && B.parent === A && C.parent === B) {
      this._refreshW(A);
      this._refreshW(B);
      this._refreshW(C);
    } else A.updateMatrixWorld(true);
  }

  /** Apply a world-space rotation to a bone (about its own pivot). */
  _rotateBoneWorld(bone, q) {
    bone.parent.getWorldQuaternion(_rq1);
    _rq2.copy(_rq1).invert().multiply(q).multiply(_rq1);
    bone.quaternion.premultiply(_rq2);
    bone.updateMatrixWorld(true);
  }

  /**
   * The weapon drives the arms: the stock is seated in the right shoulder pocket and the barrel lies on
   * the aim line; the right hand is IK'd onto the pistol grip, the left hand onto the handguard (or,
   * while reloading, along the magazine path); elbows are steered down/out like a trained shooter.
   * During the throw one-shot the gun rides the right hand instead (captured offset).
   */
  _placeWeapon(bot, pitch, aimYaw) {
    const b = this.bones, wrap = this.weaponObj;
    if (!wrap || !b.rHand || !b.rArm || !b.spine2) return;
    const root = this.root, w = bot.weapon;
    const dt = Math.min(0.1, Math.max(1e-3, this._animDt || 1 / 60));
    // --- reload / action blends ---
    for (const k in this.rc) springDamperExact(this.rc[k], 0, k === 'back' ? 0.06 : 0.08, dt);
    const reloading = w.state === 'reload';
    this.reloadW = damp(this.reloadW, reloading ? 1 : 0, reloading ? 9 : 7, dt);
    const rw = this.reloadW;
    const osw = this.oneShotW; // throw
    // --- orientation: aim (+ fire climb), canted & dipped toward the shooter while reloading ---
    // Carry state: shouldered (contact), low ready (stock stays in the shoulder, muzzle ~35° down) or
    // sprint carry (muzzle down-left across the body). Transitions ~0.25 s, pivoting about the pocket.
    const alert = bot.aimUp !== false;
    const raiseRate = this.player ? 14 : 16;
    this.readyW = damp(this.readyW || 0, alert ? 0 : 1, alert ? raiseRate : 6, dt);
    this.carryW = damp(this.carryW || 0, !alert && this.speedS > 4.7 ? 1 : 0, 6, dt);
    // Sprint is a variation of the lowered pose. Fade both carries together
    // so a bot leaving a sprint does not keep the sideways tilt while aiming.
    const low = this.readyW * (1 - this.carryW) * (1 - rw);
    const carry = (this.player ? 1 : this.readyW) * this.carryW * (1 - rw);
    const gu = this.gu; // gait sway the arms pass on to the rifle (zero for the player's body)
    _e1.set(pitch * (1 - low * 0.5 - carry) + this.rc.pitch.x - rw * 0.32 - low * 0.6 - carry * 0.7 + gu.gunPitch,
      aimYaw + this.rc.yaw.x + rw * 0.22 + carry * 0.6 + gu.gunYaw, rw * 0.5 + carry * 0.3 + gu.gunRoll, 'YXZ');
    _q1.setFromEuler(_e1);
    // --- position: butt in the shoulder pocket (between the shoulder joint and the sternum) ---
    _v5.set(-Math.sin(aimYaw), 0, -Math.cos(aimYaw)); // aim forward (flat)
    wpos(b.rArm, _v1);
    wpos(b.spine2, _v2);
    _v1.lerp(_v2, 0.42);
    _v1.y = _v1.y * 0.6 + (wpos(b.rArm, _v3).y - 0.04) * 0.4 + Character.POCKET_Y;
    _v1.addScaledVector(_v5, 0.03 - rw * 0.05);
    _v1.y -= rw * 0.07 + low * 0.02 + carry * 0.14;
    if (carry > 0) _v1.lerp(wpos(b.spine1, _v3), carry * 0.35);
    _v3.copy(this.buttLocal).applyQuaternion(_q1);
    _v1.sub(_v3);
    // recoil: the whole gun drives back into the shoulder and recovers
    _v1.addScaledVector(_v3.set(0, 0, 1).applyQuaternion(_q1), clamp(this.rc.back.x, -0.02, 0.06));
    if (osw > 0.001) {
      // Throw: the gun rides the right hand with the offset captured while aiming.
      wquat(b.rHand, _q2);
      wpos(b.rHand, _v2);
      _q3.copy(_q2).multiply(this.handRelQ);
      _v4.copy(this.handRelPos).applyQuaternion(_q2).add(_v2);
      const follow = osw * (1 - this.wallLower);
      _q1.slerp(_q3, follow);
      _v1.lerp(_v4, follow);
    }
    wquat(root, _q2).invert();
    wrap.quaternion.copy(_q2).multiply(_q1);
    wrap.position.copy(_v1);
    root.worldToLocal(wrap.position);
    wrap.updateWorldMatrix(false, false);

    const ikW = 1 - osw;
    if (!this._reach && b.lArm && b.lFore && b.lHand) { wpos(b.lArm, _v2); wpos(b.lFore, _v3); this._reach = _v2.distanceTo(_v3); wpos(b.lHand, _v2); this._reach += _v3.distanceTo(_v2); }
    // Reach guard: when even the rearmost handguard grip is beyond the support arm (run-carry arm swing,
    // long guns), slide the whole weapon toward the support shoulder by the deficit so the hand never
    // floats off the gun.
    // While reloading, the magazine well must be reachable instead (long guns canted for the reload).
    if (ikW > 0.01 && this._reach && b.lArm) {
      for (let pass = 0; pass < 2; pass++) {
        const wgt = pass === 0 ? 1 - rw : rw;
        if (wgt < 0.02) continue;
        wpos(b.lArm, _v2);
        if (pass === 0) { _v3.copy(this.gripLocal); _v3.z = Math.min(_v3.z + 0.28, Math.max(_v3.z, -0.06)); }
        else _v3.copy(this.magGrabLocal || DEFAULT_MAG_GRAB);
        _v3.applyMatrix4(wrap.matrixWorld);
        const dist = _v3.distanceTo(_v2), lim = this._reach * 0.96;
        if (dist > lim) {
          _v3.sub(_v2).multiplyScalar((-(dist - lim) / dist) * wgt).applyQuaternion(_q2); // world shift → root space
          wrap.position.add(_v3);
          wrap.updateWorldMatrix(false, false);
        }
      }
    }
    this.wallPose?.apply(bot, root, b.rArm, wrap, _v1, _q1, dt);
    // A throw frees the left hand. Keep the other hand attached if its
    // captured offset had to move to clear a nearby surface.
    const rightW = Math.min(1, ikW + this.wallLower * 2);
    if (rightW <= 0.01) return;
    _v5.set(Math.cos(aimYaw), 0, -Math.sin(aimYaw)); // aim right
    // --- right hand on the pistol grip (bolt-action: runs the bolt) ---
    _v4.set(0, 0, 0);
    if (w.state === 'bolt' && w.stateDur > 0) this._boltHand(_v4, w.stateTime / w.stateDur);
    _v4.applyMatrix4(wrap.matrixWorld);
    (this._rTarget ||= new THREE.Vector3()).copy(_v4);
    this._palmTarget(b.rHand, b.rMid, _v4);
    this._clavicleReach(b.rSh, b.rArm, b.rFore, b.rHand, _v4, rightW);
    this._twoBoneIK(b.rArm, b.rFore, b.rHand, _v4, rightW);
    this._pole(b.rArm, b.rFore, b.rHand, _v6.copy(_v5).multiplyScalar(0.55).add(UP_NEG), 0.75 * rightW);
    if (this.handOff) {
      this._lockHand(b.rHand, this.handOff.r, _q1, rightW * (w.state === 'bolt' ? 0.3 : 1));
      // re-seat the palm (rotating the wrist moved it)
      _v4.copy(this._rTarget); this._palmTarget(b.rHand, b.rMid, _v4); this._twoBoneIK(b.rArm, b.rFore, b.rHand, _v4, rightW);
    }
    const fold = smoothstep(clamp(this.wallLower / 0.45, 0, 1)) * rightW;
    if (fold) this._relaxWrist(b.rArm, b.rFore, b.rHand, b.rMid, this._rTarget, fold);
    if (ikW <= 0.01) return;
    // --- left hand: handguard / pump / magazine path ---
    if (b.lArm && b.lFore && b.lHand) {
      _v4.copy(this.gripLocal);
      _v4.y += Math.max(0, this.boreY - 0.05 - _v4.y) * fold;
      // Support hand slides back along the handguard until it is within comfortable reach
      // (bodies and guns differ; a straight, locked arm reads as robotic).
      wpos(b.lArm, _v2);
      for (let k = 0; k < 8; k++) {
        _v3.copy(_v4).applyMatrix4(wrap.matrixWorld);
        if (_v3.distanceTo(_v2) < Math.min(this._reach * 0.93 + 0.06, this._reach * 0.97)) break;
        _v4.z = Math.min(_v4.z + 0.035, -0.06);
      }
      if (w.state === 'pump' && w.stateDur > 0) _v4.z += Math.sin(Math.min(1, w.stateTime / w.stateDur) * Math.PI) * 0.09;
      const inWrap = rw > 0.02 ? this._reloadHand(bot, _v4, rw) : true;
      if (inWrap) _v4.applyMatrix4(wrap.matrixWorld);
      _v4.y -= 0.015;
      (this.lGripWorld ||= new THREE.Vector3()).copy(_v4); // (debug / QA: where the support palm should be)
      this._palmTarget(b.lHand, b.lMid, _v4);
      this._clavicleReach(b.lSh, b.lArm, b.lFore, b.lHand, _v4, ikW);
      this._twoBoneIK(b.lArm, b.lFore, b.lHand, _v4, ikW);
      this._pole(b.lArm, b.lFore, b.lHand, _v6.copy(_v5).multiplyScalar(-0.35).add(UP_NEG), 0.6 * ikW);
      if (this.handOff) {
        this._lockHand(b.lHand, this.handOff.l, _q1, ikW * (1 - rw));
        _v4.copy(this.lGripWorld); this._palmTarget(b.lHand, b.lMid, _v4); this._twoBoneIK(b.lArm, b.lFore, b.lHand, _v4, ikW);
      }
      if (fold) this._relaxWrist(b.lArm, b.lFore, b.lHand, b.lMid, this.lGripWorld, fold * ikW);
    }
    // Capture the hands' grip orientation relative to the gun once, from a settled hold.
    if (!this.handOff && !this.wallLower && osw < 0.001 && rw < 0.01 && this._settle > 0.4) {
      _q2.copy(_q1).invert();
      this.handOff = { r: _q2.clone().multiply(wquat(b.rHand, _q3)), l: _q2.clone().multiply(wquat(b.lHand, _q3)) };
    }
    this._settle = (this._settle || 0) + dt;
    // Remember gun-in-hand offset for the throw one-shot.
    if (osw < 0.001) {
      wquat(b.rHand, _q2); wpos(b.rHand, _v2);
      _q3.copy(_q2).invert();
      this.handRelQ.copy(_q3).multiply(_q1);
      this.handRelPos.subVectors(_v1, _v2).applyQuaternion(_q3);
    }
    return rw;
  }

  // A grip rotation captured at shoulder height can fold the hand back
  // over the forearm as the elbows drop. Ease the knuckles toward the
  // elbow-to-palm line, then solve for the new wrist with the palm pinned.
  _relaxWrist(arm, fore, hand, mid, palm, weight) {
    if (!mid || weight < 0.001) return;
    this._refreshW(mid);
    const knuckles = wpos(mid, _v2).sub(wpos(hand, _v3));
    const line = wpos(fore, _v3).sub(palm).normalize().negate();
    const excess = knuckles.angleTo(line) - 31 * DEG;
    const axis = _v4.crossVectors(knuckles, line).normalize();
    _q2.setFromAxisAngle(axis, Math.max(0, excess) * weight);
    wquat(hand, _q3).premultiply(_q2);
    _v4.copy(palm).addScaledVector(knuckles.applyQuaternion(_q2), -0.5);
    this._twoBoneIK(arm, fore, hand, _v4, 1, true);
    hand.quaternion.copy(wquat(fore, _q2).invert().multiply(_q3));
    this._refreshW(hand);
  }

  /** Set a hand's world rotation to gun·offset (blended), keeping the fingers' authored grip. */
  _lockHand(hand, off, gunQ, weight) {
    if (weight <= 0.01) return;
    _rq1.copy(gunQ).multiply(off); // desired world
    wquat(hand.parent, _rq2).invert();
    _rq2.multiply(_rq1); // desired local
    hand.quaternion.slerp(_rq2, weight);
    this._refreshW(hand);
  }

  /** Shrug / protract the clavicle (≤ ~25°) when the wrist target is beyond the arm's reach. */
  _clavicleReach(sh, arm, fore, hand, target, weight) {
    if (!sh || !this._reach) return;
    const a = wpos(sh, _ik.a), s2 = wpos(arm, _ik.b);
    const over = target.distanceTo(s2) - this._reach * 0.96;
    if (over <= 0) return;
    const u = _ik.ac.subVectors(s2, a), v = _ik.ab.subVectors(target, a);
    const axis = _ik.ax0.crossVectors(u, v);
    if (axis.lengthSq() < 1e-8) return;
    axis.normalize();
    const full = u.angleTo(v);
    const ang = Math.min(full, 0.45, over / Math.max(0.05, u.length())) * weight;
    _ik.r0.setFromAxisAngle(axis, ang);
    this._rotateW(sh, _ik.r0);
    if (arm.parent === sh) this._refreshLimb(arm, fore, hand);
    else sh.updateMatrixWorld(true);
  }

  /** Wrist target from a palm target (hand bone = wrist; palm ~half way to the middle knuckle). */
  _palmTarget(hand, mid, target) {
    if (!mid) return;
    if (mid.parent === hand) this._refreshW(mid);
    else mid.updateWorldMatrix(true, false);
    wpos(hand, _v2); wpos(mid, _v3);
    target.addScaledVector(_v3.sub(_v2), -0.5);
  }

  _resetFootContacts() {
    this._footLockOn = false;
    this._pelvis = 0;
    for (const f of this._fl) {
      f.w = f.lift = f.tipLift = f.ankleVy = 0;
      f.locked = f.init = f.vInit = f.onSurface = false;
      f.step = null;
    }
  }

  // Correct each chain from the body outwards. Preserve bone length, constrain the
  // joint above the floor during entry, then settle onto the contact height.
  _proneContact(parent, child, height, settle, side = 0, back = 0) {
    if (!parent || !child) return;
    this._refreshW(parent);
    this._refreshW(child);
    const from = wpos(parent, _v1), dir = wpos(child, _v2).sub(from);
    const axes = this.root.matrixWorld.elements;
    const x = dir.x + side * axes[0] + back * axes[8];
    const z = dir.z + side * axes[2] + back * axes[10];
    const len = dir.length(), horizontal = Math.hypot(x, z);
    if (len < 1e-5 || horizontal < 1e-5) return;
    const floor = this.root.position.y + height - from.y;
    const y = clamp(Math.max(floor, dir.y + (floor - dir.y) * settle) / len, -1, 1);
    const k = Math.sqrt(1 - y * y) / horizontal;
    _v3.set(x * k, y, z * k);
    _q3.setFromUnitVectors(dir.normalize(), _v3);
    this._rotateW(parent, _q3);
  }

  _proneContacts(weight) {
    const b = this.bones, crawl = this.crawlAction.getEffectiveWeight();
    const reach = Math.sin(this.crawlPhase * Math.PI * 2) * crawl;
    const settle = Math.max(0, (weight - 0.7) / 0.3) ** 2;
    // Guide the knees around the torso during the transition. A straight blend
    // swings the leading foot through the floor and then flips its direction.
    const arc = Math.sin(weight * Math.PI);
    const boot = Math.min(1, weight * 6); // toes point down as the legs begin folding
    for (const left of [true, false]) {
      const leg = left ? b.lLeg : b.rLeg, foot = left ? b.lFoot : b.rFoot;
      const side = left ? -arc : arc;
      this._proneContact(left ? b.lUp : b.rUp, leg, 0.105, settle, side * 0.27, arc * 0.05);
      this._proneContact(leg, foot, 0.1 + 0.035 * boot, settle, side * 0.32, arc * 0.52);
      this._proneContact(foot, left ? b.lToe : b.rToe, 0.045 + 0.065 * boot, settle, side * 0.12, arc * 0.2);
      const fore = left ? b.lFore : b.rFore, hand = left ? b.lHand : b.rHand;
      const lift = Math.max(0, left ? reach : -reach);
      this._proneContact(left ? b.lArm : b.rArm, fore, 0.085 + lift * 0.04, settle);
      this._proneContact(fore, hand, 0.09 + lift * 0.07, settle);
      this._proneContact(hand, left ? b.lMid : b.rMid, 0.085 + lift * 0.07, settle);
    }
  }

  /**
   * Toes. The mocap cycles key no toe joint, so the boot was rigid: as the heel rose over a planted ball
   * its toe cap tipped into the floor, and the swing-clearance lift then held the ball a centimetre or
   * more off the ground through push-off. Bend the toes up at the ball (metatarsophalangeal extension,
   * ~30–50° at toe-off in walking) just enough to keep the toe segment along the ground while the ball is
   * down (`contact` 1), easing off as it lifts.
   */
  _toeFlex(foot, toe, tip, i, contact) {
    const p0 = this.tpl.toePitch0?.[i];
    if (p0 == null) return;
    // The mixer writes a joint only when its blended value changes (the mocap cycles leave the toes at
    // the idle's value), so keep the animated rotation and bend from it each frame, never from last
    // frame's bend.
    const st = this._toeQ[i];
    if (!st.init || !toe.quaternion.equals(st.set)) { st.base.copy(toe.quaternion); st.init = true; }
    toe.quaternion.copy(st.base);
    if (contact > 0) {
      const T = _tf, fq = wquat(foot, T.q);
      T.d.copy(tip.position).applyQuaternion(T.r.copy(fq).multiply(st.base));
      const need = Math.min(p0 - Math.asin(clamp(T.d.y / (T.d.length() || 1), -1, 1)), 50 * DEG) * contact;
      if (need > 0.002) {
        T.x.setFromMatrixColumn(foot.matrixWorld, 0).normalize(); // Mixamo foot X: the ball's hinge axis
        const sgn = T.x.z * T.d.x - T.x.x * T.d.z > 0 ? 1 : -1; // (X × d).y: the turn that lifts the tip
        // World turn about the foot's lateral axis, in the toe's local frame: q' = F⁻¹ R F q.
        T.r.setFromAxisAngle(T.x, sgn * need);
        toe.quaternion.premultiply(T.i.copy(fq).invert().multiply(T.r).multiply(fq));
      }
    }
    st.set.copy(toe.quaternion);
  }

  /**
   * Runtime foot locking. Per foot: the animated ankle is "planted" while it is within a couple of cm of
   * its recent lowest height (adaptive contact height, works for walk / run / crouch / kneel); at touch-down
   * its world position and yaw are captured and held with leg IK until lift-off (blend in 60 ms, out
   * 120 ms). A downward ray per foot puts the sole on the real ground (stairs, slopes) and drops the
   * pelvis when a foot needs to reach lower. Standing still, a foot whose lock drifted too far from where
   * the pose wants it (turning in place, small shuffles) takes a procedural step instead of skating.
   */
  _footLock(bot, slideWeight, walkWeight, runWeight) {
    const b = this.bones, FL = this._fl;
    const dt = Math.min(0.1, Math.max(1e-3, this._animDt || 1 / 60));
    const cam = bot.game?.renderer?.camera;
    let near = true, d2 = 0;
    if (cam && !this.tpl.forceFullRate) {
      const dx = bot.position.x - cam.position.x, dy = bot.position.y - cam.position.y, dz = bot.position.z - cam.position.z;
      d2 = dx * dx + dy * dy + dz * dz;
      near = d2 < 36 * 36;
      if (near && d2 > 4) {
        if (this.tpl.camera !== cam) cam.updateWorldMatrix(true, false);
        near = inPoseView(cam, bot.position, 0.25);
      }
    }
    const level = this.player ? null : bot.game?.level, surface = near && footSurface(level, bot.position);
    // Ordinary ground fades before the 25 m raycast cutoff. Visible ramps
    // and stairs use their analytic pitch out to 36 m. Ease off across the
    // landing and side margins too, so leaving a surface cannot pop a pose.
    let blend = 1;
    if (near && d2 > 22 * 22) {
      blend = Math.max(0, (25 * 25 - d2) / (25 * 25 - 22 * 22));
      if (surface) {
        const x = bot.position.x - surface.x, z = bot.position.z - surface.z;
        const d = x * surface.dx + z * surface.dz;
        const edge = surface.width / 2 - Math.abs(x * surface.dz - z * surface.dx);
        blend = Math.max(blend, Math.min((36 * 36 - d2) / (36 * 36 - 25 * 25),
          1 + Math.min(d, surface.run - d) / 0.75, edge / 0.3, 1));
      }
      blend = smoothstep(blend);
    }
    this._footBlend = blend;
    const air = (bot.jumpY || 0) > 0.02;
    const enabled = blend > 0 && near && !this.proneAmount && this.footLock !== false && bot.groundContact !== false && slideWeight < 0.25;
    this._footLockOn = enabled && !air;
    if (!b.hips?.parent || !b.lUp || !b.rUp || !b.lLeg || !b.rLeg || !b.lFoot || !b.rFoot) return;
    // Undo last frame's toe bend (unless the mixer has since written the joint): _toeFlex re-bends. The
    // clearance and sole checks below read the toe tip of the boot as animated, unbent.
    for (let i = 0; i < 2; i++) {
      const toe = i ? b.rToe : b.lToe, st = this._toeQ[i];
      if (!toe) continue;
      if (st.init && toe.quaternion.equals(st.set)) { toe.quaternion.copy(st.base); st.set.copy(st.base); }
      toe.updateWorldMatrix(false, true);
    }
    const T = _fk, phys = bot.game?.physics;
    const jumpClearance = 0.025;
    if (!this._footLockOn) {
      // Release planted feet immediately. A bot leaving a ledge may still have
      // 30 cm of pelvis correction. Unwind it during the ascent, before landing.
      const offset = this._pelvis;
      this._resetFootContacts();
      if (!enabled || this.player) return;
      this._pelvis = offset - clamp(offset, -1.8 * dt, 1.8 * dt);
      if (this._pelvis) {
        T.n.setFromMatrix4(T.m.copy(b.hips.parent.matrixWorld).invert());
        b.hips.position.add(T.d.set(0, this._pelvis * blend, 0).applyMatrix3(T.n));
        this._refreshLegs();
      }
      // Keep the unlocked boots free to swing, raising only a sole that
      // would pass through the floor as the jump pose blends in or out.
      if (bot.jumpY > 0.6) return;
      for (let side = 0; side < 2; side++) {
        const up = side ? b.rUp : b.lUp, leg = side ? b.rLeg : b.lLeg;
        const foot = side ? b.rFoot : b.lFoot, tip = side ? b.rToeEnd : b.lToeEnd;
        const a = wpos(foot, T.f);
        let minY;
        if (surface && tip) {
          const e = tip.matrixWorld.elements;
          const d = (a.x - surface.x) * surface.dx + (a.z - surface.z) * surface.dz + surface.lip;
          const span = (e[12] - a.x) * surface.dx + (e[14] - a.z) * surface.dz;
          minY = treadSupport(surface, d, span, a.y - e[13], 1) + jumpClearance;
        } else {
          T.o.set(a.x, bot.position.y + 0.45, a.z);
          const hit = phys?.raycast(T.o, T.down, 0.9, G.WORLD);
          if (!hit) continue;
          const floor = Math.abs(hit.point.y) < 0.01 && level?.groundTop ? level.groundTop(a.x, a.z) : hit.point.y;
          minY = floor + soleHeight(foot, tip);
        }
        if (a.y >= minY) continue;
        a.y += (minY - a.y) * blend;
        wquat(foot, T.q);
        this._twoBoneIK(up, leg, foot, a, 1);
        foot.quaternion.copy(wquat(foot.parent, T.q2).invert().multiply(T.q));
      }
      return;
    }
    const rootY = bot.position.y + (bot.jumpY || 0);
    const sp = this.speedS, idle = sp < 0.3;
    const along = surface ? bot.velocity.x * surface.dx + bot.velocity.z * surface.dz : 0;
    const legs = [[b.lUp, b.lLeg, b.lFoot], [b.rUp, b.rLeg, b.rFoot]];
    const groundK = Math.min(1, dt * (surface ? 38 : 20));
    // Pass 1: animated targets + ground heights.
    let off = Infinity;
    for (let i = 0; i < 2; i++) {
      const f = FL[i], foot = legs[i][2];
      wpos(foot, f.A); wquat(foot, f.AQ);
      const toe = i ? b.rToe : b.lToe;
      if (toe) wpos(toe, f.TA); else f.TA.copy(f.A).add(T.o.set(0, -0.08, 0));
      // Foot heading from the boot's lateral axis (Mixamo foot X points to the body's right): pitch-
      // invariant, unlike the ankle → toe line, which spun as the toe passed under the heel at toe-off and
      // swung the locked yaw offset round with it.
      { const q = f.AQ; f.ay = Math.atan2(2 * (q.x * q.z - q.w * q.y), -(1 - 2 * (q.y * q.y + q.z * q.z))); }
      f.vT = f.init ? (f.TA.y - rootY - f.hT) / dt : 0; // toe climb rate (m/s)
      f.hT = f.TA.y - rootY;
      const h = f.A.y - rootY;
      if (!f.init) { f.minH = h; f.minT = f.hT; f.init = true; f.gy = rootY; f.gx = 1e9; f.anchor = 0; }
      f.minH = Math.min(h, f.minH + 0.04 * dt); // recent contact heights (rise slowly)
      f.minT = Math.min(f.hT, f.minT + 0.04 * dt);
      f.h = h;
      if (!(Number.isFinite(f.A.x) && Number.isFinite(f.A.z) && Number.isFinite(rootY))) { f.init = false; this._footLockOn = false; return; } // never feed NaN to Rapier
      if (surface) {
        const d = (f.A.x - surface.x) * surface.dx + (f.A.z - surface.z) * surface.dz;
        f.gyT = surface.y + surface.rise * clamp(d / surface.run, 0, 1);
        f.gx = 1e9;
      } else if (phys && (Math.abs(f.A.x - f.gx) + Math.abs(f.A.z - f.gz) > 0.04 || ((this._frame + i) & 3) === 0)) {
        f.gx = f.A.x; f.gz = f.A.z;
        T.o.set(f.A.x, rootY + 0.45, f.A.z);
        const hit = phys.raycast(T.o, T.down, 0.9, G.WORLD);
        let floor = hit?.point.y ?? rootY;
        if (Math.abs(floor) < 0.01 && level?.groundTop) floor = level.groundTop(f.A.x, f.A.z);
        f.gyT = clamp(floor, rootY - 0.42, rootY + 0.35);
      } else if (!phys) f.gyT = rootY;
      f.gy += (f.gyT - f.gy) * groundK;
    }
    // A foot over a ledge / gap (ground > 30 cm below the other foot's) does not drag the body down.
    { const hi = Math.max(FL[0].gy, FL[1].gy); for (const f of FL) { if (f.gy < hi - 0.3) f.gy = hi - 0.3; off = Math.min(off, f.gy - rootY); } }
    // Reach: a locked foot the hip has moved away from (turning over planted feet, long strides) must stay
    // inside the leg's length; drop the pelvis just enough (estimated from last frame's foot targets).
    if (!this._legL) this._legL = wpos(b.lUp, T.o).distanceTo(wpos(b.lLeg, T.d)) + T.d.distanceTo(wpos(b.lFoot, T.t));
    for (let i = 0; i < 2; i++) {
      const f = FL[i];
      if (f.w < 0.01 || !f.vInit || (!idle && (!surface || sp > 2))) continue;
      wpos(legs[i][0], T.o);
      const hz = Math.hypot(f.fin.x - T.o.x, f.fin.z - T.o.z), L = this._legL * (idle ? 0.99 : 0.997);
      const maxV = Math.sqrt(Math.max(0, L * L - hz * hz)), need = T.o.y - f.fin.y;
      if (need > maxV) off = Math.min(off, -(need - maxV) * f.w);
    }
    // At running speed the feet can be several steps apart. Let the hips
    // follow their midpoint rather than folding the uphill knee completely.
    if (surface) off += ((FL[0].gy + FL[1].gy) * 0.5 - rootY - off) * smoothstep(clamp(sp - 1.5, 0, 1));
    off = clamp(off, -0.4, 0.12); // (the navmesh rides up to ~35 cm above stair treads)
    // Pelvis follows the lower foot's ground: drops onto steps / slopes below the navmesh root, rises a
    // little when the physical floor is above the navmesh height (both feet higher).
    this._pelvis = damp(this._pelvis || 0, off, 10, dt);
    if (Math.abs(this._pelvis) > 0.002) {
      T.n.setFromMatrix4(T.m.copy(b.hips.parent.matrixWorld).invert());
      b.hips.position.add(T.d.set(0, this._pelvis * blend, 0).applyMatrix3(T.n));
      this._refreshLegs();
    }
    // Pass 2: plant / roll / step state machine, then IK. Locks hold the horizontal position and heading
    // only (height stays animated + ground). Anchor 0 = heel (ankle) pinned (heel strike, stance, idle);
    // anchor 1 = toe pinned (foot flat → toe-off roll; forefoot strikes when running).
    const standing = this.lowerActions.idle.getEffectiveWeight();
    const kneeling = this.lowerActions.crouchIdle.getEffectiveWeight();
    const jumpWeight = this.player ? 0 : this.lowerActions.jump.getEffectiveWeight();
    for (let i = 0; i < 2; i++) {
      const f = FL[i], o = FL[1 - i], [up, leg, foot] = legs[i];
      const gyo = f.gy - rootY;
      const tgt = T.t.copy(f.A); tgt.y += gyo; // animated ankle, on this foot's ground
      const ox = f.TA.x - f.A.x, oz = f.TA.z - f.A.z; // ankle → toe (animated, horizontal)
      // world speed of the animated heel / toe: in contact they (nearly) stand still
      const sA = f.vInit ? Math.hypot(f.A.x - f.Ap.x, f.A.z - f.Ap.z) / dt : 9, sT = f.vInit ? Math.hypot(f.TA.x - f.TAp.x, f.TA.z - f.TAp.z) / dt : 9;
      const hasPose = f.vInit, lastY = f.fin.y;
      f.Ap.copy(f.A); f.TAp.copy(f.TA); f.vInit = true;
      // A flat foot (heel and toe both at their contact heights) is planted whatever the pose blend does
      // to it (idle ↔ walk transitions drag feet along the ground); heel-only / toe-only contact also needs
      // the animated point to be nearly still (rejects low swings).
      const flat = f.h < f.minH + 0.012 && f.hT < f.minT + 0.012;
      const heelDown = flat || (f.h < f.minH + (f.locked ? 0.045 : 0.022) && sA < (f.locked ? 1.6 : 1.0));
      const toeDown = flat || (f.hT < f.minT + (f.locked ? 0.03 : 0.018) && sT < (f.locked ? 1.6 : 1.0));
      const rot = (yawOff, x, z, out) => { const ca = Math.cos(yawOff), sa = Math.sin(yawOff); return out.set(x * ca + z * sa, 0, -x * sa + z * ca); };
      // horizontal ankle position implied by the lock (toe anchor: keep the toe point, roll the foot)
      const lockAnkle = (out) => {
        if (!f.anchor) return out.set(f.P.x, tgt.y, f.P.z);
        rot(wrapPi(f.yaw - f.ay), ox, oz, T.r);
        return out.set(f.P.x - T.r.x, tgt.y, f.P.z - T.r.z);
      };
      if (f.step) {
        f.step.u += dt / 0.24;
        const u = Math.min(1, f.step.u), e = u * u * (3 - 2 * u);
        f.P.x = f.step.x + (tgt.x - f.step.x) * e; f.P.z = f.step.z + (tgt.z - f.step.z) * e;
        f.arc = Math.sin(u * Math.PI) * 0.07;
        f.yaw = f.step.yaw + wrapPi(f.ay - f.step.yaw) * e;
        if (u >= 1) { f.step = null; f.arc = 0; f.P.copy(tgt); f.yaw = f.ay; }
      } else if (f.locked) {
        if (!idle) {
          if (!heelDown && !toeDown) f.locked = false; // lift-off
          else {
            if (!f.anchor && toeDown && f.h > f.minH + 0.012) { // heel rising, toe down: roll onto the toe
              lockAnkle(T.d); rot(wrapPi(f.yaw - f.ay), ox, oz, T.r);
              f.P.set(T.d.x + T.r.x, 0, T.d.z + T.r.z); f.anchor = 1;
            }
            lockAnkle(T.d);
            if (Math.hypot(T.d.x - tgt.x, T.d.z - tgt.z) > 0.35) f.locked = false; // the leg cannot keep it
            // Push off once the knee is straight: a ball held beyond the leg's reach would be dragged.
            else if (f.anchor && wpos(up, T.o).distanceTo(T.d) > this._legL * 0.995) f.locked = false;
          }
        } else {
          if (f.anchor) { lockAnkle(T.d); f.P.copy(T.d); f.anchor = 0; } // standing: pin the heel
          const drift = Math.hypot(f.P.x - tgt.x, f.P.z - tgt.z);
          if (!o.step && o.w > 0.9 && (drift > 0.11 || Math.abs(wrapPi(f.yaw - f.ay)) > 0.42)) {
            f.step = f.stepS || (f.stepS = {}); f.step.u = 0; f.step.x = f.P.x; f.step.z = f.P.z; f.step.yaw = f.yaw;
          } // (standing, a foot never lets go: it waits for the other foot's step and then steps itself)
        }
      } else if (((heelDown || toeDown) && (idle || f.vT < 0.15)) || (idle && !f.step && (f.h < f.minH + 0.03 || f.hT < f.minT + 0.025))) {
        // (Standing, any foot near the ground re-plants. Moving, a boot whose toe is already climbing has
        // just pushed off: re-planting it there held the leg locked straight behind the body.)
        // (Re)lock where the foot is drawn now (it may still be blending out of the last lock): no snap.
        f.locked = true; f.anchor = heelDown ? 0 : 1;
        f.yaw = f.ay + wrapPi(f.yaw - f.ay) * f.w;
        if (f.anchor) { rot(wrapPi(f.yaw - f.ay), ox, oz, T.r); f.P.set(f.fin.x + T.r.x, 0, f.fin.z + T.r.z); }
        else f.P.set(f.fin.x, 0, f.fin.z);
        if (f.w < 0.01) { f.yaw = f.ay; f.P.set(f.anchor ? f.TA.x : tgt.x, 0, f.anchor ? f.TA.z : tgt.z); }
      }
      const want = f.locked || f.step ? 1 : 0;
      f.w = want ? Math.min(1, f.w + dt / 0.05) : Math.max(0, f.w - dt / 0.09);
      const fin = T.f.copy(tgt).lerp(lockAnkle(T.d), f.w);
      // Swing clearance: a travelling, unlocked foot keeps its toe ≥ 4 cm above its contact height
      // (low shuffling clips would otherwise drag the sole along the ground).
      // Releasing (blending from the lock back to the pose): the catch-up happens in the air, not as a slide.
      const swingK = Math.max((1 - f.w) * clamp((sT - 0.7) / 0.6, 0, 1), !f.locked && !f.step && f.w > 0.01 ? 1 : 0);
      f.lift = damp(f.lift || 0, clamp(f.minT + 0.04 - f.hT, 0, 0.05) * swingK, 40, dt);
      // Measured sole-to-ankle heights on the settled rig. The back boot rolls onto
      // its toe in a crouch, so matching the two ankle heights buries that toe.
      const h = Math.max(fin.y - f.gy, f.minH - 0.005, 0.055);
      const plant = (0.112 - h) * standing + ((i ? 0.171 : 0.114) - h) * kneeling;
      fin.y = f.gy + h + plant * f.w + (f.step ? f.arc : 0) + f.lift;
      // On toe-off the boot can point steeply down even with the toe base clear.
      // Yaw-only locking preserves the animated tip-to-ankle height. The sole sits
      // up to 46 mm below the end joint. Limit the correction so a one-key change
      // in toe pitch can't pop the ankle, and leave the run and idle poses alone.
      const tip = i ? b.rToeEnd : b.lToeEnd;
      if (tip && walkWeight > 0.001) {
        const tipY = fin.y - f.gy + tip.matrixWorld.elements[13] - foot.matrixWorld.elements[13];
        const lift = Math.max(0, 0.046 + 0.007 * (1 - f.w) - tipY) * walkWeight;
        f.tipLift = clamp(lift, f.tipLift - 0.45 * dt, f.tipLift + 0.85 * dt);
        fin.y += f.tipLift;
      } else f.tipLift = 0;
      // The running boot pivots onto the rounded toe. At the steepest
      // toe-off the visible sole still reaches 30 mm below the tip joint.
      if (tip && runWeight > 0 && !surface) {
        const tipY = fin.y - f.gy + tip.matrixWorld.elements[13] - foot.matrixWorld.elements[13];
        fin.y += Math.max(0, 0.03 - tipY) * runWeight;
      }
      if (!surface && jumpWeight > 0.01) {
        fin.y = Math.max(fin.y, f.gyT + soleHeight(foot, tip));
      }
      // Check both ends of the boot at the final locked position. The
      // ankle sample alone lags the toe by most of a tread on an ascent.
      if (surface || f.onSurface) {
        if (surface && tip) {
          const e = tip.matrixWorld.elements, a = foot.matrixWorld.elements;
          rot(wrapPi(f.yaw - f.ay) * f.w, e[12] - a[12], e[14] - a[14], T.r);
          // Project the skinned sole profile onto the incline. Lead a
          // running swing a little so the toe clears the next edge.
          const swing = 1 - f.w, drop = a[13] - e[13];
          const lead = surface.steps ? 0.04 * clamp(along - 1.4, 0, 2) * swing : 0;
          const d = (fin.x - surface.x) * surface.dx + (fin.z - surface.z) * surface.dz + surface.lip + lead;
          const span = T.r.x * surface.dx + T.r.z * surface.dz;
          // Ease out the extra clearance while the steep jump toe roll unwinds.
          const support = treadSupport(surface, d, span, drop, swing) + Math.min(jumpClearance, jumpWeight * 0.35);
          fin.y = Math.max(fin.y, support);
          // On a descent the filtered ankle floor trails behind the boot.
          // Ease the excess height toward the sole without dropping the hips.
          if (!surface.steps && along < -1 && groundK < 1) {
            const downhill = smoothstep(clamp((-along - 1) / 1.5, 0, 1));
            const edge = smoothstep(clamp(Math.min(d, surface.run - d) / 0.4, 0, 1));
            const excess = Math.max(0, fin.y - support - 0.015 - 0.035 * swing);
            fin.y -= excess * downhill * edge * Math.min(1, 1.25 * (1 - groundK));
          }
        }
        // Even a sideways shuffle needs lift to clear a tread. Speed up
        // the downward swing only when travelling down the incline.
        const target = fin.y;
        if (hasPose) {
          const rising = target > lastY;
          const pitchSpeed = rising ? Math.abs(along) : Math.max(0, -along);
          const rate = 1 + 0.5 * Math.min(rising ? sp : pitchSpeed, 2) + 3 * Math.max(0, pitchSpeed - 1.4);
          const settle = clamp(6 * Math.abs(target - lastY), 0.06, 0.4);
          let limit = idle && f.locked && !f.step ? settle : Math.min(5.5, rate);
          // Ease through zero when the toe releases or catches a step.
          const turnSpeed = 0.25;
          if (f.onSurface && (target - lastY) * f.ankleVy < 0 && Math.abs(f.ankleVy) > turnSpeed) {
            limit = Math.min(limit, turnSpeed);
          }
          fin.y = clamp(target, lastY - limit * dt, lastY + limit * dt);
        }
        f.onSurface = !!surface || fin.y !== target;
      }
      f.fin.copy(fin);
      // Locked heading only (yaw about world up); heel-strike → flat → toe-off roll stays animated.
      T.q.setFromAxisAngle(UP, wrapPi(f.yaw - f.ay) * f.w * blend).multiply(f.AQ);
      if (!Number.isFinite(fin.x + fin.y + fin.z)) { f.locked = false; f.step = null; f.w = 0; continue; }
      if (fin.distanceToSquared(f.A) > 1e-8 || Math.abs(this._pelvis) > 0.002) {
        if (blend < 1) fin.lerp(f.A, 1 - blend); // keep f.fin unblended for the next solve
        this._twoBoneIK(up, leg, foot, fin, 1);
        foot.quaternion.copy(wquat(foot.parent, T.q2).invert().multiply(T.q));
        // Only the ankle height is read before _afterPose refreshes the toes.
        foot.updateWorldMatrix(false, false);
      }
      if (f.onSurface) {
        // At full extension the leg can fall short of the requested height.
        if (blend === 1) f.fin.y = foot.matrixWorld.elements[13];
        f.ankleVy = hasPose ? (f.fin.y - lastY) / dt : 0;
      }
      const toe = i ? b.rToe : b.lToe;
      if (toe && tip) this._toeFlex(foot, toe, tip, i, blend * smoothstep(clamp(1 - (f.hT - f.minT) / 0.03, 0, 1)));
    }
  }

  /** Pelvis drop + two-bone leg IK keeping each foot's animated world position and orientation. */
  _crouchLegs(w) {
    const b = this.bones, T = _cl;
    if (!b.hips?.parent || !b.lUp || !b.lLeg || !b.lFoot || !b.rUp || !b.rLeg || !b.rFoot) return;
    wpos(b.lFoot, T.lp); wquat(b.lFoot, T.lq); wpos(b.rFoot, T.rp); wquat(b.rFoot, T.rq);
    const fx = -Math.sin(this.bodyYaw), fz = -Math.cos(this.bodyYaw); // body forward (yaw 0 = -Z)
    // The bot's moving crouch used to lift its head 26 cm above the
    // stationary pose as soon as the first step blended in.
    const drop = (Character.CROUCH_DROP + (this.player ? 0 : 0.11)) * w;
    T.d.set(-fx * drop * 0.25, -drop, -fz * drop * 0.25); // down, and the seat back a little
    T.n.setFromMatrix4(T.m.copy(b.hips.parent.matrixWorld).invert());
    b.hips.position.add(T.d.applyMatrix3(T.n));
    this._refreshLegs();
    const rx = Math.cos(this.bodyYaw), rz = -Math.sin(this.bodyYaw); // body right
    for (const [up, leg, foot, tp, tq, side] of [[b.lUp, b.lLeg, b.lFoot, T.lp, T.lq, -1], [b.rUp, b.rLeg, b.rFoot, T.rp, T.rq, 1]]) {
      this._twoBoneIK(up, leg, foot, tp, 1);
      this._pole(up, leg, foot, T.pole.set(fx + rx * side * 0.3, 0, fz + rz * side * 0.3), 0.5 * w);
      foot.quaternion.copy(wquat(foot.parent, T.q).invert().multiply(tq));
      foot.updateMatrixWorld(true);
    }
  }

  _pole(A, B, C, poleDir, weight) {
    const a = wpos(A, _ik.a), bb = wpos(B, _ik.b), c = wpos(C, _ik.c);
    const axis = _ik.ax0.subVectors(c, a);
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    const e = _ik.ab.subVectors(bb, a); e.addScaledVector(axis, -e.dot(axis));
    const pd = _ik.tmp.copy(poleDir); pd.addScaledVector(axis, -pd.dot(axis));
    if (e.lengthSq() < 1e-6 || pd.lengthSq() < 1e-6) return;
    e.normalize(); pd.normalize();
    let ang = Math.acos(clamp(e.dot(pd), -1, 1));
    if (_ik.ax1.crossVectors(e, pd).dot(axis) < 0) ang = -ang;
    _ik.r0.setFromAxisAngle(axis, ang * weight);
    this._rotateW(A, _ik.r0);
    this._refreshLimb(A, B, C);
  }

  /** Bolt-action cycle for the right hand (wrap space): lift, back, forward, down. */
  _boltHand(out, t) {
    const k = (a, b) => clamp((t - a) / (b - a), 0, 1);
    const reach = Math.sin(Math.min(1, t * 1.25) * Math.PI); // out to the bolt and back to the grip
    const back = Math.sin(k(0.25, 0.75) * Math.PI);
    out.set(0.05 * reach, (this.boreY + 0.01) * reach, (-0.06 + back * 0.09) * reach);
  }

  /**
   * Left-hand magazine path during a reload (fractions from the steel-tide reload profile):
   * handguard → mag → strip → drop → pouch → new mag → seat → slap/charge → handguard.
   * Writes the target into `out` (wrap space, or world space for the pouch: returns false).
   */
  _reloadHand(bot, out, rw) {
    const w = bot.weapon, s = w.stats;
    const t = w.state === 'reload' ? clamp(w.stateTime / Math.max(0.1, w.stateDur), 0, 1) : 1;
    const wrapM = this.weaponObj.matrixWorld;
    if (s.tube) {
      // Each step has its own clock. The first includes the longer opening pose.
      this._pouch(_v7);
      _v3.set(0.0, -0.05, -0.12).applyMatrix4(wrapM); // loading port under the receiver
      const k = t < 0.5 ? smooth(t / 0.5) : 1 - smooth((t - 0.5) / 0.5);
      out.applyMatrix4(wrapM).lerp(_v7.lerp(_v3, k), rw);
      return false;
    }
    const P = RELOAD_PHASES[s.pistol ? 'sidearm' : s.cls === 'Sniper Rifle' || s.cls === 'Marksman Rifle' ? 'long' : 'rifle'];
    const grab = this.magGrabLocal || DEFAULT_MAG_GRAB;
    const keys = this._reloadKeys || (this._reloadKeys = Array.from({ length: 9 }, () => ({ t: 0, p: new THREE.Vector3(), world: false })));
    const set = (i, tt, v, world = false) => { keys[i].t = tt; keys[i].p.copy(v); keys[i].world = world; };
    set(0, 0, this.gripLocal);
    set(1, P.reach, grab);
    set(2, P.reach + 0.1, _v3.copy(grab).add(_v2.set(-0.02, -0.16, 0.03)));
    set(3, P.stow - 0.05, _v3.copy(grab).add(_v2.set(-0.12, -0.26, 0.08)));
    set(4, P.acquire, this._pouch(_v3), true);
    set(5, P.seat - 0.1, _v3.copy(grab).add(_v2.set(0, -0.14, 0.02)));
    set(6, P.seat, grab);
    set(7, P.action, w.reloadType === 'empty' ? _v3.set(-0.045, this.boreY + 0.02, this.buttLocal.z * 0.45) : _v3.copy(grab).add(_v2.set(0, -0.02, -0.03)));
    set(8, 1, this.gripLocal);
    let i = 0;
    while (i < 7 && t > keys[i + 1].t) i++;
    const k0 = keys[i], k1 = keys[i + 1];
    const f = smooth(clamp((t - k0.t) / Math.max(1e-3, k1.t - k0.t), 0, 1));
    const a = _v2.copy(k0.p), c = _v3.copy(k1.p);
    if (!k0.world) a.applyMatrix4(wrapM);
    if (!k1.world) c.applyMatrix4(wrapM);
    this._reloadT = t;
    out.applyMatrix4(wrapM).lerp(a.lerp(c, f), rw);
    if (this.magWell && this.mag && ((t >= P.reach + 0.02 && t < P.stow - 0.05) || (t >= P.acquire - 0.02 && t < P.seat))) {
      // Holding the magazine (it follows the palm, _updateMag): strip and seat it along the well's axis.
      const toGun = _wm.copy(this.mag.parent.matrixWorld).invert();
      const g = _wg.copy(grab).applyMatrix4(wrapM).applyMatrix4(toGun), d = _wd.copy(out).applyMatrix4(toGun).sub(g);
      followWell(this.magWell, d, _wq.identity());
      out.copy(d.add(g).applyMatrix4(this.mag.parent.matrixWorld));
    }
    return false;
  }

  /** Spare-magazine pouch on the left front of the vest (world). */
  _pouch(out) {
    const b = this.bones;
    wpos(b.spine1, out);
    const yaw = this.bodyYaw + this.twist * 0.6;
    out.x += -Math.cos(yaw) * 0.1 - Math.sin(yaw) * 0.16;
    out.z += Math.sin(yaw) * 0.1 - Math.cos(yaw) * 0.16;
    out.y -= 0.08;
    return out;
  }

  /** Magazine: in the gun, in the left hand (old one stripped, then dropped; new one from the pouch). */
  _updateMag(bot, rw) {
    const mag = this.mag;
    if (!mag) return;
    const w = bot.weapon, s = w.stats;
    const P = RELOAD_PHASES[s.cls === 'Sniper Rifle' || s.cls === 'Marksman Rifle' ? 'long' : 'rifle'];
    const t = w.state === 'reload' && !s.tube ? clamp(w.stateTime / Math.max(0.1, w.stateDur), 0, 1) : -1;
    let inHand = false;
    if (t >= P.reach + 0.02 && t < P.stow - 0.05) inHand = true; // old mag stripped
    else if (t >= P.stow - 0.05 && t < P.acquire - 0.02) { // released: falls away; hand empty
      if (!this._magDropped) { this._magDropped = true; this._dropMag(bot); }
      mag.visible = false; return;
    } else if (t >= P.acquire - 0.02 && t < P.seat) inHand = true; // fresh mag
    if (t < 0 || t < P.reach) this._magDropped = false;
    mag.visible = true;
    if (!inHand) { mag.position.copy(this.magHome.p); mag.quaternion.copy(this.magHome.q); mag.scale.copy(this.magHome.s); return; }
    // Follow the left palm, keeping the magazine's orientation relative to the gun (it slides straight out).
    const b = this.bones;
    wpos(b.lHand, _v2);
    if (b.lMid) { wpos(b.lMid, _v3); _v2.lerp(_v3, 0.5); }
    _m1.copy(mag.parent.matrixWorld).invert();
    _v2.applyMatrix4(_m1); // palm in gun space
    // offset so the grab point (bottom of the mag) sits in the palm
    _v3.copy(this.magGrabLocal).applyMatrix4(this.weaponObj.matrixWorld).applyMatrix4(_m1);
    _v4.copy(this.magHome.p);
    mag.position.copy(_v4).add(_v2.sub(_v3));
    mag.quaternion.copy(this.magHome.q);
    if (this.magWell) {
      // In the well it runs along the well's axis (the palm is led there too, _reloadHand), not through the receiver.
      _v2.copy(mag.position).sub(_v4);
      followWell(this.magWell, _v2, _wq.identity());
      mag.position.copy(_v4).add(_v2);
    }
  }

  _dropMag(bot) {
    const mag = this.mag, scene = this.root.parent;
    if (!mag || !scene) return;
    mag.updateWorldMatrix(true, false);
    let d = this.magsDropped.find((m) => !m.alive);
    if (!d) {
      if (this.magsDropped.length >= 3) d = this.magsDropped[0];
      else { d = { obj: mag.clone(true), alive: false, v: new THREE.Vector3(), spin: new THREE.Vector3() }; this.magsDropped.push(d); }
    }
    if (d.obj.parent !== scene) scene.add(d.obj);
    mag.matrixWorld.decompose(d.obj.position, d.obj.quaternion, d.obj.scale);
    d.obj.visible = true; d.alive = true; d.t = 0; d.ground = bot.position.y + 0.02; d.rest = false;
    d.v.set((Math.random() - 0.5) * 0.6, -0.5, (Math.random() - 0.5) * 0.6);
    d.spin.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6);
  }

  _retireDroppedMags() {
    for (const d of this.magsDropped) {
      d.alive = false;
      d.obj.visible = false;
      d.obj.removeFromParent(); // geometry and materials are shared
    }
  }

  _updateDroppedMags(dt) {
    for (const d of this.magsDropped) {
      if (!d.alive) continue;
      d.t += dt;
      if (!d.rest) {
        d.v.y -= 9.8 * dt;
        d.obj.position.addScaledVector(d.v, dt);
        d.obj.rotation.x += d.spin.x * dt; d.obj.rotation.z += d.spin.z * dt;
        if (d.obj.position.y <= d.ground) { d.obj.position.y = d.ground; if (d.v.y < -1.5) { d.v.y *= -0.25; d.v.x *= 0.5; d.v.z *= 0.5; } else d.rest = true; }
      }
      if (d.t > 12) { d.obj.position.y -= dt * 0.05; if (d.t > 13) { d.alive = false; d.obj.visible = false; } }
    }
  }

  /** Analytic two-bone IK (after D. Holden), blended by weight. Allocation-free. */
  _twoBoneIK(A, B, C, target, weight, pin = false) {
    const a = wpos(A, _ik.a), b = wpos(B, _ik.b), c = wpos(C, _ik.c);
    const t = _ik.t.copy(c).lerp(target, weight);
    const lab = b.distanceTo(a), lcb = c.distanceTo(b);
    const lat = clamp(t.distanceTo(a), 0.01, (lab + lcb) * 0.999);
    const ac = _ik.ac.subVectors(c, a), ab = _ik.ab.subVectors(b, a);
    const acN = _ik.acN.copy(ac).normalize(), abN = _ik.abN.copy(ab).normalize();
    const bcN = _ik.bcN.subVectors(c, b).normalize(), atN = _ik.atN.subVectors(t, a).normalize();
    const ac_ab_0 = Math.acos(clamp(acN.dot(abN), -1, 1));
    const ba_bc_0 = Math.acos(clamp(-abN.dot(bcN), -1, 1));
    const ac_at_0 = Math.acos(clamp(acN.dot(atN), -1, 1));
    const ac_ab_1 = Math.acos(clamp((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat), -1, 1));
    const ba_bc_1 = Math.acos(clamp((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb), -1, 1));
    const axis0 = _ik.ax0.crossVectors(ac, ab);
    if (axis0.lengthSq() < 1e-12) return;
    axis0.normalize();
    const axis1 = _ik.ax1.crossVectors(ac, atN);
    const aInv = wquat(A, _ik.qa).invert(), bInv = wquat(B, _ik.qb).invert();
    _ik.r0.setFromAxisAngle(_ik.tmp.copy(axis0).applyQuaternion(aInv), ac_ab_1 - ac_ab_0);
    _ik.r1.setFromAxisAngle(_ik.tmp.copy(axis0).applyQuaternion(bInv), ba_bc_1 - ba_bc_0);
    if (axis1.lengthSq() > 1e-12) _ik.r2.setFromAxisAngle(_ik.tmp.copy(axis1).normalize().applyQuaternion(aInv), ac_at_0);
    else _ik.r2.identity();
    // A locked foot needs the bend in the original leg plane, followed by
    // the swing toward the anchor. Local rotations apply right to left.
    if (pin || C === this.bones.lFoot || C === this.bones.rFoot) A.quaternion.multiply(_ik.r2).multiply(_ik.r0);
    else A.quaternion.multiply(_ik.r0).multiply(_ik.r2);
    B.quaternion.multiply(_ik.r1);
    this._refreshLimb(A, B, C);
  }

  // ---------------- death ----------------
  _startDeath(bot) {
    this._hidden = false;
    const hit = this.lastHit;
    const dir = _v1.set(0, 0, 0);
    if (hit?.dir) dir.set(hit.dir.x, 0, hit.dir.z);
    if (dir.lengthSq() < 1e-6) dir.set(Math.sin(this.bodyYaw), 0, Math.cos(this.bodyYaw)); // fall backward
    dir.normalize();
    if (!this.player && (!this.forceDeathMode || this.forceDeathMode === 'ragdoll')) {
      // Take over the actual visible pose, including foot IK, flinch and jump
      // height. The mixer is dormant until onSpawn resets the borrowed body.
      this._procSaved = false;
      this.oneShot = null;
      if (this._lastX === undefined) this.root.position.copy(bot.position);
      this.root.updateMatrixWorld(true);
      // The ragdoll root follows the hips. Cover the full reach of either arm
      // from that point, including the cap and merged shadow in every view.
      const hips = wpos(this.bones.hips, _v2);
      for (const { mesh, fallen } of this._skinBounds) {
        mesh.boundingSphere = fallen.set(hips, 1.5).applyMatrix4(_m1.copy(mesh.matrixWorld).invert());
      }
      const d = this.dying = { mode: 'ragdoll', t: 0, lift: this.pivot.position.y, still: false, dir: dir.clone() };
      d.ragdoll = new Ragdoll(this, bot, hit, d.dir);
      this._dropProp(bot, d);
      return;
    }
    this._restoreProc();
    const explosive = hit?.type === 'grenade' || hit?.type === 'explosion';
    const shotgun = hit?.weapon && /m870|shotgun/i.test(hit.weapon);
    const headshot = !!hit?.headshot;
    // Clip falls backward: its "push" direction is the body's back.
    const backYaw = Math.atan2(dir.x, dir.z); // yaw whose backward vector == dir
    const off = wrapPi(backYaw - this.bodyYaw);
    const phys = bot.game?.physics;
    const clear = (yaw, dist) => {
      if (!phys || !Number.isFinite(bot.position.x + bot.position.y + bot.position.z + yaw + dist)) return true;
      _v2.set(bot.position.x, bot.position.y + 0.5, bot.position.z);
      _v3.set(Math.sin(yaw), 0, Math.cos(yaw));
      return !phys.raycast(_v2, _v3, dist, G.WORLD);
    };
    // Pushed backward / sideways → the authored backward fall, yawed (≤100°) to go with the hit.
    // Pushed forward (shot from behind) → knees buckle and the body pitches onto its front.
    // Real casualties mostly collapse at the knees (REFERENCE_ENEMIES §hits: ~70% knee buckle, ~20%
    // twisting fall, ≤10% thrown backward) — the authored backward fall is the minority case.
    // The backward clip starts standing. Use the knee fold from a crouch to avoid popping upright.
    let mode = bot.crouch > 0.5 || Math.abs(off) > 105 * DEG || Math.random() < 0.9 ? 'topple' : 'clip';
    if (this.forceDeathMode) mode = this.forceDeathMode; // debug / tests
    const d = {
      mode, t: 0, fadeW: 0, rate: headshot ? 1.35 : explosive ? 1.2 : 0.88 + Math.random() * 0.25,
      fromYaw: this.bodyYaw, toYaw: this.bodyYaw, dir: dir.clone(), angle: 0, angVel: 0, landed: false,
      // Knockback: a short stagger-slide, bigger for buckshot / blasts.
      slide: explosive ? 1.0 : shotgun ? 0.3 : headshot ? 0.05 : 0.05 + Math.random() * 0.1, slid: 0, maxSlide: 0,
      groundY: bot.position.y, lift: 0, origin: bot.position.clone(),
    };
    if (mode === 'clip') {
      const target = this.bodyYaw + clamp(off, -100 * DEG, 100 * DEG);
      if (clear(target, 1.9)) d.toYaw = target;
      else if (clear(this.bodyYaw, 1.9)) d.toYaw = this.bodyYaw; // wall behind the hit line: fall straight back
      else mode = d.mode = 'topple'; // back to a wall: crumple forward instead
    }
    if (mode === 'topple') {
      // Forward along the body (biased toward the hit), avoiding walls.
      const fwdYaw = this.bodyYaw + Math.PI;
      let yaw = fwdYaw + clamp(wrapPi(Math.atan2(dir.x, dir.z) - fwdYaw), -0.9, 0.9);
      for (const t of [0, 0.5, -0.5, 1.0, -1.0]) if (clear(yaw + t, 1.6)) { yaw += t; break; }
      d.fallYaw = yaw; // world yaw of fall direction (vector (sin, 0, cos))
      d.angVel = explosive ? 2.5 : 0.5 + Math.random() * 0.4;
      d.kneel = explosive ? 0.05 : headshot ? 0.06 : 0.14 + Math.random() * 0.1; // time spent buckling before the topple
      d.forward = true;
    }
    // Knockback slide distance, clipped by walls.
    if (phys && Number.isFinite(bot.position.x + bot.position.y + bot.position.z + d.dir.x + d.dir.z + d.slide)) {
      _v2.set(bot.position.x, bot.position.y + 0.4, bot.position.z);
      const h = phys.raycast(_v2, d.dir, d.slide + 0.6, G.WORLD);
      d.maxSlide = h ? Math.max(0, h.distance - 0.6) : d.slide;
    } else d.maxSlide = d.slide;
    d.slideV = Math.sqrt(2 * 7 * Math.min(d.slide, d.maxSlide)); // decelerate at 7 m/s²
    this.dying = d;

    // Animation: cross-fade every layer into the death pose (weights scaled from where they are, so
    // each bone's total stays 1 — no bind-pose blending).
    this.oneShot = null;
    d.w0 = new Map();
    for (const a of [...Object.values(this.lowerActions), ...Object.values(this.upperActions), ...this.mocapActions.map((m) => m.a)]) { d.w0.set(a, a.getEffectiveWeight()); a.timeScale = 0; }
    if (mode === 'clip') { this.deathAction.reset(); this.deathAction.timeScale = d.rate; this.deathAction.play(); this.deathAction.setEffectiveWeight(0); }
    else if (!d.forward) { this.downedAction.reset(); this.downedAction.timeScale = 1; this.downedAction.play(); this.downedAction.setEffectiveWeight(0); d.poses = [this.downedAction]; }
    else {
      const lo = this.toppleLoAction, up = this.toppleUpAction;
      lo.reset(); lo.play(); lo.time = 0.4; lo.timeScale = 0; lo.setEffectiveWeight(0);
      up.reset(); up.play(); up.time = up.getClip().duration * 0.3; up.timeScale = 0; up.setEffectiveWeight(0); // arms flung, spine still neutral
      d.poses = [lo, up];
      if (this.proneAction) { const pr = this.proneAction; pr.reset(); pr.play(); pr.time = 0.3; pr.timeScale = 0; pr.setEffectiveWeight(0); }
      // Knee-buckle collapse: the body folds where it stood and pitches onto its front, often with a
      // twist toward the hit side.
      // Give the knees time to fold under the torso before the prone pose reaches the floor.
      d.fallDur = headshot ? 0.42 : (explosive ? 0.62 : 0.52) + Math.random() * 0.1;
      d.spin = clamp(wrapPi(d.fallYaw - (this.bodyYaw + Math.PI)), -0.7, 0.7) * (0.5 + Math.random() * 0.5);
    }
    this.hitAction.setEffectiveWeight(0);

    this._dropProp(bot, d);
  }

  _dropProp(bot, d) {
    if (this.weaponObj) {
      const w = this.weaponObj;
      w.updateMatrixWorld(true);
      w.getWorldPosition(_v2); w.getWorldQuaternion(_q1);
      this.root.parent?.add(w);
      w.position.copy(_v2); w.quaternion.copy(_q1);
      // A released prop keeps the character's travel. The impact on the
      // body shouldn't launch a separate object up past the head.
      const vel = new THREE.Vector3().copy(bot.velocity || _v3.set(0, 0, 0)).clampLength(0, 3.4);
      vel.y = (bot.jumpY > 0 ? bot.jumpV || 0 : 0) - 0.3;
      vel.addScaledVector(d.dir, 0.23);
      this.drop = {
        vel, contacts: d.ragdoll?.contacts,
        spin: new THREE.Vector3((Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 5),
        ground: bot.position.y + 0.035, rest: false,
      };
    }
  }

  _updateDead(dt, bot) {
    if (!this.dying) this._startDeath(bot);
    this.deadTime += dt;
    const d = this.dying, root = this.root;
    d.t += dt;
    if (d.mode === 'ragdoll') {
      if (d.ragdoll?.update(dt, root)) {
        d.still = true;
        d.ragdoll = null;
      }
      this._finishDeath(dt, d);
      return;
    }
    // Knockback slide.
    if (d.slideV > 0) {
      const step = Math.min(d.slideV * dt, d.maxSlide - d.slid);
      d.slid += Math.max(0, step);
      d.slideV = Math.max(0, d.slideV - (d.t > (d.kneel ?? 0.2) ? 14 : 7) * dt); // friction doubles once the body is going down
    }
    root.position.set(d.origin.x + d.dir.x * d.slid, d.groundY, d.origin.z + d.dir.z * d.slid);

    // Once the animation, slide and ground correction have all stopped,
    // the same skeleton can be reused until this body leaves the scene.
    if (d.still) {
      this._finishDeath(dt, d);
      return;
    }

    // Blend all live layers out, the death layer in.
    d.fadeW = Math.min(1, d.fadeW + dt / (d.mode === 'clip' ? 0.12 : 0.18));
    const fw = d.fadeW;
    if (!d.frozen) {
      for (const [a, w0] of d.w0) a.setEffectiveWeight(w0 * (1 - fw));
      if (fw >= 1) {
        for (const a of d.w0.keys()) a.stop();
        this.hitAction.stop();
        d.frozen = true;
      }
    }
    if (d.mode === 'clip') {
      this.deathAction.setEffectiveWeight(fw);
      const k = clamp(d.t / 0.35, 0, 1);
      this.bodyYaw = d.fromYaw + wrapPi(d.toYaw - d.fromYaw) * (1 - Math.pow(1 - k, 3));
      root.rotation.set(0, this.bodyYaw, 0);
      this.mixer.update(dt);
    } else {
      // Knees buckle into a slump, then the whole body topples about the feet along the hit.
      if (this.proneAction) {
        // fall progress: gravity-like ease-in, then a small settle bounce
        const u = clamp((d.t - d.kneel) / d.fallDur, 0, 1.4);
        let pw = u < 1 ? u * u : 1;
        if (u >= 1) { pw = 1 - Math.sin(Math.min(1, (u - 1) / 0.4) * Math.PI) * 0.06; d.landed = u >= 1.4; }
        pw = clamp(pw, 0, 1);
        this.toppleLoAction.setEffectiveWeight(fw * (1 - pw));
        this.toppleUpAction.setEffectiveWeight(fw * (1 - pw));
        this.proneAction.setEffectiveWeight(fw * pw);
        this.bodyYaw = d.fromYaw + d.spin * smooth(clamp(u, 0, 1));
        d.angle = 0;
      } else for (const a of d.poses) a.setEffectiveWeight(fw);
      this._restoreProc();
      this.mixer.update(dt);
      root.rotation.set(0, this.bodyYaw, 0);
      if (!this.proneAction && d.t > d.kneel && !d.landed) {
        d.angVel += (3.2 + 9 * Math.sin(d.angle)) * dt; // gravity torque grows as it tips
        d.angle += d.angVel * dt;
        if (d.angle >= Math.PI / 2 - 0.08) { d.angle = Math.PI / 2 - 0.08; d.angVel *= -0.18; if (Math.abs(d.angVel) < 0.2) d.landed = true; }
      }
      // Axis perpendicular to the fall direction, in root-local space.
      const local = d.fallYaw - this.bodyYaw;
      _v2.set(Math.sin(local), 0, Math.cos(local));
      _v3.crossVectors(UP, _v2).normalize();
      this.pivot.quaternion.setFromAxisAngle(_v3, d.angle);
    }
    {
      // Ease out the backward clip's extra root travel. A hard cap stops the hips mid-fall while
      // the feet keep moving. Work relative to the root so knockback and wall clearance stay intact.
      if (this.bones.hips) {
        this.pivot.position.x = 0; this.pivot.position.z = 0;
        this.bones.hips.updateWorldMatrix(true, false);
        wpos(this.bones.hips, _v4);
        const ex = _v4.x - root.position.x, ez = _v4.z - root.position.z, dd = Math.hypot(ex, ez);
        const lim = d.mode === 'clip' ? 0.32 * Math.tanh(dd / 0.32) : 0.32;
        if (dd > lim && dd > 1e-6) {
          const k = (dd - lim) / dd, wx = -ex * k, wz = -ez * k, a = -this.bodyYaw; // world shift → root-local
          this.pivot.position.x = wx * Math.cos(a) + wz * Math.sin(a);
          this.pivot.position.z = -wx * Math.sin(a) + wz * Math.cos(a);
        }
      }
    }
    this.pivot.position.y = d.lift;
    root.updateMatrixWorld(true);
    // Settle: keep the lowest body point just on the ground (bones are joint centres: add flesh).
    if (this.deadTime < Character.CORPSE_TIME) {
      const lift = d.lift;
      this._groundCorpse(d, dt);
      const finished = d.mode === 'clip' ? this.deathAction.paused : d.landed;
      d.still = d.frozen && finished && !d.slideV && d.lift === lift;
    }
    this._finishDeath(dt, d);
  }

  _finishDeath(dt, d) {
    const sinkStart = Character.CORPSE_TIME;
    this.root._settled = d.still && this.deadTime < sinkStart;
    if (this.deadTime >= sinkStart) {
      // Leaving the ground releases the final procedural knee bend once.
      if (this._procSaved) {
        this._restoreProc();
        this.root.updateMatrixWorld(true);
      }
      // Late sink below the floor, then hide.
      this.pivot.position.y = d.lift - (this.deadTime - sinkStart) * 0.16;
    }
    this.root.visible = this.deadTime < sinkStart + 2.5;
    if (!this.root.visible && this.magsDropped.length) this._retireDroppedMags();
    this._updateDrop(dt);
  }

  _groundCorpse(d, dt) {
    const b = this.bones;
    // The crouch has the left foot forward. Fold that shin first, then both together, as the
    // knees roll onto the floor. Straightening too early vaults the whole body over the toes.
    const prone = d.mode === 'topple' && this.proneAction?.getEffectiveWeight();
    if (prone > 0 && prone < 1 && b.lLeg && b.rLeg) {
      this._saveProc();
      const bend = 0.6 * Math.sin(Math.PI * prone);
      _v2.set(-Math.cos(this.bodyYaw), 0, Math.sin(this.bodyYaw));
      this._rotateW(b.lLeg, _q3.setFromAxisAngle(_v2, bend + 0.8 * Math.sin(Math.PI * Math.sqrt(prone))));
      this._rotateW(b.rLeg, _q3.setFromAxisAngle(_v2, bend));
      b.lLeg.updateMatrixWorld(true); b.rLeg.updateMatrixWorld(true);
    }
    let minY = Infinity;
    for (const k of ['hips', 'spine2', 'head', 'lLeg', 'rLeg', 'lFoot', 'rFoot']) {
      const bone = b[k];
      if (!bone) continue;
      _v4.setFromMatrixPosition(bone.matrixWorld);
      const r = k === 'head' || k === 'hips' || k === 'spine2' ? 0.12 : 0.055;
      minY = Math.min(minY, _v4.y - r);
    }
    const err = minY - d.groundY;
    // Never let the body pass through the floor; once it has come to rest, ease the lowest point
    // down onto it (the authored clip / topple can leave it hovering a few cm).
    const settled = d.mode === 'clip' ? d.t * d.rate > this.tpl.death.duration * 0.8 : d.landed;
    if (err < 0) d.lift -= err;
    else if (d.lift > 0) d.lift -= Math.min(err, d.lift, dt * (settled ? 2.5 : 1.2));
    this.pivot.position.y = d.lift;
  }

  _updateDrop(dt) {
    const dr = this.drop, w = this.weaponObj;
    if (!dr || !w) return;
    if (this.deadTime >= Character.CORPSE_TIME + 2.5) { w.visible = false; return; }
    if (!dr.rest) {
      dr.vel.y -= 9.8 * dt;
      w.position.addScaledVector(dr.vel, dt);
      _q1.setFromEuler(_e2.set(dr.spin.x * dt, dr.spin.y * dt, dr.spin.z * dt));
      w.quaternion.multiply(_q1);
      if (dr.contacts ? dr.contacts.resolve(w.position, 0.04) : w.position.y <= dr.ground) {
        if (dr.contacts) dr.ground = w.position.y;
        else w.position.y = dr.ground;
        if (dr.vel.y < -2) { dr.vel.y *= -0.12; dr.vel.x *= 0.5; dr.vel.z *= 0.5; dr.spin.multiplyScalar(0.4); }
        else { dr.rest = true; dr.settle = 0; dr.contacts = null; }
      }
    } else if (dr.settle < 1) {
      // Lay it on its side: keep heading, roll flat.
      dr.settle = Math.min(1, dr.settle + dt * 5);
      _v2.set(0, 0, -1).applyQuaternion(w.quaternion); _v2.y = 0;
      if (_v2.lengthSq() < 1e-4) _v2.set(0, 0, -1);
      const yaw = Math.atan2(-_v2.x, -_v2.z);
      _q1.setFromEuler(_e1.set(0, yaw, Math.PI / 2, 'YXZ'));
      w.quaternion.slerp(_q1, dr.settle);
    }
    if (this.deadTime > Character.CORPSE_TIME) w.position.y = dr.ground - (this.deadTime - Character.CORPSE_TIME) * 0.06;
  }

  // ---------------- hitboxes ----------------
  /** Bone-driven capsule hitboxes in world space (pooled; refreshed once per frame). */
  hitboxes(bot) {
    const b = this.bones;
    if (!b.head) return [];
    if (this._hbFrame === this._frame && this._hb) return this._hb;
    this._hbFrame = this._frame;
    if (this._matrixFrame !== this._frame) { this.root.updateMatrixWorld(true); this._matrixFrame = this._frame; }
    const tactical = this.tpl.scene !== this.tpl.gltf.scene;
    if (!this._hb) {
      const mk = (part, r, mult) => ({ part, a: new THREE.Vector3(), b: new THREE.Vector3(), r, mult });
      this._hb = [
        mk('head', tactical ? 0.09 : 0.098, 1.5), mk('torso', 0.21, 1), mk('torso', 0.19, 1),
        mk('legs', 0.095, 0.85), mk('legs', 0.075, 0.85), mk('legs', 0.095, 0.85), mk('legs', 0.075, 0.85),
        mk('arms', 0.06, 0.85), mk('arms', 0.05, 0.85), mk('arms', 0.06, 0.85), mk('arms', 0.05, 0.85),
        mk('legs', 0.06, 0.85), mk('legs', 0.06, 0.85),
      ];
    }
    const P = (bone, out) => out.setFromMatrixPosition(bone.matrixWorld);
    const hb = this._hb;
    const head = P(b.head, _v1), neck = P(b.neck, _v2), sp2 = P(b.spine2, _v3), hips = P(b.hips, _v4);
    // Fit the jaw and crown of each skinned head. The head-top marker already
    // reaches the cap. Use unit bone axes so offsets stay in metres on both rigs.
    const up = _v5.setFromMatrixColumn(b.head.matrixWorld, 1).normalize();
    const forward = _v6.setFromMatrixColumn(b.head.matrixWorld, 2).normalize();
    hb[0].a.copy(head).addScaledVector(up, tactical ? 0.045 : 0.067).addScaledVector(forward, tactical ? 0.05 : 0.03);
    hb[0].b.copy(head).addScaledVector(up, tactical ? 0.125 : 0.14);
    if (tactical) hb[0].b.addScaledVector(forward, -0.01);
    // Torso: pelvis → chest, chest → base of neck.
    hb[1].a.copy(hips).y += 0.02; hb[1].b.copy(sp2);
    hb[2].a.copy(sp2); hb[2].b.copy(neck).lerp(sp2, 0.25);
    const limb = (i, x, y) => { P(b[x], hb[i].a); P(b[y], hb[i].b); };
    limb(3, 'lUp', 'lLeg'); limb(4, 'lLeg', 'lFoot'); limb(5, 'rUp', 'rLeg'); limb(6, 'rLeg', 'rFoot');
    limb(7, 'lArm', 'lFore'); limb(8, 'lFore', 'lHand'); limb(9, 'rArm', 'rFore'); limb(10, 'rFore', 'rHand');
    // Forearm capsules run on through the palm.
    if (b.lMid) P(b.lMid, hb[8].b); if (b.rMid) P(b.rMid, hb[10].b);
    if (b.lToe && b.rToe) { limb(11, 'lFoot', 'lToe'); limb(12, 'rFoot', 'rToe'); hb.length = 13; } else hb.length = 11;
    return hb;
  }

  /** Dev aid: draw the hitbox capsules (wireframe) attached to the scene. */
  debugHitboxes(scene, bot) {
    if (!this._dbg) {
      this._dbg = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true, depthTest: false, transparent: true, opacity: 0.6 });
      for (let i = 0; i < 13; i++) this._dbg.add(new THREE.Mesh(new THREE.CapsuleGeometry(1, 1, 4, 8), mat));
      scene.add(this._dbg);
    }
    const hb = this.hitboxes(bot);
    hb.forEach((h, i) => {
      const m = this._dbg.children[i];
      const len = h.a.distanceTo(h.b);
      m.position.copy(h.a).add(h.b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(UP, _v1.subVectors(h.b, h.a).normalize());
      m.geometry.dispose();
      m.geometry = new THREE.CapsuleGeometry(h.r, Math.max(0.001, len), 4, 8);
    });
  }
}

Character.CORPSE_TIME = 7;
Character.STANCE_YAW = -30 * DEG; // hips 30° to the firing side (TC 3-22.9)
Character.TWIST_TRIM = -12 * DEG; // shoulders stay ~12° bladed
CharacterTemplate.symmetricGait = true; // mirror-average the mocap cycles (QA can disable it to measure the source asymmetry)
Character.LEAN_IN = 0.09; // rad of extra forward lean when planted and aiming
Character.POCKET_Y = 0.06; // shoulder-pocket height trim (m): bore ≈ 6.5 cm under the eye
Character.CROUCH_DROP = 0.24; // crouch-walk pelvis drop (m): hips ~0.97 → ~0.73, knees ~80–95° in stance
Character.CROUCH_LEAN = 0.22; // extra forward chest lean (rad) while crouch-walking
