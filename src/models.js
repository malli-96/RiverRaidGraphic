import * as THREE from 'three';
import { patch, U, FOG_GLSL } from './shared.js';
import { displace } from './nature.js';
import { rng } from './noise.js';

/* Jeden materiál pro všechny stroje: barva, svit, kov a drsnost jsou uložené ve vrcholech. */
const machine = (key, lag) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }), {
  key, lag, vPars: 'attribute vec3 aM; varying vec3 vM; varying vec3 vLP;', vMain: 'vM=aM; vLP=position;', fPars: 'varying vec3 vM; varying vec3 vLP;',
  fColor: `vec2 pl=abs(fract(vLP.xz*vec2(.55,.42)+.5)-.5); float ln=smoothstep(.012,.03,min(pl.x,pl.y)); float pn=texture2D(uNoise,vLP.xz*.09+vLP.y*.05).a;
    float hard=step(.05,vM.y)*(1.-step(.001,vM.x)); diffuseColor.rgb*=mix(1.,(.62+.38*ln)*(.80+.36*pn),hard);`,
  fRough: 'metalnessFactor=vM.y; roughnessFactor=clamp(vM.z+(pn-.5)*.25*hard,.04,1.);', // obrysové světlo: cíle musí být poznat i v noci proti tmavé skále
  fEmis: 'totalEmissiveRadiance+=vColor.rgb*vM.x+vColor.rgb*.07+(uFogCol*.9+.05)*pow(1.-clamp(abs(dot(normalize(vWNor),normalize(cameraPosition-vWPos))),0.,1.),2.5)*(1.-step(.001,vM.x));',
});
export const modelMat = machine('model', false); const jetMat = machine('jet', true);
export const glassMat = patch(new THREE.MeshStandardMaterial({ color: '#0a1420', roughness: 0.04, metalness: 0.9, envMapIntensity: 2 }), { key: 'glass', lag: true });

const M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), CC = new THREE.Color();
/** Sloučí díly do jedné geometrie. Díl: [geometrie, {c,g,m,r,p,ro,s}] */
export function assemble(parts) {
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
export const GEO = {};
let blur, disc;
export function initModels() {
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
export const mesh = (g, m = modelMat, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };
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
export function makeHeli() {
  const g = new THREE.Group(), k = new THREE.Group(); k.scale.setScalar(0.88); k.rotation.y = Math.PI; g.add(k); k.add(mesh(GEO.heli));
  const r = mesh(GEO.rotor); r.position.y = 2.65; k.add(r); const d = new THREE.Mesh(blur, disc); d.position.y = 2.65; k.add(d);
  const t = new THREE.Group(), b = mesh(GEO.rotor); b.scale.setScalar(0.17); b.rotation.z = Math.PI / 2; t.position.set(0.25, 1.7, -8.2); t.add(b); k.add(t);
  g.userData.rotor = r; g.userData.tail = t; return g;
}
export const makeGunpod = () => mesh(GEO.gunpod);
export const makeShip = () => { const g = new THREE.Group(); g.add(mesh(GEO.ship)); return g; };
/** Matná plocha s obrázkem (nápis FUEL, výstražné pruhy). */
export function decal(w, h, draw, pw, ph) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph; draw(c.getContext('2d'), pw, ph); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { geo: new THREE.PlaneGeometry(w, h), mat: patch(new THREE.MeshStandardMaterial({ map: t, roughness: 0.75, metalness: 0 })) };
}
let pad, haz;
export function makeFuelPad() {
  pad ||= decal(7.4, 9.3, (g, w, h) => {
    g.fillStyle = '#10262f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff6e8'; g.lineWidth = 6; g.strokeRect(34, 34, w - 68, h - 68);
    g.fillStyle = '#fff6e8'; g.font = '800 190px SairaX, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FUEL', w / 2, h / 2 + 6);
    g.fillStyle = '#ff6a1f'; for (const y of [130, h - 130]) { g.beginPath(); g.moveTo(w / 2, y - 44); g.lineTo(w / 2 + 52, y + 26); g.lineTo(w / 2 - 52, y + 26); g.fill(); }
  }, 512, 640);
  const g = new THREE.Group(); g.add(mesh(GEO.fuel)); const t = new THREE.Mesh(pad.geo, pad.mat); t.rotation.x = -Math.PI / 2; t.position.y = 0.5; t.receiveShadow = true; g.add(t);
  g.userData.beacons = [-3.7, 3.7].flatMap((x) => [-4.7, 4.7].map((z) => { const b = mesh(GEO.beacon, modelMat, false); b.position.set(x, 0.75, z); g.add(b); return b; })); return g;
}
export function makeBalloon(flame) { const g = new THREE.Group(); g.add(mesh(GEO.balloon)); flame.position.y = 2.4; flame.scale.set(1.3, 2.2, 1); g.add(flame); g.userData.flame = flame; return g; }
export function makeTank() { const g = new THREE.Group(), t = pivot(mesh(GEO.turret)); g.add(mesh(GEO.tank)); t.position.y = 1.5; g.add(t); g.userData.turret = t; g.scale.setScalar(1.25); return g; }
export function makeBridge(withTank) {
  const g = new THREE.Group(), bays = []; for (let b = -4; b < 4; b++) { const o = mesh(GEO.bay); o.position.x = b * 10 + 5; g.add(o); bays.push(o); }
  let tank = null; if (withTank) { tank = makeTank(); tank.position.set(0, 25.3, 0); tank.scale.setScalar(0.9); tank.rotation.y = Math.PI / 2; g.add(tank); }
  g.userData.bays = bays; g.userData.tank = tank; return g;
}
const black = new THREE.MeshBasicMaterial({ color: 0x020203, side: THREE.DoubleSide });
/** Skalní portál tunelu: stejný obrys i otvor jako původní, z kamene okolní krajiny. */
export function makePortal(height, bottom, seed, stone, TUN) {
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
export function makeJet() {
  const g = new THREE.Group(), k = new THREE.Group(); k.scale.setScalar(0.58); k.position.z = 0.4; g.add(k); k.add(mesh(GEO.jet, jetMat), mesh(GEO.canopy, glassMat));
  const b = burner([[-1.02, 0], [1.02, 0]], 1), h = new THREE.Group(); h.position.z = 7.05; h.add(b); k.add(h); g.userData.burner = b; g.traverse((o) => o.layers.set(1)); return g;
}
export function makeFoe() {
  const g = new THREE.Group(), k = new THREE.Group(); k.scale.setScalar(0.76); k.rotation.y = Math.PI; g.add(k); k.add(mesh(GEO.foe));
  const b = burner([[0, 0]], 1), h = new THREE.Group(); h.rotation.y = Math.PI; h.position.z = -6.1; h.add(b); k.add(h); g.userData.burner = b; return g;
}
/* Kokpit a příď: kreslí se jen hráčově kameře (vrstva 2), do odrazu ani stínů nepatří */
export function makeCockpit(panelTex) {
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
export const flameMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, uK: { value: 0.5 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 q; varying vec3 vn; varying vec3 vv; uniform float uK,uTime; void main(){ q=position; vec3 p=position; float t=p.z; p.xy*=1.-t*.55+.05*sin(uTime*90.+t*20.); p.z*=(2.+uK*6.5)*(1.+.06*sin(uTime*71.)); vec4 m=modelViewMatrix*vec4(p,1.); vv=normalize(-m.xyz); vn=normalize(normalMatrix*vec3(position.xy,.0)); gl_Position=projectionMatrix*m; }',
  fragmentShader: 'varying vec3 q; varying vec3 vn; varying vec3 vv; uniform float uK,uTime; void main(){ float t=clamp(q.z,0.,1.); float f=abs(dot(normalize(vn),vv)); float a=pow(1.-t,1.6)*(.25+f*f); float dia=.65+.6*pow(max(0.,.5+.5*sin(t*34.-1.)),4.)*(1.-t); vec3 c=mix(mix(vec3(.55,.85,1.),vec3(1.),.4),mix(vec3(.12,.35,1.),vec3(1.,.42,.10),uK),smoothstep(0.,.55,t)); gl_FragColor=vec4(c*a*dia*(2.4+uK*3.),1.); }',
});
