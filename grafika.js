/* Vygenerováno z src/ příkazem node tools/build.mjs, neupravovat ručně. */
window.GFX = (() => { 'use strict'; const THREE = window.THREE;
const $noise = (() => {
// Deterministický Perlinův šum – řeka i krajina jsou při každém letu stejné.
function rng(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
{
  const r = rng(20482), p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; GX[i] = Math.cos(a) * 1.5; GY[i] = Math.sin(a) * 1.5; }
}
/** Gradientní šum, přibližně -1..1. S `per` je dlaždicovatelný. */
function n2(x, y, per = 256) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const X0 = (((x0 % per) + per) % per) & 255, Y0 = (((y0 % per) + per) % per) & 255;
  const X1 = ((X0 + 1) % per) & 255, Y1 = ((Y0 + 1) % per) & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = P[P[X0] + Y0], b = P[P[X1] + Y0], c = P[P[X0] + Y1], d = P[P[X1] + Y1];
  const p = GX[a] * fx + GY[a] * fy, q = GX[b] * (fx - 1) + GY[b] * fy;
  const r = GX[c] * fx + GY[c] * (fy - 1), s = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  return p + (q - p) * u + (r + (s - r) * u - (p + (q - p) * u)) * v;
}
function fbm(x, y, o = 4) {
  let s = 0, a = 0.55;
  for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.4; a *= 0.5; }
  return s;
}
function ridge(x, y, o = 4) {
  let s = 0, a = 0.55, w = 1;
  for (let i = 0; i < o; i++) {
    let n = 1 - Math.abs(n2(x, y)) * 1.35; n *= n; s += a * n * w; w = Math.min(1, n * 1.4);
    x = x * 2.05 + 31.7; y = y * 2.05 + 5.3; a *= 0.5;
  }
  return s;
}
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

return { rng, n2, fbm, ridge, clamp, lerp, ss };
})();

const $shared = (() => {
const { n2 } = $noise;

/** Uniformy sdílené všemi materiály. */
const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 0.3, -1) }, uSunCol: { value: new THREE.Color() },
  uFogCol: { value: new THREE.Color() }, uFogSun: { value: new THREE.Color() }, uFogP: { value: new THREE.Vector2(0.001, 0.01) },
  uNoise: { value: null }, uCheap: { value: 0 }, uLag: { value: new THREE.Vector3() },
};

function noiseTexture(S = 512) {
  const h = new Float32Array(S * S), g = new Float32Array(S * S);
  const oct = (u, v, base, o, off, rid) => {
    let s = 0, a = 0.5, f = base;
    for (let i = 0; i < o; i++) {
      const n = n2(u * f + off, v * f + off, f);
      s += a * (rid ? 1 - Math.abs(n) * 1.5 : n * 0.5 + 0.5); a *= 0.52; f *= 2;
    }
    return s;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    h[y * S + x] = oct(u, v, 6, 6, 0, true) * 0.65 + oct(u, v, 16, 4, 0, false) * 0.35;
    g[y * S + x] = oct(u, v, 4, 6, 0, false);
  }
  const norm = (a) => { let lo = 1e9, hi = -1e9; for (const q of a) { lo = Math.min(lo, q); hi = Math.max(hi, q); } for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo); };
  norm(h); norm(g);
  const D = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, X = (x + 1) % S, Y = (y + 1) % S, W = (x + S - 1) % S, Z = (y + S - 1) % S;
    const dx = (h[y * S + W] - h[y * S + X]) * 7, dy = (h[Z * S + x] - h[Y * S + x]) * 7;
    D[i * 4] = Math.max(0, Math.min(255, dx * 127 + 128)); D[i * 4 + 1] = Math.max(0, Math.min(255, dy * 127 + 128));
    D[i * 4 + 2] = h[i] * 255; D[i * 4 + 3] = g[i] * 255;
  }
  const t = new THREE.DataTexture(D, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
function initShared() { U.uNoise.value = noiseTexture(); }

const FOG_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uFogCol; uniform vec3 uFogSun; uniform vec2 uFogP;
float fogAmount(vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v); float ry=v.y/d; float k=uFogP.y;
  float a=uFogP.x*exp(-max(cameraPosition.y,0.)*k);
  float x=ry*k*d; float t=abs(x)<1e-3?d:d*(1.-exp(-clamp(x,-6.,40.)))/x;
  return clamp(max(1.-exp(-a*t),smoothstep(1350.,2000.,d)),0.,1.);
}
vec3 fogColor3(vec3 rd){ float s=max(dot(rd,uSunDir),0.); return mix(uFogCol,uFogSun,min(1.,pow(s,5.)*.85)); }
vec3 applyFog(vec3 c, vec3 wp){ return mix(c, fogColor3(normalize(wp-cameraPosition)), fogAmount(wp)); }
`;

/**
 * Přidá standardnímu materiálu společnou mlhu a vlastní kusy GLSL.
 * opt: lag (materiál letounu, který se hýbe s kamerou), key, vPars, vMain, fPars, fColor, fRough, fNormal, fEmis, fEnd, noFlip
 */
function patch(mat, opt = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, opt.uniforms || {});
    s.vertexShader = 'varying vec3 vWPos; varying vec3 vWNor;\nuniform float uTime;\n' + (opt.vPars || '') + '\n' + s.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${opt.vMain || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp_=vec4(transformed,1.); vec3 wn_=objectNormal;
        #ifdef USE_INSTANCING
          wp_=instanceMatrix*wp_; wn_=mat3(instanceMatrix)*wn_;
        #endif
        vWPos=(modelMatrix*wp_).xyz; vWNor=normalize(mat3(modelMatrix)*wn_); }`);
    if (opt.lag) s.vertexShader = 'uniform vec3 uLag;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n#ifdef USE_SHADOWMAP\n worldPosition.xyz+=uLag;\n#endif');
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos; varying vec3 vWNor; uniform float uTime; uniform sampler2D uNoise;\n${FOG_GLSL}\n${opt.fPars || ''}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${opt.fEnd || ''}\ngl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWPos);`);
    if (opt.fColor) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${opt.fColor}`);
    if (opt.fRough) f = f.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${opt.fRough}`);
    if (opt.fNormal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${opt.fNormal}`);
    if (opt.fEmis) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${opt.fEmis}`);
    if (opt.noFlip) f = f.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'pp-' + (opt.key || 'base');
  return mat;
}

const ROCK_GLSL = /* glsl */`
uniform float uCheap;
// Triplanární detail; osy se zanedbatelnou vahou se vůbec nečtou.
vec3 triDetail(vec3 p, vec3 dx, vec3 dy, vec3 n, float k, out float h){
  vec3 w=max(abs(n)-.22,0.); w*=w; w/=w.x+w.y+w.z; h=0.; vec3 o=vec3(0.);
  if(w.x>.02){ vec4 a=textureGrad(uNoise,p.zy,dx.zy,dy.zy); h+=a.b*w.x; o+=w.x*vec3(0.,a.y*2.-1.,a.x*2.-1.); }
  if(w.y>.02){ vec4 a=textureGrad(uNoise,p.xz,dx.xz,dy.xz); h+=a.b*w.y; o+=w.y*vec3(a.x*2.-1.,0.,a.y*2.-1.); }
  if(w.z>.02){ vec4 a=textureGrad(uNoise,p.xy,dx.xy,dy.xy); h+=a.b*w.z; o+=w.z*vec3(a.x*2.-1.,a.y*2.-1.,0.); }
  return k*o;
}
`;

return { U, initShared, FOG_GLSL, patch, ROCK_GLSL };
})();

const $biomes = (() => {
const { ss, lerp } = $noise;

const STAGE = 1600;          // krajina se mění po dvou mostech (úsek řeky má 800)

const C = (h) => new THREE.Color(h);
const V = (elev, az) => {           // výška slunce nad obzorem a odchylka od směru letu (stupně)
  // Kaňon je hluboký a úzký: slunce musí stát blízko osy řeky, jinak by dno leželo pořád ve stínu.
  elev = Math.max(elev, 11); az = Math.sign(az) * Math.max(9, Math.abs(az) * 0.36);
  const e = (elev * Math.PI) / 180, a = (az * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

const BASE = [
  {
    name: 'Delta za úsvitu', note: 'Nauč se pít z řeky',
    ground: C('#5d7a2c'), top: C('#8d8a45'), rock: C('#8a7257'), par: [0, 0.15, 0, 1],
    sun: V(8, 17), sunCol: C('#ffb273'), sunI: 5.2, zen: C('#2f6fae'), hor: C('#ffc08a'), fog: C('#d9a58c'), fogSun: C('#ffc27d'),
    fogD: 0.00125, fogK: 0.012, cloud: 0.52, cloudLit: C('#ffd9b8'), cloudDark: C('#8a83a6'), star: 0, aurora: 0, disc: 1,
    deep: C('#0d3a40'), shallow: C('#4f8a72'), env: 0.95, exp: 0.95, tint: C('#fff4ea'), sat: 1.1, ptype: 0, music: 0,
  },
  {
    name: 'Rudý kaňon', note: 'Oblouky dávají bonus za průlet',
    ground: C('#a5754f'), top: C('#c29a6a'), rock: C('#a8694a'), par: [0, 1, 0, 0.6],
    sun: V(34, -52), sunCol: C('#ffe2b8'), sunI: 5.6, zen: C('#1d63b8'), hor: C('#a9d0e6'), fog: C('#b9b1ad'), fogSun: C('#ffdcae'),
    fogD: 0.00075, fogK: 0.006, cloud: 0.36, cloudLit: C('#ffffff'), cloudDark: C('#93a5bd'), star: 0, aurora: 0, disc: 1,
    deep: C('#0c4a4c'), shallow: C('#5aa38a'), env: 0.85, exp: 0.92, tint: C('#fff6ec'), sat: 1.02, ptype: 1, music: 1,
  },
  {
    name: 'Mlžné věže', note: 'Kličkuj mezi skalami',
    ground: C('#2f5a26'), top: C('#4c7a33'), rock: C('#6d6a66'), par: [0, 0.25, 0, 1],
    sun: V(7, -13), sunCol: C('#ff8a5c'), sunI: 4.6, zen: C('#3a3f8f'), hor: C('#ff9a86'), fog: C('#a9749a'), fogSun: C('#ff9f72'),
    fogD: 0.0024, fogK: 0.021, cloud: 0.6, cloudLit: C('#ffb59a'), cloudDark: C('#5d4a80'), star: 0.12, aurora: 0, disc: 1.5,
    deep: C('#0f3540'), shallow: C('#3f7f70'), env: 0.95, exp: 1.0, tint: C('#fff0f4'), sat: 1.14, ptype: 2, music: 2,
  },
  {
    name: 'Fjord polární záře', note: 'Pozor na kry těsně nad hladinou',
    ground: C('#4c5a5e'), top: C('#76858c'), rock: C('#4a5260'), par: [1, 0.2, 0, 1],
    sun: V(21, 24), sunCol: C('#a9c8ff'), sunI: 2.5, zen: C('#050d2a'), hor: C('#1f4a6e'), fog: C('#1c3c5c'), fogSun: C('#6f9ccc'),
    fogD: 0.0007, fogK: 0.007, cloud: 0.3, cloudLit: C('#6f8fc0'), cloudDark: C('#121d3a'), star: 1, aurora: 1, disc: 2.6,
    deep: C('#04202f'), shallow: C('#2b7f8c'), env: 1.25, exp: 1.3, tint: C('#eef6ff'), sat: 1.1, ptype: 3, music: 3,
  },
  {
    name: 'Pramen v ohni', note: 'Poslední přehrada chrání pramen',
    ground: C('#2a2322'), top: C('#3b302c'), rock: C('#332b2b'), par: [0, 0.3, 1, 0.4],
    sun: V(11, 33), sunCol: C('#ff7a45'), sunI: 3.6, zen: C('#2a1a38'), hor: C('#d8562e'), fog: C('#5b3038'), fogSun: C('#ff7a38'),
    fogD: 0.00105, fogK: 0.009, cloud: 0.68, cloudLit: C('#ff8a55'), cloudDark: C('#2b2036'), star: 0, aurora: 0, disc: 1.3,
    deep: C('#1c1a22'), shallow: C('#5a3a34'), env: 1.0, exp: 1.12, tint: C('#fff0e6'), sat: 1.1, ptype: 4, music: 4,
  },
];

// Tři další druhy terénu, světlo si berou z nejbližší příbuzné krajiny
BASE.push(
  { ...BASE[1], ground: C('#c99a58'), top: C('#dcb676'), rock: C('#b98a55'), par: [0, 0.2, 0, 0.5] },   // 5 duny
  { ...BASE[0], ground: C('#4f8a2e'), top: C('#7fa23c'), rock: C('#7a6648'), par: [0, 0.2, 0, 1] },     // 6 terasy
  { ...BASE[3], ground: C('#a9c6d6'), top: C('#c4dae4'), rock: C('#5f9fc0'), par: [1, 0.55, 0, 0.6] },  // 7 ledovec
);

/* Dvacet úrovní od moře k prameni. k = druh terénu, bend/wide = zákruty a šířka řeky, amp = výška krajiny,
   bag = z čeho se skládá provoz na řece, leaf = přebarvení rostlin, flora = rostliny z jiného terénu. */
const L = (k, name, note, bag, o = {}) => ({ ...BASE[k], k, name, note, bag: bag.split(' '), bend: 1, wide: 1, amp: 1, lava: k === 4 ? 1 : 0, storm: 0, tr: 0, flora: k, leaf: null, ...o });
const DAY = { sunCol: C('#fff0d2'), sunI: 5.4, zen: C('#2470c4'), hor: C('#b4dcee'), fog: C('#b4cbd2'), fogSun: C('#ffeccb'), cloudLit: C('#ffffff'), cloudDark: C('#93a8bd'), star: 0, aurora: 0, disc: 1, exp: 0.92 };
const NIGHT = { sunCol: C('#a9c8ff'), sunI: 2.5, zen: C('#060e2c'), hor: C('#1f4668'), fog: C('#1c3a54'), fogSun: C('#6f9ccc'), cloudLit: C('#6f8fc0'), cloudDark: C('#121d3a'), star: 1, aurora: 0, disc: 2.6, env: 1.25, exp: 1.35 };
const DUSK = { sunCol: C('#ff8f66'), sunI: 4.2, zen: C('#2a2a74'), hor: C('#f08a8c'), fog: C('#8f6488'), fogSun: C('#ff9a78'), cloudLit: C('#ffab98'), cloudDark: C('#54457c'), star: 0.45, aurora: 0, disc: 1.5, exp: 1.02 };

const BIOMES = [
  L(0, 'Delta za úsvitu', 'Nauč se pít z řeky', 'boats boats helis barge mines bridge', { bend: 0.75, wide: 1.12 }),
  L(6, 'Rýžové terasy', 'Klidná voda, první minová pole', 'boats helis mines barge bridge boats', { ...DAY, sun: V(38, 40), fogD: 0.0009, fogK: 0.012, cloud: 0.42, deep: C('#125048'), shallow: C('#6fae84'), sat: 1.12, tr: 2, bend: 0.85, wide: 1.05 }),
  L(1, 'Rudý kaňon', 'Oblouky dávají bonus za průlet', 'arch boats helis barge arch mines boats', { wide: 1.05 }),
  L(5, 'Zlaté duny', 'Pozor na protiletadlové věže na břehu', 'boats sam helis barge boats bridge sam', { sun: V(24, -30), sunCol: C('#ffdca0'), hor: C('#f0d6a8'), fog: C('#d6b98e'), fogSun: C('#ffe0a6'), fogD: 0.001, cloud: 0.2, deep: C('#0d5560'), shallow: C('#63b7a4'), tr: 3, wide: 1.2, bend: 0.8 }),
  L(2, 'Mlžné věže', 'Kličkuj mezi skalami', 'rocks helis barge rocks boats arch mines'),
  L(0, 'Noční mokřady', 'Přilétají první stíhačky', 'jets boats helis mines barge boats', { ...NIGHT, sun: V(26, -22), ground: C('#3c5a34'), top: C('#5a6a3c'), fog: C('#1e4048'), hor: C('#2b5a62'), fogK: 0.018, cloud: 0.34, ptype: 2, music: 3, tr: 2, deep: C('#05262c'), shallow: C('#2f7a68'), bend: 1.15 }),
  L(6, 'Podzimní vrchy', 'Čluny s nádržemi jsou tu častější', 'barge boats helis arch barge jets mines', { sun: V(17, -24), sunCol: C('#ffcf90'), sunI: 5.2, zen: C('#3f7fbe'), hor: C('#f2cfa0'), fog: C('#c4a88c'), fogSun: C('#ffd59a'), ground: C('#8a6a26'), top: C('#a8562a'), cloud: 0.46, leaf: { broad: ['#d0661c', '#e0a428'], bush: ['#b8401e', '#d08a2c'], reed: ['#c8a04a', '#d8b868'], palm: ['#c0642a', '#d49a34'] }, flora: 'forest', tr: -2, sat: 1.12 }),
  L(1, 'Bouřkový kaňon', 'Úzká řeka a blesky nad hlavou', 'boats arch jets mines helis sam barge', { sun: V(40, 30), sunCol: C('#b8c8d8'), sunI: 2.6, zen: C('#28323f'), hor: C('#6f7f8c'), fog: C('#5e6b76'), fogSun: C('#8fa0ac'), fogD: 0.0014, fogK: 0.012, cloud: 0.86, cloudLit: C('#8a97a6'), cloudDark: C('#262d3a'), disc: 0.2, storm: 1, deep: C('#122c34'), shallow: C('#4a7068'), exp: 1.15, sat: 0.94, tr: -3, wide: 0.9, bend: 1.15 }),
  L(3, 'Fjord polární záře', 'Pozor na kry těsně nad hladinou', 'bergs boats jets bergs barge arch helis'),
  L(7, 'Ledová brána', 'Mezi ledovými útesy je málo místa', 'bergs helis arch barge jets bergs boats', { ...DAY, sun: V(22, -34), zen: C('#1d68c0'), hor: C('#c4e4f4'), fog: C('#b0cfe0'), fogSun: C('#fff0dc'), fogD: 0.0009, cloud: 0.3, deep: C('#0a4a66'), shallow: C('#62bccc'), exp: 0.8, env: 0.8, ptype: 3, tr: 4, wide: 0.92 }),
  L(5, 'Vyprahlá savana', 'Dlouhé rovinky, hodně lodí', 'boats boats helis sam jets barge mines', { sun: V(13, 26), sunCol: C('#ffb060'), sunI: 5.4, zen: C('#4a78a8'), hor: C('#f8b870'), fog: C('#cf9a68'), fogSun: C('#ffbe70'), fogD: 0.0013, ground: C('#a08038'), top: C('#b89a4c'), rock: C('#9a6a44'), amp: 0.55, wide: 1.25, bend: 0.7, flora: 'savanna', leaf: { broad: ['#7a8a34', '#a89a40'], reed: ['#c8a850', '#dcc070'], bush: ['#94883c', '#b8a04c'] }, music: 0, tr: 5 }),
  L(2, 'Smaragdové věže', 'Skály, miny a málo času', 'rocks mines rocks helis sam barge jets', { ...DAY, sun: V(30, 18), hor: C('#a8e4d8'), fog: C('#94c4b8'), fogSun: C('#f4ffd8'), fogD: 0.0016, fogK: 0.02, ground: C('#2c6a30'), top: C('#5a8f38'), rock: C('#70786c'), cloud: 0.5, deep: C('#06504e'), shallow: C('#4ec0a0'), ptype: 0, tr: 5, bend: 1.15 }),
  L(5, 'Duny za soumraku', 'Letky vrtulníků v protisvětle', 'helis helis sam barge jets boats helis', { ...DUSK, sun: V(5, -10), ground: C('#a8704e'), top: C('#c08860'), zen: C('#26307c'), hor: C('#d8889c'), fog: C('#7a6a98'), fogSun: C('#ffae88'), sunCol: C('#ffa880'), fogD: 0.0012, cloud: 0.4, deep: C('#1c2850'), shallow: C('#8a6a90'), ptype: 1, music: 2, tr: -3, amp: 1.35 }),
  L(1, 'Bílé útesy', 'Průlet pod mosty zvedá proud', 'bridge arch jets mines bridge helis barge', { ...DAY, sun: V(44, 46), ground: C('#8f9a5c'), top: C('#b4b07c'), rock: C('#fbf4e4'), par: [0, 0.2, 0, 0.6], hor: C('#bfe4ee'), fogD: 0.0007, cloud: 0.44, deep: C('#06607a'), shallow: C('#6fd0c4'), exp: 0.82, ptype: 0, tr: 5, bend: 1.2 }),
  L(6, 'Zimní terasy', 'Námraza, kry a stíhačky', 'jets bergs helis mines boats barge sam', { sun: V(9, 20), sunCol: C('#ffbfa0'), sunI: 4.4, zen: C('#4a78b8'), hor: C('#ffc8c0'), fog: C('#b8a8bc'), fogSun: C('#ffcbb4'), fogD: 0.0014, fogK: 0.014, ground: C('#7a8478'), top: C('#98a098'), rock: C('#6a6460'), par: [0.9, 0.2, 0, 1], flora: 3, cloud: 0.55, cloudLit: C('#ffe0d8'), cloudDark: C('#8a88ac'), deep: C('#123c50'), shallow: C('#5a98a0'), exp: 0.86, env: 0.85, ptype: 3, music: 3, tr: 3 }),
  L(3, 'Půlnoční slunce', 'Fjord, kde slunce nezapadá', 'bergs jets sam helis bergs barge arch mines', { ...DUSK, sun: V(4, 14), sunI: 4.8, sunCol: C('#ffa060'), zen: C('#3560a0'), hor: C('#ffb470'), fog: C('#a88890'), fogSun: C('#ffb06a'), star: 0, fogD: 0.0009, cloud: 0.44, deep: C('#0a2c48'), shallow: C('#5a90a0'), ptype: 3, exp: 0.9, tr: -4, bend: 1.2 }),
  L(2, 'Popelové věže', 'Vzduch je plný žhavého popela', 'rocks jets rocks sam mines helis barge', { sun: V(16, -18), sunCol: C('#ff9a6a'), sunI: 3.2, zen: C('#3a3438'), hor: C('#a07060'), fog: C('#6e5a58'), fogSun: C('#e08a60'), fogD: 0.0022, fogK: 0.016, ground: C('#4a4442'), top: C('#5e5650'), rock: C('#544e4c'), flora: 4, cloud: 0.74, cloudLit: C('#c09a88'), cloudDark: C('#3a3238'), deep: C('#1c2426'), shallow: C('#5a5a50'), exp: 1.12, sat: 0.96, ptype: 4, music: 4, tr: 2, wide: 0.95, bend: 1.2 }),
  L(7, 'Modrý ledovec', 'Noc, záře a ledové hradby', 'bergs jets helis arch sam bergs barge', { ...NIGHT, sun: V(24, 28), aurora: 1.2, zen: C('#0a0a30'), hor: C('#2c4a80'), fog: C('#263e66'), fogD: 0.0009, cloud: 0.22, rock: C('#4a90c8'), deep: C('#04203a'), shallow: C('#2f80a8'), tr: -2, wide: 0.9, bend: 1.2 }),
  L(1, 'Obsidiánová soutěska', 'Nejužší místo celé řeky', 'arch jets mines helis arch sam barge boats', { ...NIGHT, sun: V(20, 22), sunCol: C('#ffc0a0'), sunI: 3.6, zen: C('#1c1838'), hor: C('#7a4048'), fog: C('#4c3444'), fogSun: C('#d8785a'), cloudLit: C('#8a4a40'), cloudDark: C('#1a1420'), fogD: 0.0011, ground: C('#3a3338'), top: C('#4a4042'), rock: C('#4a4656'), par: [0, 0.5, 0.75, 0.4], flora: 4, lava: 0.7, cloud: 0.4, deep: C('#14141c'), shallow: C('#4a3436'), ptype: 4, music: 4, tr: -2, wide: 0.86, bend: 1.25 }),
  L(4, 'Pramen v ohni', 'Poslední přehrada chrání pramen', 'jets helis rocks sam barge arch jets mines boats', { bend: 1.1 }),
];
// Cíle musí být vidět stejně daleko jako v původní hře, proto má mlha strop.
for (const b of BIOMES) { b.fogD = Math.min(b.fogD, 0.0013); b.fogK = Math.min(b.fogK, 0.012); b.env *= 1.3; if (b.exp > 1.05) b.exp *= 1.2; b.par = [b.par[0], Math.max(0.35, b.par[1]), b.par[2], b.par[3]]; }
const N = BIOMES.length;
const biomeIndex = (s) => ((s % N) + N) % N;

const levelAt = (d) => BIOMES[biomeIndex(Math.max(0, Math.floor(d / STAGE)))];
/** Obtížnost 0 až 1 podle pořadí úrovně. */
const hard = (s) => Math.min(1, s / (N - 1));

/** Prolnutí krajiny ve vzdálenosti d: indexy dvou krajin a váha té druhé. */
function blendAt(d, a = -250, b = 650) {
  const k = Math.round(d / STAGE);
  if (k > 0) {
    const t = ss(a, b, d - k * STAGE);
    if (d - k * STAGE < b) return { i: biomeIndex(k - 1), j: biomeIndex(k), t };
  }
  const i = biomeIndex(Math.max(0, Math.floor(d / STAGE)));
  return { i, j: i, t: 0 };
}

const NUM = ['fogD', 'fogK', 'cloud', 'star', 'aurora', 'disc', 'env', 'exp', 'sat', 'sunI', 'lava', 'storm'];
const COL = ['sunCol', 'zen', 'hor', 'fog', 'fogSun', 'cloudLit', 'cloudDark', 'deep', 'shallow', 'tint'];
const look = { sun: new THREE.Vector3(), i: 0, j: 0, t: 0 };
NUM.forEach((k) => (look[k] = 0)); COL.forEach((k) => (look[k] = new THREE.Color()));
/** Aktuální osvětlení a atmosféra. */
function updateLook(d) {
  const { i, j, t } = blendAt(d + 150, -200, 750), A = BIOMES[i], B = BIOMES[j];
  look.i = i; look.j = j; look.t = t;
  for (const k of NUM) look[k] = lerp(A[k], B[k], t);
  for (const k of COL) look[k].copy(A[k]).lerp(B[k], t);
  look.sun.copy(A.sun).lerp(B.sun, t).normalize();
  if (i !== j) { const dip = 1 - 0.75 * Math.sin(Math.PI * t); look.sunI *= dip; look.disc *= dip; }
  return look;
}

return { STAGE, BIOMES, N, biomeIndex, levelAt, hard, blendAt, look, updateLook };
})();

const $sky = (() => {
const { U, FOG_GLSL } = $shared;
const { look } = $biomes;

const SU = {
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uDark: { value: new THREE.Color() },
  uCloud: { value: 0.4 }, uStar: { value: 0 }, uAur: { value: 0 }, uDisc: { value: 1 }, uOff: { value: 0 },
};
// PART 0 = celá obloha (odraz, prostředí), 1 = hladký základ do poloviční textury, 2 = složení základu s ostrým sluncem a hvězdami
const FRAG = /* glsl */`
varying vec3 vDir; uniform float uTime; uniform sampler2D uNoise;
uniform vec3 uZen,uHor,uLit,uDark; uniform float uCloud,uStar,uAur,uDisc,uOff; uniform float uSimple; uniform sampler2D uBase; uniform vec2 uRes;
${FOG_GLSL}
#if PART==0
float cl(vec2 p){ return texture2D(uNoise,p).a*.55+texture2D(uNoise,p*2.7+.31).a*.27+.09; }
#else
float cl(vec2 p){ return texture2D(uNoise,p).a*.55+texture2D(uNoise,p*2.7+.31).a*.27+texture2D(uNoise,p*7.1-.17).b*.18; }
#endif
float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 rd=normalize(vDir); float y=max(rd.y,0.);
  float s=max(dot(rd,uSunDir),0.);
  float haze=exp(-y*13.)*.94;
#if PART==2
  vec4 B=texture2D(uBase,gl_FragCoord.xy/uRes); vec3 col=vec3(0.); float occ=1.-B.a/.8;
#else
  vec3 col=mix(uHor,uZen,1.-exp(-y*3.4));
  col=mix(col,uFogSun,.45*pow(s,4.)*exp(-y*2.2));
  float occ=1.;
#endif
  if(uSimple<.5){
#if PART==2
    if(uStar>.01&&rd.y>.02){
      vec3 q=rd*170.; vec3 id=floor(q); float h=hash(id);
      float st=smoothstep(.46,.0,length(fract(q)-.5))*step(.985,h);
      col+=uStar*st*(1.2+1.8*fract(h*913.))*(.7+.3*sin(uTime*3.+h*900.))*mix(vec3(.7,.85,1.),vec3(1.,.85,.7),fract(h*77.))*smoothstep(.02,.25,rd.y)*occ;
    }
#endif
#if PART<2
    if(uStar>.01){
      float mw=texture2D(uNoise,rd.xy*.6+rd.z*.3).a; float band=exp(-pow(dot(rd,normalize(vec3(.75,.35,.45)))*3.2,2.));
      col+=uStar*band*mw*mw*vec3(.10,.12,.22);
    }
    if(uAur>.01 && rd.y>.03){
      vec3 au=vec3(0.); float dn=fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5);
      for(int i=0;i<26;i++){
        float fi=(float(i)+dn)/26.; float hh=.55+fi*.62; vec2 q=rd.xz/(rd.y+.10)*hh;
        float n=texture2D(uNoise,q*vec2(.052,.020)+vec2(uTime*.0014,uTime*.0008)).a;
        float n1=texture2D(uNoise,q*vec2(.34,.09)+uTime*.004).a;
        float c=pow(max(0.,1.-abs(n-.5)*8.),2.)*(.2+1.5*n1*n1);
        au+=mix(vec3(.10,1.,.52),vec3(.55,.18,1.),smoothstep(.12,.85,fi))*c*exp(-fi*2.4)*smoothstep(0.,.08,fi);
      }
      col+=uAur*au*.34*smoothstep(.03,.22,rd.y);
    }
#endif
    vec3 sunL=vec3(0.);
#if PART!=1
    float d1=1.-dot(rd,uSunDir); float R=.00028*uDisc*uDisc;
    float disc=1.-smoothstep(R*.88,R,d1);
    vec3 face=vec3(1.); if(uStar>.5){ vec3 r=normalize(cross(uSunDir,vec3(0.,1.,0.))); vec3 u=cross(r,uSunDir); vec2 m=vec2(dot(rd,r),dot(rd,u))*4.; face=vec3(.35+.85*texture2D(uNoise,m+.3).a); }
    sunL=uSunCol*face*disc*mix(9.,1.1,uStar);
    sunL+=uSunCol*(pow(s,900.)*.55+pow(s,90.)*.10)*min(uDisc,1.)*(1.-uStar*.6);
#endif
#if PART<2
    if(rd.y>.005){
      vec2 p=rd.xz/(rd.y+.16)*.105+vec2(uTime*.0009,-uOff);
      float d=cl(p); float lo=.74-uCloud*.52; float dens=smoothstep(lo,lo+.22,d)*smoothstep(.01,.16,rd.y);
      vec2 toS=normalize(uSunDir.xz+1e-4)*.012; float d2=cl(p+toS), d3=cl(p+toS*2.6);
      float lit=clamp(.55+(d-d2)*3.2+(d-d3)*1.8,0.,1.); lit*=1.-.35*dens;
      vec3 cc=mix(uDark,uLit,lit); cc+=uSunCol*pow(s,7.)*(1.-dens)*.55*(1.-uStar*.7);
      cc=mix(cc,col,.18);
      col=mix(col,cc,dens*.94); occ=1.-dens;
    }
#endif
    col+=sunL*(.12+.88*occ);
  }
#if PART==2
  gl_FragColor=vec4(B.rgb+col*(1.-haze),B.a);
#else
  col=mix(col,fogColor3(rd),haze);
  gl_FragColor=vec4(col,(1.-occ)*.8);
#endif
}`;
const VERT = 'varying vec3 vDir; void main(){ vDir=(modelMatrix*vec4(position,0.)).xyz; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(vDir,1.); gl_Position=p.xyww; }';

function makeSky(renderer, scene) {
  const half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), res = new THREE.Vector2(1, 1), ball = new THREE.SphereGeometry(10, 48, 32);
  const mat = (simple, part) => new THREE.ShaderMaterial({ defines: { PART: part }, uniforms: { ...U, ...SU, uSimple: { value: simple }, uBase: { value: part === 2 ? half.texture : null }, uRes: { value: res } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, blending: THREE.NoBlending });
  const mk = (simple, part = 0) => { const m = new THREE.Mesh(ball, mat(simple, part)); m.frustumCulled = false; return m; };
  const dome = mk(0, 2), sharp = dome.material, whole = mat(0, 0), baseScene = new THREE.Scene(); baseScene.add(mk(0, 1)); dome.renderOrder = 50; scene.add(dome);   // až po neprůhledné krajině, šetří výkon
  // Prostředí pro odlesky a rozptýlené světlo
  const envScene = new THREE.Scene(); envScene.add(mk(1));
  const under = new THREE.Mesh(new THREE.CircleGeometry(8, 24).rotateX(-Math.PI / 2).translate(0, -1.4, 0), new THREE.MeshBasicMaterial({ color: 0x223322 }));
  envScene.add(under);
  const pm = new THREE.PMREMGenerator(renderer);
  let rt = null, last = -1e9, key = '';
  return {
    dome,
    setSize(w, h) { half.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); },
    /** Hladká část oblohy (mraky, polární záře) do poloviční textury. */
    prepass(camera, w, h) { res.set(w, h); const t = renderer.getRenderTarget(); renderer.setRenderTarget(half); renderer.render(baseScene, camera); renderer.setRenderTarget(t); },
    /** Zrcadlový průchod má jinou kameru, potřebuje celou oblohu najednou. */
    mirror(on) { dome.material = on ? whole : sharp; },
    update(d, t, force) {
      SU.uZen.value.copy(look.zen); SU.uHor.value.copy(look.hor); SU.uLit.value.copy(look.cloudLit); SU.uDark.value.copy(look.cloudDark);
      SU.uCloud.value = look.cloud; SU.uStar.value = look.star; SU.uAur.value = look.aurora; SU.uDisc.value = look.disc; SU.uOff.value = d * 0.000012;
      const k = look.i + '|' + look.j + '|' + Math.round(look.t * 40);
      if (force || (k !== key && t - last > 0.7)) {
        key = k; last = t;
        under.material.color.copy(look.fog).lerp(look.deep, 0.5).multiplyScalar(0.55);
        const n = pm.fromScene(envScene, 0.02, 0.1, 50, { size: 128 });
        scene.environment = n.texture; if (rt) rt.dispose(); rt = n;
      }
      scene.environmentIntensity = look.env;
    },
  };
}

return { makeSky };
})();

const $water = (() => {
const { U, FOG_GLSL } = $shared;
const { look } = $biomes;

const WU = { uRefl: { value: null }, uTM: { value: new THREE.Matrix4() }, uReflJ: { value: null }, uTJ: { value: new THREE.Matrix4() }, uJet: { value: 0 }, uDeep: { value: new THREE.Color() }, uShal: { value: new THREE.Color() }, uNight: { value: 0 }, uLava: { value: 0 } };
const waterMat = new THREE.ShaderMaterial({
  uniforms: { ...U, ...WU }, transparent: true, depthWrite: true,
  vertexShader: /* glsl */`
    attribute float aDepth; varying float vD; varying vec3 vW; varying vec4 vR,vJ; uniform mat4 uTM,uTJ;
    void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vD=aDepth; vR=uTM*w; vJ=uTJ*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: /* glsl */`
    varying float vD; varying vec3 vW; varying vec4 vR,vJ; uniform float uTime,uJet; uniform sampler2D uNoise,uRefl,uReflJ; uniform vec3 uDeep,uShal; uniform float uNight,uLava;
    ${FOG_GLSL}
    vec2 N(vec2 p){ return texture2D(uNoise,p).xy*2.-1.; }
    void main(){
      vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec2 p=vW.xz; float t=uTime;
      vec2 n=N(p*.0065+vec2(0.,t*.010))*.55+N(p*.021+vec2(t*.013,t*.034))*.55+N(p*.071+vec2(-t*.03,t*.062))*.45+N(p*.21+vec2(t*.05,t*.09))*.30;
      float calm=1./(1.+dist*.0022);
      n*=mix(.35,1.,calm);
      vec3 nor=normalize(vec3(n.x*.17,1.,n.y*.17));
      float c=max(dot(nor,V),0.); float F=.025+.975*pow(1.-c,5.); F=min(F,.93);
      vec2 uv=vR.xy/vR.w; vec2 rip=n*vec2(.022,.05)*mix(.5,1.,calm); uv+=rip;
      vec4 R=texture2D(uRefl,clamp(uv,.002,.998));
      vec4 R2=texture2D(uRefl,clamp(uv+vec2(0.,.012),.002,.998));
      vec3 refl=min(mix(R.rgb,R2.rgb,.4),vec3(14.));
      float open=1.-clamp(R.a,0.,1.);
      if(uJet>.01){ vec4 J=texture2D(uReflJ,clamp(vJ.xy/vJ.w+rip,.002,.998)); float k=clamp(J.a,0.,1.)*uJet; refl=mix(refl,min(J.rgb,vec3(14.)),k); open*=1.-k; }
      float dep=max(vD,0.);
      vec3 amb=mix(uFogCol,uSunCol*.10,.3)+.12;
      vec3 body=mix(uShal,uDeep,1.-exp(-dep*.55))*amb*1.5;
      float cr=texture2D(uNoise,p*.013+n*.03).a; body*=.75+.5*cr;
      // prosvícené hřebeny vlnek proti slunci
      body+=uShal*uSunCol*.05*pow(max(dot(-V,uSunDir),0.),3.)*(n.y*.5+.5);
      vec3 H=normalize(V+uSunDir); vec3 ng=normalize(vec3(n.x*.32,1.,n.y*.32));
      float sp=pow(max(dot(ng,H),0.),420.)*5.+pow(max(dot(ng,H),0.),60.)*.10;
      vec3 col=mix(body,refl,F)+uSunCol*sp*open*(1.-uNight*.4);
      // pěna u břehu
      float fn=texture2D(uNoise,p*.055+vec2(t*.012,t*.03)).b*.6+texture2D(uNoise,p*.19-vec2(t*.02,-t*.05)).b*.4;
      float wave=.5+.5*sin(dep*3.4+t*1.7+fn*6.);
      float foam=smoothstep(.62,.95,fn+(1.-smoothstep(0.,1.5,dep))*.55*(.6+.4*wave)-.12);
      foam=max(foam,(1.-smoothstep(.0,.35,dep))*.55);
      vec3 fcol=(uFogCol*.55+uSunCol*.16+.04)*(.7+.5*fn);
      col=mix(col,fcol,foam*.75);
      if(uLava>.01){ float l=texture2D(uNoise,p*.008+vec2(0.,t*.008)).b; float g=smoothstep(.80,.97,l+n.x*.08); col+=vec3(3.,.55,.08)*g*uLava*(.6+.4*sin(t*2.+l*30.)); }
      float a=clamp(smoothstep(0.,1.1,dep)*.75+F+foam,0.,1.);
      a=mix(a,1.,smoothstep(250.,600.,dist));
      gl_FragColor=vec4(applyFog(col,vW),a);
    }`,
});

const A = new THREE.Vector3(), F = new THREE.Vector3(), UP = new THREE.Vector3(), PL = new THREE.Plane(), CP = new THREE.Vector4(), Q4 = new THREE.Vector4(), M = new THREE.Matrix4();
const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: false });
/**
 * Zrcadlový průchod: vykreslí scénu převrácenou pod hladinu.
 * Krajina stačí každý druhý snímek: voda ji čte podle polohy ve světě, takže obraz neuskakuje.
 * Letoun se hýbe s kamerou, proto má vlastní malou texturu (vrstva 1) překreslovanou v každém snímku.
 */
class Reflection {
  constructor() { this.rt = target(); this.jet = target(); this.cam = new THREE.PerspectiveCamera(); this.jcam = this.cam.clone(); this.jcam.layers.set(1); WU.uRefl.value = this.rt.texture; WU.uReflJ.value = this.jet.texture; this.on = true; }
  setSize(w, h) { this.rt.setSize(Math.max(16, w | 0), Math.max(16, h | 0)); this.jet.setSize(Math.max(16, (w * 0.6) | 0), Math.max(16, (h * 0.6) | 0)); }
  aim(camera) {
    const c = this.cam, e = camera.matrixWorld;
    A.setFromMatrixPosition(e); F.set(0, 0, -1).transformDirection(e); UP.set(0, 1, 0).transformDirection(e); A.y *= -1; F.y *= -1; UP.y *= -1;
    c.position.copy(A); c.up.copy(UP); c.lookAt(A.add(F));
    c.near = camera.near; c.far = camera.far; c.projectionMatrix.copy(camera.projectionMatrix); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // šikmá ořezová rovina, aby se neodráželo dno
    PL.normal.set(0, 1, 0); PL.constant = -0.05; PL.applyMatrix4(c.matrixWorldInverse); const m = c.projectionMatrix, q = Q4; CP.set(PL.normal.x, PL.normal.y, PL.normal.z, PL.constant);
    q.x = (Math.sign(CP.x) + m.elements[8]) / m.elements[0]; q.y = (Math.sign(CP.y) + m.elements[9]) / m.elements[5]; q.z = -1; q.w = (1 + m.elements[10]) / m.elements[14];
    CP.multiplyScalar(2 / CP.dot(q));
    m.elements[2] = CP.x; m.elements[6] = CP.y; m.elements[10] = CP.z + 1; m.elements[14] = CP.w;
    c.projectionMatrixInverse.copy(m).invert();
  }
  render(renderer, scene, camera, world, jet, hide) {
    WU.uDeep.value.copy(look.deep); WU.uShal.value.copy(look.shallow); WU.uNight.value = look.star; WU.uLava.value = look.lava;
    this.aim(camera); renderer.shadowMap.needsUpdate = false; U.uCheap.value = 1;
    if (jet > 0) {
      const j = this.jcam, c = this.cam; j.position.copy(c.position); j.quaternion.copy(c.quaternion); j.updateMatrixWorld(); j.projectionMatrix.copy(c.projectionMatrix); j.projectionMatrixInverse.copy(c.projectionMatrixInverse);
      WU.uTJ.value.copy(M); renderer.setClearAlpha(0); renderer.setRenderTarget(this.jet); renderer.clear(); renderer.render(scene, j); renderer.setClearAlpha(1);
    }
    WU.uJet.value = jet;
    if (world) {
      WU.uTM.value.copy(M); for (const o of hide) o.visible = false;
      renderer.setRenderTarget(this.rt); renderer.clear(); if (this.on) renderer.render(scene, this.cam); for (const o of hide) o.visible = true;
    }
    renderer.setRenderTarget(null); U.uCheap.value = 0;
  }
}

return { waterMat, Reflection };
})();

const $post = (() => {
const { look } = $biomes;
const { U } = $shared;

const VS = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

class Post {
  constructor(renderer) {
    this.r = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.mips = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.ray = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.down = mat(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ return min(texture2D(t,vUv+o*px).rgb,vec3(40.)); }
      float k(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))); }
      void main(){
        vec3 a=s(vec2(-1.,-1.)),b=s(vec2(1.,-1.)),c=s(vec2(-1.,1.)),d=s(vec2(1.,1.)),e=s(vec2(0.)),f=s(vec2(-2.,0.)),g=s(vec2(2.,0.)),h=s(vec2(0.,-2.)),i=s(vec2(0.,2.));
        vec3 o;
        if(first>.5){ float A=k(a),B=k(b),C=k(c),D=k(d),E=k(e); o=(a*A+b*B+c*C+d*D+e*E)/(A+B+C+D+E); float l=max(o.r,max(o.g,o.b)); o*=smoothstep(.75,2.2,l); }
        else o=(a+b+c+d)*.17+e*.12+(f+g+h+i)*.05;
        gl_FragColor=vec4(o,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mat(/* glsl */`uniform sampler2D t; uniform vec2 px; uniform float k;
      void main(){ vec3 o=texture2D(t,vUv).rgb*4.; vec2 q=px*1.2;
        o+=(texture2D(t,vUv+vec2(q.x,0.)).rgb+texture2D(t,vUv-vec2(q.x,0.)).rgb+texture2D(t,vUv+vec2(0.,q.y)).rgb+texture2D(t,vUv-vec2(0.,q.y)).rgb)*2.;
        o+=texture2D(t,vUv+q).rgb+texture2D(t,vUv-q).rgb+texture2D(t,vUv+vec2(q.x,-q.y)).rgb+texture2D(t,vUv+vec2(-q.x,q.y)).rgb;
        gl_FragColor=vec4(o/16.*k,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
    this.up.blending = THREE.CustomBlending; this.up.blendSrc = this.up.blendDst = THREE.OneFactor; this.up.transparent = true;
    this.rays = mat(/* glsl */`uniform sampler2D t; uniform vec2 sun; uniform float stepK, first, asp;
      void main(){ vec2 dl=(sun-vUv)*stepK/12.; vec2 p=vUv; vec3 o=vec3(0.); float w=1.,W=0.;
        for(int i=0;i<12;i++){ vec4 c=texture2D(t,p); vec3 q=c.rgb;
          if(first>.5){ float r=length((p-sun)*vec2(asp,1.)); q=min(q,vec3(3.))*(1.-clamp(c.a,0.,1.))*exp(-r*r*7.); }
          o+=q*w; W+=w; p+=dl; w*=.96; }
        gl_FragColor=vec4(o/W,1.); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, stepK: { value: 1 }, first: { value: 1 }, asp: { value: 1 } });
    this.fin = mat(/* glsl */`uniform sampler2D t,b,g; uniform float exp_,sat,time,boost,hurt,ray,fade,asp,wet,sharp,soft; uniform vec2 px; uniform vec3 tint,rayCol; uniform sampler2D uNoise;
      vec3 aces(vec3 v){ mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777); mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        v=A*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(B*v,0.,1.); }
      // stlačený jas, aby slunce a ohně nerozbily hledání hran
      vec3 S(vec2 p){ vec3 q=min(texture2D(t,p).rgb,vec3(60.)); return q/(1.+max(q.r,max(q.g,q.b))); }
      float Y(vec3 q){ return dot(q,vec3(.3,.59,.11)); }
      // vyhlazení hran (i listí), v klidných plochách naopak doostření podle toho, o kolik je scéna zmenšená
      vec3 clean(vec2 p){
        vec3 m=S(p),a=S(p-px),b_=S(p+vec2(px.x,-px.y)),c=S(p+vec2(-px.x,px.y)),d=S(p+px); float M=Y(m),A=Y(a),B=Y(b_),C=Y(c),D=Y(d);
        float lo=min(M,min(min(A,B),min(C,D))),hi=max(M,max(max(A,B),max(C,D))); vec3 o;
        if(hi-lo<max(.018,hi*.11)) o=m;
        else { vec2 v=vec2((C+D)-(A+B),(A+C)-(B+D)); float r=max((A+B+C+D)*.03,.004); v=clamp(v/(min(abs(v.x),abs(v.y))+r),-6.,6.)*px;
          vec3 e=.5*(S(p-v*.1667)+S(p+v*.1667)),f=e*.5+.25*(S(p-v*.5)+S(p+v*.5)); float L=Y(f); o=L<lo||L>hi?e:f; }
        o=clamp(o+(o*4.-a-b_-c-d)*sharp,min(o,min(min(a,b_),min(c,d))),max(o,max(max(a,b_),max(c,d))));
        return o/max(1.-max(o.r,max(o.g,o.b)),.012); }
      void main(){ vec2 uv=vUv; vec2 c=uv-.5; float r2=dot(c*vec2(min(asp,1.6)/1.3,1.),c*vec2(min(asp,1.6)/1.3,1.));
        if(wet>.01){ // kapky vody na objektivu
          vec2 q=vec2(uv.x*asp,uv.y)*1.1; vec4 n=texture2D(uNoise,q*vec2(1.,.6)+vec2(0.,time*.10),2.); float m=smoothstep(.66,.84,n.b)*wet*smoothstep(.07,.24,r2); uv+=(n.xy*2.-1.)*.035*m; }
        vec3 col; float ca=.0012+boost*.004; float bl=boost*.05*smoothstep(.03,.30,r2);
        if(bl>.001){ col=vec3(0.); vec3 W=vec3(0.); for(int i=0;i<9;i++){ float f=float(i)/8.; vec3 w=vec3(1.25-.5*f,1.,.75+.5*f); col+=texture2D(t,.5+(uv-.5)*(1.-bl*f)).rgb*w; W+=w; } col/=W; }
        else if(soft>.5) col=clean(uv);
        else col=vec3(texture2D(t,.5+(uv-.5)*(1.+ca*r2*3.)).r,texture2D(t,uv).g,texture2D(t,.5+(uv-.5)*(1.-ca*r2*3.)).b);
        col+=texture2D(b,uv).rgb*.16;
        col+=texture2D(g,uv).rgb*ray*rayCol;
        col*=exp_*tint; col*=1.-smoothstep(.08,.62,r2)*.55;
        col=aces(col*1.05);
        col=pow(col,vec3(1./2.2));
        float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(vec3(l),col,sat); col=mix(col,col*col*(3.-2.*col),.28);
        col=mix(col,vec3(.75,.06,.03),hurt*smoothstep(.02,.42,r2)*.75);
        float gr=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453); col+=(gr-.5)*.022;
        gl_FragColor=vec4(col*fade,1.); }`, {
      t: { value: null }, b: { value: null }, g: { value: null }, exp_: { value: 1 }, sat: { value: 1 }, time: { value: 0 }, boost: { value: 0 }, hurt: { value: 0 }, ray: { value: 0 }, fade: { value: 1 }, asp: { value: 1 }, wet: { value: 0 }, sharp: { value: 0 }, soft: { value: 1 }, px: { value: new THREE.Vector2() },
      tint: { value: new THREE.Color(1, 1, 1) }, rayCol: { value: new THREE.Color() }, uNoise: U.uNoise });
    this.v = new THREE.Vector3();
  }
  setSamples(n) { if (this.rt.samples !== n) { this.rt.dispose(); this.rt.samples = n; } }
  setSize(w, h) {
    this.W = w; this.H = h; this.setScale(this.scale || 1);
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.ray.forEach((m) => m.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)));
  }
  /** Rozlišení scény; plátno, záře i nabídky zůstávají v plném. */
  setScale(k) { this.scale = k; this.w = Math.max(2, Math.round(this.W * k)); this.h = Math.max(2, Math.round(this.H * k)); this.rt.setSize(this.w, this.h); }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera, fx) {
    const r = this.r; r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    const ac = r.autoClear; r.autoClear = false;
    const D = this.down.uniforms, UP = this.up.uniforms;
    let src = this.rt.texture, w = this.w, h = this.h;
    this.mips.forEach((m, i) => { D.t.value = src; D.px.value.set(1 / w, 1 / h); D.first.value = i ? 0 : 1; this.pass(this.down, m); src = m.texture; w = m.width; h = m.height; });
    for (let i = this.mips.length - 1; i > 0; i--) { UP.t.value = this.mips[i].texture; UP.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); UP.k.value = 0.95; this.pass(this.up, this.mips[i - 1]); }
    // sluneční paprsky
    const v = this.v.copy(look.sun).multiplyScalar(1000).add(camera.position).project(camera), f = this.fin.uniforms;
    let k = v.z < 1 ? Math.max(0, 1 - Math.max(0, Math.hypot(v.x, v.y) - 0.9) / 0.7) : 0;
    k *= 1 - look.star * 0.65;
    if (k > 0.01) {
      const R = this.rays.uniforms; R.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); R.asp.value = this.w / this.h;
      R.t.value = this.rt.texture; R.first.value = 1; R.stepK.value = 0.75; this.pass(this.rays, this.ray[0]);
      R.t.value = this.ray[0].texture; R.first.value = 0; R.stepK.value = 0.12; this.pass(this.rays, this.ray[1]);
    }
    f.t.value = this.rt.texture; f.b.value = this.mips[0].texture; f.g.value = this.ray[1].texture; f.ray.value = k * 0.5; f.rayCol.value.copy(look.sunCol);
    f.exp_.value = look.exp; f.sat.value = look.sat; f.tint.value.copy(look.tint); f.asp.value = this.w / this.h;
    f.time.value = U.uTime.value % 100; f.boost.value = fx.boost; f.hurt.value = fx.hurt; f.fade.value = fx.fade; f.wet.value = fx.wet; f.sharp.value = 0.06 + 0.3 * (1 - this.scale); f.soft.value = this.rt.samples > 2 && this.scale > 0.99 ? 0 : 1; f.px.value.set(1 / this.w, 1 / this.h);
    this.pass(this.fin, null); r.autoClear = ac;
  }
}

return { Post };
})();

const $nature = (() => {
const { rng, n2 } = $noise;
const { patch } = $shared;

/* Atlas listí kreslený za běhu: listy | jehličí / palmový list | rákos + plná kůra */
function atlas() {
  const S = 1024, h = S / 2, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = rng(77);
  const leaf = (x, y, a, l, w, v) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${v},${v},${v * 0.92 | 0})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.5, -w, l, 0); g.quadraticCurveTo(l * 0.5, w, 0, 0); g.fill(); g.restore(); };
  for (let i = 0; i < 620; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 190, k = i / 620; leaf(256 + Math.cos(a) * q, 256 + Math.sin(a) * q, a + (r() - 0.5) * 2.2, 26 + r() * 30, 7 + r() * 7, 95 + k * 120 + r() * 40); }
  g.save(); g.beginPath(); g.rect(h, 0, h, h); g.clip();
  for (let b = 0; b < 26; b++) { const y = 20 + b * 18, len = (1 - b / 30) * 215; for (const s of [-1, 1]) for (let t = 0; t < 1; t += 0.035) { const X = h + 256 + s * t * len, Y = 512 - y - 20 + t * 46; for (let q = 0; q < 3; q++) leaf(X, Y, (s < 0 ? Math.PI : 0) + (r() - 0.5) * 2.1, 26 + r() * 14, 2.6, 90 + t * 110 + r() * 50); } }
  g.restore();
  for (let i = 0; i < 74; i++) { const t = i / 74, y = h + 505 - t * 490, l = 205 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.13)), 0.7); for (const s of [-1, 1]) leaf(256, y, s < 0 ? Math.PI + 0.62 : -0.62, l * (0.88 + r() * 0.2), 8, 120 + r() * 100); }
  g.fillStyle = 'rgb(190,185,150)'; g.fillRect(253, h + 10, 6, 498);
  for (let i = 0; i < 95; i++) { const x = h + 90 + r() * 400, l = 230 + r() * 250; g.strokeStyle = `rgb(${120 + r() * 120 | 0},${130 + r() * 110 | 0},${90 + r() * 70 | 0})`; g.lineWidth = 3 + r() * 5; g.beginPath(); g.moveTo(x, 1022); const X = x + (r() - 0.5) * 130; g.quadraticCurveTo(x, 1022 - l * 0.6, Math.max(h + 72, X), 1022 - l); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(h, h, 60, h);
  const im = g.getImageData(0, 0, S, S), D = new Uint8Array(im.data.buffer);
  for (let i = 0; i < D.length; i += 4) if (D[i + 3] < 8) { D[i] = D[i + 1] = 150; D[i + 2] = 135; }
  const t = new THREE.DataTexture(D, S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
// řádek 0 textury = horní okraj plátna, v tedy roste směrem dolů
const UV = { leaf: [0, 0, 0.5, 0.5], pine: [0.5, 0, 1, 0.5], palm: [0, 0.5, 0.5, 1], reed: [0.565, 0.5, 1, 1], bark: [0.51, 0.6, 0.54, 0.9] };

const leafMaterial = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, alphaTest: 0.42 }), {
  key: 'leaf', noFlip: true,
  vMain: `{ vec3 o_=vec3(0.);
    #ifdef USE_INSTANCING
      o_=instanceMatrix[3].xyz;
    #endif
    float w_=max(position.y,0.); transformed.xz+=vec2(sin(uTime*1.6+o_.x*.11+w_*.35),cos(uTime*1.25+o_.z*.13+w_*.3))*.012*w_*sqrt(w_); }`,
  fEnd: 'gl_FragColor.rgb+=diffuseColor.rgb*uSunCol*.16*pow(max(dot(normalize(vWPos-cameraPosition),uSunDir),0.),3.);',
});
function initNature() { leafMaterial.map = atlas(); leafMaterial.needsUpdate = true; }

class B {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  quad(a, b, c, d, uv, nor, col) { // a,b dole, c,d nahoře (d nad a)
    const [u0, v0, u1, v1] = uv, P = [a, b, c, a, c, d], T = [[u0, v1], [u1, v1], [u1, v0], [u0, v1], [u1, v0], [u0, v0]];
    P.forEach((q, i) => { this.p.push(q.x, q.y, q.z); const n = typeof nor === 'function' ? nor(q) : nor; this.n.push(n.x, n.y, n.z); this.u.push(...T[i]); const k = typeof col === 'function' ? col(q) : col; this.c.push(...k); });
  }
  trunk(pts, r0, r1, col, seg = 6) {
    for (let i = 1; i < pts.length; i++) for (let k = 0; k < seg; k++) {
      const R = (t) => r0 + (r1 - r0) * t, A = (k / seg) * 6.283, C = ((k + 1) / seg) * 6.283, a = pts[i - 1], b = pts[i], ra = R((i - 1) / (pts.length - 1)), rb = R(i / (pts.length - 1));
      const f = (p, q, r) => new THREE.Vector3(p.x + Math.cos(q) * r, p.y, p.z + Math.sin(q) * r);
      this.quad(f(a, C, ra), f(a, A, ra), f(b, A, rb), f(b, C, rb), UV.bark, new THREE.Vector3(Math.cos(A), 0.1, Math.sin(A)), col);
    }
  }
  geo() { const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(this.p, 3)); g.setAttribute('normal', new F(this.n, 3)); g.setAttribute('uv', new F(this.u, 2)); g.setAttribute('color', new F(this.c, 3)); return g; }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z), cache = {};
function blob(b, r, cx, cy, cz, rx, ry, n, size, base = 0) {
  const cen = V(cx, cy, cz);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, z = r() * 1.7 - 0.7, q = Math.sqrt(Math.max(0, 1 - z * z)), k = 0.62 + r() * 0.38, p = V(cx + Math.cos(a) * q * rx * k, cy + z * ry * k, cz + Math.sin(a) * q * rx * k);
    const s = size * (0.75 + r() * 0.5), R = V(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), T = V(r() - 0.5, r() * 0.8, r() - 0.5).normalize(), X = R.multiplyScalar(s), Y = T.cross(X).normalize().multiplyScalar(s);
    const nor = (v) => v.clone().sub(cen).normalize().add(V(0, 0.35, 0)).normalize(), col = (v) => { const h = 0.42 + 0.62 * Math.min(1, Math.max(0, (v.y - cy + ry) / (2 * ry))) + base; return [h, h, h * 0.92]; };
    b.quad(p.clone().sub(X).sub(Y), p.clone().add(X).sub(Y), p.clone().add(X).add(Y), p.clone().sub(X).add(Y), UV.leaf, nor, col);
  }
}
/** `far` = podoba do dálky: méně a větších listů, stejný obrys. */
function treeGeometry(kind, far = false) {
  const key = kind + (far ? '-' : ''); if (cache[key]) return cache[key]; const few = (n) => (far ? Math.ceil(n * 0.42) : n), big = far ? 1.4 : 1, seg = far ? 3 : 5;
  const b = new B(), r = rng(kind.length * 991 + kind.charCodeAt(0));
  const bark = [0.42, 0.33, 0.26];
  if (kind === 'broad') { b.trunk([V(0, -1, 0), V(0.2, 3, 0.1), V(0, 7, 0)], 0.55, 0.25, bark, seg); blob(b, r, 0, 8.6, 0, 3.9, 3.1, few(24), 1.9 * big); blob(b, r, 2.4, 6.6, 1.1, 2.4, 1.9, few(9), 1.6 * big); blob(b, r, -2.1, 7, -1.5, 2.5, 2, few(9), 1.6 * big); }
  else if (kind === 'bush') blob(b, r, 0, 1.1, 0, 2, 1.5, few(13), 1.25 * big);
  else if (kind === 'reed') for (let i = 0; i < (far ? 2 : 4); i++) { const a = r() * 3.14, X = V(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7), o = V((r() - 0.5) * 2.4, 0, (r() - 0.5) * 2.4), U = V(0, 2.6 + r(), 0), k = 0.8 + r() * 0.4; b.quad(o.clone().sub(X), o.clone().add(X), o.clone().add(X).add(U), o.clone().sub(X).add(U), UV.reed, V(0, 1, 0), (v) => { const h = k * (0.35 + 0.25 * Math.max(0, v.y)); return [h, h, h * 0.8]; }); }
  else if (kind === 'palm') {
    const T = V(1.6, 9, 0.5); b.trunk([V(0, -1, 0), V(0.25, 3, 0.1), V(0.8, 6, 0.25), T], 0.42, 0.24, [0.55, 0.45, 0.34], seg); const NF = far ? 8 : 13;
    for (let i = 0; i < NF; i++) {
      const a = (i / NF) * 6.283 + r() * 0.4, D = V(Math.cos(a), 0, Math.sin(a)), S = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(far ? 1.5 : 1.15), up = 0.35 + r() * 0.75; let p = T.clone(), an = up; const N = 4, L = 1.35 + r() * 0.3, [u0, v0, u1, v1] = UV.palm;
      for (let k = 0; k < N; k++) { const q = p.clone().add(D.clone().multiplyScalar(Math.cos(an) * L)).add(V(0, Math.sin(an) * L, 0)); const h = 0.62 + 0.12 * k; b.quad(p.clone().sub(S), p.clone().add(S), q.clone().add(S), q.clone().sub(S), [u0, v1 - ((k + 1) / N) * (v1 - v0), u1, v1 - (k / N) * (v1 - v0)], V(D.x * 0.4, 0.9, D.z * 0.4), [h, h, h * 0.85]); p = q; an -= 0.52; }
    }
  } else if (kind === 'dead') {
    b.trunk([V(0, -1, 0), V(0.3, 2.5, 0), V(0, 5.5, 0.4), V(0.5, 8, 0.2)], 0.42, 0.06, bark, 5);
    for (let i = 0; i < 6; i++) { const y = 2.6 + i * 0.8, a = r() * 6.28, l = 2.6 - i * 0.28; b.trunk([V(0.1, y, 0.1), V(Math.cos(a) * l * 0.6, y + l * 0.35, Math.sin(a) * l * 0.6), V(Math.cos(a) * l, y + l * 0.95, Math.sin(a) * l)], 0.14, 0.03, bark, 4); }
  } else { // jehličnany
    const snow = kind === 'snowpine', HH = 13; b.trunk([V(0, -1, 0), V(0, HH * 0.8, 0)], 0.38, 0.08, bark, seg);
    const LV = far ? 5 : 8;
    for (let l = 0; l < LV; l++) {
      const t = l / LV, y = 1.5 + t * (HH - 2.2), R = 3.5 * (1 - t) + 0.55, k = far ? 4 : 6 - (l >> 2), o = r() * 6;
      for (let i = 0; i < k; i++) {
        const a = o + (i / k) * 6.283, D = V(Math.cos(a), 0, Math.sin(a)), S = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(R * (far ? 0.95 : 0.62)), p = V(0, y + 0.7, 0), q = D.clone().multiplyScalar(R).add(V(0, y - R * 0.36, 0));
        const col = (v) => { const e = Math.hypot(v.x, v.z) / R, h = 0.38 + 0.5 * e, w = snow ? 0.55 * e + 0.35 * t : 0; return [h + w, h + w * 1.08, h * 0.9 + w * 1.2]; };
        b.quad(p.clone().sub(S), p.clone().add(S), q.clone().add(S), q.clone().sub(S), UV.pine, V(D.x * 0.75, 0.66, D.z * 0.75), col);
      }
    }
    b.quad(V(-0.7, HH - 2, 0), V(0.7, HH - 2, 0), V(0.7, HH + 0.6, 0), V(-0.7, HH + 0.6, 0), UV.pine, V(0, 1, 0), [0.8, 0.85, 0.85]);
    b.quad(V(0, HH - 2, -0.7), V(0, HH - 2, 0.7), V(0, HH + 0.6, 0.7), V(0, HH + 0.6, -0.7), UV.pine, V(0, 1, 0), [0.8, 0.85, 0.85]);
  }
  return (cache[key] = b.geo());
}

/** Zdeformuje geometrii šumem podél normál. */
function displace(g, amp, f, seed = 0) {
  const p = g.attributes.position, n = g.attributes.normal, v = V(), q = V();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); q.fromBufferAttribute(n, i); const k = (n2(v.x * f + seed, v.y * f + v.z * f * 0.7) + 0.5 * n2(v.z * f * 2 + seed, v.y * f * 1.3 - v.x * f)) * amp; p.setXYZ(i, v.x + q.x * k, v.y + q.y * k * 0.5, v.z + q.z * k); }
  g.computeVertexNormals(); return g;
}
let rg; function rockGeometry() {
  if (rg) return rg; // ikosaedr se sdílenými vrcholy
  const s = new THREE.SphereGeometry(1, 10, 8); displace(s, 0.42, 1.3, 3); return (rg = s);
}

return { leafMaterial, initNature, treeGeometry, displace, rockGeometry };
})();

const $world = (() => {
const { n2, ridge, ss, lerp, rng } = $noise;
const { BIOMES, blendAt } = $biomes;
const { patch, ROCK_GLSL, U, FOG_GLSL } = $shared;
const { waterMat } = $water;
const { treeGeometry, leafMaterial, rockGeometry } = $nature;

/* Tvar řeky a skal určuje hra (riverAt, terrainH, terrainBase). Tady se jen kreslí, aby seděl se srážkami. */
let G = null;
const bindTerrain = (g) => { G = g; };
const river = (d) => { const q = G.riverAt(-d); return { c: q.c, w: q.w, iw: q.iw }; };

/* ---------- materiály ---------- */
const TERR_F = /* glsl */`
  vec3 p_=vWPos; vec3 gN=normalize(vWNor); float h1,h2,h3;
  vec3 dx_=dFdx(p_), dy_=dFdy(p_); float cd_=length(p_-cameraPosition); vec3 d1=triDetail(p_*.011,dx_*.011,dy_*.011,gN,.55,h1); vec3 d2=triDetail(p_*.047,dx_*.047,dy_*.047,gN,.75,h2); vec3 d3=vec3(0.); h3=.5; if(uCheap<.5&&cd_<520.){ d3=triDetail(p_*.23,dx_*.23,dy_*.23,gN,.7,h3); float k_=1.-smoothstep(300.,520.,cd_); d3*=k_; h3=mix(.5,h3,k_); }
  vec3 tN=normalize(gN+d1+d2+d3*exp(-cd_*.004));
  float big=texture2D(uNoise,p_.xz*.0031).a;
  float rockM=1.-smoothstep(.60,.80,gN.y+(h2-.5)*.30+(h1-.5)*.18);
  vec3 grd=mix(vG,vT,smoothstep(.35,.68,big+(h3-.5)*.25)); grd*=.62+.62*h3+.18*h2;
  vec3 rk=vR*(.38+.72*h2+.62*h3*h3);
  float band=texture2D(uNoise,vec2(p_.y*.021+big*.12,.37)).b, band2=texture2D(uNoise,vec2(p_.y*.083+big*.2,.71)).b;
  rk=mix(rk,rk*mix(vec3(.62,.50,.50),vec3(1.55,1.38,1.2),smoothstep(.25,.75,band*.7+band2*.4)),vP.y);
  rk*=mix(1.,.55+.45*smoothstep(.15,.5,h2),.8);
  vec3 alb=mix(grd,rk,rockM); float tRough=mix(.96,.86,rockM);
  float sn=vP.x*smoothstep(.50,.72,tN.y+(h2-.5)*.25)*smoothstep(1.5,9.,p_.y+h2*5.); alb=mix(alb,vec3(.80,.87,.97)*(.85+.2*h3),sn); tRough=mix(tRough,.55,sn);
  float wet=1.-smoothstep(.1,2.6,p_.y+h2*1.2); alb*=mix(1.,.42,wet); tRough=mix(tRough,.35,wet*.8);
  float cav=clamp(h1*.45+h2*.75,0.,1.); alb*=.55+.6*cav;
  float lv=texture2D(uNoise,p_.xz*.0052+.13).b; float lv2=texture2D(uNoise,p_.xz*.031).b; float cr_=texture2D(uNoise,p_.xz*.055+vec2(uTime*.004)).b;
  float lava=0.,crust=0.,edge=0.; if(vP.z>.01){ lava=vP.z*smoothstep(.83,.93,lv+lv2*.10-.02)*smoothstep(.55,.85,gN.y)*smoothstep(.6,2.,p_.y);
  crust=smoothstep(.35,.75,cr_);
  edge=vP.z*smoothstep(.72,.9,lv+lv2*.10-.02)*smoothstep(.5,.85,gN.y); }
  alb=mix(alb,vec3(.02),lava);
  diffuseColor.rgb=alb;`;
const terrainMat = patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
  key: 'terrain',
  vPars: 'attribute vec3 aG,aR,aT; attribute vec4 aP; varying vec3 vG,vR,vT; varying vec4 vP;', vMain: 'vG=aG;vR=aR;vT=aT;vP=aP;',
  fPars: 'varying vec3 vG,vR,vT; varying vec4 vP;\n' + ROCK_GLSL,
  fColor: TERR_F, fRough: 'roughnessFactor=tRough;', fNormal: 'normal=normalize(mat3(viewMatrix)*tN);',
  fEmis: 'totalEmissiveRadiance+=lava*mix(vec3(5.,1.1,.12),vec3(.5,.05,.01),crust)*(.8+.2*sin(uTime*1.7+p_.x*.05))+edge*vec3(.30,.045,.008);',
});
const rockMats = {};
/** Skála pro volně stojící objekty (oblouky, věže, balvany). */
function rockMat(b) {
  return (rockMats[b] ||= patch(new THREE.MeshStandardMaterial({ color: BIOMES[b].rock, roughness: 0.9 }), {
    key: 'rock', uniforms: { uRP: { value: new THREE.Vector4(...BIOMES[b].par) }, uMoss: { value: BIOMES[b].ground.clone().multiplyScalar([1, 4, 5, 7].includes(BIOMES[b].k) ? 0 : 1) } },
    fPars: 'uniform vec4 uRP; uniform vec3 uMoss;\n' + ROCK_GLSL,
    fColor: /* glsl */`vec3 p_=vWPos,gN=normalize(vWNor); float h1,h2; vec3 dx_=dFdx(p_), dy_=dFdy(p_); vec3 d1=triDetail(p_*.033,dx_*.033,dy_*.033,gN,.8,h1), d2=triDetail(p_*.16,dx_*.16,dy_*.16,gN,.6,h2); vec3 tN=normalize(gN+d1+d2);
      vec3 alb=diffuseColor.rgb*(.4+.7*h1+.45*h2); float bd=texture2D(uNoise,vec2(p_.y*.03,.37)).b; alb*=mix(vec3(1.),mix(vec3(.62,.5,.5),vec3(1.5,1.35,1.2),smoothstep(.3,.7,bd)),uRP.y);
      if(uMoss.g>0.) alb=mix(alb,uMoss*(.5+.9*h2),smoothstep(.45,.75,tN.y+h1*.2)*(1.-uRP.x));
      alb=mix(alb,vec3(.8,.87,.97),uRP.x*smoothstep(.35,.65,tN.y+(h1-.5)*.4)); alb*=mix(.4,1.,smoothstep(.2,3.,p_.y)); diffuseColor.rgb=alb;`,
    fRough: 'roughnessFactor=mix(.45,.9,smoothstep(.2,3.,p_.y));', fNormal: 'normal=normalize(mat3(viewMatrix)*tN);',
  }));
}
const fallMat = new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: `varying vec2 vU; varying vec3 vW; uniform float uTime; uniform sampler2D uNoise; ${FOG_GLSL}
    void main(){ float n=texture2D(uNoise,vec2(vU.x*.35,vU.y*.012-uTime*.30)).b*.6+texture2D(uNoise,vec2(vU.x*.9+.3,vU.y*.03-uTime*.55)).b*.5;
      float e=smoothstep(0.,.25,vU.x)*smoothstep(1.,.75,vU.x); float a=e*smoothstep(.28,.75,n); vec3 c=(uFogCol*.65+uSunCol*.22+.06)*(.65+.7*n); gl_FragColor=vec4(applyFog(c,vW),a*.92); }`,
});

/* ---------- bloky krajiny ---------- */
const CH = 160;
const ROWS = 54, AHEAD = 12;
const BANK = [0.7, 1.4, 2.1, 2.8, 3.6, 4.5, 5.5, 6.6, 8, 10, 13, 16.5, 20, 25, 31, 38, 46, 56, 68, 82, 100, 125, 160, 210, 280, 380, 520, 720, 1000];
/** Vzdálenosti sloupců sítě od osy řeky: hrany ostrova i břehu leží přesně na sloupcích. */
function half({ w, iw }) {
  const r = Math.min(iw, Math.min(6, Math.max(1.2, iw * 0.7))), a = [0, (iw - r) * 0.5];
  for (const k of [1, 0.8, 0.6, 0.4, 0.2, 0]) a.push(iw - r * k);
  a.push(iw + 1.2, iw + 3.5, (iw + w) / 2, w - 3.5, w - 1.2, w); for (const b of BANK) a.push(w + b); return a;
}
const HN = 14 + BANK.length, NC = HN * 2 - 1;
const INDEX = (() => { const q = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < NC - 1; c++) { const a = r * NC + c, b = a + 1, e = a + NC, f = e + 1; if ((r + c) & 1) q.push(a, b, e, b, f, e); else q.push(a, b, f, a, f, e); } return q; })();
const ZC = new THREE.Color();
/** Výška pro oko: u řeky přesně jako ve hře, za hranou kaňonu navíc hory a zasypané tunely. */
function look(x, d, u, q) {
  const o = u - q.w; let h = G.terrainH(x, -d);
  if (o > 30) h = lerp(h, G.terrainBase(x, -d), ss(30, 50, o));
  if (o > 120) h += ridge(x / 280, d / 280, 4) * 150 * ss(120, 600, o);
  return h;
}
/** Hloubka pro barvu vody a pěnu: mělčí u břehu i u ostrova. */
const depth = (u, q, h) => { if (u > q.w || (q.iw > 0.3 && u < q.iw)) return -Math.max(h, -0.3) * 0.5; const e = Math.min(q.w - u, q.iw > 0.3 ? u - q.iw : 99); return Math.min(7, 0.3 + e * 0.34); };

// [druh, počet na blok, dosah od hrany, měřítko, max. sklon, min. výška]
const FLORA = [
  [['palm', 60, 70, 0.8, 0.8, 26], ['broad', 70, 110, 0.75, 0.8, 26], ['reed', 150, 0, 0.62, 9, -1], ['bush', 90, 50, 0.7, 1.3, 1.5]],
  [['bush', 120, 80, 0.6, 1.1, 1.5], ['pine', 34, 110, 0.6, 0.8, 26], ['reed', 50, 0, 0.5, 9, -1]],
  [['broad', 130, 110, 0.9, 1.2, 26], ['palm', 40, 60, 0.9, 0.9, 26], ['bush', 130, 60, 0.8, 1.6, 1.5], ['reed', 90, 0, 0.6, 9, -1]],
  [['snowpine', 190, 110, 0.75, 1.1, 26]],
  [['dead', 60, 90, 0.8, 0.9, 26]],
  [['palm', 26, 50, 0.8, 0.8, 26], ['reed', 90, 0, 0.6, 9, -1], ['bush', 50, 80, 0.5, 1, 1.5]],
  [['broad', 80, 110, 0.75, 0.8, 26], ['palm', 30, 60, 0.8, 0.8, 26], ['bush', 130, 70, 0.6, 1.3, 1.5], ['reed', 130, 0, 0.6, 9, -1]],
  [['snowpine', 40, 110, 0.6, 0.8, 26]],
];
Object.assign(FLORA, { forest: [['broad', 170, 110, 0.85, 1.1, 26], ['bush', 130, 70, 0.65, 1.4, 1.5], ['reed', 80, 0, 0.6, 9, -1]], savanna: [['broad', 40, 110, 0.8, 0.8, 26], ['bush', 90, 80, 0.6, 1.1, 1.5], ['reed', 140, 0, 0.6, 9, -1]] });
const TINT = { palm: ['#7f9a3e', '#a8b050'], broad: ['#4d7a2c', '#8a9a3c'], reed: ['#8a9a45', '#c0b060'], bush: ['#5d7a34', '#9a9148'], pine: ['#3f5a30', '#5d6a38'], snowpine: ['#51706a', '#7f9a98'], dead: ['#2a2220', '#4a3a34'] };

class World {
  constructor(scene) { this.scene = scene; this.chunks = new Map(); this.veg = 1; this.falls = []; this.treeLayer = []; this.water = []; this.job = null; this.open = []; }
  reset() { for (const c of this.chunks.values()) this.drop(c); this.chunks.clear(); this.job = null; }
  /** Vykácí výhled na tank: od řeky až za něj, aby byl vidět stejně dobře jako v původní hře. */
  clearing(x, z) { const c = river(-z).c; this.open.push({ x, z, c, s: Math.sign(x - c) }); if (this.open.length > 12) this.open.shift(); for (const o of this.treeLayer) this.fell(o, o.parent.position.z); }
  fell(im, gz) {
    const m = new THREE.Matrix4(), a = m.elements; let hit = false;
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); const x = a[12], z = a[14] + gz; if (this.open.some((q) => Math.abs(z - q.z) < 11 && (x - q.c) * q.s > 0 && (x - q.x) * q.s < 7)) { m.makeScale(0, 0, 0); a[12] = x; a[13] = -50; a[14] = z - gz; im.setMatrixAt(i, m); hit = true; } }
    if (hit) im.instanceMatrix.needsUpdate = true;
  }
  drop(c) {
    this.scene.remove(c.group);
    c.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); });
    this.falls = this.falls.filter((f) => f.ci !== c.ci); this.treeLayer = this.treeLayer.filter((m) => m.parent !== c.group); this.water = this.water.filter((m) => m.parent !== c.group);
  }
  /** Doplní chybějící bloky; `ms` = kolik času na to smí jít v tomto snímku (Infinity = hotovo hned). */
  update(d, ms = 1.5) {
    const i0 = Math.floor((d - 90) / CH), end = performance.now() + ms;
    for (const [k, c] of this.chunks) if (k < i0 || k > i0 + AHEAD + 2) { this.drop(c); this.chunks.delete(k); }
    for (let i = i0; i <= i0 + AHEAD; i++) {
      if (this.chunks.has(i)) continue; if (!this.job || this.job.ci !== i) this.job = { ci: i, run: this.build(i) };
      for (;;) { const q = this.job.run.next(); if (q.done) { this.chunks.set(i, q.value); this.job = null; break; } if (i > i0 + 6 && performance.now() > end) return; }
      if (performance.now() > end) return;
    }
  }
  /** Generátor jednoho bloku: průběžně se vzdává řízení, aby stavba nezdržela snímek. */
  *build(ci) {
    const g = new THREE.Group(), d0 = ci * CH, st = CH / ROWS, W = NC, R = ROWS + 3;
    const hs = new Float32Array(R * W), xs = new Float32Array(R * W), ds = new Float32Array(R * W);
    for (let r = 0; r < R; r++) {
      const d = d0 + (r - 1) * st, q = river(d), a = half(q);
      for (let k = 0; k < W; k++) { const s = k - HN + 1, u = a[Math.abs(s)], x = q.c + Math.sign(s) * u, h = look(x, d, u, q), i = r * W + k; xs[i] = x; hs[i] = h; ds[i] = depth(u, q, h); }
      if (r % 3 === 2) yield;
    }
    const n = (ROWS + 1) * W, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), aG = new Float32Array(n * 3), aR = new Float32Array(n * 3), aT = new Float32Array(n * 3), aP = new Float32Array(n * 4), dep = new Float32Array(n);
    let v = 0;
    for (let r = 0; r <= ROWS; r++) {
      const d = d0 + r * st, b = blendAt(d), A = BIOMES[b.i], B = BIOMES[b.j], par = A.par.map((q, i) => lerp(q, B.par[i], b.t));
      const cg = A.ground.clone().lerp(B.ground, b.t), cr = A.rock.clone().lerp(B.rock, b.t), ct = A.top.clone().lerp(B.top, b.t);
      for (let k = 0; k < W; k++, v++) {
        const q = (r + 1) * W + k, l = k ? q - 1 : q, m = k < W - 1 ? q + 1 : q, ax = xs[m] - xs[l];
        pos[v * 3] = xs[q]; pos[v * 3 + 1] = hs[q]; pos[v * 3 + 2] = -(d - d0);
        const gx = ax > 0.01 ? (hs[m] - hs[l]) / ax : 0, gd = (hs[q + W] - hs[q - W] - gx * (xs[q + W] - xs[q - W])) / (2 * st), il = 1 / Math.hypot(gx, 1, gd);
        nor[v * 3] = -gx * il; nor[v * 3 + 1] = il; nor[v * 3 + 2] = gd * il;
        cg.toArray(aG, v * 3); cr.toArray(aR, v * 3); ct.toArray(aT, v * 3); aP.set(par, v * 4); dep[v] = ds[q];
      }
      if (r % 10 === 9) yield;
    }
    const f = (a, s) => new THREE.BufferAttribute(a, s);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', f(pos, 3)); tg.setAttribute('normal', f(nor, 3)); tg.setAttribute('aG', f(aG, 3)); tg.setAttribute('aR', f(aR, 3)); tg.setAttribute('aT', f(aT, 3)); tg.setAttribute('aP', f(aP, 4)); tg.setIndex(INDEX);
    const tm = new THREE.Mesh(tg, terrainMat); tm.castShadow = tm.receiveShadow = true; g.add(tm);
    const wi = []; for (let i = 0; i < INDEX.length; i += 3) if (Math.min(pos[INDEX[i] * 3 + 1], pos[INDEX[i + 1] * 3 + 1], pos[INDEX[i + 2] * 3 + 1]) < 0.4) wi.push(INDEX[i], INDEX[i + 1], INDEX[i + 2]);
    const wp = pos.slice(); for (let i = 1; i < wp.length; i += 3) wp[i] = 0;
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', f(wp, 3)); wg.setAttribute('aDepth', f(dep, 1)); wg.setIndex(wi);
    const wm = new THREE.Mesh(wg, waterMat); wm.renderOrder = 60; wm.name = 'water'; g.add(wm);
    g.position.z = -d0; yield;
    yield* this.flora(g, ci, d0); this.waterfall(g, ci, d0); yield;
    this.scene.add(g); for (const o of g.children) if (o.userData.kind) { this.treeLayer.push(o); this.fell(o, -d0); } this.water.push(wm);
    return { ci, group: g };
  }
  *flora(g, ci, d0) {
    const r = rng(ci * 7919 + 13), b = blendAt(d0 + CH / 2), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), A = new THREE.Color(), B = new THREE.Color();
    const H = (x, d) => G.terrainH(x, -d), kinds = new Map();
    for (const [bi, w] of [[b.i, 1 - b.t], [b.j, b.t]]) if (w > 0.02) for (const f of FLORA[BIOMES[bi].flora]) { const k = kinds.get(f[0]), c = f[1] * w * this.veg; if (!k || k.c < c) kinds.set(f[0], { f, c }); }
    for (const [kind, { f, c }] of kinds) {
      const max = Math.ceil(c), im = new THREE.InstancedMesh(treeGeometry(kind), leafMaterial, max), reed = kind === 'reed'; let n = 0;
      const tn = BIOMES[b.t > 0.5 ? b.j : b.i].leaf?.[kind] || TINT[kind]; A.set(tn[0]); B.set(tn[1]);
      for (let t = 0; t < max * 3 && n < max; t++) {
        const d = d0 + r() * CH, side = r() < 0.5 ? -1 : 1, R = river(d), isle = R.iw > 4 && r() < 0.3;
        const x = R.c + side * (isle ? (reed ? R.iw - 0.7 - r() * 0.5 : r() * (R.iw - 1)) : R.w + (reed ? 0.7 + r() * 0.5 : 2 + Math.pow(r(), 1.8) * f[2]));
        if (!reed && !isle && n2(x / 40 + 40, d / 40) < -0.18) continue;
        // stromy rostou jen nad dostupem letadla, aby nevypadaly jako překážka, do které se nedá narazit
        let h = H(x, d); if (h < f[5] || (!reed && h < 30 && G.tunnelNear(-d, 2))) continue; if (reed) h = Math.min(h, 0.1);
        const sl = reed ? 0 : Math.hypot(H(x + 1.5, d) - h, H(x, d + 1.5) - h) / 1.5; if (sl > f[4]) continue;
        const k = f[3] * (0.7 + r() * 0.75); p.set(x, h - 0.2 - sl * 0.6, -(d - d0)); q.setFromEuler(e.set((r() - 0.5) * 0.14, r() * 6.28, (r() - 0.5) * 0.14)); s.set(k, k * (0.85 + r() * 0.35), k);
        im.setMatrixAt(n, m.compose(p, q, s)); im.setColorAt(n, ZC.copy(A).lerp(B, r()).multiplyScalar(0.8 + r() * 0.4)); if (++n % 24 === 0) yield;
      }
      im.count = n; if (!n) { im.dispose(); continue; }
      im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.userData.kind = kind; g.add(im);
    }
    yield; // kameny těsně u paty stěn, do proudu nezasahují
    const bi = b.t > 0.5 ? b.j : b.i, cnt = [16, 34, 20, 30, 36, 14, 20, 24][BIOMES[bi].k], im = new THREE.InstancedMesh(rockGeometry(), rockMat(bi), cnt);
    for (let i = 0; i < cnt; i++) {
      const d = d0 + r() * CH, R = river(d), k = 0.5 + r() * r() * 1.3, x = R.c + (r() < 0.5 ? -1 : 1) * (R.w + 0.6 + r() * 1.2);
      im.setMatrixAt(i, m.compose(p.set(x, 0.1 - k * 0.2, -(d - d0)), q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6)), s.set(k * (0.8 + r() * 0.6), k * (0.6 + r() * 0.5), k)));
    }
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
  }
  waterfall(g, ci, d0) {
    const r = rng(ci * 104729 + 5), b = blendAt(d0 + 80), bi = b.t > 0.5 ? b.j : b.i, ch = [0.16, 0.16, 0.45, 0.4, 0, 0, 0.3, 0.3][BIOMES[bi].k];
    for (const side of [-1, 1]) {
      if (r() > ch) continue;
      const d = d0 + 30 + r() * 100, z = -d, R = river(d), pts = []; let top = -1;
      if (G.tunnelNear(z, 24)) continue;
      for (let o = 0.8; o < 14; o += 0.8) { const h = G.terrainH(R.c + side * (R.w + o), z); top = Math.max(top, h); pts.push([R.w + o, top]); }
      if (top < 30) continue;
      while (pts.length > 3 && pts[1][1] < 1) pts.shift(); pts[0][1] = -0.5;
      while (pts.length > 3 && pts[pts.length - 1][1] - pts[pts.length - 2][1] < 0.6) pts.pop();
      const wd = 6 + r() * 5, N = pts.length, pos = [], uv = [], ix = []; let L = 0;
      pts.forEach(([u, h], i) => {
        if (i) L += Math.hypot(u - pts[i - 1][0], h - pts[i - 1][1]);
        for (let k = 0; k < 2; k++) { const q = (k - 0.5) * wd * (1.3 - 0.45 * (i / N)), e = river(d + q), sh = e.c + side * e.w - (R.c + side * R.w); pos.push(R.c + side * (u - 0.9) + sh, h + 0.7, -(d - d0) - q); uv.push(k, -L * 1.6); }
        if (i) { const a = i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a); }
      });
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(ix);
      const fm = new THREE.Mesh(fg, fallMat); fm.renderOrder = 61; g.add(fm);
      this.falls.push({ ci, d, x: R.c + side * (R.w - 0.5), w: wd, side });
    }
  }
}

return { bindTerrain, terrainMat, rockMat, fallMat, CH, World };
})();

const $models = (() => {
const { patch, U, FOG_GLSL } = $shared;
const { displace } = $nature;
const { rng } = $noise;

/* Jeden materiál pro všechny stroje: barva, svit, kov a drsnost jsou uložené ve vrcholech. */
const machine = (key, lag) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
  key, lag, vPars: 'attribute vec3 aM; varying vec3 vM; varying vec3 vLP;', vMain: 'vM=aM; vLP=position;', fPars: 'varying vec3 vM; varying vec3 vLP;',
  fColor: `vec2 pl=abs(fract(vLP.xz*vec2(.55,.42)+.5)-.5); float ln=smoothstep(.012,.03,min(pl.x,pl.y)); float pn=texture2D(uNoise,vLP.xz*.09+vLP.y*.05).a;
    float hard=step(.05,vM.y)*(1.-step(.001,vM.x)); diffuseColor.rgb*=mix(1.,(.62+.38*ln)*(.80+.36*pn),hard);`,
  fRough: 'metalnessFactor=vM.y; roughnessFactor=clamp(vM.z+(pn-.5)*.25*hard,.04,1.);', // obrysové světlo: cíle musí být poznat i v noci proti tmavé skále
  fEmis: 'totalEmissiveRadiance+=vColor.rgb*vM.x+vColor.rgb*.07+(uFogCol*.9+.05)*pow(1.-clamp(abs(dot(normalize(vWNor),normalize(cameraPosition-vWPos))),0.,1.),2.5)*(1.-step(.001,vM.x));',
});
const modelMat = machine('model', false); const jetMat = machine('jet', true);
const glassMat = patch(new THREE.MeshStandardMaterial({ color: '#0a1420', roughness: 0.04, metalness: 0.9, envMapIntensity: 2 }), { key: 'glass', lag: true });

const M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), CC = new THREE.Color();
/** Sloučí díly do jedné geometrie. Díl: [geometrie, {c,g,m,r,p,ro,s}] */
function assemble(parts) {
  const P = [], N = [], C = [], M = [];
  for (let [g, o = {}] of parts) {
    g = g.index ? g.toNonIndexed() : g.clone();
    const s = o.s === undefined ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
    g.applyMatrix4(M4.compose(new THREE.Vector3(...(o.p || [0, 0, 0])), QQ.setFromEuler(EE.set(...(o.ro || [0, 0, 0]))), new THREE.Vector3(...s)));
    if (o.mx) g.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
    const p = g.attributes.position, n = g.attributes.normal; CC.set(o.c || '#888');
    const flip = !!o.mx;
    for (let i = 0; i < p.count; i += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { P.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); N.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k)); C.push(CC.r, CC.g, CC.b); M.push(o.g || 0, o.m ?? 0.35, o.r ?? 0.5); }
  }
  const G = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
  G.setAttribute('position', new F(P, 3)); G.setAttribute('normal', new F(N, 3)); G.setAttribute('color', new F(C, 3)); G.setAttribute('aM', new F(M, 3)); G.computeBoundingSphere(); return G;
}
/** Potáhne řadu stejně dlouhých prstenců bodů povrchem. */
function loft(rings, flat = false) {
  const n = rings[0].length, p = [], ix = [];
  rings.forEach((r) => r.forEach((v) => p.push(...v)));
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n), c = a + n, d = b + n; ix.push(a, b, d, a, d, c); }
  for (const [i, f] of [[0, 1], [rings.length - 1, 0]]) { const s = p.length / 3; rings[i].forEach((v) => p.push(...v)); const m = rings[i].reduce((q, v) => [q[0] + v[0] / n, q[1] + v[1] / n, q[2] + v[2] / n], [0, 0, 0]); p.push(...m); for (let k = 0; k < n; k++) f ? ix.push(s + n, s + ((k + 1) % n), s + k) : ix.push(s + n, s + k, s + ((k + 1) % n)); }
  let vol = 0; const g3 = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
  for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [g3(ix[i]), g3(ix[i + 1]), g3(ix[i + 2])]; vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  if (vol < 0) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); if (flat) g = g.toNonIndexed(); g.computeVertexNormals(); return g;
}
/** Trup z příčných řezů [z, šířka, výška, y, exponent, x] */
const body = (secs, n = 22) => loft(secs.map(([z, w, h, y = 0, e = 2, x = 0]) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [x + Math.sign(c) * Math.abs(c) ** (2 / e) * w, y + Math.sign(s) * Math.abs(s) ** (2 / e) * h, z]; })));
/** Křídlo: řezy [[x,y,z náběžné hrany], hloubka, tloušťka]; osa rozpětí libovolná, `up` = směr tloušťky */
const PROF = [[0, 0], [0.04, 0.5], [0.18, 0.95], [0.4, 1], [0.7, 0.6], [1, 0.04], [1, -0.04], [0.7, -0.5], [0.4, -0.8], [0.18, -0.7], [0.04, -0.4]];
const wing = (secs, up = [0, 1, 0]) => loft(secs.map(([[x, y, z], ch, th]) => PROF.map(([u, v]) => [x + up[0] * v * th, y + up[1] * v * th, z + u * ch])), true);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 14) => new THREE.CylinderGeometry(a, b, h, n);
const mir = (g, o) => [[g, o], [g, { ...o, mx: 1 }]];

const W = '#e9e6dc', TEAL = '#0f5a66', OR = '#ff6a1f', DK = '#23282d', RD = '#7d1f1c', OL = '#3d443b', ST = '#6d757a';
const GEO = {};
let blur, disc;
function initModels() {
  GEO.jet = assemble([
    [body([[-9.2, 0.03, 0.03, -0.15], [-8.2, 0.26, 0.2, -0.12], [-6.6, 0.56, 0.46, 0, 2.2], [-4.6, 0.82, 0.78, 0.12, 2.3], [-2.4, 1.02, 0.98, 0.16, 2.6], [0.5, 1.35, 0.85, 0.06, 3], [3.6, 1.45, 0.72, 0.02, 3.2], [6, 1.2, 0.56, 0.02, 3], [7, 0.8, 0.35, 0.02, 2.6]], 28), { c: W, m: 0.35, r: 0.36 }],
    [body([[-9.7, 0.02, 0.02, -0.15], [-9.1, 0.045, 0.045, -0.15]], 8), { c: DK }],
    ...mir(body([[-3.2, 0.5, 0.62, -0.22, 5, 1.5], [-1.6, 0.6, 0.72, -0.2, 4, 1.52], [2, 0.66, 0.68, -0.08, 3, 1.4], [6, 0.62, 0.62, 0, 2.2, 1.05]], 18), { c: W, m: 0.35, r: 0.38 }),
    ...mir(box(0.86, 1.1, 0.1), { c: '#050607', m: 0, r: 1, p: [1.5, -0.22, -3.22] }),
    ...mir(wing([[[1.2, 0, -2.6], 8.6, 0.3], [[2.6, 0, -0.4], 6.6, 0.22], [[6.6, 0.12, 3.1], 2.6, 0.12], [[7.4, 0.2, 4.6], 0.9, 0.06]]), { c: W, m: 0.35, r: 0.36 }),
    ...mir(wing([[[5.2, 0.15, 1.92], 0.5, 0.17], [[6.62, 0.19, 3.12], 0.5, 0.13]]), { c: OR, m: 0.2, r: 0.4 }),
    ...mir(wing([[[2.4, 0.02, 4.9], 1.35, 0.13], [[6.4, 0.13, 5], 0.9, 0.09]]), { c: TEAL, m: 0.35, r: 0.4 }),
    ...mir(wing([[[0.85, 0.35, -5.2], 1.7, 0.12], [[2.9, 0.62, -3.9], 0.7, 0.05]]), { c: TEAL, m: 0.35, r: 0.4 }),
    ...mir(wing([[[1.55, 0.35, 2.6], 3.6, 0.13], [[2.55, 2.9, 5], 1.5, 0.06]], [1, -0.35, 0]), { c: TEAL, m: 0.35, r: 0.38 }),
    ...mir(wing([[[2.36, 2.42, 4.55], 1.9, 0.09], [[2.56, 2.94, 5.03], 1.52, 0.07]], [1, -0.35, 0]), { c: OR, m: 0.2, r: 0.4 }),
    ...mir(cyl(0.6, 0.5, 1.3, 20), { c: '#4a4038', m: 0.95, r: 0.32, p: [1.02, 0, 6.5], ro: [-Math.PI / 2, 0, 0] }),
    ...mir(new THREE.CircleGeometry(0.46, 20), { c: '#8fd8ff', g: 6, m: 0, p: [1.02, 0, 7.16] }),
    [body([[-3.2, 0.1, 0.05, 0.98], [-1.5, 0.42, 0.34, 0.92, 2.4], [2.6, 0.3, 0.18, 0.8, 2.4], [5, 0.06, 0.05, 0.62]], 14), { c: TEAL, m: 0.35, r: 0.4 }],
    ...mir(new THREE.SphereGeometry(0.1, 8, 6), { c: '#ff2418', g: 9, p: [7.42, 0.2, 4.9] }),
  ]);
  GEO.canopy = body([[-5.9, 0.08, 0.05, 0.5], [-5, 0.42, 0.42, 0.68], [-3.9, 0.56, 0.62, 0.82], [-2.7, 0.5, 0.5, 0.9], [-1.7, 0.2, 0.15, 0.95]], 20);
  // chladicí plováky/lžíce, kterými letoun pije
  GEO.scoop = assemble([...mir(wing([[[1.1, -0.5, -0.2], 1.2, 0.09], [[1.35, -2.1, 0.8], 0.7, 0.06]], [1, 0.2, 0]), { c: OR, m: 0.4, r: 0.35 }), ...mir(body([[0.4, 0.05, 0.05, -2.1, 2, 1.35], [0.9, 0.15, 0.13, -2.12, 3, 1.36], [1.9, 0.1, 0.1, -2.1, 2, 1.36]], 10), { c: DK })]);

  GEO.heli = assemble([
    [body([[4.6, 0.1, 0.1, -0.3], [3.9, 0.7, 0.7, -0.25], [2.2, 1.15, 1.2, 0, 2.6], [-0.6, 1.2, 1.3, 0.1, 2.8], [-2.6, 0.6, 0.7, 0.45, 2.4], [-7.6, 0.18, 0.24, 0.9]], 18), { c: '#767d6a', m: 0.4, r: 0.5 }],
    [body([[4.1, 0.2, 0.15, 0.1], [3.2, 0.72, 0.6, 0.35], [1.8, 0.85, 0.7, 0.6], [1.1, 0.4, 0.4, 0.8]], 14), { c: '#0a1118', m: 0.9, r: 0.06 }],
    [body([[1.4, 0.3, 0.2, 1.4], [0.4, 0.7, 0.5, 1.5, 3], [-1.8, 0.4, 0.3, 1.3]], 12), { c: '#555b4e' }], [cyl(0.16, 0.2, 0.9, 8), { c: DK, p: [0, 2.2, 0] }],
    [wing([[[0, 0.9, -8.2], 1.1, 0.1], [[0, 2.8, -8.8], 0.7, 0.06]], [1, 0, 0]), { c: RD, r: 0.5 }], ...mir(wing([[[0.8, 0.1, -0.9], 1.4, 0.14], [[2.5, -0.1, -0.7], 1, 0.09]]), { c: '#767d6a' }),
    ...mir(cyl(0.34, 0.34, 1.9, 12), { c: DK, p: [2.3, -0.45, -0.2], ro: [Math.PI / 2, 0, 0] }), ...mir(new THREE.CircleGeometry(0.26, 12), { c: '#ff4a20', g: 5, p: [2.3, -0.45, 0.77] }),
    [new THREE.SphereGeometry(0.14, 8, 6), { c: '#ff2a18', g: 12, p: [0, -1.3, 1] }], ...mir(cyl(0.06, 0.06, 4, 6), { c: DK, p: [1, -1.8, 0.4], ro: [Math.PI / 2, 0, 0] }),
  ]);
  GEO.rotor = assemble([[box(12.4, 0.05, 0.4), { c: '#15181a' }], [box(0.4, 0.05, 12.4), { c: '#15181a' }]]);
  GEO.foe = assemble([
    [body([[8, 0.03, 0.03], [6, 0.45, 0.4, 0, 2.2], [2.5, 0.85, 0.75, 0.05, 2.6], [-3, 1.1, 0.6, 0, 3.4], [-6, 0.8, 0.45, 0, 3]], 18), { c: '#34383f', m: 0.55, r: 0.35 }],
    ...mir(wing([[[0.7, 0, -4.8], 6.2, 0.22], [[5.8, -0.35, -7], 1.6, 0.06]]), { c: RD, m: 0.45, r: 0.38 }), ...mir(wing([[[0.8, 0.3, -6.6], 2.6, 0.1], [[1.7, 2.5, -7.4], 1.1, 0.05]], [1, -0.3, 0]), { c: '#34383f' }),
    [body([[4.6, 0.1, 0.05, 0.4], [3.4, 0.4, 0.4, 0.6], [1.6, 0.25, 0.2, 0.75]], 12), { c: '#ff8a1e', g: 0.25, m: 0.9, r: 0.08 }], [new THREE.CircleGeometry(0.62, 16), { c: '#ff5a20', g: 9, p: [0, 0, -6.05], ro: [0, Math.PI, 0] }],
  ]);
  GEO.debris = displace(new THREE.IcosahedronGeometry(0.6, 0), 0.4, 2, 4); 

  extraGeo();
  disc = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 q; uniform vec3 uFogCol; void main(){ float r=length(q)/6.2; float a=.20*smoothstep(1.,.93,r)*(.6+.8*smoothstep(.75,.98,r)); gl_FragColor=vec4(uFogCol*.25,a); }' });
  blur = new THREE.CircleGeometry(6.4, 36).rotateX(-Math.PI / 2);
}
const mesh = (g, m = modelMat, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };
const CO = '#9a948a', AQ = '#5fe0e6';
/* Cíle této hry. Rozměry odpovídají zásahovým zónám v tabulce DEF, příď míří do -z. */
function extraGeo() {
  // tanker: trup, řada nádrží, nástavba s komínem na zádi (výška 4,6 jako zásahová zóna)
  GEO.ship = assemble([
    [loft([[0.12, -5.5], [1.15, -4.1], [1.45, -2.4], [1.45, 5]].map(([w, z]) => [[-w, 1.05 + Math.max(0, -z - 2.4) * 0.12, z], [-w * 0.8, -0.6, z * 0.96], [w * 0.8, -0.6, z * 0.96], [w, 1.05 + Math.max(0, -z - 2.4) * 0.12, z]]), true), { c: '#4b2f26', m: 0.3, r: 0.6 }],
    [box(2.94, 0.14, 7), { c: W, p: [0, 0.62, 1.4], m: 0.1 }],
    ...[-2.9, -1, 0.9].flatMap((z, i) => [[cyl(0.95, 0.95, 1.65, 18), { c: i === 1 ? '#c9882a' : '#a33422', m: 0.4, r: 0.42, p: [0, 1.55, z], ro: [Math.PI / 2, 0, 0] }], [box(0.5, 0.14, 0.5), { c: DK, p: [0, 2.52, z] }]]),
    ...mir(cyl(0.07, 0.07, 6, 6), { c: '#b9b4a4', p: [1.2, 1.35, -0.8], ro: [Math.PI / 2, 0, 0] }),
    [box(2.5, 1.7, 2), { c: '#d6d0c0', m: 0.1, p: [0, 1.85, 3.5] }], [box(2.1, 0.95, 1.6), { c: W, m: 0.1, p: [0, 3.1, 3.4] }], [box(2.16, 0.4, 1.66), { c: '#0b1116', m: 0.8, r: 0.1, p: [0, 3.2, 3.4] }],
    [box(2.54, 0.16, 2.04), { c: '#ffcf80', g: 2.2, p: [0, 2.05, 3.5] }], [cyl(0.34, 0.4, 1.5, 12), { c: DK, p: [0, 3.95, 4.05] }], [cyl(0.37, 0.37, 0.35, 12), { c: OR, p: [0, 4.2, 4.05] }],
    [cyl(0.04, 0.06, 2.2, 5), { c: DK, p: [0, 2.2, -4.2] }], [new THREE.SphereGeometry(0.14, 8, 6), { c: '#ff3a20', g: 11, p: [0, 3.35, -4.2] }], ...mir(new THREE.SphereGeometry(0.1, 8, 6), { c: '#ffb020', g: 9, p: [1.05, 3.68, 2.7] }),
  ]);
  GEO.gunpod = assemble([...mir(cyl(0.09, 0.09, 2, 8), { c: DK, p: [0.55, -0.8, -2.2], ro: [Math.PI / 2, 0, 0] }), [box(1.7, 0.26, 0.7), { c: '#d6301c', p: [0, -0.75, -1.1] }], ...mir(new THREE.SphereGeometry(0.1, 8, 6), { c: '#ff2a14', g: 8, p: [0.55, -0.8, -3.2] })]);
  // plovoucí tankovací plošina
  GEO.fuel = assemble([
    [box(8, 0.8, 10), { c: '#59625a', m: 0.3, r: 0.7, p: [0, 0.05, 0] }], ...mir(body([[-5.6, 0.1, 0.1, 0.05, 2, 4.4], [-5, 0.5, 0.5, 0.05, 2, 4.4], [5, 0.5, 0.5, 0.05, 2, 4.4], [5.6, 0.1, 0.1, 0.05, 2, 4.4]], 16), { c: OR, m: 0.2, r: 0.42 }),
    ...mir(box(0.12, 0.1, 9.2), { c: AQ, g: 2.6, p: [3.78, 0.5, 0] }), ...[-4.72, 4.72].map((z) => [box(7.4, 0.1, 0.12), { c: AQ, g: 2.6, p: [0, 0.5, z] }]),
    [box(0.8, 1, 0.8), { c: TEAL, p: [3.2, 0.95, 3.9] }], [box(0.82, 0.3, 0.5), { c: AQ, g: 2, p: [3.2, 1.15, 3.9] }], [new THREE.TorusGeometry(0.4, 0.07, 6, 16), { c: DK, m: 0, p: [3.2, 0.95, 3.42] }],
  ]);
  GEO.beacon = assemble([[new THREE.SphereGeometry(0.2, 10, 8), { c: '#ff4a20', g: 12 }]]);
  // balón: šestnáct klínů
  const prof = [[0.55, 0], [1.2, 0.8], [2.4, 2.0], [3.3, 3.6], [3.6, 5.0], [3.5, 6.3], [3.0, 7.5], [2.0, 8.4], [0.9, 8.9], [0.001, 9.05]].map((p) => new THREE.Vector2(...p)), G = [];
  for (let i = 0; i < 16; i++) G.push([new THREE.LatheGeometry(prof, 3, (i / 16) * 6.28319, 0.3927), { c: [W, OR, W, TEAL][i % 4], g: 0.05, m: 0, r: 0.75, p: [0, 2.6, 0] }]);
  GEO.balloon = assemble([...G, [box(1.4, 1.1, 1.4), { c: '#7a5230', m: 0, r: 0.95, p: [0, 0.55, 0] }], [box(1.55, 0.14, 1.55), { c: DK, m: 0, p: [0, 1.12, 0] }],
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => [cyl(0.03, 0.03, 1.6, 4), { c: DK, m: 0, p: [x * 0.62, 1.9, z * 0.62] }])), [cyl(0.22, 0.3, 0.4, 10), { c: ST, p: [0, 1.55, 0] }]]);
  GEO.tank = assemble([[box(3, 0.9, 4.6), { c: OL, p: [0, 0.95, 0] }], ...mir(box(0.75, 1, 5), { c: '#24282a', r: 0.8, p: [1.7, 0.5, 0] }), ...mir(box(0.8, 0.12, 5.1), { c: '#59625a', p: [1.7, 1.06, 0] }), [box(1, 0.3, 0.1), { c: RD, p: [0, 1, 2.33] }]]);
  GEO.turret = assemble([[body([[-1.4, 0.5, 0.25, 0.15, 4], [-0.6, 1.1, 0.45, 0.2, 4], [1.2, 1.1, 0.45, 0.2, 4], [1.6, 0.8, 0.3, 0.2, 4]], 16), { c: '#4a5248' }], [cyl(0.13, 0.17, 3.8, 10), { c: DK, p: [0, 0.3, -2.7], ro: [Math.PI / 2, 0, 0] }], [cyl(0.22, 0.22, 0.5, 10), { c: DK, p: [0, 0.3, -4.5], ro: [Math.PI / 2, 0, 0] }], [new THREE.SphereGeometry(0.16, 8, 6), { c: '#ff2a14', g: 12, p: [0.5, 0.75, 0.5] }]]);
  // most: díl hráze široký 10, celkem 26 vysoký; vraty se proletět nedá, musí se rozstřílet
  const cw = { c: CO, m: 0.05, r: 0.92 }, Z = [-1, 1];
  GEO.bay = assemble([
    [box(10, 28.5, 4.6), { ...cw, p: [0, 10.25, 0] }], ...mir(box(1.7, 28.5, 6), { ...cw, c: '#857f76', p: [4.2, 10.25, 0] }), [box(10.02, 1.4, 7), { ...cw, c: '#7a756c', p: [0, 24.6, 0] }],
    ...Z.flatMap((s) => [
      [box(5.4, 9, 0.5), { c: '#24282c', m: 0.7, r: 0.4, p: [0, 3.6, 2.3 * s] }], [box(5.4, 6, 0.5), { c: '#24282c', m: 0.7, r: 0.4, p: [0, 14.5, 2.3 * s] }], [box(5.8, 0.5, 0.9), { ...cw, c: '#6e6a63', p: [0, 8.4, 2.4 * s] }], [box(5.8, 0.5, 0.9), { ...cw, c: '#6e6a63', p: [0, 17.8, 2.4 * s] }],
      [box(9.6, 0.3, 0.3), { c: '#ff4020', g: 4, p: [0, 21.2, 2.5 * s] }], [box(10.02, 1, 0.35), { c: '#c7502a', m: 0.1, r: 0.6, p: [0, 25.8, 3.3 * s] }], ...[-2.5, 2.5].flatMap((x) => [[cyl(0.07, 0.09, 1.6, 6), { c: DK, p: [x, 26.8, 3.3 * s] }], [box(0.36, 0.3, 0.36), { c: '#ffcf80', g: 8, p: [x, 27.6, 3.3 * s] }]]),
    ]),
  ]);
}
const pivot = (g, y = 0) => { const q = new THREE.Group(); g.position.y = y; q.add(g); return q; };
function makeHeli() {
  const g = new THREE.Group(), k = new THREE.Group(); k.scale.setScalar(0.88); k.rotation.y = Math.PI; g.add(k); k.add(mesh(GEO.heli));
  const r = mesh(GEO.rotor); r.position.y = 2.65; k.add(r); const d = new THREE.Mesh(blur, disc); d.position.y = 2.65; k.add(d);
  const t = new THREE.Group(), b = mesh(GEO.rotor); b.scale.setScalar(0.17); b.rotation.z = Math.PI / 2; t.position.set(0.25, 1.7, -8.2); t.add(b); k.add(t);
  g.userData.rotor = r; g.userData.tail = t; return g;
}
const makeGunpod = () => mesh(GEO.gunpod);
const makeShip = () => { const g = new THREE.Group(); g.add(mesh(GEO.ship)); return g; };
/** Matná plocha s obrázkem (nápis FUEL, výstražné pruhy). */
function decal(w, h, draw, pw, ph) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph; draw(c.getContext('2d'), pw, ph); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { geo: new THREE.PlaneGeometry(w, h), mat: patch(new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, metalness: 0 })) };
}
let pad, haz;
function makeFuelPad() {
  pad ||= decal(7.4, 9.3, (g, w, h) => {
    g.fillStyle = '#10262f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff6e8'; g.lineWidth = 6; g.strokeRect(34, 34, w - 68, h - 68);
    g.fillStyle = '#fff6e8'; g.font = '800 190px SairaX, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FUEL', w / 2, h / 2 + 6);
    g.fillStyle = '#ff6a1f'; for (const y of [130, h - 130]) { g.beginPath(); g.moveTo(w / 2, y - 44); g.lineTo(w / 2 + 52, y + 26); g.lineTo(w / 2 - 52, y + 26); g.fill(); }
  }, 512, 640);
  const g = new THREE.Group(); g.add(mesh(GEO.fuel)); const t = new THREE.Mesh(pad.geo, pad.mat); t.rotation.x = -Math.PI / 2; t.position.y = 0.5; t.receiveShadow = true; g.add(t);
  g.userData.beacons = [-3.7, 3.7].flatMap((x) => [-4.7, 4.7].map((z) => { const b = mesh(GEO.beacon, modelMat, false); b.position.set(x, 0.75, z); g.add(b); return b; })); return g;
}
function makeBalloon(flame) { const g = new THREE.Group(); g.add(mesh(GEO.balloon)); flame.position.y = 2.4; flame.scale.set(1.3, 2.2, 1); g.add(flame); g.userData.flame = flame; return g; }
function makeTank() { const g = new THREE.Group(), t = pivot(mesh(GEO.turret)); g.add(mesh(GEO.tank)); t.position.y = 1.5; g.add(t); g.userData.turret = t; g.scale.setScalar(1.25); return g; }
function makeBridge(withTank) {
  const g = new THREE.Group(), bays = []; for (let b = -4; b < 4; b++) { const o = mesh(GEO.bay); o.position.x = b * 10 + 5; g.add(o); bays.push(o); }
  let tank = null; if (withTank) { tank = makeTank(); tank.position.set(0, 25.3, 0); tank.scale.setScalar(0.9); tank.rotation.y = Math.PI / 2; g.add(tank); }
  g.userData.bays = bays; g.userData.tank = tank; return g;
}
const black = new THREE.MeshBasicMaterial({ color: 0x020203, side: THREE.DoubleSide });
/** Skalní portál tunelu: stejný obrys i otvor jako původní, z kamene okolní krajiny. */
function makePortal(height, bottom, seed, stone, TUN) {
  haz ||= decal(1, 1, (g, w, h) => { g.fillStyle = '#ff8a2a'; g.fillRect(0, 0, w, h); g.fillStyle = '#10161a'; for (let x = -32; x < w + 32; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, 0); g.lineTo(x + 32, 0); g.lineTo(x + 16, h); g.fill(); } }, 256, 32);
  const r = rng(seed || 1), hw = TUN + 0.3, s = new THREE.Shape(); s.moveTo(-12, 0); s.lineTo(12, 0);
  for (let k = 1; k <= 5; k++) s.lineTo(12 + (r() - 0.5) * 3, height * k / 5 * 0.92); for (let k = 1; k <= 7; k++) s.lineTo(12 - 24 * k / 8, height - r() * 3.5); for (let k = 5; k >= 1; k--) s.lineTo(-12 + (r() - 0.5) * 3, height * k / 5 * 0.92); s.lineTo(-12, 0);
  const arc = (P, w) => { P.moveTo(-w, bottom); P.lineTo(w, bottom); P.lineTo(w, bottom + hw); P.absarc(0, bottom + hw, w, 0, Math.PI, false); P.lineTo(-w, bottom); return P; };
  s.holes.push(arc(new THREE.Path(), hw)); const g = new THREE.Group(), slab = new THREE.ExtrudeGeometry(s, { depth: 7, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelOffset: -0.5, bevelSegments: 2, curveSegments: 14 }); g.add(mesh(slab, stone));
  const fo = hw + 1.3, fr = arc(new THREE.Shape(), fo); fr.holes.push(arc(new THREE.Path(), hw));
  const parts = [[new THREE.ExtrudeGeometry(fr, { depth: 1.6, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 1, curveSegments: 16 }), { c: CO, m: 0.05, r: 0.9, p: [0, 0, -1.1] }]];
  for (const z of [1.2, 3.4, 5.6]) parts.push([box(0.7, 0.18, 0.4), { c: '#ffc46a', g: 9, p: [0, bottom + hw * 2 - 0.3, z] }]);
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; parts.push([new THREE.SphereGeometry(0.17, 8, 6), { c: '#ff4020', g: 9, p: [Math.cos(a) * (hw + 0.65), bottom + hw + Math.sin(a) * (hw + 0.65), -1.3] }]); }
  const fg = assemble(parts); g.add(mesh(fg)); const b = new THREE.Mesh(haz.geo, haz.mat); b.scale.set(fo * 2, 0.9, 1); b.position.set(0, bottom + hw + fo + 0.75, -0.62); b.rotation.y = Math.PI; g.add(b);
  const eg = new THREE.ShapeGeometry(arc(new THREE.Shape(), hw), 12), e = new THREE.Mesh(eg, black); e.position.z = 6.9; g.add(e);
  g.userData.free = () => { slab.dispose(); fg.dispose(); eg.dispose(); }; return g;
}
let fg = null;
/** Plamen trysky; `holder` se natahuje v ose y stejně jako původní kužel. */
function flame(x, y, z, r) { fg ||= new THREE.CylinderGeometry(0.42, 0.42, 1, 18, 14, true).rotateX(Math.PI / 2).translate(0, 0, 0.5); const f = new THREE.Mesh(fg, flameMat); f.rotation.x = -Math.PI / 2; f.position.set(x, z, -y); f.scale.setScalar(r); f.renderOrder = 70; f.frustumCulled = false; return f; }
function burner(at, r) { const h = new THREE.Group(); h.rotation.x = Math.PI / 2; for (const [x, y] of at) h.add(flame(x, y, 0, r)); return h; }
function makeJet() {
  const g = new THREE.Group(), k = new THREE.Group(); k.scale.setScalar(0.58); k.position.z = 0.4; g.add(k); k.add(mesh(GEO.jet, jetMat), mesh(GEO.canopy, glassMat));
  const b = burner([[-1.02, 0], [1.02, 0]], 1), h = new THREE.Group(); h.position.z = 7.05; h.add(b); k.add(h); g.userData.burner = b; g.traverse((o) => o.layers.set(1)); return g;
}
function makeFoe() {
  const g = new THREE.Group(), k = new THREE.Group(); k.scale.setScalar(0.76); k.rotation.y = Math.PI; g.add(k); k.add(mesh(GEO.foe));
  const b = burner([[0, 0]], 1), h = new THREE.Group(); h.rotation.y = Math.PI; h.position.z = -6.1; h.add(b); k.add(h); g.userData.burner = b; return g;
}
/* Kokpit a příď: kreslí se jen hráčově kameře (vrstva 2), do odrazu ani stínů nepatří */
function makeCockpit(panelTex) {
  const c = new THREE.Group(), V = 'varying vec3 vLP;';
  const skin = patch(new THREE.MeshStandardMaterial({ color: '#20282c', roughness: 0.85, metalness: 0 }), { key: 'kuze', lag: true, vPars: V, vMain: 'vLP=position;', fPars: V, // zrnitá kůže krytu
    fColor: 'float gr=texture2D(uNoise,vLP.xz*5.+vLP.y*3.).b, wr=texture2D(uNoise,vLP.xz*.7).a; diffuseColor.rgb*=.45+.9*gr*(.6+.6*wr);', fRough: 'roughnessFactor=clamp(.95-gr*.45,.3,1.);' });
  const put = (p, m, mat = jetMat) => { const o = mesh(m, mat, false); p.add(o); return o; };
  const GR = '#2b383e', BK = '#0d1215', AL = '#8d999d', rod = (a, b, h, n, o) => [cyl(a, b, h, n), o];
  const rect = (S, w, y0, y1, r) => { const s = new S(); s.moveTo(-w + r, y0); s.lineTo(w - r, y0); s.quadraticCurveTo(w, y0, w, y0 + r); s.lineTo(w, y1 - r); s.quadraticCurveTo(w, y1, w - r, y1); s.lineTo(-w + r, y1); s.quadraticCurveTo(-w, y1, -w, y1 - r); s.lineTo(-w, y0 + r); s.quadraticCurveTo(-w, y0, -w + r, y0); return s; };
  const ext = (s, d, b = 0.008, n = 24) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: n });
  // palubní deska v rámu
  const pg = new THREE.Group(); pg.position.set(0, -0.47, -0.95); pg.rotation.x = -0.16; c.add(pg);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.47), new THREE.MeshBasicMaterial({ map: panelTex })); pg.add(face);
  const fr = rect(THREE.Shape, 0.795, -0.3, 0.262, 0.05); fr.holes.push(rect(THREE.Path, 0.752, -0.237, 0.237, 0.012));
  const P = [[ext(fr, 0.03), { c: GR, m: 0.6, r: 0.42, p: [0, 0, -0.035] }], [box(1.6, 0.56, 0.02), { c: BK, m: 0.04, p: [0, -0.02, -0.06] }]];
  for (const s of [-1, 1]) for (const y of [-0.18, -0.06, 0.06, 0.18]) P.push(rod(0.008, 0.008, 0.012, 10, { c: AL, m: 0.9, r: 0.3, ro: [Math.PI / 2, 0, 0], p: [0.774 * s, y, 0.004] }));
  // prošívaný kožený kryt nad přístroji
  const top = 0.292, hw = 0.87, th = 0.04, br = new THREE.Shape(); br.moveTo(-hw, 0.1); br.bezierCurveTo(-hw, top - 0.02, -hw + 0.05, top, -hw + 0.17, top); br.lineTo(hw - 0.17, top); br.bezierCurveTo(hw - 0.05, top, hw, top - 0.02, hw, 0.1);
  br.lineTo(hw - th, 0.1); br.bezierCurveTo(hw - th, top - 0.05, hw - 0.08, top - th, hw - 0.18, top - th); br.lineTo(-hw + 0.18, top - th); br.bezierCurveTo(-hw + 0.08, top - th, -hw + th, top - 0.05, -hw + th, 0.1); put(pg, ext(br, 0.2, 0.012), skin).position.z = -0.13;
  for (let x = -0.68; x <= 0.681; x += 0.02) P.push([box(0.012, 0.003, 0.0035), { c: '#e0813f', m: 0, r: 0.8, p: [x, top + 0.0125, 0.045] }]);
  // průhledový zaměřovač: projektor a sklo v tenkém rámečku
  P.push([ext(rect(THREE.Shape, 0.12, 0, 0.03, 0.012), 0.1, 0.004), { c: BK, m: 0.3, r: 0.45, p: [0, top + 0.008, -0.13] }], [new THREE.CircleGeometry(0.03, 20), { c: '#2fbf86', g: 0.9, ro: [-Math.PI / 2, 0, 0], p: [0, top + 0.0435, -0.08] }]);
  const gf = rect(THREE.Shape, 0.205, 0, 0.27, 0.035); gf.holes.push(rect(THREE.Path, 0.201, 0.004, 0.266, 0.032)); P.push([ext(gf, 0.004, 0.001), { c: '#3f5157', m: 0.7, r: 0.35, ro: [-0.12, 0, 0], p: [0, top + 0.03, -0.17] }]);
  for (const s of [-1, 1]) P.push([box(0.012, 0.075, 0.02), { c: GR, m: 0.7, r: 0.4, p: [0.2 * s, top + 0.03, -0.165] }]);
  put(pg, assemble(P));
  // rám kabiny: plochý profil s nýty, těsněním, madly a zrcátky
  const F = [], arch = (R, r, d, z, o) => { const s = new THREE.Shape(); s.absarc(0, 0, R, 0, Math.PI, false); s.absarc(0, 0, r, Math.PI, 0, true); F.push([ext(s, d, 0.005, 56), { p: [0, -0.5, z], ...o }]); };
  arch(1.226, 1.18, 0.05, -1.28, { c: GR, m: 0.65, r: 0.38 }); arch(1.184, 1.172, 0.03, -1.262, { c: BK, m: 0, r: 0.9 });
  for (let i = 1; i < 34; i++) { const a = (i / 34) * Math.PI; F.push([new THREE.SphereGeometry(0.0055, 8, 6), { c: AL, m: 0.9, r: 0.3, p: [Math.cos(a) * 1.204, -0.5 + Math.sin(a) * 1.204, -1.224] }]); }
  for (const s of [-1, 1]) {
    F.push([ext(rect(THREE.Shape, 0.045, -0.045, 0.045, 0.02), 2.3), { c: GR, m: 0.6, r: 0.4, ro: [0, 0.08 * s, 0], p: [1.16 * s, -0.53, -1.75] }]); // podélník
    const a = Math.PI / 2 - s * 0.62, mx = Math.cos(a) * 1.13, my = -0.5 + Math.sin(a) * 1.13, ro = [0.1, -0.35 * s, -s * 0.5];
    F.push([ext(rect(THREE.Shape, 0.085, -0.03, 0.03, 0.018), 0.02), { c: BK, m: 0.3, r: 0.4, ro, p: [mx, my, -1.24] }], [ext(rect(THREE.Shape, 0.076, -0.023, 0.023, 0.014), 0.002, 0.001), { c: '#5d7078', m: 1, r: 0.12, ro, p: [mx - s * 0.008, my, -1.209] }]);
    // boční pult
    const g = new THREE.Group(); g.position.set(1.05 * s, -0.55, -1.0); g.rotation.set(0.62, -0.16 * s, 0); c.add(g); const K = [[ext(rect(THREE.Shape, 0.23, -0.42, 0.26, 0.03), 0.05), { c: GR, m: 0.5, r: 0.45, ro: [-Math.PI / 2, 0, 0], p: [0, -0.06, 0] }], [box(0.4, 0.004, 0.6), { c: '#151d21', m: 0.3, r: 0.6, p: [0, 0.001, 0.06] }]];
    const knob = (x, z, r = 0.02) => K.push(rod(r * 0.85, r, 0.03, 18, { c: BK, m: 0.2, r: 0.4, p: [x, 0.018, z] }), [box(0.003, 0.002, r), { c: '#ffe2b0', g: 0.9, p: [x, 0.034, z - r * 0.4] }]);
    const sw = (x, z, up) => K.push(rod(0.012, 0.012, 0.008, 12, { c: AL, m: 0.9, r: 0.3, p: [x, 0.006, z] }), rod(0.0045, 0.003, 0.04, 8, { c: '#c4ced1', m: 0.95, r: 0.2, ro: [up ? -0.45 : 0.45, 0, 0], p: [x, 0.025, z + (up ? -0.009 : 0.009)] }));
    const key = (x, z, col) => K.push([box(0.04, 0.014, 0.026), { c: BK, m: 0.2, r: 0.5, p: [x, 0.007, z] }], [box(0.032, 0.004, 0.018), { c: col, g: 1.3, p: [x, 0.0155, z] }]);
    if (s > 0) {
      for (let i = 0; i < 5; i++) { sw(-0.13 + i * 0.062, -0.15, i % 3 !== 1); K.push([box(0.022, 0.002, 0.004), { c: '#d6e4e4', g: 0.5, p: [-0.13 + i * 0.062, 0.004, -0.115] }]); }
      ['#46d0d8', '#46d0d8', '#ffb03a', '#4fd880'].forEach((q, i) => key(-0.12 + i * 0.075, -0.06, q)); knob(-0.12, 0.02, 0.026); knob(-0.03, 0.02, 0.026); knob(0.06, 0.02, 0.026);
      K.push([box(0.05, 0.03, 0.07), { c: '#c23a22', m: 0.1, r: 0.4, ro: [-0.12, 0, 0], p: [0.14, 0.018, 0.02] }]);
    } else {
      for (const x of [-0.045, 0.045]) K.push([box(0.012, 0.004, 0.27), { c: '#020405', m: 0, r: 1, p: [x, 0.003, -0.03] }]);
      for (let i = 0; i <= 6; i++) K.push([box(i % 3 ? 0.014 : 0.024, 0.002, 0.004), { c: i === 0 ? '#ff6a1f' : '#ffe2b0', g: 0.9, p: [0.085, 0.004, -0.15 + i * 0.04] }]);
      knob(-0.14, -0.12); knob(-0.14, -0.05); key(0.15, -0.13, '#46d0d8'); key(0.15, -0.085, '#ffb03a'); key(0.15, -0.04, '#4fd880');
      const T = new THREE.Group(); T.position.set(0, -0.12, -0.03); g.add(T); c.userData.throttle = T; const L = []; // plynové páky, hýbou se s rychlostí
      for (const x of [-0.045, 0.045]) L.push([box(0.01, 0.2, 0.018), { c: AL, m: 0.9, r: 0.3, p: [x, 0.1, 0] }], [new THREE.CapsuleGeometry(0.017, 0.045, 5, 12), { c: BK, m: 0.1, r: 0.5, ro: [0, 0, Math.PI / 2], p: [x, 0.205, 0] }], [box(0.03, 0.005, 0.012), { c: OR, m: 0, r: 0.5, p: [x, 0.223, 0] }]);
      put(T, assemble(L));
    }
    put(g, assemble(K));
  }
  put(c, assemble(F));
  // sklo: jemné šmouhy a škrábance, které se rozsvítí jen kolem slunce
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.5, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 p,w; void main(){ p=position; w=mat3(modelMatrix)*position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 p,w; uniform vec3 uSunDir,uSunCol; uniform sampler2D uNoise; void main(){ float s=max(dot(normalize(w),uSunDir),0.); float sm=texture2D(uNoise,p.xy*vec2(.35,.12)).a; float sc=smoothstep(.72,.95,texture2D(uNoise,p.xy*vec2(1.7,.22)).b); gl_FragColor=vec4(uSunCol*(pow(s,14.)*(sm*sm*.018+sc*.022)),1.); }' }));
  glass.frustumCulled = false; glass.renderOrder = 90; c.add(glass);
  c.userData.face = face; face.userData.tick = (speed) => { c.userData.throttle.rotation.x = 0.42 - 0.84 * Math.min(1, speed / 80); }; return c;
}

/* Plamen trysky */
const flameMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uK: { value: 0.5 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 q; varying vec3 vn; varying vec3 vv; uniform float uK,uTime; void main(){ q=position; vec3 p=position; float t=p.z; p.xy*=1.-t*.55+.05*sin(uTime*90.+t*20.); p.z*=(2.+uK*6.5)*(1.+.06*sin(uTime*71.)); vec4 m=modelViewMatrix*vec4(p,1.); vv=normalize(-m.xyz); vn=normalize(normalMatrix*vec3(position.xy,.0)); gl_Position=projectionMatrix*m; }',
  fragmentShader: 'varying vec3 q; varying vec3 vn; varying vec3 vv; uniform float uK,uTime; void main(){ float t=clamp(q.z,0.,1.); float f=abs(dot(normalize(vn),vv)); float a=pow(1.-t,1.6)*(.25+f*f); float dia=.65+.6*pow(max(0.,.5+.5*sin(t*34.-1.)),4.)*(1.-t); vec3 c=mix(mix(vec3(.55,.85,1.),vec3(1.),.4),mix(vec3(.12,.35,1.),vec3(1.,.42,.10),uK),smoothstep(0.,.55,t)); gl_FragColor=vec4(c*a*dia*(2.4+uK*3.),1.); }',
});

return { modelMat, glassMat, assemble, GEO, initModels, mesh, makeHeli, makeGunpod, makeShip, decal, makeFuelPad, makeBalloon, makeTank, makeBridge, makePortal, makeJet, makeFoe, makeCockpit, flameMat };
})();

const $fx = (() => {
const { BIOMES } = $biomes;
const { U, FOG_GLSL } = $shared;
const { rng } = $noise;

function puffAtlas() { // 2×2: kouř, záře, jiskra, prstenec
  const S = 512, h = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = rng(9);
  const rad = (x, y, R, a, v = 255) => { const q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgba(${v},${v},${v},${a})`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2); };
  for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 72; rad(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 22 + r() * 32, 0.2, 150 + r() * 105 | 0); }
  g.save(); g.beginPath(); g.rect(h, 0, h, h); g.clip(); rad(384, 128, 126, 0.55); rad(384, 128, 60, 0.7); rad(384, 128, 22, 1); g.restore();
  for (let i = 0; i < 130; i++) { const a = r() * 6.28, d = Math.pow(r(), 0.8) * 108; rad(128 + Math.cos(a) * d, 384 + Math.sin(a) * d, 1.5 + r() * r() * 11, 0.25 + r() * 0.5); } rad(128, 384, 100, 0.28);
  g.save(); g.beginPath(); g.rect(h, h, h, h); g.clip(); const q = g.createRadialGradient(384, 384, 70, 384, 384, 126); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.75, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(h, h, h, h); g.restore();
  const t = new THREE.CanvasTexture(c); t.flipY = false; return t;
}
const VS = /* glsl */`
  attribute vec3 iP; attribute vec4 iD; attribute vec4 iC; varying vec2 vU,vQ; varying vec4 vC; varying float vF; varying vec3 vW; varying float vT,vS;
  ${FOG_GLSL}
  void main(){ float s=sin(iD.y),c=cos(iD.y); vec2 q=mat2(c,s,-s,c)*position.xy*iD.x; vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
    vec3 w=iP; if(iD.w>.5) w+=vec3(q.x,0.,q.y); else w+=R*q.x+Up*q.y;
    vW=w; vS=iD.w>.5?0.:iD.x*.28; vQ=q/max(iD.x,.001)*2.; vT=iD.z; vU=(position.xy+.5)*.5*.98+.005+vec2(mod(iD.z,2.),floor(iD.z*.5))*.5; vC=iC; vF=fogAmount(w); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
class Pool {
  constructor(scene, tex, add, max) {
    this.max = max; this.list = []; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position);
    const a = (n) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); b.setUsage(THREE.DynamicDrawUsage); return b; };
    g.setAttribute('iP', (this.P = a(3))); g.setAttribute('iD', (this.D = a(4))); g.setAttribute('iC', (this.C = a(4))); this.g = g; g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ uniforms: { ...U, map: { value: tex } }, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, vertexShader: VS,
      fragmentShader: `varying vec2 vU,vQ; varying vec4 vC; varying float vF; varying vec3 vW; varying float vT,vS; uniform sampler2D map; ${FOG_GLSL}
        void main(){ vec4 t=texture2D(map,vU); float a=t.a*vC.a; if(vS>0.) a*=smoothstep(0.,vS,vW.y); /* měkký přechod do hladiny */ if(a<.004) discard; ${add ? 'gl_FragColor=vec4(vC.rgb*t.rgb,a*(1.-vF));' : `
          vec3 n=vec3(vQ,sqrt(max(0.,1.-dot(vQ,vQ)))); vec3 wn=n.x*vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])+n.y*vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])+n.z*vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
          float l=.35+.65*max(dot(wn,uSunDir)*.6+.4,0.); float bk=pow(max(dot(normalize(vW-cameraPosition),uSunDir),0.),4.)*(1.-t.a*.7);
          vec3 c=vC.rgb*(.45+.75*t.r)*(uSunCol*.24*(l+bk)+uFogCol*.55+.04); vec3 f=fogColor3(normalize(vW-cameraPosition)); gl_FragColor=vec4(mix(c,f,vF),a);`} }` });
    this.m = new THREE.Mesh(g, m); this.m.frustumCulled = false; this.m.renderOrder = add ? 81 : 80; scene.add(this.m);
  }
  add(o) { if (this.list.length < this.max) this.list.push(o); }
  update(dt) {
    const L = this.list, P = this.P.array, D = this.D.array, C = this.C.array; let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.t += dt; if (p.t >= p.life) continue; L[n] = p;
      const k = p.t / p.life, dr = Math.exp(-(p.drag || 0) * dt); p.vx *= dr; p.vy = p.vy * dr - (p.g || 0) * dt; p.vz *= dr; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += (p.vr || 0) * dt;
      if (p.y < 0.1 && p.g) { p.y = 0.1; p.vy = 0; }
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z; D[n * 4] = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k)); D[n * 4 + 1] = p.r; D[n * 4 + 2] = p.f; D[n * 4 + 3] = p.flat ? 1 : 0;
      const a = p.a * Math.min(1, (1 - k) * 1.6) * (p.in ? Math.min(1, k / p.in) : 1); C[n * 4] = p.cr; C[n * 4 + 1] = p.cg; C[n * 4 + 2] = p.cb; C[n * 4 + 3] = a; n++;
    }
    L.length = n; this.g.instanceCount = n; for (const b of [this.P, this.D, this.C]) { b.clearUpdateRanges(); b.addUpdateRange(0, n * b.itemSize); b.needsUpdate = true; }
  }
}
/** Pás natočený ke kameře (kondenzační stopy, kouř raket) nebo ležící na vodě. */
class Ribbon {
  constructor(scene, n, width, color, alpha, { flat = false, add = true, grow = 0, order = 79 } = {}) {
    Object.assign(this, { n, width, flat, grow, pts: [], alpha }); this.scene = scene;
    const g = new THREE.BufferGeometry(); this.p = new Float32Array(n * 6); this.a = new Float32Array(n * 2); const uv = new Float32Array(n * 4), ix = [];
    for (let i = 0; i < n; i++) { uv.set([0, i, 1, i], i * 4); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.a, 1)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, c: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float aA; varying float A; varying vec2 vU; varying vec3 vW; void main(){ A=aA; vU=uv; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: `varying float A; varying vec2 vU; varying vec3 vW; uniform vec3 c; uniform sampler2D uNoise; ${FOG_GLSL} void main(){ float e=1.-abs(vU.x*2.-1.); ${flat ? 'float n=texture2D(uNoise,vW.xz*.09).b*.6+texture2D(uNoise,vW.xz*.31).b*.5; float a=A*smoothstep(0.,.9,e)*smoothstep(.40,.88,n+A*.16)*.85;' : 'float a=A*e*e;'} gl_FragColor=vec4(c*(uSunCol*.12+uFogCol*.6+.15),a*(1.-fogAmount(vW))); }` }));
    this.m.frustumCulled = false; this.m.renderOrder = order; scene.add(this.m);
  }
  push(x, y, z, a = 1) { this.pts.unshift({ x, y, z, a, t: 0 }); if (this.pts.length > this.n) this.pts.pop(); }
  update(dt, cam, life) {
    const q = this.pts; for (const p of q) p.t += dt; while (q.length && q[q.length - 1].t > life) q.pop();
    const n = q.length, P = this.p, D = Ribbon.D, S = Ribbon.S;
    for (let i = 0; i < n; i++) {
      const p = q[i], b = q[Math.min(n - 1, i + 1)], a = q[Math.max(0, i - 1)]; D.set(a.x - b.x, a.y - b.y, a.z - b.z);
      if (this.flat) S.set(-D.z, 0, D.x); else S.set(cam.x - p.x, cam.y - p.y, cam.z - p.z).cross(D); S.normalize().multiplyScalar(this.width * 0.5 + this.grow * p.t);
      P[i * 6] = p.x - S.x; P[i * 6 + 1] = p.y - S.y; P[i * 6 + 2] = p.z - S.z; P[i * 6 + 3] = p.x + S.x; P[i * 6 + 4] = p.y + S.y; P[i * 6 + 5] = p.z + S.z; this.a[i * 2] = this.a[i * 2 + 1] = this.alpha * p.a * (1 - p.t / life) * (this.flat ? Math.min(1, p.t * 7) : 1);
    }
    this.m.geometry.setDrawRange(0, Math.max(0, n - 1) * 6); this.m.geometry.attributes.position.needsUpdate = true; this.m.geometry.attributes.aA.needsUpdate = true;
  }
  clear() { this.pts.length = 0; }
  dispose() { this.scene.remove(this.m); this.m.geometry.dispose(); this.m.material.dispose(); }
}
Ribbon.D = new THREE.Vector3(); Ribbon.S = new THREE.Vector3();

const R = (a = 1) => (Math.random() - 0.5) * 2 * a, r01 = Math.random;
class FX {
  constructor(scene, debrisGeo, debrisMat) {
    this.scene = scene; const t = puffAtlas(); this.smoke = new Pool(scene, t, false, 1400); this.glow = new Pool(scene, t, true, 1600);
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight('#ffa050', 0, 170, 1.6); scene.add(l); return l; }); this.li = 0;
    this.deb = new THREE.InstancedMesh(debrisGeo, debrisMat, 160); this.deb.frustumCulled = false; this.deb.castShadow = true; scene.add(this.deb); this.dl = []; this.o = new THREE.Object3D();
    // částice prostředí: pyl, prach, světlušky, sníh, žhavý popel
    const N = 1500, p = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) p[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.amb = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, uB: { value: 0 }, uA: { value: 0 }, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime,uB,uPx; varying float a; varying vec3 c; ${FOG_GLSL} void main(){ vec3 B=vec3(130.,52.,170.); vec3 d=uB<2.5?vec3(1.2,.5,0.):uB<3.5?vec3(-3.,-7.,2.):vec3(3.,5.,0.); vec3 p=position*B+d*uTime+vec3(sin(uTime*.9+position.y*40.),cos(uTime*.7+position.x*50.),sin(uTime+position.z*30.))*1.6; vec3 o=cameraPosition-vec3(65.,22.,155.); p=mod(p-o,B)+o; vec4 m=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; float z=-m.z; float s=uB<.5?.14:uB<1.5?.12:uB<2.5?.22:uB<3.5?.20:.18; gl_PointSize=clamp(s*uPx/z,1.,14.); a=smoothstep(2.,14.,z)*smoothstep(150.,70.,z)*step(.1,p.y);
        if(uB<.5) c=uSunCol*.22; else if(uB<1.5) c=uSunCol*.035; else if(uB<2.5) c=vec3(1.6,2.2,.35)*(.15+pow(max(0.,sin(uTime*2.+position.x*99.)),3.)*2.); else if(uB<3.5) c=vec3(.5,.62,.8); else c=vec3(4.,1.,.15)*(.55+.45*sin(uTime*6.+position.y*80.)); }`,
      fragmentShader: 'varying float a; varying vec3 c; uniform float uA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(c,a*uA*smoothstep(.5,.1,d)); }' }));
    this.amb.frustumCulled = false; this.amb.renderOrder = 78; scene.add(this.amb);
  }
  sm(x, y, z, vx, vy, vz, life, s0, s1, c, a, o = {}) { this.smoke.add({ x, y, z, vx, vy, vz, life, s0, s1, r: r01() * 6.28, vr: R(0.8), f: 0, cr: c[0], cg: c[1], cb: c[2], a, t: 0, ...o }); }
  gl(x, y, z, vx, vy, vz, life, s0, s1, c, a, o = {}) { this.glow.add({ x, y, z, vx, vy, vz, life, s0, s1, r: r01() * 6.28, f: 1, cr: c[0], cg: c[1], cb: c[2], a, t: 0, ...o }); }
  light(x, y, z, i, c = '#ffa050') { const l = this.lights[this.li++ % 2]; l.position.set(x, y, z); l.color.set(c); l.intensity = i; }
  explode(x, y, z, k = 1, vz = 0) {
    this.light(x, y + 3, z, 3500 * k); this.gl(x, y, z, 0, 0, vz, 0.22, 10 * k, 38 * k, [6, 4, 2.2], 1); this.gl(x, y, z, 0, 0, vz, 0.5, 5 * k, 34 * k, [2, 0.9, 0.4], 0.6, { f: 3 });
    for (let i = 0; i < 16 * k + 5; i++) { const s = 15 * k; this.gl(x + R(2 * k), y + R(2 * k), z + R(2 * k), R(s), R(s) + 5, R(s) + vz, 0.35 + r01() * 0.6, 3 * k, (7 + r01() * 7) * k, i % 3 ? [3.4, 1.15, 0.22] : [4, 2.4, 0.9], 0.8, { f: 0, drag: 2.4, vr: R(2) }); }
    for (let i = 0; i < 13 * k + 4; i++) { const s = 9 * k, b = 0.12 + r01() * 0.25; this.sm(x + R(3 * k), y + R(2 * k), z + R(3 * k), R(s), 5 + r01() * 9, R(s) + vz * 0.6, 1.3 + r01() * 1.9, 4 * k, (13 + r01() * 12) * k, [b, b * 0.95, b * 0.9], 0.75, { drag: 1.3, in: 0.12 }); }
    for (let i = 0; i < 22 * k; i++) { const s = 48 * Math.sqrt(k); this.gl(x, y, z, R(s), R(s) + 14, R(s) + vz, 0.5 + r01() * 0.9, 0.9, 0.3, [6, 3, 0.8], 1, { g: 34, drag: 0.6 }); }
    for (let i = 0; i < 9 * k; i++) this.dl.push({ x, y, z, vx: R(26), vy: 8 + r01() * 24, vz: R(26) + vz, a: r01() * 6, b: r01() * 6, w: R(12), s: (0.5 + r01() * 1.3) * k, t: 0 });
    if (y < 9) this.splash(x, z, 1.5 * k);
  }
  splash(x, z, k = 1) {
    this.sm(x, 0.35, z, 0, 0, 0, 1.6, 5 * k, 30 * k, [1.4, 1.4, 1.4], 0.5, { f: 3, flat: 1, vr: 0 });
    for (let i = 0; i < 12 * k; i++) this.sm(x + R(2 * k), 0.5, z + R(2 * k), R(7 * k), (10 + r01() * 19) * Math.sqrt(k), R(7 * k), 0.8 + r01() * 0.7, 1.6 * k, 6.5 * k, [1.5, 1.55, 1.6], 0.65, { f: i % 3 ? 0 : 2, g: 28, drag: 0.5 });
  }
  spark(x, y, z, c = [5, 3.2, 1.2]) { this.gl(x, y, z, 0, 0, 0, 0.09, 4.5, 6, c, 1); for (let i = 0; i < 5; i++) this.gl(x, y, z, R(24), R(24) + 6, R(24), 0.25 + r01() * 0.25, 0.7, 0.2, c, 1, { g: 30 }); }
  update(dt, look) {
    this.smoke.update(dt); this.glow.update(dt); for (const l of this.lights) l.intensity *= Math.exp(-7 * dt);
    let n = 0; const o = this.o; this.dl = this.dl.filter((d) => (d.t += dt) < 2.6 && d.y > -2); if (this.dl.length > 160) this.dl.splice(0, this.dl.length - 160);
    for (const d of this.dl) { d.vy -= 30 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.a += d.w * dt; d.b += d.w * 0.7 * dt; o.position.set(d.x, d.y, d.z); o.rotation.set(d.a, d.b, 0); o.scale.setScalar(d.s); o.updateMatrix(); this.deb.setMatrixAt(n++, o.matrix); }
    this.deb.count = n; this.deb.instanceMatrix.needsUpdate = true;
    const u = this.amb.material.uniforms, B = BIOMES[look.t > 0.5 ? look.j : look.i].ptype; u.uB.value = B; u.uA.value = Math.min(1, Math.abs(look.t - 0.5) * 3) * (look.i === look.j ? 1 : 1);
  }
  clear() { this.smoke.list.length = this.glow.list.length = 0; this.dl.length = 0; }
}

/* Hejno volavek */
class Birds {
  constructor(scene) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1.3, 0, 0, 0.7, 2.6, 0, 0.1, 0, 0, -1.3, -2.6, 0, 0.1, 0, 0, 0.7, -0.14, 0, 0.4, 0.14, 0, 0.4, 0, 0, 2], 3));
    const N = 22, off = new Float32Array(N * 4); for (let i = 0; i < N; i++) off.set([R(26), R(7), R(24), r01() * 6.28], i * 4);
    const ig = new THREE.InstancedBufferGeometry(); ig.setAttribute('position', g.attributes.position); ig.setAttribute('o', new THREE.InstancedBufferAttribute(off, 4)); ig.instanceCount = N;
    this.m = new THREE.Mesh(ig, new THREE.ShaderMaterial({ uniforms: { ...U, uP: { value: new THREE.Vector3(0, -99, 0) } }, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 o; uniform vec3 uP; uniform float uTime; varying vec3 vW; varying float s; void main(){ vec3 p=position; float f=sin(uTime*9.+o.w); p.y+=abs(p.x)*f*.55; p.x*=1.-.15*abs(f); s=.75+.25*f; vW=p+uP+o.xyz+vec3(sin(uTime*.6+o.w)*3.,sin(uTime*.8+o.w*2.)*1.5,0.); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }',
      fragmentShader: `varying vec3 vW; varying float s; ${FOG_GLSL} void main(){ gl_FragColor=vec4(applyFog((uFogCol*.6+uSunCol*.16+.05)*s,vW),1.); }` }));
    this.m.frustumCulled = false; scene.add(this.m); this.p = this.m.material.uniforms.uP.value; this.v = new THREE.Vector3(); this.on = false;
  }
  spawn(x, y, z) { this.p.set(x, y, z); this.v.set(R(8), 1.5, -18); this.on = true; }
  update(dt, pz) { if (!this.on) return; this.p.addScaledVector(this.v, dt); const near = pz - this.p.z; if (near < 170) { this.v.y += 14 * dt; this.v.x += Math.sign(this.v.x || 1) * 16 * dt; } if (near < -60) this.on = false; }
}

return { Ribbon, FX, Birds };
})();

const $perf = (() => {
/** Měří skutečný čas grafické karty. Kde to prohlížeč neumí, vrací `ok = false`. */
class GpuTimer {
  constructor(gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.ok = !!this.ext; this.wait = []; this.free = []; this.cur = null; }
  begin() { if (!this.ok || this.wait.length > 6) return; this.cur = this.free.pop() || this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.cur); }
  end() { if (!this.cur) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.wait.push(this.cur); this.cur = null; }
  poll(out) {
    const gl = this.gl; if (!this.ok || !this.wait.length) return; const bad = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.wait.length && gl.getQueryParameter(this.wait[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.wait.shift(), v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.free.push(q); if (!bad && v > 0.2 && v < 300) out(v); }
  }
}
const MIN = 0.6, WIN = 60, LATE = 21;
/**
 * Hlídá plynulost: když se snímky opožďují proti 60 Hz, ubere vnitřní rozlišení, a když je klid, zkusí ho vrátit.
 * Rozhodují skutečné rozestupy snímků. Čas GPU jen určuje velikost kroku, protože úsporný takt ho umí nafouknout.
 * Pokud ubírání nepomáhá, brzdí něco jiného (třeba prohlížeč omezený na 30 Hz) a vrátí se plná ostrost.
 * `set(k)` nastaví rozlišení, `worse()` zkusí nižší kvalitu, když samo rozlišení nestačí.
 */
class Pacer {
  constructor(set, worse) { Object.assign(this, { set, worse, k: 1, a: [], g: [], calm: 0, wait: 5, warm: 0, from: 0, cap: 0, raised: false }); }
  reset(now, ms = 1500) { this.a.length = this.g.length = 0; this.warm = now + ms; }
  /** Nová kvalita nebo velikost okna: začít s čistým štítem. */
  fresh(now) { this.k = 1; this.calm = this.from = this.cap = 0; this.wait = 5; this.raised = false; this.reset(now); }
  to(k, now) { this.k = Math.round(Math.max(MIN, Math.min(1, k)) * 40) / 40; this.set(this.k); this.reset(now, 400); }
  gpu(v) { if (this.g.length < 200) this.g.push(v); }
  frame(ms, now) {
    if (now < this.warm) { this.g.length = 0; return; } this.a.push(ms); if (this.a.length < WIN) return;
    const avg = this.a.reduce((x, y) => x + y) / WIN, late = this.a.filter((v) => v > LATE).length / WIN, gpu = this.g.length > 9 ? this.g.sort((x, y) => x - y)[Math.floor(this.g.length * 0.8)] : 0; this.a.length = this.g.length = 0;
    if (this.cap) { if (avg > this.cap * 1.2 && this.k === 1) this.to(MIN, now); if (avg > this.cap * 0.85) return; this.cap = 0; }
    if (late > 0.1) {
      this.calm = 0; if (this.raised) { this.raised = false; this.wait = Math.min(60, this.wait * 2); }
      if (!this.from) this.from = avg; const idle = gpu && gpu < 11.5;
      if (this.k <= MIN || (idle && this.k < 1)) {
        if (idle || avg > this.from * 0.93) { this.cap = avg; this.from = 0; this.to(1, now); } else if (this.k <= MIN && late > 0.3) { this.worse(now); }
      } else this.to(this.k - (gpu ? Math.max(0.05, Math.min(0.25, (gpu - 12.5) * 0.028)) : 0.1), now);
    } else if (late < 0.02) { this.from = 0; if (this.k < 1 && ++this.calm >= (gpu && gpu < 10 ? 3 : this.wait)) { this.calm = 0; this.raised = true; this.to(this.k + 0.05, now); } else if (this.raised && this.calm > 2) this.raised = false; }
  }
}

return { GpuTimer, Pacer };
})();

const $gfx = (() => {
const { initShared, U, FOG_GLSL } = $shared;
const { updateLook, look, BIOMES, blendAt } = $biomes;
const { makeSky } = $sky;
const { Reflection } = $water;
const { Post } = $post;
const { initNature, treeGeometry, leafMaterial, rockGeometry } = $nature;
const { World, bindTerrain, rockMat, fallMat } = $world;
const MODELS = $models;
const { FX, Ribbon } = $fx;
const { GpuTimer, Pacer } = $perf;

/* Grafika hry River Raid 3D. Hra sama (pravidla, srážky, ovládání) je v index.html a tuto vrstvu jen volá. */
const QL = {
  low: { px: 0.8, refl: 0.3, sh: 1024, veg: 0.4, msaa: 0, trees: 0, lod: 160, an: 1 }, medium: { px: 1, refl: 0.4, sh: 2048, veg: 0.7, msaa: 0, trees: 320, lod: 280, an: 2 },
  high: { px: 1.5, refl: 0.5, sh: 2048, veg: 1, msaa: 0, trees: 700, lod: 420, an: 2 }, ultra: { px: 2, refl: 0.6, sh: 4096, veg: 1, msaa: 4, trees: 1100, lod: 800, an: 8 },
};
const WHITE = new THREE.Color('#dfe8ff'), R = (a = 1) => (Math.random() - 0.5) * 2 * a;

function create(parent, terrain, quality, onQuality) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }); parent.appendChild(renderer.domElement);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false; renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, 0.25, 3000); camera.rotation.order = 'YXZ'; scene.add(camera);
  initShared(); initNature(); MODELS.initModels(); bindTerrain(terrain); const GEO = MODELS.GEO;
  const sun = new THREE.DirectionalLight('#fff', 4); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 190, bottom: -190, near: 10, far: 900 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6; scene.add(sun, sun.target);
  const sky = makeSky(renderer, scene), refl = new Reflection(), post = new Post(renderer), world = new World(scene), fx = new FX(scene, GEO.debris, MODELS.modelMat), timer = new GpuTimer(renderer.getContext());
  { const n = GEO.debris.attributes.position.count, c = new Float32Array(n * 3).fill(0.12), m = new Float32Array(n * 3); for (let i = 0; i < n; i++) m.set([0, 0.5, 0.6], i * 3); GEO.debris.setAttribute('color', new THREE.BufferAttribute(c, 3)); GEO.debris.setAttribute('aM', new THREE.BufferAttribute(m, 3)); }
  const trail = [0, 1].map(() => new Ribbon(scene, 60, 0.08, '#ffffff', 0.4, { grow: 0.22 })), wake = new Ribbon(scene, 90, 1.4, '#ffffff', 0.9, { flat: true, add: false, grow: 3.4, order: 62 });
  camera.layers.enable(1); camera.layers.enable(2); scene.traverse((o) => { if (o.isLight) { o.layers.enable(1); o.layers.enable(2); } });

  /* ---------- kvalita ---------- */
  let auto = !quality, Q = null, tick = 0; quality = QL[quality] ? quality : matchMedia('(pointer:coarse)').matches ? 'low' : 'high';
  const setScale = (k) => { post.setScale(k); fx.amb.material.uniforms.uPx.value = post.h; };
  const pacer = new Pacer(setScale, () => { if (auto && quality !== 'low') setQuality(quality === 'ultra' ? 'high' : quality === 'high' ? 'medium' : 'low'); });
  function resize() {
    const pr = Math.min(devicePixelRatio || 1, Q.px), w = Math.max(2, Math.round(innerWidth * pr)), h = Math.max(2, Math.round(innerHeight * pr));
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.setSize(w, h); sky.setSize(w, h); refl.setSize(w * Q.refl, h * Q.refl); camera.aspect = w / h; camera.updateProjectionMatrix(); setScale(pacer.k); tick = 0;
  }
  function setQuality(k, user) {
    quality = k; Q = QL[k]; if (user) auto = false; post.setSamples(Q.msaa);
    for (const [t, a] of [[U.uNoise.value, Q.an], [leafMaterial.map, Math.min(4, Q.an)]]) if (t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; }
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } sun.shadow.mapSize.set(Q.sh, Q.sh); pacer.fresh(performance.now());
    if (world.veg !== Q.veg) { world.veg = Q.veg; if (user) { world.reset(); world.update(dist, Infinity); } } resize(); onQuality?.(k);
  }
  addEventListener('resize', resize);

  /* ---------- drobné materiály ---------- */
  const spot = (stops) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [k, a] of stops) q.addColorStop(k, `rgba(255,255,255,${a})`); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
  const glowTex = spot([[0, 1], [0.2, 0.75], [0.5, 0.22], [1, 0]]), blobTex = spot([[0, 1], [0.55, 0.85], [1, 0]]), rgb = (c) => new THREE.Color(c[0], c[1], c[2]);
  const glowSprite = (c, w = 1, h = w) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: rgb(c) })); s.scale.set(w, h, 1); return s; };
  const tracerMat = (c) => new THREE.MeshBasicMaterial({ color: rgb(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const blobGeo = new THREE.PlaneGeometry(2, 2);
  /** Stín přímo pod strojem: podle něj se odhaduje výška, proto zůstává i vedle skutečných stínů. */
  function makeShadow(sx, sz) {
    const mat = new THREE.MeshBasicMaterial({ map: blobTex, color: 0x01060a, transparent: true, opacity: 0.35, depthWrite: false });
    mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = 'varying vec3 vWPos;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWPos=(modelMatrix*vec4(transformed,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${FOG_GLSL}`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a*=1.-fogAmount(vWPos);'); };
    mat.customProgramCacheKey = () => 'rr-blob'; const m = new THREE.Mesh(blobGeo, mat); m.rotation.x = -Math.PI / 2; m.scale.set(sx * 1.15, sz * 1.15, 1); m.renderOrder = 63; scene.add(m); return m;
  }

  /* ---------- efekty ve velikosti této hry ---------- */
  const FXS = {
    explode: (x, y, z, size = 1) => fx.explode(x, y, z, 0.52 * size),
    splash: (x, z, n = 8) => fx.splash(x, z, Math.min(1.5, 0.12 + n / 15)),
    spark(x, y, z) { fx.gl(x, y, z, 0, 0, 0, 0.09, 2.4, 3.4, [5, 3.2, 1.2], 1); for (let i = 0; i < 4; i++) fx.gl(x, y, z, R(16), R(16) + 5, R(16), 0.2 + Math.random() * 0.2, 0.5, 0.15, [5, 3.2, 1.2], 1, { g: 30 }); },
    dust(x, y, z) { const c = BIOMES[look.t > 0.5 ? look.j : look.i].rock; fx.sm(x, y, z, R(2), 2 + Math.random() * 2, R(2), 0.8, 1, 4, [c.r * 2.4, c.g * 2.4, c.b * 2.4], 0.7); fx.gl(x, y, z, 0, 0, 0, 0.08, 1.2, 2, [4, 2.4, 1], 1); },
    flash: (x, y, z) => fx.gl(x, y, z, 0, 0, 0, 0.07, 1.6, 2.6, [6, 2, 0.8], 1),
    trail: (x, y, z) => fx.sm(x, y, z, 0, 0.5, 0, 0.9, 1, 3.4, [0.7, 0.68, 0.66], 0.6),
    /** Vodní sloup po granátu: výška i šířka odpovídají smrtící zóně. */
    waterBlast(x, z) {
      for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = Math.random() * 3; fx.sm(x + Math.cos(a) * r, 0.5, z + Math.sin(a) * r, Math.cos(a) * (2 + Math.random() * 5), 18 + Math.random() * 22, Math.sin(a) * (2 + Math.random() * 5), 1.2 + Math.random() * 0.9, 2.5, 8 + Math.random() * 6, [1.5, 1.6, 1.7], 0.75, { f: i % 3 ? 0 : 2, g: 22 }); }
      for (let i = 0; i < 18; i++) { const a = Math.random() * 6.28, v = 10 + Math.random() * 10; fx.sm(x, 0.6, z, Math.cos(a) * v, 3 + Math.random() * 4, Math.sin(a) * v, 1 + Math.random() * 0.6, 2, 7, [1.5, 1.6, 1.7], 0.6, { g: 6, drag: 1 }); }
      fx.explode(x, 1.2, z, 0.75);
    },
  };

  /* ---------- snímek ---------- */
  let dist = 0, flash = 0, nextFlash = 2, again = false; const F = new THREE.Vector3(), jetAt = new THREE.Vector3(), hidden = [], T = new THREE.Vector3();
  /** Posune krajinu, světlo a částice o dt. s = { d, x, y, z, jet, flying, speed } */
  function step(dt, s) { s.face.userData.tick(s.speed);
    U.uTime.value += dt; dist = s.d; updateLook(dist); world.update(dist);
    for (const f of world.falls) { const a = f.d - dist; if (a > -20 && a < 420 && Math.random() < dt * 9) fx.sm(f.x + R(1.5), 0.8, -f.d + R(f.w * 0.6), -f.side * 2, 3, 0, 1.6, 2.5, 8, [1.4, 1.4, 1.4], 0.32, { in: 0.2 }); }
    MODELS.flameMat.uniforms.uK.value = Math.max(0.05, Math.min(1, (s.speed - 24) / 51));
    if (s.flying) {
      s.jet.updateMatrixWorld(); trail.forEach((t, i) => { T.set(i ? 4.25 : -4.25, 0.1, 3).applyMatrix4(s.jet.matrixWorld); t.push(T.x, T.y, T.z); });
      const k = Math.max(0, 1 - (s.y - 0.9) / 3.6); if (k > 0 || (wake.pts.length && wake.pts[0].a > 0)) wake.push(s.x, 0.15, s.z + 2, k);
      if (k > 0) for (let i = 0; i < k * dt * 70; i++) { const q = i % 2 ? 1 : -1; fx.sm(s.x + q * 0.9 + R(0.4), 0.4, s.z + 2 + R(2), q * (3 + Math.random() * 6), 3 + Math.random() * 5, -s.speed * 0.3, 0.35 + Math.random() * 0.4, 0.4, 2.4, [1.5, 1.7, 1.8], 0.28 * k, { g: 19 }); }
    }
    for (const t of trail) t.update(dt, camera.position, 0.7); wake.update(dt, camera.position, 1.9); fx.update(dt, look);
    flash *= Math.exp(-9 * dt); if (look.storm > 0.5 && (nextFlash -= dt) < 0) { nextFlash = again ? 4 + Math.random() * 7 : 0.13; again = !again; flash = 0.4 + Math.random() * 0.4; }
    look.env += flash * 2; look.sunI += flash * 2; look.hor.lerp(WHITE, flash * 0.25); look.cloudLit.lerp(WHITE, Math.min(1, flash * 0.7)); look.cloudDark.lerp(WHITE, flash * 0.35);
  }
  /** Palubní přístroje se kreslí až nakonec a v plném rozlišení, aby zůstaly čitelné i při ubrané ostrosti scény. */
  function panel(face, fade) {
    if (!face.parent.parent.visible) return; const m = camera.layers.mask, a = renderer.autoClear; face.material.color.setScalar(fade); camera.layers.set(3); renderer.autoClear = false; renderer.setRenderTarget(null); renderer.clearDepth(); renderer.render(scene, camera); renderer.autoClear = a; camera.layers.mask = m;
  }
  function draw(s, fade = 1) {
    const shade = !tick || tick % 2 === 1, mirror = !tick || tick % 2 === 0; tick++; camera.updateMatrixWorld();
    U.uSunDir.value.copy(look.sun); U.uSunCol.value.copy(look.sunCol).multiplyScalar(look.sunI * 0.62); U.uFogCol.value.copy(look.fog); U.uFogSun.value.copy(look.fogSun).multiplyScalar(1 + 0.12 * look.sunI * (1 - look.star)); U.uFogP.value.set(look.fogD, look.fogK);
    sun.color.copy(look.sunCol); sun.intensity = look.sunI; F.set(s.x, 0, -s.d - 125); const tx = 380 / Q.sh * 4; F.x = Math.round(F.x / tx) * tx; F.z = Math.round(F.z / tx) * tx;
    sun.target.position.copy(F); sun.position.copy(look.sun).setY(Math.max(look.sun.y, 0.16)).normalize().multiplyScalar(430).add(F); sun.target.updateMatrixWorld();
    if (shade) jetAt.copy(s.jet.position); U.uLag.value.copy(jetAt).sub(s.jet.position); 
    sky.update(s.d, U.uTime.value); renderer.info.reset(); timer.begin();
    hidden.length = 0; hidden.push(fx.amb, wake.m); for (const o of world.water) hidden.push(o); if (s.hide) hidden.push(...s.hide.filter((o) => o.visible));
    if (mirror) for (const o of world.treeLayer) { o.geometry = treeGeometry(o.userData.kind, true); if (-o.parent.position.z - s.d > Q.trees) hidden.push(o); }
    sky.mirror(true); refl.render(renderer, scene, camera, mirror, s.jet.visible ? 1 : 0, hidden); sky.mirror(false);
    for (const o of world.treeLayer) o.geometry = treeGeometry(o.userData.kind, -o.parent.position.z - s.d > Q.lod);
    sky.prepass(camera, post.w, post.h); renderer.shadowMap.needsUpdate = shade; post.render(scene, camera, { boost: 0, hurt: 0, fade, wet: 0 }); if (s.face.visible) panel(s.face, fade); timer.end();
  }
  const pace = (ms, now) => { timer.poll((v) => pacer.gpu(v)); if (!document.hidden && ms < 250) pacer.frame(ms, now); };
  /** Nový začátek na jiném místě řeky: krajina hned celá, bez starých stop. */
  function jump(d) { dist = d; for (const t of trail) t.clear(); wake.clear(); fx.clear(); world.update(d, Infinity); }
  /** Předem přeloží shadery, aby se let nezasekl, když se něco objeví poprvé. */
  function warmUp(s) {
    const g = new THREE.Group(), put = (o) => { o.traverse((q) => { q.frustumCulled = false; }); g.add(o); }; camera.updateMatrixWorld(); g.position.set(0, 0, -60).applyMatrix4(camera.matrixWorld); g.scale.setScalar(0.02);
    put(MODELS.makeHeli()); put(MODELS.makeFoe()); put(MODELS.makeFuelPad()); put(MODELS.makeTank()); put(makeBalloon()); put(MODELS.makeBridge(false)); put(makePortal(30, 6, 1, 0)); put(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fallMat)); put(new THREE.Mesh(blobGeo, tracerMat([1, 1, 1])));
    const one = (geo, mat) => { const o = new THREE.InstancedMesh(geo, mat, 1); o.setMatrixAt(0, new THREE.Matrix4()); if (mat === leafMaterial) o.setColorAt(0, new THREE.Color(1, 1, 1)); o.castShadow = o.receiveShadow = true; put(o); };
    one(rockGeometry(), rockMat(0)); for (const k of ['palm', 'broad', 'reed', 'bush', 'pine', 'snowpine', 'dead']) for (const f of [false, true]) one(treeGeometry(k, f), leafMaterial);
    scene.add(g); draw(s); draw(s); scene.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
  }
  const makeBalloon = () => MODELS.makeBalloon(glowSprite([5, 2.4, 0.7]));
  const makePortal = (h, b, seed, z) => { const q = blendAt(-z); return MODELS.makePortal(h, b, seed, rockMat(q.t > 0.5 ? q.j : q.i), terrain.TUN_HALF); };
  setQuality(quality); updateLook(0); sky.update(0, 0, true);
  return { THREE, scene, camera, renderer, fx, world, look, post, pacer, step, draw, pace, jump, warmUp, setQuality, resize, glowSprite, tracerMat, makeShadow, ...FXS, ...MODELS, makeBalloon, makePortal, ready() { pacer.reset(performance.now(), 2500); } };
}

return { create };
})();
return $gfx;
})();
