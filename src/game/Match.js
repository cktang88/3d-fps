import { spawnJitter, spawnView, FFA_MIN_DISTANCE } from './SpawnView.js';
import * as THREE from 'three';
import { rotationSites, selectSite, ROTATION_SECONDS } from './Rotation.js';
import { MAPS, supportsRound } from '../world/Maps.js';
import { WEAPONS } from './weapons/WeaponDefs.js';
import { PracticeGallery, practiceSpawn } from './PracticeGallery.js';
import { PracticeSession } from './PracticeSession.js';
import { claimSpawnZones } from '../world/SpawnZones.js';

export const MODES = {
  range: { key: 'range', name: 'SHOOTING RANGE', teams: false, scoreLimit: 0, time: 0 },
  explore: { key: 'explore', name: 'EXPLORE', teams: false, scoreLimit: 0, time: 0 },
  tdm: { key: 'tdm', name: 'TEAM DEATHMATCH', teams: true, scoreLimit: 50, time: 600, teamSize: 6 },
  ffa: { key: 'ffa', name: 'FREE FOR ALL', teams: false, scoreLimit: 25, time: 600, players: 8 },
  rotation: { key: 'rotation', name: 'ROTATING CONTROL', teams: true, scoreLimit: 100, time: 360 },
  control: { key: 'control', name: 'DEPOT CONTROL', teams: true, scoreLimit: 45, time: 300 },
};

const CONTROL_COLORS = { open: '#ffce73', friendly: '#4cb5ff', enemy: '#ff616b', contested: '#ff9d50' };

function removeBotModel(model) {
  // Dropped props stay under the scene even after their character is detached.
  model.weaponObj?.removeFromParent();
  for (const { obj } of model.magsDropped ?? []) obj.removeFromParent();
  model.root.removeFromParent();

  // The template and LOD caches own the body and prop meshes and materials.
  // Each character owns its skeletons and a single geometry for both armbands.
  const owned = new Set();
  model.root.traverse(o => {
    if (o.isSkinnedMesh) owned.add(o.skeleton); // also bound to the shadow proxy
    if (o === model.lArmBand || o === model.rArmBand) owned.add(o.geometry);
  });
  if (model._dbg) {
    model._dbg.removeFromParent();
    for (const mesh of model._dbg.children) {
      owned.add(mesh.geometry);
      owned.add(mesh.material);
    }
  }
  for (const resource of owned) resource.dispose();
}

/** Match flow: team setup, spawns (CoD-style scoring), scoring, medals, streaks, end of match. */
export class Match {
  constructor(game) {
    this.game = game;
    this.state = 'idle';
    this.lastKillTimes = new Map();
    this.combat = []; // recent kill sites { pos, t } — spawn selection keeps away from live fights
    this.streak = 0;
  }

  start(key, schedule) {
    const steps = this._assemble(key);
    // The menu can pause between actors. Live practice resets and immediate
    // restarts consume the same steps in order, without a task boundary.
    if (schedule) return schedule(steps);
    while (!steps.next().done) { /* synchronous start */ }
    this.state = 'live';
  }

  *_assemble(key) {
    const g = this.game, def = MODES[key];
    if (key === 'ffa' && !supportsRound(g.mapId ?? 'depot', key)) {
      throw new RangeError('Free For All requires a map with solo starts');
    }
    const mode = g.mode;
    const restartingRange = key === 'range' && !!mode.range;
    Object.assign(mode, { key, name: def.name, teams: def.teams, scoreLimit: def.scoreLimit, timeLeft: def.time, score: [0, 0], friendlyFire: false });
    const map = MAPS[g.mapId] ?? MAPS.depot;
    if (key === 'control' && map !== MAPS.depot) mode.name = map.name.toUpperCase() + ' CONTROL';
    if (key === 'range') {
      this.gallery ??= new PracticeGallery(g.renderer.scene, g.physics);
      mode.range = new PracticeSession(this.gallery, g.input);
    } else {
      this.gallery?.setActive(false);
      mode.range = null;
    }
    mode.control = key === 'control' || key === 'rotation' ? this.beginControl(key === 'rotation') : null;
    if (!mode.control && this.controlRing) this.controlRing.visible = false;
    this._clearRoster();
    // Each spawn room belongs to the team that starts in it this round.
    claimSpawnZones(g.level);
    g.nav?.updateTeamFilters?.();
    yield;
    g.player.team = 0;
    g.player.stats = { kills: 0, deaths: 0, assists: 0, score: 0 };
    // Bound the numeric team size before FFA adds one, even for settings supplied outside the menu.
    const count = Math.max(1, Math.min(8, Math.round(g.settings.botCount) || 1));
    if (def.teams) {
      for (let i = 0; i < count - 1; i++) { g.addBot(0); yield; }
      for (let i = 0; i < count; i++) { g.addBot(1); yield; }
    } else if (key === 'ffa') {
      for (let i = 0; i < count + 1; i++) { g.addBot(10 + i); yield; } // unique teams
    }
    // A rematch starts with clean spawn history, even if the last round ended within seconds.
    this.combat.length = 0;
    for (const strip of Object.values(g.level.spawns)) for (const slot of strip) slot.lastUsed = -Infinity;
    // A leftover position from the last round must not influence deployment.
    g.player.alive = false;
    for (const b of g.bots) { g.spawnBot(b); yield; }
    g.spawnPlayer();
    yield;
    this.streak = 0;
    this.firstBlood = false;
    this._warned = false;
    this._multi = 0;
    this.revengeTarget = null;
    this.lastKillTimes.clear();
    for (const a of g.actors) a._streak = 0;
    g.matchStats = g.constructor.freshStats();
    g.uavTime = 0;
    g.hud.reset?.();
    if (key === 'explore') {
      g.hud.banner('');
      return;
    }
    if (mode.range) {
      if (restartingRange) g.hud.banner('');
      else g.hud.banner(def.name, `MOVING TARGETS 2×  ·  TAB STATS  ·  ${mode.range.resetKey} RESET`, 3.5);
      return;
    }
    const perTeam = g.bots.filter((b) => b.team === 1).length;
    let rules = `FIRST TO ${def.scoreLimit} KILLS · EVERY OPERATOR FOR THEMSELVES`;
    if (mode.control?.sites) rules = `${mode.control.site.toUpperCase()} · MOVES EVERY ${ROTATION_SECONDS}s · FIRST TO ${def.scoreLimit}s`;
    else if (mode.control) rules = `HOLD THE ${map.zone.toUpperCase()} · FIRST TO ${def.scoreLimit} SECONDS`;
    else if (def.teams) rules = `${perTeam}v${perTeam} · FIRST TO ${def.scoreLimit} KILLS`;
    g.hud.banner(mode.name, rules, 3.5);
  }

  update(dt) {
    if (this.state !== 'live') return;
    const g = this.game, mode = g.mode;
    if (mode.key === 'explore') return;
    if (mode.range) {
      mode.range.gallery.update(dt);
      const weapon = g.currentWeapon;
      weapon.reserve = weapon.stats.reserve;
      return;
    }
    if (mode.control?.sites) dt = Math.min(dt, Math.max(0, mode.timeLeft));
    mode.timeLeft -= dt;
    if (mode.control) this.updateControl(dt);
    // Bot respawns.
    for (const b of g.bots) {
      if (!b.alive) {
        b.respawnTimer = (b.respawnTimer ?? 4) - dt;
        if (b.respawnTimer <= 0) { b.respawnTimer = 4; g.spawnBot(b); }
      }
    }
    if (mode.timeLeft <= 0 || (mode.control && mode.score.some((s) => s >= mode.scoreLimit))) this.end();
  }

  beginControl(rotating = false) {
    const depot = !this.game.mapId || this.game.mapId === 'depot';
    const center = new THREE.Vector3(0, 0, depot ? 4 : 0), radius = depot ? 7 : 6;
    if (!this.controlRing) {
      // A flat ground stripe projects to less than one pixel on approach. Lift
      // alternating short sections of its outer edge, keeping the rim at the scoring
      // radius and a continuous stripe on the ground. One mesh, depth-tested against cover.
      const segments = 128;
      const geometry = new THREE.RingGeometry(radius - 0.24, radius, segments, 2);
      const p = geometry.attributes.position;
      for (let i = 0; i <= segments; i++) {
        const edge = 2 * (segments + 1) + i;
        const phase = Math.min(i % 8, 8 - i % 8);
        p.setZ(edge, phase < 2 ? 0.18 : phase === 2 ? 0.12 : 0);
      }
      const material = new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      });
      this.controlRing = new THREE.Mesh(geometry, material);
      this.controlRing.rotation.x = -Math.PI / 2;
      this.game.renderer.scene.add(this.controlRing);
    }
    const control = {
      center, radius, time: [0, 0], enteredTeams: 0, status: 'open', color: CONTROL_COLORS.open,
      contains(position) {
        const dx = position.x - this.center.x, dz = position.z - this.center.z;
        return Math.abs(position.y - this.center.y) <= 1.2 && dx * dx + dz * dz <= this.radius * this.radius;
      },
    };
    if (rotating) {
      control.sites = rotationSites(this.game.mapId);
      selectSite(control, 0, this.game.level.spawns);
    }
    this._placeRing(control);
    return control;
  }

  _placeRing(control) {
    const ring = this.controlRing;
    const scale = control.radius / ring.geometry.parameters.outerRadius;
    ring.scale.set(scale, scale, 1);
    ring.position.copy(control.center);
    ring.position.y += 0.06;
    ring.material.color.set(control.color);
    ring.visible = true;
  }

  updateControl(dt) {
    const { mode, bots, level, hud } = this.game;
    const control = mode.control;
    if (control.sites && dt > 0) {
      // Divide a frame at the boundary. Holding the previous site must
      // never grant points for time on the next one, even at low frame rates.
      while (dt + 1e-8 >= control.remaining) {
        const elapsed = Math.min(dt, control.remaining);
        this._scoreControl(elapsed);
        if (mode.score.some(s => s >= mode.scoreLimit) || (mode.timeLeft <= 1e-8 && dt === elapsed)) return;
        dt -= elapsed;
        selectSite(control, (control.index + 1) % control.sites.length, level.spawns);
        this._placeRing(control);
        for (const bot of bots) {
          if (bot.goal !== 'control') continue;
          bot.moveTarget = bot.controlRole = null;
          bot.searchUntil = bot.contestTime = bot.holdUntil = bot.thinkTimer = 0;
        }
        hud.banner('ZONE MOVED', control.site.toUpperCase(), 2);
      }
      control.remaining -= dt;
    }
    this._scoreControl(dt);
  }

  _scoreControl(dt) {
    const { actors, mode, player } = this.game, control = mode.control;
    let present = 0;
    for (const actor of actors) {
      if (actor.alive && control.contains(actor.position)) present |= 1 << actor.team;
    }
    control.enteredTeams |= present;
    let status = 'open';
    if (present === 3) status = 'contested';
    else if (present) {
      const team = present === 1 ? 0 : 1;
      status = team === player.team ? 'friendly' : 'enemy';
      control.time[team] += dt;
      mode.score[team] = Math.min(mode.scoreLimit, Math.floor(control.time[team] + 1e-8));
    }
    if (status !== control.status) {
      control.status = status;
      control.color = CONTROL_COLORS[status];
      this.controlRing.material.color.set(control.color);
    }
  }

  _clearRoster() {
    const g = this.game;
    for (const b of g.bots) {
      removeBotModel(b.model);
      if (b.spareModel) removeBotModel(b.spareModel);
      if (b.agent) g.nav.removeAgent(b.agent);
    }
    if (g.bots.length) g.nav.resetCrowd?.();
    g.bots.length = 0;
    g.actors.length = 0;
    g.actors.push(g.player);
  }

  abandon() {
    // Never show a cancelled roster on the next menu redraw.
    if (this.state === 'preparing') this._clearRoster();
    this.game.audio?.cancelPendingActions?.();
    this.game.squadCalls?.stop();
    this.gallery?.setActive(false);
    this.game.mode.range = null;
    if (this.game.mode.key === 'explore') {
      delete this.game.mode.key;
      if (this.game.inventory?.[0]) this.game.currentWeapon = this.game.inventory[0];
    }
    this.state = 'idle';
    if (this.controlRing) this.controlRing.visible = false;
  }

  // First search the team's protected bays. Only consider alternate pads if
  // the home strip has no unoccupied spot out of sight of all live enemies.
  pickSpawn(actor) {
    if (this.game.mode.range) {
      actor.spawnTime = this.game.time;
      const spawn = practiceSpawn(this.game);
      this.gallery.setSpawn(spawn);
      return spawn;
    }
    const g = this.game, { spawns } = g.level, { teams, control } = g.mode;
    if (g.mode.key === 'explore') {
      // Start in the shared west room with no jitter.
      const pad = spawns[0].at(-2) ?? spawns[0][0];
      const pos = pad.pos.clone();
      pos.y += 0.05;
      actor.spawnTime = g.time;
      return { pos, yaw: spawnView(g.physics, pos, pad.yaw) };
    }
    const solo = g.mode.key === 'ffa';
    const home = teams ? spawns[actor.team] : null;
    const preferred = control?.preferred?.[actor.team];
    const enemyBase = teams ? spawns[1 - actor.team] : null;
    this.combat = this.combat.filter(c => g.time - c.t < 10);
    const live = g.actors.filter(a => a.alive && a !== actor);
    const eye = new THREE.Vector3(), chest = new THREE.Vector3();
    let best, bestPos, bestRank = Infinity, bestScore = -Infinity;

    const consider = (pads, alternate = false) => {
      // Rank only gets worse as more actors are checked. Skip remaining
      // sight lines as soon as this pad cannot tie the current best.
      pad: for (const sp of pads) {
        if (control && sp.pos.distanceToSquared(control.center) < (control.radius + 2) ** 2) continue;
        if (enemyBase && alternate && enemyBase.some(e => e.pos.distanceToSquared(sp.pos) < 14 ** 2)) continue;
        // Test the position that will actually be used, including lateral jitter and nav projection.
        const jitter = spawnJitter(sp);
        const pos = sp.pos.clone().add(new THREE.Vector3((Math.random() * 2 - 1) * jitter, 0.05, (Math.random() * 2 - 1) * jitter));
        const at = actor.isPlayer ? pos : g.nav?.closest(pos) ?? pos;
        eye.copy(at).y += 1.7;
        chest.copy(at).y += 1.08;
        let score = Math.random() * 4, occupied = false, seen = 0, close = false;
        for (const a of live) {
          // Check the real spawn point, including jitter and nav projection.
          if (solo && a.position.distanceToSquared(at) < FFA_MIN_DISTANCE ** 2) continue pad;
          if (!occupied && Math.abs(a.position.y - sp.pos.y) < 1.8) {
            const dx = Math.max(0, Math.abs(a.position.x - sp.pos.x) - jitter);
            const dz = Math.max(0, Math.abs(a.position.z - sp.pos.z) - jitter);
            occupied = dx * dx + dz * dz < 0.8 ** 2 || at.distanceToSquared(a.position) < 0.8 ** 2;
            if (occupied && (live.length + 1) * 2 > bestRank) continue pad;
          }
          const d = a.position.distanceTo(at);
          if (teams && a.team === actor.team) {
            if (d < 25) score += 8;
            continue;
          }
          // Distance never exempts an enemy from the visibility check. In particular
          // an exposed far pad cannot win just because a teammate is nearby.
          const from = a.isPlayer ? a.eyePosition : a.eye;
          if (g.physics.lineOfSight(from, eye) || g.physics.lineOfSight(from, chest)) seen++;
          if (d < 12) close = true;
          if (seen * 2 + Number(close) > bestRank) continue pad;
          if (!solo) score += Math.min(d, 50) * 0.5 - (d < 12 ? 120 : d < 25 ? 25 : 0);
        }
        for (const c of this.combat) {
          const d = c.pos.distanceTo(at);
          if (d < 22) score -= 45 * (1 - (g.time - c.t) / 10) * (1 - d / 22);
        }
        if (g.time - sp.lastUsed < 5) score -= 30;
        // When every pad is contested, prefer the fewest observers on a free pad.
        const rank = (occupied ? (live.length + 1) * 2 : 0) + seen * 2 + Number(close);
        if (preferred && alternate && rank !== 0) continue;
        if (rank < bestRank || (rank === bestRank && score > bestScore)) {
          bestRank = rank;
          bestScore = score;
          best = sp;
          bestPos = pos;
        }
      }
    };
    // A rotation changes which protected pads get first refusal. Any
    // unseen, free home pad outranks an unsafe choice in that group.
    if (preferred) consider(preferred);
    if (home && bestRank > 0) consider(preferred ? home.filter(p => !preferred.includes(p)) : home);
    if (bestRank > 0 && spawns.ffa?.length) consider(spawns.ffa, true);
    // Solo players wait if every pad is inside another player's exclusion
    // radius. Never relax the distance to force a contested respawn.
    if (!best) return null;
    best.lastUsed = g.time;
    actor.spawnTime = g.time;
    return { pos: bestPos, yaw: actor.isPlayer ? spawnView(g.physics, bestPos, best.yaw) : best.yaw };
  }

  onKill(victim, killer, info) {
    const g = this.game, mode = g.mode, hud = g.hud;
    if (mode.range || mode.key === 'explore') return;
    victim.stats.deaths++;
    const weaponName = info.weapon ? (WEAPONS[info.weapon]?.name ?? info.weapon) : info.type === 'grenade' ? 'FRAG' : info.type === 'melee' ? 'MELEE' : info.type === 'fall' ? 'FALL' : '';
    const victimStreak = victim._streak || 0;
    this.combat.push({ pos: victim.position.clone(), t: this.game.time });
    if (killer && killer !== victim && killer.position) this.combat.push({ pos: killer.position.clone(), t: this.game.time });
    victim._streak = 0;
    const isFirstBlood = !this.firstBlood && killer && killer !== victim;
    if (isFirstBlood) this.firstBlood = true;
    if (killer && killer !== victim) {
      killer.stats.kills++;
      killer._streak = (killer._streak || 0) + 1;
      // Score lines (CoD-style tally): base + bonuses.
      const lines = [['ENEMY KILLED', 100]];
      if (info.headshot) lines.push(['HEADSHOT', 25]);
      if ((info.distance ?? 0) > 50) lines.push([`LONGSHOT ${Math.round(info.distance)}M`, 25]);
      if (info.type === 'melee') lines.push(['MELEE', 25]);
      if (victimStreak >= 3) lines.push(['BUZZKILL', 50]);
      if (isFirstBlood) lines.push(['FIRST BLOOD', 50]);
      // Assists.
      if (victim.damageLog) for (const [a, dmg] of victim.damageLog) if (a !== killer && dmg >= 30 && a.stats) { a.stats.assists++; a.stats.score += 25; if (a === g.player) hud.score('ASSIST', 25); }
      if (killer === g.player) {
        this.streak++;
        const ms = g.matchStats;
        ms.bestStreak = Math.max(ms.bestStreak, this.streak);
        const now = g.time;
        const last = this.lastKillTimes.get(killer) ?? -99;
        this.lastKillTimes.set(killer, now);
        this._multi = now - last < 4 ? (this._multi || 1) + 1 : 1;
        const medals = [];
        if (this._multi === 2) { lines.push(['DOUBLE KILL', 50]); medals.push('double'); }
        if (this._multi === 3) { lines.push(['TRIPLE KILL', 75]); medals.push('triple'); }
        if (this._multi >= 4) { lines.push(['MULTI KILL', 100]); medals.push('multi'); }
        if (info.headshot) medals.push('headshot');
        if ((info.distance ?? 0) > 50) medals.push('longshot');
        if (info.type === 'melee') medals.push('melee');
        if (info.type === 'grenade') medals.push('frag');
        if (victimStreak >= 3) medals.push('buzzkill');
        if (isFirstBlood) medals.push('firstblood');
        if (this.revengeTarget === victim) { lines.push(['REVENGE', 25]); medals.push('revenge'); this.revengeTarget = null; }
        if (this.streak === 3) medals.push('streak3');
        if (this.streak === 5) medals.push('streak5');
        if (this.streak === 10) medals.push('streak10');
        const pts = lines.reduce((t, l) => t + l[1], 0);
        killer.stats.score += pts;
        for (const [txt, p] of lines) hud.score(txt, p);
        for (const m of medals) { hud.medal(m); ms.medals[m] = (ms.medals[m] || 0) + 1; }
        hud.killConfirm(victim, info.headshot);
        hud.streak(this.streak);
        if (this.streak === 4) {
          g.uavTime = 30;
          g.audio.ui('streak');
          hud.banner('UAV ONLINE', 'ENEMY POSITIONS REVEALED · 30s', 2.4, 'ally');
        }
      } else {
        killer.stats.score += lines.reduce((t, l) => t + l[1], 0);
      }
      if (mode.teams && !mode.control) mode.score[killer.team === 0 ? 0 : 1]++;
    } else {
      // Suicide / environment.
      victim.stats.score = Math.max(0, victim.stats.score - 50);
    }
    if (victim === g.player) { this.streak = 0; hud.streak(0); this.revengeTarget = killer && killer !== victim ? killer : null; }
    hud.killfeed(killer && killer !== victim ? killer : null, victim, weaponName, info.headshot, killer === g.player || victim === g.player, info.type);
    if (mode.control) return;
    // Score-limit warnings + victory check.
    const lim = mode.scoreLimit;
    if (mode.teams) {
      const mine = mode.score[g.player.team === 0 ? 0 : 1], theirs = mode.score[g.player.team === 0 ? 1 : 0];
      if (!this._warned && Math.max(mine, theirs) === lim - 5) { this._warned = true; hud.banner(mine > theirs ? 'WINNING' : 'LOSING', `${lim - Math.max(mine, theirs)} KILLS REMAIN`, 2, mine > theirs ? 'ally' : 'enemy'); }
    }
    if (mode.teams && (mode.score[0] >= lim || mode.score[1] >= lim)) this.end();
    if (!mode.teams && killer && killer.stats.kills >= lim) this.end();
  }

  end() {
    if (this.state !== 'live' || this.game.mode.key === 'explore') return;
    this.state = 'ended';
    this.game.audio?.cancelPendingActions?.();
    this.game.squadCalls?.stop();
    if (this.controlRing) this.controlRing.visible = false;
    const g = this.game, mode = g.mode;
    let won;
    if (mode.teams) won = mode.score[g.player.team] > mode.score[1 - g.player.team] ? 'VICTORY' : mode.score[0] === mode.score[1] ? 'DRAW' : 'DEFEAT';
    else {
      const top = [...g.actors].sort((a, b) => b.stats.kills - a.stats.kills)[0];
      won = top === g.player ? 'VICTORY' : 'DEFEAT';
    }
    g.onMatchEnd?.(won);
  }
}
