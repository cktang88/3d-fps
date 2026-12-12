import * as THREE from 'three';

// The existing corrugated wall at the east loading shelter is the backing.
// Everything faces +Z and sits within 7 cm of its collision surface.
const X = 37.5, BOARD = -42.232, FACE = -42.214;
const WIDTH = 10.56, HEIGHT = 3.30, TOP = 3.45;
const SEGMENTS = 64, CORE = 0.29, FEEDBACK = 0.4;
export const PRACTICE_SPAWN = { pos: new THREE.Vector3(X, 0.05, -32), yaw: 0 };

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
  for (const mid of [395, 1141]) {
    rect('#0c161b', mid - 337, 123, 674, 25);
    rect('#90aeb4', mid - 337, 125, 674, 4);
    rect('#54727e', mid - 337, 140, 674, 4);
    for (let i = -13; i <= 13; i++) rect('#76909a', mid + 24 * i, 157, 2, i % 4 ? 5 : 10);
    for (const dir of [-1, 1]) {
      rect('#07141d', mid + dir * 335 - 9, 110, 18, 50);
      rect(blue, mid + dir * 335 - 4, 116, 8, 38);
      for (let i = 0; i < 3; i++) {
        const x = mid + dir * (279 + i * 14);
        c.strokeStyle = blue; c.lineWidth = 4;
        c.beginPath(); c.moveTo(x, 76); c.lineTo(x + dir * 8, 84); c.lineTo(x, 92); c.stroke();
      }
    }
    rect('#0e222c', mid - 177, 26, 354, 34);
    text('TRAVERSE', mid, 51, 23, blue);
    for (const side of [-1, 1]) rect(blue, mid + side * 125 - 32, 41, 64, 3);
  }
  for (const [i, offset] of [-3.5, 0, 3.5].entries()) {
    const x = 768 + offset * 1536 / WIDTH, y = (TOP - (i === 1 ? 1.67 : 1.37)) * 480 / HEIGHT;
    circle('#162733', x, y + 5, i === 1 ? 100 : 91);
    rect('#0c1d26', x - 55, 388, 110, 46);
    rect(orange, x - 55, 388, 6, 46);
    text('0' + (i + 1), x, 423, 33, ice);
  }
  for (const x of [385, 915]) {
    for (let i = 0; i < 11; i++) {
      c.fillStyle = '#d29238';
      const u = x + i * 22;
      c.beginPath(); c.moveTo(u, 408); c.lineTo(u + 11, 408);
      c.lineTo(u + 20, 424); c.lineTo(u + 9, 424); c.fill();
    }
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
      [-3.5, 1.37, 0.55], [0, 1.67, 0.61], [3.5, 1.37, 0.55],
      [-2.56, 2.52, 0.46], [2.56, 2.52, 0.46],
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
    const x = t.home + 1.52 * Math.sin(this.time * (t.id === 3 ? 1.34 : -1.07));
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
