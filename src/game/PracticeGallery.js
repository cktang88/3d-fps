import * as THREE from 'three';
import { G, groups } from '../core/Physics.js';

// The west road has an uninterrupted view up to the elevated 50 m board.
// Depth is measured down the lane from the starting line.
const X = -23, LINE = 15, MID = 10, FAR = 50, EXTRA = 3;
const RAIL = 3.48, RAIL_Y = 4.52, TRAVEL = 1.06, MOVER_RADIUS = 0.36;
// Keep both spawn positions and the original framing on narrow screens.
const EXTENT = 5;
const DEPTHS = [5, MID, 20, FAR];
const ATLAS_W = 1536, ATLAS_H = 1024;
const CARD = [8, 8, 240, 240], TUBE = [264, 8, 48, 240], CART = [336, 8, 480, 240];
const FAR_CARD = [1032, 8, 240, 240];
// The space behind the long-range label cells holds coarse pressed-rubber
// tiles and a folded rail section.
const RUBBER = [272,384,552,116], CHANNEL = [838,384,368,116];
const DARK = [1304, 32, 48, 160], STEEL = [1376, 32, 48, 160], EDGE = [1448, 32, 48, 160];
const FACES = [[256, 768, 250], [768, 768, 250], [1280, 768, 250]];
const FAR_FACES = [[64, 448, 48], [192, 448, 48]];
const labelCell = (distance, back) => [8 + 192 * DEPTHS.indexOf(distance) + (back ? 768 : 0), 288, 176, 88];
const SEGMENTS = 64, CORE = 0.29, FEEDBACK = 0.4;
const MARKS = 18, SIDES = 8;
const labels = { 5: .21, 10: .28, 20: .34, 50: .50 };
// Reserve a small margin beyond the travelling discs. Use the chosen
// spawn depth, never the player's position, so moving cannot change zoom.
function spawn(z) {
  const minHalfWidth = (EXTENT + 0.12) / (z - LINE + MID);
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
    if (halfWidth < EXTENT) return BACK_SPAWN;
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

  const ice = '#d7d3bf', orange = '#d77841', blue = '#77acb0';
  rect('#323433', 0, 0, ATLAS_W, ATLAS_H);
  rect('#242624', ...DARK);
  rect('#575e5d', ...STEEL);
  rect('#86847e', ...EDGE);
  // Replaceable printed faces sit on light fluted plastic backers.
  let seed = 1753;
  const random = () => (seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296;
  for (const [x, y, w, h] of [CARD, FAR_CARD]) {
    const far = x === FAR_CARD[0];
    rect(far ? '#131b20' : '#8f8876', x, y, w, h);
    rect(far ? '#1b2226' : '#9c947e', x+2, y+2, w-4, h-4);
    for (let i = 0; i < 750; i++) {
      rect(far ? '#20272b' : i%2 ? '#958f79' : '#a19883', x+random()*(w-2), y+random()*(h-1), .4+random(), .4);
    }
  }
  // A narrow highlight at the rolled edge of the galvanized uprights,
  // weathered zinc near each collar and a separate finish for the slider.
  rect('#626763', ...TUBE);
  for (const [u, width, color] of [[0,2,'#424844'],[2,2,'#8d9290'],[4,2,'#707471'],[44,4,'#4c514e']]) {
    rect(color, 264+u, 8, width, 240);
  }
  for (let i = 0; i < 380; i++) {
    rect(i%2 ? '#585c59' : '#717672', 264+random()*47, 8+random()*237, 1, random()*3);
  }
  rect('#495554', ...CART);
  rect('#5c6765', 339, 11, 474, 234);
  for (const u of [366, 786]) {
    for (const v of [44,212]) {
      circle('#313634',u,v,10);
      circle('#9fa09a',u,v-1,6);
    }
  }
  for (const u of [440,576,712]) {
    circle('#798681',u,128,39);
    circle('#252827',u,123,35);
    circle('#3f4746',u,120,20);
  }
  for (const [i, [u, v, r]] of FAR_FACES.entries()) {
    circle(ice, u, v, r+2);
    circle('#202526', u, v, r*.83);
    circle(i ? '#a1d783' : orange, u, v, CORE * r);
  }
  for (const distance of DEPTHS) for (const back of [false, true]) {
    const [u, v, width, height] = labelCell(distance, back);
    rect('#252927', u, v, width, height);
    text(String(distance + (back ? EXTRA : 0))+' m', u + width/2, v + 64, 53, ice);
    for (const i of [-1,1]) circle('#92938c',u+width/2+i*80,v+height/2,2.3);
  }
  rect('#353638',...RUBBER);
  // Rubber fleck, panel joints and the pale edge around old strikes.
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
  // A dark puncture and the fibres lifted around it.
  circle('#a89c87',1330,236,34);
  circle('#443c34',1328,236,28);
  circle('#1c1b1b',1329,234,19);
  circle('#75716c',1331,239,12);
  // Printed rings with contrasting centres.
  // The rim on a moving disc has two white bands to distinguish it at
  // low saturation. A short green flash remains as scoring feedback.
  for (let cell = 0; cell < 3; cell++) {
    const accent = [orange, blue, '#a1dc8d'][cell];
    c.save(); c.translate(FACES[cell][0], FACES[cell][1]);
    for (const [color, radius] of [
      ['#6e6b60',254], [ice,248], ['#212522',225], [ice,222], ['#212522',191],
      [ice,154], ['#212522',151], [ice,116], ['#212522',113],
      [ice, CORE * 250 + 3], [accent, CORE * 250],
    ]) circle(color,0,0,radius);
    if (cell===1) {
      circle(blue,0,0,235);
      circle(ice,0,0,224);
      circle('#212522',0,0,216);
      circle(ice,0,0,204);
      circle('#212522',0,0,191);
      for(const r of [154,116,CORE*250+3]) {
        circle(ice,0,0,r); circle('#212522',0,0,r-3);
      }
      circle(blue,0,0,CORE*250);
    }
    for(let i=0; i<42; i++) {
      const a=random()*2*Math.PI, r=249-random()**3*238;
      const x=r*Math.cos(a), y=r*Math.sin(a), size=.28+random()*1.85;
      circle('#a19786',x,y,size);
      circle('#46423d',x,y+size*.15,size*.78);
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
      [-2.55, 3.2, 0.44, 20], [0, 1.67, 0.44, MID], [2.55, 3.2, 0.44, 20],
      [-RAIL, RAIL_Y, MOVER_RADIUS, MID, true], [RAIL, RAIL_Y, MOVER_RADIUS, MID, true],
      [-1.8, 2.08, 0.24, 5], [1.8, 2.08, 0.24, 5], [0, 9.15, 0.38, FAR],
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
    // Thin clips and fasteners sit on the surfaces of their parent solids.
    const box = (x, y, front, width, height, depth, face, solid = true, rear = DARK) => {
      const l = x - width / 2, r = x + width / 2, b = y - height / 2, t = y + height / 2, z = front - depth;
      if (solid) this.solids.push({ center: new THREE.Vector3(x, y, front - depth / 2), half: new THREE.Vector3(width / 2, height / 2, depth / 2) });
      quad(rear, r,b,z, l,b,z, l,t,z, r,t,z);
      quad(STEEL, l,b,z, l,b,front, l,t,front, l,t,z);
      quad(STEEL, r,b,front, r,b,z, r,t,z, r,t,front);
      quad(EDGE, l,t,front, r,t,front, r,t,z, l,t,z);
      quad(DARK, l,b,z, r,b,z, r,b,front, l,b,front);
      return quad(face, l,b,front, r,b,front, r,t,front, l,t,front);
    };
    // Knee braces need a matching oriented shape. An axis-aligned box
    // across either corner would block the opening below the carriage.
    const brace = (x0,y0,x1,y1,z,width,depth) => {
      const dx = x1-x0, dy = y1-y0, length = Math.hypot(dx,dy);
      const x = (x0+x1)/2, y = (y0+y1)/2, start = xyz.length;
      box(x,y,z,length,width,depth,STEEL,true,STEEL);
      for (let i = start; i < xyz.length; i += 3) {
        const u = xyz[i]-x, v = xyz[i+1]-y;
        xyz[i] = x + (u*dx-v*dy)/length;
        xyz[i+1] = y + (u*dy+v*dx)/length;
      }
      this.solids.at(-1).rot = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0,0,1), Math.atan2(dy,dx));
    };
    for (const t of this.targets) {
      const { x, y, z } = t.center;
      const far = t.distance === FAR;
      const bottom = y - t.radius - .024, width = 2 * (y-bottom);
      const leg = far ? .084 : t.moving ? .068 : t.distance === 5 ? .042 : .054;
      const base = far ? .026 : .016, spacing = far ? .328 : t.moving ? 1.04 : 0;
      const rail = bottom - .13;
      const post = t.moving ? rail - .06 : bottom - .012;
      const front = z - .016, zc = front - leg/2;
      for (const u of spacing ? [x-spacing,x+spacing] : [x]) {
        const foot = far ? .61 : spacing ? .48 : .36;
        // A zinc tube with a darker slip sleeve, locked at the collar.
        box(u,(post+base)/2,front,leg,post-base,leg,TUBE,true,TUBE);
        box(u,base/2,zc+foot/2,leg+.126,base,foot,STEEL);
        for (const [v,h] of [[base+.033,.066],[post-.26,.05]]) {
          box(u,v,front+.004,leg+.008,h,leg+.008,STEEL,false);
          box(u,v,front+.009,.013,.013,.005,EDGE,false);
        }
        for (const i of [-1,1]) for (const j of [-1,1]) {
          box(u+i*(leg/2+.031),base+.006,zc+j*(foot/2-.035)+.009,.018,.012,.018,EDGE,false);
        }
      }
      if (t.moving) {
        // The bearing shoe rides on the front of a boxed track. Put the
        // drive outboard, so the inner end opens toward the centre lane.
        const side = Math.sign(x-X);
        box(x,rail,front,2.58,.12,.097,CHANNEL,true,STEEL);
        for (const dir of [-1,1]) {
          box(x+dir*1.268,rail,front+.032,.044,.119,.032,DARK);
          box(x+dir*1.268,rail,front+.035,.021,.021,.003,EDGE,false);
          brace(x+dir*spacing,post-.56,x+dir*.48,post+.024,front-leg,.038,.022);
        }
        box(x+side*1.36,rail,front+.014,.14,.162,.175,TUBE,true,STEEL);
        box(x+side*1.36,rail,front+.019,.10,.107,.005,DARK,false);
        box(x+side*1.36,rail,front+.022,.075,.082,.003,STEEL,false);
      } else {
        // A shallow lip carries the replaceable card. Hold the corners
        // with spring clips, and tie their upper ends back to the rail.
        box(x,bottom-.006,z-.001,width,.012,.058,STEEL);
        if (far) {
          // Braced tower behind the distant aiming face.
          const levels = [.34,post*.50,post];
          for (const v of levels.slice(0,2)) box(x,v,front,spacing*2-leg,.056,.067,CHANNEL);
          for (const v of levels) for (const u of [x-spacing,x+spacing]) {
            box(u,v,front-leg,.048,.052,.016,STEEL,false,EDGE);
          }
          for (let i = 0; i < 2; i++) {
            brace(x-spacing,levels[i],x+spacing,levels[i+1],front-leg,.035,.006);
            brace(x+spacing,levels[i],x-spacing,levels[i+1],front-.006-leg,.035,.006);
          }
        }
      }
      // Distance tabs remain fixed while the paper and shoe travel.
      const label = labels[t.distance], labelY = post - .027 - label/4;
      t.label = box(x,labelY,front+.006,label,label/2,.006,labelCell(t.distance,false));
      for (const dir of [-1,1]) {
        box(x+dir*label*.37,post-.024,front,.014,.048,.01,STEEL,false);
      }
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
      // The face is printed on light stock. Its cut edge meets the
      // backing directly, with no heavy projecting steel rim.
      for (let i = 0; i < SEGMENTS; i++) {
        const j = 3*(k+1+i), next = 3*(k+1+(i+1)%SEGMENTS);
        const a = xyz[j], b = xyz[j+1], c = xyz[next], d = xyz[next+1];
        quad(EDGE, a,b,z-.002, c,d,z-.002, c,d,z, a,b,z);
      }
      const begin = this.solids.length, r = t.radius+.024;
      box(x,y,z-.002,2*r,2*r,.014,t.distance === FAR ? FAR_CARD : CARD,true,CARD);
      // A miss on the plastic edge or rubber shoe must not leave a
      // world-space metal decal suspended in the open span.
      this.solids.at(-1).surface = 'plastic';
      // Each clip turns over the stock and hooks around its upright.
      // The lower tie transfers the card load to the saddle or shoe.
      const span = r-.052, rear = z-.016;
      box(x,y-r+.022,rear,span*2-.024,.034,.017,STEEL,false,STEEL);
      for (const i of [-1,1]) {
        const u = x+i*span;
        box(u,y,rear,.024,2*r,.017,STEEL,false,TUBE);
        for (const j of [-1,1]) {
          box(u,y+j*(r-.009),z+.001,.029,.018,.003,DARK,false);
          if (j > 0 || t.moving) box(u,y+j*(r+.001),z+.001,.029,.002,.036,STEEL,false);
          box(u,y+j*(r-.009),rear-.017,.029,.018,.002,STEEL,false,EDGE);
        }
      }
      if (t.moving) {
        // The tongue fastens under the card and overlaps the track by
        // 110 mm. The shoe clears each stop by 16 mm at full travel.
        box(x,y-r-.09,z+.012,.34,.18,.028,CART,true,STEEL);
        this.solids.at(-1).surface = 'rubber';
        box(x,y-r-.019,rear,.18,.048,.017,STEEL,false,STEEL);
        for (const i of [-1,1]) box(x+i*.059,y-r-.018,rear-.017,.014,.014,.004,EDGE,false,EDGE);
        t.carriage = this.solids.slice(begin);
        for (const part of t.carriage) part.slides = true;
      }
      t.last = xyz.length/3-1;
      // Immutable rest coordinates avoid accumulating float32 roundoff
      // on thin edges when carriages have run for a long time.
      if (t.moving) t.restX = Float32Array.from({length:t.last-k+1}, (_,i) => xyz[3*(k+i)]);
      t.marks = [];
      t.markStart = t.last+1;
      for (let j = 0; j < MARKS; j++) {
        const v = xyz.length/3;
        xyz.push(x,y,z);
        uv.push(1330/ATLAS_W,1-236/ATLAS_H);
        for (let i = 0; i < SIDES; i++) {
          const a = i*2*Math.PI/SIDES;
          xyz.push(x,y,z);
          uv.push((1330+32*Math.cos(a))/ATLAS_W,1-(236-32*Math.sin(a))/ATLAS_H);
          index.push(v,v+1+i,v+1+(i+1)%SIDES);
        }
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
    // Unused strike faces start collapsed so their normal is not inferred.
    for (const t of this.targets) for (let i = 0; i < MARKS*(SIDES+1); i++) {
      geometry.attributes.normal.setZ(t.markStart+i, 1);
    }
    const map = galleryTexture();
    const material = new THREE.MeshStandardMaterial({
      map, metalness: 0.095, roughness: 0.72, emissiveMap: map,
      emissive: 0xffffff, emissiveIntensity: 0.035,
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
      for (const solid of this.solids) {
        const { center, half, rot } = solid;
        const shape = ph.R.ColliderDesc.cuboid(half.x, half.y, half.z)
          .setTranslation(center.x, center.y, center.z).setCollisionGroups(groups(G.WORLD, 0xffff));
        if (rot) shape.setRotation(rot);
        const c = ph.tag(ph.world.createCollider(shape), { surface: solid.surface ?? 'metal' });
        this.colliders.push(c);
        if (solid.slides) {
          solid.collider = c;
          (ph.translatingWorld ??= new Set()).add(c);
        }
      }
    } else {
      for (const t of this.targets) if (t.moving) {
        for (const part of t.carriage) {
          ph.translatingWorld.delete(part.collider);
          part.collider = null;
        }
      }
      if (!ph.translatingWorld.size) ph.translatingWorld = null;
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
      const a = i * 2 * Math.PI / SEGMENTS + t.id * 2.4;
      this.uv.setXY(t.start + 1 + i, (u + Math.cos(a) * radius) / ATLAS_W, 1 - (v - Math.sin(a) * radius) / ATLAS_H);
    }
    this.uv.needsUpdate = true;
  }

  // Upload only the contiguous card and tear vertices. A hidden gallery
  // can tick many times before a draw clears the queued buffer ranges.
  _updateCard(t) {
    const p = this.position, start = 3*t.start;
    p.needsUpdate = true;
    for (const r of p.updateRanges) if (r.start === start) return;
    p.addUpdateRange(start, 3*(t.markStart + MARKS*(SIDES+1) - t.start));
  }

  _move(t) {
    const x = t.home + TRAVEL * Math.sin(this.time * (t.id === 3 ? 1.34 : -1.07));
    t.center.x = x;
    const p = this.position;
    for (const part of t.carriage) {
      part.center.x = x;
      part.collider?.setTranslation(part.center);
    }
    const shift = x - t.home;
    for (let i = t.start; i <= t.last; i++) p.setX(i, t.restX[i-t.start] + shift);
    for (let i = 0; i < t.marks.length; i++) {
      const mark = t.marks[i], k = t.markStart+i*(SIDES+1);
      for (let j = 0; j <= SIDES; j++) p.setX(k+j,x+mark[j]);
    }
    this._updateCard(t);
  }

  _mark(t, point) {
    const p = this.position, {x,y,z} = t.center;
    const dx = point.x-x, dy = point.y-y;
    if (!(Math.hypot(dx,dy) <= t.radius+1e-5)) return;
    const slot = t.strikes++ % MARKS;
    const k = t.markStart+slot*(SIDES+1), face = z+.00045+slot*.00004;
    const offsets = t.marks[slot] ??= new Float32Array(SIDES+1);
    offsets[0] = dx;
    p.setXYZ(k,point.x,point.y,face);
    for (let j = 0; j < SIDES; j++) {
      const a = j*2*Math.PI/SIDES+slot*2.4;
      const radius = .007 + .0015*Math.sin(j*17+slot*2);
      const u = dx+Math.cos(a)*radius, v = dy+Math.sin(a)*radius;
      const scale = Math.min(1, (t.radius-.001)/Math.hypot(u,v));
      offsets[j+1] = u*scale;
      p.setXYZ(k+j+1,x+offsets[j+1],y+v*scale,face);
    }
    this._updateCard(t);
  }

  reset() {
    this.time = 0;
    for (const t of this.targets) {
      t.cooldown = 0;
      for (let i = 0; i < t.marks.length*(SIDES+1); i++) {
        this.position.setXYZ(t.markStart+i,t.home,t.center.y,t.center.z);
      }
      if (t.marks.length) this._updateCard(t);
      t.strikes = t.marks.length = 0;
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

  hit(id, point) {
    const t = this.targets[id];
    if (!this.active || !Number.isInteger(id) || !t) return false;
    if (point) this._mark(t,point);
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
