/**
 * The fragment shader for the /seo hero's dithered lighthouse (Dec 2 2026).
 * It draws the lighthouse in 3D, lit and shaded, then lights a cell or not
 * through an 8 x 8 Bayer matrix, as in the references William sent
 * (dithered statues, a dove, a hand with a pencil) and nautilus.co's
 * engineering page. One fragment is one cell: the canvas is a fraction of the
 * card's size, scaled up crisp. No background dots or textures (William, Dec 2
 * 2026): the lighthouse alone on ink, in paper white, with the beam in our
 * yellow (#fbe35a), sweeping on its own.
 *
 * The uniforms, set by HeroDither every frame:
 *   uRes    the canvas in cells
 *   uTime   seconds since it started (fixed with reduced motion)
 *   uFocus  where the subject sits, 0 to 1 of the card from the bottom left
 *   uSize   the subject's height as a share of the card's height
 *   uCell   CSS px per cell
 *   uRo, uTa, uZoom, uSpread, uLen, uLight   the camera, the beam and the light
 *
 * Two passes, for speed: SCENE marches the lighthouse once per canvas size
 * into a texture, and COMPOSITE adds the beam, the lens glow and the intro
 * over it every frame, then dithers.
 */

const HEAD = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uFocus;
uniform float uSize;
uniform float uCell;
out vec4 fragColor;
`;

/** where the camera is, set per layout by HeroDither */
const CAM_UNIFORMS = /* glsl */ `
uniform vec3 uRo;       // the camera
uniform vec3 uTa;       // what it looks at
uniform float uZoom;    // distance / height in view: higher is a narrower lens
uniform float uSpread;  // how fast the beam widens
uniform float uLen;     // how far the beam reaches before it fades out
uniform vec3 uLight;    // the moonlight's direction
`;

/** helpers every subject shares */
const KIT = /* glsl */ `
#define PI 3.14159265
const vec3 INK = vec3(0.055, 0.050, 0.043);
const vec3 PAPER = vec3(0.953, 0.937, 0.910);
const vec3 YELLOW = vec3(0.984, 0.890, 0.353);

/* the cell's place within a 2 x 2 block first: squaring the raw row number
   lost precision near the top of tall canvases and lit empty cells there */
float bayer2(vec2 a) { a = mod(floor(a), 2.0); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
/* 1 when a tone of v lights the cell at a */
float bit(float v, vec2 a) { return step(bayer8(a) + 0.5 / 64.0, v); }

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}

/* a screen point in the subject's space: 0 at uFocus, 1 = the subject's height */
vec2 toSubject(vec2 px) { return (px - uFocus * uRes) / (uRes.y * uSize); }

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
/* keep whichever is nearer, with its material id */
vec2 U(vec2 a, float d, float id) { return d < a.x ? vec2(d, id) : a; }

mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
/* an upright cylinder, radius r, half height h */
float sdCylY(vec3 p, float r, float h) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}
/* the same, its edges rounded by rb */
float sdRoundCyl(vec3 p, float r, float h, float rb) {
  vec2 d = vec2(length(p.xz) - r + rb, abs(p.y) - h + rb);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rb;
}
/* iq's capped cone between two points */
float sdCappedCone(vec3 p, vec3 a, vec3 b, float ra, float rb) {
  float rba = rb - ra;
  float baba = dot(b - a, b - a);
  float papa = dot(p - a, p - a);
  float paba = dot(p - a, b - a) / baba;
  float x = sqrt(max(papa - paba * paba * baba, 0.0));
  float cax = max(0.0, x - ((paba < 0.5) ? ra : rb));
  float cay = abs(paba - 0.5) - 0.5;
  float k = rba * rba + baba;
  float f = clamp((rba * (x - ra) + paba * baba) / k, 0.0, 1.0);
  float cbx = x - ra - f * rba;
  float cby = paba - f;
  float s = (cbx < 0.0 && cay < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(cax * cax + cay * cay * baba, cbx * cbx + cby * cby * baba));
}
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
/* p turned into one of n equal sectors around the y axis, facing +x */
vec3 polarRep(vec3 p, float n) {
  float sec = 2.0 * PI / n;
  float a = atan(p.z, p.x);
  a = mod(a + 0.5 * sec, sec) - 0.5 * sec;
  float r = length(p.xz);
  return vec3(r * cos(a), p.y, r * sin(a));
}
`;

/** raymarching, once a draft has defined scene(), which returns (distance, material) */
const MARCH = /* glsl */ `
float map(vec3 p) { return scene(p).x; }
vec3 calcNormal(vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  const float e = 0.0015;
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) +
                   k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}
float march(vec3 ro, vec3 rd, float tmin, float tmax) {
  float t = tmin;
  for (int i = 0; i < 140; i++) {
    float d = map(ro + rd * t);
    if (abs(d) < 0.0005 * t) return t;
    t += d * 0.85;
    if (t > tmax) break;
  }
  return -1.0;
}
float calcAO(vec3 p, vec3 n) {
  float o = 0.0, s = 1.0;
  for (int i = 1; i <= 5; i++) {
    float h = 0.015 + 0.07 * float(i);
    o += (h - map(p + n * h)) * s;
    s *= 0.75;
  }
  return clamp(1.0 - 1.8 * o, 0.0, 1.0);
}
`;

/* A camera at ro looking at ta. Something zoom / distance units tall fills
   uSize of the card's height. */
const CAMERA = /* glsl */ `
vec3 gR, gU, gF;
void setCamera(vec3 ro, vec3 ta) {
  gF = normalize(ta - ro);
  gR = normalize(cross(gF, vec3(0.0, 1.0, 0.0)));
  gU = cross(gR, gF);
}
vec3 rayAt(vec2 q, float zoom) { return normalize(q.x * gR + q.y * gU + zoom * gF); }
/* a world point back onto the screen, in subject space */
vec2 project(vec3 p, vec3 ro, float zoom) {
  vec3 d = p - ro;
  return vec2(dot(d, gR), dot(d, gU)) * zoom / dot(d, gF);
}
/* where a ray meets a sphere: (near, far), far < 0 when it misses */
vec2 hitSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
`;

/* ======================================================================== */
/* The lighthouse. y is up, the tower's
   axis is the y axis, the sea would be at y = 0 (not drawn). From the rock up:
   a plinth, the tapered tower in white and dark bands with stone courses, a
   door and two small windows, corbels under the gallery, the gallery deck with
   its railing (30 posts, two rails), the watch room with portholes, the
   lantern (eight mullions and two sills round the lens), the domed roof, the
   vent ball and the spire. */
const LIGHTHOUSE_KIT = /* glsl */ `

float towerR(float y) { return mix(0.8, 0.52, clamp((y - 0.3) / 4.32, 0.0, 1.0)); }

float lhRock(vec3 p) {
  float d = length((p - vec3(0.1, -1.0, 0.05)) * vec3(0.56, 1.0, 0.62)) - 1.0;
  d += 0.26 * vnoise(p.xz * 1.7 + p.y * 1.2) + 0.1 * vnoise(p.xz * 4.8 - p.y * 2.9);
  return max(d * 0.55, p.y - 0.05);
}

vec2 scene(vec3 p) {
  vec2 res = vec2(1e5, 0.0);

  /* the rock and the plinth, only worked out near them */
  if (p.y < 0.6) {
    res = U(res, lhRock(p), 1.0);
    res = U(res, sdRoundCyl(p - vec3(0.0, 0.18, 0.0), 0.98, 0.16, 0.04), 2.0);
  } else {
    res = U(res, p.y - 0.4, 0.0);
  }

  /* the tower, with its door and windows cut in */
  float tw = sdCappedCone(p, vec3(0.0, 0.3, 0.0), vec3(0.0, 4.62, 0.0), 0.8, 0.52);
  if (p.y < 4.0) {
    vec3 pd = rotY(0.25) * p;
    float door = min(sdBox(pd - vec3(0.0, 0.62, 0.82), vec3(0.15, 0.28, 0.16)),
                     max(length(pd.xy - vec2(0.0, 0.9)) - 0.15, abs(pd.z - 0.82) - 0.16));
    vec3 pw = rotY(0.85) * p;
    float w1 = sdBox(pw - vec3(0.0, 1.95, towerR(1.95)), vec3(0.075, 0.13, 0.1));
    pw = rotY(-0.05) * p;
    float w2 = sdBox(pw - vec3(0.0, 3.35, towerR(3.35)), vec3(0.065, 0.12, 0.1));
    tw = smax(tw, -min(door, min(w1, w2)), 0.008);
  }
  res = U(res, tw, 3.0);

  /* everything from the gallery up */
  if (p.y > 4.3) {
    vec3 pc = polarRep(p, 18.0);
    res = U(res, sdBox(pc - vec3(0.6, 4.63, 0.0), vec3(0.13, 0.09, 0.035)), 4.0);
    res = U(res, sdRoundCyl(p - vec3(0.0, 4.77, 0.0), 0.88, 0.06, 0.02), 4.0);
    res = U(res, sdCylY(p - vec3(0.0, 5.07, 0.0), 0.47, 0.25), 5.0);
    vec3 pr = polarRep(p, 30.0);
    float post = max(length(pr.xz - vec2(0.81, 0.0)) - 0.016, abs(p.y - 5.0) - 0.18);
    float rails = min(length(vec2(length(p.xz) - 0.81, p.y - 5.18)) - 0.026,
                      length(vec2(length(p.xz) - 0.81, p.y - 4.99)) - 0.014);
    res = U(res, min(post, rails), 6.0);
    res = U(res, sdRoundCyl(p - vec3(0.0, 5.345, 0.0), 0.57, 0.035, 0.015), 4.0);
    vec3 pm = polarRep(p, 8.0);
    float mull = max(length(pm.xz - vec2(0.45, 0.0)) - 0.028, abs(p.y - 5.68) - 0.32);
    float sills = min(length(vec2(length(p.xz) - 0.45, p.y - 5.39)) - 0.035,
                      length(vec2(length(p.xz) - 0.45, p.y - 5.99)) - 0.04);
    res = U(res, min(mull, sills), 7.0);
    res = U(res, sdRoundCyl(p - vec3(0.0, 5.68, 0.0), 0.27, 0.25, 0.09), 8.0);
    float roof = max(length(p - vec3(0.0, 5.96, 0.0)) - 0.53, 5.98 - p.y);
    roof = min(roof, sdRoundCyl(p - vec3(0.0, 6.0, 0.0), 0.56, 0.03, 0.015));
    res = U(res, roof, 9.0);
    res = U(res, min(length(p - vec3(0.0, 6.57, 0.0)) - 0.09,
                     sdCappedCone(p, vec3(0.0, 6.6, 0.0), vec3(0.0, 7.02, 0.0), 0.026, 0.004)), 10.0);
  } else {
    res = U(res, 4.45 - p.y, 0.0);
  }
  return res;
}
${MARCH}

/* the tone of a point on the lighthouse; lens > 0 on the lens */
float lhShade(vec3 p, vec3 rd, vec3 L, out float lens) {
  float id = scene(p).y;
  vec3 n = calcNormal(p);
  float ao = calcAO(p, n);
  float dif = clamp(dot(n, L), 0.0, 1.0);
  float fre = pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 2.5);
  /* the lamp lights what's close to it, from inside */
  vec3 tl = LAMP - p;
  float dl = length(tl);
  float lamp = clamp(dot(n, tl / dl), 0.0, 1.0) * exp(-dl * 1.7) * 2.2;
  float alb = 0.8;
  lens = 0.0;
  if (id < 1.5) {
    alb = 0.28 + 0.3 * vnoise(p.xz * 6.0 + p.y * 4.0);
  } else if (id < 2.5) {
    alb = 0.6;
  } else if (id < 3.5) {
    alb = mod(floor((p.y - 0.3) / 0.86), 2.0) < 1.0 ? 0.95 : 0.2;
    alb *= 0.8 + 0.2 * step(0.09, fract(p.y / 0.17));
    if (length(p.xz) < towerR(p.y) - 0.03) alb = 0.03;
  } else if (id < 4.5) {
    alb = 0.85;
  } else if (id < 5.5) {
    alb = 0.9;
    vec3 pp = polarRep(p, 6.0);
    if (length(vec2(pp.z, p.y - 5.08)) < 0.075) alb = 0.04;
  } else if (id < 6.5) {
    alb = 0.8;
  } else if (id < 7.5) {
    alb = 0.22;
  } else if (id < 8.5) {
    lens = 1.0;
    return 0.8 + 0.2 * step(0.45, fract(p.y * 14.0));
  } else if (id < 9.5) {
    alb = 0.4;
  } else {
    alb = 0.65;
  }
  float spe = pow(clamp(dot(reflect(-L, n), -rd), 0.0, 1.0), 20.0) * step(3.5, id);
  /* moonlight from behind on the right, so the dark side keeps its outline */
  float rim = pow(clamp(dot(n, normalize(vec3(0.85, 0.25, -0.45))), 0.0, 1.0), 1.5) * fre;
  float v = alb * (1.2 * dif * dif * mix(0.35, 1.0, ao) + 0.03) + alb * lamp + 0.2 * fre * ao + 0.5 * spe + 0.9 * rim;
  return smoothstep(0.03, 0.85, v);
}
`;

/** the lamp, where the beam starts, for both passes */
const LAMP_DEF = /* glsl */ `
const vec3 LAMP = vec3(0.0, 5.68, 0.0);
`;

/* ======================================================================== */
/* Pass 1, drawn once per size (Dec 2 2026, for speed: the lighthouse never
   moves, so it isn't marched 60 times a second). Each cell stores
     r   the tower's tone, 0 to 1, before the dither
     g   0 off the lens; on it, 0.02 to 1 for the way its surface faces
         (so the composite can light the side the beam leaves from)
     b,a how far away the surface is, 0 to 64 units in 16 bits, so the
         composite can hide the beam behind the tower */
export const SCENE = `${HEAD}${CAM_UNIFORMS}${KIT}${CAMERA}${LAMP_DEF}${LIGHTHOUSE_KIT}
void main() {
  setCamera(uRo, uTa);
  vec2 q = toSubject(gl_FragCoord.xy);
  vec3 rd = rayAt(q, uZoom);
  float v = 0.0, lens = 0.0, far = 64.0;
  vec2 hs = hitSphere(uRo, rd, vec3(0.0, 2.5, 0.0), 5.3);
  if (hs.y > 0.0) {
    float th = march(uRo, rd, max(hs.x, 0.0), hs.y);
    if (th > 0.0) {
      far = min(th, 63.5);
      vec3 p = uRo + rd * th;
      float isLens;
      v = lhShade(p, rd, normalize(uLight), isLens);
      if (isLens > 0.0) lens = 0.02 + 0.98 * (atan(p.z, p.x) / (2.0 * PI) + 0.5);
    }
  }
  float d = far / 64.0;
  fragColor = vec4(v, lens, floor(d * 255.0) / 255.0, fract(d * 255.0));
}
`;

/* ======================================================================== */
/* Pass 2, every frame: the stored tower, the beam, the lens glow, the
   intro, then the dither. Cheap: no marching. */
export const COMPOSITE = `${HEAD}${CAM_UNIFORMS}${KIT}${CAMERA}${LAMP_DEF}
uniform sampler2D uScene;
uniform float uIntroT;  // seconds since the tower was ready (large with reduced motion)

/* the beam goes round on its own at 0.3 rad/s; the pointer doesn't steer it
   (William, Dec 2 2026: "I just want it to go on its own") */
vec3 beamDir() {
  float yaw = uTime * 0.3;
  return normalize(vec3(sin(yaw), 0.04, cos(yaw)));
}

/* how much of the beam this ray passes through, short of far */
float beamGlow(vec3 ro, vec3 rd, vec3 bd, float far, float spread) {
  vec3 w0 = ro - LAMP;
  float b = dot(rd, bd);
  float den = max(1.0 - b * b, 1e-4);
  float d0 = dot(rd, w0), e0 = dot(bd, w0);
  float tr = (b * e0 - d0) / den;
  float s = (e0 - b * d0) / den;
  if (s < 0.3 || tr < 0.0 || tr > far) return 0.0;
  float dist = length((ro + rd * tr) - (LAMP + bd * s));
  float wid = 0.18 + min(s, 9.0) * spread * 0.8;
  /* a searchlight's length, fading out in the air, and gone before it reaches
     us: a full-length beam swinging past the viewer fills the hero with dots */
  float reach = smoothstep(0.6, 0.92, tr / length(ro - LAMP));
  float core = exp(-dist * dist / (wid * wid * 0.18));
  float halo = exp(-dist * dist / (wid * wid * 0.55));
  return (0.4 * halo + 0.65 * core) / (1.0 + s * 0.035) * smoothstep(0.3, 0.7, s) * (1.0 - smoothstep(uLen * 0.5, uLen, s)) * reach;
}

vec4 scn(vec2 cell) {
  ivec2 c = ivec2(clamp(floor(cell), vec2(0.0), uRes - 1.0));
  return texelFetch(uScene, c, 0);
}
float easeOut(float x) { x = clamp(x, 0.0, 1.0); return 1.0 - pow(1.0 - x, 3.0); }

void main() {
  vec2 px = gl_FragCoord.xy;
  float t = uIntroT;
  setCamera(uRo, uTa);
  vec2 lpq = project(LAMP, uRo, uZoom);

  vec2 cellAt = px;

  /* the intro, "develop" (William's pick of five, Dec 2 2026): the tower
     comes up through the dither's own order, like a print in the tray, then
     the lamp lights and the beam starts */
  float toneK = easeOut(t / 1.9);
  float beamK = smoothstep(1.4, 2.2, t);

  vec2 q = toSubject(cellAt);
  vec3 rd = rayAt(q, uZoom);
  vec3 bd = beamDir();
  vec4 sc = scn(cellAt);
  float v = sc.r * toneK;
  float far = (sc.b + sc.a / 255.0) * 64.0;
  if (far > 63.0) far = 1e4;

  float yellow = 0.0;
  if (sc.g > 0.0) {
    /* the lens burns brightest on the side the beam leaves from */
    float a = ((sc.g - 0.02) / 0.98 - 0.5) * 2.0 * PI;
    vec3 rn = vec3(cos(a), 0.0, sin(a));
    float side = pow(clamp(dot(rn, normalize(vec3(bd.x, 0.0, bd.z))), 0.0, 1.0), 1.5);
    yellow = side * 0.95 * max(beamK, toneK);
    v *= 0.6 + 0.4 * (1.0 - side);
  }
  yellow = max(yellow, beamGlow(uRo, rd, bd, far, uSpread) * beamK);
  /* a flare when it turns toward us */
  float face = pow(clamp(dot(bd, normalize(uRo - LAMP)), 0.0, 1.0), 6.0) * beamK;
  float fl = dot(q - lpq, q - lpq);
  yellow = max(yellow, face * exp(-fl * 160.0) * 1.3);
  v = max(v, face * exp(-fl * 400.0));

  vec3 col = mix(INK, PAPER, bit(v, px));
  col = mix(col, YELLOW, bit(yellow, px + vec2(3.0, 5.0)));
  fragColor = vec4(col, 1.0);
}
`;

export const VERTEX = /* glsl */ `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;
