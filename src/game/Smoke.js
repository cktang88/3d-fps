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
    uniforms: { atlas: { value: atlas }, age: { value: 0 }, density: { value: 0 } },
    vertexShader: `
      varying vec3 p;
      varying vec2 tile;
      void main() {
        float i = float(gl_InstanceID);
        tile = vec2(mod(i,4.),floor(i/4.));
        p = vec3(position.xy * 1.16, (i - ${f((SLICES - 1) / 2)}) * ${f(SPACING)});
        vec4 center = modelViewMatrix[3];
        center.xyz += p * length(modelMatrix[0].xyz);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform float age, density;
      varying vec3 p;
      varying vec2 tile;
      void main() {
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
        gl_FragColor = vec4(vec3(.96, .98, 1.) * light, density * body * ${f(ALPHA)});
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
    this.clouds.push({ mesh, center: point.clone(), base: point.y, age: 0, radius: 0, density: 0 });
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
        const body = (1 - smooth(d - EDGE_SHIFT, .32, 1.15)) * (1 - smooth(d, 1.08, OUTER));
        clear *= 1 - Math.min(1, c.density * body * ALPHA);
      }
      if (clear <= 1 - HIDE) return true;
    }
    return false;
  }
}
