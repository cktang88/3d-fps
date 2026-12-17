// Spawn protection. A fresh spawn takes no damage for a few seconds but can
// return fire at once, so camping outside a spawn costs the camper. Firing,
// melee and grenades never end it early. Fall damage still applies.
export const SPAWN_PROTECT = 3;

// Release the trigger first: a button held through death must not fire the
// moment the new life begins.
const TRIGGER_HOLD = 0.2;

export const isProtected = actor => actor?.spawnProtect > 0;
export const mayFire = actor => actor.spawnProtect <= SPAWN_PROTECT - TRIGGER_HOLD;
