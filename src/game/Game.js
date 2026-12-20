import * as THREE from 'three';
import { mapIdFrom } from '../world/Maps.js';
import { requestActorShadows } from '../render/ActorShadows.js';
import { requestActorDetail } from '../render/ActorDetail.js';
import { bootCompile, worldPrograms, mergeFlatTransparent, stableShaderSource } from '../render/BootCompile.js';
import { requestForegroundDetail } from '../render/ForegroundDetail.js';
import { Renderer } from '../render/Renderer.js';
import { assembleRoster, prepareFrame, prepareLateModel, prepareLoadout, prepareProbeScene, prepareRoster, prepareSpawnView, prepareStreamedProps, viewShadowCasters, waitForUploads } from '../render/PrepareFrame.js';
import { Effects } from '../render/Effects.js';
import { startEffectBake } from '../render/EffectBake.js';
import { smokeAtlas, muzzleSideTex } from '../render/ProcTex.js';
import { flashProfile } from '../render/FlashBurst.js';
import { Perf } from '../render/Perf.js';
import { watchPreparation } from '../render/FrameStalls.js';
import { yieldTask } from '../core/TaskBudget.js';
import { lodReady, lodCacheLoad, lodCacheSave, installShadowProxyLayer } from '../render/Lod.js';
import { prepareBuildings } from '../render/ShadowSetup.js';
import { bakeCacheSave } from '../render/BakeCache.js';
import { lampBakeLoad } from '../world/LampBake.js';
import { lightingData } from '../render/LightingData.js';
import { loadPanorama } from '../render/LoadPanorama.js';
import { loadSkyLibrary } from '../render/SkyLibrary.js';
import { decodeContacts, installContacts, releaseContactCharts } from '../render/ContactAtlas.js';
import { queuePages, installPages } from '../render/PageQueue.js';
import { loadPageIndices } from '../render/PageIndices.js';
import { loadDaylight } from '../render/Daylight.js';
import { BotOcclusion } from '../render/Occlusion.js';
import { LightPool } from '../render/LightPool.js';
import { StaticShadowCache } from '../render/ShadowCache.js';
import { Pvs } from '../render/Pvs.js';
import { probeCapture, probeLayout } from '../render/SceneProbes.js';
import { probeCacheLoad, probeCacheSave, queueProbeSave, restoreProbes } from '../render/ProbeCache.js';
import { installLampHalos } from '../render/LampHalos.js';
import { AdaptiveQuality } from '../render/Adaptive.js';
import { Physics, G } from '../core/Physics.js';
import { warmPhysics } from '../core/PhysicsWarmup.js';
import { Input } from '../core/Input.js';
import { SquadCalls } from './SquadCalls.js';
import { Audio, metalWeight, ricochetChance, ricochetPropensity } from '../core/Audio.js';
import { Assets } from '../core/Assets.js';
import { Materials } from '../world/Materials.js';
import { Level, levelHDRI } from '../world/Level.js';
import { Ambience } from '../world/Ambience.js';
import { GlassBreak } from '../world/GlassBreak.js';
import { Player } from './Player.js';
import { FPCamera } from './FPCamera.js';
import { withPausedSleeves } from './weapons/FPSleeves.js';
import { Weapon, lensBlend } from './weapons/Weapon.js';
import { SLOTS, WEAPONS } from './weapons/WeaponDefs.js';
import { GunModels } from './weapons/GunModels.js';
import { ViewModel } from './weapons/ViewModel.js';
import { FOLEY_REVERB, foleyFiles, reloadCues, stepCues } from './weapons/ReloadCues.js';
import { Ballistics, applySpread } from './Ballistics.js';
import { Bot } from './bots/Bot.js';
import { notifyAllyLoss } from './bots/Witness.js';
import { CharacterTemplate } from './bots/Character.js';
import { Navigation } from './bots/Navigation.js';
import { FlightProp, warmThrown } from '../render/ThrownProps.js';
import { SmokeClouds } from './Smoke.js';
import { Match } from './Match.js';
import { HUD } from '../ui/HUD.js';
import { DEG, clamp, rand } from '../core/MathUtil.js';
import { AimRecoil, rifleCamKick } from './weapons/Recoil.js';
import { CAM as SIDEARM_CAM, FLASH as SIDEARM_FLASH, SMOKE as SIDEARM_SMOKE, camImpulse } from './weapons/SidearmKick.js';
import { isProtected, mayFire } from './SpawnProtect.js';

const SAMPLE_SETS = ['m4a1', 'ak74', 'scarl', 'mp5a5', 'vss', 'awm', 'm24', 'p226', 'm1911', 'shotgun'];
const SLOT_ACTIONS = ['slot1', 'slot2'];
// Keep the original hip sway at sensitivity 3.2. The rig is tuned in counts per 60 Hz frame.
const SWAY_RAD_PER_COUNT = 3.2 * 0.022 * DEG;
const STATIC_MENU_PAGES = new Set(['settings', 'controls', 'gunsmith', 'credits']);
const _metalProbe = new THREE.Vector3();

const needsBots = key => key !== 'range' && key !== 'explore';

// Let a new loading label reach the screen before a long synchronous step.
const paintYield = () => new Promise(resolve => {
  const timer = setTimeout(resolve, 50);
  globalThis.requestAnimationFrame?.(() => { clearTimeout(timer); setTimeout(resolve, 0); });
});

function movementCommand(inp, allowSprint, aim, lean) {
  return {
    moveX: (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0),
    moveY: (inp.is('forward') ? 1 : 0) - (inp.is('back') ? 1 : 0),
    sprint: inp.is('sprint') && allowSprint,
    sprintPressed: inp.justPressed('sprint'),
    sprintDoubleTap: inp.sprintDoubleTap,
    crouchPressed: inp.justPressed('crouch'),
    crouchHeld: inp.is('crouch'),
    pronePressed: inp.justPressed('prone'),
    jumpPressed: inp.justPressed('jump'),
    jumpHeld: inp.is('jump'),
    aim,
    walk: inp.down.has('AltLeft'),
    leanLeft: lean < 0,
    leanRight: lean > 0,
  };
}

// Q and E latch a lean in Toggle mode (the default): the same key returns
// upright and the other key switches sides. Hold mode follows the keys.
export function leanInput(inp, state, hold) {
  if (hold) return (inp.is('leanRight') ? 1 : 0) - (inp.is('leanLeft') ? 1 : 0);
  const left = inp.justPressed('leanLeft'), right = inp.justPressed('leanRight');
  if (!left && !right) return state;
  // Both in one frame: the later press wins.
  const side = left && right ? (inp.lastPressedIndex(['leanLeft', 'leanRight']) === 1 ? 1 : -1) : right ? 1 : -1;
  return state === side ? 0 : side;
}

// As in Siege and Tarkov, a latched lean ends with anything that takes the
// player out of a planted stance. Crouching, aiming, firing, reloading,
// walking and a wall in the way keep it: the wall only limits how far it goes.
const endsLean = (p) => !p.alive || p.sprinting || p.sliding || p.prone || !!p.mantle
  || p.lastJumpTime === p.time || p.airTime > 0.25;

export class Game {
  static RESPAWN_MIN = 1.6;
  static RESPAWN_AUTO = 4.5;
  static FUSE = 3.2;

  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.mapId = mapIdFrom(globalThis.location?.search);
    this.time = 0;
    this.actors = [];
    this.bots = [];
    this.grenades = 2;
    this.smokes = 1;
    this.grenadeObjs = [];
    this.smoke = new SmokeClouds(this);
    this._pendingShells = [];
    this._rosterWaiters = 0;
    this.uavTime = 0;
    this._leanToggle = 0; // Latched lean in Toggle mode, see _lean().
    this.paused = true;
    this.started = false;
    this.breath = 1;
    this.aimRecoil = new AimRecoil(); // real aim recoil (pull-down, partial settle); visual kick is fpcam/viewmodel
    this._swayMouse = new THREE.Vector2();
    this.frame = 0;
    this.matchStats = Game.freshStats();
    this.mode = { teams: true, name: 'TEAM DEATHMATCH', score: [0, 0], timeLeft: 600, scoreLimit: 50, friendlyFire: false };
  }

  async init(onProgress) {
    const s = this.settings;
    this.renderer = new Renderer(this.canvas, s);
    // Byte-stable shaders, so the browser's program cache can hit (render/BootCompile.js).
    stableShaderSource(this.renderer.renderer?.getContext?.());
    this.perf = new Perf(this); window.__perf = this.perf;
    // Perf: cached static sun shadow (render/ShadowCache.js); must wrap shadowMap.render before the proxy layer.
    this.shadowCache = new StaticShadowCache(this.renderer.renderer, this.renderer.scene);
    this.shadowCache.viewer = this.renderer.camera;
    this.shadowCache.hasActors = () => !!this.bots?.length;
    this.shadowCache.scope = () => this.viewmodel?._scopeFresh ? this.viewmodel.scopeCam : null;
    installShadowProxyLayer(this.renderer.renderer);
    this.perf.mark('renderer');
    // The last reflection capture of this map, read while the assets load (render/ProbeCache.js).
    const probeCache = probeCacheLoad(this.mapId);
    this.input = new Input(this.canvas);
    this.audio = new Audio(s.volume);
    this.squadCalls = new SquadCalls(this);
    this.physics = await Physics.create();
    warmPhysics();
    this.audio.lineOfSight = (from, to) => this.physics.lineOfSight(from, to);
    this.perf.mark('physics');
    this.assets = new Assets(this.renderer.renderer, s);
    // Reserve the last portion of the bar for CPU work and shader preparation.
    // The asset count grows while the manifest loads, so keep its progress monotonic.
    let shown = 0;
    this.assets.onProgress = (fraction, label) => {
      shown = Math.max(shown, 0.9 * fraction);
      onProgress?.(shown, label);
    };

    this.materials = new Materials(this.assets);
    this.level = new Level(this, this.materials);
    const actorShadows = this.level.sunShadows ? requestActorShadows() : null;
    const actorDetail = requestActorDetail(this.renderer);
    this.gunModels = new GunModels(this.assets);
    const prepareDetail = s.quality === 0 ? requestForegroundDetail() : null;
    const visuals = Promise.all([
      loadSkyLibrary(this.level.mapId).then(library =>
        library ?? this.assets.hdri(levelHDRI(this.level.mapId),
          bytes => loadPanorama(bytes, this.level.mapId, this.renderer.gpuInfo?.software))),
      lightingData('contacts',this.level.mapId,decodeContacts),
      this.materials.load(),
      this.level.loadProps(this.assets),
      // FP rigs: load the player's two slots first. Bot models follow, other choices load on selection.
      this.gunModels.load([this.settings.loadout.primary, this.settings.loadout.secondary].map((id) => WEAPONS[id]?.model).filter(Boolean)),
      this.assets.model('soldier', 'models/characters/soldier.glb'),
      this.assets.model('soldierTac', 'models/characters/soldier_tac.glb'),
      lodReady,
      lodCacheLoad(),
      lampBakeLoad(this.mapId), // the stored lamp bake (world/LampBake.js), checked against the built level
      loadDaylight(this.level.mapId),
    ]);
    // Samples populate the live audio bank as they arrive. A missing or slow
    // optional sound should never stall the menu once the scene is ready.
    this.loadSounds().catch((e) => console.warn('Sound preload failed', e));
    const [sky, contacts] = await visuals;
    this.assets.onProgress = null;
    this.perf.mark('assets loaded');
    onProgress?.(0.92, 'Building level');
    await yieldTask();
    const finishEffects = startEffectBake();
    await this.level.buildForPlay();
    await yieldTask();
    this.level.placeProps();
    await yieldTask();
    const buildings = this.level.sunShadows ? prepareBuildings(this.level.group) : null;
    this.level.contactInfo = installContacts(this.level.group, contacts);
    if (this.level.contactInfo?.installed) {
      for (const light of this.level.interiorLights) light.userData.contactShadow = true;
    }
    this.assets.decodeAheadFor(this.level.group); // the level's textures decode off the main thread (core/Assets.js)
    await yieldTask();
    await this.level.setupEnvironment(sky.hdr, sky);
    // Rainy night port: fog halos round the lamps and a wider bloom (render/LampHalos.js).
    this.lampHalos = installLampHalos(this);
    if (this.lampHalos && this.mapId === 'tideway') this.renderer.nightBloom();
    await yieldTask();
    if (buildings) this.level.shadowBuild = (await buildings)();
    await yieldTask();
    this.level.prepareDrawRanges();
    // Lighting, navigation and glass still see the unmodified level.
    // Compress immutable batches in parallel with the rest of setup.
    const pages = this.mapId === 'tideway' && new URLSearchParams(location.search).get('meshpages') !== '0'
      ? Promise.all([queuePages(this.level), loadPageIndices()]) : null;
    this.shadowCache.light = this.level.sun; this.shadowCache.invalidate();
    // Perf: precomputed visibility (render/Pvs.js, baked by tools/perf/bake_pvs.mjs).
    this.pvs = new Pvs(this);
    await this.pvs.load(this.level.isDepot ? undefined : './assets/pvs/' + this.mapId + '.json');
    this.renderer.viewScene.environment = this.renderer.scene.environment;
    this.renderer.viewScene.environmentIntensity = 0.9;
    this.perf.tag(this.renderer.scene, 'level'); this.perf.mark('level built');
    const effects = await finishEffects();
    smokeAtlas(effects.smoke);
    muzzleSideTex(effects.side);
    await yieldTask();
    // Living war-zone ambience (fires/wrecks add colliders + nav proxies, so build before the navmesh).
    this.ambience = new Ambience(this);
    await this.ambience.init();
    this.perf.tag(this.renderer.scene, 'ambience'); this.perf.mark('ambience');

    onProgress?.(0.95, 'Preparing routes');
    await new Promise((r) => setTimeout(r, 0));
    this.nav = await Navigation.create(this.level);
    this.perf.mark('navmesh');

    await yieldTask();
    this.effects = new Effects(this, effects);
    this.ballistics = new Ballistics(this);
    // Every pane on the map can be shot through and shattered (world/GlassBreak.js).
    await yieldTask();
    this.glass = await GlassBreak.create(this);
    await yieldTask();
    this.player = new Player(this);
    this.player.stats = { kills: 0, deaths: 0, assists: 0, score: 0 };
    this.fpcam = new FPCamera(this.renderer.camera, this.renderer.viewCamera, s);
    prepareDetail?.(this.gunModels.src.optics);
    this.viewmodel = new ViewModel(this, this.gunModels);
    await yieldTask();
    this.charTemplate = new CharacterTemplate(this.assets.models.soldier, this.gunModels, this.assets.models.soldierTac);
    this.charTemplate.actorShadows = actorShadows;
    this.charTemplate.actorDetail = actorDetail;
    this.charTemplate.sunShadows = this.level.sunShadows;
    this.charTemplate.camera = this.renderer.camera; // perf: render-time body LOD (Lod.DistanceLod)
    this.botOcclusion = new BotOcclusion(this);
    this.hud = new HUD(this);
    this.hud.show(false);
    this.match = new Match(this);
    this._wirePlayerEvents();
    this.buildLoadout();
    this.perf.tag(this.renderer.scene, 'effects+viewmodel');
    // Perf: N physical point lights (by quality) stand in for every logical PointLight (render/LightPool.js).
    // Built with the maximum (8); the active count follows the graphics features (presets / adaptive / benchmark).
    this.lightPool = new LightPool(this.renderer.scene, this.renderer.camera, 8);
    this.lightPool.adopt();
    this.renderer.onFeatures = (f) => this.applyGraphicsFeatures(f);
    this.adaptive = new AdaptiveQuality(this);
    this.applyGraphicsFeatures(this.renderer.features);

    // Patch every material for indoor IBL attenuation (after all scene content exists).
    await yieldTask();
    this.level.applyInteriorOcclusion();
    // The player clips a clone of the team materials. Install the indoor
    // shading first so spawning a teammate cannot invalidate that program.
    for (const m of Object.values(this.charTemplate.materials.friendly)) this.materials.applyIndoor(m);
    onProgress?.(0.97, 'Preparing characters');
    await new Promise(resolve => setTimeout(resolve, 0));
    this.viewmodel.prepareBody();
    // Overlap roster downloads with the shader jobs. Solo practice and
    // the main menu never wait for unused models or a full roster.
    this._prepareRigs();
    // Populate the static broad phase before the first movement query.
    // Zero dt inserts fixed colliders without advancing any moving body.
    await yieldTask();
    this.physics.step(0);
    await yieldTask();
    const weather = this.ambience.weather;
    if (weather?.lamps) {
      onProgress?.(0.98, 'Checking rain cover');
      await weather.prepareRain();
      this.lampHalos?.prepare();
      await yieldTask();
    }
    // Let the software lighting convolution drain without blocking on a
    // subsequent extension query in the world shader compiler.
    if (this.renderer.gpuInfo?.software) {
      const gl = this.renderer.renderer.getContext();
      await waitForUploads(gl, 30000, () => !this.recovery?.blocked && !gl.isContextLost());
    }
    // One program instead of two for double-sided glass (render/BootCompile.js).
    this._mergedGlass = mergeFlatTransparent(this.renderer.scene, this.level.singlePassGlass).length;
    if (pages) {
      const stats = this.level.pageStats = installPages(...await pages);
      if (stats.meshes) stats.releasedCharts = await releaseContactCharts(this.level.group, contacts);
    }
    onProgress?.(0.99, 'Compiling shaders');
    await new Promise((r) => setTimeout(r, 0));
    // Run the window queries while the driver links the scene shaders.
    // The first blast must never have to walk the level triangles.
    const [compiled] = await Promise.all([this._compileScenes(), this.glass.prepareDepths()]);
    if (!compiled) return false;
    this.perf.mark('shaders compiled');
    // Reflection probes of the lit level (render/SceneProbes.js), now that its programs exist.
    // A warm load restores the stored capture of the same build and settings instead.
    let warm = null, captured = false;
    if (probeLayout()) {
      // The restored atlas skips capture, but the first visible turn
      // still needs these buffers. Get them ready in the same small groups.
      onProgress?.(0.992, 'Preparing surfaces');
      if (!await prepareProbeScene(this)) return false;
      this.perf.mark('reflection inputs ready');
      await probeCache;
      const restored = await restoreProbes(this);
      if (this.recovery?.blocked || this.renderer.renderer.getContext().isContextLost()) return false;
      const software = this.renderer.gpuInfo?.software;
      if (restored) this.perf.mark('probes restored');
      // The first world draw exercises lighting programs even after a
      // cache hit. Software WebGL can then block the first post pass on
      // a program query. Draw the small cube before that pass and poll
      // fences between faces. Hardware can warm it behind the menu.
      if (restored && !software) {
        warm = probeCapture(this, { warm: true, size: 16 });
      } else {
        // Both passes stay on the loader: no frame has metered the view or
        // raised the lamps yet (Level.js), so the capture sees the scene as
        // one uninterrupted capture would. Slices keep the loader painting.
        const label = restored ? 'Preparing reflections' : 'Capturing reflections';
        onProgress?.(0.993, label);
        await paintYield();
        const job = probeCapture(this, restored ? { warm: true, size: 16 } : undefined);
        const r = this.renderer.renderer, gl = r.getContext(), epoch = r.info;
        const current = () => !gl.isContextLost?.() && !this.recovery?.blocked && r.info === epoch;
        // A face or a convolution is indivisible. Yield after the first
        // operation past 4 ms, or after each operation on a software GPU.
        while (!job.step(software ? 0 : 4)) {
          onProgress?.(0.993 + 0.002 * job.progress, label);
          if (software && current()) await waitForUploads(gl, 30000, current);
          await paintYield();
          if (!current()) { job.cancel(); return false; }
        }
        captured = !restored && job.done;
        this.perf.mark(restored ? 'probes warmed' : 'probes captured');
      }
    }
    onProgress?.(0.995, 'Preparing first frame');
    await prepareFrame(this, Bot.modelKeys);
    if (weather?.prepareRoof()) {
      const gl = this.renderer.renderer.getContext();
      await waitForUploads(gl, this.renderer.gpuInfo?.software ? 30000 : 10000, () => !this.recovery?.blocked && !gl.isContextLost());
    }
    this.perf.mark('first frame ready');
    this.assets.releaseDecoded(); // decoded copies no upload took (core/Assets.js)
    // A restore's warm-up runs behind the menu; a fresh capture is stored from it (render/ProbeCache.js).
    if (warm) this._warmProbes(warm);
    if (captured) queueProbeSave(this);
    // Persist newly computed LODs in the background, from the menu only (perf).
    setInterval(() => this.saveMenuCache(), 10000);
    onProgress?.(1, 'Ready');
  }

  async _compileScenes() {
    const R = this.renderer, rr = R.renderer;
    if (this.recovery?.blocked || rr.getContext().isContextLost?.()) return false;
    const target = rr.getRenderTarget(), face = rr.getActiveCubeFace(), mip = rr.getActiveMipmapLevel();
    const { flash, vmSun, rigs } = this.viewmodel, shadows = vmSun.castShadow;
    const epoch = rr.info, current = () => !this.recovery?.blocked && rr.info === epoch;
    const game = this;
    function* warmView() {
      rr.compile(R.viewScene, R.viewCamera);
      yield;
      warmThrown(rr, R.viewCamera, R.viewScene, true);
      if (vmSun.castShadow && rr.shadowMap.enabled) {
        rr.compile(viewShadowCasters(rigs), R.viewCamera, R.viewScene);
        yield;
      }
      // The secondary is already built but detached. Use the same lighting
      // and environment it will inherit on the first slot change.
      for (const rig of rigs.values()) {
        if (!rig.root.parent) rr.compile(rig.root, R.viewCamera, R.viewScene);
      }
    }
    // Three includes output color space in its program keys. Both scene passes draw into
    // linear HDR targets, so compiling on the sRGB canvas would leave the first draw cold.
    try {
      rr.setRenderTarget(R.composer.inputBuffer);
      // An automatic feature override can disable shadows after rig creation.
      vmSun.castShadow = this.viewmodel.vmShadowOn ?? shadows;
      flash.initTextures(rr);
      if (!await bootCompile(rr, function* () {
        // The first batch snapshots the scene before yielding. A model
        // that arrives after that must warm its own material variants.
        game._worldCompiled = true;
        yield* worldPrograms(rr, R.scene, R.camera);
        game.smoke.prepare(rr, R.camera, R.scene);
        yield;
        warmThrown(rr, R.camera, R.scene, false);
        yield;
        yield* warmView();
        yield;
        R.compileGodRays();
        yield;
        R.compileDisplay();
      }, current)) return false;
      // In deep shade the view pass skips its shadow map. That changes the
      // program keys. Wait for the sunlit programs before reusing materials.
      if (vmSun.castShadow) {
        vmSun.castShadow = false;
        return await bootCompile(rr, warmView, current);
      }
      return true;
    } finally {
      vmSun.castShadow = shadows;
      if (current()) rr.setRenderTarget(target, face, mip);
    }
  }

  /**
   * IndexedDB clones each LOD record on the main thread. Write them from the
   * lobby or the results screen only. A pause can end at any moment, so a
   * match, a launch or a benchmark defers the backlog to the next menu.
   * Adapted from Ling Mo's saveMenuCache (fork MoLing14725/Magdump).
   */
  saveMenuCache() {
    const allowed = () => !this.started && !this._benchRunning && !this._rosterWaiters &&
      !this.menu?.el?.inert && (this.match?.state === 'idle' || this.match?.state === 'ended');
    lodCacheSave(allowed);
    probeCacheSave(allowed);
    bakeCacheSave(allowed);
  }

  /**
   * Run a restored load's probe warm-up (SceneProbes.probeCapture `warm`) in
   * slices between menu frames. startMatch waits for `_probeWork`. If a
   * direct transition bypasses that wait, discard the optional warm-up.
   * The restored atlas already holds the complete reflections.
   */
  _warmProbes(job) {
    const r = this.renderer.renderer, epoch = r.info;
    let settle;
    this._probeJob = job;
    this._probeWork = new Promise(resolve => { settle = resolve; });
    const done = complete => {
      if (this._probeJob !== job) return;
      this._probeJob = null;
      if (complete) this.perf.mark('probes warmed');
      else job.cancel();
      settle();
    };
    const step = budget => {
      if (this._probeJob !== job) return true;
      if (r.info !== epoch || this.recovery?.blocked || r.getContext().isContextLost?.()) { done(false); return true; }
      try {
        if (job.step(budget)) { done(true); return true; }
      } catch (e) {
        console.warn('Reflection capture failed', e);
        done(false);
        return true;
      }
      return false;
    };
    this.finishProbes = () => done(false);
    const budget = this.renderer.gpuInfo?.software ? 0 : 4;
    const tick = () => {
      let timer, id;
      const run = () => {
        clearTimeout(timer);
        if (id != null) cancelAnimationFrame(id);
        if (!step(budget)) tick();
      };
      // A hidden tab withholds animation frames. Keep going slowly on a timer.
      timer = setTimeout(run, 100);
      if (typeof requestAnimationFrame === 'function') id = requestAnimationFrame(run);
    };
    tick();
  }

  /** Compile and upload a model added after the world compile (see prepareLateModel). */
  prepareLateModel(root) {
    if (this._worldCompiled) return prepareLateModel(this, root);
  }

  _prepareRigs() {
    if (!this._rigsLoading) {
      // Only optional preparation can yield to a solo session. A real roster request
      // also takes precedence when launched directly from a running session.
      const pending = this._deferredRigs;
      this._deferredRigs = null;
      const defer = () => this.started && (this.mode.range || this.mode.key === 'explore') && !this._rosterWaiters;
      this._rigsLoading = Promise.resolve()
        .then(() => pending ? undefined : this.gunModels.loadRest(Bot.modelKeys))
        .then(() => this.charTemplate.prepareBotModels(Bot.modelKeys, defer, pending))
        .then(remaining => {
          if (remaining) {
            this._deferredRigs = remaining;
            this._rigsLoading = null;
            return;
          }
          // If the first pass started before geometry was ready, queue any
          // fallback outside the normal roster for the same late shader pass.
          if (this.pendingPropKeys) for (const key of this.charTemplate.botProps?.keys() ?? []) {
            if (!Bot.modelKeys.includes(key)) this.pendingPropKeys.push(key);
          }
          this._rigsReady = true;
        });
      // Init starts preparation before any Play action is awaiting it. Handle
      // a background failure and let the next attempt retry the shared work.
      this._rigsLoading.catch(error => {
        this._rigsLoading = null;
        console.warn('Model preparation failed. Play will retry.', error);
      });
    }
    return this._rigsLoading;
  }

  async loadSounds() {
    const a = this.audio;
    const jobs = [];
    // Other actors use procedural spatial audio. Only the local samples play.
    for (const g of SAMPLE_SETS) {
      jobs.push(a.load(`${g}_near`, `./assets/audio/guns/${g}_player_near.ogg`));
    }
    for (const f of ['pistol_dry', 'rifle_dry', 'switch']) {
      jobs.push(a.load(f, `./assets/audio/foley/${f}.ogg`));
    }
    // Reload and action foley: three takes per family and event (ReloadCues).
    for (const [name, url] of foleyFiles()) jobs.push(a.load(name, url));
    for (let i = 0; i < 5; i++) {
      jobs.push(a.load('step_concrete', `./assets/audio/steps/footstep_concrete_00${i}.ogg`));
      jobs.push(a.load('step_wood', `./assets/audio/steps/footstep_wood_00${i}.ogg`));
      jobs.push(a.load('step_dirt', `./assets/audio/steps/footstep_grass_00${i}.ogg`));
      jobs.push(a.load('step_metal', `./assets/audio/steps/footstep_metal_00${i}.ogg`));
    }
    // Bullet impact banks: the common takes now, the rest on first use.
    jobs.push(a.loadImpacts('./assets/audio/impacts/'));
    // UI / feedback layer (Kenney, CC0).
    const ui = { ui_tick: ['tick_001', 'tick_002'], ui_hover: ['select_001', 'select_002'], ui_click: ['click_001'], ui_medal: ['confirmation_001'], ui_streak: ['confirmation_003'] };
    for (const [k, files] of Object.entries(ui)) for (const f of files) jobs.push(a.load(k, `./assets/audio/ui/${f}.ogg`));
    for (let i = 0; i < 5; i++) {
      jobs.push(a.load('kill_thud', `./assets/audio/impacts/impact_punch_heavy_00${i}.ogg`));
      jobs.push(a.load('expl_crunch', `./assets/audio/explosion/explosionCrunch_00${i}.ogg`));
    }
    for (let i = 0; i < 2; i++) jobs.push(a.load('expl_low', `./assets/audio/explosion/lowFrequency_explosion_00${i}.ogg`));
    await Promise.all(jobs);
  }

  static freshStats() {
    return { shots: 0, hits: 0, headshots: 0, damage: 0, bestStreak: 0, medals: {}, xp: 0 };
  }

  // ------------------------------------------------------------------ loadout
  /**
   * Graphics features owned outside the Renderer (render owner; Renderer.computeFeatures): point-light pool size,
   * viewmodel probe / sun shadow, material cohesion path, fog, transparent particles. Called on every applySettings.
   */
  applyGraphicsFeatures(f) {
    if (!f) return;
    this.charTemplate?.actorShadows?.setResolution(f.shadow);
    this.lightPool?.setActive(f.lights ?? 6);
    this.viewmodel?.applyFeatures?.(f);
    // Paused matches skip the viewmodel update. A Low-to-Medium switch can
    // otherwise build the body and its geometry on the first resumed frame.
    if (this.started && this.paused && !this._benchRunning && this.match?.state === 'live') {
      this.viewmodel?.prepareBody?.();
    }
    Materials.unify.uUnifyMode.value = f.unify === 'off' ? 2 : f.unify === 'lite' ? 1 : 0;
    const scene = this.renderer.scene;
    if (scene.fog) this._fog = scene.fog;
    const fog = f.fog === false ? null : this._fog ?? null;
    if (scene.fog !== fog) scene.fog = fog;
    // Transparent particles (benchmark toggle): moved off layer 0 so no camera draws them; systems keep updating.
    const partsOn = f.particles !== false;
    if (partsOn !== (this._particlesOn ?? true)) {
      this._particlesOn = partsOn;
      if (!partsOn) {
        this._hiddenParticles = [];
        scene.traverse((o) => {
          const m = o.material;
          if (!m || Array.isArray(m) || !m.transparent || !o.layers.isEnabled(0)) return;
          if (o.isPoints || o.isSprite || m.blending === THREE.AdditiveBlending || (m.isShaderMaterial && !m.depthWrite)) { o.layers.disable(0); this._hiddenParticles.push(o); }
        });
      } else {
        for (const o of this._hiddenParticles || []) o.layers.enable(0);
        this._hiddenParticles = null;
      }
    }
  }

  _selectedAttachments(id) {
    return { ...WEAPONS[id].defaults, ...this.settings.loadout.attachments?.[id] };
  }

  _matchesSlot(live, id) {
    if (!live || live.id !== id) return false;
    const selected = this._selectedAttachments(id);
    return SLOTS.every(slot => (live.loadout[slot] ?? null) === (selected[slot] ?? null));
  }

  hasCurrentLoadout() {
    const lo = this.settings.loadout;
    return this._matchesSlot(this.inventory?.[0], lo.primary) && this._matchesSlot(this.inventory?.[1], lo.secondary);
  }

  buildLoadout() {
    const lo = this.settings.loadout;
    const mk = (id, slot) => {
      // Keep the rig and its live weapon together, including ammo and listeners.
      const live = this.currentWeapon && this.inventory[slot];
      if (this._matchesSlot(live, id)) return live;
      const w = new Weapon(id, this._selectedAttachments(id), this.player);
      if (live) this.viewmodel.invalidate(live.id, w);
      this._wireWeapon(w);
      return w;
    };
    this.inventory = [mk(lo.primary, 0), mk(lo.secondary, 1)];
    this.slot = 0;
    // A real edit still returns to primary and cancels any pending slot swap.
    // Editing the spare alone needn't interrupt an action on the live primary.
    this.currentWeapon = this.inventory[0];
    if (this.viewmodel.rig?.weapon !== this.currentWeapon || this.viewmodel.holstering) {
      if (this.viewmodel.reloading) this.viewmodel.endReload();
      this.viewmodel.setWeapon(this.currentWeapon);
      this.currentWeapon.equip();
    }
    // Clone the selected secondary's skeleton here so the first live switch
    // only attaches the cached rig. Both models are requested during loading.
    const secondary = this.inventory[1];
    if (this.gunModels.has([secondary.stats.model])) this.viewmodel.getRig(secondary);
  }

  cancelLoadoutChange() {
    // Release Play if it was waiting on the previous choice. Its shared
    // download continues in the background for subsequent selections.
    this._loadoutRequest?.cancel();
    this._loadoutRequest = null;
  }

  async applyLoadoutChange() {
    this.cancelLoadoutChange();
    // Returning to the live pair cancels a pending swap without rebuilding either slot.
    if (this.hasCurrentLoadout()) return false;
    const lo = this.settings.loadout;
    const need = [lo.primary, lo.secondary].map((id) => WEAPONS[id]?.model).filter(Boolean);
    if (!this.gunModels.has(need)) {
      const request = this._loadoutRequest = {};
      const cancelled = new Promise(resolve => { request.cancel = resolve; });
      try {
        request.ready = Promise.race([this.gunModels.ensure(need), cancelled]);
        await request.ready;
        // A failed download can resolve without a model. Keep the working pair until another selection.
        if (request !== this._loadoutRequest || !this.gunModels.has(need)) return false;
      } finally {
        if (request === this._loadoutRequest) this._loadoutRequest = null;
      }
    }
    // A manual retry may have restored a missing bot visual. Never simplify on a live frame.
    if ((!this.started || this.paused) && Bot.modelKeys.includes(need[0])) this.charTemplate?.prepareBotProp?.(need[0]);
    this.buildLoadout();
    prepareLoadout(this).catch(error => console.warn('View shader warmup skipped', error));
    return true;
  }

  _wireWeapon(w) {
    const a = this.audio;
    // Foley lands on the animation's frames (ReloadCues). A pending cue plays only while the action that
    // scheduled it still runs: a cancel, a new step, a death, a weapon switch or the end of the match drops it.
    let action = 0;
    const schedule = (cues) => {
      const state = w.state, token = ++action;
      const live = () => token === action && this.match.state !== 'ended' && this.player.alive && this.currentWeapon === w && w.state === state;
      for (const c of cues) a.play(c.name, { volume: c.volume, when: c.when, pitchVar: 0.02, reverb: FOLEY_REVERB, actionActive: live });
    };
    w.on('reloadStart', (type) => {
      if (type === 'shell') schedule(stepCues(w.stats, 'shell', w.stateDur));
      else {
        // The live rig decides the choreography: pistol or rifle, and which bolt action an empty reload shows.
        const rig = this.viewmodel?.rig?.weapon === w ? this.viewmodel.rig : null;
        const opts = rig ? { sidearm: !!rig.sidearm, action: rig.sidearm ? null : this.viewmodel._emptyAction(rig) } : undefined;
        schedule(reloadCues(w.stats, type, w.stateDur, opts));
      }
      a.click('cloth', null, 0.5);
      this.alertBots(this.player, 10, 'handling');
    });
    w.on('shellStart', () => schedule(stepCues(w.stats, 'shell', w.stateDur)));
    w.on('reloadEnd', () => { action++; });
    w.on('shellIn', () => this.viewmodel.shellInsert());
    w.on('pump', () => { schedule(stepCues(w.stats, 'pump', w.stateDur)); this._ejectShell(true, 0.18); });
    w.on('bolt', () => { schedule(stepCues(w.stats, 'bolt', w.stateDur)); this._ejectShell(false, w.stats.boltTime * 0.35); });
    w.on('dry', () => a.play(w.stats.pistol ? 'pistol_dry' : 'rifle_dry', { volume: 0.6 }));
    w.on('modeChange', () => a.play('switch', { volume: 0.5 }));
    w.on('equip', () => a.click('equip', null, 0.5));
    w.on('melee', () => a.click('cloth', null, 0.9));
  }

  _wirePlayerEvents() {
    const p = this.player;
    p.events.onLand = (fall) => {
      this.fpcam.land(fall);
      this.viewmodel.landY.impulse(-fall * 0.05);
      if (fall > 3) {
        const volume = Math.min(1.2, fall * 0.12);
        this.audio.footstep(null, this.level.surfaceAt(p.position), volume);
        this.alertBots(p, 10 * volume, 'movement');
      }
    };
    p.events.onStep = (surface, vol) => this.audio.footstep(null, surface, vol);
    p.events.onJump = () => this.audio.click('cloth', null, 0.6);
    p.events.onMantle = () => {
      this.audio.click('cloth', null, 0.9);
      this.audio.footstep(null, 'concrete', 0.5);
      this.alertBots(p, 8, 'movement');
    };
    p.events.onSlide = () => {
      this.audio.click('cloth', null, 1);
      this.fpcam.addTrauma(0.08);
      this.alertBots(p, 10, 'movement');
    };
  }

  // ------------------------------------------------------------------ match
  async _startWhenReady(modeKey, signal, deadline) {
    // Bound the whole launch, including a choice made during bot preparation.
    // Downloads remain shared so cancelling this attempt doesn't discard work.
    let timer, abort;
    const stop = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new DOMException('Match assets are still loading. Try again.', 'TimeoutError')), deadline - performance.now());
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
    });
    try {
      if (this._probeJob) {
        this._probeWaiters = (this._probeWaiters ?? 0) + 1;
        try { await Promise.race([this._probeWork, stop]); } finally { this._probeWaiters--; }
      }
      if (needsBots(modeKey)) {
        if (!this._rigsReady) {
          this._rosterWaiters++;
          try {
            // A background task may already have yielded in this microtask.
            do { await Promise.race([this._prepareRigs(), stop]); } while (!this._rigsReady);
          } finally { this._rosterWaiters--; }
        }
        if (this.pendingPropKeys?.length) {
          const current = () => !signal?.aborted && performance.now() < deadline;
          await Promise.race([prepareStreamedProps(this, current, deadline), stop]);
          signal?.throwIfAborted();
          if (!current()) throw new DOMException('Match preparation timed out', 'TimeoutError');
        }
      }
      do {
        if (this._loadoutRequest) await Promise.race([this._loadoutRequest.ready, stop]);
        // Pointer lock loss is dispatched as a task. Give a queued Escape
        // time to cancel before a download's microtasks can create the roster.
        if (signal) await Promise.race([new Promise(resolve => setTimeout(resolve, 0)), stop]);
      } while (this._loadoutRequest);
      return this.startMatch(modeKey, signal, deadline);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  startMatch(modeKey, signal, deadline = performance.now() + 30000) {
    signal?.throwIfAborted();
    if (this.match.state === 'preparing') throw new DOMException('Match already preparing', 'InvalidStateError');
    const needsRoster = needsBots(modeKey) && (!this._rigsReady || this.pendingPropKeys?.length);
    if (needsRoster || this._loadoutRequest || this._probeJob) return this._startWhenReady(modeKey, signal, deadline);
    return this._beginMatch(modeKey, signal, deadline);
  }

  _beginMatch(modeKey, signal, deadline = Infinity) {
    // Effects in flight still point at the old roster. Never resume their
    // timers in the next round, including after leaving through the menu.
    if (this.ballistics?.bullets) this.ballistics.bullets.length = 0;
    for (const { mesh } of this.grenadeObjs) mesh.removeFromParent();
    this.grenadeObjs.length = 0;
    this.smoke?.clear();
    this._pendingShells.length = 0;
    this.effects?.reset?.();
    this.glass?.reset();
    // Check synchronous work too. A deadline timer cannot run during assembly.
    const check = () => {
      signal?.throwIfAborted();
      if (performance.now() >= deadline) throw new DOMException('Match setup timed out', 'TimeoutError');
    };
    let showing = false;
    const fail = error => {
      if (!this.started) {
        // Match.start can already have published the roster before throwing.
        this.match.state = 'preparing';
        this.match.abandon();
        if (showing) {
          try { this.hud.show(false); } catch { /* Preserve the launch error. */ }
        }
      }
      throw error;
    };
    try {
      // Only a cancellable menu launch can yield during actor construction.
      // The benchmark and direct simulation calls use synchronous assembly.
      const schedule = signal && needsBots(modeKey) && this.paused && !this.started && !this._benchRunning
        ? steps => assembleRoster(this, steps, signal, deadline) : undefined;
      const conditions = !this._benchRunning && modeKey !== 'range';
      const upload = () => {
        check();
        const ready = prepareRoster(this, signal, deadline);
        if (!conditions) return ready;
        // After the roster textures, so this draw never uploads them in one task.
        const spawn = () => {
          check();
          prepareSpawnView(this);
        };
        return ready ? ready.then(spawn) : spawn();
      };
      const uploads = watchPreparation(this, 'rosterSetup', () => {
        if (conditions) this.level?.beginConditions?.();
        const pending = this.match.start(modeKey, schedule);
        return pending?.then ? pending.then(() => watchPreparation(this, 'rosterSetup', upload)) : upload();
      });
      const activate = () => {
        check();
        if (uploads) {
          // Keep held keys without replaying menu motion or completed taps.
          this.input.consumeMouse();
          this.input.endFrame();
          this.input.resetSprintTaps();
        }
        showing = true;
        this.hud.show(true);
        this.perf?.timing.newMatch();
        this.match.state = 'live';
        this.started = true;
        this.squadCalls?.start();
      };
      if (!uploads) return activate();
      this.match.state = 'preparing';
      return uploads.then(activate).catch(fail);
    } catch (error) {
      fail(error);
    }
  }

  spawnPlayer() {
    const sp = this.match.pickSpawn(this.player);
    if (!sp) {
      this.respawnTimer = 0.25 - (Game.RESPAWN_AUTO - Game.RESPAWN_MIN);
      return;
    }
    this._pendingShells.length = 0;
    this.audio?.cancelPendingActions?.();
    this.renderer.damagePulse = this.renderer.ads = 0;
    this.player.spawn(sp.pos, sp.yaw);
    this._leanToggle = 0;
    for (const w of this.inventory) w.resetForSpawn();
    this.breath = 1;
    const explore = this.mode.key === 'explore';
    this.grenades = explore ? 0 : 2;
    this.smokes = explore ? 0 : 1;
    this.slot = 0;
    this.currentWeapon = explore ? null : this.inventory[0];
    if (this.viewmodel.reloading) this.viewmodel.endReload();
    // Reset interrupted actions on the cached primary, including a pending
    // swap or scope. Explore never equips it or presents a foreground pass.
    this.viewmodel.setWeapon(this.inventory[0], true);
    if (explore) {
      this.viewmodel.holder.visible = false;
      this.viewmodel.laserDot.visible = false;
      this.player.spawnProtect = 0;
    } else this.currentWeapon.equip();
    this.deathInfo = null;
    this.cook = null;
    this._adsToggle = false;
    this.input.sprintTap = false;
    this.input.resetSprintTaps?.();
    this.input.inspectWeapon = null;
    this.input.returnAction = null;
    this.hud.prompt('');
    this.aimRecoil.reset();
    if (this.mode.range) this.mode.range.minHalfWidth = sp.minHalfWidth;
    this.fpcam.resetForSpawn(sp.minHalfWidth);
    this.hud.onSpawn?.();
  }

  addBot(team) {
    const bot = new Bot(this, team, this.settings.botDifficulty);
    bot.model = this.charTemplate.instance(team);
    // Prepare the respawn handoff here so the first live frame never clones a roster of skeletons.
    bot.spareModel = this.charTemplate.instance(team);
    bot.spareModel.root.visible = false;
    // Three visits invisible subtrees during every world matrix update.
    // Bot.spawn attaches the spare when it becomes the live model.
    // Register both models before any material or scene hook can fail so
    // cancellation and errors can release their owned geometry and skeletons.
    this.bots.push(bot);
    this.actors.push(bot);
    this.renderer.scene.add(bot.model.root);
    for (const { root } of [bot.model, bot.spareModel]) {
      root.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) this.materials.applyIndoor(m); });
    }
    return bot;
  }

  spawnBot(bot) {
    const sp = this.match.pickSpawn(bot);
    if (!sp) { bot.respawnTimer = 0.25; return; }
    const p = this.nav.closest(sp.pos) ?? sp.pos;
    if (!bot.agent) bot.agent = this.nav.addAgent(p);
    bot.agent.queryFilterType = this.nav.teamFilter?.(bot.team, this.mode.teams) ?? 0;
    bot.spawn(p, sp.yaw);
    bot.model.attachWeapon(bot);
  }

  alertBots(source, radius, kind = 'shot') {
    const pos = source.position;
    for (const b of this.bots) {
      if (b === source || !b.alive) continue;
      if (b.position.distanceToSquared(pos) < radius * radius) b.hear(source, pos, kind, radius);
    }
  }

  // ------------------------------------------------------------------ combat hooks
  onBulletImpact(point, normal, surface, dir, bullet, exit = false) {
    const own = bullet?.owner === this.player;
    // Metal looks and sounds by its weight: sheet is holed, plate dents.
    const weight = surface === 'metal' && dir ? this._metalWeight(point, dir) : undefined;
    // One roll decides a ricochet for both its whine and its spark streak.
    const ricochet = !exit && !!dir && !!normal && Math.random() < ricochetChance(ricochetPropensity(surface), dir.dot(normal), own);
    this.effects.impact(point, normal, surface, dir, { weight, ricochet, exit });
    if (exit || point.distanceTo(this.player.position) > 46) return;
    const audio = this.audio;
    if (!audio.bulletImpact) return audio.impact?.(point, surface);
    audio.bulletImpact(point, surface, { normal, dir, own, weight, ricochet });
  }

  // How heavy a metal surface sounds: a collider's own `weight` tag if it
  // has one, otherwise judged from the box collider at the hit.
  _metalWeight(point, dir) {
    const hit = this.physics.raycast?.(_metalProbe.copy(point).addScaledVector(dir, -0.05), dir, 0.1, G.WORLD);
    return hit?.data?.weight ?? metalWeight(hit?.collider?.halfExtents?.());
  }

  onActorHit(actor, dmg, attacker, info) {
    if (!actor.alive) return;
    if (this.mode.teams && attacker && actor !== attacker && attacker.team === actor.team && !this.mode.friendlyFire) return;
    const dealt = actor.takeDamage(dmg, attacker, info);
    if (attacker === this.player && !(dealt > 0) && actor !== this.player && isProtected(actor)) {
      // The hit landed on a fresh spawn. Say so once per frame, without a hit's score or sound.
      if (this._lastShieldFrame !== this.frame) this.audio.ui('shield');
      this._lastShieldFrame = this.frame;
      this.hud.hitmarker('shield');
      return;
    }
    if (attacker === this.player && dealt > 0 && actor !== this.player) {
      const kill = !actor.alive;
      const ms = this.matchStats;
      // One confirm per frame (shotgun pellets would otherwise machine-gun the hit sound).
      const sameFrame = this._lastHitFrame === this.frame;
      this._lastHitFrame = this.frame;
      if (!sameFrame && info.type !== 'grenade' && info.type !== 'melee') ms.hits++;
      if (info.headshot) ms.headshots += sameFrame ? 0 : 1;
      ms.damage += dealt;
      this.hud.hitmarker(kill ? 'kill' : info.headshot ? 'head' : 'hit');
      if (kill) {
        this.audio.ui(info.headshot ? 'headkill' : 'kill');
        // Kill punch: tiny upward camera nudge + shake, enough to feel it without losing aim.
        this.fpcam.addKick(-0.006, 0, (Math.random() - 0.5) * 0.012);
        this.fpcam.addTrauma(0.07);
      } else if (!sameFrame) this.audio.ui(info.headshot ? 'headshot' : 'hit');
    }
    if (this.audio.has('imp_flesh') && info.point && info.point.distanceTo(this.player.position) < 30) this.audio.play('imp_flesh', { pos: info.point, volume: 0.35 });
    // Blood decal on wall behind.
    if (info.point && info.dir && Math.random() < 0.5) {
      const hit = this.physics.raycast(info.point, info.dir, 3, G.WORLD);
      if (hit) this.effects.decals.blood.add(hit.point, hit.normal);
    }
  }

  onPlayerDamaged(amount, attacker, info) {
    this.renderer.setDamage(Math.min(1, amount / 40));
    this.fpcam.addTrauma(Math.min(0.35, amount / 100));
    // Flinch: pushes view away from the hit direction a little (aim punch).
    this.fpcam.addKick(rand(0.01, 0.03), rand(-0.02, 0.02), rand(-0.03, 0.03));
    const src = info.origin || attacker?.position;
    if (src && attacker !== this.player) this.hud.damageFrom(src, amount);
    this.audio.ui('hurt');
  }

  onSuppressed(amt) {
    this.fpcam.addTrauma(0.05 * amt);
    this.renderer.setDamage(0.05 * amt);
  }

  onActorKilled(victim, killer, info) {
    notifyAllyLoss(this, victim);
    this.match.onKill(victim, killer, info);
    if (victim === this.player) {
      this.deathInfo = {
        killer, weapon: info.weapon ? (WEAPONS[info.weapon]?.name ?? info.weapon) : info.type === 'grenade' ? 'Frag Grenade' : info.type === 'fall' ? 'Fall damage' : 'Melee',
        headshot: info.headshot, distance: info.distance ?? (killer ? killer.position.distanceTo(victim.position) : 0),
        killerHp: killer && killer !== victim ? Math.max(1, Math.ceil(killer.health)) : 0,
      };
      // Quick respawn: deploy allowed after RESPAWN_MIN, automatic at RESPAWN_AUTO.
      this.respawnTimer = Game.RESPAWN_MIN;
      // Dying with a cooked frag drops it.
      if (this.cook != null) {
        this.grenades--;
        this.throwGrenade(victim, victim.position.clone().setY(victim.position.y + 1), null, Math.max(0.05, Game.FUSE - this.cook));
        this.grenadeObjs[this.grenadeObjs.length - 1].vel.set(0, 1, 0);
        this.cook = null;
        this.hud.prompt('');
      }
      this.deathTime = this.time;
      this.player.velocity.set(0, 0, 0);
      this.audio.ui('hurt');
    }
  }

  // ------------------------------------------------------------------ grenades
  throwSmoke(owner, from, to = null) {
    const inventory = owner === this.player ? this : owner;
    if (!(inventory.smokes > 0)) return false;
    this.throwGrenade(owner, from, to, 1.55, true);
    inventory.smokes--;
    return true;
  }

  throwGrenade(owner, from, to, fuse = 3.2, smoke = false) {
    const dir = to ? to.clone().sub(from) : null;
    let vel;
    if (owner === this.player) {
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.renderer.camera.quaternion);
      vel = f.multiplyScalar(17).add(new THREE.Vector3(0, 3.5, 0)).add(this.player.velocity.clone().multiplyScalar(0.6));
    } else {
      // Ballistic arc to target (45° launch, solve speed).
      const flat = Math.hypot(dir.x, dir.z);
      const g = 9.81, ang = 40 * DEG;
      const v = Math.sqrt((g * flat * flat) / (2 * Math.cos(ang) ** 2 * Math.max(0.5, flat * Math.tan(ang) - dir.y)));
      const h = new THREE.Vector3(dir.x, 0, dir.z).normalize();
      vel = h.multiplyScalar(Math.cos(ang) * Math.min(v, 22)).add(new THREE.Vector3(0, Math.sin(ang) * Math.min(v, 22), 0));
    }
    const mesh = new FlightProp(smoke, vel);
    mesh.position.copy(from);
    this.renderer.scene.add(mesh);
    this.grenadeObjs.push({ mesh, vel, owner, fuse, smoke, bounces: 0 });
    this.audio.click('cloth', owner === this.player ? null : from, 0.8);
    owner.model?.playUpper?.('throw');
  }

  _updateGrenades(dt) {
    this.smoke?.update(dt);
    for (let i = this.grenadeObjs.length - 1; i >= 0; i--) {
      const g = this.grenadeObjs[i];
      g.fuse -= dt;
      g.vel.y -= 9.81 * dt;
      const step = g.vel.clone().multiplyScalar(dt);
      const len = step.length();
      let hit = null;
      if (len > 1e-5) {
        const dir = step.clone().divideScalar(len);
        // A thrown grenade goes through a window, breaking it.
        this.glass?.pierce(g.mesh.position, dir, len + 0.05);
        hit = this.physics.raycast(g.mesh.position, dir, len + 0.05, G.WORLD);
        if (hit && this.glass?.passable(hit.data)) hit = null;
        if (hit) {
          g.mesh.position.copy(hit.point).addScaledVector(hit.normal, 0.06);
          const vn = hit.normal.clone().multiplyScalar(g.vel.dot(hit.normal));
          g.vel.sub(vn).multiplyScalar(0.6).addScaledVector(vn, -0.35);
          if (g.bounces++ < 4 && vn.length() > 1) this.audio.impact(hit.point, 'metal');
        } else g.mesh.position.add(step);
      }
      g.mesh.tumble?.(dt, g.vel, hit);
      if (g.fuse <= 0) {
        // Consume before dispatch. A failure partway through the effect
        // must never replay the explosion on the next frame or on Retry.
        this.grenadeObjs.splice(i, 1);
        this.renderer.scene.remove(g.mesh);
        if (g.smoke) this.smoke.add(g.mesh.position, g.mesh.settled ? g.mesh : null);
        else this.explode(g.mesh.position.clone(), g.owner);
      }
    }
  }

  explode(pos, owner) {
    this.effects.explosion(pos);
    this.glass?.explosion(pos);
    this.audio.explosion(pos);
    const pd = pos.distanceTo(this.player.position);
    const near = clamp(1 - pd / 25, 0, 1);
    this.fpcam.addTrauma(near * 0.9);
    this.fpcam.dip.impulse(-near * 2.5);
    if (this.player.alive) {
      this.audio.concussion(clamp(1 - pd / 14, 0, 1));
      if (pd < 10) this.hud.flash(clamp(1 - pd / 10, 0, 1) * 0.55);
    }
    for (const a of this.actors) {
      if (!a.alive) continue;
      const c = a.center;
      const d = c.distanceTo(pos);
      if (d > 8) continue;
      if (!this.physics.lineOfSight(pos.clone().setY(pos.y + 0.3), c)) continue;
      const dmg = d < 3.5 ? 150 : 150 * (1 - (d - 3.5) / 4.5);
      if (this.mode.teams && owner && a !== owner && a.team === owner.team) continue;
      this.onActorHit(a, Math.round(dmg), owner, { type: 'grenade', point: c, origin: pos.clone(), dir: c.clone().sub(pos).normalize(), weapon: null, distance: owner ? owner.position.distanceTo(a.position) : 0 });
    }
    this.alertBots({ position: pos }, 50, 'ambient');
  }

  // ------------------------------------------------------------------ player weapon
  _ejectShell(big = false, delay = 0) {
    const vm = this.viewmodel;
    if (!vm.rig) return;
    if (delay > 0) {
      this._pendingShells.push({ due: this.time + delay, big, rig: vm.rig });
      return;
    }
    const p = vm.worldPoint(vm.rig.eject);
    if (!p) return;
    const cam = this.renderer.camera;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    // Handguns throw their brass up and to the right, over the shooter's shoulder, so it arcs through the frame.
    const pistol = this.currentWeapon?.stats.pistol;
    const v = right.multiplyScalar(pistol ? rand(1.6, 2.4) : rand(2.2, 3.4)).addScaledVector(up, pistol ? rand(2.2, 3.0) : rand(1.2, 2.2)).add(this.player.velocity);
    this.effects.shells.spawn(p, v, big);
  }

  _updateShells() {
    // Delayed visual cues belong to one rig and the simulation clock. A wall
    // timer can outlive a pause, a model change, or even the whole match.
    for (let i = this._pendingShells.length - 1; i >= 0; i--) {
      const cue = this._pendingShells[i];
      const active = this.player.alive && cue.rig === this.viewmodel.rig;
      if (active && cue.due > this.time) continue;
      this._pendingShells.splice(i, 1);
      if (active) this._ejectShell(cue.big);
    }
  }

  // Input is resolved before the render camera updates. Use this tick's eye,
  // including the current lean and any low ceiling over a stance transition.
  _actionOrigin() {
    const origin = this.player.eyePosition.clone();
    this.player.constrainEye(origin);
    return origin;
  }

  // Every handgun shot leaves a small puff at the muzzle and a wisp from the ejection port (rifles only smoke
  // after sustained fire, below). Same lit world smoke pool, so no new draw state.
  _sidearmSmoke(muzzle, fwd, suppressed) {
    const smoke = this.effects.smoke, m = SIDEARM_SMOKE.muzzle, w = SIDEARM_SMOKE.port;
    const vel = this.player.velocity;
    const push = rand(m.forward[0], m.forward[1]) * (suppressed ? 0.4 : 1);
    smoke.spawn({
      x: muzzle.x + fwd.x * 0.05, y: muzzle.y + fwd.y * 0.05, z: muzzle.z + fwd.z * 0.05,
      vx: vel.x + fwd.x * push + rand(-0.08, 0.08), vy: rand(m.vy[0], m.vy[1]) + fwd.y * push, vz: vel.z + fwd.z * push + rand(-0.08, 0.08),
      life: rand(m.life[0], m.life[1]), size0: m.size0, size1: m.size1, alpha: m.alpha * (suppressed ? 0.7 : 1), drag: m.drag, color: [0.88, 0.88, 0.86],
    });
    const port = this.viewmodel.rig && this.viewmodel.worldPoint(this.viewmodel.rig.eject);
    if (port) smoke.spawn({
      x: port.x, y: port.y, z: port.z, vx: vel.x + rand(-0.05, 0.05), vy: rand(w.vy[0], w.vy[1]), vz: vel.z + rand(-0.05, 0.05),
      life: rand(w.life[0], w.life[1]), size0: w.size0, size1: w.size1, alpha: w.alpha, drag: w.drag, color: [0.85, 0.85, 0.84],
    });
  }

  _playerFire(shot) {
    const w = this.currentWeapon, s = w.stats, p = this.player;
    this.matchStats.shots++;
    const cam = this.renderer.camera;
    const origin = this._actionOrigin();
    // Bullets follow the true aim (player yaw/pitch), never the visual layers on the camera (kick spring,
    // shake, head-bob curves): the punch is felt, not a hidden aim offset.
    const cp = Math.cos(p.pitch);
    const fwd = new THREE.Vector3(-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp);
    const spread = shot.spread ?? w.currentSpread(Math.hypot(p.velocity.x, p.velocity.z) / 4.6, !p.grounded, p.crouching && !p.sliding);
    const muzzleW = this.viewmodel.worldPoint(this.viewmodel.rig.muzzle)?.sub(cam.position).add(origin) || origin;
    // Only wait on shots actually started. An exception during an immediate
    // contact can leave the rest of a batch unlaunched.
    const practice = this.mode.range?.begin(0);
    for (let i = 0; i < shot.pellets; i++) {
      const d = applySpread(fwd, spread);
      if (practice) practice.pending++;
      this.ballistics.fire(p, origin, d, s, { tracer: shot.pellets > 1 ? i < 2 : (w.shotIndex % 3 === 1), pellet: shot.pellets > 1, tracerFrom: muzzleW, practice });
    }
    // True recoil: eased into the aim by AimRecoil (stance/ADS/attachments already applied in Weapon._fire).
    this.aimRecoil.add(shot.pitch, shot.yaw);
    // Keep the visual camera response coupled to the motion of the rig.
    // Spring3 takes velocity, not an angle. Give the pitch a short accent
    // without amplifying sideways jitter or changing the player's aim.
    const kickScale = Math.sqrt(s.kick) * (1 - w.adsT * 0.72) * (this.settings.reduceMotion ? 0.4 : 1);
    // The full-screen overlay already magnifies camera travel with the world.
    const pitchSpeed = this.settings.reduceMotion ? 0.047 * kickScale
      : Math.min(0.34, 0.24 * Math.sqrt(s.kick)) * (s.overlay ? 1 - w.adsT * 0.6 : 1);
    const side = shot.yaw / Math.max(1e-4, Math.abs(shot.pitch) + Math.abs(shot.yaw));
    if (s.pistol) {
      // Handguns: a short, sharp head punch with a roll accent (SidearmKick.CAM), back within ~200 ms.
      // Purely visual, like the rest of the spring: bullets and AimRecoil are unchanged.
      const k = Math.sqrt(s.kick) * (1 - w.adsT * (1 - SIDEARM_CAM.aimed)) * (this.settings.reduceMotion ? 0.2 : 1);
      this.fpcam.addKick(camImpulse(SIDEARM_CAM.pitch) * k, side * 0.01 * kickScale,
        camImpulse(SIDEARM_CAM.roll) * k * rand(-0.5, 1) - side * 0.014 * kickScale);
    } else if (s.cam) this.fpcam.addKick(...rifleCamKick(s.cam, w.adsT, side, this.settings.reduceMotion)); // per-gun punch (AK)
    else this.fpcam.addKick(pitchSpeed, side * 0.01 * kickScale, -side * 0.014 * kickScale);
    this.viewmodel.onFire(shot);
    // Audio: sampled shot (near) with pitch variance; procedural low layer for punch.
    const key = s.sample + '_near';
    if (this.audio.has(key)) {
      const sup = s.suppressed;
      this.audio.play(key, { volume: sup ? 0.32 : 0.95, pitch: (s.samplePitch ?? 1) * (sup ? 1.12 : 1), pitchVar: 0.04, reverb: sup ? 0.12 : 0.4 });
      if (sup) this.audio.gunshot({ ...s.sound, volume: 0.6 }, null);
      else this.audio.gunshot({ ...s.sound, volume: 0.35, mech: 0.6 }, null);
    } else this.audio.gunshot(s.sound, null);
    // World muzzle light (lights up the surroundings). A handgun's is a shorter, harder pop.
    if (!s.suppressed) {
      const pop = s.pistol ? SIDEARM_FLASH : null;
      this.effects.flashLight(muzzleW.clone().addScaledVector(fwd, 0.3), (pop?.world ?? 18) * flashProfile(s.att.muzzle).light, pop?.worldDur ?? 0.05, { worldOnly: true });
    }
    if (!s.tube && !(s.modes[0] === 'bolt')) this._ejectShell(false, 0.012);
    if (s.pistol) this._sidearmSmoke(muzzleW, fwd, s.suppressed);
    p.lastFiredTime = this.time - (shot.age ?? 0);
    this.alertBots(p, s.suppressed ? 18 : 80);
    // Muzzle smoke after sustained fire.
    if (w.shotIndex > 6 && Math.random() < 0.3) this.effects.smoke.spawn({ x: muzzleW.x, y: muzzleW.y, z: muzzleW.z, vy: 0.4, life: 1.5, size0: 0.05, size1: 0.35, alpha: 0.1, drag: 2, color: [0.9, 0.9, 0.9] });
  }

  _meleeHit() {
    const p = this.player, cam = this.renderer.camera;
    const origin = this._actionOrigin();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    for (const b of this.bots) {
      if (!b.alive || (this.mode.teams && b.team === p.team)) continue;
      const to = b.center.sub(origin);
      const d = to.length();
      if (d > 2.2) continue;
      if (to.normalize().dot(fwd) < 0.7) continue;
      // Backstab if behind the bot.
      const bf = new THREE.Vector3(-Math.sin(b.yaw), 0, -Math.cos(b.yaw));
      const back = bf.dot(new THREE.Vector3(fwd.x, 0, fwd.z).normalize()) > 0.5;
      this.onActorHit(b, back ? 100 : 55, p, { type: 'melee', point: b.center, dir: fwd, weapon: null, distance: d });
      this.audio.play('imp_flesh', { volume: 0.9 });
      this.fpcam.addTrauma(0.15);
      return;
    }
    const hit = this.physics.raycast(origin, fwd, 2, G.WORLD);
    if (hit) { this.effects.impact(hit.point, hit.normal, hit.data.surface || 'concrete', fwd); this.audio.impact(hit.point, hit.data.surface); this.fpcam.addTrauma(0.1); }
  }

  /** Lean direction for this tick: -1 left, 0 upright, 1 right. */
  _lean(inp) {
    const hold = this.settings.leanMode === 'hold';
    this._leanToggle = hold ? 0 : leanInput(inp, this._leanToggle ?? 0, false);
    return hold ? leanInput(inp, 0, true) : this._leanToggle;
  }

  // Runs after the movement tick, so a lean tapped while sprinting is dropped too.
  _settleLean() {
    if (this._leanToggle && endsLean(this.player)) this._leanToggle = 0;
  }

  requestInspect() {
    const w = this.currentWeapon;
    if (!w || !this.player.alive || this.viewmodel.holstering || this.cook != null) return;
    if (w.state === 'inspect' || this.input.inspectWeapon === w) {
      this.input.inspectWeapon = null;
      w.cancelInspect();
      return;
    }
    // Opening from the menu can coincide with a draw or reload. Queue only
    // for this particular model and yield to any new action in the meantime.
    this._adsToggle = false;
    this.input.inspectWeapon = w;
  }

  switchSlot(i) {
    if (!this.currentWeapon || !this.inventory[i] || !this.player.alive) return;
    if (i !== this.slot) this.input.returnAction = this.input.inspectWeapon = null;
    if (this.viewmodel.holstering) {
      this.viewmodel.reverseHolster(i === this.slot);
      return;
    }
    if (i === this.slot) return;
    this.input.sprintTap = false;
    this.currentWeapon.cancelReload();
    if (this.currentWeapon.state === 'reload') this.currentWeapon._setState('idle');
    // Holster (lower-out) first, then swap; the new weapon's equip plays the draw.
    this.currentWeapon._setState('equip', 1); // no firing / ADS while lowering
    this.viewmodel.holster((cancelled) => {
      if (cancelled) { this.currentWeapon._setState('idle'); return; }
      this.slot = i;
      this.currentWeapon = this.inventory[i];
      this.viewmodel.setWeapon(this.currentWeapon);
      this.currentWeapon.equip();
    });
  }

  // ------------------------------------------------------------------ main loop
  update(dt) {
    if (!(dt > 0)) dt = 0; // never step backwards (slow first frame / clock skew)
    // Only the lobby may draw while the probe warm-up is still running.
    if (this._probeJob && (this.started || !this.paused || !this.menu?.isOpen)) this.finishProbes();
    // The scope and lighting probe can draw during viewmodel.update, before the composer runs.
    if (!window.__qaSkipRender) this.renderer.renderer.info.reset();
    const inp = this.input, p = this.player, s = this.settings;
    const timing = this.perf?.timing;
    const live = !this.paused && this.started;
    const m = inp.consumeMouse();
    const swayMouse = this._swayMouse.set(0, 0);
    if (!live || !p.alive) {
      inp.sprintTap = false;
      inp.returnAction = null;
    }
    // The menu, focus loss and death all release a latched lean.
    if (!live || !p.alive || inp.wasCleared) this._leanToggle = 0;
    // Focus loss releases held keys without a deliberate throw, even across a quick relock.
    if (inp.wasCleared && this.cook != null) {
      this.cook = null;
      this.hud.prompt('');
    }
    if (inp.justReleased('scoreboard')) this.hud.scoreboard(false);
    // Assembly and uploads can be cancelled between batches. Leave
    // both the match clock and its first presented pose untouched.
    if (this.match?.state === 'preparing') { inp.endFrame(); return; }

    // A live match has one clock. Hold perception deadlines, physics and
    // animation together, while draining input even on a quick relock.
    if (this.started && this.paused && !this._benchRunning && this.match?.state === 'live') {
      const r = this.renderer;
      if (!this._pausedFrame) {
        this.audio.pausePendingActions?.();
        this.squadCalls?.stop();
        this.hud.update(0);
        this.audio.setMuffle(0.75, 0);
        this.adaptive?.update(false);
        this._pausedFrame = true;
      }
      // Keep the last image under the menu. A resize clears the canvas,
      // and an explicit performance capture needs a fresh rendered frame.
      if (!window.__qaSkipRender && (this._pauseSize !== r.internalSize || this.perf?._waiters?.length)) {
        if (timing) timing.phase = 'render';
        if (this.mode.range || this.mode.key === 'explore') this.fpcam.resizeWorld(this.mode.range?.minHalfWidth, true);
        this.fpcam.updateViewProjection(this.currentWeapon);
        withPausedSleeves(this.viewmodel.rig, r.viewCamera, () => {
          r.render(0, p.alive ? clamp(1 - p.health / 40, 0, 1) : 0.6, this.viewmodel.holder.visible);
        });
        this._pauseSize = r.internalSize;
      }
      inp.endFrame();
      return;
    }
    if (this._pausedFrame) {
      this._pausedFrame = false;
      this._pauseSize = null;
      this._homeSize = null;
      this.renderer.resetFrameTiming?.();
      this.hud.resetFrameTiming?.();
      if (this.adaptive) this.adaptive.last = 0;
    }
    this.time += dt;
    this.frame++;
    if (live) {
      // A live reset uses the equipped pair. Don't wait for a pending menu
      // selection or schedule a late reset that could launch over another mode.
      if (this.mode.range && inp.justPressed('interact')) {
        this._beginMatch('range');
        // Unlike menu starts, a live reset can share a frame with a jump or prone tap.
        p.settleSpawn();
      }
      this.match.update(dt);
      const w = this.currentWeapon;
      const explore = this.mode.key === 'explore';
      if (explore) {
        // Walk with the normal collision, stance, jump and mantle controller.
        // Inputs for a held item must have no effect on movement or zoom.
        if (inp.justPressed('interact') || p.position.y < -50) {
          this.spawnPlayer();
          p.settleSpawn();
        }
        p.look(m.x, s.invertY ? -m.y : m.y, s.sensitivity);
        p.update(dt, movementCommand(inp, true, false, this._lean(inp)), null);
        this._settleLean();
      } else if (p.alive) {
        // Match centre-screen travel per mouse count to the displayed view.
        // A picture-in-picture lens has its own projection. Blend to its
        // inverse magnification without filtering or delaying mouse input.
        const camera = this.renderer.camera;
        const hipFov = this.fpcam.hipFov; // Match the base projection of the displayed frame.
        // FPCamera stops updating the projection within 0.01° of its target.
        const zoomK = camera.fov < hipFov - 0.01 ? Math.tan(camera.fov * DEG / 2) / Math.tan(hipFov * DEG / 2) : 1;
        const gain = w.stats.scope && !w.stats.overlay && w.adsT > 0.16
          ? zoomK + (1 / w.lensZoom() - zoomK) * lensBlend(w.adsT) : zoomK;
        const sens = s.sensitivity * gain * (1 + (s.adsSensMult - 1) * w.adsT);
        const pitchBefore = p.pitch, yawBefore = p.yaw;
        p.look(m.x, s.invertY ? -m.y : m.y, sens);
        // Follow the turn accepted after zoom, inversion and pitch limits. Scope drift and kick come later.
        const pitchDelta = p.pitch - pitchBefore, yawDelta = p.yaw - yawBefore;
        swayMouse.set(-yawDelta / SWAY_RAD_PER_COUNT, -pitchDelta / SWAY_RAD_PER_COUNT);
        // Player pulling against recoil reduces the part that would settle back by itself.
        this.aimRecoil.look(pitchDelta, yawDelta);

        // Sniper scope sway + hold breath.
        if (w.stats.overlay && w.adsT > 0.8) {
          const holding = inp.is('sprint');
          if (holding && this.breath > 0) this.breath = Math.max(0, this.breath - dt / 5);
          else this.breath = Math.min(1, this.breath + dt / 4);
          const amp = (holding && this.breath > 0 ? 0.08 : 1) * 0.22 * DEG * (w.stats.sway ?? 1) * (p.crouching ? 0.6 : 1);
          p.yaw += Math.cos(this.time * 0.9) * amp * dt * 2.2;
          p.pitch += Math.sin(this.time * 1.7) * amp * dt * 2.2;
        }

        if (inp.justPressed('inspect')) this.requestInspect();
        if (!s.toggleAds) this._adsToggle = false;
        else if (inp.justPressed('aim')) this._adsToggle = !this._adsToggle;
        // A reversal finishes in the view update. Consume its last tap on the
        // first free frame, unless a new action has superseded it.
        const clicked = inp.justPressed('fire'), reload = inp.justPressed('reload');
        const pending = !this.viewmodel.holstering && w.state === 'idle' && !p.mantle
          && !clicked && !reload ? inp.returnAction : null;
        if (!this.viewmodel.returningToSlot || p.mantle) inp.returnAction = null;
        // An intentional tap must survive the sprint-out transition even when Shift
        // stays down. Drop it on focus loss, a slot change or any unrelated action.
        const pressed = clicked || pending === 'fire', firing = inp.is('fire');
        if (w.state !== 'idle' || p.mantle || w.ammo <= 0 || !w.sprintLock) inp.sprintTap = false;
        else if (pressed) inp.sprintTap = true;
        // Movement command.
        const allowSprint = !pressed && !firing && !inp.sprintTap && !(w.stats.overlay && w.adsT > 0.5);
        const cmd = movementCommand(inp, allowSprint, s.toggleAds ? this._adsToggle : inp.is('aim'), this._lean(inp));
        p.update(dt, cmd, w);
        this._settleLean();
        p.regen(dt);
        if (p.health < 35) {
          this._hb = (this._hb ?? 0) - dt;
          if (this._hb <= 0) { this.audio.heartbeat(1 - p.health / 50); this._hb = 0.55 + p.health / 70; }
        }

        // Weapon actions.
        // Resolve the final request before a transient switch can cancel another action.
        const slot = m.wheel ? 1 - this.slot : inp.lastPressedIndex(SLOT_ACTIONS);
        if (slot !== -1) this.switchSlot(slot);
        // The reversal replays this click itself. Don't also latch it in the weapon.
        const deferred = this.viewmodel.returningToSlot && !p.mantle && (clicked || reload);
        if (deferred) inp.returnAction = clicked ? 'fire' : 'reload';
        if (inp.justPressed('fireMode')) w.cycleMode();
        const interrupt = inp.justPressed('melee') || inp.justPressed('grenade') || inp.justPressed('smoke') || this.cook != null;
        if (interrupt) w.cancelInspect();
        if (inp.inspectWeapon) {
          if (inp.inspectWeapon !== w || interrupt || pressed || firing || reload || pending ||
              cmd.aim || p.sprinting || p.mantle || this.viewmodel.holstering) inp.inspectWeapon = null;
          else if (w.state === 'idle' && !w.burstLeft) {
            inp.inspectWeapon = null;
            w.inspect();
          }
        }
        if (inp.justPressed('laser') && w.stats.beam) { w.laserOn = !w.laserOn; this.audio.play('switch', { volume: 0.4 }); }
        if (inp.justPressed('melee')) w.melee();
        // Contact follows the live animation clock, so a pause freezes it and a switch cancels it.
        if (w.state === 'melee' && w.stateTime < 0.16 && w.stateTime + dt >= 0.16) this._meleeHit();
        const smoke = inp.justPressed('smoke') && this.smokes > 0 && this.cook == null &&
          !inp.justPressed('grenade') && w.state === 'idle' && !p.mantle;
        if (smoke) {
          const from = this._actionOrigin();
          from.y -= 0.1;
          this.throwSmoke(p, from);
          this.viewmodel.releaseThrow();
        }
        // Frag: press pulls the pin, holding cooks it, release throws (fuse keeps counting).
        if (inp.justPressed('grenade') && this.grenades > 0 && w.state !== 'melee' && this.cook == null) {
          this.cook = 0;
          this.audio.play('switch', { volume: 0.45, pitch: 1.4 });
        }
        if (this.cook != null) {
          this.cook += dt;
          const left = Game.FUSE - this.cook;
          if (!inp.is('grenade') || left <= 0.05) {
            this.grenades--;
            const from = this._actionOrigin();
            from.y -= 0.1;
            this.throwGrenade(p, from, null, Math.max(0.05, left));
            this.cook = null;
            this.viewmodel.releaseThrow();
            this.hud.prompt('');
          } else if (this.cook > 0.18) {
            this.hud.prompt(`<span class="cook ${left < 1.2 ? 'hot' : ''}"><i style="--p:${((left / Game.FUSE) * 100).toFixed(0)}%"></i>COOKING ${left.toFixed(1)}s</span>`);
          }
        }
        if (inp.pressed.has('Mouse1') && w.stats.variable) w.toggleZoom();
        const releaseTap = inp.sprintTap && w.sprintLock <= dt;
        if (releaseTap || p.mantle || w.state !== 'idle') inp.sprintTap = false;
        // Inspect clearance after movement, even when zoom is not held.
        // Keep the toggle intact so aiming returns as we step away.
        const atWall = this.viewmodel.checkWall?.(p);
        const winput = {
          fire: firing, firePressed: (pressed && !deferred) || (releaseTap && !p.mantle && w.state === 'idle'),
          // Two complete clicks can land in one long frame. Each is a shot.
          firePresses: clicked ? inp.presses('fire') : 1,
          fireReleased: inp.justReleased('fire'), aim: cmd.aim && !p.mantle && !atWall,
          sprinting: p.sprinting || !!p.mantle, reloadPressed: reload || pending === 'reload', mantling: !!p.mantle,
          canFire: !smoke && !p.mantle && mayFire(p),
          crouched: p.crouching && !p.sliding, moveF: Math.hypot(p.velocity.x, p.velocity.z) / 4.6, airborne: !p.grounded,
        };
        const shots = w.update(dt, winput);
        // Advance aim up to each scheduled shot, then through the rest of
        // this frame. Even two shots delivered together have time between them.
        let remaining = dt;
        for (let i = 0; i <= shots.length; i++) {
          const shot = shots[i], age = shot?.age ?? 0;
          if (remaining > age) {
            const elapsed = this.time - age - (p.lastFiredTime ?? -9);
            const rec = this.aimRecoil.update(remaining - age, w, elapsed);
            p.pitch = clamp(p.pitch + rec.dp, -89 * DEG, 89 * DEG);
            p.yaw += rec.dy;
          }
          if (shot) this._playerFire(shot);
          remaining = age;
        }
        this.currentSpread = w.currentSpread(winput.moveF, winput.airborne, winput.crouched);
      } else {
        this.respawnTimer -= dt;
        if (this.respawnTimer <= 0 && (inp.justPressed('jump') || inp.justPressed('fire') || this.respawnTimer < -(Game.RESPAWN_AUTO - Game.RESPAWN_MIN))) this.spawnPlayer();
        // Death cam: look at killer.
        if (this.deathInfo?.killer && this.deathInfo.killer.alive) {
          const k = this.deathInfo.killer.head;
          const d = k.sub(this.renderer.camera.position);
          const ty = Math.atan2(-d.x, -d.z), tp = Math.atan2(d.y, Math.hypot(d.x, d.z));
          const dy = THREE.MathUtils.euclideanModulo(ty - p.yaw + Math.PI, 2 * Math.PI) - Math.PI;
          p.yaw += dy * Math.min(1, dt * 3);
          p.pitch += (tp - p.pitch) * Math.min(1, dt * 3);
        }
        if (!p.alive) {
          p.eyeHeight.target = 0.35;
          p.eyeHeight.update(dt);
        }
      }
      if (!explore && inp.justPressed('scoreboard') && inp.is('scoreboard')) this.hud.scoreboard(true);

      // Bots & world simulation.
      timing?.stage('playerAndMatch');
      for (const b of this.bots) b.update(dt);
      timing?.stage('bots');
      if (!this.mode.range && !explore) this.nav.update(dt);
      timing?.stage('navigation');
      if (!explore) {
        this.ballistics.update(dt);
        this._updateGrenades(dt);
        // Refresh the ring and HUD after movement and eliminations. Match.update already credited this tick.
        if (this.mode.control && this.match.state === 'live') this.match.updateControl(0);
        this.audio.updatePendingActions?.();
        this.squadCalls?.update();
        this.uavTime = Math.max(0, this.uavTime - dt);
      }
    }
    this.physics.step(dt);
    timing?.stage('worldPhysics');

    // Camera + viewmodel.
    const lobby = !this.started && this.paused && !this._benchRunning && this.menu?.isOpen && this.menu.page !== 'end';
    if (lobby && this._deferredRigs) this._prepareRigs();
    this.fpcam.update(dt, p, this.currentWeapon, this.mode.range?.minHalfWidth, lobby);
    this.renderer.camera.updateMatrixWorld();
    // The scope draws inside ViewModel.update from the same eye as the main pass.
    // Finish visibility and newly revealed poses before either draw caches transforms.
    this.pvs?.update();
    this.botOcclusion.update();
    timing?.stage('cameraAndVisibility');
    const scene = this.renderer.scene;
    if (scene) scene._botDrawFrame = this.frame;
    try { this.viewmodel.update(dt, { weapon: this.currentWeapon, player: p, mouse: swayMouse, fpcam: this.fpcam }); }
    finally { if (scene) scene._botDrawFrame = undefined; }
    this.viewmodel.holder.visible = !!this.currentWeapon && p.alive && this.started;
    timing?.stage('hands');
    if (timing) timing.phase = 'audio listener';
    this.audio.updateListener(this.renderer.camera);
    if (timing) timing.phase = 'effects';
    if (live && this._pendingShells.length) this._updateShells();
    this.effects.update(dt, this.renderer.camera);
    this.glass?.update(dt);
    this.ambience?.update(dt);
    this.lampHalos?.update(dt);
    this.lightPool?.update(dt);
    timing?.stage('effects');
    if (this.started) this.hud.update(live ? dt : 0); // HUD timers freeze while paused
    // Muffle on low health (visual + audio).
    const lowHealth = p.alive ? clamp(1 - p.health / 40, 0, 1) : 0.6;
    this.audio.setMuffle(live || !this.started ? lowHealth * 0.55 : 0.75, dt);
    // QA harness hook: skip GPU work on frames that are only advancing the simulation.
    this.adaptive?.update(live);
    timing?.render();
    // Home animates at 15 Hz on hardware. On software the same still
    // backdrop works behind all DOM-only pages, including the loadout editor.
    const backdrop = lobby && window.__qaFixedDt == null && !window.__qaSkipRender &&
      (this.menu.page === 'home' || (this.renderer.gpuInfo?.software && STATIC_MENU_PAGES.has(this.menu.page)));
    if (backdrop && dt > 0 && this._homeSize && this._homeSize === this.renderer.internalSize && !this.perf?._waiters?.length) {
      dt = Math.min(0.1, this.time - this._homeTime);
      if (this.renderer.gpuInfo?.software || dt + 1e-6 < 1 / 15) {
        inp.endFrame();
        return;
      }
    }
    if (backdrop || this._homeSize) {
      // Exclude intentionally spaced draws from dynamic resolution. Only
      // reuse the image after a successful render so failures retry promptly.
      this.renderer.resetFrameTiming?.();
      this._homeSize = null;
    }
    if (!window.__qaSkipRender) {
      if (scene) scene._botDrawFrame = this.frame;
      try {
        // Explore has a moving first-person camera and no weapon rig.
        this.renderer.render(dt, lowHealth, this.viewmodel.holder.visible,
          this.currentWeapon?.adsT, this.ambience?.time, live && p.alive);
      }
      finally { if (scene) scene._botDrawFrame = undefined; }
    }
    if (backdrop) {
      this._homeSize = this.renderer.internalSize;
      this._homeTime = this.time;
    }
    if (timing) timing.phase = 'input cleanup';
    inp.endFrame();
  }
}
