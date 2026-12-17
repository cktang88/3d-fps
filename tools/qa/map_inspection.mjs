// Player foot position followed by look-at point. Shared by screenshots and frustum checks.
export const inspection = {
orchard:[['cellar',-0.6,0,-8.6,0,2,-17],['eastloft',21,0,-15.4,14,2.4,-13],['arbourend',21,0,15.4,19,2.4,22],['pressfront',-2,0,6.5,4,1.7,5]],
keel:[['crew',-43.74,0,-0.5,-36.6,2,0.15],['underdeck',0,0,-13.1,0,2,-22],['millend',16.4,0,24.1,11,2.2,21],['northshore',0.6,0,-26.8,-6,2.1,-34]],
depot:[['northwest',-42,0,-49,-29,2,-54],['eastcourt',43,0,-34,29,2.3,-33],['southwest',-26.6,0,30.6,-36,2,44],['rear',14,0,50,0,2.1,51],['southeast',44,0,26,36,2.6,19],['westlink',-26,0,-7,-17,2,-3],['northlink',4,0,-16,0,2.5,-28],['office',-2,0,26,-3,2.2,40],['officedesk',-2.35,0,33.6,-0.3,1.85,36.15],['warehouse',0,0,-36,8,2.5,-33]],
caldera:[['backhall',-2.45,0,12.08,-10,1.9,8.64],['undergallery',1.33,0,-9.65,8.8,1.58,-12.03],['eastcold',24,0,-20,32,2.1,-18],['westboiler',-25,0,22,-19,2,29]],
saffron:[['northback',19,0,-21.6,27,2,-24],['towerrear',6.28,0,-6.25,5.8,2.4,-14],['eastcourt',27,0,9,33,2,8],['marketrear',0,0,12.3,-8,2.2,15]],
tideway:[['lifeboats',-4,3,-21.3,-10.3,4.3,-33.85],['tramdoors',8.8,0.25,17.62,9.2,1.52,20.05],['clock',9,0,1.2,15,3.3,0],['coffee',-7.75,0,3.62,-8.37,1.72,6.1],['eastlink',26,0,0,33,2.1,2],['outertram',0,0,20.8,12,1.8,23],['piergate',24.8,0,-19.6,32,2,-22],['westgate',-36.6,0,9.4,-28,2,12]]
};

// Standing approaches to the walls and turns introduced by the lane redesign.
// Keep these separate from the original views so old comparisons stay reproducible.
export const joins = {
  caldera: [
    ['transfer', -21.65, 0, -3.8, -15.5, 2.45, 0],
    ['entry', -40.44, 0, 0.84, -35, 1.62, 5.65],
    ['ravine', -22.5, 0, -22.8, -13, 2.05, -23],
    ['westboiler', -25, 0, 22, -19, 2, 29],
    ['boilerReturn', -26.6, 0, 29.4, -15.9, 2.1, 28.9],
    ['intake', -41.33, 0, 0, -35, 2.43, 0],
  ],
  depot: [
    ['westBay', -56.6, 0, 0, -49, 1.4, 0],
    ['eastBay', 54, 0, -6.5, 54, 1.4, 2],
    ['repair', -46.5, 0, -34, -39, 2, -34],
    ['dispatch', 44, 0, 33, 34, 2.4, 35],
    ['northworks', -42, 0, -49, -29, 2.1, -54],
  ],
  keel: [
    ['northshore', 0.6, 0, -26.8, -6, 2.1, -34],
    ['ridge', -7, 3.4, -20, 8, 6, -32],
    ['shelf', -20.45, 0, -24.8, -22.2, 3.1, -29.45],
    ['eastice', 24, 0, -21, 27.9, 3.7, -27.3],
    ['northface', 10.3, 3.4, -22.9, 3.95, 7.5, -30.8],
    ['bluepass', -28.3, 0, -21.8, -24.4, 2.9, -24.8],
    ['southcliff', -30.86, 0, 15.85, -31.22, 10.75, 34],
    ['icegate', -28.1, 0, -19.85, -27, 2, -29.95],
    ['iceinlet', -27.9, 0, -23.4, -24.1, 2.8, -29],
    ['iceapproach', -31, 0, -18, -25.5, 2, -20.7],
    ['annex', 23.8, 0, 27.8, 16.4, 2.7, 27.6],
    ['crew', -43.74, 0, -0.5, -36.6, 2, 0.15],
    ['deckentry', -42.4, 0, 1.48, -36.6, 1.7, 6.4],
  ],
  orchard: [
    ['entry', -31.78, 0, 2.55, -26.66, 2.03, 5.37],
    ['pressCourt', 0, 0, 1.2, 1.1, 2.35, 9],
    ['eastTurn', 21.5, 0, 0.13, 14.143, 2.21, 1.23],
    ['vineFront', 0.39, 0, 15.3, 3.68, 2.46, 10.56],
    ['shortVault', 10.64, 0, 5.27, 10.4, 2.16, 11.45],
    ['teamCourt', -31.87, 0, -6.86, -29.52, 2, 3],
  ],
  saffron: [
    ['coveredArcade', -20.9, 0, 2.1, -14.909, 2.392, 2.43],
    ['teamCourt', -40.5, 0, -0.87, -34.589, 2.596, 0.159],
    ['northGate', -38.8, 0, -2.44, -39.764, 2.263, -8.362],
    ['arcTurn', -14.42, 0, -3.3, -8.516, 1.837, -2.229],
    ['westBend', -33.4, 0, -0.6, -30.4, 2.4, -4.9],
  ],
  tideway: [
    ['ticketoffice', -19.19, 0, -8.84, -12.86, 2.38, -1.1],
    ['westticket', -24.92, 0, -8.18, -15.07, 2.13, -6.46],
    ['quayapproach', 2.85, 0, -16.35, 3.24, 3.12, -6.36],
    ['uppertransfer', -18.9, 0, 4.85, -12, 1.8, -3.05],
    ['westlobby', -38.6, 0, -5.8, -34.06, 1.91, 3.11],
    ['ticketexit', -18.99, 0, -5.72, -15.58, 2.26, -9.95],
    ['eastclock', 18.9, 0, -4.85, 13, 1.8, 3.05],
  ],
};

// Run last, after the regular views. Keep the original pose and field of view.
export function clayView(view) {
  const neutral = `{
    const level = __game.level;
    const Standard = level.mats.get('metalPainted').constructor;
    const clay = new Map();
    level.group.traverse(m => {
      if (!m.isMesh || !m.material?.isMeshStandardMaterial || m.material.transparent || m.material.alphaTest) return;
      // The Orchard fruit shader supplies the sphere geometry as well as
      // its colour. Preserve its depth and normals in the neutral pass.
      if (m.material.name === 'berry') {
        m.material.map = null;
        m.material.color.setHex(0xc9bcae);
        m.material.roughness = .88;
        m.material.needsUpdate = true;
        return;
      }
      const side = m.material.side;
      if (!clay.has(side)) clay.set(side, new Standard({color: 0xc9bcae, roughness: 0.88, side}));
      m.material = clay.get(side);
    });
  }`;
  return { ...view, name: 'clay', eval: (view.eval ?? '') + ';' + neutral };
}
