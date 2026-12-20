#pragma once

#include <embree4/rtcore.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <vector>

struct Vec {
  float x, y, z;
  Vec operator+(Vec b) const { return {x+b.x, y+b.y, z+b.z}; }
  Vec operator*(Vec b) const { return {x*b.x, y*b.y, z*b.z}; }
  Vec operator*(float f) const { return {x*f, y*f, z*f}; }
  float dot(Vec b) const { return x*b.x + y*b.y + z*b.z; }
  Vec unit() const { return *this * (1.f/std::sqrt(std::max(1e-16f, dot(*this)))); }
  float luminance() const { return dot({.2126f,.7152f,.0722f}); }
};
struct Triangle { Vec a, b, c, tint; };
struct DayInput {
  uint32_t nx, ny, nz, rays, triangles;
  Vec origin;
  float cell;
  Vec sun[3];
};
static_assert(sizeof(DayInput)==72 && sizeof(Triangle)==48);

struct Scene {
  RTCDevice device = rtcNewDevice(nullptr);
  RTCScene scene = rtcNewScene(device);
  std::vector<Triangle> triangles;
  explicit Scene(unsigned count) : triangles(count) {}
  void build() {
    const unsigned count = triangles.size();
    auto geom = rtcNewGeometry(device, RTC_GEOMETRY_TYPE_TRIANGLE);
    auto v = static_cast<Vec*>(rtcSetNewGeometryBuffer(geom, RTC_BUFFER_TYPE_VERTEX, 0, RTC_FORMAT_FLOAT3, sizeof(Vec), count*3));
    auto ix = static_cast<unsigned*>(rtcSetNewGeometryBuffer(geom, RTC_BUFFER_TYPE_INDEX, 0, RTC_FORMAT_UINT3, 12, count));
    for (unsigned i=0; i<count; i++) {
      v[3*i]=triangles[i].a; v[3*i+1]=triangles[i].b; v[3*i+2]=triangles[i].c;
      for (unsigned j=0; j<3; j++) ix[3*i+j]=3*i+j;
    }
    rtcCommitGeometry(geom);
    rtcAttachGeometry(scene,geom);
    rtcReleaseGeometry(geom);
    rtcCommitScene(scene);
  }
  ~Scene() { rtcReleaseScene(scene); rtcReleaseDevice(device); }

  static RTCRay ray(Vec p, Vec d, float far=160) {
    return { p.x,p.y,p.z,.001f, d.x,d.y,d.z,0, far,~0u,0,0 };
  }
  bool clear(Vec p, Vec d, float limit=160) const {
    RTCRay r = ray(p,d,limit);
    rtcOccluded1(scene,&r);
    return r.tfar>=0;
  }
  bool intersect(Vec p, Vec d, Vec &n, Vec &albedo, float &distance) const {
    RTCRayHit r{};
    r.ray=ray(p,d);
    r.hit.geomID=RTC_INVALID_GEOMETRY_ID;
    rtcIntersect1(scene,&r);
    if (r.hit.geomID==RTC_INVALID_GEOMETRY_ID) return false;
    n=Vec{r.hit.Ng_x,r.hit.Ng_y,r.hit.Ng_z}.unit();
    albedo=triangles[r.hit.primID].tint;
    distance=r.ray.tfar;
    return true;
  }
};
