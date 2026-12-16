import { reportObscured } from './Sight.js';
import { DEG } from '../../core/MathUtil.js';

const VIEW = 24, EARSHOT = 9, MUFFLED = 3;
const FORWARD = Math.cos(55 * DEG); // Same central field as Bot.perceive.

function recentSighting(game, victim) {
  const rec = victim.memory?.get(victim.target);
  if (!rec?.spotted || !rec.visible || rec.heard) return null;
  // Damage and sounds can update lastPos right before this event. Only a
  // snapshot made during visual perception can be passed on.
  const age = game.time - rec.lastVisualTime;
  return age >= 0 && age <= 0.35 && !reportObscured(game, victim, rec.lastVisualPos) ? rec.lastVisualPos : null;
}

/** Notify nearby teammates once at the moment of a loss, before the roster changes. */
export function notifyAllyLoss(game, victim) {
  if (!game.mode.teams) return;
  const pos = victim.position, sighting = recentSighting(game, victim);
  const center = victim.center, head = victim.head;
  let nearest = null, best = Infinity;
  for (const bot of game.bots) {
    if (!bot.alive || bot === victim || bot.team !== victim.team) continue;
    const d2 = bot.position.distanceToSquared(pos);
    if (d2 > VIEW ** 2) continue;
    const dx = pos.x - bot.position.x, dz = pos.z - bot.position.z;
    const forward = -Math.sin(bot.yaw) * dx - Math.cos(bot.yaw) * dz;
    const facing = forward > FORWARD * Math.hypot(dx, dz);
    if (!facing && d2 > EARSHOT ** 2) continue;

    const eye = bot.eye;
    const body = game.physics.lineOfSight(eye, center);
    const seenBody = facing && body && !game.smoke?.blocks(eye, center);
    const clearHead = (!body || (facing && !seenBody)) && game.physics.lineOfSight(eye, head);
    const clear = body || clearHead;
    const witnessed = seenBody || (facing && clearHead && !game.smoke?.blocks(eye, head));
    if (!witnessed && d2 > (clear ? EARSHOT : MUFFLED) ** 2) continue;
    // Keep one recipient for the sighting. Everyone else reacts to the loss itself.
    if (witnessed && sighting && d2 < best) {
      nearest?.noticeLoss(pos.clone(), null, true);
      nearest = bot;
      best = d2;
    } else bot.noticeLoss(pos.clone(), null, witnessed);
  }
  nearest?.noticeLoss(pos.clone(), sighting.clone(), true);
}
