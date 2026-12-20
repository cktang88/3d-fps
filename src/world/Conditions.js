// Change uniforms and the existing shadow projection once, before match
// activation. Reuse the filtered environment and all precipitation buffers.
import { Color, Vector3 } from 'three';
import { fitMapSun } from './MapSun.js';
import { setDaylight } from '../render/Daylight.js';
import { selectSky } from '../render/SkyLibrary.js';
import { Materials } from './Materials.js';
import { probeUniforms } from '../render/SceneProbes.js';
import { fogUniforms, skySpecGain } from './LevelEnv.js';

const times = {
  dawn: { elevation: 14, turn: 0.14, sun: 0xffbc86, sky: 0xffd2be, energy: 3.95, fill: 0.48 },
  day:  { elevation: 51, turn: 1.39, sun: 0xfff1da, sky: 0xe3f0ff, energy: 3.4, fill: 0.63 },
  dusk: { elevation: 10, turn: 3.02, sun: 0xff9c65, sky: 0x96b4ef, energy: 2.7, fill: 0.39 },
};
const skies = {
  clear: { wet: 0.09, cloud: 0, fog: 0.004, tint: 0x9ab8d5 },
  mist: { wet: 0.48, cloud: 0.45, fog: 0.011, tint: 0xc5c9ca },
  rain: { wet: 1, cloud: 0.83, fog: 0.008, tint: 0x8096b4 },
};

// Horizontal daylight on an 18% card, including the PMREM and hemisphere
// terms. Shift some of the sky into the direct beam at constant full light.
// Keep the colder balance on snow and the warm ground return on limestone.
// tools/qa/daylight_gl.mjs measures the result before the camera response.
const yard = { sun: 0xfffcf0, energy: 4.26, sky: [.337,.416,.609] };
const clearNoon = {
  depot: yard, caldera: yard,
  keel:    { sun: 0xf2f8ff, energy: 4.13, sky: [.414,.530,.771] },
  saffron: { sun: 0xfff6e6, energy: 6.38, sky: [.415,.446,.598] },
  orchard: { sun: 0xfff1db, energy: 6.99, sky: [.436,.451,.571] },
};

export function chooseConditions(settings, previous, random = Math.random) {
  const choose = (options, key, last) => {
    if (Object.hasOwn(options, key)) return key;
    const choices = Object.keys(options).filter(option => option !== last);
    return choices[Math.floor(random() * choices.length)];
  };
  return {
    time: choose(times, settings.timeOfDay, previous?.time),
    weather: choose(skies, settings.weather, previous?.weather),
  };
}

// Tideway is a rainy night port. Overcast city night has no key light: a
// dim warm skyglow fill and the lamps (baked, LampBake.js) light the place. Linear skyglow colours from night references.
export const NIGHT = {
  // No moon through the rain cloud: a faint key light here drew hard mullion
  // shadows and a sheen across the wet quay (the quay_180 bands); the
  // cloud's glow comes from skyFill below instead.
  // Rain haze: about 0.01 per metre near the ground, thinning with height,
  // so a block 65 m off keeps half its contrast and the towers beyond hold
  // dark silhouettes with lit windows, while the air between the lamps of
  // a street stays clear (round 8's 0.013 laid a veil over everything
  // within 30 m).
  // The fills (hemi, skyFill) keep deep shadow readable; the contrast
  // comes from the lamps' pools (LampBake.js), not from darker shadow.
  sun: 0, hemi: 0.6, hemiSky: 0x3a332c, hemiGround: 0x18130f, env: 0.1, fog: 0.01,
  // The haze: skyglow in wet air, a little greyer than the cloud base at the
  // horizon, so far blocks fade into the sky behind them. Where the map has
  // a lamp bake, the bake lights the near haze (LevelEnv.js).
  horizon: [0.046, 0.033, 0.027], zenith: [0.021, 0.019, 0.019],
  // Open ground and walls outside take the cloud deck's glow and the town's
  // bounce as a soft fill (SceneProbes, outdoor probes only): radiance a
  // surface of albedo 1 would send back. The darkest wet asphalt and walls
  // away from the lamps then sit a few per cent above black, as in a night
  // photograph, while the hall and the lobbies keep their own deep shadows.
  skyFill: [0.058, 0.0475, 0.039],
};
export function applyNight(level, hemi) {
  const g = level.game, scene = g.renderer.scene;
  g.renderer.clearDay = false;
  g.renderer.twilight = false;
  level.sun.intensity = NIGHT.sun;
  // Tideway always uses this night sky. Keep the direction for the haze,
  // but a zero-energy key cannot cast a shadow. Avoid allocating, drawing
  // and sampling the live and cached sun maps (4096² each on High).
  level.sun.castShadow = NIGHT.sun > 0;
  level.sun.color.setRGB(0.7, 0.78, 1);
  hemi.color.setHex(NIGHT.hemiSky); hemi.groundColor.setHex(NIGHT.hemiGround); hemi.intensity = NIGHT.hemi;
  scene.environmentIntensity = NIGHT.env;
  level.sky.material.color.setRGB(1, 1, 1);
  scene.fog.density = NIGHT.fog;
  scene.fog.color.setRGB(...NIGHT.horizon);
  Materials.unify.uWet.value = skies.rain.wet;
  Materials.unify.uSkySpec.value.set(1, 1, 1); Materials.unify.uSkySpecHi.value.set(1, 1, 1); // the night dome has its own grade; probes carry the port
  probeUniforms.uProbeSky.value.setRGB(...NIGHT.skyFill);
  g.renderer.setSun(level.sunDir, new Color(0, 0, 0));
  g.ambience?.weather?.setPrecipitation(true);
}

const up = new Vector3(0, 1, 0);

/**
 * Reflections mirror the sky on screen: scale the environment's specular by
 * the dome's weather grade (LevelEnv.js skySpecGain). Under the rain deck the
 * raw panorama was several times brighter than the sky drawn behind it, so
 * every wet road outshone the sky it reflected. cloud -1: no cloud deck (the
 * preview before a match).
 */
export function gradeSkyReflection(level, sunLocal, cloud) {
  const out = Materials.unify.uSkySpec.value, hi = Materials.unify.uSkySpecHi.value;
  if (!level.skyHdr || level.mapId === 'tideway') { out.set(1, 1, 1); hi.set(1, 1, 1); return out; }
  const gain = skySpecGain(level.skyHdr, {
    sunDir: sunLocal, cloud, haze: level.game.renderer.scene.fog.color,
    tint: level.sky.material.color, env: level.game.renderer.scene.environmentIntensity,
  });
  hi.fromArray(gain[1]);
  return out.fromArray(gain[0]);
}
export function matchConditions(level, info, hemi, shafts, dust, skyParams) {
  const g = level.game, scene = g.renderer.scene, sun = level.sun;
  // Match the preview precipitation in Ambience. The old permanent wet
  // mask left mirror puddles in a dry vineyard even after rain stopped.
  Materials.unify.uWet.value = level.isDepot || level.mapId === 'tideway' ? skies.rain.wet : skies.clear.wet;
  const shaftDirection = level.sunDir.clone();
  const skyFill = hemi.color.clone(), groundFill = hemi.groundColor.clone();
  return () => {
    if (level.mapId === 'tideway') {
      applyNight(level, hemi);
      level.conditions = { time: 'night', weather: 'rain' };
      return;
    }
    const current = chooseConditions(g.settings, level.conditions);
    g.renderer.clearDay = current.time === 'day' && current.weather === 'clear';
    g.renderer.twilight = current.time !== 'day';
    selectSky(level,current.time,current.weather);
    const time = times[current.time], sky = skies[current.weather];
    const cold = level.mapId === 'keel';
    const elevation = (time.elevation - (cold ? 4 : 0)) * Math.PI / 180;
    const local = new Vector3(Math.cos(info.phi) * Math.cos(elevation), Math.sin(elevation), Math.sin(info.phi) * Math.cos(elevation));
    const dir = level.sunDir.copy(local).applyAxisAngle(up, time.turn);
    level.sunDirVisual.copy(dir);
    sun.position.copy(dir).multiplyScalar(160);
    fitMapSun(sun.shadow,dir,level.mapId);
    sun.color.setHex(time.sun).lerp(new Color(0xc6d9ff), cold ? 0.45 : 0.53 * sky.cloud);
    // Under the continuous rain deck the direct solar disc vanishes.
    // Redistribute most of its projected irradiance across the sky so
    // the covered side of a container no longer has a hard sun shadow.
    const beam = time.energy * (1 - sky.cloud * 0.76);
    const scattered = current.weather === 'rain' ? 0.95 * beam : 0;
    const diffuse = scattered * Math.max(0.25, dir.y) * 0.78;
    sun.intensity = beam - scattered;
    hemi.intensity = 0.42 + 0.48 * sky.cloud + diffuse;
    scene.environmentIntensity = time.fill;
    scene.environmentRotation.y = level.sky.rotation.y = time.turn;
    const vm = g.renderer.viewScene;
    if (vm) vm.environmentRotation.y = time.turn;
    level.sky.material.color.setHex(time.sky).multiplyScalar(1.16 * (1 - sky.cloud * 0.46));
    skyParams.value.set(local.x, local.y, local.z, sky.cloud);
    scene.fog.density = sky.fog + (cold ? 0.002 : 0);
    scene.fog.color.setHex(sky.tint).lerp(new Color(time.sky), 0.32).multiplyScalar(current.time === 'dusk' ? 0.55 : 1);
    const clearDay = current.time === 'day' && current.weather === 'clear';
    const noon = clearDay && clearNoon[level.mapId];
    if (noon) {
      sun.color.setHex(noon.sun);
      sun.intensity = noon.energy;
    }
    if (level.mapId === 'saffron' && clearDay) {
      // Limewash and pale flagstones return sunlight into the arcade.
      // Keep cool sky fill on the canopies and warmer light underneath.
      hemi.color.setHex(0xe1edff);
      hemi.groundColor.setHex(0xffd4a3);
      hemi.intensity = 1.12;
      scene.fog.color.setHex(0xe0d5c5);
    } else if (level.mapId === 'orchard' && clearDay) {
      // The sky panorama has no vineyard floor. Return warm light from
      // the pale stone lanes into the shaded gates and under the vines.
      // Retain the blue image-based fill and the existing shadow direction.
      hemi.color.setHex(0xffe8ce);
      hemi.groundColor.setHex(0xffc27d);
      hemi.intensity = 1.05;
      level.sky.material.color.setRGB(1.12, 1.47, 1.92);
      scene.fog.color.setHex(0xe0d6c4);
    } else {
      hemi.color.copy(skyFill);
      hemi.groundColor.copy(groundFill);
    }
    level.valleyLight?.setHex(time.sky).multiplyScalar((current.time === 'day' ? 1.32 : .58) * (1 - sky.cloud*.56));
    if (shafts) shafts.visible = shaftDirection.dot(dir) > 0.9 && sky.cloud < 0.7;
    if (dust) dust.material.uniforms.uLightDir.value.copy(dir).negate();
    g.renderer.setSun(dir, sun.color.clone().multiplyScalar(sun.intensity * 0.1 * (1 - sky.cloud)));
    // Haze on unlit cutouts and lit scenery shares one direction. Overcast
    // light scatters broadly, leaving much less glow in the solar direction.
    const atmosphere = fogUniforms.fogAtmos.value;
    dir.toArray(atmosphere);
    const scatter = (.34 - .15 * dir.y) * (1 - .93 * sky.cloud);
    sun.color.clone().multiplyScalar(scatter).toArray(atmosphere, 4);
    setDaylight(sun, level.mapId, current.time, sky.cloud, diffuse, noon?.sky);
    Materials.unify.uWet.value = sky.wet;
    gradeSkyReflection(level, local, sky.cloud);
    g.ambience?.weather?.setPrecipitation(current.weather === 'rain');
    // A new azimuth invalidates the cached depth map, even if its size is unchanged.
    if (level.conditions?.time !== current.time) g.shadowCache?.invalidate();
    level.conditions = current;
  };
}
