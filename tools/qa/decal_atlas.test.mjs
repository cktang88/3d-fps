import assert from 'node:assert/strict';
import test from 'node:test';
import { Level } from '../../src/world/Level.js';
import { DECAL_ATLAS } from '../../src/world/Materials.js';

test('crack decals keep bilinear taps off the neighboring scorch and tape rows through the 64px mip', () => {
  const level = new Level({ mapId: 'depot' }, { get: key => key });
  const { size, rects: { crack: [x, y, width, height] } } = DECAL_ATLAS;
  for (const flip of [false, true]) {
    const { attributes: { uv } } = level.groundDecal('crack', 0, 0, 3, 1, 0, { flip });
    for (let i = 0; i < uv.count; i++) {
      const row = (1 - uv.getY(i)) * size;
      // A bilinear footprint reaches half a texel past the UV in either direction.
      for (let mip = size; mip >= 64; mip /= 2) {
        const radius = size / (2 * mip);
        assert(row - radius >= y && row + radius <= y + height, `bleed at ${mip}px, row ${row}`);
      }
      const right = (i % 2 === 1) !== flip;
      assert.equal(uv.getX(i) * size, x + (right ? width - 1.5 : 1.5));
    }
  }
  // The short tape strip needs the original vertical extent.
  const tape = level.groundDecal('tape', 0, 0, 2, 0.2);
  const { uv } = tape.attributes;
  assert.equal((uv.getY(0) - uv.getY(2)) * size, DECAL_ATLAS.rects.tape[3] - 3);
});

test('long tape follows the roll pitch through a corner, a stair and the loading dock', () => {
  const level = new Level({ mapId:'depot' },{ get:key=>key });
  const { size,rects:{ tape:[x,,width] } } = DECAL_ATLAS;
  for (const flip of [false,true]) for (const [w,h] of [[.427,.066],[1.8,.052],[5.8,.076]]) {
    const {attributes:{position,uv}}=level.groundDecal('tape',0,0,w,h,0,{flip});
    const sign=flip ? -1 : 1;
    let edge=-w/2;
    for(let i=0;i<uv.count;i+=4) {
      const a=i+Number(flip), b=i+1-Number(flip);
      const l=position.getX(a)*sign, r=position.getX(b)*sign;
      assert(Math.abs(l-edge)<1e-6 && r>l,'continuous section');
      const u=uv.getX(a)*size, v=uv.getX(b)*size;
      assert(u>=x+32 && v<=x+width-32);
      assert(Math.abs((v-u)/(r-l)-61/h)<.002,'square texels');
      if(i+4<uv.count) assert.equal((v-u)%64,0,'join on complete chevron');
      edge=r;
    }
    assert(Math.abs(w/2-edge)<1e-6);
  }
});
