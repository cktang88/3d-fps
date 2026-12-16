import { canSee, reportObscured } from './Sight.js';
import { Line3, Vector3 } from 'three';

// A squad assignment owns a snapshot of a location, never an opponent.
// A patrol in the same room keeps the older single-volunteer semantics.
const eye = new Vector3(), check = new Vector3(), leg = new Line3();
export const nearReport = (p, report) => Math.abs(p.y - report.y) <= 1.5 && p.distanceToSquared(report) < 15 ** 2;

export function coveredReport(bot, report) {
  return bot.game.bots.some(peer => peer !== bot && peer.alive && peer.team === bot.team &&
    ((peer.assignment?.role === 'flank' && nearReport(peer.assignment.focus, report))
      || (peer.goal === 'patrol' && peer.responding && peer.moveTarget && nearReport(peer.moveTarget, report))));
}

// Reject incomplete Detour paths and costly detours through another floor.
// Limit the check to the final two candidates, never the whole waypoint list.
function reachable(bot, to, limit, report) {
  const { query } = bot.game.nav;
  const { success, path } = query.computePath(bot.position, to, { halfExtents: { x: 0.8, y: 0.8, z: 0.8 } });
  if (!success || !path.length || to.distanceToSquared(path.at(-1)) > 0.5 ** 2) return false;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    // A waypoint beside the report is no help if the only path to it
    // cuts directly through the reported location.
    if (report && leg.set(a, b).closestPointToPoint(report, true, check).distanceToSquared(report) < 3 ** 2) return false;
    limit -= Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return limit >= 0;
}

function flank(bot, ally, report) {
  const g = bot.game;
  const dx = report.x - ally.position.x, dz = report.z - ally.position.z;
  const length = Math.hypot(dx, dz);
  if (length < 5 || length > 32 || Math.abs(ally.position.y - report.y) > 1.5) return null;
  // Consider both sides of the report line, favoring positions approachable
  // from here. An open view of the reported area beats a dead-end alley.
  let best, bestScore = -Infinity;
  const lateral = Math.min(10, Math.max(6, length * 0.56));
  const forward = 1 - Math.min(3 / length, 0.2);
  for (const sign of [-1, 1]) {
    const x = ally.position.x + dx * forward + dz / length * lateral * sign;
    const z = ally.position.z + dz * forward - dx / length * lateral * sign;
    const point = g.nav.closest(check.set(x, report.y, z));
    if (!point || !nearReport(point, report) || Math.abs((point.x - report.x) * dz - (point.z - report.z) * dx) < 4 * length) continue;
    const d = point.distanceTo(bot.position);
    if (d > 22 || !reachable(bot, point, Math.min(26, d + 8), report)) continue;
    eye.copy(point).y += 1.5;
    check.copy(report).y += 1.3;
    const clear = canSee(g, eye, check);
    const score = bot._spacing(point, 6) - bot.lossPenalty(point) - d * 0.6 + (clear ? 6 : 0);
    if (score > bestScore) { best = point; bestScore = score; }
  }
  if (!best) return null;
  const focus = report.clone();
  return { role: 'flank', ally, point: best, focus, look: focus.clone().setY(focus.y + 1.3), until: g.time + 9 };
}

// A teammate can see a nearby ally fall back or pause. Move partway to
// rejoin a separated ally, leaving a gap so the two don't block each other.
function guard(bot, ally, quick = false) {
  const g = bot.game;
  const p = bot.position, q = ally.position;
  if (!canSee(g, bot.eye, ally.center)) return null;
  let point = p.clone();
  if (!quick && p.distanceToSquared(q) > 5 ** 2) {
    const near = check.subVectors(p, q).setLength(3).add(q);
    point = g.nav.closest(near);
    if (!point || Math.abs(point.y - q.y) > 0.7 || point.distanceToSquared(q) < 1.6 ** 2
        || !reachable(bot, point, 9)) return null;
  }
  eye.copy(point).y += 1.45;
  // Don't turn to watch a wall. Check the open side entrances as well.
  for (const offset of quick ? [1.05, -1.05, 0] : [0, 1.05, -1.05]) {
    check.copy(eye);
    check.x += Math.sin(ally.yaw + offset) * 5;
    check.z += Math.cos(ally.yaw + offset) * 5;
    if (canSee(g, eye, check)) {
      return { role: 'guard', ally, point, look: check.clone(), until: g.time + 4 };
    }
  }
  return null;
}

// A trailing patrol can take a short look back without surrendering its route.
// Keep narrow paths and doorways clear. No route queries are needed here.
export function rearCheck(bot) {
  const g = bot.game;
  if (!g.mode.teams || !g.actors || !bot.agent || bot.goalTimer < 2 || bot.responding
      || g.time < bot.checkAfter || bot.velocity.lengthSq() < 1 || bot._passDoor
      || bot._yieldDoor || bot.position.y > 0.5 || g.time < bot.attention.until) return null;
  bot.checkAfter = g.time + 1;
  for (const ally of g.actors) {
    if (ally === bot || !ally.alive || ally.team !== bot.team || ally.assignment || ally.watch
        || !ally.velocity || ally.velocity.dot(bot.velocity) < 1) continue;
    const gap = check.subVectors(ally.position, bot.position);
    if (gap.lengthSq() > 6 ** 2 || gap.dot(bot.velocity) < 2 * bot.velocity.length()
        || Math.abs(gap.y) > 0.5 || Math.cos(bot.yaw - ally.yaw) < 0.7) continue;
    if (g.bots.some(peer => peer.alive && peer.team === bot.team && peer.watch?.ally === ally)) continue;
    if (g.level.doors?.some(d => Math.hypot(d.x - bot.position.x, d.z - bot.position.z) < 2)) return null;
    const task = guard(bot, ally, true);
    if (task) {
      task.until = g.time + 1.25;
      bot.checkAfter = g.time + 10;
      return task;
    }
  }
  return null;
}

// Two independent listeners may approach their own noisy estimates from
// different directions. No listener inherits an identification from sound.
function sharedArea(bot, ally, personal) {
  const now = bot.game.time;
  const rec = ally.memory?.get(ally.target);
  if (!rec || !ally.target?.alive || (personal?.heard && now < bot.attention.at)) return null;
  if (rec.spotted && rec.visible && !rec.heard && rec.lastVisualPos && now - rec.lastVisualTime < 0.4
      && !reportObscured(bot.game, ally, rec.lastVisualPos)
      && (!personal || nearReport(personal.lastPos, rec.lastVisualPos))) return rec.lastVisualPos;
  if (personal?.heard && rec.heard && now >= ally.attention.at
      && ally.goal === 'investigate' && now - Math.min(personal.lastTime, rec.lastTime) < 1.5
      && personal.lastPos.distanceToSquared(rec.lastPos) < 7 ** 2) return personal.lastPos;
  return null;
}

export function assist(bot, personal) {
  const g = bot.game;
  if (!g.mode.teams || !g.nav?.query?.computePath || !g.actors || bot.responding || bot.spawnProtect > 0
    || g.time < bot.reportUntil || g.time < bot.assistAfter || bot.suppression > 0.35
    || bot.weapon.state !== 'idle' || bot.health < 50) return null;
  bot.assistAfter = g.time + 0.75;
  let partner, report, vulnerable, distance = Infinity, closest = Infinity;
  for (const ally of g.actors) {
    if (ally === bot || !ally.alive || ally.team !== bot.team || ally.assignment) continue;
    const d = bot.position.distanceToSquared(ally.position);
    if (d > 16 ** 2 || Math.abs(bot.position.y - ally.position.y) > 1.5) continue;
    const area = d < distance && sharedArea(bot, ally, personal);
    if (area && !coveredReport(bot, area)) {
      partner = ally;
      report = area;
      distance = d;
    }
    if (personal || d >= closest || d > 10 ** 2 || d < 1.2 ** 2) continue;
    const busy = ally.goal === 'cover' || ally.suppression > 0.35 || g.time - ally.lastHitTime < 1.5 ||
      (ally.isPlayer ? ally.time - ally.lastDamageTime < 1.5 || g.currentWeapon?.state === 'reload' : ally.weapon?.state === 'reload');
    if (busy && !g.bots.some(b => b.alive && b.team === bot.team && b.assignment?.role === 'guard' && b.assignment.ally === ally)) {
      vulnerable = ally;
      closest = d;
    }
  }
  return (partner && flank(bot, partner, report)) || (vulnerable && guard(bot, vulnerable)) || null;
}
