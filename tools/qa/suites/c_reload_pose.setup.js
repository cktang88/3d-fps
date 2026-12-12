window.__qa.reloadPose = (u) => {
 const q = __qa, g = __game, w = g.currentWeapon;
 if (w.state !== 'reload') { w.ammo = w.id === 'm4' ? w.stats.mag - 1 : 0; q.tap('KeyR'); q.sim(1/60,1/60); }
 if(w.state !== 'reload') throw Error('unexpected animation ' + w.state);
 const seconds = u*w.stateDur - w.stateTime;
 if (seconds > 0) q.sim(seconds, seconds / Math.ceil(seconds * 60));
 g.paused = true;
};
window.__qa.reloadRead = () => {
 const g=__game, w=g.currentWeapon, r=g.viewmodel.rig, fp=r.fp, ik=fp.ik.L;
 r.root.updateMatrixWorld(true);
 const p=o=>o.getWorldPosition(g.player.position.clone());
 const wristMm=1000*p(ik.hand).distanceTo(p(ik.end));
 const counts=['L','R'].map(k=>['index','others','thumb'].map(chain=>fp.fingers[k][chain].length));
 if(wristMm>1 || counts.flat().join()!=='3,9,3,3,9,3') throw Error('invalid wrist or fingers '+JSON.stringify({wristMm,counts}));
 const u=w.state==='reload'?w.stateTime/w.stateDur:1;
 const forearm=__qa.forearmCentre(), propMm=1000*r.magazine.position.distanceTo(r.magHome.p)*r.scale;
 if(r.sidearm && forearm.any) throw Error('forearm covers centre');
 if(u>=(r.sidearm?0.57:0.6) && propMm>0.1) throw Error('prop drift after handoff '+propMm);
 let carry=null;
 if(u>=0.45 && u<=0.49){
   const marker=p(r.magGrip || r.magazine).project(g.renderer.viewCamera);
   const bar=document.querySelector('#health .bar').getBoundingClientRect();
   const x=(1+marker.x)*innerWidth/2, y=(1-marker.y)*innerHeight/2;
   carry={x:Math.round(x),y:Math.round(y),barTop:Math.round(bar.top)};
   if(!(marker.z<1 && x>0 && x<innerWidth && y>0 && y<bar.top-4)) throw Error('carry overlaps HUD '+JSON.stringify(carry));
 }
 return {id:w.id,state:w.state,type:w.reloadType,u:+u.toFixed(3),wristMm:+wristMm.toFixed(3),counts,forearm,propMm:+propMm.toFixed(2),carry,errors:__qa.nanScan()};
};
