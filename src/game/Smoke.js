import * as THREE from 'three';
import { fxLightAt, outdoorsAt } from '../render/FxLight.js';
import { smokeDistance, smokeFlow, smokeOuter as OUTER } from '../render/SmokeFlow.js';

const RADIUS = 3.35, LIFE = 10;
const smooth = THREE.MathUtils.smoothstep;
// Slice layout shared by the shader and the sight test: count, spacing along
// the view axis, alpha scale and the squared normalised radius where each slice ends.
const SLICES = 5, SPACING = .385, ALPHA = .94;
const CORE = .44, RIM = 1.06;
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
// moves through it. Batch all five slices into a single draw.
// No depth texture, framebuffer or particle churn.
function volume() {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.attributes.position);
  geometry.instanceCount = SLICES;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      age: { value: 0 }, density: { value: 0 },
      floorY: { value: -FAR },
      eddies: { value: smokeFlow() },
      tint: { value: new THREE.Color() },
      key: { value: new THREE.Vector4(0,1,0,0) },
      planes: { value: Array.from({ length: PLANES }, () => new THREE.Vector4(0, 1, 0, -FAR)) },
    },
    vertexShader: `
      varying vec3 p;
      varying vec3 vWorld, offset;
      void main() {
        float i = float(gl_InstanceID);
        p = vec3(position.xy * ${f(Math.sqrt(OUTER))}, (i - ${f((SLICES - 1) / 2)}) * ${f(SPACING)});
        vec4 center = modelViewMatrix[3];
        center.xyz += p * length(modelMatrix[0].xyz);
        offset = transpose(mat3(viewMatrix)) * p;
        vWorld = transpose(mat3(viewMatrix)) * (center.xyz - viewMatrix[3].xyz);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      uniform highp sampler3D eddies;
      uniform vec4 key;
      uniform vec3 tint;
      uniform float age, density, floorY;
      uniform vec4 planes[${PLANES}];
      varying vec3 p;
      varying vec3 vWorld, offset;
      void main() {
        float soft = smoothstep(floorY, floorY + ${f(SOFT)}, vWorld.y);
        for (int k = 0; k < ${PLANES}; k++) soft *= smoothstep(0., ${f(SOFT)}, dot(planes[k].xyz, vWorld) - planes[k].w);
        float d = dot(p,p);
        float footprint = max(length(dFdx(offset)),length(dFdy(offset)));
        if (d >= ${f(OUTER)} || soft < .0001) discard;

        // The billboards face the eye, the lighting field stays aligned
        // with the world. Carry small folds upward through the broad curls.
        vec3 uvw = offset*.34 - age*vec3(.011,.031,.003);
        vec2 flow0 = texture(eddies,uvw).rg - .5;
        vec2 relief = texture(eddies,uvw*2.45 + vec3(.17,-.027*age,.21)).rg - .5;
        float folds = relief.r;
        float rise = smoothstep(-.25,.84,offset.y)*(-.018+.19*offset.x+.83*flow0.x+.55*folds);
        float shell = d - smoothstep(.41,.95,d)*clamp(.66*flow0.x+.37*folds+rise+.35*relief.g,-.43,.43);
        float body = (1. - smoothstep(${f(CORE)},${f(RIM)},shell))
                   * (1. - smoothstep(1.37,${f(OUTER)},d));
        if (body < .0001) discard;
        // Turbulence folds fine wisps over larger rolls. The two fields in
        // the tile share a lookup. Reduce the fine band below two pixels.
        vec3 warp = uvw*2.13 + .33*vec3(flow0.y,flow0.x,-flow0.y);
        vec2 plume = texture(eddies,warp).rg - .5;
        vec3 curl = warp.yzx*2.71 - vec3(.044*age,0.,0.) + .28*vec3(plume,plume.y);
        vec2 mid = texture(eddies,curl).rg - .5;
        float detail = texture(eddies,curl.zxy*2.42 + vec3(mid.x,mid.y,0.)*.33).g - .5;
        float fine = (1.-smoothstep(.009,.034,footprint))*detail;
        // The leading side of each dense fold scatters more light than the
        // little trough immediately behind. The floor and core stay dim.
        float ahead = texture(eddies,warp+key.xyz*.075).r - .5;
        float slope = 1.84*(plume.x-ahead) + 1.26*plume.y + 1.21*mid.x
                    -.91*(abs(mid.y)-.13) + .96*fine - 1.47*flow0.x + .72*folds;
        float top = smoothstep(-.58,.92,offset.y);
        float scatter = .072 + .234*top + .082*smoothstep(.24,1.,d)
          + .081*key.w*dot(key.xyz,offset);
        vec3 light = vec3(.96,.98,1.) * tint * max(.045,scatter*clamp(1.+slope,.18,2.76));
        gl_FragColor = vec4(light, density * body * soft * ${f(ALPHA)});
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.sqrt(OUTER));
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
    if (!this.pool.length) this.pool.push(volume());
    renderer.initTexture(smokeFlow());
    renderer.compile(this.pool[0], camera, scene);
  }

  add(point, can = null) {
    const mesh = this.game.renderer?.scene && (this.pool.pop() || volume());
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
      // Meter at the centre of the expanded cloud. Sample only at birth,
      // including for a recycled mesh that previously lived indoors.
      _o.copy(point);
      _o.y+=1.05;
      const sun=this.game.level?.sun;
      const outside=outdoorsAt(this.game,_o);
      u.tint.value.fromArray(fxLightAt(this.game,_o));
      if (outside && sun?.position && sun.intensity>.1) {
        _d.copy(sun.position).normalize();
        const blocked=this.game.physics?.raycast?.(_o,_d,64);
        u.key.value.set(_d.x,_d.y,_d.z,blocked?0:1);
        if (blocked) u.tint.value.multiplyScalar(.58);
      } else u.key.value.set(0,1,0,0);
      for (let k = 0; k < PLANES; k++) {
        const pl = cloud.planes[k];
        if (pl) u.planes.value[k].set(pl.x, pl.y, pl.z, pl.w); else u.planes.value[k].set(0, 1, 0, -FAR);
      }
    }
    // Keep the spent can under a rising cloud until it dissipates. A can
    // that was still airborne or bouncing must never hang in space.
    if (mesh && can?.settled) {
      cloud.can = can;
      this.game.renderer.scene.add(can);
    }
    this.clouds.push(cloud);
  }

  // Walls round the cloud and a ceiling over it: up to PLANES faces it will
  // reach, as (normal toward the cloud, normal · point on the face).
  _planes(point) {
    const physics = this.game.physics, out = [];
    if (!physics?.raycast) return out;
    _o.set(point.x, point.y + 1, point.z);
    const reach = RADIUS * Math.sqrt(OUTER);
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
    const { mesh, can } = this.clouds[i];
    can?.removeFromParent();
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
        const px=from.x+x*k, py=from.y+y*k, pz=from.z+z*k;
        const shell=smokeDistance(d,(px-c.center.x)/R,(py-c.center.y)/R,(pz-c.center.z)/R,c.age);
        const body = (1 - smooth(shell, CORE, RIM)) *
          (1 - smooth(d, 1.37, OUTER)) * this._soft(c, px, py, pz);
        clear *= 1 - Math.min(1, c.density * body * ALPHA);
      }
      if (clear <= 1 - HIDE) return true;
    }
    return false;
  }
}
