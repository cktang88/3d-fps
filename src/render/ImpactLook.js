// What a bullet strike looks like on each surface, paired with the sound
// layers in core/Audio.js (bulletImpact). Pure data and arithmetic: the
// particle and decal pools in Effects.js read a plan from here.
//
// References: slow-motion footage of rifle rounds on concrete, steel plate,
// timber and soil (a fast cone of pulverised dust that blooms and hangs,
// grit and chips falling out of it; short orange spark streaks off steel
// with a grey lead smear or a clean punched hole in sheet; splinters and
// fibre off wood; a narrow soil column on dirt; a thin water column with
// droplets), and how modern shooters show it (Battlefield V/2042, Call of
// Duty MW2019 and later, Escape from Tarkov, Insurgency: Sandstorm, The
// Finals): one sharp, brief burst per hit, colour taken from the struck
// material, debris obeying gravity, and a decal sized to the round rather
// than a large splat.

// Collider tags that share a look (as Audio's SURFACE_ALIAS does for sound).
const ALIAS = {
  stone: 'concrete', tile: 'concrete', tiles: 'concrete', asphalt: 'concrete',
  gravel: 'dirt', sand: 'dirt', mud: 'dirt', ground: 'dirt', grass: 'dirt', sandbag: 'dirt',
  foliage: 'soft', rubber: 'soft', plastic: 'soft', fabric: 'soft',
};

// dust: pale puff colour; chip: debris colour; burst: fast cone particles;
// hang: slow lingering puffs; chips/shards: debris and stretched streaks;
// decal: the pool it marks (null: none); size: decal diameter range in m.
export const LOOKS = {
  concrete: {
    dust: [0.74, 0.72, 0.68], chip: [0.46, 0.45, 0.42], grit: [0.6, 0.58, 0.54],
    burst: 3, hang: 3, alpha: 0.34, chips: 6, shards: 5, sparks: 0.12, flash: [1.3, 1.2, 1.05],
    decal: 'concrete', size: [0.075, 0.11],
  },
  brick: {
    dust: [0.7, 0.52, 0.44], chip: [0.46, 0.24, 0.17], grit: [0.6, 0.38, 0.3],
    burst: 3, hang: 3, alpha: 0.36, chips: 7, shards: 5, sparks: 0.08, flash: [1.3, 1.1, 0.95],
    decal: 'concrete', size: [0.08, 0.12],
  },
  plaster: {
    dust: [0.88, 0.87, 0.84], chip: [0.82, 0.8, 0.76], grit: [0.8, 0.78, 0.74],
    burst: 4, hang: 3, alpha: 0.42, chips: 5, shards: 4, sparks: 0, flash: null,
    decal: 'concrete', size: [0.08, 0.12],
  },
  metal: {
    dust: [0.52, 0.52, 0.5], chip: [0.3, 0.3, 0.3], grit: [0.35, 0.35, 0.34],
    burst: 1, hang: 0, alpha: 0.12, chips: 1, shards: 0, sparks: 1, flash: [3, 2.4, 1.6],
    decal: 'metal', size: [0.045, 0.07],
  },
  wood: {
    dust: [0.6, 0.48, 0.34], chip: [0.55, 0.42, 0.27], grit: [0.6, 0.48, 0.32],
    burst: 2, hang: 1, alpha: 0.26, chips: 3, shards: 7, sparks: 0, flash: null,
    decal: 'wood', size: [0.05, 0.08],
  },
  dirt: {
    dust: [0.5, 0.42, 0.32], chip: [0.24, 0.19, 0.14], grit: [0.34, 0.27, 0.2],
    burst: 2, hang: 3, alpha: 0.42, chips: 7, shards: 6, sparks: 0, flash: null,
    decal: 'dirt', size: [0.07, 0.11],
  },
  soft: {
    dust: [0.62, 0.58, 0.5], chip: [0.5, 0.46, 0.38], grit: [0.72, 0.68, 0.6],
    burst: 2, hang: 1, alpha: 0.24, chips: 0, shards: 4, sparks: 0, flash: null,
    decal: null, size: [0, 0],
  },
  snow: {
    dust: [0.88, 0.92, 0.96], chip: [0.7, 0.8, 0.88], grit: [0.82, 0.88, 0.91],
    burst: 3, hang: 2, alpha: 0.31, chips: 0, shards: 3, sparks: 0, flash: null,
    decal: null, size: [0, 0],
  },
  ice: {
    dust: [0.8, 0.89, 0.95], chip: [0.67, 0.82, 0.92], grit: [0.8, 0.9, 0.97],
    burst: 2, hang: 1, alpha: 0.23, chips: 6, shards: 4, sparks: 0, flash: null,
    decal: null, size: [0, 0],
  },
  water: {
    dust: [0.86, 0.9, 0.94], chip: [0.7, 0.78, 0.84], grit: [0.8, 0.86, 0.92],
    burst: 0, hang: 2, alpha: 0.22, chips: 0, shards: 10, sparks: 0, flash: null,
    decal: null, size: [0, 0],
  },
  glass: {
    dust: [0.86, 0.9, 0.92], chip: [0.7, 0.8, 0.85], grit: [0.8, 0.88, 0.92],
    burst: 1, hang: 0, alpha: 0.1, chips: 6, shards: 0, sparks: 0, flash: [1.6, 1.8, 2],
    decal: null, size: [0, 0],
  },
};

/** The look a collider tag uses. Unknown tags fall back to concrete, as in Audio. */
export function lookName(surface) {
  const name = ALIAS[surface] ?? surface;
  return LOOKS[name] ? name : 'concrete';
}

const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * One strike's plan. dn: cosine between the round's path and the surface
 * normal (-1 head-on, 0 grazing); weight: 'light', 'medium' or 'heavy' for
 * metal (Audio.metalWeight); exit: the round leaving the far face;
 * ricochet: the shared decision from Game.onBulletImpact.
 */
export function impactPlan(surface, { dn = -1, weight = 'medium', exit = false, ricochet = false, rnd = Math.random } = {}) {
  const name = lookName(surface), look = LOOKS[name];
  // 0 head-on, 1 at a grazing angle.
  const graze = 1 - smooth(Math.abs(dn), 0.2, 0.75);
  let decal = look.decal, frame = -1, size = look.size[0] + (look.size[1] - look.size[0]) * rnd();
  let sparks = 0;
  if (name === 'metal') {
    // Thin sheet and slim rails are holed; plates, beams and heavy bodies
    // dent, leaving bright bare metal round a lead smear. Grazing hits
    // skid rather than hole even thin sheet.
    const punch = (weight === 'light' && graze < 0.6) || exit;
    frame = (punch ? 2 : 0) + (rnd() < 0.5 ? 0 : 1);
    if (weight === 'heavy') size *= 1.15;
    // A steel jacket or core on steel: a short fan of sparks, brighter and
    // longer at a graze, fewer through thin sheet that gives way.
    sparks = Math.round((punch ? 4 : weight === 'heavy' ? 9 : 7) + 8 * graze + 3 * rnd());
  } else if (look.sparks && rnd() < look.sparks * (0.4 + graze)) sparks = 2 + Math.round(2 * rnd());
  if (exit && name !== 'metal') {
    // Exit holes blow out wider and spall more on the far face.
    size *= 1.35;
  }
  return {
    name, look, graze, decal, frame, size,
    // Stretch decals along the round's path when it skims the surface.
    stretch: 1 + 0.9 * graze,
    sparks,
    // Concrete-like faces spall a flake or two when grazed or exited.
    spall: (name === 'concrete' || name === 'brick' || name === 'plaster') && (graze > 0.45 || exit),
    ricochet: !!ricochet,
  };
}
