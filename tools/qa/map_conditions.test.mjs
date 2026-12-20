import test from 'node:test';
import assert from 'node:assert/strict';
import { DirectionalLight, FogExp2, HemisphereLight, Mesh, Scene, Vector3, Vector4 } from 'three';
import { chooseConditions, matchConditions } from '../../src/world/Conditions.js';
import { Materials } from '../../src/world/Materials.js';
import { Weather } from '../../src/world/ambience/Weather.js';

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
    assert.equal(scene.environmentRotation.y, level.sky.rotation.y);
    assert.equal(scene.environmentRotation.y, viewScene.environmentRotation.y);
    assert(renderer.dir.distanceTo(level.sun.position.clone().normalize()) < 1e-6);
    return level.sun.position.clone();
  };
  const dawn = apply('dawn', 'rain');
  assert(weather.rain.visible && weather.rainAmount > 0);
  const day = apply('day', 'clear');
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
  assert.notEqual(day[1], dusk[1]);
  assert.equal(mist[1], dusk[1]);
  assert(day[3] > mist[3]);
  assert.deepEqual(sample('day', 'clear'), day);
  assert.deepEqual(sample('dusk', 'clear'), dusk);
});
