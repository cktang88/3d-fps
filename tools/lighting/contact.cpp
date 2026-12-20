// Short-range cosine visibility and finite-radius visibility of the
// permanent point lights. Independent of the time of day and the camera.
#include "scene.h"

struct ContactInput {
  unsigned width, height, patches, lamps, triangles, samples;
  float boundX, boundZ;
};
struct Patch {
  unsigned x, y, width, height;
  Vec p, du, dv, normal;
};
struct Lamp {
  Vec p;
  float power, range, radius;
};
static_assert(sizeof(ContactInput)==32 && sizeof(Patch)==64 && sizeof(Lamp)==24);

static float saturate(float x) { return std::clamp(x,0.f,1.f); }
static float sq(float x) { return x*x; }

// A probe on an edge samples just inside its own face. Jitter within
// a pixel to resolve posts, hinges and thin lips narrower than a texel.
static Vec sample(const Patch &q, float u, float v) {
  return q.p+q.du*std::clamp(u,.044f,q.width-1.044f)+q.dv*std::clamp(v,.044f,q.height-1.044f);
}

struct Pixel { float occluded=0, shadow=0; };

static Pixel trace(const Scene &scene, const ContactInput &job, const Patch &q, Vec p, unsigned x, unsigned y,
                   const std::vector<Lamp> &lamps, const std::vector<Vec> &rays) {
  if (std::abs(p.x)>job.boundX || std::abs(p.z)>job.boundZ) return {};
  // Keep the lower face of a mouse lead, button or felt mat above the
  // ray origin on fine surfaces. A 6 mm offset skips it entirely.
  const float spacing=std::sqrt(std::max(q.du.dot(q.du),q.dv.dot(q.dv)));
  const float bias=spacing<.022f ? .00054f+.079f*spacing : .006f;
  const Vec n=q.normal, off=n*bias;
  float blocked=0;
  for (unsigned i=0;i<job.samples;i++) {
    const Vec d=rays[i];
    const float sx=float((i*17+5)%job.samples)/job.samples;
    const float sy=float((i*29+1)%job.samples)/job.samples;
    const Vec origin=sample(q,x+.84f*(sx-.5f),y+.84f*(sy-.5f))+off;
    RTCRayHit r{};
    r.ray=Scene::ray(origin,d,1.65f);
    r.hit.geomID=RTC_INVALID_GEOMETRY_ID;
    rtcIntersect1(scene.scene,&r);
    if (r.hit.geomID==RTC_INVALID_GEOMETRY_ID) continue;
    const float t=1-r.ray.tfar/1.65f;
    blocked+=t*(.35f+.65f*t);
  }
  // Weight overlapping lights by irradiance, never by how many happen
  // to share the room. A floor panel can be visible to just one of two.
  float total=.038f, lost=0;
  for (auto &l:lamps) {
    const Vec to=l.p+(p+off)*-1;
    const float distance2=to.dot(to);
    if (distance2>=sq(l.range) || distance2<.03f || to.dot(n)<=0) continue;
    const float dist=std::sqrt(distance2);
    const float power=l.power*sq(1-sq(distance2/sq(l.range)))*to.dot(n)/(dist*distance2);
    if (power<.003f) continue;
    total+=power;
    unsigned covered=0;
    // Area samples on a sphere. Stop short of the diffuser's own casing.
    const unsigned count=16;
    for(unsigned i=0;i<count;i++) {
      const Vec s=rays[(i*7)%job.samples];
      const Vec dir=to+s*((i&1?1:-1)*l.radius);
      const float end=std::sqrt(dir.dot(dir));
      if (end>.19f && !scene.clear(p+off,dir*(1/end),end-.16f)) covered++;
    }
    lost+=power*(float(covered)/count);
  }
  return {blocked/job.samples,lost/total};
}

int main(int argc,char **argv) {
  if (argc!=3) return 1;
  ContactInput job;
  std::ifstream input(argv[1],std::ios::binary);
  if (!input.read((char*)&job,sizeof(job)) || !job.triangles || !job.samples ||
      job.width>4096 || job.height>4096) return 2;
  Scene scene(job.triangles);
  std::vector<Patch> patches(job.patches);
  std::vector<Lamp> lamps(job.lamps);
  if (!input.read((char*)patches.data(),patches.size()*sizeof(Patch)) ||
      !input.read((char*)lamps.data(),lamps.size()*sizeof(Lamp)) ||
      !input.read((char*)scene.triangles.data(),job.triangles*sizeof(Triangle))) return 3;
  scene.build();
  for(auto &q:patches)
    if (q.width<2 || q.height<2 || q.x+q.width>job.width || q.y+q.height>job.height) return 4;
  std::vector<unsigned char> data(job.width*job.height*2);
  // Split large patches into strips. A single full map terrain chart
  // must not leave all but one CPU core idle for the bulk of the bake.
  struct Strip { const Patch *q; unsigned y; };
  std::vector<Strip> strips;
  for (auto &q:patches) for(unsigned i=0;i<q.height;i+=28) strips.push_back({&q,i});
  #pragma omp parallel for schedule(dynamic,1)
  for (int index=0;index<(int)strips.size();index++) {
    auto &strip=strips[index];
    const Patch &q=*strip.q;
    const unsigned first=strip.y, end=std::min(first+28,q.height);
    const unsigned lo=first?first-1:0, hi=std::min(end+1,q.height);
    const Vec u=q.du.unit(), v=q.dv.unit();
    std::vector<Vec> rays(job.samples);
    for (unsigned i=0;i<job.samples;i++) {
      const float h=(i+.5f)/job.samples, a=i*2.39996323f;
      rays[i]=u*(std::cos(a)*std::sqrt(h))+v*(std::sin(a)*std::sqrt(h))+q.normal*std::sqrt(1-h);
    }
    const Vec mid=sample(q,(q.width-1)*.5f,(lo+hi-1)*.5f);
    std::vector<Lamp> near;
    for (const auto &l:lamps) {
      const Vec to=l.p+mid*-1;
      if (std::abs(to.dot(u))>std::sqrt(q.du.dot(q.du))*q.width*.5f+l.range ||
          std::abs(to.dot(v))>std::sqrt(q.dv.dot(q.dv))*(hi-lo)*.5f+l.range ||
          to.dot(q.normal)<0 || to.dot(q.normal)>l.range) continue;
      near.push_back(l);
    }
    std::vector<Pixel> tile(q.width*(hi-lo));
    for(unsigned y=lo;y<hi;y++) for(unsigned x=0;x<q.width;x++) {
      const Vec p=sample(q,x,y);
      tile[(y-lo)*q.width+x]=trace(scene,job,q,p,x,y,near,rays);
    }
    // Smooth weak variations, retain narrow creases. Restrict the filter
    // to identical charts, including when strips are processed out of order.
    for(unsigned y=first;y<end;y++) for(unsigned x=0;x<q.width;x++) {
      const Pixel &c=tile[(y-lo)*q.width+x];
      float a=0,b=0,w=0;
      for(unsigned j=std::max(1u,y)-1;j<=std::min(y+1,q.height-1);j++)
        for(unsigned i=std::max(1u,x)-1;i<=std::min(x+1,q.width-1);i++) {
          const Pixel &p=tile[(j-lo)*q.width+i];
          const float k=(i==x?2:1)*(j==y?2:1)/(1+72*sq(c.occluded-p.occluded)+12*sq(c.shadow-p.shadow));
          a+=p.occluded*k; b+=p.shadow*k; w+=k;
        }
      const unsigned j=2*((y+q.y)*job.width+x+q.x);
      data[j]=std::round(std::round(saturate(a/w)*47)*(255.f/47.f));
      data[j+1]=std::round(std::round(saturate(b/w)*31)*(255.f/31.f));
    }
  }
  if (rtcGetDeviceError(scene.device)!=RTC_ERROR_NONE) return 5;
  std::ofstream output(argv[2],std::ios::binary);
  return output.write((char*)data.data(),data.size())?0:6;
}
