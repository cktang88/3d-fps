import contacts from './contacts.versions.js';
import daylight from './daylight.versions.js';

const versions = { contacts, daylight };

// Optional compressed lighting assets share the initial visual-asset load.
// A missing, stale or truncated bake leaves the analytic lights intact.
export async function lightingData(folder, id, decode, budget=6000) {
  const revision = versions[folder]?.[id];
  if (!revision || typeof DecompressionStream==='undefined') return;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),budget);
  try {
    const response=await fetch('./assets/'+folder+'/'+id+'.bin?v='+revision,{signal:controller.signal});
    if (!response.ok || !response.body) return;
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    const fingerprint=Array.from(bytes.subarray(12,28),b=>b.toString(16).padStart(2,'0')).join('');
    if (!controller.signal.aborted && fingerprint===revision) return decode(id,bytes);
  } catch {
    return;
  } finally {
    clearTimeout(timer);
  }
}
