import * as THREE from 'three';

// Closed rolling steel curtain. Each interlock turns back behind the lip
// above it. A continuous galvanised scan follows the face across the folds.
export function shutter(layer, x, foot, z, width, height, yaw, stripe, close = false) {
  const count = Math.round(height / (close ? 0.082 : 0.108));
  const positions = [], indices = [], colours = [], uv = [];
  const half = width / 2;
  const spans = close ? [-half, -half + 0.21, half - 0.21, half] : [-half, half];
  const profile = [[0,0,0.38], [0.19,0.013,0.87], [0.77,0.015,1.13], [1,0,0.51]];
  for (let row = 0; row < count; row++) {
    const band = row === Math.floor(count * 0.3);
    const tone = new THREE.Color(band || (close && row === Math.floor(count * 0.3) + 1)
      ? stripe : 0xc4c6c3);
    tone.multiplyScalar((0.94 + 0.07*Math.sin(7.6*row + z))
      * (0.64 + 0.36*Math.min(1,row/5,(count-row)/4)));
    for (const [t, out, light] of profile) {
      const y = (row+t)*height/count;
      for (const u of spans) {
        const i = positions.length/3;
        positions.push(u,y,out);
        uv.push((u+x)/1.27,(y+z)/1.27);
        const k = light * (close && Math.abs(u) === half ? 0.42 : 1);
        colours.push(tone.r*k,tone.g*k,tone.b*k);
        if (u < half && t < 1) {
          const next = i+spans.length;
          indices.push(i,i+1,next, next,i+1,next+1);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.userData.detailUV = true;
  g.setIndex(indices);
  layer.add(g.rotateY(yaw).translate(x,foot,z),0xffffff,'metal');
}
