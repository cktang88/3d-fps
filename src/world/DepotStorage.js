import { Vector3 } from 'three';

// Beyond Depot's perimeter. Keep the silhouette continuous even when the
// pipe bridges hide most of a vessel. Level.cyl takes the lower radius
// first and r2 at the upper endpoint. Join rings at the same angular phase.
export function depotStorage(level) {
  const point = (x,y,z) => new Vector3(x,y,z);
  function vessel(x,z) {
    return (material,y0,y1,r,r2=r,open=true) =>
      level.cyl(material,point(x,y0,z),point(x,y1,z),r,24,{r2,open,uv:4});
  }

  // Three bins with 7.2 m shells, pitched from eave to inlet. The elevator
  // feeds the centre head, with a covered conveyor to each outlying bin.
  for (const [x,z] of [[95,-20],[101,-12],[95,-4]]) {
    const bin = vessel(x,z);
    bin('steel',0,22,3.6);
    bin('steel',22,23.88,3.6,.36);
    bin('metalDark',23.88,24.38,.36,.36,false);
    if (x===95)
      level.beam('steel',point(x,24.59,z),point(101,24.59,-12),.72,.46,{uv:3});
  }
  const visual = {collide:false, nav:false, map:false, uv:3};
  level.box('metalDark',101,24.61,-12,1.38,.86,1.54,visual);
  level.box('metalDark',105.7,12.22,-12,1.07,24.44,1.28,visual);
  level.box('steel',105.7,24.83,-12,2.15,1.1,2.37,visual);
  level.beam('steel',point(101,24.59,-12),point(105.7,24.59,-12),.72,.46,{uv:3});

  // A concrete shaft carries a flared transition and an annular service
  // platform. The steel tank has a shallower roof than the grain bins.
  const tower = vessel(55,95);
  tower('concrete',0,17.24,3.81);
  tower('concrete',17.24,18,3.81,5.5);
  tower('metalDark',18,18.33,6.15,6.15,false);
  tower('steel',18.33,26.25,5.5);
  tower('steel',26.25,27.5,5.5,.41,false);
}
