import { ageSign } from './maps/Signage.js';
import * as THREE from 'three';

// Put the light beside the B2 jamb, clear of the middle of the approach.
// The collision body, electrical cutout and concrete pad share this centre.
export const receivingLight = [56.96, 3.36];

// [left edge, right edge, z, which end is open, route]. Stagger the returns so the
// back aisle remains continuous without exposing a straight shot down the strip.
export const depotReturns = [
  [-57.85, -52, -17.25, 1, 0], [-55.5, -50, 16.75, -1, 2],
  [53.8, 57.85, -17.25, -1, 0], [51.5, 55.6, 16.75, 1, 2],
  [-54.65, -50, -22.95, -1, 0], [-54.65, -50, -2.25, -1, 1],
  [-54.65, -50, 2.25, -1, 1], [-54.65, -50, 27.4, -1, 2],
];

// One sheet, one material for both sides of every sign. Match the map's three lane colours.
function laneSigns() {
  const sheet = document.createElement('canvas');
  sheet.width = 1024; sheet.height = 384;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#18292e';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.textBaseline = 'middle';
  for (const [i, label] of ['WAREHOUSE', 'COURTYARD', 'OFFICE'].entries()) {
    const color = ['#ffc75a', '#52e4bd', '#ff87a0'][i];
    for (let side = 0; side < 2; side++) {
      const x = 512 * side, y = i * 128;
      ctx.fillStyle = color;
      ctx.fillRect(x + 14, y + 14, 96, 100);
      ctx.fillStyle = '#15242a';
      ctx.font = 'bold 84px sans-serif';
      ctx.fillText('ABC'[i], x + 31, y + 68);
      ctx.fillStyle = '#e7e5d5';
      ctx.font = 'bold 55px sans-serif';
      ctx.fillText(label, x + 129, y + 67, 257);
      const d = side ? 1 : -1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(x + 446 - d * 37, y + 64);
      ctx.lineTo(x + 446 + d * 35, y + 64);
      ctx.moveTo(x + 446, y + 27);
      ctx.lineTo(x + 446 + d * 37, y + 64);
      ctx.lineTo(x + 446, y + 101);
      ctx.stroke();
      ctx.fillStyle = '#acaaa1';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('NORTH  YARD    /    PEDESTRIAN ROUTE', x+130, y+106, 252);
      ageSign(ctx, x, y, 512, 128, i*2 + side + 21, 'salt');
    }
  }
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.7, emissiveMap: map, emissive: 0x424242 });
  mat.name = 'laneSigns';
  return mat;
}

export function buildSpawnBays(level) {
  const signs = laneSigns();
  const trim = { nav: false, collide: false, map: false, cast: false };
  for (const [left, right, z, open, lane] of depotReturns) {
    const x = (left + right) / 2, w = right - left;
    level.box('concreteDirty', x, 1.8, z, w, 3.6, 0.34, { uv: 2.5 });
    level.box('concrete', x, 3.61, z, w + 0.08, 0.08, 0.42, trim);
    const end = x + open * (w / 2 - 0.17);
    for (const face of [1, -1]) {
      const wallZ = z + 0.17 * face;
      const normal = new THREE.Vector3(0, 0, face);
      level.decalA('tape', new THREE.Vector3(end, 1.45, wallZ), normal, 2.5, 0.23, Math.PI / 2);
      const plane = new THREE.PlaneGeometry(1.92, 0.48), uv = plane.attributes.uv;
      // At the west transfer, the outer signs face the spawn strip.
      // Inside the canopy, point through to the yard. The south backing
      // plate carries the three chevrons fitted in DepotApproaches.
      const inside = lane === 1 && z * face < 0;
      const col = face * (inside ? 1 : open) > 0 ? 1 : 0;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (col * 512 + 3 + 506 * uv.getX(i)) / 1024, 1 - (lane * 128 + 125 - 122 * uv.getY(i)) / 384);
      }
      level.box('metalDark', x, 1.84, wallZ + face * 0.018, 1.96, 0.52, 0.036, trim);
      if (inside && z > 0) continue;
      if (face < 0) plane.rotateY(Math.PI);
      plane.translate(x, 1.84, wallZ + face * 0.04);
      level.mesh(signs, plane, { cast: false });
    }
  }
}
