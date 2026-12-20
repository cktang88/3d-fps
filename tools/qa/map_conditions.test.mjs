import test from 'node:test';
import assert from 'node:assert/strict';
import { AdditiveBlending, Color, PerspectiveCamera, DirectionalLight, FogExp2, Group, HemisphereLight, Mesh, MeshBasicMaterial, Scene, Vector3, Vector4 } from 'three';
import { chooseConditions, matchConditions } from '../../src/world/Conditions.js';
import { Materials } from '../../src/world/Materials.js';
import { roofMap, Weather } from '../../src/world/ambience/Weather.js';
import { fogUniforms } from '../../src/world/LevelEnv.js';

test('Tideway keeps rain and fog direction without a solar shadow', () => {
  const scene = new Scene(), sun = new DirectionalLight(), hemi = new HemisphereLight();
  scene.fog = new FogExp2();
  sun.castShadow = true;
  const renderer = { scene, setSun(dir,color) { this.sunDir=dir.clone(); this.color=color; } };
  let rain;
  const game = { renderer, settings:{timeOfDay:'day',weather:'clear'},
    ambience:{weather:{setPrecipitation(on) { rain = on; }}} };
  const level = { mapId:'tideway', game, sun, sunDir:new Vector3(1,0,0), sky:new Mesh() };
  const begin = matchConditions(level,{phi:1},hemi,null,null,{value:new Vector4()});
  begin();
  assert.deepEqual(level.conditions,{time:'night',weather:'rain'});
  assert.deepEqual(renderer.sunDir,level.sunDir);
  assert(rain && scene.fog.density>0 && hemi.intensity>0);
  assert.equal(sun.intensity,0);
  assert.equal(sun.castShadow,false);
  assert.equal(renderer.color.getHex(),0);
});

test('Rain reaches pavement under light proxies but stops at lamp heads and glass, even across a visibility reset', () => {
  const scene=new Scene(), group=new Group(), doors=new Group();
  const surface = options => new Mesh(undefined, new MeshBasicMaterial(options));
  const emitter = surface({colorWrite:false,depthWrite:false});
  const cone = surface({blending:AdditiveBlending}), inactive=surface({visible:false});
  const head = surface({}), pane=surface({transparent:true,depthWrite:false});
  const mixed = new Mesh(undefined,[emitter.material,head.material]);
  const lamps = new Mesh(undefined,[emitter.material,cone.material]);
  const extra = surface({}), off=surface({});
  group.add(emitter,head,lamps,mixed,inactive,off);
  doors.add(pane,cone);
  scene.add(group,doors,extra);
  off.visible=emitter.visible=false;
  const pvs = {enabled:true,disable(){this.enabled=false; emitter.visible=true;},enable(){this.enabled=true;}};
  const prev = {}, level = { group, motions:[{root:doors}], lampBake:{min:[-3,0,-1.5],max:[3.05,8,8]} };
  let seen=0, current=prev;
  const renderer = {
    isWebGLRenderer:true, getRenderTarget:()=>current, setRenderTarget:t=>{current=t;}, clear(){},
    render(s) {
      assert.equal(s,scene);
      assert.equal(pvs.enabled,false);
      assert.equal(s.overrideMaterial.depthWrite,true);
      for (const o of [emitter,cone,inactive,lamps,off,extra]) assert.equal(o.visible,false);
      for (const o of [head,pane,mixed]) assert.equal(o.visible,true);
      seen++;
    },
  };
  const bake=roofMap({renderer:{renderer,scene},level,pvs});
  assert.equal(seen,1);
  assert.equal(pvs.enabled,true);
  for (const o of [emitter,cone,inactive,lamps,extra]) assert.equal(o.visible,true);
  assert.equal(off.visible,false);
  assert.equal(current,prev);
  assert.equal(scene.overrideMaterial,null);
  // A fractional last cell still spans exactly the orthographic frustum.
  const {x,y,z,w}=bake.uRoofBox.value;
  assert(Math.abs((3.05-x)*z-1)<1e-7 && Math.abs((-1.5-y)*w-1)<1e-7);
  bake.target.dispose();
});

test('rain cover and the ground grid finish on the loader and stay out of live updates', async () => {
  let rays = 0, renders = 0;
  const scene = new Scene(), group = new Group(), camera = new PerspectiveCamera();
  scene.add(group);
  const physics = {stepsTotal:0, _dirty:true, raycast(p,d,far) {
    rays++;
    if (d.y !== -1 || p.y > far) return null;
    return {distance:p.y, point:new Vector3(p.x,0,p.z)};
  }};
  const level = {
    group, lampBake:{min:[-4,-1,-3], max:[4,8,3]}, indoorVolumes:[],
    lamps:[{pos:new Vector3(0,5,0), indoor:false, power:1, size:.5, color:new Color()}],
    dripLines:[[-2,2,2,2,3]],
  };
  const renderer = {isWebGLRenderer:true, getRenderTarget:()=>null, setRenderTarget(){}, clear(){}, render(){renders++;}};
  const game = {level,physics,renderer:{renderer,scene,camera},settings:{quality:1}};
  const weather = new Weather({game,scene});
  await weather.prepareRain();
  assert.equal(rays,0);
  physics.stepsTotal = 1;
  physics._dirty = false;
  await weather.prepareRain();
  assert(level._lampSet.rayed);
  const count = rays;
  assert(count >= 17*13);
  assert.equal(weather.groundU.uGround.value.image.data.length,17*13);
  assert(weather.groundU.uGround.value.image.data.every(y => y === 0));
  assert.equal(renders,0);
  assert(weather.prepareRoof());
  assert.equal(weather.groundU.uRoof.value,weather.roofTarget.depthTexture);
  await weather.prepareRain();
  weather.prepareRoof();
  const ctx = {camera, wind:new Vector3(), light:{sunDir:new Vector3(0,1,0), sun:new Color(), ambient:new Color()}};
  for (let i=0; i<120; i++) weather.update(1/60,ctx);
  assert.equal(rays,count);
  assert.equal(renders,1);
  weather.roofTarget.dispose();
});

test('random matches vary both conditions and recover from unrecognized saved settings', () => {
  const seen = new Set();
  let last;
  for (const value of [0, 0, 0.99, 0.99, 0.5]) {
    const current = chooseConditions({ timeOfDay: 'constructor', weather: 'unknown' }, last, () => value);
    assert.notEqual(current.time, last?.time);
    assert.notEqual(current.weather, last?.weather);
    last = current;
    seen.add(current.time);
  }
  assert.equal(seen.size, 3);
  assert.deepEqual(chooseConditions({ timeOfDay: 'dawn', weather: 'rain' }, last), { time: 'dawn', weather: 'rain' });
});

test('fixed conditions restore sky, reflected sky, directional shadows and precipitation without allocating a new scene', () => {
  let updates = 0;
  const scene = new Scene(), viewScene = new Scene(), settings = { quality: 1 };
  scene.fog = new FogExp2();
  const renderer = { scene, viewScene, setSun(dir) { this.dir = dir.clone(); } };
  const game = { renderer, level: {}, settings, shadowCache: { invalidate() { updates++; } } };
  const weather = new Weather({ scene, game });
  game.ambience = { weather };
  const level = { game, sky: new Mesh(), sunDir: new Vector3(), sunDirVisual: new Vector3(), sun: new DirectionalLight() };
  const begin = matchConditions(level, { phi: 1, el: 0.2 }, new HemisphereLight(), null, null, { value: new Vector4() });
  const apply = (timeOfDay, weather) => {
    Object.assign(settings, { timeOfDay, weather });
    begin();
    assert.equal(renderer.clearDay, timeOfDay==='day' && weather==='clear');
    assert.equal(renderer.twilight, timeOfDay!=='day');
    assert.equal(scene.environmentRotation.y, level.sky.rotation.y);
    assert.equal(scene.environmentRotation.y, viewScene.environmentRotation.y);
    assert(renderer.dir.distanceTo(level.sun.position.clone().normalize()) < 1e-6);
    assert(renderer.dir.distanceTo(new Vector3().fromArray(fogUniforms.fogAtmos.value)) < 1e-6);
    return level.sun.position.clone();
  };
  const dawn = apply('dawn', 'rain');
  const scatter = () => new Vector3().fromArray(fogUniforms.fogAtmos.value, 4);
  const morning = scatter();
  assert(weather.rain.visible && weather.rainAmount > 0);
  const day = apply('day', 'clear');
  assert(scatter().length() > morning.length());
  assert(day.y > dawn.y && !weather.rain.visible && !weather.splashes.visible);
  assert.equal(weather.rainAmount, 0);
  const dry = Materials.unify.uWet.value;
  assert(dry < 0.15);
  const density = scene.fog.density;
  apply('day', 'mist');
  assert(scene.fog.density > density);
  assert(Materials.unify.uWet.value > dry && Materials.unify.uWet.value < 1);
  assert.equal(updates, 2);
  const dusk = apply('dusk', 'clear');
  assert(dusk.dot(dawn) < 0);
  assert.deepEqual(apply('dawn', 'rain'), dawn);
  assert.deepEqual(scatter(), morning);
  assert(weather.splashes.visible);
  assert.equal(Materials.unify.uWet.value, 1);
});

for (const mapId of ['orchard', 'saffron']) test(mapId + ' uses warm stone bounce in clear daylight and restores the sky at dusk', () => {
  const scene = new Scene(), settings = { timeOfDay: 'dusk', weather: 'clear' };
  scene.fog = new FogExp2();
  const level = {
    mapId, game: { settings, renderer: { scene, setSun() {} } },
    sun: new DirectionalLight(), sunDir: new Vector3(), sunDirVisual: new Vector3(), sky: new Mesh(),
  };
  const hemi = new HemisphereLight(0x8fa2bd, 0x4a3a2c);
  const begin = matchConditions(level, { phi: 1 }, hemi, null, null, { value: new Vector4() });
  const sample = (timeOfDay, weather) => {
    Object.assign(settings, { timeOfDay, weather });
    begin();
    return [hemi.color.getHex(), hemi.groundColor.getHex(), hemi.intensity,
      level.sun.intensity, level.sun.color.getHex(), level.sky.material.color.getHex()];
  };
  const dusk = sample('dusk', 'clear');
  const day = sample('day', 'clear');
  const mist = sample('day', 'mist');
  const rain = sample('day', 'rain');
  assert.notEqual(day[1], dusk[1]);
  assert.equal(mist[1], dusk[1]);
  assert(day[3] > mist[3]);
  assert(rain[3] < 0.05 * mist[3] && rain[2] > mist[2], 'overcast energy reaches diffuse fill');
  assert.deepEqual(sample('day', 'clear'), day);
  assert.deepEqual(sample('dusk', 'clear'), dusk);
});

test('a reflection on the gun follows the same sky as the map through yaw, pitch and roll', async () => {
  const { Euler, Quaternion } = await import('three');
  const { orientViewSky } = await import('../../src/game/weapons/ViewModel.js');
  const world = new Scene(), view = new Scene();
  for (const angle of [.14, 1.39, 3.02]) for (const yaw of [-2.4, 0, 1.25]) {
    world.environmentRotation.y = angle;
    const pose = new Quaternion().setFromEuler(new Euler(-.45, yaw, .06, 'YXZ'));
    const inverse = pose.clone().invert(), saved = inverse.clone();
    orientViewSky(view, world, inverse);
    for (const ray of [new Vector3(1,0,0), new Vector3(0,1,0), new Vector3(0,0,-1)]) {
      const a = ray.clone().applyEuler(world.environmentRotation);
      const b = ray.clone().applyEuler(view.environmentRotation).applyQuaternion(pose);
      assert(a.distanceTo(b) < 1e-6);
    }
    assert(inverse.equals(saved));
  }
});
