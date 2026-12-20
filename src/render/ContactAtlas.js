import { BufferAttribute, DataTexture, LinearFilter, RGFormat } from 'three';
import { TaskBudget } from '../core/TaskBudget.js';

// Pack only receiving meshes. A changed batch must never borrow the UVs of
// its former contents, including during a rolling update of the CDN.
export function receiverKey(mesh) {
  const {array:xyz,count} = mesh.geometry.attributes.position;
  const n = mesh.geometry.userData.fixedVertices ?? count;
  let h = n;
  for (let i=0; i<mesh.name.length; i++) h=Math.imul(h^mesh.name.charCodeAt(i),16777619);
  // Quantize at a millimetre so harmless cross-platform last-bit changes
  // don't invalidate a whole wall. The index order can change with LOD.
  for (let i=0; i<3*n; i++) h=Math.imul(h^Math.round(xyz[i]*1000),16777619);
  return h>>>0;
}

export const contactLabel = id => 'SC01'+id.padEnd(8);
export const contacts = {
  uContactMap: { value:null },
  uContactGain: { value:1 },
};

export function decodeContacts(id, bytes) {
  if (bytes.byteLength<40 || String.fromCharCode(...bytes.subarray(0,12))!==contactLabel(id)) return;
  const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const width=dv.getUint32(28,true), height=dv.getUint32(32,true), meshes=dv.getUint32(36,true);
  const end=bytes.length-width*height*2;
  if (width<1 || width>4096 || height<1 || height>4096 || end<40 || !meshes) return;
  const uvs=new Map();
  let offset=40;
  for(let i=0;i<meshes;i++) {
    if (offset+8>end) return;
    const key=dv.getUint32(offset,true), n=dv.getUint32(offset+4,true);
    offset+=8;
    if (!n || offset+n*4>end || uvs.has(key)) return;
    // Decompression returns a single aligned buffer in the browser.
    // Handle a caller that passed in an odd-offset subarray too.
    let part = bytes.subarray(offset,offset+n*4);
    if (part.byteOffset % 2) part = new Uint8Array(part);
    uvs.set(key,new Uint16Array(part.buffer,part.byteOffset,n*2));
    offset+=n*4;
  }
  if (offset!==end) return;
  const data=bytes.subarray(end);
  const texture=new DataTexture(data,width,height,RGFormat);
  texture.name=id+' contact and lamp shadows';
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  return { texture,uvs };
}

export function installContacts(group, atlas) {
  contacts.uContactMap.value?.dispose();
  contacts.uContactMap.value=null;
  if (!atlas) return;
  let installed=0;
  group.traverse(mesh=>{
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isBatchedMesh || !mesh.material.userData.unify) return;
    let uv=atlas.uvs.get(receiverKey(mesh));
    const count = mesh.geometry.attributes.position.count;
    const fixed = mesh.geometry.userData.fixedVertices ?? count;
    if (uv?.length!==fixed*2 || fixed>count) return;
    if (fixed<count) {
      const all = new Uint16Array(count*2);
      all.set(uv);
      uv = all;
    }
    mesh.geometry.setAttribute('ironContact',new BufferAttribute(uv,2,true));
    // Batches can share a material with an uncharted mesh. The first row
    // is clear in both channels, so (0,0) is a neutral fallback there.
    const mat = mesh.material;
    mat.defaultAttributeValues ??= {};
    mat.defaultAttributeValues.ironContact = [0,0];
    mat.userData.hasContacts=true;
    installed++;
  });
  if (installed) contacts.uContactMap.value=atlas.texture;
  return { installed, expected:atlas.uvs.size };
}

// The image and all charts start as views into one decompressed file.
// After page conversion even a single untouched chart would keep every
// replaced chart resident. Give just the survivors their own storage.
// Run once after the last install, before uploading the level.
export async function releaseContactCharts(group, atlas, budget = new TaskBudget()) {
  if (!atlas) return 0;
  const image = atlas.texture.image;
  const {buffer} = image.data;
  const attrs = new Set();
  group.traverse(o => {
    const a = o.geometry?.attributes.ironContact;
    if (a?.array.buffer === buffer) attrs.add(a);
  });
  const copy = async src => {
    const dst = src instanceof Uint16Array ? new Uint16Array(src.length) : new Uint8Array(src.length);
    const step = 1048576 / src.BYTES_PER_ELEMENT;
    for (let i=0; i<src.length; i+=step) {
      dst.set(src.subarray(i, i+step), i);
      if (budget.spent) await budget.pause();
    }
    return dst;
  };
  let bytes = image.data.byteLength;
  for (const attr of attrs) {
    attr.array = await copy(attr.array);
    bytes += attr.array.byteLength;
  }
  image.data = await copy(image.data);
  atlas.uvs.clear();
  return buffer.byteLength - bytes;
}
