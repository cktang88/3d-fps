// Half extents of walkable ground, before the wall and roof margin.
// The depot and range share a larger exterior shadow volume.
const grounds = { orchard:[33,32], keel:[45,34], caldera:[42,36], tideway:[41,26], saffron:[42,31] };

// Fit the existing texture to the receivers in the light's coordinate
// frame. The camera stays fixed throughout a round, so the cached depth
// and the live shadow stay aligned as the player moves.
export function fitMapSun(shadow, direction, mapId) {
  let width=84, bottom=-52.08, top=52.08;
  const extent=grounds[mapId];
  if (extent) {
    const [x,z]=extent;
    const horizontal=Math.hypot(direction.x,direction.z);
    const cos=horizontal ? Math.abs(direction.x)/horizontal : 1;
    const sin=horizontal ? Math.abs(direction.z)/horizontal : 0;
    width=sin*x+cos*z+4;
    const depth=(cos*x+sin*z)*Math.abs(direction.y);
    bottom=-depth-5;
    top=depth+5+horizontal*21;
  }
  const camera=shadow.camera;
  Object.assign(camera,{left:-width,right:width,bottom,top,near:40,far:340});
  camera.updateProjectionMatrix();
}
