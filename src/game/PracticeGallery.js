import * as THREE from 'three';
import { G, groups } from '../core/Physics.js';

// The west road has an uninterrupted view up to the elevated 50 m board.
// Depth is measured down the lane from the starting line.
const X = -23, LINE = 15, MID = 10, FAR = 50, EXTRA = 3;
const RAIL = 3.48, RAIL_Y = 4.52, TRAVEL = 1.06, MOVER_RADIUS = 0.46;
const DEPTHS = [5, MID, 20, FAR];
const ATLAS_W = 1536, ATLAS_H = 1024;
const PLATE = [8, 8, 240, 240], TRACK = [264, 8, 736, 240], FAR_PLATE = [1032, 8, 240, 240];
// The space behind the long-range label cells holds coarse pressed-rubber
// tiles, a folded rail section and the warning plates on the returns.
const RUBBER = [272,384,552,116], CHANNEL = [838,384,368,116], NOTICE = [1216,384,304,116];
const DARK = [1304, 32, 48, 160], STEEL = [1376, 32, 48, 160], EDGE = [1448, 32, 48, 160];
const FACES = [[256, 768, 250], [768, 768, 250], [1280, 768, 250]];
const FAR_FACES = [[64, 448, 48], [192, 448, 48]];
const labelCell = (distance, back) => [8 + 192 * DEPTHS.indexOf(distance) + (back ? 768 : 0), 288, 176, 88];
const SEGMENTS = 64, CORE = 0.29, FEEDBACK = 0.4;
// Reserve a small margin beyond the travelling discs. Use the chosen
// spawn depth, never the player's position, so moving cannot change zoom.
function spawn(z) {
  const minHalfWidth = (RAIL + TRAVEL + MOVER_RADIUS + 0.12) / (z - LINE + MID);
  return { pos: new THREE.Vector3(X, 0.05, z), yaw: 0, minHalfWidth };
}
export const PRACTICE_SPAWN = spawn(LINE);
const BACK_SPAWN = spawn(LINE + EXTRA);

// Only step back on tall screens where the unzoomed view would crop a
// carriage at the end of its track. Both positions use the same open bay.
export function practiceSpawn({ renderer, fpcam, settings }) {
  const aspect = renderer.camera.aspect;
  if (aspect < 0.6) {
    const vfov = fpcam.vfov(settings.fov, aspect);
    const halfWidth = MID * aspect * Math.tan(vfov * Math.PI / 360);
    if (halfWidth < RAIL + TRAVEL + MOVER_RADIUS) return BACK_SPAWN;
  }
  return PRACTICE_SPAWN;
}

// The upper half holds stand materials and both starting lines' distance
// plates. Disc feedback and portrait resets only switch texture coordinates.
function galleryTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const c = canvas.getContext('2d');
  const rect = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  function circle(color, x, y, radius) {
    c.fillStyle = color;
    c.beginPath(); c.arc(x, y, radius, 0, 2 * Math.PI); c.fill();
  }
  function text(value, x, y, size, color) {
    c.font = 'bold ' + size + 'px sans-serif';
    c.fillStyle = color;
    c.textAlign = 'center';
    c.fillText(value, x, y);
  }

  const ice = '#d4e8e9', orange = '#ffad29', blue = '#32dcff';
  rect('#101b22', 0, 0, ATLAS_W, ATLAS_H);
  rect('#0d181f', ...DARK);
  rect('#354d5c', ...STEEL);
  rect('#65818d', ...EDGE);
  // Ribbed backplates and the inset rails share a bolted, bevelled frame.
  for (const [x, y, w, h] of [PLATE, TRACK, FAR_PLATE]) {
    rect('#0c161c', x, y, w, h);
    rect('#718a93', x + 3, y + 3, w - 6, h - 7);
    rect('#273e4b', x + 6, y + 7, w - 12, h - 15);
    for (let u = x + 17; u < x + w - 12; u += 22) rect('#1f333f', u, y + 9, 3, h - 18);
    for (const u of [x + 17, x + w - 17]) for (const v of [y + 17, y + h - 17]) {
      circle('#0f1b23', u, v, 6); circle('#8ca0a7', u, v - 1, 3);
    }
  }
  circle('#0b1821', 128, 130, 106);
  // A plain dark surround keeps the small 50 m disc readable at low zoom.
  rect('#0a161e', FAR_PLATE[0] + 12, FAR_PLATE[1] + 30, 216, 180);
  for (const [i, [u, v, radius]] of FAR_FACES.entries()) {
    circle(i ? '#57ff8a' : orange, u, v, radius + 4);
    if (i) {
      c.strokeStyle = '#113633'; c.lineWidth = 10; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(u - 26, v); c.lineTo(u - 7, v + 18); c.lineTo(u + 24, v - 20); c.stroke();
    } else {
      circle('#fff4ac', u, v, radius * 0.77);
      circle('#142431', u, v, CORE * radius + 4);
      circle(orange, u, v, CORE * radius);
    }
  }
  const [x, y, w, h] = TRACK, railY = y + h / 2;
  rect('#0a161d', x + 23, railY - 19, w - 46, 38);
  for (const sign of [-1, 1]) {
    rect('#87a4ae', x + 23, railY + sign * 13 - 2, w - 46, 4);
    const stop = x + w / 2 + sign * (w / 2 - 24);
    rect('#07141d', stop - 10, railY - 44, 20, 88);
    rect(blue, stop - 4, railY - 34, 8, 68);
    for (let i = 0; i < 3; i++) {
      const u = stop - sign * (36 + i * 22);
      c.strokeStyle = blue; c.lineWidth = 6;
      c.beginPath(); c.moveTo(u, railY + 56); c.lineTo(u + sign * 11, railY + 69);
      c.lineTo(u, railY + 82); c.stroke();
    }
  }
  for (let i = -14; i <= 14; i++) rect('#8ba6af', x + w / 2 + 22 * i, railY - 53, 2, i % 5 ? 9 : 20);
  for (const distance of DEPTHS) for (const back of [false, true]) {
    const [u, v, width, height] = labelCell(distance, back);
    rect('#101d25', u, v, width, height);
    rect(orange, u, v + 6, 6, height - 12);
    text(String(distance + (back ? EXTRA : 0)), u + 68, v + 70, 76, ice);
    text('M', u + 136, v + 68, 42, orange);
  }
  rect('#353638',...RUBBER);
  // Rubber fleck, panel joints and the pale edge around old strikes. A
  // fixed seed keeps the texture stable between sessions.
  let seed = 1753;
  const random = () => (seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 3900; i++) {
    rect(i%2 ? '#26292a' : '#424241', 273+random()*548, 385+random()*112, 1+random()*2, 1.5);
  }
  for (let i = 0; i < 33; i++) {
    const x=282+random()*530, y=391+random()*101, r=1+random()*2.8;
    circle('#53504a',x,y,r);
    circle('#17191a',x,y-r*.26,r*.7);
  }
  for (let i = 0; i < 4; i++) {
    const u=272+i*138;
    rect('#191c1b',u,384,2,116);
    rect('#4c4b48',u+2,384,1,116);
    for (const k of [0,1]) circle('#141719',u+10+k*118,395,3);
  }
  rect('#131719',272,496,552,4);
  rect('#64747a',...CHANNEL);
  for (const [v,h,tone] of [[0,6,'#9aabad'],[10,32,'#374146'],[44,4,'#161b1e'],[70,5,'#7d878a'],[78,33,'#303b40']]) {
    rect(tone,838,384+v,368,h);
  }
  rect('#262725',...NOTICE);
  rect('#f3b444',1222,390,292,104);
  text('RANGE',1368,440,48,'#201f1c');
  text('KEEP CLEAR',1368,482,38,'#201f1c');
  // Recessed collars, etched divisions and a raised centre. The two
  // moving discs have opposed arrows in addition to their different hue.
  for (let cell = 0; cell < 3; cell++) {
    const accent = [orange, blue, '#57ff8a'][cell];
    c.save(); c.translate(FACES[cell][0], FACES[cell][1]);
    for (const [color, radius] of [
      ['#0c161d', 255], ['#91a3a8', 247], ['#273944', 241], [accent, 226],
      ['#12202a', 203], ['#f1efdf', 184], ['#142431', 150], [accent, 121], ['#142431', 108],
    ]) circle(color, 0, 0, radius);
    for (let j = 0; j < 32; j++) {
      rect('#13202a', -3, -225, 6, j % 4 ? 8 : 22);
      c.rotate(Math.PI / 16);
    }
    if (cell === 2) {
      circle(accent, 0, 0, 105);
      c.strokeStyle = '#113633'; c.lineWidth = 25; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(-63, -1); c.lineTo(-16, 45); c.lineTo(63, -47); c.stroke();
    } else {
      circle(accent, 0, 0, CORE * 250);
      circle('#fff7df', 0, 0, 24);
      if (cell === 1) for (const sign of [-1, 1]) {
        c.fillStyle = accent;
        c.beginPath(); c.moveTo(sign * 230, 0);
        c.lineTo(sign * 149, -64); c.lineTo(sign * 149, 64); c.fill();
      }
    }
    c.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export class PracticeGallery {
  constructor(scene, physics) {
    this.time = 0;
    this.physics = physics;
    this.solids = [];
    this.colliders = [];
    this.targets = [
      [-2.55, 3.2, 0.68, 20], [0, 1.67, 0.58, MID], [2.55, 3.2, 0.68, 20],
      [-RAIL, RAIL_Y, MOVER_RADIUS, MID, true], [RAIL, RAIL_Y, MOVER_RADIUS, MID, true],
      [-1.8, 2.08, 0.27, 5], [1.8, 2.08, 0.27, 5], [0, 9.15, 0.38, FAR],
    ].map(([x, y, radius, distance, moving = false], id) => ({
      id, radius, distance, center: new THREE.Vector3(X + x, y, LINE - distance), home: X + x,
      moving, cooldown: 0,
    }));

    // All eight stations share one indexed mesh and one prewarmed material.
    const xyz = [], uv = [], index = [];
    const quad = (cell, ...points) => {
      const k = xyz.length / 3;
      xyz.push(...points);
      const [u, v, w, h] = cell;
      uv.push(u / ATLAS_W, 1 - (v + h) / ATLAS_H, (u + w) / ATLAS_W, 1 - (v + h) / ATLAS_H,
        (u + w) / ATLAS_W, 1 - v / ATLAS_H, u / ATLAS_W, 1 - v / ATLAS_H);
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
      return k;
    };
    // Decorative trims lie on a solid parent and need no extra collider.
    const box = (x, y, front, width, height, depth, face, solid = true) => {
      const l = x - width / 2, r = x + width / 2, b = y - height / 2, t = y + height / 2, z = front - depth;
      if (solid) this.solids.push({ center: new THREE.Vector3(x, y, front - depth / 2), half: new THREE.Vector3(width / 2, height / 2, depth / 2) });
      quad(DARK, r,b,z, l,b,z, l,t,z, r,t,z);
      quad(STEEL, l,b,z, l,b,front, l,t,front, l,t,z);
      quad(STEEL, r,b,front, r,b,z, r,t,z, r,t,front);
      quad(EDGE, l,t,front, r,t,front, r,t,z, l,t,z);
      quad(DARK, l,b,z, r,b,z, r,b,front, l,b,front);
      return quad(face, l,b,front, r,b,front, r,t,front, l,t,front);
    };
    for (const t of this.targets) {
      const { x, y, z } = t.center;
      const far = t.distance === FAR;
      const w = t.moving ? 3.3 : far ? 3.24 : t.radius * 2.42, h = t.moving ? 1.14 : w;
      const label = t.moving ? 0.94 : w;
      const post = y - h / 2, thickness = Math.max(0.12, h * 0.13);
      // Wide sliding rails and the elevated plate bear on paired
      // uprights. The short plates remain portable single-post stands.
      const spacing = far ? 1.16 : t.moving ? 1.04 : 0;
      const leg = spacing ? (far ? 0.22 : 0.126) : thickness;
      for (const u of spacing ? [x-spacing,x+spacing] : [x]) {
        box(u, (post+0.105)/2, z-0.14, leg, post-0.105, leg, EDGE);
        box(u, 0.0525, z+0.12, leg*2.25, 0.105, far ? 0.91 : 0.56, STEEL);
        box(u, 0.142, z-0.11, leg+0.062, 0.074, leg+0.062, DARK, false);
        for (const sign of [-1,1]) {
          box(u+sign*leg*0.74, 0.118, z+0.055, 0.038, 0.026, 0.038, EDGE, false);
        }
      }
      if (spacing) {
        box(x, post-0.086, z-0.168, spacing*2-leg, 0.17, leg*0.68, CHANNEL);
        if (far) for (const y0 of [0.54,3.6]) box(x,y0,z-0.168,spacing*2-leg,0.17,leg*0.68,CHANNEL);
      }
      box(x, y, z - 0.03, w, h, 0.13, t.moving ? TRACK : far ? FAR_PLATE : PLATE);
      const labelY = y + (t.moving || t.distance < MID ? 1 : -1) * (h / 2 + label / 4);
      t.label = box(x, labelY, z - 0.03, label, label / 2, 0.13, labelCell(t.distance, false));
    }
    // A mobile catch wall behind the 20 m bank. The low middle section
    // clears both start lines' view of the high plate and its distance
    // number. The outer wings return towards the firing line. Leave the
    // street open along either side of the gallery.
    const front = LINE - 21.84;
    const bank = (x, width, rows) => {
      const high = rows*0.62 + 0.18;
      box(x, high/2, front, width, high, 0.46, DARK);
      for (let i=0; i<rows; i++) {
        // Only the replaceable blocks on the face are ribbed.
        quad(RUBBER, x-width/2,0.13+i*0.62,front+0.006, x+width/2,0.13+i*0.62,front+0.006,
          x+width/2,0.75+i*0.62,front+0.006, x-width/2,0.75+i*0.62,front+0.006);
      }
      box(x, high+0.045, front+0.047, width, 0.09, 0.537, CHANNEL, false);
      box(x, 0.064, front+0.058, width, 0.125, 0.082, STEEL, false);
    };
    bank(X,2.4,5);
    for (const side of [-1,1]) {
      bank(X+side*3.52,4.64,8);
      const outer = X+side*5.945;
      box(outer,2.596,front+1.76,0.21,5.192,2.2,STEEL);
      for (const u of [X+side*1.2,X+side*3.49,X+side*5.797])
        box(u,2.571,front+0.048,0.084,5.142,0.04,EDGE,false);
      box(X+side*4.68,1.71,front+0.032,0.82,0.313,0.019,NOTICE,false);
    }
    for (const t of this.targets) {
      const k = t.start = xyz.length / 3;
      const { x, y, z } = t.center;
      xyz.push(x, y, z); uv.push(0, 0);
      for (let i = 0; i < SEGMENTS; i++) {
        const a = i * 2 * Math.PI / SEGMENTS;
        xyz.push(x + Math.cos(a) * t.radius, y + Math.sin(a) * t.radius, z);
        uv.push(0, 0);
        index.push(k, k + 1 + i, k + 1 + (i + 1) % SEGMENTS);
      }
    }
    const geometry = new THREE.BufferGeometry();
    this.position = new THREE.Float32BufferAttribute(xyz, 3).setUsage(THREE.DynamicDrawUsage);
    this.uv = new THREE.Float32BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('uv', this.uv);
    geometry.setIndex(index);
    // Normals remain valid while a cart translates along the rail.
    // Printing has a small readability floor in deep shade. The frame,
    // legs and backing see the same sun, fog and reflections as the yard.
    geometry.computeVertexNormals();
    const map = galleryTexture();
    const material = new THREE.MeshStandardMaterial({
      map, metalness: 0.095, roughness: 0.72, emissiveMap: map,
      emissive: 0xffffff, emissiveIntensity: 0.11,
    });
    this.root = new THREE.Mesh(geometry, material);
    this.root.name = 'practiceGallery';
    this.root.castShadow = this.root.receiveShadow = true;
    this.root.visible = false;
    this.root.matrixAutoUpdate = false;
    scene.add(this.root);
    this.reset();
  }

  setActive(active) {
    if (this.active === active) return;
    this.root.visible = active;
    const ph = this.physics;
    if (!ph?.world) return;
    // These freestanding boards must block misses and player movement
    // only while the practice session is active. Resets reuse the colliders.
    if (active) {
      for (const { center, half } of this.solids) {
        const shape = ph.R.ColliderDesc.cuboid(half.x, half.y, half.z)
          .setTranslation(center.x, center.y, center.z).setCollisionGroups(groups(G.WORLD, 0xffff));
        this.colliders.push(ph.tag(ph.world.createCollider(shape), { surface: 'metal' }));
      }
    } else {
      for (const c of this.colliders) {
        ph.colliderData.delete(c.handle);
        ph.world.removeCollider(c, false);
      }
      this.colliders.length = 0;
    }
  }
  get active() { return this.root.visible; }

  setSpawn(spawn) {
    const back = spawn === BACK_SPAWN;
    for (const t of this.targets) {
      const [u, , width] = labelCell(t.distance, back);
      for (let i = 0; i < 4; i++) this.uv.setX(t.label + i, (u + (i === 1 || i === 2 ? width : 0)) / ATLAS_W);
    }
    this.uv.needsUpdate = true;
  }

  _face(t) {
    const [u, v, radius] = t.distance === FAR
      ? FAR_FACES[t.cooldown > 0 ? 1 : 0] : FACES[t.cooldown > 0 ? 2 : t.moving ? 1 : 0];
    this.uv.setXY(t.start, u / ATLAS_W, 1 - v / ATLAS_H);
    for (let i = 0; i < SEGMENTS; i++) {
      const a = i * 2 * Math.PI / SEGMENTS;
      this.uv.setXY(t.start + 1 + i, (u + Math.cos(a) * radius) / ATLAS_W, 1 - (v - Math.sin(a) * radius) / ATLAS_H);
    }
    this.uv.needsUpdate = true;
  }

  _move(t) {
    const x = t.home + TRAVEL * Math.sin(this.time * (t.id === 3 ? 1.34 : -1.07));
    t.center.x = x;
    const p = this.position;
    const shift = x - p.getX(t.start);
    for (let i = t.start; i <= t.start + SEGMENTS; i++) p.setX(i, p.getX(i) + shift);
    p.needsUpdate = true;
  }

  reset() {
    this.time = 0;
    for (const t of this.targets) {
      t.cooldown = 0;
      if (t.moving) this._move(t);
      this._face(t);
    }
  }

  update(dt) {
    if (!this.active || !(dt > 0)) return;
    this.time += dt;
    for (const t of this.targets) {
      if (t.moving) this._move(t);
      if (t.cooldown > 0) {
        t.cooldown = Math.max(0, t.cooldown - dt);
        if (!t.cooldown) this._face(t);
      }
    }
  }

  intersect(origin, direction, maxDistance = Infinity) {
    if (!this.active || direction.z >= 0) return null;
    const length = direction.length();
    let nearest = null, limit = maxDistance;
    for (const t of this.targets) {
      const scale = (t.center.z - origin.z) / direction.z;
      const distance = scale * length;
      if (!(scale > 0 && distance <= limit)) continue;
      const x = origin.x + direction.x * scale, y = origin.y + direction.y * scale;
      const d2 = (x - t.center.x) ** 2 + (y - t.center.y) ** 2;
      if (d2 > t.radius ** 2) continue;
      limit = distance;
      nearest = {
        id: t.id, distance, point: new THREE.Vector3(x, y, t.center.z), normal: new THREE.Vector3(0, 0, 1),
        moving: t.moving, bullseye: d2 <= (t.radius * CORE) ** 2,
      };
    }
    return nearest;
  }

  hit(id) {
    const t = this.targets[id];
    if (!this.active || !Number.isInteger(id) || !t) return false;
    const fresh = !t.cooldown;
    t.cooldown = FEEDBACK;
    if (fresh) this._face(t);
    return true;
  }

  dispose() {
    this.setActive(false);
    this.root.removeFromParent();
    this.root.material.map.dispose();
    this.root.material.dispose();
    this.root.geometry.dispose();
  }
}
