import { Vector3, MathUtils } from 'three';
import { pitch } from './DaylightGrid.js';

// The camera responds to the amount of sky reaching the eye. Sample the
// CPU copy of the aperture channel with the same centres as the GPU.
// No readback, and a muzzle flash or a bright reticle cannot move this meter.
export function skyAt(image, x, y, z, moment) {
  const { width: nx, height, depth: nz, data } = image;
  const ny = height / 3;
  x = MathUtils.clamp(x / pitch - .5, 0, nx-1);
  y = MathUtils.clamp(y / pitch - .5, 0, ny-1);
  z = MathUtils.clamp(z / pitch - .5, 0, nz-1);
  const u = Math.floor(x), v = Math.floor(y), w = Math.floor(z);
  const dx = u < nx-1 ? 4 : 0;
  const dy = v < ny-1 ? nx*4 : 0;
  const dz = w < nz-1 ? nx*height*4 : 0;
  const first = ((w * height + v) * nx + u) * 4;
  let open = 0, mx = 0, my = 0, mz = 0;
  for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) {
    const i = first + j*dy + k*dz;
    const a = j ? y-v : 1-(y-v), b = k ? z-w : 1-(z-w);
    const weight = a * b / 255;
    open += weight * MathUtils.lerp(data[i], data[i+dx], x-u);
    if (moment) {
      mx += weight * MathUtils.lerp(data[i+1], data[i+dx+1], x-u);
      my += weight * MathUtils.lerp(data[i+2], data[i+dx+2], x-u);
      mz += weight * MathUtils.lerp(data[i+3], data[i+dx+3], x-u);
    }
  }
  if (moment) moment.set((mx - .5) / 3, my / 4, (mz - .5) / 3);
  return open;
}

// Bound the change to less than a stop. Retain the difference between
// outdoors, a covered walk, and a room lit by its fittings. Moving to a
// bright opening is faster than adjusting to a dark interior.
export function dayMeter(renderer, uniforms) {
  const last = new Vector3(Infinity, 0, 0);
  const local = new Vector3();
  let then = -1, lastStrength;
  return (camera, now) => {
    const eye = camera.position;
    local.subVectors(eye, uniforms.uDayOrigin.value);
    const {x,y,z} = local, {image} = uniforms.uDayGrid.value;
    const spread = .79;
    const open = (4*skyAt(image,x,y,z)
      + skyAt(image,x-spread,y,z) + skyAt(image,x+spread,y,z)
      + skyAt(image,x,y,z-spread) + skyAt(image,x,y,z+spread)) / 8;
    const sheltered = 1-MathUtils.smoothstep(open, .02, .55);
    const strength = uniforms.uDayStrength.value;
    const target = Math.pow(2, .83 * sheltered * strength);
    // Treat an explicit lighting switch as a cut too. A locked comparison
    // camera can stay in the same place at the very same simulation time.
    const cut = eye.distanceToSquared(last)>2.25 || now<then || strength!==lastStrength;
    const dt = Math.min(.25,now-then);
    const exposure = cut ? target : MathUtils.damp(renderer.hdrExposure,target,
      target<renderer.hdrExposure ? 4.2 : 1.9,dt);
    renderer.hdrExposure = exposure;
    // The sky callback runs inside the main draw, ahead of the tone map.
    if (renderer.renderer) renderer.renderer.toneMappingExposure = exposure;
    last.copy(eye);
    lastStrength = strength;
    then = now;
  };
}
