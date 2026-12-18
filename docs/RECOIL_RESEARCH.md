# Recoil & spread research (Ironline weapon feel)

> **Status:** sections 1–2 are research notes; section 3 (implementation and per-weapon table) matches the current
> code (`WeaponDefs.js` `rc`, `Recoil.js`); section 4 lists proposals not yet built.

The goal is guns that climb up and slightly right the way real rifles do. Controlling that should take skill,
and taps and short bursts should beat spraying past about 15 m without the game ever feeling unfair. This
document collects what realistic and competitive shooters do, the real-world physics behind it, and how Ironline
maps both onto code (`src/game/weapons/WeaponDefs.js` `rc`, `Weapon.js`, `Recoil.js`, `Bot._recoilComp`).

> Source note: most studio pages (BI wiki, dev.arma3.com, joinsquad.com, ubisoft.com, thefirearmblog) were
> unreachable from the build sandbox. Findings below come from search-indexed excerpts of those pages and from
> community documentation. Claims marked *community* are player observations, not developer specs.

## 1. How the reference games model it

| Game | Vertical / horizontal | Recovery | First shot vs sustained | Free aim / sway | Visual vs real |
|---|---|---|---|---|---|
| **Insurgency: Sandstorm** | Per-weapon vertical + horizontal; hip-fire recoil reported ~2-3x ADS, horizontal much stronger at the hip (*community*) | Little auto-recovery; you pull down. The "Recoil Grip" reduces vertical recoil for follow-ups | Players report the first shots kick hardest and sustained auto settles slightly (*community*, disputed) | Free-aim at the hip: the gun moves inside the screen, and shots go where the *weapon* points. An optional "dead zone" (default off since 1.7) | The "November update" made *visual* recoil punchier separately from recoil values; 7.62 weapons retuned harder |
| **Arma 3** (`CfgRecoils`) | Each shot moves the muzzle to a random point in an ellipse (`muzzleOuter` x/y offset + a/b magnitude), so drift is biased and random | Split into **permanent** (muzzle rise you must compensate) and **temporary** (shake that returns) | `kickBack` random rearward force; `kickVisual` scales camera-only kick | Stance precision coefficients multiply sway. **Resting** cuts sway and recoil; a **deployed bipod** removes almost all. `recoilProneCoef` per weapon. Fatigue raises sway | `kickVisual` (camera) is separate from the muzzle displacement |
| **Squad** (ICO 2023, 10.4 2026) | "More detailed recoil system"; **bullets follow the barrel**, not the screen centre | n/a | Long firefights by design; suppression adds sway + flinch | Sway/steadiness rework; 10.4 makes sway *predictable*. Suppression blocks hold-breath | Barrel-following means visual sway is real aim error |
| **Escape from Tarkov** | Vertical + horizontal recoil stats; attachments (stocks, buttpads, grips, muzzles) cut each as a % | **Convergence** = how fast the weapon returns toward its start after each shot (an auto-compensation stat) | Community complains the first ~3 shots kick too hard | Ergonomics drives sway/stamina | **Camera recoil** is a separate stat (BSG cut it 20% globally) |
| **Hell Let Loose** | Per-weapon totals (MP40/STG/BAR lowered in patches) | n/a | MG hip fire is crawl-speed and inaccurate; deployed MG is the point | Suppression flinch; bipod deploy is the MG's role | n/a |
| **Ground Branch** | Realism-focused; per-weapon handling (MP5 "good recoil control") | n/a | n/a | n/a | n/a |
| **Rainbow Six Siege** | 2020+ multi-stage recoil: **bullet 1 goes exactly where you aim**; bullet 2 gets a left/right value; later bullets use other data sets. LMGs get the strongest vertical and lateral recoil after sustained fire | n/a | Recoil **intensifies with sustained fire** | n/a | Removed the camera offset because sights and world parallax disagreed: aim follows sights |
| **CS2** | Fixed, learnable pattern per weapon (AK: ~4-9 rounds near-vertical, then a left then right swing) + random inaccuracy layered on top | Pattern index decays back gradually after release; firing mid-recovery starts from the current index | First bullet = crosshair (inaccuracy only); 2-4 round bursts/taps advised at range | None (movement inaccuracy instead) | Viewpunch is visual; the spray pattern is real |
| **Battlefield** | Recoil up/left/right per weapon + **first-shot recoil multiplier** (BF4 M240B 0.5 → 1.4) | n/a | Spread increase per shot; BF6 (2026) increased deviation after the first shot to **push burst fire at range** | n/a | n/a |

Takeaways for us:
1. **The first shot has a small random offset.** A rested opening shot samples the profile's base spread around the aim direction.
2. **Recoil should be learnable but not a script.** It should be a deterministic per-weapon shape (CS2, R6) plus
   bounded randomness (Arma's ellipse, Insurgency's horizontal).
3. **Separate recoil into a permanent part you compensate and a transient part that returns** (Arma
   permanent/temporary, Tarkov convergence). Full auto-recovery (CoD/Valorant style) removes the skill.
4. **Visual kick is not aim change** (Arma `kickVisual`, Tarkov camera recoil, R6 removing camera offset).
   Bullets follow the weapon (Squad).
5. **Sustained fire gets worse** (R6, BF6 deviation, LMG penalties). Short bursts are the intended range technique.
6. **Stance and bracing matter more than attachments** (Arma resting/bipod, HLL deployed MG).

## 2. Real-world physics

**Why the muzzle climbs.** Recoil acts along the bore, which sits *above* the shoulder/grip contact. The
resulting moment rotates the muzzle up ([bore axis](https://en.wikipedia.org/wiki/Bore_axis)). The bigger the
bore-over-shoulder offset and the impulse, the more flip. A straight-line stock (AR-15/M4, SCAR) puts the
bore nearly in line with the shoulder. The AK's dropped stock plus the gas piston above the bore adds an
unbalanced moving mass and a sharper "rock".

**Why it drifts right (for a right-handed shooter).** The gun pivots up and *away from the support shoulder*,
so the direction depends on the dominant hand. The AK is famous for "up and to the right", which is why the AKM's
slant brake vents gas up-right to push the muzzle **down-left**. It is offset about 22 degrees for right-handed
full-auto fire ([TFB](https://www.thefirearmblog.com/blog/2018/03/26/why-is-the-akms-muzzle-brake-canted/)).
The AK also "jumps": its long-stroke piston and heavy carrier slam at each end of travel, so its horizontal
component is more erratic than an AR's buffer-tube push.

**Cyclic rate.** Above about 600 rpm the muzzle has not returned before the next round fires, so climb
accumulates. Trained shooters can control 400-600 rpm. In a right-handed 100 yd controllability test of an
M16-class rifle, round 2 landed about 1 ft up-right of round 1 and round 3 another 2 ft, and shooters needed until
about round 7 to force shots back (patents US5485776, US8899141). For a heavier recoiling 7.62 NATO rifle the
controllability problem "greatly worsens".

**Recoil per cartridge** (free recoil, computed with the SAAMI-style momentum formula, gas velocity 4000 fps for
rifles and 1.5x muzzle for pistols/shotgun; the impulse drives per-shot muzzle rise):

| Cartridge / gun (loaded mass) | Impulse N·s | Free recoil ft·lbf | Ironline `rc.up` (deg/shot ADS) |
|---|---|---|---|
| 9x19 124 gr / MP5 (6.6 lb), roller-delayed | 3.3 | 1.3 | 0.20 (softest; roller delay + low mass bolt) |
| 5.45x39 / RPK-74 (11 lb) | 5.1 | 1.9 | 0.30 (heavy gun, low impulse; builds over a long string) |
| 5.56x45 M855 / M4 (7.5 lb) | 5.8 | 3.6 | 0.34 |
| 5.56x45 / SCAR-L (7.3 lb) | 5.8 | ~3.7 | 0.36 (slower 625 rpm, cleaner) |
| 9x39 SP-5 / VSS (5.7 lb) | 4.9 | 3.4 | 0.48 (heavy slow bullet in a very light gun: bouncy on auto) |
| 7.62x39 M43 / AKM (8 lb) | 7.7 | 6.0 | 0.50 (+ high bore, piston: harshest rifle) |
| 9x19 / P226 (2.1 lb) | 3.0 | 3.5 | 1.0 (pistol flip, returns well) |
| .45 ACP / M1911 (2.4 lb) | 3.9 | 5.1 | 1.5 (slower, bigger push) |
| 7.62x51 M118LR / M24 (12 lb) | 12.5 | 10.4 | 3.0 |
| .338 LM / AWM (15 lb) | 21.7 | 25.5 | 4.0 (default brake + bipod) |
| 12 ga 00 buck / M870 (7.6 lb) | 15.6 | 26 | 4.6 |

Published comparisons agree: 5.56 is about 3-6 ft·lbf, 7.62x39 is about 30-40% more than 5.56, and .308 is
about 13-20 ft·lbf depending on load and rifle weight.

## 3. What Ironline does (implementation)

**Per-shot recoil** (`Weapon.recoilShape`, profile `rc` in `WeaponDefs.js`), in degrees, aimed and standing:
- vertical `up x shape(i) x (1 +- vj)`, where `shape` = `first` on shot 0 (the jump), climbing 1.04-1.2 over
  shots 1-5 (muzzle hasn't returned), then settling to `tail` (<1 the shooter "locks in", >1 the gun keeps
  building, e.g. RPK);
- horizontal `h x driftMul + wa x sin(2*pi*i/wp + ph) + jit x (1 + 0.05*min(i,10)) x rand(+-1)`: a mean
  rightward drift, a learnable left/right wander (the "S" of the pattern), and jitter that grows over a long string.

**Modifiers** (`Weapon.recoilMods`, `RECOIL_MOD`): hip 1.45x vertical and 2x horizontal (Insurgency hip
behaviour, scaled by ADS blend); crouch 0.85/0.8; **bipod only when crouched (braced)** 0.55/0.45 and half the
bloom; moving +15%/+40% at a full run; airborne 1.5x; attachments via `vRecoil`/`hRecoil` plus a new `drift`
(the brake cancels 35% of the mean drift like an AKM slant brake, the compensator 15%). Suppressor -8%
vertical, long barrel -4%, short barrel +8%/+6%.

**Aim movement.** The game advances `AimRecoil` up to each scheduled shot and then through the
rest of the frame. Two shots in one frame have separate aim directions. A new press cannot borrow
time from the preceding frame. The kick reaches about 95% of its final value in 80 ms.

Recovery starts after 1.35 shot intervals, clamped to 160–300 ms. The fraction of uncompensated
motion that returns falls from `recS` for a tap to `recL` for ten or more shots. It eases back at
7/s times the recovery modifier. Firing again pauses this return. Each mouse delta can cancel
the older return first and then the new motion, spending each part of that delta only once.

**Visual only:** the camera kick spring (`FPCamera.addKick`) and the viewmodel flip (`ViewModel.onFire`) follow
the shot's direction but never change where bullets go. `Game._playerFire` now fires along the true aim
(`player.yaw/pitch`) instead of the camera quaternion, so the punch, shake and head-bob curves are felt rather
than acting as a hidden aim offset.

**Spread and bloom.** Every projectile samples a slightly center-weighted disc around the current aim.
The base angle varies by profile and narrows smoothly through the entire zoom transition. The same angle
covers a larger area at greater distances. A centered hit is possible at any range. Both players and bots
use the same cone and each pellet draws its own offset. The laser bonus applies once while switched on.

Each shot captures the current spread before adding `spreadPerShot` to bloom, capped at `spreadMax`.
Aimed fire keeps 46% of each increment, starting with the second shot. Recovery starts after one
shot interval (capped at 150 ms) plus 125 ms. The simulation counts only time past the boundary.
The two grip options reduce starting ADS spread by 22% and 14% respectively. The zoom level
does not change that angle.

[EA’s Battlefield 6 update 1.3.3.0](https://www.ea.com/games/battlefield/battlefield-6/news/battlefield-6-game-update-1-3-3-0)
reports a 14% average increase in dispersion growth with emphasis on the first follow-up.
Ironline raises the aimed contribution from 40% to 46%, removes the two-shot grace period
and sets the starting angles separately using [Depot hit tests](QA_REPORT.md#checked-on-this-revision).
The update does not specify starting angles.

**Bots** (`Bot._recoilComp`): bots get the same shot.pitch/yaw. The part they fail to control (1-recoilCtl
vertical, 1-0.8·recoilCtl horizontal, plus misjudge noise that grows as skill drops) is a hidden muzzle offset
that their target-tracking loop cannot see. Within a string it decays only at 0.6+9·ctl² per second, and
after a pause of 0.2 s or more at 2+10·ctl per second.

### Game profile data

[WeaponDefs.js](../src/game/weapons/WeaponDefs.js) contains the current per-profile values.
Use `adsSpread` for the unaided base angle and `computeStats` for the selected loadout.
The [fixed-aim replay](../tools/qa/dispersion.test.mjs) isolates spread. The
[timing test](../tools/qa/followup_timing.test.mjs) checks actual aim motion during play.

Tuning harness: `node tools/spray_sim.mjs` (headless, real Weapon/AimRecoil code; `--old <root>` for an older
tree). In-engine QA: `tools/qa/suites/w_spray.json` (+ `w_spray.lib.js`).

## 4. Not done yet (proposals)
- **Free-aim / deadzone at the hip** (Insurgency, Arma): the weapon moves inside the screen and bullets follow it.
  It needs viewmodel/crosshair work and a settings toggle, so it is not in this pass.
- **Idle ADS sway / breathing for all rifles** (Arma stance coefficients, Squad predictable sway); currently only
  the sniper overlay sways.
- **Resting on cover** (Arma) as an auto-brace when the muzzle is near a ledge; stock/buttpad attachment slot (Tarkov).
- **Suppression** flinch/sway (Squad, HLL).

## 5. The AK's reputation (December 2026 pass)

"Doesn't the AK famously kick hard? It's pretty tame." Measured through the real code (default loadouts,
standing; `tools/qa/rifle_recoil.test.mjs` locks the result):

- **Aim:** the AK already climbed 1.64x the M4 per aimed shot, but its default slant brake cancelled most of its
  drift (0.05 deg/shot right, *less* than the M4's 0.06), so it sprayed a tidy vertical line.
- **Feel:** the gun and camera kick both scale with `sqrt(kick)`: 0.80 (AK with brake) against 0.74 (M4). Its hip
  tap pitched the gun 1.14x the M4's and the camera 1.08x. In sustained fire the 600 rpm AK moved the gun and the
  camera *less* than the 780 rpm M4 (0.84x and 0.9x). That is the "tame" part.

References, AK : M4 (vertical; horizontal where it exists):

| Source | Vertical | Horizontal | Note |
|---|---|---|---|
| Real, free recoil impulse (M43 in an 8 lb AKM, M855 in a 7.5 lb M4, gas 4000 fps) | 1.37 (7.6 vs 5.6 N·s) | | |
| Real, free recoil energy (same) | 1.76 (6.0 vs 3.4 ft·lbf) | | AKM climbs up-right; its slant brake is cut for it |
| MW2019, base guns, 30 rds standing (NotMegatron via MP1st) | 1.33 | 0.44 | 5 rds: 1.05 / 2.0 |
| Escape from Tarkov, default presets (tarkov.aquapado.com) | 1.15 (90 vs 78) | 0.99 (221 vs 224) | lowest-recoil builds 1.40 (66 vs 47) |
| Insurgency: Sandstorm stat bars (gamersdecide) | 1.12 (28 vs 25) | 1.86 (13 vs 7) | |
| BF2042 (sym.gg data), AK-24 5.45 vs M5A3 | 1.17 (0.41 vs 0.35 deg) | 3.0 (+-0.15 vs +-0.05 deg) | first shot 1.09 |
| BF6 v2.1.1 (sym.gg data), NVO-228E 7.62x39 vs M4A1 | 0.85 (0.61 vs 0.71) | 0.94 | balance over realism; no AKM |
| MW4 (codmunity EaseScore) Kastov 762 vs M4 | 1.40 harder overall | | |
| Squad | no public per-gun data | | |
| **Ironline before** (aimed) | 1.64 per shot, 1.75 over 30 rds | 0.83 drift, 2.0 jitter | gun 1.14, camera 1.08 |
| **Ironline after** (aimed) | 1.86 per shot, 2.0 over 30 rds | 2.0 drift, 2.3 jitter | gun 1.95, camera 2.0 (hip tap) |

The AK now aims at the real energy ratio rather than the gentler game ratios: `rc` up 0.76, first 1.5, tail 1.0
(the climb keeps building), drift 0.2 (0.13 after the brake), jitter 0.34, and `recS` 0.82 so a tap still settles
(25 m aimed taps stay at 60% on a torso, 63% before). `kick` 1.7 makes the gun ride up and back about twice the M4's,
and `cam` gives it its own camera punch (0.24 deg hip, 0.17 deg aimed, with a random roll and yaw shake) instead of
the shared `sqrt(kick)` one. Measured out of order and corrected: the VSS kicked as hard as the AK (`up` 0.625 to
0.36, `kick` 0.5), the SCAR no harder than the M4 (`up` 0.56, `kick` 0.75), and the gun kick of the 1000 rpm MP5
and 650 rpm RPK in sustained fire (`kick` 0.34 / 0.72). Bots use the same shot recoil, so recruit-level AK and SCAR
bots lose about 4 points of torso hit rate at 20 m (about 1.5 at 40 m) and recruit VSS bots gain about 11 (3 at 40 m); hardened and veteran bots are
within about 1 point.

## Sources
- Arma 3 CfgRecoils (BI wiki): https://community.bistudio.com/wiki/cfgRecoils
- Arma 3 ItemInfo config (recoilCoef / recoilProneCoef): https://community.bistudio.com/wiki/Arma_3_ItemInfo_Config_Reference
- Arma 3 OPREP weapon sway & fatigue: https://dev.arma3.com/post/oprep-weapon-sway-fatigue
- Arma 3 OPREP weapon inertia: https://dev.arma3.com/post/oprep-weapon-inertia
- Arma 3 Stamina: https://community.bistudio.com/wiki/Arma_3_Stamina
- Insurgency wiki, Aiming (free-aim): https://insurgency.fandom.com/wiki/Aiming
- Insurgency: Sandstorm Recoil Grip: https://insurgency.fandom.com/wiki/Recoil_Grip ; Compensator: https://insurgency.fandom.com/wiki/Compensator
- Sandstorm November update (visual recoil "punchy", 7.62 recoil): https://forums.focus-entmt.com/topic/31763/november-8th-update-now-live
- Sandstorm hip vs ADS recoil / third-shot reports (community): https://steamcommunity.com/app/581320/discussions/0/2644126542302193462 , https://forums.overclockers.co.uk/posts/33101888/
- Sandstorm dead zone (community): https://steamcommunity.com/app/581320/discussions/0/2520275467392867731
- Squad Infantry Combat Overhaul: https://joinsquad.com/archive/infantry-combat-overhaul-10b70 ; revisit: https://www.joinsquad.com/archive/revisiting-the-infantry-combat-overhaul-c0926
- Squad 10.4 patch notes: https://patched.gg/games/squad/squad-104-patch-notes
- Tarkov performance modifiers / recoil: https://escapefromtarkov.fandom.com/wiki/Performance_modifiers
- Tarkov recoil and camera recoil changes: https://afkgaming.com/esports/news/escape-from-tarkov-recoil-changes-more-latest-patch-notes , https://www.gamepressure.com/S013-amp.asp?ID=21656 , https://www.ggrecon.com/guides/escape-from-tarkov-0-13-0-2-patch-notes/
- Tarkov convergence (RU guide): https://vk.ru/@metadvijenie-otdacha-v-eft
- Rainbow Six Siege recoil rework: https://www.ubisoft.com/en-us/game/rainbow-six/siege/news-updates/2vKaDckg5VPV1ViA4p8KM
- CS2 recoil: https://refrag.gg/blog/spray-science-how-does-weapon-recoil-function-in-cs2 , https://csdb.gg/recoil-patterns/ , https://guildorder.com/games/csgo/guides/spray-control-theory
- Battlefield 4 M240B first-shot multiplier: https://battlefield.fandom.com/wiki/M240/Battlefield_4 ; BF6 gunplay changes: https://www.altchar.com/game-news/battlefield-6-details-major-gunplay-changes-ahead-of-next-update-ajOf56Z8oTIj
- Hell Let Loose changelog/MG discussion: https://steamcommunity.com/app/686810/discussions/0/2520275467400291173
- Ground Branch: https://imfdb.org/wiki/Ground_Branch , https://www.groundbranch.com/about/
- AKM slant brake: https://www.thefirearmblog.com/blog/2018/03/26/why-is-the-akms-muzzle-brake-canted/ ; https://army.ca/forums/threads/why-is-the-ak-47-barrel-cut.45303/post-397112
- Bore axis: https://en.wikipedia.org/wiki/Bore_axis ; AR vs AK recoil: https://gunmagwarehouse.com/blog/ar-vs-ak-one-guys-perspective/
- MP5 roller-delayed blowback: https://en.wikipedia.com/wiki/MP5 , https://historyrise.com/article/a-technical-breakdown-of-the-mp5s-blowback-operation-system/
- Cyclic rate vs controllability: https://patents.google.com/patent/US5485776 , https://patents.google.com/patent/US8899141
- Recoil energy references: https://snipercountry.com/?p=2348 , https://ammodotcom.substack.com/p/how-does-308-recoil-compare-to-other , https://www.sportsmans.com/recoil-table
- 1911 bore axis / .45 vs 9 mm: https://www.sportsmans.com/1911-collection/c/cat140923?page=1
- MW2019 assault rifle spray data (NotMegatron): https://mp1st.com/news/modern-warfare-recoil-patterns-for-assault-rifles-detailed
- Tarkov builds: https://tarkov.aquapado.com/guide/en/mods/kalashnikov-akm-762x39-assault-rifle/ , https://tarkov.aquapado.com/guide/en/mods/colt-m4a1-556x45-assault-rifle/ ; receivers: https://tarkovforge.com/weapons/kalashnikov-akm-762x39-assault-rifle
- Sandstorm stats: https://gamersdecide.com/articles/insurgency-sandstorm-best-assault-rifles , https://gamersdecide.com/articles/insurgency-sandstorm-best-carbines
- BF2042 / BF6 weapon data: https://sym.gg/legacy/pages/bf2042/data/bf2042.json , https://sym.gg/legacy/pages/bf6/data/bf6.json
- MW4 Kastov 762 vs M4: https://codmunity.gg/compare/mw4/kastov-762-vs-m4
