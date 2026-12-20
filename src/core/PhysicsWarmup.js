import RAPIER from '@dimforge/rapier3d-compat';

// V8 can share compiled WebAssembly code across workers in one renderer.
// Exercise the first static step, a cast and a character move on a throwaway
// world. No handles or state from this world enter the game.
export async function exercisePhysics() {
  await RAPIER.init();
  const world = new RAPIER.World({x: 0, y: -9.81, z: 0});
  try {
    for (let i = 0; i < 32; i++) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(i % 8, 0, i >> 3));
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);
    }
    const player = world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3).setTranslation(1, 1.42, 1));
    const controller = world.createCharacterController(0.02);
    world.step();
    world.castRay(new RAPIER.Ray({x: 3, y: 4, z: 2}, {x: 0, y: -1, z: 0}), 8, true);
    controller.computeColliderMovement(player, {x: 0.1, y: -0.05, z: 0});
  } finally {
    world.free();
  }
}

// This module lives in the same hashed Vite chunk as Rapier. Reuse that
// URL instead of emitting a second copy of its embedded WebAssembly.
const entry = import.meta.url;
const name = 'ironline-physics-warmup';
if (typeof WorkerGlobalScope !== 'undefined' && self.name === name) {
  exercisePhysics().then(() => self.close(), () => self.close());
}

export async function warmPhysics() {
  if (typeof Worker === 'undefined' || navigator.connection?.saveData || navigator.hardwareConcurrency < 4) return;
  try {
    // A second fetch of the 4 MB vendor module is too expensive. Check
    // for a fresh cached response without ever requesting it on the wire.
    const response = await fetch(entry, {mode: 'same-origin', cache: 'only-if-cached'});
    response.body?.cancel().catch(() => {});
    const policy = response.headers.get('cache-control') || '';
    const lifetime = Number(policy.match(/\bmax-age\s*=\s*(\d+)/i)?.[1] ?? 0);
    const age = Math.max(Number(response.headers.get('age')), (Date.now() - Date.parse(response.headers.get('date'))) / 1000);
    if (!response.ok || response.redirected || /no-store|no-cache/i.test(policy) || !(lifetime > age + 5)) return;
    const worker = new Worker(entry, {type: 'module', name});
    worker.onerror = event => { event.preventDefault(); worker.terminate(); };
  } catch {
    // Optional only. The game always inserts its own colliders on the loader.
  }
}
