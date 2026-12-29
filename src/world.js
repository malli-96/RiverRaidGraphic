import * as THREE from 'three';
import { n2, ridge, ss, lerp, rng } from './noise.js';
import { BIOMES, blendAt } from './biomes.js';
import { patch, ROCK_GLSL, U, FOG_GLSL } from './shared.js';
import { waterMat } from './water.js';
import { treeGeometry, leafMaterial, rockGeometry } from './nature.js';

/* Tvar řeky a skal určuje hra (riverAt, terrainH, terrainBase). Tady se jen kreslí, aby seděl se srážkami. */
let G = null;
export const bindTerrain = (g) => { G = g; };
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
export const terrainMat = patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
  key: 'terrain',
  vPars: 'attribute vec3 aG,aR,aT; attribute vec4 aP; varying vec3 vG,vR,vT; varying vec4 vP;', vMain: 'vG=aG;vR=aR;vT=aT;vP=aP;',
  fPars: 'varying vec3 vG,vR,vT; varying vec4 vP;\n' + ROCK_GLSL,
  fColor: TERR_F, fRough: 'roughnessFactor=tRough;', fNormal: 'normal=normalize(mat3(viewMatrix)*tN);',
  fEmis: 'totalEmissiveRadiance+=lava*mix(vec3(5.,1.1,.12),vec3(.5,.05,.01),crust)*(.8+.2*sin(uTime*1.7+p_.x*.05))+edge*vec3(.30,.045,.008);',
});
const rockMats = {};
/** Skála pro volně stojící objekty (oblouky, věže, balvany). */
export function rockMat(b) {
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
export const fallMat = new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: `varying vec2 vU; varying vec3 vW; uniform float uTime; uniform sampler2D uNoise; ${FOG_GLSL}
    void main(){ float n=texture2D(uNoise,vec2(vU.x*.35,vU.y*.012-uTime*.30)).b*.6+texture2D(uNoise,vec2(vU.x*.9+.3,vU.y*.03-uTime*.55)).b*.5;
      float e=smoothstep(0.,.25,vU.x)*smoothstep(1.,.75,vU.x); float a=e*smoothstep(.28,.75,n); vec3 c=(uFogCol*.65+uSunCol*.22+.06)*(.65+.7*n); gl_FragColor=vec4(applyFog(c,vW),a*.92); }`,
});

/* ---------- bloky krajiny ---------- */
export const CH = 160;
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

export class World {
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
