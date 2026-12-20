import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRMaterialsSpecular } from '@gltf-transform/extensions';
import sharp from 'sharp';

test('linear colour factors survive atlas packing and shared UVs retain independent rectangles', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ironline-atlas-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const doc=new Document(), io=new NodeIO().registerExtensions([KHRMaterialsSpecular]);
  const buf=doc.createBuffer(), mesh=doc.createMesh();
  doc.createScene().addChild(doc.createNode().setMesh(mesh));
  const attr=(type,a)=>doc.createAccessor().setType(type).setBuffer(buf).setArray(new Float32Array(a));
  const pos=attr('VEC3',[0,0,0, 1,0,0, 0,1,0]);
  const uv=attr('VEC2',[0,0, 1,0, 0,1]);
  const spec=doc.createExtension(KHRMaterialsSpecular);
  const image=await sharp({create:{width:32,height:32,channels:3,background:'#ffffff'}}).png().toBuffer();
  const tex=doc.createTexture().setImage(image).setMimeType('image/png');
  for (const name of ['paint','trim','glass']) {
    const m=doc.createMaterial(name).setBaseColorFactor([.18,.04,.75,1]);
    const ext=spec.createSpecular().setSpecularColorFactor([.14,.30,.09]);
    if (name==='trim') { m.setBaseColorTexture(tex); ext.setSpecularColorTexture(tex); }
    m.setExtension('KHR_materials_specular',ext);
    mesh.addPrimitive(doc.createPrimitive().setMaterial(m).setAttribute('POSITION',pos).setAttribute('TEXCOORD_0',uv));
  }
  const src=join(dir,'src.glb'), dst=join(dir,'dst.glb');
  await io.write(src,doc);
  execFileSync(process.execPath,['tools/blender/atlas_fp.mjs',src,dst,'256']);
  const [paint,trim,glass]=(await io.read(dst)).getRoot().listMeshes()[0].listPrimitives();
  assert.deepEqual([...glass.getAttribute('TEXCOORD_0').getArray()],[...uv.getArray()]);
  assert.equal(paint.getMaterial(),trim.getMaterial());
  const atlas=paint.getMaterial();
  const base=atlas.getBaseColorTexture(), reflection=atlas.getExtension('KHR_materials_specular').getSpecularColorTexture();
  for(const [texture,expected] of [[base,[118,56,225]],[reflection,[105,149,85]]]) {
    const data=await sharp(texture.getImage()).removeAlpha().raw().toBuffer();
    for(const p of [paint,trim]) {
      const uv=p.getAttribute('TEXCOORD_0').getArray();
      // A solid UV rectangle must still have three distinct corners after packing.
      assert.ok(uv[2]-uv[0]>.1 && uv[5]-uv[1]>.1);
      const i=3*(Math.floor((uv[0]+uv[2])*128)+256*Math.floor((uv[1]+uv[5])*128));
      assert.deepEqual([...data.subarray(i,i+3)],expected);
    }
  }
});
