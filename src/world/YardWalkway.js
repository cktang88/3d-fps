import * as THREE from 'three';

/** Raised loading bridge over the open centre container in the eastern yard. */
export function buildYardWalkway(level) {
  const x = 34.5, top = 2.85, foot = 12, landing = 5.8, width = 2.7;
  // Flat top only. Keep the ramps and service lane underneath separate.
  level.bridgeDeck = { x, top, landing, halfWidth: width / 2 };
  const edge = width / 2 - 0.06;
  const up = new THREE.Vector3(0, 1, 0);
  const trim = { map: false, collide: false, nav: false };
  const box = (material, x, y, z, w, h, d, options) =>
    level.box(material, x, y, z, w, h, d, { map: false, ...options });

  // Keep the pitch, vertical ends and soffit identical in rendering, Rapier and Recast.
  // The open space below the landings keeps the container doors and service lane usable.
  function incline(material, cx, z0, z1, y0, y1, w, h, solid = true) {
    const length = Math.abs(z1 - z0);
    const g = new THREE.BoxGeometry(w, h, length);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = 0.5 + p.getZ(i) / (z1 - z0);
      p.setY(i, p.getY(i) + y0 + t * (y1 - y0));
    }
    g.translate(cx, 0, (z0 + z1) / 2);
    g.computeVertexNormals();
    level.mesh(material, g, { worldUV: 1.8 });
    if (solid) {
      level.game.physics.addTrimesh(new THREE.Mesh(g), { surface: 'metal' });
      level.navGeos.push(g);
    }
  }

  // Pressed grip ribs. Three facets span the plate and tuck into the painted edge strips.
  // They follow the exact pitch without adding small lips to the walkable surface.
  const footY = level.groundTop(x, foot);
  const pitch = (top - footY) / (foot - landing);
  const surfaceY = (z) => top - Math.max(0, Math.abs(z) - landing) * pitch;
  function grip(z) {
    const g = new THREE.PlaneGeometry(2.12, 1, 1, 3);
    const p = g.attributes.position;
    for (const [i, dz] of [-0.055, -0.027, 0.027, 0.055].entries()) {
      const y = surfaceY(z + dz) + (i === 1 || i === 2 ? 0.016 : -0.001);
      p.setXYZ(i * 2, x - 1.06, y, z + dz);
      p.setXYZ(i * 2 + 1, x + 1.06, y, z + dz);
    }
    const rib = g.toNonIndexed();
    rib.computeVertexNormals();
    level.mesh('steel', rib, { worldUV: 0.8 });
  }

  // Two girders bear on the container's 2.59 m corner rails.
  const deck = box('metalPainted', x, top - 0.07, 0, width, 0.14, 2 * landing);
  level.rainShelter(deck);
  for (const side of [-1, 1]) {
    box('steel', x + side * 1.14, top - 0.20, 0, 0.16, 0.12, 2 * landing, trim);
    for (const end of [-1, 1]) {
      const cx = x + side * 1.14, z = end * (landing - 0.09);
      box('steel', cx, 1.295, z, 0.16, 2.59, 0.16);
      box('metalDark', cx, 0.07, z, 0.26, 0.14, 0.26, trim);
    }
  }

  for (const end of [-1, 1]) {
    const z0 = end * foot, z1 = end * landing;
    level.footSurfaces.push({
      x, z: z0, dx: 0, dz: -end, y: footY, rise: top - footY, run: foot - landing, width, steps: 0, lip: 0,
    });
    const target = new THREE.Vector3(x, top, z1 - end * 1.15);
    (level.stairsAudit ||= []).push({
      name: end < 0 ? 'Yard north ramp' : 'Yard south ramp', ramp: true,
      start: [x, 0.05, z0 + end * 0.7], dir: [0, -end], top, landing: target.toArray(),
    });
    incline('metalPainted', x, z0, z1, footY - 0.07, top - 0.07, width, 0.14);
    for (let i = 0; i < 14; i++) grip(z0 + (z1 - z0) * (i + 0.5) / 14);
    for (const z of [0.55, 1.55, 3.65, 4.65]) grip(end * z);
    for (const side of [-1, 1]) {
      const cx = x + side * edge;
      const height = side < 0 ? 2.25 : end < 0 ? 1.9 : 1.05;
      incline('steel', cx, z0, z1, footY + height / 2, top + height / 2, 0.12, height);
      incline('rackBeam', cx, z0, z1, footY + height, top + height, 0.15, 0.08, false);
      incline('metalDark', cx, z0, z1, footY - 0.07, top - 0.07, 0.16, 0.18, false);
      incline('rackBeam', x + side * 1.13, z0, z1, footY, top, 0.16, 0.04, false);
      if (height > 1.5) {
        // Welded stiffeners on the inside of the tall wind screens.
        const face = cx - side * 0.06, mid = (z0 + z1) / 2;
        const joint = new THREE.Vector3(face - side * 0.018, surfaceY(mid) + 0.14, mid);
        box('rackBeam', joint.x, surfaceY(mid) + height / 2, mid, 0.06, height, 0.13, trim);
        for (const z of [z0 - end * 0.07, z1 + end * 0.07]) {
          level.beam('metalPainted', joint, new THREE.Vector3(joint.x, surfaceY(z) + height - 0.14, z), 0.05, 0.13);
        }
        const labelZ = z0 - end * 2.3;
        level.decalA('sign1', new THREE.Vector3(face, surfaceY(labelZ) + 1.42, labelZ),
          new THREE.Vector3(-side, 0, 0), 0.46, 0.46);
      }
    }
    level.groundDecal('tape', x, z0 + end * 0.2, 2.42, 0.17);
    level.decalA('tape', new THREE.Vector3(x, top, z1 - end * 0.2), up, 2.42, 0.17);
    level.decalA('st07', new THREE.Vector3(x, top, end * 2.6), up, 1.22, 0.58, end > 0 ? 0 : Math.PI);
    level.patrolPoints.push(target);
  }

  // A solid west screen protects the spawn lane. The east parapet overlooks the yard,
  // with a high sheltered section midway across and open views from the landings.
  for (const side of [-1, 1]) {
    const cx = x + side * edge;
    const height = side < 0 ? 2.25 : 1.05;
    box('rackBeam', x + side * 1.13, top, 0, 0.16, 0.04, 10.82, trim);
    box('containerBlue', cx, top + height / 2, 0, 0.12, height, 2 * landing);
    box('rackBeam', cx, top + height, 0, 0.15, 0.08, 2 * landing, trim);
    for (const end of [-1, 1]) {
      box('steel', cx, top + 1.15, end * 1.65, 0.16, 2.3, 0.16);
      box('metalDark', cx, top + height / 2, end * (landing - 0.09), 0.16, height - 0.04, 0.12, trim);
    }
  }
  box('containerBlue', x + edge, top + 1.495, -3.765, 0.12, 0.81, 4.07);
  box('rackBeam', x + edge, top + 1.9, -3.765, 0.15, 0.08, 4.07, trim);
  box('containerBlue', x + edge, top + 1.695, 0, 0.12, 1.21, 3.14);
  const canopy = box('corrugated', x, top + 2.37, 0, width + 0.24, 0.14, 3.7);
  level.rainShelter(canopy);
  for (const end of [-1, 1]) {
    box('rackBeam', x, top + 2.29, end * 1.65, width + 0.08, 0.14, 0.2, trim);
    const face = x - edge + 0.08;
    level.beam('metalPainted', new THREE.Vector3(face, top + 0.14, end * 1.73),
      new THREE.Vector3(face, top + 2.13, end * 5.68), 0.05, 0.14);
    level.decalA('tape', new THREE.Vector3(face - 0.02, top + 1.3, end * 1.95),
      new THREE.Vector3(1, 0, 0), 1.6, 0.16, Math.PI / 2);
  }
  level.decalA('stZone', new THREE.Vector3(x - edge + 0.06, top + 1.29, 0),
    new THREE.Vector3(1, 0, 0), 2.08, 0.65);

  // Stack-end windbreak leaves a turning aisle at the north foot.
  box('corrugated', 36, 2.15, -13.67, 4.2, 4.3, 0.12);
  for (const cx of [33.9, 36, 38.1]) box('steel', cx, 2.15, -13.67, 0.17, 4.3, 0.17, trim);
  box('rackBeam', 36, 4.3, -13.67, 4.36, 0.12, 0.21, trim);
}
