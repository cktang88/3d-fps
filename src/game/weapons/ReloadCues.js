import { TPL_MARKS, emptyTplU, BOLT_MARKS, PISTOL_MARKS, SHELL_MARKS, PUMP_MARKS, BOLT_CYCLE_MARKS } from './ReloadChoreo.js';

/**
 * First-person reload and action foley, timed to the frames of the animation (ReloadChoreo marks).
 *
 * Every sample of public/assets/audio/foley/reload (built by tools/reload_foley.py from close-miked Free Firearm
 * Sound Library takes) has its main transient PRE seconds into the file, so a cue starts PRE before its visual
 * event and the click lands on the frame. Each family has its own takes or re-pitched ones (three variants per
 * event); families without an event borrow one (FALLBACK).
 */
export const PRE = {
  out: 0.20, pouch: 0.10, tap: 0.03, seat: 0.09, rack_back: 0.16, rack_fwd: 0.03, release: 0.06, slide: 0.04,
  shell: 0.10, pump_back: 0.12, pump_fwd: 0.06, bolt_up: 0.04, bolt_back: 0.10, bolt_fwd: 0.10, bolt_down: 0.03,
};
export const PRE_FAMILY = { pistol: { out: 0.06 }, m1911: { out: 0.06 } };
export const preOf = (family, event) => PRE_FAMILY[family]?.[event] ?? PRE[event];

/**
 * Cue gains. The files peak at -1 dBFS or less, so a cue peaks at -2.9 dBFS or less before the master volume:
 * at the default 0.8 master that is at most 1.1 dB into the bus limiter's -6 dBFS knee, on a transient a few ms long,
 * and reloads never overlap the player's own shot. The 50 ms RMS of a seat or slam then lands about 4-7 dB under that
 * shot, 3-6 dB louder than the foley it replaced (tools/qa/reload_cues.test.mjs). Handling noises sit a little lower.
 */
export const GAIN = {
  out: 0.8, pouch: 0.66, tap: 0.7, seat: 0.8, rack_back: 0.74, rack_fwd: 0.8, release: 0.8, slide: 0.8,
  shell: 0.78, pump_back: 0.74, pump_fwd: 0.8, bolt_up: 0.66, bolt_back: 0.74, bolt_fwd: 0.8, bolt_down: 0.66,
};
/** Close-miked: a small send, so the room colours the foley without making it sound distant. */
export const FOLEY_REVERB = 0.12;
export const VARIANTS = 3;

const MAG = ['out', 'tap', 'seat'], RACK = ['rack_back', 'rack_fwd'], BOLT = ['bolt_up', 'bolt_back', 'bolt_fwd', 'bolt_down'];
/** Events recorded per family (files <family>_<event>_<0..VARIANTS-1>.ogg). */
export const BANK = {
  ar: [...MAG, 'release'], scar: [...MAG, ...RACK], ak: [...MAG, ...RACK], rpk: [...MAG, ...RACK], vss: MAG,
  smg: [...MAG, ...RACK], bolt: [...MAG, ...BOLT], awm: [...MAG, ...BOLT],
  pistol: ['out', 'seat', 'slide'], m1911: ['out', 'seat', 'slide'], sg: ['shell', 'pump_back', 'pump_fwd'],
};
// A bolt-action's "release" is its bolt running home. Otherwise borrow from the closest family.
const ALIAS = { bolt: { release: 'bolt_fwd' }, awm: { release: 'bolt_fwd' } };
const FALLBACK = { release: 'ar', rack_back: 'ak', rack_fwd: 'ak', tap: 'ar', slide: 'pistol', shell: 'sg', pump_back: 'sg', pump_fwd: 'sg' };

const FAMILY = { m4: 'ar', scar: 'scar', ak: 'ak', rpk: 'rpk', vss: 'vss', mp5: 'smg', m24: 'bolt', awm: 'awm', m870: 'sg', p226: 'pistol', m1911: 'm1911' };
export function foleyFamily(stats) {
  return FAMILY[stats.id] ?? (stats.pistol ? 'pistol' : stats.tube ? 'sg' : stats.modes?.[0] === 'bolt' ? 'bolt' : stats.pose === 'ak74' ? 'ak' : 'ar');
}
/** Empty-reload bolt action when no rig is at hand (ViewModel._emptyAction decides on the live rig). */
const ACTION = { ar: 'release', awm: 'release', scar: 'rack', ak: 'rack', rpk: 'rack', smg: 'rack' };
export const defaultAction = (stats) => ACTION[foleyFamily(stats)] ?? null;

/** Bank name of a family's event: rl_<family>_<event> (or the borrowed one), with its file's own family. */
export function sampleOf(family, event) {
  const ev = ALIAS[family]?.[event] ?? event;
  const fam = BANK[family]?.includes(ev) ? family : FALLBACK[ev] ?? 'ar';
  return { name: `rl_${fam}_${ev}`, family: fam, event: ev };
}

/** Every bank file: [audio name, url]. */
export function foleyFiles(dir = './assets/audio/foley/reload/') {
  const out = [];
  for (const [fam, events] of Object.entries(BANK)) {
    for (const ev of events) for (let i = 0; i < VARIANTS; i++) out.push([`rl_${fam}_${ev}`, `${dir}${fam}_${ev}_${i}.ogg`]);
  }
  for (let i = 0; i < VARIANTS; i++) out.push(['rl_pouch', `${dir}pouch_${i}.ogg`]);
  return out;
}

/** Visual events of a magazine reload as [event, u] (u = reload progress). */
export function reloadMarks(type, { sidearm = false, action = null } = {}) {
  if (sidearm) {
    const m = PISTOL_MARKS;
    return [['out', m.release], ['pouch', m.pouch], ['seat', m.seat], ...(type === 'empty' ? [['slide', m.slide]] : [])];
  }
  const act = type === 'empty' ? action : null;
  const k = act ? emptyTplU : (u) => u, T = TPL_MARKS;
  const marks = [['out', k(T.strip)], ['pouch', k(T.pouch)], ['tap', k(T.tap)], ['seat', k(T.seat)]];
  if (act === 'rack') marks.push(['rack_back', BOLT_MARKS.rack.rear], ['rack_fwd', BOLT_MARKS.rack.home]);
  if (act === 'release') marks.push(['release', BOLT_MARKS.release.home]);
  return marks;
}

/** Marks of one animated weapon state: 'shell' (one tube step), 'pump' or 'bolt' (bolt-action cycle). */
export function stepMarks(kind) {
  if (kind === 'shell') return [['shell', SHELL_MARKS.insert]];
  if (kind === 'pump') return [['pump_back', PUMP_MARKS.rear], ['pump_fwd', PUMP_MARKS.home]];
  const b = BOLT_CYCLE_MARKS;
  return [['bolt_up', b.up], ['bolt_back', b.rear], ['bolt_fwd', b.home], ['bolt_down', b.down]];
}

function cues(stats, marks, dur) {
  const fam = foleyFamily(stats);
  return marks.map(([event, u]) => {
    const at = u * dur;
    const s = event === 'pouch' ? { name: 'rl_pouch', family: '', event } : sampleOf(fam, event);
    return { event, name: s.name, at, when: Math.max(0, at - preOf(s.family, s.event)), volume: GAIN[event] };
  });
}

/** Cues of a tactical / empty reload lasting dur seconds: { event, name, at (visual event, s), when (start), volume }. */
export function reloadCues(stats, type, dur, { sidearm = !!stats.pistol, action = defaultAction(stats) } = {}) {
  return cues(stats, reloadMarks(type, { sidearm, action }), dur);
}

/** Cues of a shell step, pump or bolt cycle lasting dur seconds. */
export function stepCues(stats, kind, dur) {
  return cues(stats, stepMarks(kind), dur);
}
