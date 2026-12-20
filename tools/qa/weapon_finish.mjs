// Hold the actual inspect animation at both rolls through the light.
// node tools/qa/weapon_finish.mjs m4 ak p226
// node tools/qa/weapon_finish.mjs --all --indoor --width=1280 --fsr=quality
import { execFileSync } from 'node:child_process';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { cameraProfiles, defaultCamera } from '../../src/render/CameraProfiles.js';

function inspectSetup(indoor) {
  const g = window.__game, q = window.__qa, vm = g.viewmodel;
  window.pickFinish = async (id, secondary) => {
    q.unfreeze();
    q.releaseAll();
    q.god();
    // Selecting an unchanged pair leaves the active slot alone. In a
    // pistol → rifle sequence that can strand the readiness check on
    // the pistol forever. Request the missing model, then holster.
    const slot = Number(secondary);
    if (g.inventory[slot]?.id !== id) {
      g.settings.loadout[secondary ? 'secondary' : 'primary'] = id;
      await g.applyLoadoutChange();
      if (g.inventory[slot]?.id !== id) throw Error('Failed to equip ' + id);
    }
    if (g.slot !== slot) g.switchSlot(slot);
    if (indoor) q.place([-2.4, 0.02, 30.8], Math.PI, -0.06);
    else q.place([31.5, 0.06, 3.5], 1.57, 0.12);
    q.sim(1.5, 1/60);
    g.hud.show(false);
    if (g.currentWeapon.id !== id) throw Error('Expected ' + id + ', got ' + g.currentWeapon.id);
    q.tap('KeyI');
    q.freezeAfterNext();
  };
  window.rollFinish = u => {
    q.unfreeze();
    for (let i = 0; vm.inspectT < u && i < 180; i++) q.sim(1/60, 1/60);
    if (Math.abs(vm.inspectT - u) > 0.02 || g.currentWeapon.state !== 'inspect') {
      throw Error(g.currentWeapon.id + ' missed inspection pose at ' + u);
    }
    q.freezeAfterNext();
  };
  window.readFinish = () => {
    const materials = new Map();
    vm.rig.gun.traverseVisible(o => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m.visible || materials.has(m.uuid)) continue;
        materials.set(m.uuid, {name:m.name, finish:!!m.userData.gunLook, base:m.map?.colorSpace,
          aniso:m.map?.anisotropy, texels:m.map?.image?.width, normal:m.normalScale?.toArray(),
          ao:m.aoMap && [m.aoMap.channel,m.aoMapIntensity]});
      }
    });
    return {id:g.currentWeapon.id, u:vm.inspectT, exposure:g.renderer.hdrExposure, sky:vm._handSky,
      camera:g.settings.cameraProfile, conditions:g.level.conditions, pixels:g.renderer.internalSize,
      sun:vm._sunK, feet:g.player.position.toArray(), materials:[...materials.values()]};
  };
}

const args = process.argv.slice(2);
const options = Object.fromEntries(args.filter(s => s.startsWith('--')).map(s => s.slice(2).split('=')));
const all = PRIMARY_LIST.concat(SECONDARY_LIST);
const ids = 'all' in options ? all : args.filter(s => !s.startsWith('--'));
if (!ids.length || !ids.every(id => all.includes(id))) throw Error('Supply weapon ids or --all');
const w = Number(options.width || 1152);
const profile = options.camera || defaultCamera;
if (!Object.hasOwn(cameraProfiles,profile)) throw Error('Unknown camera');
const job = {map:'depot', match:'range', tag:'weaponFinish', fresh:true, w, h:Math.round(w*9/16),
  bootSettings:{quality:w>=1920?2:1,qualityAuto:false,adaptiveQuality:false,dynamicRes:false,fpsCounter:false,
    timeOfDay:'day',weather:'clear',cameraProfile:profile,renderScale:1,
    upscaling:options.fsr || 'off',upscalingAuto:false,loadout:{primary:'m4',secondary:'p226',attachments:{}}},
  setupFiles:['tools/qa/suites/lib.js'], setup:'(' + inspectSetup + ')(' + ('indoor' in options) + ')',
  views:[], script:'window.__qa.unfreeze(); __game.hud.show(true)'};
for (const id of ids) {
  job.views.push({name:id+'Prep', shot:false, frames:1, read:'pickFinish("' + id + '",' + SECONDARY_LIST.includes(id) + ')'});
  for (const u of [0.36, 0.70]) job.views.push({name:id+Math.round(u*100), frames:1, eval:'rollFinish(' + u + ')', read:'readFinish()'});
}
console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','graphics',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
