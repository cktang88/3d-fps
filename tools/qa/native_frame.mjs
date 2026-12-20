// Enforce a physical pixel check on the internal target as well as the snapshot.
export function nativeFrame(job, args) {
  const native=Number(args.find(k=>k.startsWith('--native='))?.split('=')[1] ?? 0);
  if(![0,1080,2160].includes(native))throw Error('Expected a native height of 1080 or 2160');
  if(native){
    job.tag+=native;
    job.w=native*16/9;
    job.h=native;
    Object.assign(job.bootSettings,{quality:2,renderScale:1,dynamicRes:false,upscaling:'off'});
    // Never mistake a larger output canvas or an upscaled capture for native detail.
    for (const v of job.views) if(v.read) v.read=`(()=>{
      const r=__game.renderer;
      if(r.upscaling!=='off'||[r.outputSize,r.internalSize].some(s=>s.w!==${job.w}||s.h!==${job.h}))
        throw Error('Native-resolution check failed');
      return ${v.read};
    })()`;
  }
}
