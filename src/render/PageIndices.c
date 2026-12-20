// WebAssembly SIMD companion to StaticPages.js and TriangleFilter.js.
// Build with Zig 0.14.1 from the repository root (also in docs/PERF.md).
// Input addresses are byte offsets in one fixed level allocation. Only
// the draw stream, matrix, stack and projection cache can be written.
typedef unsigned int u32;
typedef unsigned char u8;
typedef struct { u32 start, base, offset; } Span;
typedef u32 FourIds __attribute__((vector_size(16)));
typedef u8 FourBytes __attribute__((vector_size(4)));

void expand(const Span *spans, u32 hi, const u8 *bytes, u32 *restrict dst, u32 start, u32 end) {
  u32 lo = 0;
  while (lo + 1 < hi) {
    u32 mid = (lo + hi) / 2;
    if (spans[mid].start <= start) lo = mid;
    else hi = mid;
  }
  for (const Span *s = spans + lo; start < end; s++) {
    const u8 *p = bytes + s->offset + (start - s->start);
    u32 next = s[1].start < end ? s[1].start : end;
    u32 base = s->base, n = next - start;
    FourIds bias = {base, base, base, base};
    // Patterns may start at any byte. The fixed-size copies compile to
    // unaligned vector loads and stores, even in the middle of a triangle.
    for (; n >= 4; n -= 4, p += 4, dst += 4) {
      FourBytes local;
      __builtin_memcpy(&local, p, sizeof(local));
      FourIds result = bias + __builtin_convertvector(local, FourIds);
      __builtin_memcpy(dst, &result, sizeof(result));
    }
    for (; n; n--) *dst++ = base + *p++;
    start = next;
  }
}

// Double precision and the same conservative guard bands as the JS
// triangle filter. A page ID can be sparse. Use a direct-mapped cache
// rather than allocating a projected point for every possible address.
typedef struct { double x, y; u32 code, id; } Point;
_Static_assert(sizeof(Point) == 24, "PageIndices.js expects a 24-byte projection");

static inline double coord(const u32 *values, u32 field, u32 vertex, u32 key) {
  u32 width = field >> 20 & 7, shift = field >> 23 & 31;
  u32 slot = width ? (key >> shift) & ((1u << width) - 1) : vertex * shift;
  float value;
  __builtin_memcpy(&value, values + (field & 0xfffff) + slot, sizeof(value));
  return value;
}

// Keeping Point in registers avoids three stack copies per face.
__attribute__((always_inline))
static inline Point project(u32 id, Point *cache, const double *m, const u32 *headers,
                            const u32 *data, double sx, double sy, u32 stamp) {
  Point *q = cache + (id & 4095);
  if (q->id == id && (q->code >> 5) == stamp) return *q;
  const u32 *h = headers + (id >> 7) * 8;
  u32 vertex = id & 127;
  u32 base = (h[0] >> 28) | (h[1] >> 28 << 4) | (h[2] >> 28 << 8)
           | (h[3] >> 28 << 12) | (h[4] >> 28 << 16);
  u32 key = data[base + vertex];
  double x = coord(data, h[0], vertex, key);
  double y = coord(data, h[1], vertex, key);
  double z = coord(data, h[2], vertex, key);
  double u = m[0]*x + m[4]*y + m[8]*z + m[12];
  double v = m[1]*x + m[5]*y + m[9]*z + m[13];
  double w = m[3]*x + m[7]*y + m[11]*z + m[15];
  double edge = w * 1.0001 + .0001;
  q->code = !(w > .001) ? 16 :
      (u < -edge ? 1u : u > edge ? 2u : 0) | (v < -edge ? 4u : v > edge ? 8u : 0);
  q->x = (u/w + 1)*sx;
  q->y = (v/w + 1)*sy;
  q->id = id;
  q->code |= stamp << 5;
  return *q;
}

static inline double min(double a, double b) { return a < b ? a : b; }
static inline double max(double a, double b) { return a > b ? a : b; }
static inline int between(double a, double b, double guard) {
  return b-a < 1 && __builtin_floor(a + .5 - guard) == __builtin_floor(b + .5 + guard);
}

u32 filter(u32 *index, u32 count, const double *m, const u32 *headers, const u32 *data,
           Point *cache, int side, double w, double h, u32 stamp) {
  double sx = w ? w/2 : 1, sy = h ? h/2 : 1, guard = w ? .0625 : .0001;
  u32 n = 0;
  for (u32 i = 0; i < count; i += 3) {
    u32 first = index[i], second = index[i+1], third = index[i+2];
    // Read by value. All three IDs can map to the same cache slot.
    Point a = project(first, cache, m, headers, data, sx, sy, stamp);
    Point b = project(second, cache, m, headers, data, sx, sy, stamp);
    Point c = project(third, cache, m, headers, data, sx, sy, stamp);
    if (a.code & b.code & c.code & 15) continue;
    if (!((a.code | b.code | c.code) & 16)) {
      double left = min(a.x, min(b.x, c.x)), right = max(a.x, max(b.x, c.x));
      double bottom = min(a.y, min(b.y, c.y)), top = max(a.y, max(b.y, c.y));
      double dx = right - left, dy = top - bottom;
      if (w && (between(left, right, guard) || between(bottom, top, guard))) continue;
      double area = (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
      if (side*area < -4*guard*(dx+dy+guard)) continue;
    }
    index[n++] = first;
    index[n++] = second;
    index[n++] = third;
  }
  return n;
}
