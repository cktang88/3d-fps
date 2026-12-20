import { cameraProfiles } from '../../src/render/CameraProfiles.js';

// Enforce a physical pixel check on the internal target as well as the snapshot.
export function nativeFrame(job, args) {
  const camera=args.find(k=>k.startsWith('--camera='))?.slice(9);
  if (camera !== undefined && camera !== 'all' && !Object.hasOwn(cameraProfiles,camera))
    throw Error('Expected --camera=action, mirrorless, phone or all');
  if (camera && camera !== 'all') job.bootSettings.cameraProfile = camera;
  const native=Number(args.find(k=>k.startsWith('--native='))?.split('=')[1] ?? 0);
  if(![0,1080,2160].includes(native))throw Error('Expected a native height of 1080 or 2160');
  if(native){
    job.tag+=native;
    job.w=native*16/9;
    job.h=native;
    Object.assign(job.bootSettings,{quality:2,renderScale:1,dynamicRes:false,upscaling:'off'});
    // On software GL, even HD can still be queued behind the
    // menu draw when the page is ready. Complete the GL work before the
    // browser starts its separate screenshot timer. No work at runtime.
    const frameBudget = native===2160 ? 360 : 120;
    job.timeoutS=Math.max(job.timeoutS || 0,900+frameBudget*job.views.length*(camera==='all'?3:1));
    // Never mistake a larger output canvas or an upscaled capture for native detail.
    for (const v of job.views) if(v.read) v.read=`(()=>{
      const r=__game.renderer;
      if(r.upscaling!=='off'||[r.outputSize,r.internalSize].some(s=>s.w!==${job.w}||s.h!==${job.h}))
        throw Error('Native-resolution check failed');
      const gl=r.renderer.getContext();
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
      if(gl.isContextLost()) throw Error('Lost GL context on ${native}p frame');
      return ${v.read};
    })()`;
  }
  // Keep the standing pose, lighting setup and post-processing resolution
  // together. Record the actual shader controls used after each draw.
  if (camera === 'all') {
    if (args.includes('--pair') || args.includes('--clay')) throw Error('Compare one diagnostic at a time');
    job.bootSettings.cameraProfile='mirrorless';
    job.tag+='Cameras';
    job.views=job.views.flatMap(v=>['mirrorless','phone','action'].map(key=>({
      ...v, name:v.name+'-'+key,
      eval:(v.eval || '')+`
;{
        const g=__game;
        g.settings.cameraProfile='${key}';
        g.renderer.applySettings();
      }`,
      read:`(()=>{
        const r=__game.renderer, u=r.grade.uniforms;
        return {view:${v.read || 'null'}, profile:__game.settings.cameraProfile,
          meter:r.hdrExposure, response:u.get('cameraResponse').value.toArray(),
          curve:u.get('cameraCurve').value.toArray(), field:u.get('useCameraField').value,
          turn:r.lens.shutter.rotation.toArray(), sharp:r.sharpen.uniforms.get('sharpness').value,
          spread:r.sharpen.uniforms.get('opticalSpread').value};
      })()`
    })));
  }
}
