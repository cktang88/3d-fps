import * as THREE from 'three';
import {
  init as recastInit, NavMeshQuery, Crowd, CrowdAgent, crowdAgentParamsDefaults, Raw, importNavMesh, exportNavMesh,
} from '@recast-navigation/core';
import { threeToSoloNavMesh } from '@recast-navigation/three';
import { enemyZone } from '../../world/SpawnZones.js';

// Recast marks walkable polygons with flag 1. Floor in each spawn room adds
// one more bit, so a crowd filter can leave out the other team's room.
const ROOM_FLAG = side => 2 << side;
const ROOM_FLAGS = ROOM_FLAG(0) | ROOM_FLAG(1);
// A polygon across a doorway is closed if this much of it is in the room.
// Smaller overlaps leave only a threshold of floor open past the door frame.
const ROOM_SHARE = 0.25, ROOM_AREA = 2;

// Area of a convex XZ polygon's part inside an axis-aligned rectangle.
export function clippedArea(pts, x0, x1, z0, z1) {
  let poly = pts;
  for (const [axis, limit, keep] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = (a[axis] - limit) * keep, db = (b[axis] - limit) * keep;
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    poly = out;
    if (poly.length < 3) return 0;
  }
  return polygonArea(poly);
}

const polygonArea = pts => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
};

/** Recast navmesh (generated at load from level geometry) + Detour crowd for bot movement. */
export class Navigation {
  static async create(level) {
    await recastInit();
    const nav = new Navigation(level);
    // Perf: load the baked navmesh (tools/perf/bake_nav.mjs) when the nav input geometry hash matches;
    // otherwise build at boot as before.
    const url = level.isDepot === false ? './assets/nav/' + level.mapId : undefined;
    if (!(await nav.loadBaked(url))) nav.build();
    return nav;
  }

  /** Hash of the navmesh input (rounded positions of level.navGeos), so a stale bake is never used. */
  inputHash() {
    let h = 0x811c9dc5;
    const mix = (v) => { h ^= v; h = Math.imul(h, 16777619); };
    for (const g of this.level.navGeos) {
      const p = g.attributes.position.array;
      for (let i = 0; i < p.length; i++) mix(Math.round(p[i] * 100) | 0);
      mix(g.index ? g.index.count : -1);
    }
    return (h >>> 0).toString(16);
  }

  async loadBaked(url = './assets/nav/level') {
    const t0 = performance.now();
    // Share one deadline for both reads before falling back to a local build.
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 5000);
    try {
      const opts = { signal: controller.signal };
      const manifest = await fetch(url + '.json', opts);
      if (!manifest.ok) return false;
      const meta = await manifest.json();
      if (meta.hash !== this.inputHash()) { console.info('navmesh bake is stale (level changed); building at boot. Run node tools/perf/bake_nav.mjs'); return false; }
      const data = await fetch(url + '.bin', opts);
      if (!data.ok) return false;
      const bin = new Uint8Array(await data.arrayBuffer());
      const { navMesh } = importNavMesh(bin);
      this._init(navMesh);
      this.buildTime = performance.now() - t0;
      this.baked = true;
      return true;
    } catch (e) { return false; }
    finally { clearTimeout(deadline); }
  }

  /** For the bake tool: serialised navmesh + input hash. */
  // The bake holds the plain mesh: spawn rooms are flagged again at load.
  exportBaked() {
    const zones = this.zones ?? [];
    this.markSpawnZones([]);
    try { return { hash: this.inputHash(), bin: exportNavMesh(this.navMesh) }; }
    finally { this.markSpawnZones(zones); }
  }

  _init(navMesh) {
    this.navMesh = navMesh;
    this.query = new NavMeshQuery(navMesh);
    this.halfExtents = { x: 2, y: 3, z: 2 };
    this.markSpawnZones(this.level.spawnZones ?? []);
    this.resetCrowd();
  }

  // Every polygon, with its XZ outline and lowest point.
  *_polygons() {
    const mesh = this.navMesh;
    for (let t = 0; t < mesh.getMaxTiles(); t++) {
      const tile = mesh.getTile(t), header = tile.header();
      if (!header) continue;
      const base = mesh.getPolyRefBase(tile);
      for (let i = 0; i < header.polyCount(); i++) {
        const poly = tile.polys(i), pts = [];
        let y = Infinity;
        for (let k = 0; k < poly.vertCount(); k++) {
          const v = poly.verts(k) * 3;
          pts.push([tile.verts(v), tile.verts(v + 2)]);
          y = Math.min(y, tile.verts(v + 1));
        }
        yield { ref: base | i, flags: poly.flags(), pts, y };
      }
    }
  }

  /** Flag the floor of each spawn room. Ownership can change; see teamFilter. */
  markSpawnZones(zones) {
    this.zones = zones;
    for (const poly of this._polygons()) {
      let flags = poly.flags & ~ROOM_FLAGS;
      for (const zone of zones) {
        if (poly.y < zone.min.y || poly.y > zone.max.y) continue;
        const inside = clippedArea(poly.pts, zone.min.x, zone.max.x, zone.min.z, zone.max.z);
        if (inside > ROOM_AREA || inside > ROOM_SHARE * polygonArea(poly.pts)) flags |= ROOM_FLAG(zone.side);
      }
      if (flags !== poly.flags) this.navMesh.setPolyFlags(poly.ref, flags);
    }
  }

  /**
   * The crowd filter for a team. In team modes it leaves out rooms owned by
   * another team; filter 0 is open everywhere for free for all.
   */
  teamFilter(team, teams = true) {
    if (!teams || (team !== 0 && team !== 1)) return 0;
    return team + 1;
  }

  // Exclude each team's enemy rooms. Call after the rooms change owners.
  updateTeamFilters() {
    this.filters = [0, 1, 2].map(i => this.crowd.getFilter(i));
    for (const team of [0, 1]) {
      let exclude = 0;
      for (const zone of this.zones ?? []) if (zone.team !== team) exclude |= ROOM_FLAG(zone.side);
      this.filters[team + 1].excludeFlags = exclude;
    }
  }

  // Path to `p` on floor this agent's team may use. A target inside a
  // closed room becomes the doorway on the way there.
  requestMove(agent, p) {
    const type = agent.queryFilterType, filter = this.filters?.[type];
    if (type && enemyZone(this.zones, type - 1, p)) p = this._threshold(agent.position(), p, type - 1) ?? p;
    const r = this.query.findClosestPoint({ x: p.x, y: p.y, z: p.z }, { halfExtents: this.halfExtents, filter });
    if (!r.success || !r.polyRef) return false;
    return this.crowd.raw.requestMoveTarget(agent.agentIndex, r.polyRef, [r.point.x, r.point.y, r.point.z]);
  }

  // The last point on the open route from `from` to `to` before it enters
  // another team's room, stepped back from the edge.
  _threshold(from, to, team) {
    const route = this.query.computePath(from, to, { halfExtents: this.halfExtents });
    if (!route.success || !route.path.length) return null;
    let a = route.path[0];
    for (const b of route.path) {
      const zone = enemyZone(this.zones, team, b);
      if (!zone) { a = b; continue; }
      if (a === b) return null;
      // Where the segment crosses into the box.
      const dx = b.x - a.x, dz = b.z - a.z;
      let enter = 0;
      for (const [d, o, lo, hi] of [[dx, a.x, zone.min.x, zone.max.x], [dz, a.z, zone.min.z, zone.max.z]]) {
        if (d > 0) enter = Math.max(enter, (lo - o) / d);
        else if (d < 0) enter = Math.max(enter, (hi - o) / d);
      }
      const back = Math.max(0, enter - 0.75 / Math.max(Math.hypot(dx, dz), 1e-6));
      return new THREE.Vector3(a.x + dx * back, a.y + (b.y - a.y) * back, a.z + dz * back);
    }
    return null;
  }

  // Called after the old roster is detached. Removing individual agents
  // leaves pending path requests and local avoidance state in Detour.
  resetCrowd() {
    this._destroyCrowd();
    this.bridgeAgents = [];
    this.portalAgent = this.portalPlayer = this.passedPlayer = this.bridgeApproach = null;
    this.bridgeStep = false;
    this.crowd = new Crowd(this.navMesh, { maxAgents: 24, maxAgentRadius: 0.6 });
    this.updateTeamFilters();
  }

  _destroyCrowd() {
    if (!this.crowd) return;
    // Recast 0.43.1 allocates a separate filter and query wrapper for each crowd.
    // Raw.destroy releases those bindings. Calling query.destroy() would also
    // free the underlying Detour query, which the crowd owns and frees itself.
    const query = this.crowd.navMeshQuery;
    Raw.destroy(query.defaultFilter.raw);
    Raw.destroy(query.raw);
    this.crowd.destroy();
    this.crowd = null;
  }

  constructor(level) {
    this.level = level;
    this.narrowStairs = (level.footSurfaces ?? []).filter(s => s.steps && s.width < 2);
  }

  // Narrow flights leave ~0.75 m between passing centres. Relax the
  // avoidance margin there, including the approach and upper landing.
  agentRadius(p) {
    return this.narrowStairAt(p) ? 0.36 : 0.4;
  }

  narrowStairAt(p) {
    for (const s of this.narrowStairs) {
      const x = p.x - s.x, z = p.z - s.z;
      const along = x * s.dx + z * s.dz;
      if (along < -1.5 || along > s.run + 1.5 || Math.abs(x * s.dz - z * s.dx) > s.width / 2) continue;
      const floor = s.y + s.rise * Math.max(0, Math.min(1, along / s.run));
      if (Math.abs(p.y - floor) < 0.6) return s;
    }
    return null;
  }

  build() {
    const meshes = this.level.navGeos.map((g) => new THREE.Mesh(g));
    const cs = 0.2, ch = 0.15;
    const t0 = performance.now();
    const { success, navMesh, error } = threeToSoloNavMesh(meshes, {
      cs, ch,
      walkableSlopeAngle: 45,
      walkableHeight: Math.ceil(1.7 / ch),
      walkableClimb: Math.floor(0.42 / ch),
      walkableRadius: Math.ceil(0.35 / cs),
      maxEdgeLen: 12 / cs,
      maxSimplificationError: 1.3,
      minRegionArea: 16,
      mergeRegionArea: 40,
      maxVertsPerPoly: 6,
      detailSampleDist: 6,
      detailSampleMaxError: 1,
      bounds: [[-60, -1, -60], [60, 12, 60]],
    });
    if (!success) throw new Error('navmesh failed: ' + error);
    this._init(navMesh);
    this.buildTime = performance.now() - t0;
    console.info(`navmesh built in ${this.buildTime.toFixed(0)}ms`);
  }

  addAgent(pos) {
    // Crowd.addAgent in 0.43.1 leaves its temporary WASM parameter block allocated.
    // Detour copies it on insertion, so release it as soon as the agent is registered.
    const params = new Raw.Module.dtCrowdAgentParams();
    try {
      Object.assign(params, crowdAgentParamsDefaults, {
        radius: 0.4, height: 1.8, maxAcceleration: 9, maxSpeed: 4.4, // human-like starts/stops/reversals
        collisionQueryRange: 2.5, pathOptimizationRange: 12, separationWeight: 1.5,
        updateFlags: 0x1 | 0x2 | 0x4 | 0x8 | 0x10, // anticipate turns, obstacle avoidance, separation, optimize vis, optimize topo
        obstacleAvoidanceType: 3,
      });
      const index = this.crowd.raw.addAgent([pos.x, pos.y, pos.z], params);
      if (index < 0) throw new Error('Could not add crowd agent');
      const agent = new CrowdAgent(this.crowd, index);
      this.crowd.agents[index] = agent;
      return agent;
    } finally {
      Raw.destroy(params);
    }
  }

  removeAgent(agent) { this.crowd.removeAgent(agent); }

  steerOnBridge(agent) { this.steerLocally(agent); }

  // On the bridge and at hall doors the passing lane can touch a navmesh
  // edge. Keep crowd separation and restore ordinary wall avoidance after the step.
  steerLocally(agent, player) {
    if (player) this.portalPlayer = player;
    if (!(agent.updateFlags & 0x2)) return;
    agent.updateFlags &= ~0x2;
    this.bridgeAgents.push(agent);
  }

  // Merge simultaneous requests irrespective of update order. If bots
  // approach from both ends keep the reservation centred on the player.
  reserveBridgeStep(player, sign, speed) {
    this.portalPlayer = player;
    const prior = this.bridgeApproach ?? sign * speed;
    this.bridgeApproach = prior * sign > 0 ? sign * Math.max(speed, Math.abs(prior)) : 0;
  }

  // During a pass at a bridge or hall entrance, reserve space around the player
  // without letting the crowd drive their position. Release it on the next
  // step with no passing traffic. Rapier still owns the player's movement.
  _updatePortal(dt) {
    // An approaching bot's normal reservation takes priority over a
    // trailing request, regardless of which bot updated first.
    const player = this.portalPlayer ?? this.passedPlayer, approach = this.bridgeApproach;
    const trailing = !this.portalPlayer;
    this.portalPlayer = this.passedPlayer = this.bridgeApproach = null;
    this.bridgeStep = false;
    if (!player?.alive) {
      if (this.portalAgent) this.removeAgent(this.portalAgent);
      this.portalAgent = null;
      return;
    }
    const radius = trailing ? player.collider.radius() : 0.55;
    let p = player.position;
    const v = player.velocity;
    if (approach) {
      // At the rail the crowd can only give way along the deck. Anticipate
      // a short sidestep plus two ticks of travel until the bot reacts.
      p = (this._bridgePoint ??= new THREE.Vector3()).copy(p);
      p.x += Math.sign(v.x) * Math.min(0.25, Math.abs(v.x) * 0.08 + 2 * dt * Math.abs(approach));
      p.z += Math.sign(approach) * 0.2;
    }
    if (!this.portalAgent) {
      if (this.crowd.getActiveAgentCount() >= this.crowd.getAgentCount()) return;
      const agent = this.portalAgent = this.addAgent(p);
      agent.radius = radius;
      agent.maxSpeed = agent.maxAcceleration = agent.updateFlags = 0;
    } else {
      if (Math.abs(this.portalAgent.radius - radius) > 0.001) this.portalAgent.radius = radius;
      // The bot reads back this step on its next update. Allow for
      // player motion between samples, especially at low frame rates.
      const t = Math.min(2 * dt, 0.05);
      this.portalAgent.teleport({ x: p.x + v.x * t, y: p.y, z: p.z + v.z * t });
    }
    this.bridgeStep = !!approach || trailing;
  }

  update(dt) {
    if (this.portalPlayer || this.passedPlayer || this.portalAgent) this._updatePortal(dt);
    const step = Math.min(dt, 0.05);
    if (!this.bridgeAgents.length) return this.crowd.update(step);
    try {
      this.crowd.update(step);
    } finally {
      // A bot can leave between selecting a velocity and the crowd step.
      // An agent in the same numerical slot now belongs to another actor.
      for (const agent of this.bridgeAgents) {
        if (this.crowd.getAgent(agent.agentIndex) === agent) agent.updateFlags |= 0x2;
      }
      this.bridgeAgents.length = 0;
    }
  }

  closest(p) {
    const r = this.query.findClosestPoint({ x: p.x, y: p.y, z: p.z }, { halfExtents: this.halfExtents });
    if (!r.success) return null;
    return new THREE.Vector3(r.point.x, r.point.y, r.point.z);
  }

  randomPointAround(p, radius, filterType = 0) {
    const filter = this.filters?.[filterType];
    const near = this.query.findNearestPoly({ x: p.x, y: p.y, z: p.z }, { halfExtents: this.halfExtents, filter });
    if (!near.success) return null;
    const r = this.query.findRandomPointAroundCircle({ x: p.x, y: p.y, z: p.z }, radius, { startRef: near.nearestRef, filter });
    if (!r.success) return null;
    const v = new THREE.Vector3(r.randomPoint.x, r.randomPoint.y, r.randomPoint.z);
    if (Math.abs(v.y - p.y) > 3.5) return null;
    return v;
  }

  randomPatrolPoint(bot) {
    const pts = this.level.patrolPoints;
    // Prefer points not too close, with some randomness; weighted toward map centre & enemy side.
    for (let i = 0; i < 6; i++) {
      const p = pts[(Math.random() * pts.length) | 0];
      if (bot.closedAt?.(p)) continue;
      if (p.distanceTo(bot.position) > 8) return this.closest(p) ?? p.clone();
    }
    return null;
  }

  /** Debug mesh of the navmesh polygons. */
  debugMesh() {
    const [positions, indices] = this.navMesh.getDebugNavMesh();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x00ffaa, wireframe: true, transparent: true, opacity: 0.4 }));
    m.position.y = 0.05;
    return m;
  }
}
