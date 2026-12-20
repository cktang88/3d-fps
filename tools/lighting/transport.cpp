// Offline diffuse transport for IRONLINE. This tool takes packed world triangles
// and three sun directions from bake.mjs. Only its compressed result ships.
// C++17 and Intel Embree 4, with optional OpenMP.
#include "scene.h"

// R0 and the three first moments of the sky lobe, then reflected sky and
// three solar transfer coefficients. The last slab contains two chroma
// channels, the mean elevation of the return and short range occlusion.
using Sample = std::array<float,12>;
struct Probe {
  Sample f{};
  bool solid = false;
};

static float random01(uint32_t &state) {
  state ^= state << 13;
  state ^= state >> 17;
  state ^= state << 5;
  return float(state>>8) * (1.f/16777216.f);
}
static Vec direction(float y, float azimuth) {
  const float r = std::sqrt(std::max(0.f, 1-y*y));
  return {r*std::cos(azimuth),y,r*std::sin(azimuth)};
}

static Probe integrate(const Scene &scene, const DayInput &job, Vec p, uint32_t seed) {
  Probe probe;
  auto &v = probe.f;
  const float phase = 6.2831853f * random01(seed);
  const float step = 1.f/job.rays;
  unsigned backs=0;
  Vec tint{};
  float elevation=0;
  for (unsigned i=0; i<job.rays; i++) {
    const Vec w = direction(1-(2*i+1)*step,phase+i*2.39996323f);
    Vec x=p, d=w, throughput{1,1,1};
    // The first hit sees all three suns independently. A cosine-weighted
    // secondary ray estimates reflected skylight and a second sun bounce.
    for (unsigned bounce=0; bounce<=2; bounce++) {
      Vec n, albedo;
      float distance;
      if (!scene.intersect(x,d,n,albedo,distance)) {
        if (d.y<=0) break;
        if (bounce==0) {
          v[0]+=1; v[1]+=w.x; v[2]+=w.y; v[3]+=w.z;
        } else {
          v[4]+=throughput.luminance();
          tint=tint+throughput;
          elevation+=w.y*throughput.luminance();
        }
        break;
      }
      if (bounce==2) break;
      if (bounce==0) {
        if (n.dot(d)>0 && distance<2*job.cell) backs++;
        const float t=std::max(0.f,1-distance/1.6f);
        v[11]+=t*t;
      }
      if (n.dot(d)>0) n=n*(-1);
      x=x+d*distance+n*.004f;
      throughput=throughput*albedo;
      for (int s=0; s<3; s++) {
        const float cosine=n.dot(job.sun[s]);
        if (cosine<=0 || !scene.clear(x,job.sun[s])) continue;
        const float energy=throughput.luminance()*cosine;
        v[5+s]+=energy;
        tint=tint+throughput*cosine;
        elevation+=w.y*energy;
      }
      // Normalizing a uniform sphere direction plus the hit normal
      // gives the cosine PDF, cancelling the Lambertian factors.
      const float h=random01(seed)*2-1;
      d=(n+direction(h,6.2831853f*random01(seed))).unit();
    }
  }
  probe.solid = backs*3 > job.rays;
  v[8]=tint.x; v[9]=tint.z; v[10]=elevation;
  for (float &a : v) a*=step;
  return probe;
}

static uint8_t encode(float value, float levels=255) {
  return uint8_t(std::round(std::clamp(value,0.f,1.f)*levels)*(255.f/levels)+.5f);
}

int main(int argc, char **argv) {
  if (argc!=3) return 1;
  std::ifstream input(argv[1],std::ios::binary);
  DayInput job;
  if (!input.read((char*)&job,sizeof(job)) || !job.triangles || !job.rays) return 2;
  Scene scene(job.triangles);
  if (!input.read((char*)scene.triangles.data(),job.triangles*sizeof(Triangle))) return 3;
  scene.build();
  const int nx=job.nx, ny=job.ny, nz=job.nz;
  const int plane=nx*ny, count=plane*nz;
  std::vector<Probe> field(count);
  auto position = [&](int i) {
    return job.origin+Vec{i%nx+.5f, i/nx%ny+.5f, i/plane+.5f}*job.cell;
  };
  #pragma omp parallel for schedule(dynamic, 128)
  for (int i=0; i<count; i++)
    field[i]=integrate(scene,job,position(i),uint32_t(i+1)*2654435761u);

  // One filter step in linear light. A wall between neighbouring probes
  // blocks the filter, even if the two probes are both outdoors. Fill solid
  // cells only from their immediate shell to support hardware interpolation.
  std::vector<uint8_t> data(count*12);
  #pragma omp parallel for schedule(dynamic, 256)
  for (int i=0; i<count; i++) {
    const Probe &src=field[i];
    Sample v{};
    float weight=0;
    if (!src.solid) {
      weight=3;
      for (int j=0; j<12; j++) v[j]=weight*src.f[j];
    }
    const int coord[]={i%nx,i/nx%ny,i/plane}, dims[]={nx,ny,nz}, strides[]={1,nx,plane};
    const Vec axes[]={{1,0,0},{0,1,0},{0,0,1}};
    for (int ax=0; ax<3; ax++) for (int s : {-1,1}) {
      if (coord[ax]+s<0 || coord[ax]+s>=dims[ax]) continue;
      const Probe &other=field[i+s*strides[ax]];
      if (other.solid || (!src.solid && !scene.clear(position(i),axes[ax]*s,job.cell))) continue;
      for (int j=0; j<12; j++) v[j]+=other.f[j];
      weight++;
    }
    // Scale both chroma coordinates by the summed response. A very dim
    // return approaches neutral rather than amplifying sampling noise.
    for (float &a : v) a/=std::max(1.f,weight);
    const float lum=v[4]+v[5]+v[6]+v[7];
    const float neutral=.014f, inv=1/(lum+neutral);
    const int start=(i/plane*plane*3 + i%plane)*4, stride=plane*4;
    auto out=data.data()+start;
    out[0]=encode(v[0]*2);
    out[1]=encode(.5f+v[1]*3);
    out[2]=encode(v[2]*4);
    out[3]=encode(.5f+v[3]*3);
    for (int j=0; j<4; j++) out[stride+j]=encode(std::sqrt(v[j+4]*2));
    out[2*stride]=encode((v[8]+neutral)*inv*.5f,63);
    out[2*stride+1]=encode((v[9]+neutral)*inv*.5f,63);
    out[2*stride+2]=encode(.5f+v[10]*inv*.5f,63);
    out[2*stride+3]=encode(v[11]*2,63);
  }
  if (rtcGetDeviceError(scene.device)!=RTC_ERROR_NONE) return 4;
  std::ofstream output(argv[2],std::ios::binary);
  return output.write((char*)data.data(),data.size())?0:5;
}
