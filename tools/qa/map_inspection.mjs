// Player foot position followed by look-at point. Shared by screenshots and frustum checks.
export const inspection = {
orchard:[['cellar',-0.6,0,-8.6,0,2,-17],['eastloft',21,0,-15.4,14,2.4,-13],['arbourend',21,0,15.4,19,2.4,22],['pressfront',-2,0,6.5,4,1.7,5]],
keel:[['crew',-43.74,0,-0.5,-36.6,2,0.15],['underdeck',0,0,-13.1,0,2,-22],['millend',23,0,20.6,14,2.2,25],['northshore',0.6,0,-26.8,-6,2.1,-34]],
depot:[['northwest',-42,0,-49,-29,2,-54],['eastcourt',43,0,-34,29,2.3,-33],['southwest',-26.6,0,30.6,-36,2,44],['rear',14,0,50,0,2.1,51],['southeast',44,0,26,36,2.6,19],['westlink',-26,0,-7,-17,2,-3],['northlink',4,0,-16,0,2.5,-28],['office',-2,0,26,-3,2.2,40],['officedesk',-2.35,0,33.6,-0.3,1.85,36.15],['warehouse',0,0,-36,8,2.5,-33]],
caldera:[['backhall',-2.45,0,12.08,-10,1.9,8.64],['undergallery',1.33,0,-9.65,8.8,1.58,-12.03],['eastcold',24,0,-20,32,2.1,-18],['westboiler',-23,0,19,-29,1.8,22]],
saffron:[['northback',19,0,-21.6,27,2,-24],['towerrear',6.28,0,-6.25,5.8,2.4,-14],['eastcourt',27,0,9,33,2,8],['marketrear',0,0,12.3,-8,2.2,15]],
tideway:[['lifeboats',-4,3,-21.3,-10.3,4.3,-33.85],['tramdoors',8.8,0,17.62,9.2,1.52,20.05],['clock',9,0,1.2,15,3.3,0],['coffee',-7.75,0,3.62,-8.37,1.72,6.1],['eastlink',26,0,0,33,2.1,2],['outertram',0,0,20.8,12,1.8,23],['piergate',24.8,0,-19.6,32,2,-22],['westgate',-36.6,0,9.4,-28,2,12]]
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
