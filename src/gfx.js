import * as THREE from 'three';
import { initShared, U, FOG_GLSL } from './shared.js';
import { updateLook, look, BIOMES, blendAt } from './biomes.js';
import { makeSky } from './sky.js';
import { Reflection } from './water.js';
import { Post } from './post.js';
import { initNature, treeGeometry, leafMaterial, rockGeometry } from './nature.js';
import { World, bindTerrain, rockMat, fallMat } from './world.js';
import * as MODELS from './models.js';
import { FX, Ribbon } from './fx.js';
import { GpuTimer, Pacer } from './perf.js';

/* Grafika hry River Raid 3D. Hra sama (pravidla, srážky, ovládání) je v index.html a tuto vrstvu jen volá. */
const QL = {
  low: { px: 0.8, refl: 0.3, sh: 1024, veg: 0.4, msaa: 0, trees: 0, lod: 160, an: 1 }, medium: { px: 1, refl: 0.4, sh: 2048, veg: 0.7, msaa: 0, trees: 320, lod: 280, an: 2 },
  high: { px: 1.5, refl: 0.5, sh: 2048, veg: 1, msaa: 0, trees: 700, lod: 420, an: 2 }, ultra: { px: 2, refl: 0.6, sh: 4096, veg: 1, msaa: 4, trees: 1100, lod: 800, an: 8 },
};
const WHITE = new THREE.Color('#dfe8ff'), R = (a = 1) => (Math.random() - 0.5) * 2 * a;

export function create(parent, terrain, quality, onQuality) {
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
