import * as THREE from 'three';

// The existing corrugated wall at the east loading shelter is the backing.
// Everything faces +Z and sits within 7 cm of its collision surface.
const X = 37.5, BOARD = -42.232, FACE = -42.214;
const WIDTH = 10.56, HEIGHT = 3.30, TOP = 3.45;
const SIDE = 1.24, SIDE_Y = 2.23, RAIL = 3.41, RAIL_Y = 2.89, TRAVEL = 1.16, MOVER_RADIUS = 0.46;
const SEGMENTS = 64, CORE = 0.29, FEEDBACK = 0.4;
// Reserve a small margin beyond the travelling discs. Use the chosen
// spawn depth, never the player's position, so moving cannot change zoom.
function spawn(z) {
  const minHalfWidth = (RAIL + TRAVEL + MOVER_RADIUS + 0.12) / (z - FACE);
  return { pos: new THREE.Vector3(X, 0.05, z), yaw: 0, minHalfWidth };
}
export const PRACTICE_SPAWN = spawn(-32);
const BACK_SPAWN = spawn(-29);

// Only step back on tall screens where the unzoomed view would crop a
// carriage at the end of its track. Both positions use the same open bay.
export function practiceSpawn({ renderer, fpcam, settings }) {
  const aspect = renderer.camera.aspect;
  if (aspect < 0.6) {
    const vfov = fpcam.vfov(settings.fov, aspect);
    const halfWidth = (PRACTICE_SPAWN.pos.z - FACE) * aspect * Math.tan(vfov * Math.PI / 360);
    if (halfWidth < RAIL + TRAVEL + MOVER_RADIUS) return BACK_SPAWN;
  }
  return PRACTICE_SPAWN;
}

// A single atlas. The panel takes the upper part, with interchangeable
// static, moving and confirmed-hit faces in the lower three cells.
function galleryTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 1024;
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
  rect('#101b22', 0, 0, 1536, 1024);
  rect('#435865', 8, 8, 1520, 464);
  rect('#1d303b', 11, 12, 1514, 457);
  for (let i = 0; i < 5; i++) {
    const x = 21 + i * 300;
    rect('#0b151c', x, 21, 294, 438);
    rect(i % 2 ? '#233640' : '#273d48', x + 2, 24, 291, 433);
    for (let j = 0; j < 9; j++) rect('#20323d', x + 13 + j * 32, 25, 2, 426);
    for (const u of [x + 10, x + 284]) for (const v of [32, 447]) {
      circle('#0f1b23', u, v, 5); circle('#7a8e94', u, v - 1, 3);
    }
  }
  // Twin carriage tracks, end stops, ticks and chevrons.
  const trackY = (TOP - RAIL_Y) * 480 / HEIGHT;
  for (const sign of [-1, 1]) {
    const mid = 768 + sign * RAIL * 1536 / WIDTH;
    rect('#0c161b', mid - 245, trackY - 12, 490, 25);
    rect('#90aeb4', mid - 245, trackY - 10, 490, 4);
    rect('#54727e', mid - 245, trackY + 5, 490, 4);
    for (let i = -10; i <= 10; i++) rect('#78949a', mid + 22 * i, trackY + 21, 2, i % 5 ? 6 : 13);
    for (const dir of [-1, 1]) {
      rect('#07141d', mid + dir * 243 - 9, trackY - 25, 18, 50);
      rect(blue, mid + dir * 243 - 4, trackY - 19, 8, 38);
      for (let i = 0; i < 3; i++) {
        const x = mid + dir * (130 + i * 19);
        c.strokeStyle = blue; c.lineWidth = 6;
        c.beginPath(); c.moveTo(x, 158); c.lineTo(x + dir * 10, 170); c.lineTo(x, 182); c.stroke();
      }
    }
    rect('#0e222c', mid - 111, 149, 222, 42);
    text('TRAVERSE', mid, 180, 28, blue);
    // Recessed service panels and a two-tone caution stripe.
    rect('#0e222c', mid - 158, 263, 316, 110);
    for (let i = 0; i < 5; i++) rect('#243941', mid - 150, 270 + i * 20, 300, 13);
    for (let i = 0; i < 13; i++) {
      c.fillStyle = '#d29238';
      const u = mid - 142 + i * 22;
      c.beginPath(); c.moveTo(u, 403); c.lineTo(u + 11, 403);
      c.lineTo(u + 22, 423); c.lineTo(u + 11, 423); c.fill();
    }
  }
  for (const [i, offset] of [-SIDE, 0, SIDE].entries()) {
    const x = 768 + offset * 1536 / WIDTH, y = (TOP - (i === 1 ? 1.67 : SIDE_Y)) * 480 / HEIGHT;
    const label = i === 1 ? 381 : 264;
    rect('#13252f', x - 23, y, 46, label + 12 - y);
    rect('#475e66', x - 19, y, 5, label + 6 - y);
    rect('#354a56', x + 13, y, 5, label + 6 - y);
    circle('#101f28', x, y + 4, i === 1 ? 101 : 83);
    rect('#0c1d26', x - 55, label, 110, 52);
    rect(orange, x - 55, label, 6, 52);
    text('0' + (i + 1), x, label + 39, 37, ice);
  }
  // Recessed collars, etched divisions and a raised centre. The two
  // moving discs have opposed arrows in addition to their different hue.
  for (let cell = 0; cell < 3; cell++) {
    const accent = [orange, blue, '#57ff8a'][cell];
    c.save(); c.translate(256 + 512 * cell, 768);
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
  constructor(scene) {
    this.time = 0;
    this.targets = [
      [-SIDE, SIDE_Y, 0.49], [0, 1.67, 0.61], [SIDE, SIDE_Y, 0.49],
      [-RAIL, RAIL_Y, MOVER_RADIUS], [RAIL, RAIL_Y, MOVER_RADIUS],
    ].map(([x, y, radius], id) => ({
      id, radius, center: new THREE.Vector3(X + x, y, FACE), home: X + x,
      moving: id >= 3, cooldown: 0,
    }));

    // One indexed mesh and one material. Only the two carriage positions
    // change each frame. Hit feedback switches UV cells, with no new texture.
    const left = X - WIDTH / 2, right = X + WIDTH / 2, bottom = TOP - HEIGHT;
    const xyz = [left, bottom, BOARD, right, bottom, BOARD, right, TOP, BOARD, left, TOP, BOARD];
    const uv = [0, 0.53125, 1, 0.53125, 1, 1, 0, 1], index = [0, 1, 2, 0, 2, 3];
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
    const material = new THREE.MeshBasicMaterial({ map: galleryTexture() });
    this.root = new THREE.Mesh(geometry, material);
    this.root.name = 'practiceGallery';
    this.root.visible = false;
    this.root.matrixAutoUpdate = false;
    scene.add(this.root);
    this.reset();
  }

  setActive(active) { this.root.visible = !!active; }
  get active() { return this.root.visible; }

  _face(t) {
    const u = (0.5 + (t.cooldown > 0 ? 2 : t.moving ? 1 : 0)) / 3;
    this.uv.setXY(t.start, u, 0.25);
    for (let i = 0; i < SEGMENTS; i++) {
      const a = i * 2 * Math.PI / SEGMENTS;
      this.uv.setXY(t.start + 1 + i, u + Math.cos(a) * 250 / 1536, 0.25 + Math.sin(a) * 250 / 1024);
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
    const scale = (FACE - origin.z) / direction.z;
    const distance = scale * direction.length();
    if (!(scale > 0 && distance <= maxDistance)) return null;
    const x = origin.x + direction.x * scale, y = origin.y + direction.y * scale;
    for (const t of this.targets) {
      const d2 = (x - t.center.x) ** 2 + (y - t.center.y) ** 2;
      if (d2 > t.radius ** 2) continue;
      return {
        id: t.id, distance, point: new THREE.Vector3(x, y, FACE), normal: new THREE.Vector3(0, 0, 1),
        moving: t.moving, bullseye: d2 <= (t.radius * CORE) ** 2,
      };
    }
    return null;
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
