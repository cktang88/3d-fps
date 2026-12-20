export const sheetWidth = {metal:.86, wire:.86, paint:1.34, enamel:2.1, stainless:.12};

// A rolled sheet of a fixed physical width. Keep the seam away from the
// crown. The original ring has two copies of its first point. Reuse that
// duplicate at the new seam and keep each triangle in its original place.
function turnSeam(g,n,rows) {
  const {position:p,normal:m}=g.attributes, step=n+1;
  let score=0, cut=0;
  for(let j=0;j<n;j++) {
    let y=0;
    for(let i=j;i<rows*step;i+=step) y+=m.getY(i);
    if(y<score-.0001) { score=y; cut=j; }
  }
  if (!cut) return 0;
  const ix=g.index.array;
  // Each side quad is a pair of triangles between columns j and j+1.
  // Replace only its closing edge. Plane caps have their own vertices.
  const end=6*n*(rows-1);
  for(let k=0;k<end;k+=6) {
    for(let l=k;l<k+6;l++) {
      const j=ix[l]%step;
      if(j===n) ix[l]-=n;
      else if(j===cut && k/6%n===cut-1) ix[l]+=n-cut;
    }
  }
  for(let i=0;i<rows*step;i+=step) {
    p.copyAt(i+n,p,i+cut);
    m.copyAt(i+n,m,i+cut);
  }
  return cut;
}

// The grain has one arc and one axial coordinate on every side face.
// A broad millimetre of steel samples the same image width down a pipe
// as around it. A curved sweep uses the length of its centre line.
export function wrapStock(g,tile) {
  const {attributes:{uv,position:p},parameters:params}=g;
  const {radius,radialSegments:n,tubularSegments,path,height,radiusTop,radiusBottom}=params;
  const tube=!!path, rows=tube?tubularSegments+1:2;
  if(!tile || (!tube && Math.min(radiusTop,radiusBottom)<=0)) return g;
  // The chord is the length of metal actually covered by the triangle.
  const ringScale=2*n*Math.sin(Math.PI/n)/tile;
  const taper=tube?0:radiusBottom-radiusTop;
  const axial=(tube?path.getLength():Math.hypot(height,taper))/tile;
  const turn=taper?2*n*Math.asin(Math.sin(Math.PI/n)*taper/(tile*axial)):0;
  const startU=(p.getX(0)+.31*p.getY(0)+.19*p.getZ(0))/tile;
  const startV=(p.getZ(0)+.43*p.getY(0)-.29*p.getX(0))/tile;
  const cut=turnSeam(g,n,rows);
  for(let i=0;i<rows;i++) {
    const r=tube?radius:i?radiusBottom:radiusTop;
    const along=(i/(rows-1)-.5)*axial;
    for(let j=0;j<=n;j++) {
      const a=(j===n?1:((j-cut+n)%n)/n)-.5;
      if(taper) {
        // Unroll a reducer as a sector of a cone. Interpolating between
        // two strips shears a short, wide reducer near its ends.
        const arc=turn*a, slant=r*axial/taper;
        uv.setXY(i*(n+1)+j,startU+along+(Math.cos(arc)-1)*slant,startV+Math.sin(arc)*slant);
      } else uv.setXY(i*(n+1)+j,startU+along,startV+a*r*ringScale);
    }
  }
  if(!tube) {
    // CylinderGeometry supplies independent centred planar disc UVs.
    const topCount=2*n+1;
    for(let j=2*(n+1);j<p.count;j++) {
      const size=2*(j<2*(n+1)+topCount?radiusTop:radiusBottom)/tile;
      uv.setXY(j,startU+size*(uv.getX(j)-.5),startV+size*(uv.getY(j)-.5));
    }
  }
  g.userData.detailUV=true;
  return g;
}
