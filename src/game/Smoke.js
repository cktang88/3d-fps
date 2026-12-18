import * as THREE from 'three';

const RADIUS = 3.35, LIFE = 10;
const smooth = THREE.MathUtils.smoothstep;
// Slice layout shared by the shader and the sight test: count, spacing along
// the view axis, alpha scale and the squared normalised radius where each slice ends.
const SLICES = 5, SPACING = .385, ALPHA = .94, OUTER = 1.34;
// The atlas noise thickens the body (a + b averages well above .3). Fitted
// against the shader with the real atlas in tools/qa/smoke_render.mjs.
const EDGE_SHIFT = .3;
// Combined opacity that hides a person.
const HIDE = .5;
const f = x => x.toFixed(3);
// The slices are flat cards: where one passes through the ground or a wall
// the depth test cut it along a hard, straight line. Thin the cloud over
// SOFT metres toward the floor under it and up to PLANES nearby wall and
// ceiling planes (found once, when the cloud starts), so it meets them softly.
const SOFT = .6, PLANES = 5, FAR = 1e4;
const _o = new THREE.Vector3(), _d = new THREE.Vector3();

// Five depth-tested slices give the cloud a dense centre even as the camera
// moves through it. Share the existing particle atlas and batch all five
// slices into a single draw. No depth texture, framebuffer or particle churn.
function volume(atlas) {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.attributes.position);
  geometry.instanceCount = SLICES;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      atlas: { value: atlas }, age: { value: 0 }, density: { value: 0 },
      floorY: { value: -FAR },
      planes: { value: Array.from({ length: PLANES }, () => new THREE.Vector4(0, 1, 0, -FAR)) },
    },
    vertexShader: `
      varying vec3 p;
      varying vec3 vWorld;
      varying vec2 tile;
      void main() {
        float i = float(gl_InstanceID);
        tile = vec2(mod(i,4.),floor(i/4.));
        p = vec3(position.xy * 1.16, (i - ${f((SLICES - 1) / 2)}) * ${f(SPACING)});
        vec4 center = modelViewMatrix[3];
        center.xyz += p * length(modelMatrix[0].xyz);
        vWorld = transpose(mat3(viewMatrix)) * (center.xyz - viewMatrix[3].xyz);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform float age, density, floorY;
      uniform vec4 planes[${PLANES}];
      varying vec3 p;
      varying vec3 vWorld;
      varying vec2 tile;
      void main() {
        float soft = smoothstep(floorY, floorY + ${f(SOFT)}, vWorld.y);
        for (int k = 0; k < ${PLANES}; k++) soft *= smoothstep(0., ${f(SOFT)}, dot(planes[k].xyz, vWorld) - planes[k].w);
        float d = dot(p,p);
        if (d > ${f(OUTER)}) discard;
        vec2 flow = p.xy * .29 - vec2(.01,.022)*age;
        float a = texture2D(atlas,(tile + vec2(.55,.61) + flow)*.25).a;
        float b = texture2D(atlas,(tile + vec2(.5,2.45) + p.yx*.36 - flow*.16)*.25).a;
        // The atlas red channel contains fractal noise. Sample a shared
        // patch across layers so the outer billows retain their silhouette.
        vec2 drift = p.xy * .24 - vec2(.009,.018)*age;
        float noise = texture2D(atlas,(vec2(2.56,1.61)+drift)*.25).r;
        float billow = clamp((noise - .78)*2.2,-.24,.24);
        float edge = d + .42*(.30-a-b) - billow;
        float body = (1. - smoothstep(.32,1.15,edge)) * (1. - smoothstep(1.08,${f(OUTER)},d));
        float light = .28 + .16*p.y + .08*p.z + .105*a + .08*b + .36*billow;
        gl_FragColor = vec4(vec3(.96, .98, 1.) * light, density * body * soft * ${f(ALPHA)});
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
  mesh.renderOrder = 11;
  return mesh;
}

export class SmokeClouds {
  constructor(game) {
    this.game = game;
    this.clouds = [];
    this.pool = [];
  }

  // Compile into the same HDR target as the world during boot and retain
  // the material for the first throw. No shader link on the gameplay path.
  prepare(renderer, camera, scene) {
    if (!this.pool.length) this.pool.push(volume(this.game.effects.smokeTex));
    renderer.compile(this.pool[0], camera, scene);
  }

  add(point) {
    const atlas = this.game.effects?.smokeTex;
    const mesh = atlas && (this.pool.pop() || volume(atlas));
    if (mesh) {
      mesh.position.copy(point);
      mesh.scale.setScalar(0.05);
      mesh.material.uniforms.density.value = 0;
      this.game.renderer.scene.add(mesh);
    }
    const cloud = { mesh, center: point.clone(), base: point.y, age: 0, radius: 0, density: 0, floor: point.y - .08, planes: this._planes(point) };
    if (mesh) {
      const u = mesh.material.uniforms;
      u.floorY.value = cloud.floor;
      for (let k = 0; k < PLANES; k++) {
        const pl = cloud.planes[k];
        if (pl) u.planes.value[k].set(pl.x, pl.y, pl.z, pl.w); else u.planes.value[k].set(0, 1, 0, -FAR);
      }
    }
    this.clouds.push(cloud);
  }

  // Walls round the cloud and a ceiling over it: up to PLANES faces it will
  // reach, as (normal toward the cloud, normal · point on the face).
  _planes(point) {
    const physics = this.game.physics, out = [];
    if (!physics?.raycast) return out;
    _o.set(point.x, point.y + 1, point.z);
    const reach = RADIUS * 1.25;
    const add = hit => {
      if (!hit || hit.distance < .05 || out.length >= PLANES) return;
      const n = hit.normal;
      if (out.some(q => q.x * n.x + q.y * n.y + q.z * n.z > .95 && Math.abs(q.x * hit.point.x + q.y * hit.point.y + q.z * hit.point.z - q.w) < .3)) return;
      out.push(new THREE.Vector4(n.x, n.y, n.z, n.dot(hit.point)));
    };
    const hits = [];
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      const hit = physics.raycast(_o, _d.set(Math.cos(a), 0, Math.sin(a)), reach);
      if (hit && Math.abs(hit.normal.y) < .7) hits.push({ point: hit.point.clone(), normal: hit.normal.clone(), distance: hit.distance });
    }
    const up = physics.raycast(_o, _d.set(0, 1, 0), 4);
    if (up && up.normal.y < -.7) hits.push({ point: up.point.clone(), normal: up.normal.clone(), distance: up.distance });
    hits.sort((a, b) => a.distance - b.distance);
    for (const h of hits) add(h);
    return out;
  }

  // How much of the cloud survives at a point: thinned toward its floor and faces.
  _soft(c, x, y, z) {
    let s = smooth(y, c.floor, c.floor + SOFT);
    for (const q of c.planes) s *= smooth(q.x * x + q.y * y + q.z * z - q.w, 0, SOFT);
    return s;
  }

  _remove(i) {
    const { mesh } = this.clouds[i];
    if (mesh) {
      mesh.removeFromParent();
      this.pool.push(mesh);
    }
    this.clouds.splice(i, 1);
  }

  clear() {
    while (this.clouds.length) this._remove(this.clouds.length - 1);
  }

  update(dt) {
    for (let i = this.clouds.length - 1; i >= 0; --i) {
      const c = this.clouds[i];
      c.age += dt;
      if (c.age >= LIFE) {
        this._remove(i);
        continue;
      }
      const bloom = smooth(c.age, 0, 1.45);
      c.radius = .24 + (RADIUS - .24) * bloom;
      c.center.y = c.base + 1.05 * bloom + .03 * c.age;
      c.density = smooth(c.age, 0, .5) * (1 - smooth(c.age, LIFE - 2, LIFE));
      if (c.mesh) {
        c.mesh.position.copy(c.center);
        c.mesh.scale.setScalar(c.radius);
        c.mesh.material.uniforms.age.value = c.age;
        c.mesh.material.uniforms.density.value = c.density;
      }
    }
  }

  // Bots must not see through smoke the player sees as opaque. Trace the same
  // camera-facing slices the shader draws, so the test matches the cloud on
  // screen from either end, from inside it and while it fades. Only slices
  // between the two points count: a cloud behind the target doesn't hide it,
  // and people within touching distance can see each other.
  blocks(from, to) {
    if (!this.clouds.length) return false;
    const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z;
    const len = Math.sqrt(x*x + y*y + z*z);
    if (len < .7) return false;
    let clear = 1;
    for (const c of this.clouds) {
      const R = c.radius;
      if (!(c.density > 0) || !(R > 0)) continue;
      const u = c.center.x - from.x, v = c.center.y - from.y, w = c.center.z - from.z;
      const t = (u*x + v*y + w*z) / len;
      const lateral = (u*u + v*v + w*w - t*t) / (R*R);
      if (lateral >= OUTER) continue;
      for (let i = 0; i < SLICES; i++) {
        const offset = (i - (SLICES - 1) / 2) * SPACING;
        const depth = t - offset * R;
        // A slice drawn just past one person's near plane still hides them
        // from the other. Count it for both, so they get the same answer.
        if (depth <= 0 || depth >= len) continue;
        const d = lateral + offset * offset;
        if (d >= OUTER) continue;
        const k = depth / len;
        const body = (1 - smooth(d - EDGE_SHIFT, .32, 1.15)) * (1 - smooth(d, 1.08, OUTER)) *
          this._soft(c, from.x + x * k, from.y + y * k, from.z + z * k);
        clear *= 1 - Math.min(1, c.density * body * ALPHA);
      }
      if (clear <= 1 - HIDE) return true;
    }
    return false;
  }
}
