// Submit repeatable in-game views to the shared Chromium QA runner.
// node tools/qa/wall_views.mjs [depot orchard saffron]
import { execFileSync } from 'node:child_process';

// All three exposed jambs face +Z. Record the finite collision face,
// so passing the plane through the opening doesn't count as penetration.
const sites = {
  depot: { x: 0.35, z: 20.04, left: 0, right: 10.7, primary: 'm4' },
  orchard: { x: 2.13, z: 8.68, left: 1.84, right: 2.42, primary: 'm24' },
  saffron: { x: 20.98, z: 16.995, left: 20.7, right: 21.36, primary: 'mp5' },
};

// Runs in-page. Freeze AI decisions, keep the real player controller,
// map collisions, camera, both animation systems and renderer.
function stage({ x, z, left, right, primary }) {
  const g = __game, q = __qa, p = g.player, vm = g.viewmodel;
  const pos = (offset, d) => [x + offset, 0.01, z + d];
  const round = n => Number.isFinite(n) ? +n.toFixed(4) : null;
  const world = vm.holder.matrix.clone(), point = p.position.clone(), mid = point.clone();
  let enemy, isEnemy, motion;

  // Independent of the game's probes. Sample all vertices of the held
  // mesh through its actual draw transforms at 60 Hz. Foreground assets
  // live in a separate scene. Use the same camera mapping as worldPoint.
  function sample() {
    const model = enemy.model;
    const root = isEnemy ? model.weaponObj : vm.rig.gun;
    root.updateWorldMatrix(true, true);
    root.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      const a = mesh.geometry.attributes.position;
      world.copy(mesh.matrixWorld);
      if (!isEnemy) world.premultiply(vm.viewCam.matrixWorldInverse).premultiply(g.renderer.camera.matrixWorld);
      for (let i = 0; i < a.count; i++) {
        point.fromBufferAttribute(a, i).applyMatrix4(world);
        motion.floor = Math.min(motion.floor, point.y);
        if (point.x >= left && point.x <= right) motion.gap = Math.min(motion.gap, point.z - z);
      }
    });
    const blend = isEnemy ? model.wallLower : vm.wallBlend;
    if (motion.last != null && Math.abs(blend - motion.last) > motion.step) {
      motion.step = Math.abs(blend - motion.last);
      motion.at = motion.frames;
    }
    if (isEnemy) {
      const { lHand, lMid, rHand, rMid } = model.bones;
      const palmError = (hand, finger, target) =>
        hand.getWorldPosition(point).lerp(finger.getWorldPosition(mid), 0.5).distanceTo(target);
      motion.palm = Math.max(motion.palm, palmError(lHand, lMid, model.lGripWorld),
        palmError(rHand, rMid, model._rTarget));
    }
    motion.last = blend;
    motion.frames++;
  }
  q.wallView = (name) => {
    q.unfreeze();
    q.releaseAll();
    isEnemy = name.startsWith('enemy');
    motion = { gap: Infinity, floor: Infinity, step: 0, frames: 0, palm: 0 };
    const run = (frames, cb) => q.sim(frames / 60, 1 / 60, t => {
      sample();
      cb?.(t);
    });
    if (!enemy) {
      q.god();
      q.freezeBots();
      g.hud.show(false);
      enemy = g.bots.find(b => b.team !== p.team);
    }
    const b = enemy;
    if (name === 'player-clear') {
      q.place(pos(0, 1.5), 0, -0.06);
      q.sim(1, 1 / 60);
    } else if (name === 'player-step') {
      q.down('KeyW');
      run(14);
    } else if (name === 'player-wall') {
      q.down('KeyW');
      run(18);
      q.releaseAll();
      run(24);
    } else if (name === 'player-aim') {
      q.down('Mouse2');
      run(30);
    } else if (name === 'player-parallel') {
      q.down('Mouse2');
      run(18, t => p.yaw = Math.PI / 2 * (t + 1 / 60) / 0.3);
      run(30);
    } else if (name === 'player-crouch') {
      q.down('Mouse2');
      q.press('KeyC');
      run(18, t => p.yaw = Math.PI / 2 * (1 - (t + 1 / 60) / 0.3));
      run(36);
    } else if (name === 'player-peek') {
      q.press('KeyC');
      q.down('KeyA');
      run(12);
      q.releaseAll();
      run(36);
    } else if (name === 'player-return') {
      q.down('KeyD');
      run(12);
      q.releaseAll();
      run(36);
    } else if (name === 'player-sprint') {
      q.place(pos(0, 2.6), 0, -0.06);
      q.sim(0.7, 1 / 60);
      q.down('KeyW');
      q.press('ShiftLeft');
      run(32);
    } else if (name === 'enemy-clear') {
      vm.holder.scale.setScalar(1e-4);
      q.place(pos(-1.65, 0.70), -Math.PI / 2, -0.035);
      q.press('KeyC');
      b.position.set(...pos(0.04, 1.35));
      b.velocity.set(0, 0, 0);
      b.yaw = b.pitch = b.crouch = b.jumpY = 0;
      b.aimUp = true;
      b.weapon = new b.weapon.constructor(primary, {}, b);
      b.model.onSpawn(b);
      b.model.attachWeapon(b);
      b.update = dt => b.model.update(dt, b);
      q.sim(1, 1 / 60);
    } else if (name === 'enemy-step' || name === 'enemy-wall') {
      b.velocity.z = -2;
      run(15, () => b.position.z -= 2 / 60);
      if (name === 'enemy-wall') {
        b.velocity.z = 0;
        run(36);
      }
    } else if (name === 'enemy-crouch') {
      run(20, t => b.crouch = Math.min(1, 4 * t));
      run(24);
    } else if (name === 'enemy-angle') {
      run(12, t => b.yaw = Math.min(0.48, 3 * t));
      run(18);
    } else if (name === 'enemy-parallel') {
      run(24, t => b.yaw = Math.min(Math.PI / 2, 0.48 + 3 * t));
      run(30);
    } else if (name === 'enemy-back') {
      run(36, t => b.yaw = Math.max(0, Math.PI / 2 - 3 * t));
      run(12);
      b.velocity.z = 2;
      run(30, () => b.position.z += 2 / 60);
      b.velocity.z = 0;
      run(36);
    } else if (name === 'enemy-opening') {
      // Look out from inside the doorway. A prop poking through the
      // corner would now be visible on the far side of the jamb.
      q.place(pos(-1.8, -0.65), -2.1, -0.29);
      b.velocity.set(-2, 0, -2);
      run(30, t => {
        b.crouch = Math.max(0, 1 - 4 * t);
        b.position.addScaledVector(b.velocity, 1 / 60);
      });
      b.velocity.set(0, 0, 0);
      run(36);
    } else if (name === 'enemy-strafe') {
      b.velocity.x = 2;
      run(30, () => b.position.x += 2 / 60);
      b.velocity.x = 0;
      run(36);
    }
    q.freezeAfterNext();
  };
  q.pose = () => {
    sample();
    const m = enemy.model;
    const tip = isEnemy ? m.muzzleObj.getWorldPosition(p.position.clone()) : vm.worldPoint(vm.rig.muzzle);
    return {
      pos: (isEnemy ? enemy : p).position.toArray().map(round),
      blend: round(motion.last), maxStep: round(motion.step), at: motion.at, frames: motion.frames,
      tip: tip.toArray().map(round), minGap: round(motion.gap), minY: round(motion.floor),
      ...(isEnemy ? { visible: m.root.visible, mesh: m.weaponObj.children[0].name, blocked: m.wallBlocked,
        palmError: round(motion.palm) }
        : { distance: round(vm.wallDistance), blocked: vm.wallBlocked, ads: round(g.currentWeapon.adsT), sprint: p.sprinting }),
    };
  };
}

for (const map of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(sites)) {
  const site = sites[map];
  if (!site) throw new Error('Unknown wall site ' + map);
  const names = ['player-clear', 'player-step', 'player-wall', 'player-aim', 'player-parallel', 'player-crouch', 'player-peek',
    'player-return', 'player-sprint', 'enemy-clear', 'enemy-step', 'enemy-wall', 'enemy-crouch', 'enemy-angle',
    'enemy-parallel', 'enemy-back', 'enemy-opening', 'enemy-strafe'];
  const job = {
    map, tag: map, w: 800, h: 450, match: 'tdm',
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, fpsCounter: false, botCount: 3,
      dynamicRes: false, upscaling: 'off', upscalingAuto: false, timeOfDay: 'day', weather: 'clear',
      loadout: { primary: site.primary } },
    setupFiles: ['tools/qa/suites/lib.js'],
    setup: '(' + stage + ')(' + JSON.stringify(site) + ')',
    views: names.map(name => ({
      name, frames: 1, eval: '__qa.wallView("' + name + '")', read: '__qa.pose()',
    })),
  };
  console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs', 'wall', JSON.stringify(job), '--nowait'], { encoding: 'utf8' }).trim());
}
