import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  GLSL3,
  Mesh,
  NearestFilter,
  NoBlending,
  RawShaderMaterial,
  WebGLRenderTarget,
} from 'three';

// Reduce the *baked* depth once. Store the farthest depth in every
// footprint so one open window or a gap in a grate keeps it uncovered.
// The private depth copy is an ordinary texture, unlike the live PCF map.
function reduction(source, step) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const material = new RawShaderMaterial({
    name: 'Sun cover',
    glslVersion: GLSL3,
    depthWrite: false,
    depthTest: false,
    blending: NoBlending,
    uniforms: { baked: { value: source.depthTexture } },
    vertexShader: `in vec3 position;
      void main(){gl_Position=vec4(position,1.);}`,
    fragmentShader: `precision highp float;
      precision highp int;
      uniform highp sampler2D baked;
      out vec4 result;
      const int STEP = ${step};
      void main(){
        ivec2 xy = STEP * ivec2(gl_FragCoord.xy);
        float farthest = 0.;
        for(int y=0; y<STEP; ++y) for(int x=0; x<STEP; ++x) {
          farthest = max(farthest,texelFetch(baked,xy+ivec2(x,y),0).r);
        }
        float rounded = ceil(farthest * 65535.);
        result = vec4(floor(rounded/256.),mod(rounded,256.),255.,255.)*(1./255.);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

// During a round only this compact table and a few lookups per caster
// are needed. No occlusion queries, readPixels or fences on the draw path.
export class ShadowCover {
  constructor() {
    this.generation = 0;
    this.data = null;
  }

  invalidate() {
    this.generation++;
    this.data = null;
    this.requested = false;
  }

  request(r, source) {
    if (
      this.requested ||
      !r.readRenderTargetPixelsAsync ||
      source.depthTexture.compareFunction ||
      source.width !== source.height ||
      ![1024, 2048, 4096].includes(source.width)
    )
      return;
    this.requested = true;
    const generation = this.generation;
    // Don't nest a renderer traversal inside WebGLShadowMap. A cancelled
    // read or context change simply leaves all possibly visible draws on.
    setTimeout(() => this._read(r, source, generation).catch(() => {}), 0);
  }

  async _read(r, source, generation) {
    const epoch = r.info;
    const valid = () => generation === this.generation && epoch === r.info && !r.getContext().isContextLost();
    if (!valid()) return;
    const step = source.width === 4096 ? 8 : 4;
    const n = source.width / step;
    const mesh = reduction(source, step);
    const camera = new Camera();
    const rt = new WebGLRenderTarget(n, n, {
      depthBuffer: false,
      stencilBuffer: false,
      magFilter: NearestFilter,
      minFilter: NearestFilter,
    });
    try {
      // The link can overlap menu work. Never wait for it in a match tick.
      await r.compileAsync(mesh, camera);
      if (!valid()) return;
      const target = r.getRenderTarget(),
        face = r.getActiveCubeFace(),
        mip = r.getActiveMipmapLevel();
      const previous = r.shadowMap.enabled;
      try {
        r.shadowMap.enabled = false;
        r.setRenderTarget(rt);
        r.render(mesh, camera);
      } finally {
        r.shadowMap.enabled = previous;
        r.setRenderTarget(target, face, mip);
      }
      const data = new Uint8Array(n * n * 4);
      await r.readRenderTargetPixelsAsync(rt, 0, 0, n, n, data);
      if (!valid()) return;
      this.size = n;
      this.padding = 2 / step;
      this.data = data;
    } finally {
      rt.dispose();
      mesh.material.dispose();
      mesh.geometry.dispose();
    }
  }

  hides(box) {
    const { data, size: n, padding } = this;
    if (!data || box.min.z <= -1 || box.max.z > 1) return false;
    const x0 = Math.max(0, Math.floor((box.min.x + 1) * n * 0.5 - padding));
    const x1 = Math.min(n, Math.ceil((box.max.x + 1) * n * 0.5 + padding));
    const y0 = Math.max(0, Math.floor((box.min.y + 1) * n * 0.5 - padding));
    const y1 = Math.min(n, Math.ceil((box.max.y + 1) * n * 0.5 + padding));
    // Oversized batches rarely fit entirely behind a single wall.
    if (x0 >= x1 || y0 >= y1 || (x1 - x0) * (y1 - y0) > 2048) return false;
    const nearest = Math.floor((box.min.z + 1) * 0.5 * 65535) - 4;
    for (let y = y0; y < y1; y++) {
      let p = 4 * (y * n + x0);
      for (let x = x0; x < x1; x++, p += 4) {
        if (data[p + 2] !== 255 || data[p] * 256 + data[p + 1] >= nearest) return false;
      }
    }
    return true;
  }
}
