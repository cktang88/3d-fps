// Spawn protection. A fresh spawn takes no damage for a few seconds but can
// return fire at once, so camping outside a spawn costs the camper. Firing,
// melee and grenades never end it early.
export const SPAWN_PROTECT = 3;

// Release the trigger first: a button held through death must not fire the
// moment the new life begins.
const TRIGGER_HOLD = 0.2;

export const isProtected = actor => actor?.spawnProtect > 0;
// Protection is against other players. Falls, hazards and a player's own
// grenade still hurt.
export const shielded = (actor, attacker) => isProtected(actor) && !!attacker && attacker !== actor;
export const mayFire = actor => actor.spawnProtect <= SPAWN_PROTECT - TRIGGER_HOLD;
