import { readFile } from 'node:fs/promises';
import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';

globalThis.self = globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 });
async function load(name) {
  const data = await readFile(new URL(`../../public/assets/models/characters/${name}.glb`, import.meta.url));
  const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(data).buffer, '');
}
export async function characterTemplate(rig = 'soldier_tac') {
  return new CharacterTemplate(await load('soldier'), null, rig === 'soldier' ? null : await load(rig));
}
