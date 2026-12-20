import { loadMapTextures } from './maps/MapTextures.js';
import { ageSign } from './maps/Signage.js';
import { fitMapSun } from './MapSun.js';
import { NIGHT, applyNight, gradeSkyReflection, matchConditions } from './Conditions.js';
import { dressDepot } from './DepotDetail.js';
import * as THREE from 'three';
import { MAPS } from './Maps.js';
import { build as caldera } from './maps/caldera.js';
import { build as saffron } from './maps/saffron.js';
import { build as keel } from './maps/keel.js';
import { build as orchard } from './maps/orchard.js';
import { build as tideway } from './maps/tideway.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { simplifiedGeometry, triCount } from '../render/Lod.js';
import { propBatch } from '../render/PropLod.js';
import { spinAircon } from './Aircon.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { worldBox, worldUV } from './Geo.js';
import { buildSpawnBays } from './SpawnBays.js';
import { spawnRooms } from './SpawnZones.js';
import { buildYardWalkway } from './YardWalkway.js';
import { buildTransferHall } from './TransferHall.js';
import { buildSidings } from './Sidings.js';
import { prepareSkyRanges, prepareStaticBatch } from './StaticBatch.js';
import { DEG } from '../core/MathUtil.js';
import { Materials, DECAL_ATLAS, applyGlassSpecular } from './Materials.js';
import { orientHDR, clampedHDR, installAtmosphere, buildLightShafts, buildDust } from './LevelEnv.js';
import { applyProbes, probeUniforms, setupLevelProbes } from '../render/SceneProbes.js';
import { rainGlass } from '../render/RainGlass.js';
import { bakeIrradianceAt, bakeLamps, bakeUniforms, clearBake } from './LampBake.js';
import { buildOccField, occFieldAt, occUniforms } from '../render/OccField.js';

const builders = { caldera, saffron, tideway, orchard, keel };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// Deterministic PRNG so the layout (and screenshots) are stable between runs.
let _seed = 20240611;
const rnd = () => ((_seed = (_seed * 16807) % 2147483647) / 2147483647);
const rand = (a, b) => a + rnd() * (b - a);

// Overcast night sky over a lit town (Tideway): a dim warm skyglow toward
// the town (+z), darker over the sea, and a low cloud base lit from below.
const NIGHT_SKY_PARS = `\nuniform float uTime; uniform sampler2D uNoise; uniform float uSkyExp;`;
const NIGHT_SKY = `
            {
              vec3 d = normalize(vSkyDir);
              float el = d.y, h = clamp(el, 0.0, 1.0);
              // One cloud deck all round: the town lights it from below over
              // the harbour as much as over the street, a shade more over the
              // town (+z). Orange-grey and brightest at the horizon, where the
              // eye looks through the most lit haze, grey-brown overhead.
              // Linear values that the night grade shows at about (45, 32, 26)
              // at the horizon and (15, 12, 12) overhead, wherever the meter
              // stands (uSkyExp cancels the camera's exposure).
              float town = smoothstep(-0.8, 0.8, d.z);
              vec3 hor = vec3(0.043, 0.0296, 0.024) * (0.95 + 0.1 * town);
              vec3 zen = vec3(0.0165, 0.0134, 0.013);
              vec3 glow = mix(hor, zen, pow(smoothstep(0.0, 0.85, h), 0.75));
              // Broken stratus about 600 m up, seen from below: cloud masses a
              // few hundred metres to a kilometre across with ragged, warped
              // edges, drifting on the wind (cp in km on the deck). Where the
              // cloud is thick it sends the street light back down orange-grey;
              // in the breaks the dimmer, cooler sky above shows through.
              vec2 cp = d.xz / (h + 0.035) * 0.6 + vec2(uTime, uTime * 0.45) * 0.004;
              vec2 warp = vec2(texture2D(uNoise, cp * 0.09 + 0.13).b, texture2D(uNoise, cp * 0.09 + 0.61).b) - 0.5;
              vec2 q = cp + warp * 1.4;
              float mass = texture2D(uNoise, q * 0.26).r;
              float rag = texture2D(uNoise, q * 1.1 + 0.31).g;
              float n = mass * 0.72 + rag * 0.28;
              float cover = smoothstep(0.4, 0.6, n);
              float thick = smoothstep(0.5, 0.78, n);
              // Near the horizon the deck foreshortens into the haze.
              float amp = smoothstep(0.025, 0.2, h);
              vec3 deck = mix(vec3(0.6, 0.63, 0.7), vec3(1.02, 0.98, 0.93) * (0.9 + 0.5 * thick), cover);
              vec3 col = glow * mix(vec3(0.95), deck * 1.08, amp);
              col = mix(col, hor * 0.85, 1.0 - smoothstep(-0.04, 0.01, el));
              diffuseColor.rgb = col * uSkyExp;
            }`;
// Exposure the night sky is set for; the meter keeps the sky there (uSkyExp).
const NIGHT_SKY_EXPOSURE = 1.1;

/** HDRI used for sky + IBL (Poly Haven, CC0). Game.js loads it and passes it to setupEnvironment. */
// Keep industrial pylons out of the market and vineyard skyline. Only the
// selected panorama is fetched, and it also supplies the specular probe.
export function levelHDRI(mapId) {
  return mapId === 'saffron' || mapId === 'orchard'
    ? 'hdr/kloofendal_48d_partly_cloudy_puresky_2k.hdr'
    : 'hdr/bambanani_sunset_2k.hdr';
}

/**
 * Prop catalogue (Poly Haven CC0 and the original bay shutter, .glb with WebP textures). One BatchedMesh per
 * material part, so ~40 draw calls cover hundreds of placed props. `pick` keeps only nodes whose name matches.
 */
const PROPS = {
  crate: ['old_military_crate/old_military_crate.glb'],
  barrier: ['concrete_road_barrier/concrete_road_barrier.glb'],
  barrier2: ['concrete_road_barrier_02/concrete_road_barrier_02.glb'],
  barrel1: ['Barrel_01/Barrel_01.glb'],
  barrel2: ['Barrel_02/Barrel_02.glb'],
  barrel3: ['barrel_03/barrel_03.glb'],
  ammo: ['ammo_box/ammo_box.glb'],
  cardboard: ['cardboard_box_01/cardboard_box_01.glb'],
  tyre: ['old_tyre/old_tyre.glb'],
  aircon: ['exterior_aircon_unit/exterior_aircon_unit.glb', { pick: /rusted/, recenter: true }],
  aircon2: ['exterior_aircon_unit/exterior_aircon_unit.glb', { pick: /^exterior_aircon_unit$/, recenter: true }],
  streetlamp: ['street_lamp_01/street_lamp_01.glb', { emissive: /glass/, emissiveColor: 0xffb46e, emissiveIntensity: 7 }],
  wallLamp: ['security_light/security_light.glb', { emissive: /glass/, emissiveColor: 0xffc58c, emissiveIntensity: 9 }],
  utilityBox: ['utility_box_01/utility_box_01.glb'],
  utilityBox2: ['utility_box_02/utility_box_02.glb'],
  trashCan: ['metal_trash_can/metal_trash_can.glb', { pick: /rust/, recenter: true }],
  manhole: ['water_manhole_cover/water_manhole_cover.glb'],
  car: ['covered_car/covered_car.glb'],
  trashbag: ['trashbag/trashbag.glb'],
  jerrycan: ['metal_jerrycan_green/metal_jerrycan_green.glb'],
  propane: ['propane_tank/propane_tank.glb'],
  generator: ['portable_generator/portable_generator.glb'],
  hangLamp: ['hanging_industrial_lamp/hanging_industrial_lamp.glb', { emissive: /glass/, emissiveColor: 0xffa858, emissiveIntensity: 6 }],
  // Bare tubes are dropped (edge-on they alias into sparkly streaks under bloom); fluoroLamp() adds an opal diffuser.
  fluoro: ['mounted_fluorescent_lights/mounted_fluorescent_lights.glb', { skip: /glass/ }],
  pipes: ['modular_industrial_pipes_01/modular_industrial_pipes_01.glb'],
  woodCrate: ['wooden_crate_02/wooden_crate_02.glb'],
  // Same crate for rack loads under the warehouse roof: separate batch that never casts sun shadows (perf).
  rackCrate: [null, { alias: 'woodCrate', noShadow: true, simplify: 0.2 }],
  cementBag: ['cement_bag/cement_bag.glb'],
  wheelRim: ['rusted_wheel_rim_01/rusted_wheel_rim_01.glb'],
  wetSign: ['WetFloorSign_01/WetFloorSign_01.glb'],
  stove: ['barrel_stove/barrel_stove.glb'],
  bayShutter: ['bay_shutter/bay_shutter.glb'],
};

/**
 * "Ironline Depot" — an abandoned industrial compound (~116 x 116 m playable) at the edge of a war zone,
 * just after a storm, golden hour.
 * North: corrugated warehouse w/ catwalk + racks. South: two-storey brick office.
 * East: container yard. West: ruined houses + guard tower. Centre: transfer hall and open crane courtyard.
 * All static boxes are batched per material into merged meshes; props are instanced; each solid gets a box
 * collider tagged with its surface type (footsteps, impacts, penetration).
 */
export class Level {
  constructor(game, materials) {
    this.game = game;
    this.mats = materials;
    this.mapId = Object.hasOwn(builders, game.mapId) ? game.mapId : 'depot';
    this.isDepot = this.mapId === 'depot';
    this.name = MAPS[this.mapId].name;
    this.doors = [];
    this.group = new THREE.Group();
    this.batches = new Map(); // material -> { geos: [{g, cast}] }
    this.navGeos = [];
    this.footSurfaces = []; // visible pitches for character animation only
    this.minimapShapes = [];
    this.spawns = { 0: [], 1: [], ffa: [] };
    this.patrolPoints = [];
    this.dynamicProps = [];
    this.motions = [];
    this.interiorLights = [];
    this.indoorVolumes = this.isDepot ? INDOOR_VOLUMES() : [];
    this.rainShelters = [];
    this.propInst = {};
    this.shaftOpenings = [];
    this.windows = [];
    this.flicker = [];
    this.bounds = 58;
    _seed = 20240611;
  }

  // Moving scenery lives outside the baked level group. It must not be
  // merged into static shadow proxies, visibility cells or navigation.
  addMotion(root, update) {
    this.game.renderer.scene.add(root);
    this.motions.push({ root, update });
  }

  // ---------------------------------------------------------------- primitives
  /** Roof-only cover leaves outdoor lighting, visibility and drifting ash intact. */
  rainShelter(roof, footprint) {
    const bounds = new THREE.Box3().setFromBufferAttribute(roof.attributes.position);
    bounds.min.y = 0;
    // An open container may lie inside the hall or under a later bridge.
    if (this.indoorVolumes.some(b => b.containsBox(bounds))) return;
    if (this.rainShelters.some(b => !b.footprint && b.containsBox(bounds))) return;
    if (footprint) bounds.footprint = footprint;
    else this.rainShelters = this.rainShelters.filter(b => !bounds.containsBox(b));
    this.rainShelters.push(bounds);
  }

  _push(m, g, cast = true) {
    if (!this.batches.has(m)) this.batches.set(m, { geos: [] });
    this.batches.get(m).geos.push({ g, cast });
  }

  /** Axis-aligned (optionally Y-rotated) box. center = box centre. */
  box(mat, cx, cy, cz, w, h, d, opt = {}) {
    const m = typeof mat === 'string' ? this.mats.get(mat) : mat;
    const uv = opt.uv ?? 2;
    const g = worldBox(w, h, d, uv, { offset: { x: cx, y: cy, z: cz } });
    const rot = opt.rot ?? 0;
    const mtx = new THREE.Matrix4().makeRotationY(rot).setPosition(cx, cy, cz);
    g.applyMatrix4(mtx);
    if (opt.render !== false) this._push(m, g, opt.cast !== false);
    if (opt.collide !== false) {
      const q = new THREE.Quaternion().setFromAxisAngle(UP, rot);
      // A clip box (opt.clip) is an invisible barrier that keeps people out
      // but stops no bullet, so shots past it leave no marks in the air.
      const data = { surface: opt.surface ?? this.mats.surface(m) };
      if (opt.clip) data.clip = true;
      const collider = this.game.physics.addStaticBox(V(cx, cy, cz), V(w / 2, h / 2, d / 2), q, data);
      if (opt.baseGround) this.baseGround = collider;
    }
    if (opt.nav !== false) this.navGeos.push(g);
    if (opt.map !== false && h > 0.9 && cy + h / 2 > 0.9 && w * d > 0.3 && cy - h / 2 < 3) {
      this.minimapShapes.push({ x: cx, z: cz, w, d, rot, fill: opt.mapFill ?? (h > 2.2 ? 'rgba(210,215,220,0.55)' : 'rgba(210,215,220,0.28)') });
    }
    return g;
  }

  /** Arbitrary (visual-only) geometry into the material batch. */
  mesh(mat, g, opt = {}) {
    const m = typeof mat === 'string' ? this.mats.get(mat) : mat;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (opt.worldUV) worldUV(g, opt.worldUV);
    this._push(m, g, opt.cast !== false);
    return g;
  }

  /** Box-section member between two points (visual; optional collider for axis-aligned use). */
  beam(mat, a, b, w, h, opt = {}) {
    const dir = b.clone().sub(a); const len = dir.length(); dir.normalize();
    const g = new THREE.BoxGeometry(w, h, len);
    const ref = Math.abs(dir.y) > 0.95 ? V(1, 0, 0) : UP;
    const x = new THREE.Vector3().crossVectors(ref, dir).normalize();
    const y = new THREE.Vector3().crossVectors(dir, x);
    const m4 = new THREE.Matrix4().makeBasis(x, y, dir).setPosition(a.clone().add(b).multiplyScalar(0.5));
    g.applyMatrix4(m4);
    return this.mesh(mat, g, { worldUV: opt.uv ?? 1, cast: opt.cast });
  }

  /** Cylinder between two points with length-correct UVs. */
  cyl(mat, a, b, r, seg = 10, opt = {}) {
    const dir = b.clone().sub(a); const len = dir.length();
    const g = new THREE.CylinderGeometry(opt.r2 ?? r, r, len, seg, 1, opt.open ?? false);
    const uv = g.attributes.uv, uvs = opt.uv ?? 1;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * Math.PI * r) / uvs, uv.getY(i) * len / uvs);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1)));
    return this.mesh(mat, g, { cast: opt.cast });
  }

  /** Catenary wire between two points (thin tube). */
  wire(a, b, sag = 0.6, r = 0.016) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0)));
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), sag > 0.2 ? 10 : 2, r, 3, false);
    return this.mesh('cable', g, { cast: true });
  }

  /** Flat decal quad (uv 0..1) facing `normal`, centre p, size w x h, rotated `spin` around the normal. */
  decal(mat, p, normal, w, h, spin = 0) {
    const g = new THREE.PlaneGeometry(w, h);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), normal.clone().normalize());
    const qs = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), spin);
    g.applyMatrix4(new THREE.Matrix4().compose(p, q.multiply(qs), V(1, 1, 1)));
    return this.mesh(mat, g, { cast: false });
  }

  /** Soft contact shadow / dirt blob under an object (grounding). */
  blob(x, z, w, d, rot = 0, y = 0.012, strength = 1) {
    const g = blobGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.rotateY(rot);
    g.translate(x, y, z);
    this.mesh(strength >= 1 ? 'blob' : 'blobSoft', g, { cast: false });
  }

  /**
   * Atlas decal (one shared material/draw call): `key` is a rect of DECAL_ATLAS. Quad w x h centred on p, facing
   * `normal`, spun by `spin` around it. opt.flip mirrors U (more variety from the same cell).
   */
  decalA(key, p, normal, w, h, spin = 0, opt = {}) {
    const r = DECAL_ATLAS.rects[key];
    if (!r) return null;
    const S = DECAL_ATLAS.size, e = 1.5;
    // The crack has transparent margins above and below. Leave half a texel at
    // the 64px mip so bilinear filtering stays clear of scorch and tape.
    const insetY = key === 'crack' ? S / (2 * 64) : e;
    const u0 = (r[0] + e) / S, u1 = (r[0] + r[2] - e) / S;
    const v1 = 1 - (r[1] + insetY) / S, v0 = 1 - (r[1] + r[3] - insetY) / S;
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = opt.flip ? 1 - uv.getX(i) : uv.getX(i);
      uv.setXY(i, u0 + u * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
    const n = normal.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n);
    const qs = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), spin);
    g.applyMatrix4(new THREE.Matrix4().compose(p.clone().addScaledVector(n, opt.lift ?? 0.012), q.multiply(qs), V(1, 1, 1)));
    this._push(this.mats.get('decals'), g, false);
    return g;
  }

  /** Top of the (render-only) ground surfacing at x,z: pads/roads sit a few cm above the base ground. */
  groundTop(x, z) {
    const inR = (x0, x1, z0, z1) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
    let y = 0;
    if (inR(-20, 20, -51, -25)) y = Math.max(y, 0.04);
    if (inR(-17, 13, 23, 29)) y = Math.max(y, 0.03);
    if (inR(20, 54, -25, 25)) y = Math.max(y, 0.028);
    if (inR(-this.bounds, this.bounds, -0.5, 8.5) || inR(-28, -20, -21, 9)) y = Math.max(y, 0.02);
    if (inR(-14, 10, 32, 44)) y = Math.max(y, 0.06);
    return y;
  }

  /** Decal lying on the ground surfacing (oil, cracks, scorch, tyre tracks, patches). */
  groundDecal(key, x, z, w, h, spin = 0, opt = {}) {
    return this.decalA(key, V(x, this.groundTop(x, z) + (opt.y ?? 0), z), UP, w, h, spin, { lift: 0.006, ...opt });
  }

  /** Worn road paint strip from (xa,z) to (xb,z) along X. */
  roadPaint(xa, xb, z, width, gap) {
    const strip = (a, b) => new THREE.PlaneGeometry(b - a, width)
      .rotateX(-Math.PI / 2).translate((a + b) / 2, 0.023, z);
    // Keep the two ends of a broken stripe in the same visibility batch.
    const g = gap ? mergeGeometries([strip(xa, gap[0]), strip(gap[1], xb)]) : strip(xa, xb);
    this.mesh('paint', g, { cast: false, worldUV: 2.5 });
  }

  /** Wall from (x1,z1) to (x2,z2) with rectangular openings [{at, w, y0, y1}] measured along the wall. */
  wall(mat, x1, z1, x2, z2, y0, height, thick, holes = [], opt = {}) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const rot = -Math.atan2(dz, dx);
    const dir = V(dx / len, 0, dz / len);
    const nrm = V(-dz / len, 0, dx / len);
    const segs = [];
    const hs = [...holes].sort((a, b) => a.at - b.at);
    let cursor = 0;
    for (const hl of hs) {
      const a = hl.at - hl.w / 2, b = hl.at + hl.w / 2;
      if (a > cursor) segs.push([cursor, a, y0, y0 + height]);
      if (hl.y0 > y0) segs.push([a, b, y0, hl.y0]);
      if (hl.y1 < y0 + height) segs.push([a, b, hl.y1, y0 + height]);
      cursor = b;
    }
    if (cursor < len) segs.push([cursor, len, y0, y0 + height]);
    for (const [a, b, ya, yb] of opt.noWall ? [] : segs) {
      if (b - a < 0.01 || yb - ya < 0.01) continue;
      const mid = (a + b) / 2;
      const cx = x1 + dir.x * mid, cz = z1 + dir.z * mid;
      this.box(mat, cx, (ya + yb) / 2, cz, b - a, yb - ya, thick, { ...opt, rot, map: opt.map ?? (yb - ya > 1.5 || ya < 1) });
    }
    const at = (s, off = 0) => V(x1 + dir.x * s + nrm.x * off, 0, z1 + dir.z * s + nrm.z * off);
    if (opt.wainscot) {
      // Clad just the faces. A second solid wall all the way through the
      // plaster would also repaint the door reveals and exposed ends.
      const o = { collide: false, nav: false, map: false, rot };
      for (const [start, end, base] of segs) {
        if (base !== y0 || end - start <= 0.02) continue;
        for (const side of [-1, 1]) {
          const band = (mat, bottom, h, depth, uv) => {
            const p = at((start + end) / 2, side * (thick + depth - 0.002) / 2);
            this.box(mat, p.x, y0 + bottom + h / 2, p.z, end - start - 0.02, h, depth + 0.002, { ...o, uv });
          };
          band(opt.wainscot, 0.1, 0.95, 0.008, 1.5);
          band('woodDark', 0, 0.1, 0.015, 1);
          band('woodDark', 1.05, 0.03, 0.015, 1);
        }
      }
    }
    for (const hl of hs) {
      const c = at(hl.at);
      const isWin = hl.y0 > y0 + 0.1;
      // Doorway registry for the level audit (tools/qa/suites/level_audit.script.js).
      if (!isWin && opt.collide !== false && !opt.noWall) (this.doors ||= []).push({ name: opt.name ?? (typeof mat === 'string' ? mat : mat.name), x: c.x, z: c.z, nx: nrm.x, nz: nrm.z, y0, top: hl.y1 - y0, w: hl.w });
      // Keep the trim clear of the exposed faces in the reveal. A framed
      // door already has a header, so only its upper lip needs a cap.
      const cw = 0.1;
      if (opt.trim) {
        const inset = !isWin && opt.doorFrame ? cw : 0.012;
        if (isWin) this.box(opt.trim, c.x, hl.y0 - 0.052, c.z, hl.w + 0.2, 0.08, thick + 0.12, { rot, map: false, nav: false, collide: false });
        if (hl.y1 < y0 + height - 0.05) this.box(opt.trim, c.x, hl.y1 + (0.12 + inset) / 2, c.z, hl.w + 0.2, 0.12 - inset, thick + 0.06, { rot, map: false, nav: false, collide: false });
      }
      // Window frames + glass (full, broken, or none).
      if (isWin && opt.glass) {
        const fm = opt.frame ?? 'metalDark', fw = 0.06, fd = Math.min(0.12, thick * 0.6);
        const ym = (hl.y0 + hl.y1) / 2, hh = hl.y1 - hl.y0;
        const o = { rot, map: false, nav: false, collide: false, uv: 1 };
        for (const s of [-1, 1]) { const p = at(hl.at + s * (hl.w / 2 - fw / 2)); this.box(fm, p.x, ym, p.z, fw, hh, fd, o); }
        this.box(fm, c.x, hl.y1 - fw / 2, c.z, hl.w - 2 * fw, fw, fd, o);
        this.box(fm, c.x, hl.y0 + fw / 2, c.z, hl.w - 2 * fw, fw, fd, o);
        const glass = typeof opt.glass === 'function' ? opt.glass(hl) : opt.glass;
        const vaultable = hl.y0 - y0 <= 1.25 && hl.y1 - hl.y0 >= 1.35;
        const mode = vaultable && glass === 'full' ? 'none' : glass;
        if (!opt.noWall && opt.collide !== false) {
          const out = opt.outward ? 1 : -1;
          this.windows.push({ name: opt.name ?? mat, x: c.x, z: c.z, nx: nrm.x * out, nz: nrm.z * out, y0,
            sill: hl.y0 - y0, top: hl.y1 - y0, w: hl.w, thick, glass: mode, vaultable });
        }
        if (mode === 'full' && hl.w > 2) { // mullions on wide industrial windows
          for (const f of [-1 / 6, 1 / 6]) {
            const p = at(hl.at + f * hl.w);
            this.box(fm, p.x, ym, p.z, 0.04, hh - 2 * fw, fd * 0.8, o);
          }
          this.box(fm, c.x, ym, c.z, hl.w - 2 * fw, 0.04, fd * 0.65, o);
        }
        if (mode === 'full') this.box('glass', c.x, ym, c.z, hl.w - 2 * fw, hh - 2 * fw, 0.012, { ...o, cast: false });
        else if (mode === 'broken') this.shards(c, dir, nrm, hl.w - 2 * fw, hh - 2 * fw, ym, vaultable);
        if (opt.shaft && mode === 'full') this.shaftOpenings.push({ center: V(c.x, ym, c.z), w: hl.w - 0.2, h: hh - 0.2, normal: nrm.clone().multiplyScalar(opt.shaft) });
      }
      // Door casing (architrave) on both faces.
      if (!isWin && opt.doorFrame) {
        const fm = opt.doorFrame, ct = 0.035;
        for (const side of [-1, 1]) {
          const off = side * (thick / 2 + ct / 2);
          for (const s of [-1, 1]) { const p = at(hl.at + s * (hl.w / 2 + cw / 2), off); this.box(fm, p.x, (y0 + hl.y1) / 2, p.z, cw, hl.y1 - y0, ct, { rot, map: false, nav: false, collide: false, uv: 1 }); }
          const p = at(hl.at, off); this.box(fm, p.x, hl.y1 + cw / 2, p.z, hl.w + 2 * cw, cw, ct, { rot, map: false, nav: false, collide: false, uv: 1 });
        }
      }
    }
  }

  /** Broken-window glass: jagged shards hanging from the frame edges. */
  shards(c, dir, nrm, w, h, ym, vaultable) {
    const pos = [];
    const P = (s, y) => [c.x + dir.x * s, y, c.z + dir.z * s];
    const edges = [
      [(t) => P(-w / 2 + t * w, ym + h / 2), V(0, -1, 0)], [(t) => P(-w / 2 + t * w, ym - h / 2), V(0, 1, 0)],
      [(t) => P(-w / 2, ym - h / 2 + t * h), dir], [(t) => P(w / 2, ym - h / 2 + t * h), dir.clone().negate()],
    ];
    for (const [f, inward] of edges) {
      let t = 0;
      while (t < 0.95) {
        const t2 = Math.min(1, t + rand(0.15, 0.45));
        if (rnd() < 0.7) {
          const a = f(t), b = f(t2), tm = (t + t2) / 2, m = f(tm);
          const depth = rand(0.05, 0.35) * Math.min(w, h) * (vaultable ? 0.2 : 1);
          const tip = [m[0] + inward.x * depth + dir.x * rand(-0.05, 0.05), m[1] + inward.y * depth, m[2] + inward.z * depth + dir.z * rand(-0.05, 0.05)];
          pos.push(...a, ...b, ...tip);
        }
        t = t2;
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const n = new Float32Array(pos.length); for (let i = 0; i < n.length; i += 3) { n[i] = nrm.x; n[i + 1] = 0; n[i + 2] = nrm.z; }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    this.mesh('glass', g, { cast: false });
  }

  /**
   * Stairs. Solid stepped blocks (masonry) or open steel/wood treads with stringers (opt.open).
   * Player collision and bot navigation share a smooth ramp along the stair pitch.
   */
  stairs(mat, x, z, dirAngle, width, rise, run, yBase = 0, opt = {}) {
    const steps = Math.round(rise / 0.2);
    const sh = rise / steps, sr = run / steps;
    const fwd = V(Math.sin(dirAngle), 0, Math.cos(dirAngle));
    const side = V(fwd.z, 0, -fwd.x);
    const approach = opt.approach ?? 0.7;
    this.footSurfaces.push({
      x, z, dx: fwd.x, dz: fwd.z, y: yBase, rise, run, width, steps, lip: opt.open ? 0.02 : 0,
    });
    (this.stairsAudit ||= []).push({ name: opt.name ?? (typeof mat === 'string' ? mat : 'stairs') + '@' + x.toFixed(1) + ',' + z.toFixed(1), start: [x - fwd.x * approach, yBase + 0.05, z - fwd.z * approach], dir: [fwd.x, fwd.z], top: yBase + rise });
    for (let i = 0; i < steps; i++) {
      const top = yBase + sh * (i + 1);
      const c = V(x, 0, z).addScaledVector(fwd, sr * (i + 0.5));
      if (!opt.open) {
        this.box(mat, c.x, (yBase + top) / 2, c.z, width, top - yBase, sr, { rot: dirAngle, uv: 1, map: i === steps - 1, collide: false, nav: false });
      } else {
        // The last tread ends at the landing. Only the lower treads
        // overhang on both sides.
        const last = i === steps - 1;
        const setback = opt.tread === 'grating' ? 0.006 : 0;
        if (last) c.addScaledVector(fwd, -(0.02 + setback) / 2);
        this.box(opt.tread ?? mat, c.x, top - 0.03, c.z, width - 0.06, 0.06, sr + (last ? 0.02 - setback : 0.04), { rot: dirAngle, uv: 1, map: false, collide: false, nav: false });
      }
    }
    // Shape a solid masonry wedge or a thin slab that leaves clearance under open stairs.
    const ramp = new THREE.BoxGeometry(width, 1, run);
    const positions = ramp.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const pitch = rise * (0.5 + positions.getZ(i) / run);
      const underside = opt.open ? pitch - sh : -0.02;
      positions.setY(i, positions.getY(i) > 0 ? pitch : underside);
    }
    ramp.rotateY(dirAngle);
    ramp.translate(x + fwd.x * run / 2, yBase, z + fwd.z * run / 2);
    this.game.physics.addTrimesh(new THREE.Mesh(ramp), { surface: this.mats.surface(this.mats.get(mat)) });
    this.navGeos.push(ramp);
    if (opt.open) {
      // Stringers (channel section) on both sides, following the pitch.
      for (const s of [-1, 1]) {
        const a = V(x, yBase - 0.1, z).addScaledVector(side, s * (width / 2 + 0.03));
        const b = a.clone().addScaledVector(fwd, run).add(V(0, rise, 0));
        this.beam(mat, a.clone().add(V(0, 0.05, 0)), b.clone().add(V(0, 0.05, 0)), 0.06, 0.28, { uv: 1 });
      }
    }
    if (opt.rail) {
      for (const s of [-1, 1]) {
        const base = V(x, yBase, z).addScaledVector(side, s * (width / 2 + 0.05));
        const top0 = base.clone().add(V(0, 1.0, 0)), top1 = top0.clone().addScaledVector(fwd, run).add(V(0, rise, 0));
        this.cyl('steel', top0, top1, 0.022, 8);
        this.cyl('steel', top0.clone().add(V(0, -0.48, 0)), top1.clone().add(V(0, -0.48, 0)), 0.016, 6);
        for (let i = 0; i <= 3; i++) {
          const t = i / 3; const p = base.clone().addScaledVector(fwd, run * t).add(V(0, rise * t, 0));
          const foot = opt.open ? p.clone().add(V(0, -0.035, 0)) : p;
          this.cyl('steel', foot, p.clone().add(V(0, 1.0, 0)), 0.02, 6);
        }
      }
    }
  }

  container(x, z, rot, color = 'containerRed', y = 0, open = false) {
    const L = 6.06, W = 2.44, H = 2.59, t = 0.06;
    const m = this.mats.get(color);
    const c = Math.cos(rot), s = Math.sin(rot);
    const local = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const nc = { rot, collide: false, nav: false, map: false, uv: 1 };
    // Rails meet the posts and stand proud of the floor and roof panels.
    const post = 0.18, corner = 0.08 + post / 2, railLength = L - 2 * corner;
    for (const side of [-1, 1]) {
      const [cx, cz] = local(0, side * (W / 2 - t / 2));
      this.box(m, cx, y + H / 2, cz, L - 0.2, H - 0.2, t, { rot, uv: 2.6, surface: 'metal', map: false });
      // Top + bottom side rails.
      const [rx, rz] = local(0, side * (W / 2 - 0.06));
      this.box('metalDark', rx, y + H - 0.1, rz, railLength, 0.18, 0.14, nc);
      this.box('metalDark', rx, y + 0.1, rz, railLength, 0.18, 0.14, nc);
    }
    // Roof + floor.
    const [rx, rz] = local(0, 0);
    const roof = this.box(m, rx, y + H - t / 2, rz, L, t, W, { rot, uv: 2.6, nav: false, map: false });
    // Keep the open road wet beside angled containers. The first two
    // components project a world XZ offset onto the long side.
    if (open) this.rainShelter(roof, Math.abs(c * s) > 1e-6 ? new THREE.Vector4(c, -s, L / 2, W / 2) : null);
    this.box('woodDark', rx, y + 0.08, rz, L - 0.1, 0.16, W - 0.1, { rot, uv: 2, map: false });
    // Keep the full end collider, but stop the skin under the roof and
    // between the posts so the end and roof don't draw the same edge.
    const [ex, ez] = local(-L / 2 + t / 2, 0);
    this.box(m, ex, y + H / 2, ez, t, H, W, { rot, surface: 'metal', map: false, render: false });
    this.box(m, ex, y + (H - t + 0.02) / 2, ez, t, H - t - 0.02, W - 2 * corner, { ...nc, uv: 2.6 });
    // Door end: either open doors swung out, or closed doors with locking bars.
    const [fx, fz] = local(L / 2 - t / 2, 0);
    if (!open) {
      this.box(m, fx, y + H / 2, fz, t, H - 0.2, W - 0.2, { rot, uv: 2.6, surface: 'metal', map: false });
      for (const o of [-0.38, -0.12, 0.12, 0.38]) {
        const [bx, bz] = local(L / 2 + 0.03, o * W);
        this.box('steel', bx, y + H / 2, bz, 0.035, H - 0.25, 0.035, nc);
        const [hx, hz] = local(L / 2 + 0.05, o * W + 0.05);
        this.box('metalDark', hx, y + 1.1, hz, 0.04, 0.22, 0.1, nc);
      }
      const [sx, sz] = local(L / 2 + 0.01, 0);
      this.box('metalDark', sx, y + H / 2, sz, 0.02, H - 0.2, 0.025, nc); // door seam
    } else {
      // Two leaves swung open 90°, standing out from the hinges.
      for (const sd of [-1, 1]) {
        const [dx, dz] = local(L / 2 + W / 4 - 0.02, sd * (W / 2 - 0.04));
        this.box(m, dx, y + H / 2, dz, W / 2 - 0.05, H - 0.2, t, { rot, uv: 2.6, surface: 'metal', map: false });
        for (const o of [0.3, 0.75]) {
          const [bx, bz] = local(L / 2 + o * (W / 2), sd * (W / 2 + 0.01));
          this.box('steel', bx, y + H / 2, bz, 0.035, H - 0.25, 0.035, nc);
        }
      }
    }
    // Corner posts + castings.
    for (const lx of [-L / 2 + 0.08, L / 2 - 0.08]) for (const lz of [-W / 2 + 0.08, W / 2 - 0.08]) {
      const [cx, cz] = local(lx, lz);
      this.box('metalDark', cx, y + H / 2, cz, post, H - 0.35, post, nc);
      this.box('metalDark', cx, y + H - 0.085, cz, 0.2, 0.18, 0.2, nc);
      this.box('metalDark', cx, y + 0.085, cz, 0.2, 0.18, 0.2, nc);
    }
    if (y < 0.1) this.blob(x, z, L + 1.2, W + 1.2, rot);
    this.minimapShapes.push({ x, z, w: L, d: W, rot, fill: y > 0 ? 'rgba(170,120,100,0.0)' : 'rgba(190,150,120,0.55)' });
  }

  sandbags(x, z, rot, length, rows = 3, opt = {}) {
    // Lumpy stacked sandbag wall (vaultable ~0.95 m). opt: y (base), single (one bag deep), collide/blob/map.
    const bagW = 0.62, bagH = 0.21, bagD = 0.38, y0 = opt.y ?? 0;
    const n = Math.max(1, Math.round(length / bagW));
    const c = Math.cos(rot), s = Math.sin(rot);
    const m = this.mats.get('sandbag');
    const geos = [];
    for (let r = 0; r < rows + 1; r++) {
      const off = r % 2 ? bagW / 2 : 0;
      for (let i = 0; i < n - (r % 2); i++) {
        for (const lz of opt.single ? [0] : [-bagD / 2, bagD / 2]) {
          const lx = -length / 2 + bagW / 2 + i * bagW + off;
          const g = new THREE.SphereGeometry(0.5, 10, 6);
          g.scale(bagW * 1.02, bagH * 1.25, bagD * 1.1);
          const pos = g.attributes.position;
          for (let k = 0; k < pos.count; k++) {
            const py = pos.getY(k);
            pos.setY(k, Math.max(-bagH * 0.45, Math.min(bagH * 0.5, py)) * (1 + rnd() * 0.06));
            pos.setX(k, pos.getX(k) * (1 + rnd() * 0.05));
          }
          g.computeVertexNormals();
          const jitter = (rnd() - 0.5) * 0.1;
          g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot + jitter).setPosition(x + lx * c + lz * s, y0 + bagH * 0.5 + r * bagH * 0.95, z - lx * s + lz * c));
          geos.push(g);
        }
      }
    }
    const merged = mergeGeometries(geos);
    const p = merged.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + p.getZ(i)) * 1.2; uv[i * 2 + 1] = p.getY(i) * 1.2; }
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this._push(m, merged, true);
    const h = (rows + 1) * bagH * 0.95 + 0.02;
    const dd = opt.single ? bagD / 2 + 0.03 : bagD + 0.05;
    if (opt.collide !== false) {
      this.game.physics.addStaticBox(V(x, y0 + h / 2, z), V(length / 2, h / 2, dd), new THREE.Quaternion().setFromAxisAngle(UP, rot), { surface: 'dirt' });
      const proxy = new THREE.BoxGeometry(length, h, dd * 2);
      proxy.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x, y0 + h / 2, z));
      this.navGeos.push(proxy);
    }
    if (opt.blob !== false && y0 < 0.05) this.blob(x, z, length + 0.8, bagD * 2 + 0.9, rot);
    if (opt.map !== false) this.minimapShapes.push({ x, z, w: length, d: bagD * 2, rot, fill: 'rgba(200,180,140,0.45)' });
  }

  /** Thin sheet (corrugated panel, plank) as a free-rotated box: centre p, yaw, slight lean (rad) and roll. */
  sheet(mat, p, w, h, t, yaw, lean = 0, roll = 0, uvScale = 1.2) {
    const g = new THREE.BoxGeometry(w, h, t);
    g.applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, yaw, roll, 'YXZ')), V(1, 1, 1)));
    return this.mesh(mat, g, { worldUV: uvScale });
  }

  /** Wooden pallet (1.2 x 0.8 x 0.144); stack of n. Single collider for the stack. */
  pallets(x, z, rot, n = 1, opt = {}) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const o = { rot, collide: false, nav: false, map: false, uv: 0.8 };
    for (let k = 0; k < n; k++) {
      const y = k * 0.145 + (opt.y ?? 0);
      const r2 = rot + (rnd() - 0.5) * 0.06;
      for (const lz of [-0.35, 0, 0.35]) { const [px, pz] = L(0, lz); this.box('planks', px, y + 0.01, pz, 1.2, 0.022, 0.1, { ...o, rot: r2 }); }
      for (const lz of [-0.35, 0, 0.35]) for (const lx of [-0.55, 0, 0.55]) { const [px, pz] = L(lx, lz); this.box('woodDark', px, y + 0.06, pz, 0.1, 0.078, 0.1, o); }
      for (let i = 0; i < 7; i++) {
        const lx = -0.55 + i * (1.1 / 6);
        const [px, pz] = L(lx, 0);
        this.box('planks', px, y + 0.122, pz, 0.1, 0.022, 0.8, { ...o, rot: r2, uv: 1.1 });
      }
    }
    const h = n * 0.145;
    if (opt.collide !== false) this.game.physics.addStaticBox(V(x, (opt.y ?? 0) + h / 2, z), V(0.6, h / 2, 0.4), new THREE.Quaternion().setFromAxisAngle(UP, rot), { surface: 'wood' });
    if (h > 0.3 && !opt.y) { const pg = new THREE.BoxGeometry(1.2, h, 0.8); pg.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x, h / 2, z)); this.navGeos.push(pg); }
    if (!opt.y) this.blob(x, z, 1.7, 1.3, rot, 0.012, 0.5);
    return h;
  }

  /** Stack of tyres lying flat. */
  tyres(x, z, n = 3) {
    for (let i = 0; i < n; i++) this.prop('tyre', x + rand(-0.04, 0.04), z + rand(-0.04, 0.04), rand(0, 6), { rx: Math.PI / 2, y: i * 0.16, collide: false, nav: false, blob: i === 0 });
    const h = n * 0.16;
    this.game.physics.addStaticBox(V(x, h / 2, z), V(0.3, h / 2, 0.3), null, { surface: 'dirt' });
  }

  // ---------------------------------------------------------------- props
  async loadProps(assets) {
    const textures = loadMapTextures(this, assets);
    this.props = {};
    await Promise.all(Object.entries(PROPS).map(async ([k, [path, o = {}]]) => {
      if (o.alias) return;
      const g = await assets.model('prop_' + k, 'models/props/' + path);
      if (!g) return;
      const root = g.scene;
      root.updateMatrixWorld(true);
      const parts = [];
      root.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.name + ' ' + (m.parent?.name ?? '');
        if (o.pick && !o.pick.test(m.name) && !o.pick.test(m.parent?.name ?? '')) return;
        if (o.skip && o.skip.test(m.material?.name ?? '')) return;
        const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
        geo.morphAttributes = {}; geo.morphTargetsRelative = false;
        let mat = m.material;
        if (o.emissive && o.emissive.test(mat.name)) {
          mat = mat.clone();
          mat.emissive = new THREE.Color(o.emissiveColor ?? 0xffc080);
          mat.emissiveIntensity = o.emissiveIntensity ?? 6;
          mat.transparent = false; mat.opacity = 1; mat.depthWrite = true;
          mat.userData.noUnify = true;
        }
        if (mat.map) mat.map.anisotropy = 16;
        void name;
        parts.push({ geo, mat });
      });
      if (!parts.length) return;
      const bb = new THREE.Box3();
      for (const p of parts) { p.geo.computeBoundingBox(); bb.union(p.geo.boundingBox); }
      if (o.recenter) {
        const c = bb.getCenter(new THREE.Vector3());
        for (const p of parts) p.geo.translate(-c.x, 0, -c.z);
        bb.translate(V(-c.x, 0, -c.z));
      }
      this.props[k] = { parts, bb, size: bb.getSize(new THREE.Vector3()), center: bb.getCenter(new THREE.Vector3()), noShadow: !!o.noShadow };
      this.propInst[k] = [];
    }));
    await textures;
    // Aliases share geometry + materials (no second download) but get their own batch/flags.
    for (const [k, [, o = {}]] of Object.entries(PROPS)) {
      const src = o.alias && this.props[o.alias];
      if (!src) continue;
      const simp = (g) => {
        if (!o.simplify) return g;
        const gi = g.index ? g : mergeVertices(g);
        return simplifiedGeometry(gi, Math.max(60, Math.round(triCount(gi) * o.simplify)), 0.01);
      };
      this.props[k] = { ...src, parts: src.parts.map((q) => ({ geo: simp(q.geo), mat: q.mat })), noShadow: !!o.noShadow };
      this.propInst[k] = [];
    }
  }

  /**
   * Place a prop instance (instanced rendering). opt: scale, y, rx/rz (tilt), collide, nav, surface, blob.
   * Returns { size, center } in world space.
   */
  prop(key, x, z, rot = 0, opt = {}) {
    const p = this.props?.[key];
    if (!p) return null;
    const s = opt.scale ?? 1;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(opt.rx ?? 0, rot, opt.rz ?? 0, 'YXZ'));
    // Local bbox after tilt+scale (to rest it on the ground and size the collider).
    const tb = p.bb.clone().applyMatrix4(new THREE.Matrix4().compose(V(0, 0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(opt.rx ?? 0, 0, opt.rz ?? 0)), V(s, s, s)));
    const y = (opt.y ?? 0) - tb.min.y + (opt.dy ?? 0);
    const pos = V(x, y, z);
    const m4 = new THREE.Matrix4().compose(pos, q, V(s, s, s));
    this.propInst[key].push(m4);
    const size = tb.getSize(new THREE.Vector3());
    const qy = new THREE.Quaternion().setFromAxisAngle(UP, rot);
    const wc = tb.getCenter(new THREE.Vector3()).applyQuaternion(qy).add(pos);
    const surface = opt.surface ?? (key.startsWith('barrier') ? 'concrete' : /barrel|aircon|utility|trash|propane|generator|car|jerry|stove/.test(key) ? 'metal' : key === 'cardboard' || key === 'trashbag' || key === 'cementBag' ? 'fabric' : key === 'tyre' ? 'dirt' : 'wood');
    if (opt.collide !== false && !opt.mount) this.game.physics.addStaticBox(wc, size.clone().multiplyScalar(0.5), qy, { surface });
    if (opt.nav !== false && !opt.mount && size.y > 0.25) {
      const proxy = new THREE.BoxGeometry(size.x, size.y, size.z);
      proxy.applyMatrix4(new THREE.Matrix4().compose(wc, qy, V(1, 1, 1)));
      this.navGeos.push(proxy);
    }
    if (opt.blob !== false && !opt.mount && (opt.y ?? 0) < 0.05) this.blob(wc.x, wc.z, size.x * 1.25 + 0.3, size.z * 1.25 + 0.3, rot, 0.012, size.y > 0.5 ? 1 : 0.5);
    if (size.y > 0.8 && !opt.mount) this.minimapShapes.push({ x: wc.x, z: wc.z, w: size.x, d: size.z, rot, fill: 'rgba(210,215,220,0.3)' });
    return { size, center: wc };
  }

  finalizeProps() {
    this.propBatches = [];
    for (const [k, list] of Object.entries(this.propInst)) {
      const p = this.props[k];
      if (!p || !list.length) continue;
      const big = p.size.y * p.size.x > 0.08;
      for (const part of p.parts) {
        if (!part.geo.index) part.geo = mergeVertices(part.geo);
        const casts = big && !part.mat.userData.noUnify && !p.noShadow;
        const bm = propBatch(part.geo, part.mat, list, casts);
        bm.name = 'prop_' + k;
        this.group.add(bm);
        this.propBatches.push(bm);
        this.mats.applyUnify(part.mat, 'prop');
        if (k === 'aircon' || k === 'aircon2') spinAircon(part.mat);
      }
    }
  }

  // ---------------------------------------------------------------- build
  build() {
    const B = this.bounds;
    this.mats.mats.cable = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6, metalness: 0.2 });
    this.mats.mats.cable.name = 'cable';
    this.mats.mats.blob = blobMaterial(0.62);
    const soft = this.mats.mats.blobSoft = this.mats.mats.blob.clone();
    soft.opacity = 0.38;
    this.mats.mats.rackBeam = this.mats.get('metalPainted').clone();
    this.mats.mats.rackBeam.color.set(0xd06a28);
    this.mats.mats.rackBeam.name = 'rackBeam';
    this.mats.surfaceOf.set(this.mats.mats.rackBeam, 'metal');
    this.mats.surfaceOf.set(this.mats.mats.cable, 'metal');
    const rp = this.mats.get('metalDark').clone(); rp.color.set(0x8a6d58); rp.name = 'rustPipe';
    this.mats.mats.rustPipe = rp; this.mats.surfaceOf.set(rp, 'metal');
    const paint = new THREE.MeshStandardMaterial({
      color: 0xcdc3a5, roughness: 0.6, alphaMap: Materials.unify.uNoise.value, alphaTest: 0.42,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    paint.name = 'paint';
    this.mats.mats.paint = paint;
    this.mats.applyUnify(paint, { grime: 0.5, wet: 1, puddle: 1, rmin: 0.3, sat: 0.9, contact: 0, streaks: 0 });

    if (!this.isDepot) {
      this.bounds = this.mapId === 'keel' ? 46 : 44;
      builders[this.mapId](this);
      this.finalize();
      return;
    }

    // ---------- Ground ----------
    this.box('ground', 0, -0.25, 0, 300, 0.5, 300, { uv: 3.2, map: false, baseGround: true });
    // Main road E–W and N–S service road + kerbs.
    // Navigation uses the full strips. End the visible pavement at the
    // crossing and yard edges instead of stacking road surfaces 2 mm apart.
    const road = { uv: 5, collide: false, map: false };
    this.box('asphalt', 0, 0.01, 4, B * 2, 0.02, 9, { ...road, render: false });
    this.box('asphalt', -24, 0.012, -6, 8, 0.02, 30, { ...road, render: false });
    for (const [a, b] of [[-B, -28], [-20, 20], [54, B]]) {
      this.box('asphalt', (a + b) / 2, 0.01, 4, b - a, 0.02, 9, { ...road, nav: false });
    }
    this.box('asphalt', -24, 0.01, -6, 8, 0.02, 30, { ...road, nav: false });
    for (const zz of [-0.55, 8.55]) this.box('concrete', 0, 0.06, zz, B * 2 - 1, 0.12, 0.2, { uv: 1, map: false, collide: false, nav: false });
    // Road markings (worn).
    for (let x = -B + 3; x < B - 4; x += 6) this.roadPaint(x, x + 3, 4, 0.14);
    // Leave a gap for the painted fork around the west transfer container
    // in DepotApproaches. End the strip at the turn, before the obstruction.
    this.roadPaint(-B + 1, B - 1, 0, 0.12, [-52.14, -45.4]);
    this.roadPaint(-B + 1, B - 1, 8.0, 0.12);
    // Concrete pads.
    this.box('concreteFloor', 0, 0.02, -38, 40, 0.04, 26, { uv: 3, collide: false, map: false });
    this.box('paving', -2, 0.015, 26, 30, 0.03, 6, { uv: 2.5, collide: false, map: false });
    this.box('concreteDirty', 37, 0.014, 0, 34, 0.028, 50, { uv: 4, collide: false, map: false });

    this.buildPerimeter();
    this.buildWarehouse();
    this.buildOffice();
    this.buildContainerYard();
    this.buildRuins();
    this.buildCourtyard();
    this.buildBackdrop();
    this.buildSpawnScreens();
    this.dressDecals();
    buildSpawnBays(this);
    buildYardWalkway(this);
    buildTransferHall(this);
    buildSidings(this);
    dressDepot(this);
    this.defineSpawns();
    this.finalize();
  }

  buildPerimeter() {
    const B = this.bounds, ph = 3.4;
    const pw = 'concreteWall';
    const sides = [[-B, -B, B, -B], [B, B, -B, B], [-B, B, -B, -B], [B, -B, B, B]];
    for (const [x1, z1, x2, z2] of sides) {
      this.wall(pw, x1, z1, x2, z2, 0, ph, 0.5);
      // Coping cap + a darker plinth course: breaks the long plane into readable architecture.
      this.wall('concrete', x1, z1, x2, z2, ph, 0.12, 0.66, [], { collide: false, nav: false, map: false, uv: 1.5 });
      this.wall('concreteDirty', x1, z1, x2, z2, 0, 0.45, 0.56, [], { collide: false, nav: false, map: false, uv: 2 });
    }
    for (const [x1, z1, x2, z2] of sides) {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const dir = V((x2 - x1) / len, 0, (z2 - z1) / len);
      const inward = V(-dir.z, 0, dir.x); // left of travel = inside for this winding
      for (let d = 0; d <= len + 0.01; d += 6) {
        const p = V(x1, 0, z1).addScaledVector(dir, d);
        this.box('concrete', p.x, ph / 2 + 0.1, p.z, 0.8, ph + 0.2, 0.8, { uv: 2, map: false });
        // Fence post on top of each pillar, angled barbed-wire arm leaning outward.
        const top = V(p.x, ph + 0.2, p.z);
        this.cyl('steel', top, top.clone().add(V(0, 2.1, 0)), 0.04, 6);
        const arm = top.clone().add(V(0, 2.1, 0)).addScaledVector(inward, -0.45).add(V(0, 0.35, 0));
        this.cyl('steel', top.clone().add(V(0, 2.05, 0)), arm, 0.025, 5);
        if (d + 6 <= len + 0.01) {
          // Chain-link panel to next post + rails + barbed strands.
          const q = V(x1, 0, z1).addScaledVector(dir, d + 6);
          const a = V(p.x, ph + 0.25, p.z), b = V(q.x, ph + 0.25, q.z);
          const mid = a.clone().add(b).multiplyScalar(0.5).add(V(0, 1.0, 0));
          const g = new THREE.PlaneGeometry(6, 2.0);
          g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(dir.z, dir.x)).setPosition(mid));
          this.fencePanel(g, 6, 2.0);
          this.cyl('steel', a.clone().add(V(0, 1.95, 0)), b.clone().add(V(0, 1.95, 0)), 0.025, 6);
          for (const k of [0.2, 0.45]) {
            const off = inward.clone().multiplyScalar(-0.45 * (k / 0.45)), y = ph + 2.3 + 0.35 * (k / 0.45) - 0.12;
            this.wire(V(p.x, y, p.z).add(off), V(q.x, y, q.z).add(off), 0.05, 0.008);
          }
        }
      }
      // Rain streaks down the wall face (inside).
      for (let d = 3; d < len; d += rand(4, 9)) {
        const p = V(x1, 0, z1).addScaledVector(dir, d).addScaledVector(inward, 0.26);
        this.decal('leakDecal', V(p.x, ph - 0.9, p.z), inward, rand(1.4, 2.6), 1.8);
      }
      // Clip collider above the fence (out-of-bounds guard; never reachable from inside).
      const c = V((x1 + x2) / 2, 0, (z1 + z2) / 2);
      const q = new THREE.Quaternion().setFromAxisAngle(UP, -Math.atan2(dir.z, dir.x));
      this.game.physics.addStaticBox(V(c.x, ph + 13, c.z), V(len / 2 + 1, 13, 0.3), q, { surface: 'metal' });
    }
    // Power line along the west perimeter (inside), feeding the ruins + tower.
    const poles = [];
    for (let z = -50; z <= 50; z += 20) poles.push(V(-56.2, 0, z));
    this.powerLine(poles);
    // The routes to both outer streets now pass these pole bases.
    for (const p of poles) this.navGeos.push(new THREE.BoxGeometry(0.26, 2, 0.26).translate(p.x, 1, p.z));
  }

  /** Chain-link panel (single-pass alpha blending) with world-scaled uvs + thin collider-free (bullets pass). */
  fencePanel(g, w, h) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 1.6, uv.getY(i) * h / 1.6);
    this.mesh('chainlink', g, { cast: true });
  }

  /** Free-standing chain-link fence from a to b (2.4 m) with posts; solid for movement. */
  fence(a, b, h = 2.4, opt = {}) {
    const len = a.distanceTo(b), dir = b.clone().sub(a).normalize();
    const n = Math.max(1, Math.round(len / 3));
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      this.cyl('steel', p, p.clone().add(V(0, h + 0.05, 0)), 0.035, 8);
    }
    this.cyl('steel', a.clone().add(V(0, h, 0)), b.clone().add(V(0, h, 0)), 0.022, 6);
    this.cyl('steel', a.clone().add(V(0, 0.08, 0)), b.clone().add(V(0, 0.08, 0)), 0.016, 6);
    const g = new THREE.PlaneGeometry(len, h - 0.05);
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(dir.z, dir.x)).setPosition(a.clone().lerp(b, 0.5).add(V(0, h / 2, 0))));
    this.fencePanel(g, len, h);
    const c = a.clone().lerp(b, 0.5);
    if (opt.collide !== false) {
      this.game.physics.addStaticBox(V(c.x, h / 2, c.z), V(len / 2, h / 2, 0.04), new THREE.Quaternion().setFromAxisAngle(UP, -Math.atan2(dir.z, dir.x)), { surface: 'metal' });
      const pg = new THREE.BoxGeometry(len, h, 0.1);
      pg.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(dir.z, dir.x)).setPosition(c.x, h / 2, c.z));
      this.navGeos.push(pg);
      this.minimapShapes.push({ x: c.x, z: c.z, w: len, d: 0.12, rot: -Math.atan2(dir.z, dir.x), fill: 'rgba(210,215,220,0.35)' });
    }
  }

  /** Wooden utility poles with cross-arms, insulators and sagging cables. */
  powerLine(pts, H = 8.5, opt = {}) {
    const arms = [];
    pts.forEach((p, i) => {
      const lean = V(rand(-0.06, 0.06), 1, rand(-0.06, 0.06)).normalize();
      const top = p.clone().addScaledVector(lean, H);
      this.cyl('woodDark', p.clone().add(V(0, -0.3, 0)), top, 0.13, 10, { r2: 0.1, uv: 1.5 });
      const nxt = pts[Math.min(i + 1, pts.length - 1)], prv = pts[Math.max(i - 1, 0)];
      const along = nxt.clone().sub(prv).setY(0).normalize();
      const across = V(along.z, 0, -along.x);
      const armY = top.clone().add(V(0, -0.45, 0));
      this.beam('woodDark', armY.clone().addScaledVector(across, -1.1), armY.clone().addScaledVector(across, 1.1), 0.1, 0.12, { uv: 1 });
      const ins = [];
      for (const s of [-0.95, -0.35, 0.95]) {
        const ip = armY.clone().addScaledVector(across, s).add(V(0, 0.06, 0));
        this.cyl('concrete', ip, ip.clone().add(V(0, 0.16, 0)), 0.035, 6, { r2: 0.05 });
        ins.push(ip.clone().add(V(0, 0.17, 0)));
      }
      // Transformer can on every third pole.
      if (opt.transformers !== false && i % 3 === 1) {
        const tp = top.clone().add(V(0, -2.2, 0)).addScaledVector(across, 0.32);
        this.cyl('metalPainted', tp.clone().add(V(0, -0.45, 0)), tp.clone().add(V(0, 0.45, 0)), 0.26, 12);
      }
      arms.push(ins);
      if (opt.collide !== false && opt.noCollide !== true) this.game.physics.addStaticBox(V(p.x, H / 2, p.z), V(0.13, H / 2, 0.13), null, { surface: 'wood' });
    });
    for (let i = 0; i + 1 < arms.length; i++) for (let k = 0; k < 3; k++) this.wire(arms[i][k], arms[i + 1][k], 0.55 + k * 0.05);
  }

  /** Tall street light (steel pole + arm + sodium head). */
  lampPost(x, z, rot = 0, opt = {}) {
    const H = 7.2, fwd = V(Math.sin(rot), 0, Math.cos(rot));
    const base = V(x, 0, z), top = V(x, H, z);
    this.box('concrete', x, 0.25, z, 0.5, 0.5, 0.5, { map: false, uv: 1 });
    this.cyl('steel', base.clone().add(V(0, 0.5, 0)), top, 0.09, 10, { r2: 0.065 });
    const tip = top.clone().addScaledVector(fwd, 1.6).add(V(0, 0.25, 0));
    this.cyl('steel', top.clone().add(V(0, -0.1, 0)), tip, 0.045, 8);
    const head = tip.clone().addScaledVector(fwd, 0.2);
    this.beam('metalDark', tip.clone(), head.clone().addScaledVector(fwd, 0.45), 0.32, 0.16, { uv: 1 });
    const lens = head.clone().addScaledVector(fwd, 0.22).add(V(0, -0.085, 0));
    this.beam(this.mats.get('light'), lens.clone().addScaledVector(fwd, -0.18), lens.clone().addScaledVector(fwd, 0.18), 0.22, 0.02, { cast: false });
    if (opt.collide !== false) this.game.physics.addStaticBox(V(x, H / 2, z), V(0.25, H / 2, 0.25), null, { surface: 'metal' });
    this.blob(x, z, 1.1, 1.1, 0, 0.012, 0.5);
  }

  buildWarehouse() {
    // Footprint x [-18, 18], z [-49, -27], height 9.
    const x0 = -18, x1 = 18, z0 = -49, z1 = -27, H = 9, t = 0.3;
    const wm = 'corrugated';
    const winRow = (len) => {
      const holes = [];
      for (let a = 3; a < len - 2; a += 5) holes.push({ at: a, w: 3, y0: 6, y1: 7.6 });
      return holes;
    };
    const wo = { trim: 'metalDark', glass: 'full', frame: 'metalDark', outward: true };
    const southHoles = [
      { at: 9, w: 6, y0: 0, y1: 5 }, { at: 26, w: 3.2, y0: 0, y1: 3 },
      { at: 3, w: 3, y0: 6, y1: 7.6 }, { at: 16, w: 3, y0: 6, y1: 7.6 }, { at: 21, w: 3, y0: 6, y1: 7.6 }, { at: 32, w: 3, y0: 6, y1: 7.6 },
    ];
    this.wall(wm, x0, z1, x1, z1, 0, H, t, southHoles, { ...wo, shaft: -1, doorFrame: 'metalDark' });
    const northHoles = [...winRow(36), { at: 10.5, w: 1.9, y0: 0, y1: 2.6 }];
    this.wall(wm, x1, z0, x0, z0, 0, H, t, northHoles, { ...wo, doorFrame: 'metalDark' });
    const westHoles = [{ at: 15, w: 3, y0: 0, y1: 2.8 }, { at: 5, w: 3, y0: 6, y1: 7.6 }];
    const eastHoles = [{ at: 9, w: 4, y0: 0, y1: 3.6 }, { at: 16, w: 3, y0: 6, y1: 7.6 }];
    this.wall(wm, x0, z0, x0, z1, 0, H, t, westHoles, { ...wo, doorFrame: 'metalDark' });
    this.wall(wm, x1, z1, x1, z0, 0, H, t, eastHoles, { ...wo, doorFrame: 'metalDark' });
    // Concrete plinth around the base (outside), broken at door openings.
    const pl = { collide: false, nav: false, map: false };
    // Return the plinth to the outside of the casing. Front and back
    // courses run through the corners, the side courses butt against them.
    const plinth = (ax, az, bx, bz, offset, doors) =>
      this.wall('concrete', ax, az, bx, bz, 0, 0.6, 0.15,
        doors.filter(h => h.y0 === 0).map(h => ({ ...h, at: h.at + offset, w: h.w + 0.2 })), pl);
    plinth(x0 - 0.295, z1 + 0.22, x1 + 0.295, z1 + 0.22, 0.295, southHoles);
    plinth(x1 + 0.295, z0 - 0.22, x0 - 0.295, z0 - 0.22, 0.295, northHoles);
    plinth(x0 - 0.22, z0 - 0.145, x0 - 0.22, z1 + 0.145, 0.145, westHoles);
    plinth(x1 + 0.22, z1 + 0.145, x1 + 0.22, z0 - 0.145, 0.145, eastHoles);
    // The roll-up shutter shares the existing lintel and jambs. Its lower seal marks the 3.58 m clearance.
    if (!this.prop('bayShutter', -9, z1, 0, { y: 3.58, mount: true })) {
      // Keep the silhouette if the model could not load.
      this.box('metalDark', -9, 5.35, z1 + 0.32, 6.4, 0.6, 0.45, { map: false, nav: false, collide: false });
      this.box('corrugated', -9, 4.3, z1 + 0.05, 5.9, 1.4, 0.06, { map: false, nav: false, collide: false, uv: 1.2 });
      this.box('metalDark', -9, 3.62, z1 + 0.05, 5.9, 0.08, 0.1, { map: false, nav: false, collide: false });
    }
    // Roof + trusses + edge flashing + gutters & downpipes.
    this.box('corrugated', 0, H + 0.1, (z0 + z1) / 2, 36.6, 0.2, 22.6, { nav: false, map: false, uv: 3 });
    for (const zz of [z0 - 0.35, z1 + 0.35]) {
      this.box('metalDark', 0, H + 0.12, zz, 36.9, 0.28, 0.25, { map: false, nav: false, collide: false });
      for (const xx of [x0 + 0.3, x1 - 0.3, -6, 6]) this.cyl('metalDark', V(xx, 0.15, zz), V(xx, H, zz), 0.06, 8);
    }
    for (let x = x0 + 3; x < x1; x += 6) {
      // Steel portal frame: columns + bottom chord + diagonals.
      this.box('steel', x, H - 0.25, (z0 + z1) / 2, 0.22, 0.3, 22, { nav: false, map: false, collide: false });
      this.box('steel', x, H - 1.6, (z0 + z1) / 2, 0.14, 0.14, 22, { nav: false, map: false, collide: false });
      for (let k = 0; k < 8; k++) {
        const za = z0 + 0.4 + k * (21.2 / 8), zb = za + 21.2 / 8;
        const up = k % 2 === 0;
        this.beam('steel', V(x, up ? H - 1.6 : H - 0.25, za), V(x, up ? H - 0.25 : H - 1.6, zb), 0.08, 0.08);
      }
      for (const z of [z0 + 0.4, z1 - 0.4]) {
        // The portal columns at x = ±9 on the south wall stood in the middle of both south doorways: there the
        // truss lands on a door header instead (box-section lintel spanning the opening).
        if (z > (z0 + z1) / 2 && Math.abs(Math.abs(x) - 9) < 0.01) continue;
        this.box('steel', x, H / 2, z, 0.35, H, 0.35, { map: false, nav: true });
      }
    }
    this.box('steel', -9, 5.35, z1 - 0.4, 6.6, 0.4, 0.35, { map: false, nav: false });   // main door header
    this.box('steel', 8, 3.3, z1 - 0.4, 3.8, 0.4, 0.35, { map: false, nav: false });    // second door header
    for (const hx of [-12.3, -5.7]) this.box('steel', hx, 2.7, z1 - 0.4, 0.25, 5.4, 0.3, { map: false, nav: true });
    for (const hx of [6.1, 9.9]) {
      this.box('steel', hx, 1.75, z1 - 0.4, 0.25, 3.5, 0.3, { map: false, render: false });
      this.box('steel', hx, 1.65, z1 - 0.4, 0.25, 3.3, 0.3, pl);
    }
    this.box('steel', 9, (H + 3.5) / 2, z1 - 0.4, 0.35, H - 3.5, 0.35, { map: false, nav: false });  // column stub above header
    this.box('steel', -9, (H + 5.55) / 2, z1 - 0.4, 0.35, H - 5.55, 0.35, { map: false, nav: false });
    // Longitudinal purlins.
    for (const zz of [-44, -38, -32]) this.box('steel', 0, H - 0.1, zz, 36, 0.12, 0.1, { nav: false, map: false, collide: false });
    // Ceiling ducting.
    // Catwalk along north wall at 4 m: perforated grating deck on a steel frame.
    const cy = 4;
    this.box('grating', 0, cy - 0.03, z0 + 2.2, 35.4, 0.06, 4, { uv: 1.2, map: false });
    // Collision/nav for the deck is the grating box above; add frame members.
    for (const zz of [z0 + 0.25, z0 + 4.15]) this.box('steel', 0, cy - 0.155, zz, 35.36, 0.24, 0.08, { map: false, nav: false, collide: false });
    for (let x = x0 + 1; x < x1; x += 2.5) this.box('steel', x, cy - 0.13, z0 + 2.2, 0.08, 0.16, 3.9, { map: false, nav: false, collide: false });
    // Railing: posts, top + mid rail, kick plate.
    for (let x = -15.2; x <= x1 - 0.3; x += 2.5) this.box('steel', x, cy + 0.475, z0 + 4.15, 0.06, 0.99, 0.06, { map: false, nav: false, collide: false });
    this.box('steel', 1.25, cy + 1.0, z0 + 4.15, 32.9, 0.06, 0.06, { map: false, nav: false });
    this.box('steel', 1.25, cy + 0.5, z0 + 4.15, 32.9, 0.05, 0.05, { map: false, nav: false, collide: false });
    this.box('steel', 1.25, cy + 0.08, z0 + 4.15, 32.9, 0.14, 0.02, { map: false, nav: false, collide: false });
    this.game.physics.addStaticBox(V(1.25, cy + 0.55, z0 + 4.15), V(16.45, 0.55, 0.03), null, { surface: 'metal' });
    for (let x = x0 + 4; x < x1; x += 8) {
      this.box('steel', x, cy / 2, z0 + 4, 0.25, cy, 0.25, { map: false, render: false });
      this.box('steel', x, (cy - 0.04) / 2, z0 + 4, 0.25, cy - 0.04, 0.25, pl);
    }
    // West stair, marked at both the aisle approach and the grating landing.
    const stairX = -16.4, stairLanding = z0 + 4.2, stairRun = 7.2;
    const stairFoot = stairLanding + stairRun;
    this.stairs('steel', stairX, stairFoot, Math.PI, 1.8, cy, stairRun, 0, { rail: true, open: true, tread: 'grating' });
    this.groundDecal('tape', stairX, stairFoot + 0.25, 1.8, 0.18);
    this.decalA('tape', V(stairX, cy, stairLanding - 0.22), UP, 1.8, 0.18);
    // Racks (cover lanes).
    for (const x of [-8, 0, 8]) for (const z of [-38.5, -32]) this.rack(x, z);
    // Mount the 1.34 m fixtures to the underside of the purlins.
    for (const x of [-12, -4, 4, 12]) for (const z of [-38, -32]) this.prop('hangLamp', x, z, 0, { y: H - 0.16 - 1.34, mount: true });
    this.interiorLight(-7, H - 2.2, -37, 0xffa65a, 38, 24);
    this.interiorLight(8, H - 2.2, -37, 0xffa65a, 38, 24);
    // Floor clutter.
    this.pallets(-14.5, -43.5, 0.1, 4); this.pallets(-14.4, -42.2, 0.05, 2); this.pallets(15.2, -30.2, 1.4, 5);
    this.prop('generator', 13.8, -45.6, 0.4); this.prop('jerrycan', 14.6, -45.2, 1.1, { nav: false });
    this.prop('propane', -16.8, -46.8, 0); this.prop('propane', -16.3, -47.2, 0.5);
    this.prop('cementBag', -12.6, -29.1, 0.2, { nav: false }); this.prop('cementBag', -12.4, -29.1, 0.3, { y: 0.18, nav: false });
    this.prop('stove', 2.2, -29.6, 0.7);
    // Exterior wall lamps above doors.
    this.prop('wallLamp', -9, z1 + 0.18, 0, { y: 5.9, mount: true });
    this.prop('wallLamp', 8, z1 + 0.18, 0, { y: 3.6, mount: true });
    this.prop('wallLamp', x1 + 0.18, -36, Math.PI / 2, { y: 4.2, mount: true });
    // Exterior pipes run along the east wall.
    for (const yy of [2.2, 2.55]) this.cyl('rustPipe', V(x1 + 0.35, yy, -28.5), V(x1 + 0.35, yy, -33.6), 0.08, 10);
    for (const zz of [-28.5, -31, -33.5]) this.box('metalDark', x1 + 0.2, 2.4, zz, 0.3, 0.7, 0.08, { map: false, nav: false, collide: false });
    this.cyl('rustPipe', V(x1 + 0.35, 2.2, -33.6), V(x1 + 0.35, 0.1, -33.6), 0.08, 10);
    this.patrolPoints.push(V(-12, 0, -30), V(12, 0, -30), V(0, 0, -44), V(-14, cy, -46), V(10, cy, -46), V(14, 0, -42),
      V(-4, 0, -35.2), V(4, 0, -35.2), V(-12, 0, -41), V(8, 0, -47), V(16, 0, -36), V(-16, 0, -34), V(0, cy, -46.5));
  }

  rack(x, z) {
    // Pallet rack: 6 m long (x), 1.1 m deep, 2.6 m tall; orange beams, blue uprights, pallets of goods.
    const L = 6, D = 1.1, H = 2.6;
    for (const dx of [-L / 2, 0, L / 2]) for (const dz of [-D / 2, D / 2]) this.box('metalPainted', x + dx, H / 2, z + dz, 0.08, H, 0.08, { map: false, nav: false, uv: 1 });
    for (const dx of [-L / 2, 0, L / 2]) for (const y of [0.6, 1.9]) this.beam('metalPainted', V(x + dx, y - 0.5, z - D / 2), V(x + dx, y + 0.5, z + D / 2), 0.03, 0.03);
    for (const y of [0.15, 1.3, 2.5]) {
      for (const dz of [-D / 2, D / 2]) this.box('rackBeam', x, y, z + dz, L + 0.1, 0.1, 0.05, { map: false, uv: 1, collide: false, nav: false });
      this.box('planks', x, y + 0.03, z, L, 0.03, D - 0.06, { map: y < 1, uv: 1.6 });
    }
    for (let i = 0; i < 4; i++) {
      const bx = x - L / 2 + 0.8 + i * 1.5;
      for (const [shelfY, p] of [[0.19, 0.85], [1.34, 0.6]]) {
        if (rnd() > p) continue;
        this.pallets(bx, z, Math.PI / 2 + rand(-0.04, 0.04), 1, { y: shelfY, collide: false });
        const r = rnd();
        if (r < 0.55) {
          // Load of scanned timber crates (instanced) instead of a flat box; one clean collider for the load.
          const y0 = shelfY + 0.145;
          for (const dz of [-0.31, 0.31]) this.prop('rackCrate', bx + rand(-0.04, 0.04), z + dz, Math.PI / 2 + rand(-0.08, 0.08), { y: y0, mount: true });
          const stacked = rnd() < 0.5;
          if (stacked) this.prop('rackCrate', bx, z + rand(-0.15, 0.15), Math.PI / 2 + rand(-0.2, 0.2), { y: y0 + 0.46, mount: true });
          const halfHeight = stacked ? 0.46 : 0.23;
          this.game.physics.addStaticBox(V(bx, y0 + halfHeight, z), V(0.4, halfHeight, 0.62), null, { surface: 'wood' });
        }
        else if (r < 0.85) {
          // Stack of cardboard boxes (instanced).
          for (let k = 0; k < 4; k++) this.prop('cardboard', bx + (k % 2 - 0.5) * 0.44, z + rand(-0.15, 0.15), rand(-0.1, 0.1), { y: shelfY + 0.145 + Math.floor(k / 2) * 0.34, mount: true });
          this.game.physics.addStaticBox(V(bx, shelfY + 0.145 + 0.34, z), V(0.45, 0.34, 0.3), null, { surface: 'fabric' });
        } else {
          for (let k = 0; k < 2; k++) this.prop('barrel3', bx + (k - 0.5) * 0.55, z, rand(0, 6), { y: shelfY + 0.145, mount: true });
          this.game.physics.addStaticBox(V(bx, shelfY + 0.145 + 0.47, z), V(0.6, 0.47, 0.32), null, { surface: 'metal' });
        }
      }
    }
    this.blob(x, z, L + 0.8, D + 1.0, 0, 0.012, 0.5);
    this.minimapShapes.push({ x, z, w: L, d: D, rot: 0, fill: 'rgba(210,215,220,0.45)' });
  }

  lampFixture(x, y, z) {
    this.box('metalDark', x, y + 0.08, z, 1.4, 0.12, 0.3, { collide: false, nav: false, map: false });
    this.box(this.mats.get('light'), x, y, z, 1.2, 0.04, 0.18, { collide: false, nav: false, map: false, cast: false });
    this.box('steel', x, y + 0.5, z, 0.02, 1, 0.02, { collide: false, nav: false, map: false, cast: false });
  }

  /** Ceiling batten (Poly Haven housing) with an opal diffuser panel: a solid emissive rectangle that reads in bloom. */
  fluoroLamp(x, z, rot, y) {
    this.prop('fluoro', x, z, rot, { y, mount: true });
    if (!this.mats.mats.lightPanel) {
      const m = new THREE.MeshStandardMaterial({ color: 0x202224, emissive: 0xe8f1ff, emissiveIntensity: 3.0, roughness: 0.6 });
      m.name = 'lightPanel'; m.userData.noUnify = true; this.mats.mats.lightPanel = m;
    }
    const g = new THREE.BoxGeometry(0.86, 0.012, 0.56);
    g.applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x, y + 0.004, z));
    this.mesh(this.mats.mats.lightPanel, g, { cast: false });
  }

  /** Small backlit EXIT box (emissive canvas texture) over a doorway; ry = facing yaw. */
  exitSign(x, y, z, ry = 0, wallT = 0) {
    if (!this.mats.mats.exitSign) {
      const c = document.createElement('canvas'); c.width = 128; c.height = 48;
      const g = c.getContext('2d');
      g.fillStyle = '#0a2a12'; g.fillRect(0, 0, 128, 48);
      g.fillStyle = '#7dffa0'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('EXIT', 64, 26);
      g.strokeStyle = '#3c9e58'; g.lineWidth = 3; g.strokeRect(3, 3, 122, 42);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 3.2, roughness: 0.5 });
      m.name = 'exitSign'; m.userData.noUnify = true;
      this.mats.mats.exitSign = m;
    }
    const dep = wallT + 0.1;
    this.box('metalDark', x, y, z, 0.42, 0.18, dep, { rot: ry, map: false, nav: false, collide: false, cast: false });
    const g = new THREE.PlaneGeometry(0.38, 0.14);
    for (const side of [1, -1]) {
      const gg = g.clone();
      gg.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z).add(V(Math.sin(ry), 0, Math.cos(ry)).multiplyScalar(side * (dep / 2 + 0.002))), new THREE.Quaternion().setFromAxisAngle(UP, ry + (side < 0 ? Math.PI : 0)), V(1, 1, 1)));
      this.mesh(this.mats.mats.exitSign, gg, { cast: false });
    }
  }

  interiorLight(x, y, z, color = 0xffe2b0, intensity = 40, dist = 26, flicker = false) {
    const l = new THREE.PointLight(color, intensity, dist, 1.7);
    l.position.set(x, y, z);
    this.group.add(l);
    this.interiorLights.push(l);
    if (flicker) this.flicker.push({ light: l, base: intensity });
    return l;
  }

  buildOffice() {
    // Footprint x [-14, 10], z [32, 44]. Two floors of 3.4 m.
    const x0 = -14, x1 = 10, z0 = 32, z1 = 44, F = 3.4, t = 0.3;
    const ext = 'brick', trim = 'concrete';
    const winH = (y) => ({ y0: y + 0.92, y1: y + 2.45 });
    // Open frames and broken perimeter panes leave the centre clear for traversal.
    const glassPick = (hl) => (rnd() < 0.3 ? 'full' : 'broken');
    const wo = { trim, glass: glassPick, frame: 'woodDark', doorFrame: 'woodDark' };
    this.wall(ext, x0, z0, x1, z0, 0, F, t, [
      { at: 3, w: 1.6, ...winH(0) }, { at: 7, w: 1.6, ...winH(0) }, { at: 11.6, w: 1.5, y0: 0, y1: 2.4 },
      { at: 15.5, w: 1.6, ...winH(0) }, { at: 19.7, w: 1.5, y0: 0, y1: 2.4 },
    ], wo);
    this.wall(ext, x1, z1, x0, z1, 0, F, t, [{ at: 4, w: 1.6, ...winH(0) }, { at: 19.5, w: 1.5, y0: 0, y1: 2.4 }, { at: 12, w: 1.6, ...winH(0) }], wo);
    this.wall(ext, x0, z1, x0, z0, 0, F, t, [{ at: 8.5, w: 1.5, y0: 0, y1: 2.4 }], wo); // (was at 6: the z=38 partition split it)
    this.wall(ext, x1, z0, x1, z1, 0, F, t, [{ at: 4, w: 1.6, y0: 1.9, y1: 2.75 }, { at: 10, w: 1.4, y0: 0, y1: 2.4 }], wo);
    // Build the complete upper walls and their window assemblies together.
    const upperWins = [
      [x0, z0, x1, z0, [3, 7, 11.5, 15.5, 19.5]], [x1, z1, x0, z1, [4, 12, 19]], [x0, z1, x0, z0, [6]], [x1, z0, x1, z1, [4, 9.5]],
    ];
    for (const [ax, az, bx, bz, ats] of upperWins) {
      // The east stairwell has no floor beside its lower window.
      this.wall(ext, ax, az, bx, bz, F, F, t, ats.map((at) => ({ at, w: 1.6,
        ...(ax === x1 && bx === x1 && at === 4 ? { y0: F + 1.8, y1: F + 2.6 } : winH(F)) })), wo);
    }
    // Tile stops at the brick. Fit the upstairs opening to the pitch of the 2.2 m stair.
    const tile = 0.06;
    this.box('tiles', -2, tile / 2, 38, 23.7, tile, 11.7, { collide: false, map: false, uv: 1.5 });
    const slab = (a, b, c, d) => this.box('concreteFloor', (a + b) / 2, F - 0.12, (c + d) / 2, b - a, 0.24, d - c, { map: false, uv: 3 });
    slab(x0, 6.9, 32.15, 43.85);
    slab(6.9, x1, 40.2, 43.85);
    slab(6.9, x1, 32.15, 33.1);
    slab(9.1, x1, 33.1, 40.2);
    // Ceilings (plaster underside) for both floors.
    this.box('ceilingTile', -3.5, F - 0.245, 38, 20.7, 0.01, 11.7, { map: false, nav: false, collide: false, uv: 10 });
    this.box('ceilingTile', -2, F * 2 - 0.005, 38, 23.6, 0.01, 11.6, { map: false, nav: false, collide: false, uv: 10 });
    // Roof slab + parapet + coping.
    this.box('concrete', -2, F * 2 + 0.15, 38, 24.4, 0.3, 12.4, { map: false, nav: false });
    this.wall('brick', x0, z0, x1, z0, F * 2 + 0.3, 0.9, t);
    this.wall('brick', x1, z1, x0, z1, F * 2 + 0.3, 0.9, t);
    this.wall('brick', x0, z1, x0, z0, F * 2 + 0.3, 0.9, t);
    this.wall('brick', x1, z0, x1, z1, F * 2 + 0.3, 0.9, t);
    this.box('concrete', -2, F * 2 + 1.25, z0, 24.5, 0.1, 0.42, { map: false, nav: false, collide: false });
    this.box('concrete', -2, F * 2 + 1.25, z1, 24.5, 0.1, 0.42, { map: false, nav: false, collide: false });
    this.box('concrete', x0, F * 2 + 1.25, 38, 0.42, 0.1, 11.58, { map: false, nav: false, collide: false });
    this.box('concrete', x1, F * 2 + 1.25, 38, 0.42, 0.1, 11.58, { map: false, nav: false, collide: false });
    // Floor band between storeys (detail).
    this.box('concrete', -2, F, z0 - 0.02, 24.6, 0.25, 0.42, { map: false, nav: false, collide: false });
    this.box('concrete', -2, F, z1 + 0.02, 24.6, 0.25, 0.42, { map: false, nav: false, collide: false });
    // Entrance canopy over the main door.
    const awning = this.box('concrete', -2.4, 2.75, z0 - 0.7, 3.2, 0.14, 1.4, { map: false, nav: false, collide: false });
    this.rainShelter(awning);
    // Two linked loops on each floor. The spine meets a brick pier at both ends.
    // Upstairs the cross walls stop short of the west window and the stair gallery.
    const partition = (x, z, endX, endZ, base, doors) => {
      const start = x === endX ? z : x;
      const holes = doors.map((at) => ({ at: at - start, w: 1.7, y0: base, y1: base + 2.32 }));
      this.wall('wornPlaster', x, z, endX, endZ, base, base ? F - 0.01 : F - 0.25, 0.15, holes,
        { doorFrame: 'woodDark', wainscot: base ? 'plasterWhite' : 'plasterGreen', uv: 3.2 });
    };
    for (const base of [0, F]) partition(-4, 32.15, -4, 43.85, base, [35.25, 41.15]);
    partition(-13.85, 38, -4.075, 38, 0, [-8.65]);
    partition(-3.925, 38, 6.9, 38, 0, [-1.55, 4.1]);
    partition(-11.6, 38, -4.075, 38, F, [-7.35]);
    partition(-3.925, 38, 3.65, 38, F, [-1.55]);

    // The stair is visible from the upstairs aisle. One solid curb and rail protect the open edge.
    const detail = { map: false, nav: false, collide: false, uv: 1 };
    this.stairs('concrete', 8, 33.1, 0, 2.2, F, 7.1, 0, { approach: 0.5, rail: true });
    this.box('steel', 6.78, F + 0.08, 36.2, 0.12, 0.16, 8, detail);
    for (const h of [0.56, 1.02]) this.box('steel', 6.78, F + h, 36.2, 0.065, 0.055, 8, detail);
    for (let i = 0; i <= 6; i++) this.box('steel', 6.78, F + 0.58, 32.25 + i * 1.315, 0.06, 0.88, 0.06, detail);
    this.game.physics.addStaticBox(V(6.78, F + 0.525, 36.2), V(0.06, 0.525, 4), null, { surface: 'metal' });
    // Match the solid railing so Detour steers around its end when turning off the stairs.
    this.navGeos.push(new THREE.BoxGeometry(0.12, 1.05, 8).translate(6.78, F + 0.525, 36.2));
    this.decalA('tape', V(8, F, 40.37), UP, 2.14, 0.15);
    this.decalA('tape', V(8, tile, 32.93), UP, 2.14, 0.15);
    // Dispatch desks and the paired check-in counter. The open chair bay faces north.
    const desk = (x, z, y, counter = false) => {
      const h = counter ? 0.99 : 0.78;
      this.box('woodDark', x, y + h - 0.035, z, 1.6, 0.07, 0.8, detail);
      this.box('metalPainted', x, y + h / 2, z + 0.33, 1.5, h - 0.1, 0.05, detail);
      this.box('metalPainted', x + 0.5, y + (h - 0.07) / 2, z, 0.46, h - 0.07, 0.65, detail);
      for (const dz of [-0.31, 0.31]) this.box('steel', x - 0.73, y + (h - 0.07) / 2, z + dz, 0.05, h - 0.07, 0.05, detail);
      for (const dy of [0.19, 0.42, 0.62]) this.box('steel', x + 0.5, y + dy, z - 0.333, 0.14, 0.022, 0.025, detail);
      this.game.physics.addStaticBox(V(x, y + h / 2, z), V(0.8, h / 2, 0.4), null, { surface: 'wood' });
      const pg = new THREE.BoxGeometry(1.6, h, 0.8);
      pg.translate(x, y + h / 2, z);
      this.navGeos.push(pg);
      this.blob(x, z, 2, 1.2, 0, y + 0.012, 0.5);
      // Tucked chairs leave the through routes clear and do not add foot-level colliders.
      if (!counter) {
        const cx = x - 0.25, cz = z - 0.39;
        this.box('woodDark', cx, y + 0.45, cz, 0.44, 0.035, 0.42, detail);
        this.box('woodDark', cx, y + 0.76, cz - 0.2, 0.44, 0.25, 0.035, detail);
        for (const dx of [-0.19, 0.19]) for (const dz of [-0.18, 0.18]) {
          this.cyl('steel', V(cx + dx, y, cz + dz), V(cx + dx, y + (dz < 0 ? 0.88 : 0.44), cz + dz), 0.014, 6);
        }
      }
    };
    // Filing banks have one solid hull apiece. Recessed dark seams, drawer pulls and index tabs face the aisle.
    const files = (x, z, y, columns, facing, rows = 4) => {
      const w = columns * 0.55, h = rows * 0.44 + 0.09;
      this.box('metalPainted', x, y + h / 2, z, w, h, 0.64, { map: false, uv: 1 });
      const face = z + facing * 0.32;
      for (let i = 0; i < columns; i++) {
        const xx = x - w / 2 + i * 0.55 + 0.275;
        for (let j = 0; j < rows; j++) {
          const yy = y + 0.28 + j * 0.44;
          this.box('metalDark', xx, yy, face, 0.525, 0.418, 0.022, detail);
          this.box('steel', xx, yy + 0.035, face + facing * 0.025, 0.175, 0.035, 0.045, detail);
          this.box('plasterWhite', xx, yy + 0.125, face + facing * 0.013, 0.13, 0.05, 0.008, detail);
        }
      }
      this.blob(x, z, w + 0.5, 1.1, 0, y + 0.012, 0.5);
    };
    // Downstairs: dispatch and records in the west, check-in and shipping in the east.
    desk(-9, 34.3, tile);
    desk(-11.6, 40.7, tile);
    desk(0.45, 35.4, tile, true);
    desk(2.07, 35.4, tile, true);
    desk(1.2, 41.1, tile);
    files(-12.5, 37.55, tile, 3, -1);
    files(-6.5, 42.95, tile, 3, -1);
    files(1.2, 38.45, tile, 4, 1, 2);
    files(6.05, 40.75, tile, 2, -1);
    // Upstairs: keep the north and south window galleries unobstructed.
    desk(-9, 35.25, F);
    desk(-9.65, 40.95, F);
    desk(0.8, 35.6, F);
    desk(2.42, 35.6, F);
    desk(1.05, 41.15, F);
    files(-5.36, 37.55, F, 3, -1);
    files(-12.35, 43.42, F, 3, -1, 2);
    files(1.55, 38.45, F, 3, 1);
    files(3.1, 43.42, F, 3, -1, 2);
    // Packing slips, archived cartons and a service box on the shipping wall.
    for (const [x, z, y] of [[-8.58, 34.3, tile + 0.78], [2.37, 35.4, tile + 0.99],
      [0.55, 38.45, tile + 0.97], [3.4, 43.42, F + 0.97], [-9.2, 40.95, F + 0.78]]) {
      this.prop('cardboard', x, z, 0.06, { y, mount: true });
    }
    this.prop('utilityBox', 9.59, 40.58, -Math.PI / 2, { y: 0.85, mount: true });
    this.box('metalDark', 9.823, 1.41, 40.58, 0.058, 1, 0.42, detail); // mounting plate
    this.prop('trashbag', -13.48, 43.4, 1.8, { y: tile, mount: true });
    this.prop('wetSign', 2.76, 37.55, -0.25, { y: tile, mount: true });
    // One atlas for the two floors' room plates and framed rail diagrams.
    const atlas = document.createElement('canvas');
    atlas.width = 1024; atlas.height = 896;
    const ctx = atlas.getContext('2d');
    ctx.fillStyle = '#23333a'; ctx.fillRect(0, 0, 1024, 896);
    ctx.textBaseline = 'middle';
    ['DISPATCH', 'RECORDS', 'CHECK-IN', 'SHIPPING', 'OPERATIONS', 'BRIEFING', 'CONTROL', 'STAIRS'].forEach((name, i) => {
      const u = (i % 2) * 512, v = Math.floor(i / 2) * 112;
      ctx.fillStyle = i < 4 ? '#efa64f' : '#83c4c7'; ctx.fillRect(u + 8, v + 8, 100, 96);
      ctx.font = 'bold 62px sans-serif';
      ctx.fillStyle = '#202830'; ctx.fillText((i < 4 ? '0' : '1') + (i % 4 + 1), u + 15, v + 58);
      ctx.fillStyle = '#f6eedb'; ctx.fillText(name, u + 130, v + 53, 356);
      ctx.fillStyle = i < 4 ? '#efa64f' : '#83c4c7';
      ctx.fillRect(u + 130, v + 88, 350, 2);
      ageSign(ctx,u,v,512,112,605+i);
    });
    ctx.fillStyle = '#dad4b7'; ctx.fillRect(6, 454, 1012, 436);
    // The dispatcher diagram shares its paper and frame with the upstairs
    // copy. Keep the clean type under the folds, grease pencil and tape.
    ctx.fillStyle = '#27393a'; ctx.fillRect(24,470,976,57);
    ctx.fillStyle = '#e9dfbd'; ctx.font = 'bold 34px sans-serif';
    ctx.fillText('NORTH YARD   /   TRACK DIAGRAM', 40, 501);
    ctx.font = 'bold 18px monospace';
    ctx.fillText('NY–14    REV  06', 800, 501);
    for (let i=0;i<26;i++) {
      ctx.fillStyle = i%5 ? '#41361c15' : '#41361c26';
      ctx.fillRect(30+38*i,540,1,273);
    }
    for (const [i,name] of ['ARRIVAL','SERVICE','TRANSFER','DISPATCH','SIDING'].entries()) {
      const y=573+51*i;
      ctx.font='bold 18px monospace';
      ctx.fillStyle = i === 2 ? '#a53820' : '#354449';
      ctx.fillText(name,30,y,100); ctx.fillRect(132,y-3,836,6);
      ctx.strokeStyle=ctx.fillStyle; ctx.lineWidth=4;
      for(const [j,start] of [164,422,766].entries()) {
        const left = start + 31*i;
        ctx.fillRect(left-7,y-8,15,16);
        ctx.fillText(String((j+1)*100+i+1),left-43,y-18);
        if (i === 4 || i === j) continue;
        ctx.beginPath(); ctx.moveTo(left,y); ctx.lineTo(left+66,y+51); ctx.stroke();
      }
    }
    ctx.fillStyle='#534638'; ctx.fillRect(29,817,955,2);
    ctx.font='bold 16px monospace';
    ctx.fillText('TRACK OFFICE    •    SHEET 1 / 2        NOT TO SCALE',38,852);
    ctx.strokeStyle='#873827'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.ellipse(467,666,59,44,-0.24,0,2*Math.PI); ctx.stroke();
    ctx.save(); ctx.translate(786,744); ctx.rotate(-0.12);
    ctx.fillStyle='#bdae6d'; ctx.fillRect(4,5,155,113);
    ctx.fillStyle='#e7d382'; ctx.fillRect(0,0,155,113);
    ctx.fillStyle='#f2eac0ad'; ctx.fillRect(38,-12,74,22);
    ctx.fillStyle='#372f24'; ctx.font='italic 22px serif';
    ctx.fillText('Check 203',14,34); ctx.fillText('before 06:10',14,63);
    ctx.fillText('– N.C.',67,91); ctx.restore();
    for(const x of [354,671]) {
      ctx.fillStyle='#241b1430'; ctx.fillRect(x,454,3,436);
      ctx.fillStyle='#ffffe453'; ctx.fillRect(x+3,454,2,436);
    }
    ageSign(ctx,6,454,1012,436,345,'paper');
    const signs = new THREE.CanvasTexture(atlas);
    signs.colorSpace = THREE.SRGBColorSpace;
    signs.anisotropy = 4;
    const plate = new THREE.MeshStandardMaterial({ map: signs, roughness: 0.66, emissiveMap: signs, emissive: 0x515151 });
    plate.name = 'officeSigns';
    const plaque = (id, x, z, base, yaw) => {
      const plan = id === -1, w = plan ? 2.55 : 1.52, h = plan ? 1.1 : 0.33;
      const u = plan ? 0 : (id % 2) * 512, v = plan ? 448 : Math.floor(id / 2) * 112;
      const y = base + (plan ? 1.72 : 2.68), normal = V(Math.sin(yaw), 0, Math.cos(yaw));
      const p = V(x, y, z).addScaledVector(normal, 0.094);
      this.box('metalDark', p.x, p.y, p.z, w + 0.055, h + 0.055, 0.038, { ...detail, rot: yaw });
      const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (u + 3 + uv.getX(i) * (plan ? 1018 : 506)) / atlas.width,
        1 - (v + 3 + (1 - uv.getY(i)) * (plan ? 442 : 106)) / atlas.height);
      g.rotateY(yaw); p.addScaledVector(normal, 0.022); g.translate(p.x, p.y, p.z);
      this.mesh(plate, g, { cast: false });
    };
    for (const base of [0, F]) {
      const i = base ? 4 : 0;
      for (const [room, z] of [[i, 35.25], [i + 1, 41.15]]) {
        plaque(room, -4, z, base, Math.PI / 2);
        plaque(room + 2, -4, z, base, -Math.PI / 2);
      }
      plaque(i + 1, base ? -7.35 : -8.65, 38, base, Math.PI);
      plaque(i + 2, -1.55, 38, base, 0);
    }
    plaque(-1, 1.25, 38, 0, Math.PI);
    plaque(-1, -9.9, 38, F, 0);

    // Cool ceiling fluorescents. The fitting by shipping flickers.
    for (const [x, z] of [[-10, 35], [-10, 41], [-1, 35], [-1, 41], [4, 41]]) this.fluoroLamp(x, z, 0, F - 0.285);
    for (const [x, z] of [[-9, 35], [-6.3, 41.9], [2, 35], [2, 41], [5.1, 37.8]]) this.fluoroLamp(x, z, Math.PI / 2, 2 * F - 0.045);
    this.interiorLight(-1, F - 0.8, 41, 0xdbe8ff, 18, 15, true);
    // Upper floor: cool fluorescent wash in the east rooms, a warm work lamp hanging in the west room (warm/cool
    // split leads the eye down the corridor), plus the sun pouring through the south windows (shafts below).
    this.interiorLight(1.5, 2 * F - 0.55, 35.6, 0xdbe8ff, 28, 15);
    this.prop('hangLamp', -9.5, 40.95, 0.4, { y: 2 * F - 1.35, mount: true });
    this.interiorLight(-9.5, 2 * F - 1.55, 40.95, 0xffad62, 16, 10);
    // Emissive exit signs over the doorways (practicals that read in bloom, no light cost).
    for (const [x, y, z, ry, wt] of [[-2.4, 2.57, z0, Math.PI, t], [-9.5, 2.62, z1, 0, t], [x0, 2.62, 35.5, Math.PI / 2, t], [x1, 2.62, 42, Math.PI / 2, t]]) this.exitSign(x, y, z, ry, wt);
    // Sun shafts through the south (sun-side) windows of both floors, short so they stop at the floor.
    for (const x of [6, -2]) this.shaftOpenings.push({ center: V(x, 1.65, z1), w: 1.4, h: 1.1, normal: V(0, 0, -1), length: 5.6 });
    for (const x of [6, -2, -9]) this.shaftOpenings.push({ center: V(x, F + 1.65, z1), w: 1.4, h: 1.1, normal: V(0, 0, -1), length: 5.6 });
    // Exterior: AC units on the roof and wall, lamps over doors, downpipes, leak streaks.
    this.prop('aircon', -9, z1 - 2.5, 0.0, { y: 2 * F + 0.3 }); this.prop('aircon', -5.4, z1 - 2.5, 0.0, { y: 2 * F + 0.3 });
    this.prop('aircon2', 3.5, z1 - 2.2, Math.PI, { y: 2 * F + 0.3 });
    this.prop('aircon', -4.5, z1 + 0.42, 0, { y: F + 1.0, mount: true });
    for (const x of [-4.77, -4.23]) {
      this.box('steel', x, F + 1.04, z1 + 0.17, 0.075, 0.42, 0.045, detail);
      this.box('steel', x, F + 0.975, z1 + 0.37, 0.095, 0.055, 0.4, detail);
    }
    this.cyl('steel', V(-11, 2 * F + 0.3, 40), V(-11, 2 * F + 1.6, 40), 0.18, 12);
    this.prop('wallLamp', -3.6, z0 - 0.17, Math.PI, { y: 2.05, mount: true });
    this.prop('wallLamp', 5.7, z0 - 0.17, Math.PI, { y: 2.6, mount: true });
    for (const [x, z] of [[x0 - 0.25, z0 - 0.25], [x1 + 0.25, z0 - 0.25], [x0 - 0.25, z1 + 0.25], [x1 + 0.25, z1 + 0.25]]) this.cyl('metalDark', V(x, 0.1, z), V(x, 2 * F + 1.2, z), 0.06, 8);
    // Limit the streaks to the brick between the floor band and the upstairs sills.
    for (const at of [3, 7, 15.5]) this.decal('leakDecal', V(x0 + at, F + 0.48, z0 - 0.156), V(0, 0, -1), 1.5, 0.66);
    for (const at of [4, 12]) this.decal('leakDecal', V(x1 - at, F + 0.48, z1 + 0.156), V(0, 0, 1), 1.6, 0.66);
    this.patrolPoints.push(V(-9, 0, 36), V(4.1, 0, 38), V(-8, F, 40), V(3, F, 35), V(-12, 0, 30), V(8, 0, 30),
      V(-10, 0, 41.5), V(0, 0, 41.5), V(9.2, 0, 42.5), V(-9, F, 36.65), V(-1.55, F, 41.5), V(8, F, 42.5), V(-11.5, 0, 35.5));
  }

  buildContainerYard() {
    const cols = ['containerRed', 'containerBlue', 'containerGreen', 'containerTan', 'containerWhite'];
    const pick = (i) => cols[i % cols.length];
    const layout = [
      // [x, z, rot, stacked?, open?]
      [26, -18, Math.PI / 2, true, false], [26, -10, Math.PI / 2, false, true], [26, 10, Math.PI / 2, true, false], [26, 18, Math.PI / 2, false, false],
      [33, -15, 0, false, false], [33, 15, 0, true, false], [34.5, -1, Math.PI / 2, false, true],
      [41, -20, Math.PI / 2, true, false], [41, -8, Math.PI / 2, false, false], [41, 8, Math.PI / 2, false, true], [41, 20, Math.PI / 2, true, false],
      [48, -14, 0, false, false], [48, 0, Math.PI / 2, true, false], [48, 14, 0, false, false],
      [51, -24, Math.PI / 2, true, false], [51, 24, Math.PI / 2, false, false],
      [35, 28, 0.12, false, false], [30, -28, -0.1, true, false],
    ];
    this.freightDoors = [];
    const place = (x,z,yaw,color,y,open) => {
      this.container(x,z,yaw,color,y,open);
      if (!open) this.freightDoors.push([x,y,z,yaw]);
    };
    layout.forEach(([x, z, r, stacked, open], i) => {
      place(x, z, r, pick(i), 0, open);
      if (stacked) place(x + (rnd() - 0.5) * 0.2, z + (rnd() - 0.5) * 0.2, r + (rnd() - 0.5) * 0.04, pick(i + 2), 2.6, false);
    });
    // Yard dressing: pallets, tyres, barrels, lamp posts.
    this.pallets(29.5, 6.0, 0.2, 3); this.pallets(44.5, -3.5, 1.2, 6); this.pallets(37.5, 21.5, 0.4, 2);
    this.tyres(30.4, -4.5, 4); this.tyres(31.1, -5.1, 2); this.tyres(52.5, 6.5, 5); this.tyres(44.2, 25.2, 3);
    // The south exit from the east team bay turns around this stack.
    this.navGeos.push(new THREE.BoxGeometry(0.6, 0.8, 0.6).translate(52.5, 0.4, 6.5));
    this.prop('wheelRim', 31.0, -3.6, 0.3, { rx: Math.PI / 2, nav: false, collide: false });
    this.lampPost(37.8, -26.5, Math.PI); this.lampPost(55.6, 2.5, -Math.PI / 2);
    this.radioMast(52.5, -52.5, 30);
    this.patrolPoints.push(V(30, 0, 0), V(37, 0, -8), V(37, 0, 10), V(45, 0, -2), V(52, 0, 8), V(44, 0, -18), V(30, 0, 24));
  }

  /**
   * Landmark: tapering steel lattice radio mast with a red aviation beacon (reads as a silhouette against the
   * storm sky from both spawns and the courtyard; orientation anchor for the NE). Steel batch + one emissive.
   */
  radioMast(x, z, H) {
    const legs = (y) => { const r = 1.1 - 0.85 * (y / H); return [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => V(x + a, y, z + b)); };
    const seg = 2.5;
    for (let y = 0; y < H - 0.01; y += seg) {
      const lo = legs(y), hi = legs(Math.min(H, y + seg));
      for (let k = 0; k < 4; k++) {
        this.cyl('steel', lo[k], hi[k], 0.06, 6);
        const k2 = (k + 1) % 4;
        this.cyl('steel', hi[k], hi[k2], 0.025, 4);
        this.cyl('steel', (y / seg) % 2 ? lo[k] : lo[k2], (y / seg) % 2 ? hi[k2] : hi[k], 0.02, 4);
      }
    }
    // Antenna whip, dish and beacon.
    this.cyl('steel', V(x, H, z), V(x, H + 4, z), 0.05, 6);
    this.cyl('metalDark', V(x + 0.4, H - 4, z + 0.4), V(x + 0.75, H - 4, z + 0.75), 0.55, 14);
    if (!this.mats.mats.beacon) {
      const m = new THREE.MeshStandardMaterial({ color: 0x100000, emissive: 0xff2a14, emissiveIntensity: 14, roughness: 0.4 });
      m.name = 'beacon'; m.userData.noUnify = true; this.mats.mats.beacon = m;
    }
    for (const y of [H + 0.15, H * 0.55]) {
      const g = new THREE.SphereGeometry(0.16, 10, 6); g.translate(x, y, z + (y < H ? 0.7 : 0));
      this.mesh(this.mats.mats.beacon, g, { cast: false });
    }
    this.box('concrete', x, 0.2, z, 3.0, 0.4, 3.0, { uv: 1.5, map: true });
    this.game.physics.addStaticBox(V(x, H / 2, z), V(0.9, H / 2, 0.9), null, { surface: 'metal' });
    this.blob(x, z, 3.6, 3.6, 0, 0.012, 0.6);
  }

  buildRuins() {
    const house = (cx, cz, w, d, broken) => {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, H = 3.2, t = 0.35;
      const wo = { trim: 'concrete', glass: 'none', frame: 'woodDark', doorFrame: 'woodDark' };
      this.wall('plaster', x0, z0, x1, z0, 0, H, t, [{ at: w * 0.3, w: 1.45, y0: 0.9, y1: 2.45 }, { at: w * 0.7, w: 1.2, y0: 0, y1: 2.3 }], { ...wo, glass: 'broken' });
      this.wall('plaster', x1, z1, x0, z1, 0, H, t, [{ at: w * 0.5, w: 1.45, y0: 0.9, y1: 2.45 }], wo);
      // Butt the side walls against the north and south courses. Keep
      // the original collision at the corners and along the broken edges.
      const cap = { map: false, nav: false, collide: false };
      const door = { at: d / 2, w: 1.2, y0: 0, y1: 2.3 };
      this.wall('plaster', x0, z1, x0, z0, 0, H, t, [door], { ...wo, render: false });
      this.wall('plaster', x0, z1 - t / 2, x0, z0 + t / 2, 0, H, t, [{ ...door, at: (d - t) / 2 }], cap);
      // East wall partly collapsed: stepped, ragged top.
      this.box('plaster', x1, 0.6, cz - d * 0.3, t, 1.2, d * 0.4);
      this.box('plaster', x1, 1.0, cz - d * 0.45, t, 0.8, d * 0.12, { map: false, nav: false, render: false });
      this.box('plaster', x1, 1.3, cz - d * 0.45, t, 0.2, d * 0.12, cap);
      this.box('plaster', x1, H / 2, cz + d * 0.3, t, H, d * 0.4, { render: false });
      this.box('plaster', x1, H / 2, cz + d * 0.3 - t / 4, t, H, d * 0.4 - t / 2, cap);
      this.box('plaster', x1, H - 0.4, cz + d * 0.05, t, 0.8, d * 0.12, { map: false, render: false });
      this.box('plaster', x1, H - 0.4, cz + d * 0.045, t, 0.8, d * 0.11, cap);
      // Exposed brick where plaster spalled.
      this.box('brick', x1 + 0.02, 1.4, cz + d * 0.3, t, 0.8, d * 0.25, { map: false, nav: false, collide: false });
      // Rubble sits in the lee of the two east wall fragments. Keep the cross aisle
      // between the doorways, and both sill approaches, clear of solid debris.
      for (let i = 0; i < 9; i++) {
        const s = rand(0.28, 0.68);
        const rx = (i % 3 === 0 ? x1 + 0.86 : x1 - 0.83) + rand(-0.12, 0.12);
        const rz = cz + (i % 2 ? 1 : -1) * (1.35 + (i % 3) * 0.44 + rand(-0.14, 0.14));
        this.box(i % 2 ? 'brick' : 'concreteDirty', rx, s * 0.3, rz, s * 1.4, s * 0.6, s, { rot: rand(0, 3), map: false, uv: 1 });
      }
      // Small debris (visual only).
      for (let i = 0; i < 18; i++) {
        const s = rand(0.08, 0.22);
        this.box(i % 3 ? 'brick' : 'plaster', cx + rand(-w / 2 - 1, w / 2 + 2), s * 0.35, cz + rand(-d / 2 - 1, d / 2 + 1), s * 1.6, s * 0.7, s, { rot: rand(0, 3), map: false, uv: 0.5, collide: false, nav: false });
      }
      this.box('woodDark', cx, 0.03, cz, w - 0.3, 0.06, d - 0.3, { collide: false, map: false, uv: 2 });
      if (!broken) {
        this.box('woodDark', cx - w / 4, H + 0.1, cz, w / 2 + 0.4, 0.2, d + 0.4, { nav: false, map: false });
        for (let x = x0 + 0.5; x < cx; x += 1.1) this.box('woodDark', x, H + 0.3, cz, 0.15, 0.2, d + 0.6, { nav: false, map: false, collide: false });
        // Broken rafters hanging into the open half.
        for (let k = 0; k < 3; k++) {
          const zz = cz - d / 3 + k * d / 3;
          this.beam('woodDark', V(cx + 0.1, H + 0.2, zz), V(cx + w / 2 - rand(0.6, 1.5), rand(0.4, 1.6), zz + rand(-0.4, 0.4)), 0.14, 0.18);
        }
      } else {
        for (let k = 0; k < 2; k++) this.beam('woodDark', V(x0 + 0.1, 1.5, cz - 1.9 + k * 3.8), V(x0 + 1.15, 0.1, cz - 2.8 + k * 5.6), 0.14, 0.18);
      }
    };
    house(-42.4, -16, 9, 7, false);
    house(-42, 18, 8, 7, true);
    house(-38, 34, 7, 6, false);
    // Low vaultable walls.
    this.box('brick', -34, 0.55, 0, 0.4, 1.1, 8, { uv: 2 });
    this.box('concreteWall', -30, 0.55, -24, 7, 1.1, 0.4);
    this.box('concreteWall', -38, 0.55, 26, 0.4, 1.1, 5);
    // Guard tower (platform 4.2 m) at (-48, -40).
    const tx = -48, tz = -40, ty = 4.2;
    for (const dz of [-1.6, 1.6]) for (const dx of [-1.6, 1.6]) {
      this.box('woodDark', tx + dx, ty / 2, tz + dz, 0.3, ty, 0.3, { map: false, render: false });
      this.box('woodDark', tx + dx, (ty - 0.2) / 2, tz + dz, 0.3, ty - 0.2, 0.3, { map: false, nav: false, collide: false });
    }
    for (const s of [-1, 1]) {
      this.beam('woodDark', V(tx - 1.6, 0.4, tz + s * 1.6), V(tx + 1.6, ty - 0.4, tz + s * 1.6), 0.1, 0.14);
      this.beam('woodDark', V(tx + s * 1.6, 0.4, tz - 1.6), V(tx + s * 1.6, ty - 0.4, tz + 1.6), 0.1, 0.14);
    }
    this.buildTowerTop(tx, tz, ty);
    this.stairs('woodDark', tx, tz + 1.9 + 6.2, Math.PI, 1.8, ty, 6.2, 0, { open: true, tread: 'wood', rail: true });
    this.prop('wallLamp', tx, tz - 1.7, Math.PI, { y: ty + 2.0, mount: true });
    // Dressing.
    this.tyres(-35.5, -11.5, 3); this.pallets(-47.5, 9.0, 0.6, 2); this.pallets(-36.2, 22.4, 1.1, 1);
    this.prop('car', -32.2, -31.5, 0.35);
    this.prop('trashbag', -40.2, -9.6, 0.4, { nav: false }); this.prop('trashbag', -40.8, -9.2, 2.4, { nav: false });
    this.prop('stove', -45.2, 26.6, 0);
    this.patrolPoints.push(V(-44, 0, -16), V(-42, 0, 18), V(-38, 0, 34), V(-48, ty, -40), V(-30, 0, -10), V(-50, 0, 10));
  }

  /**
   * Guard-tower platform: weathered plank deck on joists; a parapet of sandbags on the deck, rusty corrugated
   * sheets nailed outside the posts (overlapping, a little bent, one torn short), timber rails and braces; a
   * pitched rusty sheet roof on rafters. Collision is one clean box per side (same as before: 1.05 m).
   */
  buildTowerTop(tx, tz, ty) {
    const nc = { map: false, nav: false, collide: false, uv: 1 };
    this.box('planks', tx, ty - 0.1, tz, 3.8, 0.2, 3.8, { uv: 1.8, map: true });
    for (const dz of [-1.4, -0.5, 0.5, 1.4]) this.box('woodDark', tx, ty - 0.29, tz + dz, 3.7, 0.18, 0.1, nc);   // joists
    for (const s of [-1, 1]) this.box('woodDark', tx + s * 1.94, ty - 0.12, tz, 0.08, 0.24, 3.9, nc);         // rim boards
    // Corner + mid posts carrying the roof.
    const posts = [[-1.85, -1.85], [1.85, -1.85], [-1.85, 1.85], [1.85, 1.85]];
    for (const [dx, dz] of posts) { const ph = dz > 0 ? 2.87 : 2.6; this.box('woodDark', tx + dx, ty + ph / 2, tz + dz, 0.13, ph, 0.13, { map: false, nav: false, uv: 1 }); }
    for (const [dx, dz] of [[0, -1.85], [-1.85, 0], [1.85, 0]]) this.box('woodDark', tx + dx, ty + 0.55, tz + dz, 0.1, 1.1, 0.1, nc);
    const sides = [
      { n: V(0, 0, -1), rot: 0, len: 3.7, bagLen: 3.5, bagOff: 0 },
      { n: V(-1, 0, 0), rot: Math.PI / 2, len: 3.7, bagLen: 2.9, bagOff: 0.3 },
      { n: V(1, 0, 0), rot: Math.PI / 2, len: 3.7, bagLen: 2.9, bagOff: 0.3 },
    ];
    sides.forEach((sd, si) => {
      const along = V(Math.cos(sd.rot), 0, -Math.sin(sd.rot));
      const edge = V(tx, 0, tz).addScaledVector(sd.n, 1.85);
      // Collision: one clean parapet slab per side.
      this.game.physics.addStaticBox(V(edge.x, ty + 0.53, edge.z), V(1.9, 0.53, 0.08), new THREE.Quaternion().setFromAxisAngle(UP, sd.rot), { surface: 'wood' });
      // Sandbag course on the deck (inside the posts).
      const bz = V(tx, 0, tz + sd.bagOff).addScaledVector(sd.n, 1.58);
      this.sandbags(bz.x, bz.z, sd.rot, sd.bagLen, 2, { y: ty, single: true, collide: false, blob: false, map: false });
      // Corrugated sheets outside the posts: two overlapping panels, leaning a touch, the second torn short.
      const out = edge.clone().addScaledVector(sd.n, 0.1);
      for (let k = 0; k < 2; k++) {
        const off = (k - 0.5) * 1.75 + rand(-0.06, 0.06);
        const hh = k === 1 && si === 0 ? 0.92 : 1.18;
        const p = out.clone().addScaledVector(along, off).addScaledVector(sd.n, k * 0.025).add(V(0, ty - 0.22 + hh / 2, 0));
        this.sheet('rustSheet', p, 2.0, hh, 0.02, sd.rot, rand(-0.03, 0.03) * (sd.n.z !== 0 ? 1 : 0), rand(-0.015, 0.015), 1.1);
      }
      // Timber rails on the posts (top + mid) and a diagonal brace.
      const rIn = edge.clone().addScaledVector(sd.n, -0.02);
      this.box('woodDark', rIn.x, ty + 1.02, rIn.z, sd.len - 0.13, 0.1, 0.07, { ...nc, rot: sd.rot });
      this.box('woodDark', rIn.x, ty + 0.62, rIn.z, sd.len - 0.13, 0.07, 0.05, { ...nc, rot: sd.rot });
      const a = rIn.clone().addScaledVector(along, -1.75).add(V(0, ty + 0.05, 0)), b = rIn.clone().addScaledVector(along, -0.1).add(V(0, ty + 0.98, 0));
      this.beam('woodDark', a.addScaledVector(sd.n, -0.06), b.addScaledVector(sd.n, -0.06), 0.06, 0.09);
    });
    // Open (stair) side: rails and a marked gap at the landing.
    for (const s of [-1, 1]) this.box('woodDark', tx + s * 1.4, ty + 1.02, tz + 1.86, 0.9, 0.1, 0.07, nc);
    this.decalA('tape', V(tx, ty, tz + 1.64), UP, 1.8, 0.18);
    // Roof: rafters + a pitched rusty sheet roof (falls to the north), with drip edge.
    for (const dx of [-1.85, 0, 1.85]) this.beam('woodDark', V(tx + dx, ty + 2.967, tz + 2.15), V(tx + dx, ty + 2.493, tz - 2.15), 0.09, 0.14);
    const roof = this.sheet('rustSheet', V(tx, ty + 2.82, tz), 4.6, 4.7, 0.03, 0, Math.PI / 2 - 0.11, 0, 1.4);
    this.rainShelter(roof);
    this.box('woodDark', tx, ty + 2.52, tz - 2.33, 4.64, 0.12, 0.05, nc);
    // Dressing on the deck: ammo cans, a jerrycan, stencil on the north sheet, hazard sign on the stair post.
    this.prop('ammo', tx - 1.1, tz - 1.05, 0.3, { y: ty, nav: false, collide: false, blob: false });
    this.prop('ammo', tx - 0.75, tz - 1.1, 0.1, { y: ty, nav: false, collide: false, blob: false });
    this.prop('jerrycan', tx + 1.15, tz - 1.0, 1.9, { y: ty, nav: false, collide: false, blob: false });
    this.decalA('st07', V(tx + 0.4, ty + 0.5, tz - 1.85 - 0.16), V(0, 0, -1), 0.9, 0.4, 0, { lift: 0.03 });
    this.decalA('sign1', V(tx - 1.85 + 0.0, ty + 1.45, tz + 1.85 + 0.08), V(0, 0, 1), 0.34, 0.34, 0, { lift: 0.02 });
  }

  buildCourtyard() {
    this.container(-4, -12, 0.08, 'containerBlue', 0, false);
    this.container(-4.2, -12.1, 0.1, 'containerTan', 2.6, false);
    this.container(6, 16, -0.25, 'containerGreen', 0, true);
    this.sandbags(-12, 14, 0.3, 4.5);
    this.sandbags(10.9, -6.6, -0.2, 4.2);
    this.sandbags(-14, -20, 1.2, 3.6);
    this.sandbags(16, 22, 0.9, 3.6);
    this.sandbags(-20, 8, Math.PI / 2, 3);
    this.sandbags(20, -2, Math.PI / 2, 3);
    // Concrete planters / low walls.
    this.box('concrete', 0, 0.45, -22, 10, 0.9, 0.6);
    this.box('concrete', -9, 0.45, 27, 0.6, 0.9, 4, { render: false });
    this.box('concrete', -9, 0.465, 27, 0.6, 0.87, 4, { collide: false, nav: false, map: false });
    this.box('concrete', 14, 0.45, 28, 6, 0.9, 0.6);
    // Pump house at (15, -16).
    const px = 15, pz = -16;
    const pdo = { doorFrame: 'metalDark', trim: 'concrete', glass: 'broken', frame: 'metalDark' };
    this.wall('concreteWall', px - 3, pz - 2.5, px + 3, pz - 2.5, 0, 3, 0.3);
    this.wall('concreteWall', px + 3, pz + 2.5, px - 3, pz + 2.5, 0, 3, 0.3, [{ at: 4, w: 1.4, y0: 0, y1: 2.3 }], pdo);
    this.wall('concreteWall', px - 3, pz + 2.5, px - 3, pz - 2.5, 0, 3, 0.3, [{ at: 2.5, w: 1.4, y0: 0.92, y1: 2.45 }], pdo);
    this.wall('concreteWall', px + 3, pz - 2.5, px + 3, pz + 2.5, 0, 3, 0.3, [{ at: 2.5, w: 1.2, y0: 0, y1: 2.3 }], pdo);
    this.box('corrugated', px, 3.1, pz, 6.6, 0.15, 5.6, { nav: false, map: false });
    this.prop('pipes', px - 1.5, pz - 2.2, 0, { y: 0.0, mount: true });
    this.prop('wallLamp', px + 1, pz + 2.67, 0, { y: 2.55, mount: true });
    this.prop('utilityBox2', px + 3.4, pz - 1.0, -Math.PI / 2);
    // Loading dock.
    // (Moved 4 m east: at x = 9 it sat in front of the warehouse's second door, leaving a 0.85 m trench.)
    this.box('concrete', 13, 0.6, -24.5, 6, 1.2, 3);
    this.box('metalDark', 13, 1.18, -23.0, 5.94, 0.06, 0.08, { map: false, nav: false, collide: false });
    for (const xx of [10.8, 15.2]) this.box('black', xx, 0.75, -22.95, 0.5, 0.45, 0.12, { map: false, nav: false, collide: false });
    this.stairs('concrete', 17.8, -24.5, -Math.PI / 2, 3, 1.2, 1.8);
    this.groundDecal('tape', 18.05, -24.5, 2.9, 0.18, Math.PI / 2);
    this.decalA('tape', V(15.75, 1.2, -24.5), UP, 2.9, 0.18, Math.PI / 2);
    // Street lights along the road + utility boxes, manholes, bins.
    for (const x of [-42, -18, 6, 30]) this.lampPost(x, -1.4, 0);
    for (const x of [-30, -6, 18]) this.lampPost(x, 9.4, Math.PI);
    this.prop('streetlamp', -12, 23.4, 0); this.prop('streetlamp', 6, 23.4, 0);
    this.prop('manhole', -10, 4.6, 0.3, { nav: false, collide: false, blob: false, dy: -0.012 });
    this.prop('manhole', 14, 3.2, 1.0, { nav: false, collide: false, blob: false, dy: -0.012 });
    this.prop('utilityBox', -21.2, -0.9, 0); this.prop('utilityBox2', 21.5, 9.6, Math.PI);
    this.prop('trashCan', 9.6, 29.0, 0.1); this.prop('trashCan', -15.8, 29.4, -0.1);
    this.prop('car', 17.6, 31.0, 1.4);
    this.pallets(-1.5, -24.4, 0.3, 2); this.pallets(12.6, -22.0, 1.3, 3);
    this.tyres(-17.6, 2.0, 3);
    // The west court now feeds the road from the south. Steer arriving
    // crowds around the three-tyre stack on this diagonal.
    this.navGeos.push(new THREE.BoxGeometry(0.6, 0.48, 0.6).translate(-17.6, 0.24, 2));
    this.prop('trashbag', 11.1, 29.6, 0.2, { nav: false }); this.prop('trashbag', 10.6, 30.2, 2.1, { nav: false });
    // Chain-link fence separating the courtyard from the container yard (gaps at the road + north).
    this.fence(V(22.5, 0, 11.5), V(22.5, 0, 30));
    this.fence(V(22.5, 0, -30), V(22.5, 0, -12));
    this.patrolPoints.push(V(0, 0, 0), V(-10, 0, -6), V(10, 0, 8), V(-5, 0, 21.5), V(14, 0, -6), V(0, 0, 14), V(-16, 0, -12), V(15, 0, -16), V(13, 1.2, -24.5));
  }

  /** Distant skyline beyond the perimeter: industrial silhouettes that the haze swallows. */
  buildBackdrop() {
    const o = { collide: false, nav: false, map: false };
    const bld = (x, z, w, h, d, mat = 'concreteWall', rot = 0) => {
      // Facade scans (ambientCG, 13 m per tile) carry real window grids; plain sets get punched dark openings.
      const facade = mat.startsWith('facade');
      this.box(mat, x, h / 2, z, w, h, d, { ...o, rot, uv: facade ? 13 : 4 });
      this.box('metalDark', x, h + 0.25, z, w + 0.3, 0.5, d + 0.3, { ...o, rot, uv: 4 });
      if (facade) return;
      // Window bands on the face toward the depot (dark openings; some lit later by fires).
      const c = Math.cos(rot), sn = Math.sin(rot);
      const toC = V(-x, 0, -z).normalize();
      const faces = [[V(c, 0, -sn), w, d], [V(sn, 0, c), d, w]];
      for (const [ax, along, depth] of faces) {
        const n = V(ax.z, 0, -ax.x); // face normal candidate
        const sgn = Math.sign(n.dot(toC)) || 1;
        const fc = V(x, 0, z).addScaledVector(n, sgn * (depth / 2 + 0.06));
        const nx = Math.floor((along - 4) / 4), ny = Math.floor((h - 3) / 4);
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
          if (rnd() < 0.15) continue;
          const p = fc.clone().addScaledVector(ax, -along / 2 + 3 + i * 4);
          this.box('black', p.x, 2.5 + j * 4, p.z, 1.8, 1.5, 0.12, { ...o, rot: Math.atan2(-ax.z, ax.x) });
        }
      }
    };
    // North: factory block with saw-tooth roofs & chimneys.
    bld(-30, -95, 40, 14, 22, 'brick'); bld(15, -105, 30, 20, 26, 'facadeB'); bld(48, -92, 20, 10, 18, 'corrugated');
    for (let i = 0; i < 6; i++) this.beam('corrugated', V(-48 + i * 6.5, 14, -95 + 11), V(-48 + i * 6.5 + 3.2, 17, -95 + 11), 6.5, 0.2, { uv: 4 });
    this.cyl('brick', V(-8, 0, -112), V(-8, 46, -112), 2.4, 16, { r2: 1.7, uv: 3 });
    this.cyl('concrete', V(30, 0, -125), V(30, 38, -125), 2.8, 16, { r2: 2.0, uv: 3 });
    // East: silos + crane.
    for (const [x, z] of [[95, -20], [101, -12], [95, -4]]) { this.cyl('steel', V(x, 0, z), V(x, 22, z), 3.6, 18, { uv: 4 }); this.cyl('steel', V(x, 22, z), V(x, 24.5, z), 0.4, 18, { r2: 3.6, uv: 4 }); }
    bld(110, 20, 24, 16, 40, 'corrugated', 0.1);
    const cx = 86, cz = 40;
    for (const s of [-1, 1]) this.beam('rackBeam', V(cx + s * 5, 0, cz), V(cx + s * 5, 30, cz), 0.8, 0.8, { uv: 2 });
    this.beam('rackBeam', V(cx - 12, 30, cz), V(cx + 30, 30, cz), 1.2, 1.4, { uv: 2 });
    this.beam('rackBeam', V(cx - 12, 33, cz), V(cx + 30, 31, cz), 0.3, 0.3, { uv: 2 });
    // South: apartment blocks (shelled) + water tower.
    bld(-20, 100, 26, 22, 14, 'facadeA', -0.05); bld(18, 108, 22, 30, 16, 'facadeB', 0.08); bld(-60, 92, 18, 12, 14, 'facadeA');
    const wt = V(55, 0, 95);
    for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) this.beam('steel', wt.clone().add(V(dx * 1.3, 0, dz * 1.3)), wt.clone().add(V(dx, 18, dz)), 0.4, 0.4);
    this.cyl('steel', wt.clone().add(V(0, 18, 0)), wt.clone().add(V(0, 25, 0)), 5.5, 20, { uv: 3 });
    this.cyl('steel', wt.clone().add(V(0, 25, 0)), wt.clone().add(V(0, 27.5, 0)), 0.5, 20, { r2: 5.5, uv: 3 });
    // West: low sheds + tree line silhouettes (dark boxes read as hedges in haze).
    bld(-100, -30, 18, 7, 30, 'corrugated', 0.2); bld(-96, 25, 14, 9, 20, 'facadeA', -0.15);
    // Outside power line marching along the north and east.
    const pts = []; for (let x = -120; x <= 120; x += 30) pts.push(V(x, 0, -72));
    this.powerLine(pts, 10, { noCollide: true, transformers: false });
    const pts2 = []; for (let z = -110; z <= 110; z += 30) pts2.push(V(72, 0, z));
    this.powerLine(pts2, 10, { noCollide: true, transformers: false });
    // Earth berms hiding the ground seam beyond the walls.
    for (const [x, z, w, d] of [[0, -66, 140, 6], [0, 66, 140, 6], [-66, 0, 6, 126], [66, 0, 6, 126]]) this.box('ground', x, 0.2, z, w, 0.8, d, { ...o, uv: 4 });
  }

  /**
   * Precast concrete T-wall blast barrier (1.5 m slab, 3.4 m tall, foot) along z at x, from za to zb, skipping
   * `skip` ranges. Slabs abut (no LOS slits); alternate slabs lean/offset a hair so the line reads as placed.
   */
  tWalls(x, za, zb, skip = [], face = 1) {
    const W = 1.5, H = 3.4;
    for (let z = za; z + W <= zb + 0.01; z += W) {
      const zc = z + W / 2;
      if (skip.some(([a, b]) => zc >= a && zc <= b)) continue;
      const k = Math.round(z / W) % 2, dx = k ? 0.03 : -0.02;
      this.spawnPanels.push([x + dx - face * 0.15, zc, -face]);
      this.box(k ? 'concrete' : 'concreteDirty', x + dx, H / 2 + 0.25, zc, 0.3, H - 0.5, W, { uv: 2.2, surface: 'concrete' });
      this.box('concreteDirty', x + dx, 0.25, zc, 1.0, 0.5, W, { uv: 2, surface: 'concrete', map: false });
      this.box('concrete', x + dx, H + 0.02, zc, 0.36, 0.08, W - 0.04, { uv: 1, map: false, collide: false, nav: false });
      this.box('metalDark', x + dx, H - 0.1, zc, 0.34, 0.12, 0.08, { map: false, collide: false, nav: false, cast: false }); // lifting eye
      if (rnd() < 0.3) this.decalA('graf' + Math.floor(rnd() * 16), V(x + dx + face * 0.16, 1.6, zc), V(face, 0, 0), 1.4, 1.4, rand(-0.05, 0.05));
      else if (rnd() < 0.15) this.decalA('leak' + Math.floor(rnd() * 4), V(x + dx + face * 0.16, 2.0, zc), V(face, 0, 0), 0.8, 2.4, 0);
    }
    this.blob(x, (za + zb) / 2, 1.8, zb - za, 0, 0.012, 0.6);
  }

  /**
   * Spawn screens (map feedback: "people spawn and immediately shoot each other"). Each team's spawn strip is
   * fenced by a blast-wall line with three gaps; a container sits behind every gap (offset toward the field) so no
   * straight line from a spawn reaches the field: you leave through a chicane with cover. Two wrecked containers
   * also break the 116 m sightline straight down the main road. Verified with tools/qa/suites/level_audit.
   */
  buildSpawnScreens() {
    // West (team 0): wall at x = -50, 3 m gaps at z = -24, 0, 25.5; leave a 1.5 m turning lane behind each screen.
    this.spawnPanels = [];
    const gW = [-24, 0, 25.5];
    this.tWalls(-50, -34.5, 34.5, gW.map((z) => [z - 1, z + 1]), 1);
    gW.forEach((z, i) => this.container(-46.65, z, Math.PI / 2 + (i - 1) * 0.04, ['containerGreen', 'containerTan', 'containerRed'][i], 0, false));
    // East (team 1): wall at x = 51.5 (the stacked yard containers at z = ±24 close their stretch), gaps at
    // z = -7.5, 9 and the south/north ends; keep the same turning clearance as the west side.
    this.tWalls(51.5, -34.5, 34.5, [[-27.4, -20.6], [20.6, 27.4], [-8.3, -6.7], [8.2, 9.8]], -1);
    this.container(48.15, -7.5, Math.PI / 2 + 0.03, 'containerBlue', 0, false);
    this.container(48.15, 9, Math.PI / 2 - 0.02, 'containerWhite', 0, false);
    // Cross containers closing the long sightlines down both spawn strips (corner spawns ↔ strip spawns).
    for (const z of [-37.5, 37.5]) { this.container(-53.1, z, 0.02, 'containerBlue', 0, false); this.container(54.3, z, -0.02, 'containerTan', 0, false); }
    // Corridors behind the warehouse (north) and the office (south): containers break the 100 m perimeter lanes.
    this.container(-25, -51.0, 0.03, 'containerRed', 0, false); this.container(25, -51.4, -0.04, 'containerGreen', 0, true);
    this.container(-25, 51.0, -0.03, 'containerWhite', 0, false); this.container(25, 51.0, 0.04, 'containerBlue', 0, false);
    // Main road: a jack-knifed container mid-map and one at the west end break the lane into fights at range.
    this.container(-2, 3.0, -0.85, 'containerRed', 0, true);
    this.container(-30, 2.9, 0.75, 'containerGreen', 0, false);
    this.prop('barrier', 2.6, 6.8, 0.2); this.prop('barrier2', -35.2, 7.2, -0.2);
  }

  /**
   * Storytelling + anti-tiling decal pass (all from the one decal atlas): graffiti, hazard/stencil signage and leak
   * streaks on walls; oil stains, cracks, asphalt patches, tyre tracks and shell scorch marks on the ground.
   */
  dressDecals() {
    const B = this.bounds, D = (k, p, n, w, h, sp, o) => this.decalA(k, p, n, w, h, sp, o);
    const graf = () => 'graf' + Math.floor(rnd() * 16);
    // --- Perimeter wall inner faces: one panel in ~3 tagged, leak streaks under the coping, the odd sign.
    const sides = [[-B, -B, B, -B], [B, B, -B, B], [-B, B, -B, -B], [B, -B, B, B]];
    sides.forEach(([x1, z1, x2, z2], si) => {
      const len = Math.hypot(x2 - x1, z2 - z1), dir = V((x2 - x1) / len, 0, (z2 - z1) / len), inward = V(-dir.z, 0, dir.x);
      for (let d = 3, k = 0; d < len - 2; d += 6, k++) {
        const p = V(x1, 0, z1).addScaledVector(dir, d).addScaledVector(inward, 0.25);
        const r = rnd();
        if (r < 0.34) {
          const w = rand(2.2, 3.2);
          D(graf(), p.clone().add(V(0, rand(1.2, 1.7), 0)).addScaledVector(dir, rand(-0.8, 0.8)), inward, w, w, rand(-0.06, 0.06), { flip: rnd() < 0.3 });
        } else if (r < 0.4) {
          D(rnd() < 0.5 ? 'stNoEntry' : 'stZone', p.clone().add(V(0, 1.9, 0)), inward, 2.4, rnd() < 0.5 ? 0.6 : 0.75, 0);
        } else if (r < 0.46) {
          D('sign' + Math.floor(rnd() * 3), p.clone().add(V(0, 1.75, 0)), inward, 0.55, 0.55, rand(-0.05, 0.05));
        }
        if (rnd() < 0.55) D('leak' + Math.floor(rnd() * 4), p.clone().add(V(0, 3.4 - 1.35, 0)).addScaledVector(dir, rand(-1.8, 1.8)), inward, rand(0.8, 1.3), 2.7, 0, { lift: 0.016 });
        void si; void k;
      }
    });
    // --- Warehouse: big stencilled unit number by the main door (landmark), hazard tape at the door edges,
    // yellow aisle lines between the racks, leaks under the windows.
    D('st07', V(-14.45, 3.3, -26.83), V(0, 0, 1), 4.6, 2.0, 0);
    D('stZone', V(3.5, 2.6, -26.83), V(0, 0, 1), 3.4, 1.06, 0);
    for (const x of [-12.1, -5.9]) D('tape', V(x, 1.4, -26.83), V(0, 0, 1), 2.8, 0.35, Math.PI / 2);
    for (const z of [-35.25, -41.2, -28.9]) this.groundDecal('tape', 0, z, 23, 0.16, 0, { flip: false });
    for (const x of [-15, -2, 3, 14]) D('leak' + Math.floor(rnd() * 4), V(x + rand(-0.6, 0.6), 5.0, -26.83), V(0, 0, 1), 1.1, 2.6, 0);
    for (const x of [-10, 5, 15]) D('leak' + Math.floor(rnd() * 4), V(x, 5.0, -49.17), V(0, 0, -1), 1.2, 2.8, 0);
    D(graf(), V(-18.17, 1.5, -42), V(-1, 0, 0), 2.6, 2.6, 0);
    D(graf(), V(18.17, 1.4, -42), V(1, 0, 0), 2.8, 2.8, 0);
    // --- Office: place paint directly on the brick piers and beneath the sill trim.
    const paint = { lift: 0.004 };
    D(graf(), V(-9, 1.4, 31.85), V(0, 0, -1), 2, 2, 0.03, paint);
    D(graf(), V(8, 1.3, 31.85), V(0, 0, -1), 2, 2, -0.04, paint);
    D(graf(), V(-14.15, 1.6, 41), V(-1, 0, 0), 2.6, 2.6, 0, paint);
    D(graf(), V(3.5, 1.4, 44.15), V(0, 0, 1), 2.6, 2.6, 0, paint);
    for (const x of [-11, 1.5]) D('leak' + Math.floor(rnd() * 4), V(x + 0.3, 0.47, 31.85), V(0, 0, -1), 0.9, 0.7, 0, paint);
    // East face of the 15 cm spine at x=-4, above the dado and clear of the door casings.
    D(graf(), V(-3.925, 1.96, 39.12), V(1, 0, 0), 1.62, 1.55, 0, paint);
    D(graf(), V(-3.925, 3.4 + 1.96, 37.05), V(1, 0, 0), 1.38, 1.55, 0, paint);
    // --- Pump house / utility boxes / loading dock signage.
    D('sign0', V(15, 1.7, -13.33), V(0, 0, 1), 0.5, 0.5, 0);
    D('tape', V(13, 0.95, -22.98), V(0, 0, 1), 5.8, 0.18, 0);
    D(graf(), V(13.0, 1.25, -18.67), V(0, 0, -1), 1.9, 1.9, 0);
    D('stNoEntry', V(15, 2.4, -18.67), V(0, 0, -1), 2.2, 0.55, 0);
    // --- Ruins: tags + leaks on the houses.
    D(graf(), V(-46, 1.4, -19.69), V(0, 0, -1), 1.6, 1.6, 0);
    D(graf(), V(-46.19, 1.3, 15.6), V(-1, 0, 0), 1.6, 1.6, 0.05);
    D(graf(), V(-41.69, 1.3, 32.2), V(-1, 0, 0), 1.4, 1.4, 0);
    D('stNoEntry', V(-38.5, 2.65, 30.82), V(0, 0, -1), 1.8, 0.45, 0);
    // --- Ground: oil under vehicles/generators, cracks + patches on the road and courtyard, tyre tracks,
    // shell scorch marks (the burning wrecks bring their own).
    const G = (k, x, z, w, h, sp = rand(0, 6.28)) => this.groundDecal(k, x, z, w, h, sp);
    for (const [x, z, s] of [[17.4, 31.2, 2.2], [-32, -31.3, 2.0], [13.6, -45.2, 1.3], [-1.2, 5.2, 1.4], [12.5, 2.8, 1.1], [-24.5, -8, 1.6], [31.5, 1.5, 1.8], [44.2, -6.2, 1.5], [9.2, -20.6, 1.5], [-18.5, 6.2, 1.0], [36.5, 12.8, 1.3], [0.5, -33.5, 1.6], [-7.5, -40.5, 1.2]]) {
      G('oil' + (rnd() < 0.5 ? 0 : 1), x, z, s, s * rand(0.7, 1));
      if (rnd() < 0.5) G('oil' + (rnd() < 0.5 ? 0 : 1), x + rand(-0.8, 0.8), z + rand(-0.8, 0.8), s * 0.45, s * 0.4);
    }
    for (let x = -B + 4; x < B - 4; x += rand(5, 11)) G(rnd() < 0.6 ? 'crack' : 'patch', x, rand(0.8, 7.2), rand(2.2, 3.4), rand(1.2, 2.4));
    for (let z = -19; z < 8; z += rand(5, 9)) G(rnd() < 0.5 ? 'crack' : 'patch', -24 + rand(-2.5, 2.5), z, rand(2.0, 3.0), rand(1.2, 2.2));
    for (const [x, z] of [[30, -14], [38, 18], [46, 6], [28, 10], [50, -18], [37, -20], [-10, -30], [12, -29.5], [6, -46.5], [-2, 25.5], [-12, 27]]) G(rnd() < 0.5 ? 'crack' : 'patch', x, z, rand(2.2, 3.4), rand(1.4, 2.4));
    // Tyre tracks: trucks swinging off the road into the container yard and up to the warehouse door.
    const track = (pts, w = 0.55) => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
        const yaw = Math.atan2(bz - az, bx - ax);
        for (const off of [-0.95, 0.95]) {
          const ox = -Math.sin(yaw) * off, oz = Math.cos(yaw) * off;
          this.groundDecal('tyre', (ax + bx) / 2 + ox, (az + bz) / 2 + oz, len + 0.6, w, -yaw, { y: 0.001 * i });
        }
      }
    };
    track([[14, 5.5], [19, 4.6], [24, 1.5], [28.5, -3.0], [33, -6.5]]);
    track([[-11, 3.2], [-11.8, -3], [-12.2, -10], [-11.2, -17], [-9.5, -24.5]]);
    track([[-24, 6], [-24.6, -2], [-24, -12], [-23.2, -20]]);
    // Shell scorch marks (impacts) in the open.
    for (const [x, z, s] of [[3.5, 6.2, 3.2], [-19, -14, 2.6], [27.5, 30, 3.0], [-30, 10, 2.4], [45, -30, 2.8], [-12, 22, 2.2]]) G('scorch', x, z, s, s);
  }

  placeProps() {
    if (!this.isDepot) return this.finalizeProps();
    const P = (k, x, z, r = 0, o) => this.prop(k, x, z, r, o);
    // Jersey barriers along road.
    const barr = [[-6, -1, 0.1], [-1, -1.5, 0], [8, 9.5, 0.05], [14, 9, -0.1], [-16, 10, 0.4], [22, -4, 1.57], [22, 4, 1.57], [-25.4, 7.0, 1.6]];
    for (const [x, z, r] of barr) P(rnd() < 0.5 ? 'barrier' : 'barrier2', x, z, r);
    // Crate clusters.
    const crates = [[-2, -20.6], [3, 20.72], [-17, -30], [-15, -26], [12, -44], [12, -42.7], [-6, 30], [29, 4], [37, 22], [45, -26], [-36, -8], [-44, 26], [20, 33.1], [-24, -40], [5, -28]];
    for (const [x, z] of crates) {
      P('crate', x, z, rand(0, 0.4));
      if (rnd() < 0.4) P('crate', x + rand(-0.1, 0.1), z, rand(0, 0.3), { y: 0.3 });
    }
    // Wooden crates (cover-sized clusters).
    for (const [x, z, r] of [[-26.5, 13.5, 0.2], [27.5, -23.5, 1.1], [-8.4, 20.98, 0.6], [44.6, 3.6, 0.1]]) {
      P('woodCrate', x, z, r); P('woodCrate', x + 0.62 * Math.cos(r), z - 0.62 * Math.sin(r), r + 0.05);
      P('woodCrate', x + 0.3 * Math.cos(r), z - 0.3 * Math.sin(r), r - 0.1, { y: 0.46 });
    }
    // Barrels.
    const barrels = [[-7, -7], [-7.6, -6.4], [10, 3], [19.8, -26.6], [20.4, -26.0], [31, -6], [44, 12], [44.6, 12.7], [-26, 20], [-40, -2], [-15, -46], [15, -47], [-52, -50], [50, -50], [-52, 50], [52, 52]];
    barrels.forEach(([x, z], i) => P(['barrel1', 'barrel2', 'barrel3'][i % 3], x, z, rand(0, 6)));
    // A couple of toppled barrels.
    P('barrel1', 19.4, -22.6, 0.6, { rz: Math.PI / 2, collide: true });
    P('barrel3', -41.0, -1.0, 2.1, { rz: Math.PI / 2 });
    // Ammo boxes, cardboard, jerrycans as small details.
    for (const [x, z] of [[-12.6, 14.8], [12.4, -9.2], [-3, -29], [36, -1], [-43, -14], [1, 37]]) P('ammo', x, z, rand(0, 3), { nav: false, collide: false });
    for (const [x, z] of [[8, -40], [-8, -34]]) P('cardboard', x, z, rand(0, 3), { nav: false });
    for (const [x, z] of [[-11.4, 15.6], [21.0, -1.0], [-46.0, -13.0]]) P('jerrycan', x, z, rand(0, 3), { nav: false, collide: false });
    this.finalizeProps();
  }

  defineSpawns() {
    // Keep the west group inside both partitions. Leave the middle space
    // for players turning towards either of the flanking streets.
    for (const z of [-1.5, 0, 1.5]) for (const x of [-54.4, -52.9, -51.4]) {
      if (z === 0 && x === -52.9) continue;
      this.spawns[0].push({ pos: V(x, 0, z), yaw: Math.atan2(x + 50, z), jitter: 0.15 });
    }
    // The east group forms two ranks between the lamp post and screen.
    for (const z of [-3.25, -1.75, -0.25, 1.25]) for (const x of [54.75, 53.25]) {
      const exit = z < -1 ? -7.5 : 9;
      this.spawns[1].push({ pos: V(x, 0, z), yaw: Math.atan2(x - 51.5, z - exit), jitter: 0.15 });
    }
    // Keep FFA starts apart and behind cover, including the full jitter square.
    // Optional third coordinate faces a clear aisle when looking toward the middle would face a wall.
    const ffa = [
      [0, -50.5, 90], [-55.5, -40, -90], [-14.25, -39.25], [53.5, -40.5, 90],
      [3.5, -20.5], [24.25, -23.5, 0], [29, -8.5, 165], [-52, 0],
      [55.75, -1], [-27.5, 5.5, -60], [43.5, 8, -45], [-41, 23, -165],
      [26, 24], [-12.5, 33.5, -150], [7, 42.5, 90], [-27, 53.5, -90],
    ];
    for (const [x, z, angle] of ffa) {
      this.spawns.ffa.push({ pos: V(x, 0, z), yaw: angle == null ? Math.atan2(x, z) : angle * DEG });
    }
  }

  surfaceAt(pos) {
    const hit = this.game.physics.raycast(V(pos.x, pos.y + 0.3, pos.z), V(0, -1, 0), 1, 1);
    return hit?.data?.surface ?? 'concrete';
  }

  finalize() {
    this.spawnZones = spawnRooms(this.mapId, this.spawns);
    const scene = this.game.renderer.scene;
    this.staticBatches = [];
    for (const [mat, { geos }] of this.batches) {
      const castG = geos.filter((x) => x.cast !== false).map((x) => x.g);
      const noCastG = geos.filter((x) => x.cast === false).map((x) => x.g);
      for (const [list, cast] of [[castG, true], [noCastG, false]]) {
        if (!list.length) continue;
        for (let i = list.length - 1; i >= 0; i--) {
          const arr = list[i].attributes.position.array;
          let ok = true;
          for (let k = 0; k < arr.length; k++) if (!Number.isFinite(arr[k])) { ok = false; break; }
          if (!ok) { console.warn('Level: dropping non-finite geometry in', mat.name); list.splice(i, 1); }
        }
        for (const g of list) {
          if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          if (!g.attributes.normal) g.computeVertexNormals();
          for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
          if (g.index === null) g.setIndex([...Array(g.attributes.position.count).keys()]);
        }
        // Perf (docs/PERF.md): split each material batch into zones so frustum + PVS culling (render/Pvs.js)
        // can drop them. The transfer hall wings share a zone so each material needs only one batch.
        // The exterior is one zone and pieces > 30 m go to a global zone.
        // Names stay 'lvl_<mat>@<zone>'.
        const chunks = new Map();
        const bb = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
        for (const g of list) {
          g.computeBoundingBox(); bb.copy(g.boundingBox); bb.getCenter(c); bb.getSize(sz);
          const key = Math.max(sz.x, sz.z) > 30 ? 'G' : this.chunkAt(c);
          (chunks.get(key) || chunks.set(key, []).get(key)).push(g);
        }
        for (const [key, part] of chunks) {
          const merged = mergeGeometries(part, false);
          if (!merged) { console.warn('merge failed for', mat.name); continue; }
          merged.computeBoundingSphere();
          const mesh = new THREE.Mesh(merged, mat);
          mesh.castShadow = cast && !mat.transparent;
          mesh.receiveShadow = !mat.transparent || mat === this.mats.get('chainlink')
            || mat === this.mats.get('leakDecal') || mat === this.mats.get('decals');
          mesh.matrixAutoUpdate = false;
          mesh.updateMatrix();
          mesh.name = 'lvl_' + (mat.name || 'mat') + '@' + key + (cast ? '' : '~');
          mesh.userData.chunk = key;
          if (mat.transparent) mesh.renderOrder = mat.name === 'glass' ? 3 : 1;
          else if (mesh.renderOrder === 0 && mat.depthTest && mat.depthWrite && !mat.alphaTest && !mat.alphaMap && !mat.alphaHash && !mat.polygonOffset) {
            // Draw local occluders first so the depth test rejects hidden parts of the large surfaces.
            if (mat.name === 'ground') mesh.renderOrder = 4;
            else if (mat.name === 'asphalt') mesh.renderOrder = 3;
            else if (mat.name === 'concreteFloor' || mat.name === 'concreteDirty' || mat.name === 'paving') mesh.renderOrder = 2;
            else if (key === 'G') mesh.renderOrder = 1;
          }
          this.group.add(mesh);
          if (!mat.displacementMap) {
            this.staticBatches.push({ mesh, part });
          }
        }
      }
    }
    scene.add(this.group);
  }

  /** Run once after shadow consolidation, before any geometry is uploaded. */
  prepareDrawRanges() {
    let depth;
    for (const { mesh, part } of this.staticBatches) {
      if (mesh.castShadow) continue;
      prepareStaticBatch(mesh, part);
      // These few opaque walls hide much of the depot. Keep the normal color
      // draw order and LessEqual test so coincident faces still resolve as before.
      const m = mesh.material;
      if (m.transparent || mesh.renderOrder !== 0 || m.name !== 'concreteWall' || m !== this.mats.get('concreteWall')
        || !m.depthWrite || !m.depthTest || m.depthFunc !== THREE.LessEqualDepth || m.polygonOffset
        || m.alphaMap || m.alphaTest || m.alphaHash || m.wireframe) continue;
      if (!depth) {
        depth = new THREE.MeshDepthMaterial({ colorWrite: false, side: m.side });
        const release = () => {
          m.removeEventListener('dispose', release);
          depth.dispose();
        };
        m.addEventListener('dispose', release);
      }
      // A child follows PVS visibility and transforms, without another PVS
      // target, probe draw, shadow caster, geometry upload or shadow bake.
      const wall = new THREE.Mesh(mesh.geometry, depth);
      wall.name = 'wallDepth';
      wall.renderOrder = -0.5; // after the sky, before opaque color draws
      wall.matrixAutoUpdate = false;
      wall.intersectsFrustum = view => m.visible && mesh.layers.isEnabled(0) && mesh.intersectsFrustum(view);
      wall.onBeforeRender = mesh.onBeforeRender;
      wall.onAfterRender = mesh.onAfterRender;
      wall.raycast = () => {};
      mesh.add(wall);
    }
    this.staticBatches.length = 0;
  }

  /** Environment: HDRI sky (grounded skybox), IBL, low golden sun with shadows, height fog, shafts. */
  setupEnvironment(hdr) {
    const g = this.game, scene = g.renderer.scene, r = g.renderer.renderer;
    // Baked lamp light and scene probes (LampBake.js, render/SceneProbes.js):
    // both before any program compiles, which then carries their code.
    if (this.lampBake) this.lampBakeInfo = bakeLamps(this, this.lampBake); else clearBake();
    // Reflection occlusion for wet and polished floors (render/OccField.js), from the colliders.
    this.occFieldInfo = buildOccField(g.physics);
    this.lighting = { probes: probeUniforms, bake: bakeUniforms, rainGlass, occ: occUniforms, occAt: occFieldAt }; // QA handles
    // A probe in a room (the hall, a lobby, a tram) follows the room's lamps:
    // its light is scaled by the bake here against the room's typical bake,
    // the median over its box (the probe point itself can sit by a lamp).
    const rooms = [...this.indoorVolumes, ...(this.clearAir ?? [])];
    for (const d of this.lampBake ? this.probes ?? [] : []) {
      d.norm ??= rooms.some(b => b.containsPoint(new THREE.Vector3(...d.pos))) ? 1 : 0;
      if (!d.norm || d.bakeLum !== undefined) continue;
      const s = [], at = (i, k) => d.min[k] + 0.5 + (d.max[k] - d.min[k] - 1) * i / 5;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) s.push(bakeIrradianceAt(at(i, 0), at(j, 1), at(k, 2)));
      d.bakeLum = s.sort((a, b) => a - b)[s.length >> 1] * bakeUniforms.uBakeGain.value;
    }
    setupLevelProbes(this.probes, g.renderer.gpuInfo);
    // Re-orient the HDRI so the low sun sits in the south-south-west (rakes across the courtyard and
    // pours through the warehouse's south windows).
    const targetPhi = Math.atan2(0.89, -0.45);
    const info = orientHDR(hdr, targetPhi);
    this.skyHdr = hdr; // the sky reflection grade reads it (Conditions.js)
    const arctic = this.mapId === 'keel';
    const daylight = this.mapId === 'saffron' || this.mapId === 'orchard', dusk = this.mapId === 'tideway', mountain = this.mapId === 'caldera';
    this.hdrInfo = info;
    // IBL from a sun-clamped copy (the sun is a real shadowed light; leaving it in the IBL leaks light indoors).
    const pmrem = new THREE.PMREMGenerator(r);
    // Software rasterizers pay the entire GGX convolution on the CPU.
    // Keep the full sky and use a 256-pixel cube face for reflections there.
    const iblSrc = clampedHDR(hdr, 6, g.renderer.gpuInfo?.software);
    const env = pmrem.fromEquirectangular(iblSrc).texture;
    iblSrc.dispose(); pmrem.dispose();
    scene.environment = env;
    scene.environmentIntensity = daylight ? 0.60 : dusk ? 0.32 : mountain ? 0.52 : 0.42;
    // Grounded skybox: HDR projected onto a dome so its field horizon reads as real ground.
    const sky = new GroundedSkybox(hdr, 14, 600, 48);
    sky.position.y = 14 - 0.05;
    sky.material.depthWrite = false;
    sky.renderOrder = -1;
    sky.material.fog = false;
    if (arctic) sky.material.color.setRGB(0.65, 0.94, 1.45);
    if (dusk) sky.material.color.setRGB(0.15, 0.29, 0.55);
    if (daylight) sky.material.color.setRGB(1.2, 1.42, 1.7);
    const skyParams = { value: new THREE.Vector4(info.dir.x, info.dir.y, info.dir.z, -1) };
    // The night sky's own exposure: the meter (below) holds it steady.
    const skyExp = this.skyExposure = { value: 1 };
    // Storm grade on the sky: brooding, cooler upper sky; the warm band at the horizon and the glow around the
    // sun stay bright, so the eye goes to the light breaking through.
    {
      sky.material.onBeforeCompile = (sh) => {
        sh.uniforms.uSkyParams = skyParams;
        if (dusk) Object.assign(sh.uniforms, { uTime: Materials.unify.uTime, uNoise: Materials.unify.uNoise, uSkyExp: skyExp });
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vSkyDir;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkyDir = normalize(position);');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vSkyDir; uniform vec4 uSkyParams;' + (dusk ? NIGHT_SKY_PARS : ''))
          .replace('#include <map_fragment>', `
            {
              // Keep the photographed horizon intact. Compress the original
              // solar highlight before adding a broad glow at the new sun.
              vec3 d = normalize(vSkyDir);
              vec3 hdr = min(texture2D(map, vMapUv).rgb, vec3(48.0));
              float facing = clamp(dot(d, uSkyParams.xyz), 0.0, 1.0);
              float sunK = pow(facing, 6.0);
              if (uSkyParams.w >= 0.0) {
                float lum = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
                vec3 cloud = vec3(0.74, 0.84, 1.0) * (0.23 + lum / (lum + 0.85));
                hdr /= 1.0 + 0.19 * lum;
                vec3 glow = vec3(1.0, 0.89, 0.7) * (0.84 * pow(facing, 54.0) + 3.2 * pow(facing, 1100.0));
                hdr = mix(hdr + glow, cloud, uSkyParams.w);
              }
              diffuseColor.rgb *= hdr;
              float el = d.y;
              float storm = smoothstep(0.02, 0.5, el) * (1.0 - sunK);
              float l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
              vec3 grey = l * vec3(0.78, 0.84, 0.95);
              diffuseColor.rgb = mix(diffuseColor.rgb, grey, storm * ${daylight ? '0.12' : '0.6'}) * mix(1.0, ${daylight ? '1.25' : '0.5'}, storm);
              diffuseColor.rgb *= 1.0 + sunK * 0.35;
              // The projected ground of the HDRI: darker, damp.
              diffuseColor.rgb *= mix(1.0, 0.62, (1.0 - smoothstep(-0.05, 0.0, el)));
            }` + (dusk ? NIGHT_SKY : ''));
      };
      sky.material.needsUpdate = true;
    }
    this.sky = sky;
    if (!dusk) gradeSkyReflection(this, info.dir, -1); // preview sky: no cloud deck until a match sets the weather
    scene.add(sky);
    scene.background = new THREE.Color(0x40444a);
    // Sun light: same azimuth as the HDRI sun, raised a little so shadows are long but the yard isn't black.
    const el = Math.max(info.el, (daylight ? 47 : mountain ? 35 : 14) * DEG);
    const sunDir = V(Math.cos(info.phi) * Math.cos(el), Math.sin(el), Math.sin(info.phi) * Math.cos(el)).normalize();
    this.sunDir = sunDir;
    this.sunDirVisual = info.dir.clone();
    const sunCol = new THREE.Color(1.0, 0.68, 0.42);
    const sun = new THREE.DirectionalLight(sunCol, 3.8);
    if (daylight) { sun.color.setRGB(1, 0.83, 0.62); sun.intensity = 4.2; }
    if (dusk) { sun.color.setRGB(0.61, 0.73, 1); sun.intensity = 1.45; }
    if (arctic) { sun.color.setRGB(0.88, 0.91, 1); sun.intensity = 3.2; }
    if (mountain) { sun.color.setRGB(0.86, 0.91, 1); sun.intensity = 3.1; }
    sun.position.copy(sunDir).multiplyScalar(160);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    const q = g.settings.quality;
    const sms = [1024, 2048, 4096, 4096][q] ?? 4096; // keep in sync with Renderer.applySettings (perf)
    sun.shadow.mapSize.set(sms, sms);
    fitMapSun(sun.shadow, sunDir, this.mapId);
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.045;
    sun.shadow.radius = 2.5;
    sun.shadow.blurSamples = 12;
    scene.add(sun, sun.target);
    this.sun = sun;
    // Cool sky fill from above (IBL does most of it), warm bounce from the ground.
    const hemi = new THREE.HemisphereLight(0x8fa2bd, 0x4a3a2c, 0.18);
    if (!this.isDepot) hemi.intensity = dusk ? 0.5 : 0.62;
    scene.add(hemi);
    // Height fog coloured from the HDRI horizon, glowing toward the sun.
    // Fog: the HDRI horizon, darkened and cooled (storm haze), glowing warm toward the sun.
    const fogCol = info.horizon.clone().multiplyScalar(0.42).lerp(new THREE.Color(0.2, 0.24, 0.3), 0.45);
    const scatterCol = info.sunHorizon.clone().sub(info.horizon).multiplyScalar(0.32);
    scatterCol.r = Math.max(scatterCol.r, 0.25); scatterCol.g = Math.max(scatterCol.g, 0.14); scatterCol.b = Math.max(scatterCol.b, 0.05);
    if (dusk) { fogCol.setRGB(0.11, 0.19, 0.33); scatterCol.setRGB(0.05, 0.08, 0.11); }
    if (arctic) fogCol.setRGB(0.58, 0.76, 0.92);
    if (daylight) fogCol.setRGB(0.68, 0.72, 0.76);
    if (dusk) scatterCol.setRGB(0.004, 0.0035, 0.003); // no moon glow in the rain haze
    installAtmosphere({ sunDir: info.dir, sunColor: scatterCol, heightFalloff: dusk ? 0.03 : 0.06, heightShare: 0.7, scatter: 1.0, indoor: this.indoorVolumes });
    scene.fog = new THREE.FogExp2(fogCol, arctic ? 0.009 : this.isDepot ? 0.0031 : 0.006);
    g.renderer.setSun?.(info.dir, this.isDepot ? new THREE.Color(1.0, 0.7, 0.42) : sun.color.clone().multiplyScalar(dusk ? 0.08 : 0.32));
    // Fake volumetric shafts through the warehouse's south windows + the main door, with dust motes.
    if (this.isDepot) this.shaftOpenings.push({ center: V(-9, 2.4, -27), w: 5.6, h: 4.6, normal: V(0, 0, 1), length: 14 });
    const shafts = this.shaftOpenings.length && buildLightShafts(this.shaftOpenings, sunDir, new THREE.Color(1.0, 0.72, 0.45), { length: 24, intensity: 0.22 });
    if (shafts) this.group.add(shafts);
    const whBox = new THREE.Box3(V(-17, 0.5, -44), V(17, 7.5, -28));
    const dust = this.isDepot && buildDust([whBox, whBox, new THREE.Box3(V(-13.5, 0.4, 36), V(9.5, 2.9, 43.6)), new THREE.Box3(V(-13.5, 3.8, 36), V(9.5, 6.4, 43.6))], 1100, new THREE.Color(1.0, 0.8, 0.6).multiplyScalar(0.55), sunDir);
    if (dust) this.group.add(dust);
    this.beginConditions = matchConditions(this, info, hemi, shafts, dust, skyParams);
    // Night toe (Renderer.nightToe): shadow detail under a stopped-down meter.
    g.renderer.nightToe?.(dusk ? {} : null);
    if (dusk) {
      // Rainy night port (Conditions.applyNight), also for the menu preview.
      applyNight(this, hemi);
      const grade = g.renderer.grade?.uniforms;
      // The meter sets the scene exposure ahead of ACES (renderer.hdrExposure),
      // so lamp glass and tubes reach white and clip as in a night photograph.
      // The grade's exposure is the white point: ACES 0.82 and up is white.
      // No lift: black is black; a light toe keeps shadow detail in lit areas.
      grade?.get('exposure') && (grade.get('exposure').value = 1.22);
      grade?.get('lift')?.value.set(0, 0, 0);
      grade?.get('gammaV')?.value.setScalar(1.06);
      grade?.get('contrast') && (grade.get('contrast').value = 0.42);
      // Wet night colour: sodium, LED and warm interiors keep their hue.
      g.renderer.baseSaturation = 1.0;
      Materials.unify.indoorAmount.value = 0.85;
      // With no key light, contact occlusion carries the grounding at night:
      // a wider, stronger N8AO (cars, kiosks, benches no longer float).
      const ao = g.renderer.aoPass?.configuration;
      if (ao) Object.assign(ao, { aoRadius: 1.6, intensity: 3.2, distanceFalloff: 0.6 });
      // Eye adaptation from an incident meter: the baked irradiance around the
      // camera sets the exposure, so the lit hall and the dark quay both hold
      // detail, the hall still reading brighter (partial compensation).
      const rr = g.renderer, last = new THREE.Vector3(1e9, 0, 0);
      const ex = grade && {
        get value() { return rr.hdrExposure; },
        // Also straight into ACES: the meter runs inside this frame's draw.
        set value(v) { rr.hdrExposure = v; if (rr.renderer) rr.renderer.toneMappingExposure = v; },
      };
      let t = 0;
      // Haze is in the wet air outside. Inside the hall, the lobbies or a
      // tram the camera looks through still air, so the fog thins.
      const clear = [...this.indoorVolumes, ...(this.clearAir ?? [])];
      const fog = g.renderer.scene.fog;
      // Outdoors the meter compensates less (K_OUT): a camera in a flood's
      // pool stops down less, so the unlit walls round it keep their shape.
      // BASE_OUT sets the outdoor level: with no lit mist to lift them, the
      // walls and the paving between the pools read from the lamps' own
      // light (the bake's pools, LampBake.js, are what stop it down).
      const BASE = 1.1, BASE_OUT = 1.3, REF = 0.4, FLOOR = 0.08, K = 0.55, K_OUT = 0.45;
      const q = new THREE.Vector3();
      // Lamp glass and tubes: in a night photograph they sit far above the
      // lit walls and clip. The bake, the halos and the probes keep the
      // level's own values; only what the eye sees of the fittings is raised,
      // once the probes hold their capture.
      const LAMP_GLOW = 2.5;
      let glow = false;
      const raiseLamps = () => {
        if (glow || (probeUniforms.uProbeCount.value > 0 && !probeUniforms.uProbeAtlas.value?.userData?.probeAtlas)) return;
        glow = true;
        const mats = new Set();
        this.group.traverse((o) => { if (o.name === 'detail-light' && o.material?.isMeshBasicMaterial) mats.add(o.material); });
        for (const m of mats) m.color.multiplyScalar(LAMP_GLOW);
      };
      this.meter = (cam) => {
        raiseLamps();
        if (!ex) return;
        const p = cam.position, now = performance.now();
        // In a room (a tram saloon, the hall) the meter reads that room only:
        // its samples stay inside the walls.
        const room = clear.find((b) => b.containsPoint(p));
        let E = 0;
        for (const [dx, dz] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
          q.set(p.x + dx, p.y - 0.4, p.z + dz);
          if (room) q.clamp(room.min, room.max);
          E += bakeIrradianceAt(q.x, q.y, q.z);
        }
        // A room's pale walls and ceiling send back most of its light: a
        // camera metering the room sets it lower than the incident light
        // says, most in a low saloon, less in the tall hall and lobbies.
        // The hall, over 7 m to its roof, takes the incident light as it
        // is: it keeps its round 8 level now that the ring pendants have
        // replaced the tubes.
        const adapt = !room ? 1 : room.max.y - room.min.y < 4 ? 0.8 : room.max.y - room.min.y > 7 ? 1.0 : 0.9;
        const base = room ? BASE * adapt : BASE_OUT;
        const target = THREE.MathUtils.clamp(base * Math.pow((REF + FLOOR) / (E / 5 + FLOOR), room ? K : K_OUT), room ? BASE * 0.35 : BASE_OUT * 0.45, (room ? BASE : BASE_OUT) * 1.4);
        this.meterReading = { E: E / 5, target };
        // A jump no walk can make between frames (spawn, teleport, a QA view) is a cut.
        const cut = p.distanceToSquared(last) > 2.25;
        const dt = Math.min(0.25, (now - t) / 1000);
        ex.value = cut ? target : ex.value + (target - ex.value) * (1 - Math.exp(-dt / (target < ex.value ? 0.4 : 0.8)));
        // The cloud deck and the haze hold one brightness all round the map:
        // the sky cancels the meter fully, so the harbour sky seen from the
        // lit quay matches the one over the tram street.
        skyExp.value = NIGHT_SKY_EXPOSURE / Math.max(ex.value, 0.05);
        // The outdoor fill from the cloud deck (SceneProbes probeSkyFill)
        // follows the sky, so walls lit by it alone hold their level too.
        probeUniforms.uProbeSky.value.setRGB(...NIGHT.skyFill).multiplyScalar(skyExp.value);
        if (fog?.isFogExp2) {
          const want = room ? NIGHT.fog * 0.3 : NIGHT.fog;
          fog.density = cut ? want : fog.density + (want - fog.density) * (1 - Math.exp(-dt / 0.5));
          fog.color.setRGB(...NIGHT.horizon).multiplyScalar(skyExp.value);
        }
        last.copy(p); t = now;
      };
    }
    // Per-frame animation driven from the sky's render callback (always drawn).
    const t0 = performance.now();
    const trimSky = prepareSkyRanges(sky);
    sky.onBeforeRender = (renderer, scene, camera) => {
      // Compute each gameplay view independently. Reset every other camera
      // even if the previous draw was interrupted before onAfterRender.
      if (camera && (camera === g.renderer.camera || camera === g.viewmodel?.scopeCam)) trimSky(camera);
      else sky.geometry.setDrawRange(0, Infinity);
      const t = this.game.ambience?.time ?? (performance.now() - t0) / 1000;
      Materials.unify.uTime.value = t;
      Materials.unify.uRain.value = Math.min(1, this.game.ambience?.weather?.rainAmount ?? 0);
      // Probes hold absolute radiance; cancel the panorama's scale (envMapIntensity carries it).
      probeUniforms.uProbeGain.value = 1 / Math.max(1e-3, scene.environmentIntensity);
      if (this.meter && camera === g.renderer.camera) this.meter(camera);
      if (shafts) shafts.material.uniforms.uTime.value = t;
      if (dust) dust.material.uniforms.uTime.value = t;
      for (const f of this.flicker) {
        const k = Math.sin(t * 13.0 + f.base) > 0.93 || (Math.sin(t * 0.7 + f.base) > 0.97 && Math.sin(t * 41) > 0) ? 0.08 : 1;
        f.light.intensity = f.base * k;
      }
    };
    this.applyInteriorOcclusion();
  }

  applyInteriorOcclusion() {
    this.mats.setIndoorVolumes(this.indoorVolumes);
    this.game.renderer.scene.traverse((o) => {
      if (o.isMesh || o.isInstancedMesh) {
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          applyProbes(m);
          if (this.probes && this.mats.surfaceOf?.get?.(m) === 'glass') applyGlassSpecular(m);
          if (m?.userData?.unify) continue;
          this.mats.applyUnify(m, o.isSkinnedMesh ? 'character' : 'prop');
        }
      }
    });
  }

  chunkAt(p) {
    for (const box of this.indoorVolumes) if (box.containsPoint(p)) return box.userData?.chunk ?? 'I';
    return 'E';
  }

  isIndoors(p) { return this.chunkAt(p) !== 'E'; }
}

function INDOOR_VOLUMES() {
  // userData.fill: linear RGB bounce fill (≈ irradiance/π) added inside the volume by the unify pass — the
  // warm sodium + sun bounce in the warehouse, a neutral-warm bounce from the sunlit floors in the office.
  const box = (chunk, a, b, fill) => { const bx = new THREE.Box3(a, b); bx.userData = { chunk, fill }; return bx; };
  const concrete = [0.064, 0.053, 0.041];
  return [
    box('I0', V(-18, -1, -49), V(18, 9.1, -27), [0.155, 0.125, 0.09]),
    box('I1', V(-14, -1, 32), V(10, 6.95, 44), [0.085, 0.074, 0.06]),
    box('I2', V(12, -1, -18.5), V(18, 3.1, -13.5), [0.02, 0.018, 0.016]),
    // Separate weather and light bounds leave the open yard between the two wings exposed.
    box('I3', V(-15, -1, -9.8), V(15, 9, -0.9), concrete),
    box('I3', V(-15, -1, 10.7), V(15, 9, 19.8), concrete),
  ];
}

/**
 * The contact blob as a nine-slice: the radial falloff of the blob texture
 * runs across a border of fixed width (up to 1.2 m, about the margin every
 * caller adds round the footprint), and the middle holds the full shade.
 * A single stretched quad faded along the whole length of a container or a
 * wall, so its long sides and ends sat on bare, lit ground.
 */
export function blobGeometry(w, d) {
  const b = Math.min(1.2, w / 2, d / 2);
  const xs = [-w / 2, -w / 2 + b, w / 2 - b, w / 2], ys = [-d / 2, -d / 2 + b, d / 2 - b, d / 2];
  const ts = [0, 0.5, 0.5, 1];
  const pos = [], nor = [], uv = [], idx = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { pos.push(xs[i], ys[j], 0); nor.push(0, 0, 1); uv.push(ts[i], ts[j]); }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const a = j * 4 + i, c = a + 4;
    idx.push(a, a + 1, c + 1, a, c + 1, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function blobMaterial(opacity) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.MeshBasicMaterial({
    // The falloff lives in alpha. alphaMap would sample green, which
    // stays white across the entire gradient until its last texel.
    color: 0x080604, map: t, transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  m.name = 'blob';
  return m;
}
