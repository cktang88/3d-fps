// Solve the central camera ray in the view basis. The sight test in game
// uses world distances. Check this emulation against the WebGL2 stage.
import { Vector3 } from 'three';
import { smokeDistance, smokeOuter } from '../../src/render/SmokeFlow.js';

const ss = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * Opacity of every cloud along the central pixel of a camera at `eye` aimed at
 * `target`. Slices behind the camera's near plane or behind the target are skipped.
 */
export async function smokeView() {
  const f = new Vector3(), right = new Vector3(), up = new Vector3(), rel = new Vector3(), lateral = new Vector3();
  return function opacity(clouds, eye, target, near = 0.05) {
    f.subVectors(target, eye);
    const len = f.length();
    f.divideScalar(len || 1);
    right.set(-f.z, 0, f.x);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(right, f);
    let clear = 1;
    for (const c of clouds) {
      if (!c.radius || !c.density) continue;
      const R = c.radius;
      rel.subVectors(c.center, eye);
      const depth = rel.dot(f);
      lateral.copy(rel).addScaledVector(f, -depth);
      // The pixel lies opposite the centre's offset from the ray in the slice plane.
      const px = -lateral.dot(right) / R, py = -lateral.dot(up) / R;
      if (Math.abs(px) > Math.sqrt(smokeOuter) || Math.abs(py) > Math.sqrt(smokeOuter)) continue;
      for (let i = 0; i < 5; i++) {
        const pz = (i - 2) * 0.385;
        const z = depth - pz * R;
        if (z < near || z > len) continue;
        const d = px * px + py * py + pz * pz;
        if (d > smokeOuter) continue;
        const x=eye.x+f.x*z, y=eye.y+f.y*z, worldZ=eye.z+f.z*z;
        const shell=smokeDistance(d,(x-c.center.x)/R,(y-c.center.y)/R,(worldZ-c.center.z)/R,c.age);
        let soft=ss(c.floor,c.floor+.6,y);
        for(const q of c.planes) soft*=ss(0,.6,x*q.x+y*q.y+worldZ*q.z-q.w);
        const body=soft*(1-ss(.44,1.06,shell))*(1-ss(1.37,smokeOuter,d));
        clear *= 1 - clamp(c.density * body * 0.94, 0, 1);
      }
    }
    return 1 - clear;
  };
}
