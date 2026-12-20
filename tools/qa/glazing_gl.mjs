// node tools/qa/glazing_gl.mjs
import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';

const {face,angle,fixed,falling,fallingSide}=await renderStage('tools/qa/glazing_stage.js',()=>stage.examine());
console.log({face,angle,fixed,falling,fallingSide});
assert.equal(face.calls,1);
assert(Math.abs(face.center-.911)<.001 && face.darkest>.91, 'clear face transmits at normal incidence');
// 52 raster rows. The lip tapers to 600 mm in the last 20 mm of height
// on this 640 mm field. Subtract half the triangular overshoot.
const estimate=512*52 - .5*(.04/.64*512)*(.02/.50*128);
assert(Math.abs(face.outside-1)<.0001 && Math.abs(face.area-estimate)<32,'projected face in the aperture');
assert(angle.center<.77 && angle.center>.55, 'higher reflectance at grazing incidence');
assert(angle.darkest<.4 && angle.darkest>.15, 'cut appears at grazing incidence');
assert(fixed.area>1000 && fixed.darkest>.91 && fixed.center>.999, 'static clear lips and open centre');
// The diagonal vectors in local XY are (-.6,1) and (-1,.23).
const projected=.5*(1-.6*.23)*.38*.33*512/.64*128/.5;
assert.equal(falling.calls,1);
assert(Math.abs(falling.area-projected)<28,'irregular perimeter follows its individual corner offsets');
assert(Math.abs(falling.center-.911)<.001 && falling.darkest>.91,'single central face in flight');
assert(fallingSide.center<.77 && fallingSide.darkest<.4,'falling pieces retain side reflections');
