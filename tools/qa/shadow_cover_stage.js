import * as T from 'three';
import { ShadowCover } from '../../src/render/ShadowCover.js';

export async function examine() {
  const r = new T.WebGLRenderer();
  const cover = new ShadowCover();
  const rows = [];
  for (const side of [1024, 2048, 4096]) {
    if (side > r.capabilities.maxTextureSize) continue;
    const depth = new T.DepthTexture(side, side);
    const source = new T.WebGLRenderTarget(side, side, { format: T.RedFormat, depthTexture: depth });
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 10);
    const wall = new T.Mesh(new T.PlaneGeometry(1.5, 1.25), new T.MeshBasicMaterial());
    wall.position.set(0, 0, -2);
    r.setRenderTarget(source);
    r.render(wall, camera);
    // A one-texel gap in one cell, on only the upper half of the map.
    r.setScissor((side * 5) / 8 + 1, (side * 5) / 8 + 1, 1, 1);
    r.setScissorTest(true);
    r.clear(false, true, false);
    r.setScissorTest(false);
    r.setRenderTarget(null);
    const t0 = performance.now();
    await cover._read(r, source, cover.generation);
    const hidden = (x, y, z) =>
      cover.hides(new T.Box3(new T.Vector3(x - 0.02, y - 0.02, z), new T.Vector3(x + 0.02, y + 0.02, z + 0.01)));
    const read = {
      side,
      grid: cover.size,
      ms: Math.round(performance.now() - t0),
      error: r.getContext().getError(),
      behind: hidden(-0.25, 0.25, 0.3),
      front: hidden(-0.25, 0.25, -0.8),
      same: hidden(-0.25, 0.25, -0.6),
      gap: hidden(0.25, 0.25, 0.3),
      below: hidden(0.25, -0.25, 0.3),
      edge: hidden(0.745, 0, 0.3),
      outside: hidden(0.92, 0, 0.4),
    };
    cover.invalidate();
    rows.push({ ...read, invalid: hidden(-0.25, 0.25, 0.3), target: r.getRenderTarget() === null });
    source.dispose();
    wall.geometry.dispose();
    wall.material.dispose();
  }
  r.dispose();
  return rows;
}
