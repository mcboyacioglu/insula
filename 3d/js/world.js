// Sahne: arazi, yol yüzeyleri, binalar, duvarlar, ağaçlar, araçlar, gökyüzü.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as X from './textures.js';

const col = h => new THREE.Color(h);
class Build {                    // köşe biriktirici
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  tri(a, b, c, ua, ub, uc, k = [1, 1, 1]) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = c[0] - a[0], y2 = c[1] - a[1], z2 = c[2] - a[2];
    let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.p.push(...a, ...b, ...c); this.u.push(...ua, ...ub, ...uc); for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.c.push(k[0], k[1], k[2]); }
  }
  quad(a, b, c, d, u0, v0, u1, v1, k) { this.tri(a, b, c, [u0, v0], [u1, v0], [u1, v1], k); this.tri(a, c, d, [u0, v0], [u1, v1], [u0, v1], k); }   // a,b alt; c,d üst
  box(cx, cy, cz, w, h, d, k, uv = 1) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy, y1 = cy + h, z0 = cz - d / 2, z1 = cz + d / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, w * uv, h * uv, k); this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, w * uv, h * uv, k);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 0, 0, d * uv, h * uv, k); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 0, 0, d * uv, h * uv, k);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 0, w * uv, d * uv, k); this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, 0, w * uv, d * uv, k);
  }
  geo() {
    const g = new THREE.BufferGeometry(), f = a => new THREE.BufferAttribute(new Float32Array(a), 0);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3)); return g;
  }
}
class Chunks {                   // malzeme × karo başına tek ağ
  constructor(size) { this.s = size; this.m = new Map(); }
  get(mat, x, z) { const k = mat + '|' + Math.floor(x / this.s) + '|' + Math.floor(z / this.s); let b = this.m.get(k); if (!b) this.m.set(k, b = new Build()); return b; }
  add(scene, mats, { cast = true, receive = true } = {}) { for (const [k, b] of this.m) { const m = new THREE.Mesh(b.geo(), mats[k.split('|')[0]]); m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; scene.add(m); } this.m.clear(); }
}
const flatNormals = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };

export class World {
  constructor(d, img, renderer, scene, lite) { Object.assign(this, { d, img, renderer, scene, lite }); this.near = []; this.R = X.rng(11); }
  hz(x, z) {
    const { half, cell, n, h } = this.d, fx = (x + half) / cell, fz = (z + half) / cell, i = Math.max(0, Math.min(n - 1, fx | 0)), j = Math.max(0, Math.min(n - 1, fz | 0)), u = fx - i, v = fz - j, w = n + 1;
    const a = h[j * w + i], b = h[j * w + i + 1], c = h[(j + 1) * w + i], e = h[(j + 1) * w + i + 1];
    return (u >= v ? a + (b - a) * u + (e - b) * v : a + (e - c) * u + (c - a) * v) / 100;
  }
  steps() {
    return [['Gökyüzü', () => this.sky()], ['Arazi', () => this.terrain()], ['Yollar', () => this.roads()], ['Binalar', () => this.buildings()], ['Bahçe duvarları', () => this.walls()], ['Ağaçlar', () => this.trees()], ['Sokak eşyası', () => this.props()]];
  }
  sky() {
    const s = new Sky(), u = s.material.uniforms; s.scale.setScalar(9000);
    const sun = this.sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(-58));   // güneybatı, öğleden sonra
    u.turbidity.value = 2.2; u.rayleigh.value = 1.1; u.mieCoefficient.value = .004; u.mieDirectionalG.value = .8; u.sunPosition.value.copy(sun); u.cloudCoverage.value = .42; u.cloudDensity.value = .45;
    this.skyMesh = s; const env = new THREE.Scene(); u.showSunDisc.value = 0; env.add(s);
    const pm = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pm.fromScene(env, 0, .1, 20000).texture; pm.dispose(); u.showSunDisc.value = 1;
    this.scene.environmentIntensity = .26; this.scene.add(s);
    this.scene.fog = new THREE.FogExp2(0xb4c6d8, .00042);
    const L = this.light = new THREE.DirectionalLight(0xffeccb, 4.6); L.castShadow = true; L.shadow.mapSize.setScalar(this.lite ? 1536 : 2048); const c = L.shadow.camera; c.left = c.bottom = -75; c.right = c.top = 75; c.near = 10; c.far = 420; L.shadow.bias = -.0004; L.shadow.normalBias = .06; L.shadow.intensity = .88;
    this.scene.add(L, L.target, new THREE.HemisphereLight(0xe6e6e2, 0x8a7f60, .75));
  }
  groundCanvas() {
    const S = 2048, [c, g] = X.canvas(S), H = this.d.half, k = S / (2 * H);
    g.fillStyle = '#6f7a45'; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high'; g.filter = 'brightness(1.45) saturate(.75)'; g.globalAlpha = .5; g.drawImage(this.img.ground, 0, 0, S, S); g.filter = 'none'; g.globalAlpha = 1;
    const F = { 0: ['#4d5a30', .75], 1: ['#77964a', .85], 2: ['#5f8f4a', 1], 3: ['#73954a', .9], 4: ['#b98d62', 1], 5: ['#a8916c', .9], 6: ['#8c8a86', 1] };
    for (const q of this.d.land) { const [f, a] = F[q[0]]; g.fillStyle = f; g.globalAlpha = a; g.beginPath(); for (let i = 1; i < q.length; i += 2) g.lineTo((q[i] / 100 + H) * k, (q[i + 1] / 100 + H) * k); g.closePath(); g.fill(); if (q[0] === 2) { g.globalAlpha = .8; g.strokeStyle = '#fff'; g.lineWidth = .5; g.stroke(); } }
    g.globalAlpha = 1; return c;
  }
  terrain() {
    const { d } = this, w = d.n + 1, H = d.half, N = d.n;
    const mk = (n, half, hf, uvS) => { const p = new Float32Array((n + 1) ** 2 * 3), u = new Float32Array((n + 1) ** 2 * 2); for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) { p[k * 3] = -half + i * 2 * half / n; p[k * 3 + 1] = hf(i, j); p[k * 3 + 2] = -half + j * 2 * half / n; u[k * 2] = i / n; u[k * 2 + 1] = 1 - j / n; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; };
    const full = mk(N, H, (i, j) => d.h[j * w + i] / 100), idx = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * w + i; idx.push(a, a + w + 1, a + 1, a, a + w, a + w + 1); }
    full.setIndex(idx); full.computeVertexNormals();
    const map = X.tex(this.groundCanvas(), { repeat: false }), det = X.noise(), mat = new THREE.MeshLambertMaterial({ map, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    mat.onBeforeCompile = s => {
      s.uniforms.det = { value: det }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D det; varying vec3 vW;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat dn = texture2D(det, vW.xz * .37).r * texture2D(det, vW.zx * .061).r * 4.; diffuseColor.rgb *= mix(.62, 1.42, clamp(dn * .55, 0., 1.)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.05, .8), texture2D(det, vW.xz * .013).r * .7);');
    };
    // 8×8 parçaya böl: görüş alanı dışında kalan çizilmesin
    const T = 8, step = Math.ceil(N / T);
    for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
      const ix = []; for (let j = tj * step; j < Math.min(N, (tj + 1) * step); j++) for (let i = ti * step; i < Math.min(N, (ti + 1) * step); i++) { const a = j * w + i; ix.push(a, a + w + 1, a + 1, a, a + w, a + w + 1); }
      const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, full.getAttribute(k)); g.setIndex(ix);
      const b = new THREE.Box3(), v = new THREE.Vector3(); for (const a of ix) b.expandByPoint(v.fromBufferAttribute(full.getAttribute('position'), a)); g.boundingBox = b; g.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.scene.add(m);
    }
    // uzak tepeler, orman, Karadeniz
    const f = d.far, fw = f.n + 1, fs = 2 * f.half / f.n;
    const far = mk(f.n, f.half, (i, j) => { const x = Math.abs(-f.half + i * fs), z = Math.abs(-f.half + j * fs), m = Math.max(x, z); return f.h[j * fw + i] - (m < H + 120 ? 14 : m < H + 260 ? 4 : 0); }), fi = [];
    for (let j = 0; j < f.n; j++) for (let i = 0; i < f.n; i++) { const x = Math.abs(-f.half + (i + .5) * fs), z = Math.abs(-f.half + (j + .5) * fs); if (Math.max(x, z) < H - 60) continue; const a = j * fw + i; fi.push(a, a + fw + 1, a + 1, a, a + fw, a + fw + 1); }
    far.setIndex(fi); far.computeVertexNormals(); const [fc, fg] = X.canvas(512); fg.filter = 'brightness(1.35)'; fg.drawImage(this.img.far, 0, 0, 512, 512); fg.filter = 'none'; fg.globalAlpha = .35; fg.fillStyle = '#4c5c38'; fg.fillRect(0, 0, 512, 512); fg.globalAlpha = 1;
    this.scene.add(new THREE.Mesh(far, new THREE.MeshLambertMaterial({ map: X.tex(fc, { repeat: false }), polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 })));
  }
  surface(s, y, mat, scale) {
    const n = s.v.length / 2, p = new Float32Array(n * 3), u = new Float32Array(n * 2), N = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const x = s.v[i * 2] / 100, z = s.v[i * 2 + 1] / 100; p[i * 3] = x; p[i * 3 + 1] = this.hz(x, z) + y; p[i * 3 + 2] = z; u[i * 2] = x / scale; u[i * 2 + 1] = z / scale; const e = 3, a = this.hz(x + e, z) - this.hz(x - e, z), b = this.hz(x, z + e) - this.hz(x, z - e), l = Math.hypot(a, 2 * e, b); N[i * 3] = -a / l; N[i * 3 + 1] = 2 * e / l; N[i * 3 + 2] = -b / l; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(s.i);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.scene.add(m); return m;
  }
  roads() {
    const { d } = this, M = o => new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0, ...o });
    const asp = M({ map: X.asphalt() }); asp.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= .8 + .45 * texture2D(map, vMapUv * .083).g;'); };
    this.surface(d.path, .04, M({ map: X.dirt() }), 5); this.surface(d.serv, .045, M({ map: X.asphalt('#85827d', 8) }), 7); this.surface(d.road, .05, asp, 8);
    this.surface(d.walk, .15, M({ map: X.pavers() }), 2.6);
    this.surface(d.mark, .058, M({ color: 0xe9e8e2, roughness: .8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 }), 1);
    const C = new Chunks(400), k = [.6, .57, .51];
    for (const q of d.curb) for (let i = 2; i < q.length; i += 2) { const ax = q[i - 2] / 100, az = q[i - 1] / 100, bx = q[i] / 100, bz = q[i + 1] / 100, ya = this.hz(ax, az), yb = this.hz(bx, bz); C.get('c', ax, az).quad([ax, ya, az], [bx, yb, bz], [bx, yb + .15, bz], [ax, ya + .15, az], 0, 0, 1, 1, k); }
    C.add(this.scene, { c: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) }, { cast: false });
  }
  buildings() {
    const { d } = this, C = new Chunks(290), R = this.R, mats = {};
    const F = [0, 1, 2, 3, 4].map(X.facade); F.forEach((f, i) => { mats['f' + i] = new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.rough, roughness: 1, vertexColors: true, envMapIntensity: 1.6 }); });
    mats.roof = new THREE.MeshStandardMaterial({ map: X.roofTiles(), vertexColors: true, roughness: .9, side: THREE.DoubleSide }); mats.plain = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mats.stone = new THREE.MeshLambertMaterial({ map: X.stone(), vertexColors: true }); this.stoneTex = mats.stone.map; mats.rail = new THREE.MeshLambertMaterial({ map: X.rail(), alphaTest: .5, side: THREE.DoubleSide });
    const TINT = ['#fbf8f1', '#f7e9cd', '#ecd5ae', '#e5bf95', '#e9b99a', '#dfcaa9', '#d8d4ca', '#f2dc9c', '#cdb08d', '#f4f1ea'].map(h => col(h).toArray()), ROOF = ['#c4623f', '#b5563a', '#cd7049', '#a94f37', '#bb6644', '#c4623f', '#7a5a4c', '#5b5d63'].map(h => col(h).toArray());
    this.shops = [];
    for (const b of d.bld) {
      const P = []; for (let i = 0; i < b.p.length; i += 2) P.push([b.p[i] / 100, b.p[i + 1] / 100]);
      const n = P.length, cx = P.reduce((s, p) => s + p[0], 0) / n, cz = P.reduce((s, p) => s + p[1], 0) / n, hs = P.map(p => this.hz(p[0], p[1])), lo = Math.min(...hs), g0 = Math.min(lo + 2.2, hs.reduce((a, c) => a + c, 0) / n + .35), fh = b.k === 1 ? 3.5 : b.k === 2 ? 3.6 : b.k === 3 ? 2.5 : 3, top = g0 + b.f * fh;
      const kind = b.k === 1 ? 3 : b.k === 2 ? 4 : b.k === 3 ? 0 : [0, 0, 0, 1, 1, 2][R() * 6 | 0], t = TINT[R() * TINT.length | 0], rc = ROOF[R() * (kind === 1 ? 8 : 7) | 0], W = C.get('f' + kind, cx, cz), pl = C.get('plain', cx, cz), st = C.get('stone', cx, cz);
      const dx = b.d[0] / 100 - cx, dz = b.d[1] / 100 - cz; let best = null;
      for (let i = 0; i < n; i++) {
        // poligon saat yönü: dış normal için sıra (B → A)
        const A = P[(i + 1) % n], B = P[i], ex = B[0] - A[0], ez = B[1] - A[1], L = Math.hypot(ex, ez); if (L < .15) continue;
        const nx = -ez / L, nz = ex / L, bays = L < 1.8 ? 0 : Math.max(1, Math.round(L / 3.3)), o = R() * 4 | 0, u0 = bays ? o / 4 : .002, u1 = bays ? (o + bays) / 4 : .02;
        // alt kat dokunun alt satırı, sonraki katlar üst satır
        for (let f = 0; f < b.f; f++) { const v0 = f ? .5 : 0; W.quad([A[0], g0 + f * fh, A[1]], [B[0], g0 + f * fh, B[1]], [B[0], g0 + (f + 1) * fh, B[1]], [A[0], g0 + (f + 1) * fh, A[1]], u0, v0 + .001, u1, v0 + .499, t); }
        st.quad([A[0], lo - 1, A[1]], [B[0], lo - 1, B[1]], [B[0], g0, B[1]], [A[0], g0, A[1]], 0, 0, L / 3, (g0 - lo + 1) / 3, [.9, .9, .9]);
        const sc = (nx * dx + nz * dz) / (Math.hypot(dx, dz) || 1) * Math.min(L, 9); if (!best || sc > best.sc) best = { sc, A, B, L, nx, nz };
      }
      if (best && b.k === 0 && best.L > 6 && b.f > 1 && R() < .62) {      // yola bakan balkon
        const { A, B, L, nx, nz } = best, w = Math.min(L - 1.6, 3.2 + R() * 3.4), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, D = 1.35, y = g0 + fh, q = (s, e) => [m[0] + ux * s + nx * e, m[1] + uz * s + nz * e], a = q(-w / 2, 0), c = q(w / 2, 0), e = q(w / 2, D), f = q(-w / 2, D), V = (p, h) => [p[0], y + h, p[1]], k = [.93, .92, .89], ra = C.get('rail', cx, cz);
        pl.quad(V(f, -.18), V(e, -.18), V(e, .02), V(f, .02), 0, 0, 1, 1, k); pl.quad(V(a, -.18), V(f, -.18), V(f, .02), V(a, .02), 0, 0, 1, 1, k); pl.quad(V(e, -.18), V(c, -.18), V(c, .02), V(e, .02), 0, 0, 1, 1, k); pl.quad(V(f, .02), V(e, .02), V(c, .02), V(a, .02), 0, 0, 1, 1, k); pl.quad(V(a, -.18), V(c, -.18), V(e, -.18), V(f, -.18), 0, 0, 1, 1, k);
        ra.quad(V(f, 0), V(e, 0), V(e, 1.02), V(f, 1.02), 0, 0, w, 1); ra.quad(V(a, 0), V(f, 0), V(f, 1.02), V(a, 1.02), 0, 0, D, 1); ra.quad(V(e, 0), V(c, 0), V(c, 1.02), V(e, 1.02), 0, 0, D, 1);
      }
      if (b.s && best) b.s.slice(0, Math.max(1, Math.floor(best.L / 4))).forEach((name, i, a) => { const f = (i + .5) / a.length, p = [best.A[0] + (best.B[0] - best.A[0]) * f + best.nx * .12, best.A[1] + (best.B[1] - best.A[1]) * f + best.nz * .12], w = Math.min(4.2, best.L / a.length * .9); this.shops.push({ name, x: p[0], z: p[1], y: g0 + 3.05, a: Math.atan2(best.nx, best.nz), w }); });
      const Q = C.get('roof', cx, cz);
      if (b.r === 1) this.hip(Q, pl, P, top, rc, R);
      else if (b.r === 2) { const [V, I] = b.m, v = i => [V[i * 3] / 100, top - .1 + V[i * 3 + 2] / 100, V[i * 3 + 1] / 100], u = i => [V[i * 3] / 320, V[i * 3 + 1] / 420]; for (let i = 0; i < I.length; i += 3) Q.tri(v(I[i]), v(I[i + 1]), v(I[i + 2]), u(I[i]), u(I[i + 1]), u(I[i + 2]), rc); }
      else {
        const sh = P.map(p => new THREE.Vector2(p[0], p[1])), k = [.62, .61, .59];
        for (const [a, c, e] of THREE.ShapeUtils.triangulateShape(sh, [])) { const v = i => [P[i][0], top, P[i][1]]; pl.tri(v(a), v(e), v(c), [0, 0], [0, 0], [0, 0], k); }
        for (let i = 0; i < n; i++) { const A = P[(i + 1) % n], B = P[i]; pl.quad([A[0], top, A[1]], [B[0], top, B[1]], [B[0], top + .55, B[1]], [A[0], top + .55, A[1]], 0, 0, 1, 1, [.88, .87, .84]); }
      }
      if (b.r && b.k === 0 && R() < .8) { const a = P[0], c = P[n >> 1], f = .36 + R() * .1; pl.box(a[0] + (c[0] - a[0]) * f, top + .6, a[1] + (c[1] - a[1]) * f, .7, 2.1 + R() * .5, .6, [.8, .74, .66]); }
    }
    if (d.mosque) this.mosque(C);
    C.add(this.scene, mats);
  }
  hip(Q, pl, P, y, k, R) {        // dikdörtgen plan: kırma çatı, 55 cm saçak
    let [a, b, c, d] = P; const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len(a, b) < len(b, c)) [a, b, c, d] = [b, c, d, a];
    const L = len(a, b), W = len(b, c), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, vx = (c[0] - b[0]) / W, vz = (c[1] - b[1]) / W, e = .55, q = (s, t) => [a[0] + ux * s + vx * t, a[1] + uz * s + vz * t], hw = W / 2 + e, H = hw * .52, gable = R() < .22 ? 0 : 1;
    const o = [q(-e, -e), q(L + e, -e), q(L + e, W + e), q(-e, W + e)], i0 = gable ? Math.min(hw, L / 2 + e) - e : -e, r0 = q(i0, W / 2), r1 = q(L - i0, W / 2), sl = Math.hypot(hw, H), T = 1 / 3.2, V = (p, h = 0) => [p[0], y - .12 + h, p[1]], ll = L + 2 * e;
    const face = (p1, p2, r2, r1, len, s1, s2) => { const u = len * T, v = sl / 3.6; Q.tri(V(p1), V(p2), V(r2, H), [0, 0], [u, 0], [s2 * T, v], k); if (r1) Q.tri(V(p1), V(r2, H), V(r1, H), [0, 0], [s2 * T, v], [s1 * T, v], k); };
    face(o[1], o[0], r0, r1, ll, i0 + e, ll - i0 - e); face(o[3], o[2], r1, r0, ll, i0 + e, ll - i0 - e);
    if (gable) { face(o[2], o[1], r1, null, W + 2 * e, 0, hw); face(o[0], o[3], r0, null, W + 2 * e, 0, hw); }
    else { const g = [.93, .9, .84], A = q(0, 0), B = q(0, W), C = q(L, 0), D = q(L, W), m0 = q(0, W / 2), m1 = q(L, W / 2); pl.tri(V(B), V(A), V(m0, H), [0, 0], [0, 0], [0, 0], g); pl.tri(V(C), V(D), V(m1, H), [0, 0], [0, 0], [0, 0], g); }
    for (let i = 0; i < 4; i++) { const A = o[(i + 1) % 4], B = o[i]; pl.quad(V(A, -.16), V(B, -.16), V(B, .02), V(A, .02), 0, 0, 1, 1, [.95, .94, .9]); }
    pl.quad(V(o[0], -.15), V(o[1], -.15), V(o[2], -.15), V(o[3], -.15), 0, 0, 1, 1, [.9, .88, .83]);
  }
  mosque(C) {
    const m = this.d.mosque, x = m[0] / 100, z = m[1] / 100, w = m[2], a = Math.atan2(m[6] - m[4], m[5] - m[3]), y = this.hz(x, z), G = new THREE.Group(), st = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: .9 }), ld = new THREE.MeshStandardMaterial({ color: 0x77838c, roughness: .55, metalness: .35 }), glass = new THREE.MeshStandardMaterial({ color: 0x2d3a48, roughness: .2 });
    const add = (g, mt, px, py, pz) => { const q = new THREE.Mesh(g, mt); q.position.set(px, py, pz); q.castShadow = q.receiveShadow = true; G.add(q); return q; };
    add(new THREE.BoxGeometry(w, 8, w), st, 0, 3, 0); add(new THREE.CylinderGeometry(w * .4, w * .42, 1.8, 16), st, 0, 7.8, 0); add(new THREE.SphereGeometry(w * .41, 32, 16, 0, 6.3, 0, Math.PI / 2), ld, 0, 8.6, 0); add(new THREE.CylinderGeometry(.05, .05, 1.8), new THREE.MeshStandardMaterial({ color: 0xd8b04a, metalness: .8, roughness: .3 }), 0, 8.6 + w * .41 + .8, 0);
    for (const s of [-1, 1]) for (const t of [-1, 1]) add(new THREE.SphereGeometry(w * .14, 16, 8, 0, 6.3, 0, Math.PI / 2), ld, s * w * .36, 7, t * w * .36);
    for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) { add(new THREE.BoxGeometry(1, 2.6, .1), glass, i * w * .29, 3.6, s * w / 2); add(new THREE.BoxGeometry(.1, 2.6, 1), glass, s * w / 2, 3.6, i * w * .29); }
    const px = w / 2 + 1.4, pz = -w / 2 + 1; add(new THREE.BoxGeometry(2.4, 6, 2.4), st, px, 2, pz); add(new THREE.CylinderGeometry(.8, .95, 20, 14), st, px, 14, pz); add(new THREE.CylinderGeometry(1.45, .9, 1, 14), st, px, 18.5, pz); add(new THREE.CylinderGeometry(1.45, 1.45, .9, 14, 1, true), st, px, 19.4, pz); add(new THREE.ConeGeometry(.98, 5.5, 14), ld, px, 26.7, pz);
    G.position.set(x, y, z); G.rotation.y = -a; this.scene.add(G);
  }
  walls() {
    const C = new Chunks(290), { d } = this, hedge = [[.86, .95, .8], [1, 1, .9], [.8, .92, .85]], pt = ['#f2ece0', '#e8dcc6', '#ffffff', '#d9d2c6'].map(h => col(h).toArray());
    const run = (mat, q, w, y0, y1, k, s) => { let u = 0; const n = q.length / 2, N = []; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), tx = q[b * 2] - q[a * 2], tz = q[b * 2 + 1] - q[a * 2 + 1], l = Math.hypot(tx, tz) || 1; N.push([-tz / l * w / 2, tx / l * w / 2]); }
      const B = C.get(mat, q[0] / 100, q[1] / 100), at = (i, g, y) => { const x = q[i * 2] / 100, z = q[i * 2 + 1] / 100; return [x + N[i][0] * g, this.hz(x, z) + y, z + N[i][1] * g]; };
      for (let i = 1; i < n; i++) { const L = Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1]) / 100, u1 = u + L / s, v0 = y0 / s, v1 = y1 / s;
        if (w) { B.quad(at(i - 1, 1, y0), at(i, 1, y0), at(i, 1, y1), at(i - 1, 1, y1), u, v0, u1, v1, k); B.quad(at(i, -1, y0), at(i - 1, -1, y0), at(i - 1, -1, y1), at(i, -1, y1), u, v0, u1, v1, k); B.quad(at(i - 1, 1, y1), at(i, 1, y1), at(i, -1, y1), at(i - 1, -1, y1), u, 0, u1, w / s, k); }
        else B.quad(at(i - 1, 0, y0), at(i, 0, y0), at(i, 0, y1), at(i - 1, 0, y1), u, 0, u1, 1, k); u = u1; }
      if (w) for (const [i, g] of [[0, 1], [n - 1, -1]]) B.quad(at(i, -g, y0), at(i, g, y0), at(i, g, y1), at(i, -g, y1), 0, v(y0), w / s, v(y1), k); function v(y) { return y / s; } };
    for (const [st, r, ...q] of d.walls) {
      const h = r / 100;
      if (st === 0) { run('stone', q, .35, -.4, .85 + h * .4, [1, 1, 1], 2.4); run('hedge', q, .75, .8 + h * .4, 1.75 + h * .7, hedge[r % 3], 2); }
      else if (st === 1) { run('plain', q, .25, -.4, .7, pt[r % 4], 1); run('rail', q, 0, .7, 1.75, undefined, 1); if (r % 2) run('hedge', q, .5, .1, 1.5 + h * .4, hedge[r % 3], 2); }
      else if (st === 2) run('hedge', q, .95, -.2, 1.45 + h * .9, hedge[r % 3], 2);
      else { run('stone', q, .3, -.4, .4, [1, 1, 1], 2.4); run('wood', q, .08, .4, 1.8, [1, 1, 1], 1.4); }
    }
    const D = THREE.DoubleSide, L = o => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
    C.add(this.scene, { stone: L({ map: this.stoneTex }), hedge: L({ map: X.leafWall() }), plain: L({}), rail: L({ map: X.rail(), alphaTest: .5, side: D }), wood: L({ map: X.wood() }) });
  }
  // --- ağaçlar: yakında gerçek geometri, uzakta aynı ağacın resmi
  treeGeo(kind, R) {
    const trunk = [], leaf = [], card = (x, y, z, s, cx, cy, cz) => {
      const g = new THREE.PlaneGeometry(s, s); g.rotateZ(R() * 6.3); g.rotateX((R() - .5) * 1.8); g.rotateY(R() * 6.3); g.translate(x, y, z);
      const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.set(p.getX(i) - cx, (p.getY(i) - cy) * 1.1 + 1, p.getZ(i) - cz).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
      const c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const o = Math.min(1, Math.hypot(p.getX(i) - cx, (p.getY(i) - cy) * .9, p.getZ(i) - cz) / 3.4), k = .5 + .62 * o * (.75 + .25 * Math.max(0, (p.getY(i) - cy) / 2)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); leaf.push(g);
    };
    const cyl = (r0, r1, h, x, y, z, rx = 0, rz = 0) => { const g = new THREE.CylinderGeometry(r1, r0, h, 7, 1, true); g.translate(0, h / 2, 0); g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); trunk.push(g); };
    if (kind === 0) { cyl(.2, .13, 3.6, 0, -.3, 0); for (let i = 0; i < 4; i++) cyl(.09, .04, 2.4, 0, 2.7, 0, Math.sin(i * 1.7) * .8, Math.cos(i * 1.7) * .8); for (let i = 0; i < 44; i++) { const a = R() * 6.3, h = R() * 2 - 1, r = Math.sqrt(1 - h * h) * (.55 + R() * .45); card(Math.cos(a) * r * 2.7, 5.1 + h * 2.3, Math.sin(a) * r * 2.7, 2.1 + R() * .9, 0, 4.9, 0); } }
    else if (kind === 1) { cyl(.24, .1, 8, 0, -.3, 0); for (let l = 0; l < 7; l++) { const y = 2.4 + l * 1.15, r = 2.5 * (1 - l / 8.4); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.3 + l; card(Math.cos(a) * r * .62, y + (R() - .5) * .5, Math.sin(a) * r * .62, 1 + r * .72, 0, y - 1, 0); } } }
    else if (kind === 2) { cyl(.12, .08, 1, 0, -.3, 0); for (let i = 0; i < 26; i++) { const f = i / 26, r = .55 * Math.sin(Math.PI * Math.min(1, f * .9 + .16)); const a = R() * 6.3; card(Math.cos(a) * r * .6, .8 + f * 5.6, Math.sin(a) * r * .6, .9 + r * .8, 0, .8 + f * 5.6 - .6, 0); } }
    else for (let i = 0; i < 12; i++) { const a = R() * 6.3, r = R() * .6; card(Math.cos(a) * r, .55 + R() * .6, Math.sin(a) * r, 1 + R() * .4, 0, .2, 0); }
    return { trunk: trunk.length ? mergeGeometries(trunk) : null, leaf: mergeGeometries(leaf) };
  }
  trees() {
    const R = X.rng(77), T = this.d.trees, n = T.length / 4, pos = this.tpos = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) { const x = T[i * 4] / 10, z = T[i * 4 + 1] / 10; pos.set([x, this.hz(x, z) - .08, z, T[i * 4 + 2], T[i * 4 + 3] / 100], i * 5); }
    const lt = [X.leaves(0), X.leaves(1)], bark = new THREE.MeshLambertMaterial({ color: 0x6b5a48 });
    const NEAR = [900, 420, 260, 260], FAR = [15000, 5200, 1700, 900]; this.tree = [];
    for (let k = 0; k < 4; k++) {
      const g = this.treeGeo(k, R), lm = new THREE.MeshLambertMaterial({ map: lt[k === 1 || k === 2 ? 1 : 0], alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, color: [0xd9d3b8, 0xe6e2cc, 0xcfd6b8, 0xdcdcb4][k] });
      lm.onBeforeCompile = s => { flatNormals(s); s.uniforms.time = this.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x + instanceMatrix[3].z; transformed.xz += vec2(sin(time * 1.3 + ph + position.y), cos(time * 1.1 + ph + position.x)) * .035 * max(0., position.y - 1.);'); };
      const mk = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, NEAR[k]); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); return m; };
      const leaf = mk(g.leaf, lm), trunk = g.trunk && mk(g.trunk, bark); leaf.receiveShadow = false;
      // uzak görünüm: ağacı bir kez resme çiz
      const S = 256, rt = new THREE.WebGLRenderTarget(S, S, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }), sc = new THREE.Scene(), bb = new THREE.Box3().setFromBufferAttribute(g.leaf.attributes.position), hh = bb.max.y + .2, ww = Math.max(bb.max.x, bb.max.z, 1), cam = new THREE.OrthographicCamera(-ww, ww, hh, 0, .1, 60); cam.position.set(0, 0, 30);
      sc.add(new THREE.Mesh(g.leaf, new THREE.MeshBasicMaterial({ map: lm.map, alphaTest: .4, side: THREE.DoubleSide, vertexColors: true, color: lm.color }))); if (g.trunk) sc.add(new THREE.Mesh(g.trunk, new THREE.MeshBasicMaterial({ color: 0x4f4236 })));
      const old = new THREE.Color(), oa = this.renderer.getClearAlpha(); this.renderer.getClearColor(old); this.renderer.setClearColor(k === 1 || k === 2 ? 0x1d2b19 : 0x35491f, 0); this.renderer.setRenderTarget(rt); this.renderer.clear(); this.renderer.render(sc, cam); this.renderer.setRenderTarget(null); this.renderer.setClearColor(old, oa);
      const pg = new THREE.PlaneGeometry(ww * 2, hh); pg.translate(0, hh / 2, 0); const fm = new THREE.MeshLambertMaterial({ map: rt.texture, alphaTest: .35, side: THREE.DoubleSide });
      fm.onBeforeCompile = s => { flatNormals(s); s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec2 cd = normalize(cameraPosition.xz - instanceMatrix[3].xz); vec3 objectNormal = normalize(vec3(cd.x * .4 + position.x * cd.y * .12, .9, cd.y * .4 - position.x * cd.x * .12));').replace('#include <begin_vertex>', 'vec3 transformed = vec3(cd.y * position.x, position.y, -cd.x * position.x);'); };
      const far = new THREE.InstancedMesh(pg, fm, FAR[k]); far.count = 0; far.frustumCulled = false; this.scene.add(far);
      this.tree.push({ leaf, trunk, far, cap: NEAR[k], fcap: FAR[k] });
    }
    // yol kenarında ot tutamları
    const cr = [new THREE.PlaneGeometry(.75, .42), new THREE.PlaneGeometry(.75, .42).rotateY(1.57)].map(g => g.translate(0, .19, 0)), gg = mergeGeometries(cr); const gn = gg.attributes.normal; for (let i = 0; i < gn.count; i++) gn.setXYZ(i, 0, 1, 0);
    const gm = new THREE.MeshLambertMaterial({ map: X.grassTuft(), alphaTest: .4, side: THREE.DoubleSide }); gm.onBeforeCompile = flatNormals; this.grass = new THREE.InstancedMesh(gg, gm, 2600); this.grass.count = 0; this.grass.frustumCulled = false; this.grass.receiveShadow = true; this.scene.add(this.grass);
    this.maskPaved();
  }
  maskPaved() {                   // ot nerede çıkabilir: asfalt/kaldırım/bina dışı
    const S = 2320, [c, g] = X.canvas(S), H = this.d.half, k = S / (2 * H); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = '#fff';
    for (const s of [this.d.road, this.d.serv, this.d.walk, this.d.path]) { g.beginPath(); for (let i = 0; i < s.i.length; i += 3) { for (let j = 0; j < 3; j++) { const v = s.i[i + j]; g[j ? 'lineTo' : 'moveTo']((s.v[v * 2] / 100 + H) * k, (s.v[v * 2 + 1] / 100 + H) * k); } } g.fill(); }
    for (const b of this.d.bld) { g.beginPath(); for (let i = 0; i < b.p.length; i += 2) g.lineTo((b.p[i] / 100 + H) * k, (b.p[i + 1] / 100 + H) * k); g.fill(); }
    const a = g.getImageData(0, 0, S, S).data; this.mask = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) this.mask[i] = a[i * 4] > 60 ? 1 : 0; this.maskS = S; this.maskK = k;
  }
  paved(x, z) { const S = this.maskS, i = (x + this.d.half) * this.maskK | 0, j = (z + this.d.half) * this.maskK | 0; return i < 0 || j < 0 || i >= S || j >= S || this.mask[j * S + i]; }
  updateTrees(px, pz) {
    const P = this.tpos, n = P.length / 5, m = new THREE.Matrix4().elements, NR = this.lite ? 55 : 75;
    const cnt = [0, 0, 0, 0], fc = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const o = i * 5, dx = P[o] - px, dz = P[o + 2] - pz, d2 = dx * dx + dz * dz, k = P[o + 3], T = this.tree[k];
      if (d2 > (k === 3 ? 160 ** 2 : 1500 ** 2)) continue;
      const s = P[o + 4], near = d2 < NR * NR && cnt[k] < T.cap, a = near ? (i * 2.399) % 6.283 : 0, c = Math.cos(a) * s, q = Math.sin(a) * s;
      m[0] = c; m[2] = -q; m[8] = q; m[10] = c; m[5] = s * (.92 + (i % 7) * .03); m[1] = m[3] = m[4] = m[6] = m[7] = m[9] = m[11] = 0; m[12] = P[o]; m[13] = P[o + 1]; m[14] = P[o + 2]; m[15] = 1;
      if (near) { T.leaf.instanceMatrix.array.set(m, cnt[k] * 16); T.trunk?.instanceMatrix.array.set(m, cnt[k] * 16); cnt[k]++; }
      else if (fc[k] < T.fcap && (d2 < 700 ** 2 || i % 2)) T.far.instanceMatrix.array.set(m, fc[k]++ * 16);
    }
    this.tree.forEach((T, k) => { T.leaf.count = cnt[k]; T.leaf.instanceMatrix.needsUpdate = true; if (T.trunk) { T.trunk.count = cnt[k]; T.trunk.instanceMatrix.needsUpdate = true; } T.far.count = fc[k]; T.far.instanceMatrix.needsUpdate = true; });
    // otlar: konuma bağlı sabit ızgara
    const st = .8, rad = 25, gx = Math.round(px / st), gz = Math.round(pz / st), N = Math.ceil(rad / st), arr = this.grass.instanceMatrix.array; let c = 0;
    for (let j = -N; j <= N && c < 2600; j++) for (let i = -N; i <= N && c < 2600; i++) { if (i * i + j * j > N * N) continue; const a = gx + i, b = gz + j, h = Math.abs(Math.sin(a * 127.1 + b * 311.7) * 43758.5453) % 1, h2 = h * 97.3 % 1; if (h > .72) continue; const x = (a + h2 - .5) * st, z = (b + h - .5) * st; if (this.paved(x, z)) continue; const s = .4 + h2 * .5, q = c * 16; arr.fill(0, q, q + 16); arr[q] = s; arr[q + 5] = s; arr[q + 10] = s; arr[q + 12] = x; arr[q + 13] = this.hz(x, z); arr[q + 14] = z; arr[q + 15] = 1; c++; }
    this.grass.count = c; this.grass.instanceMatrix.needsUpdate = true;
  }
  // --- arabalar, direkler, tabelalar
  carGeo() {
    // yan profil yumuşatılır, sonra gövde burunda ve tavanda daraltılır
    const prof = (pts, w, b, base) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'catmullrom', .35).getPoints(16), s = new THREE.Shape(); [...base, ...c].forEach((p, i) => s[i ? 'lineTo' : 'moveTo'](p.x ?? p[0], p.y ?? p[1])); const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: true, bevelSize: b * .7, bevelThickness: b, bevelSegments: 2, steps: 4 }); g.translate(0, 0, -(w - 2 * b) / 2); g.rotateY(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = Math.abs(p.getZ(i)) / 2.1, y = p.getY(i); p.setX(i, p.getX(i) * (1 - .09 * z ** 5) * (y > .9 ? 1 - (y - .9) * .34 : 1)); } g.computeVertexNormals(); return g; };
    const body = prof([[2.04, .34], [2.1, .55], [2.02, .72], [1.55, .85], [.98, .93], [0, .95], [-1.2, .96], [-1.85, .95], [-2.06, .82], [-2.1, .5], [-2.03, .34]], 1.78, .1, [[-1.65, .28], [1.65, .28]]), roof = prof([[.42, 1.42], [.1, 1.475], [-.5, 1.485], [-1.0, 1.45], [-1.2, 1.4]], 1.5, .05, [[-1.1, 1.38], [.36, 1.38]]);
    const cab = prof([[1.1, .9], [.8, 1.12], [.42, 1.39], [0, 1.44], [-.6, 1.44], [-1.1, 1.39], [-1.5, 1.14], [-1.78, .92]], 1.62, .05, [[-1.7, .86], [1.0, .86]]), wheel = [], lamp = []; for (const x of [1.28, -1.28]) for (const s of [.74, -.74]) { const g = new THREE.CylinderGeometry(.33, .33, .2, 14); g.rotateZ(Math.PI / 2); g.translate(s, .33, x); wheel.push(g); }
    const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const a = new Float32Array(g.attributes.position.count * 3), k = col(c); for (let i = 0; i < a.length; i += 3) a.set([k.r, k.g, k.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    for (const s of [.62, -.62]) { lamp.push(paint(new THREE.BoxGeometry(.38, .12, .08).translate(s * .92, .68, 2.08), '#fffbe8')); lamp.push(paint(new THREE.BoxGeometry(.36, .14, .08).translate(s * .92, .8, -2.12), '#a5121a')); }
    for (const z of [2.17, -2.18]) lamp.push(paint(new THREE.BoxGeometry(.5, .11, .03).translate(0, .46, z), '#f4f4f4'));
    return { paint: mergeGeometries([paint(body, '#fff'), paint(roof, '#fff')]), dark: mergeGeometries([paint(cab, '#10161c'), ...wheel.map(g => paint(g, '#17181a')), ...[1.28, -1.28].flatMap(z => [.848, -.848].map(x => paint(new THREE.CylinderGeometry(.2, .2, .012, 12).rotateZ(Math.PI / 2).translate(x, .33, z), '#8d9298'))), ...lamp]) };
  }
  props() {
    const { d } = this, g = this.carGeo(), CC = ['#f2f2f0', '#f2f2f0', '#e6e7e8', '#1b1c1f', '#26282c', '#777c82', '#a9adb2', '#8f1d22', '#1f3a66', '#51575e', '#c9c2b4'].map(col);
    const cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .1, envMapIntensity: 1.6 }), dm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, envMapIntensity: 1.1 });
    const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); return m; };
    const list = (a, f) => { const r = []; for (let i = 0; i < a.length; i += 4) r.push(f(a[i] / 100, a[i + 1] / 100, a[i + 2] / 1000, a[i + 3])); return r; };
    this.near.push({ r: this.lite ? 170 : 240, items: list(d.cars, (x, z, a, c) => ({ x, z, a, y: this.hz(x, z) + .08, c: CC[c % CC.length], tilt: this.slope(x, z, a) })), m: [inst(g.paint, cm, 420), inst(g.dark, dm, 420)] });
    this.carParts = { g, cm, dm, CC };
    const pole = mergeGeometries([new THREE.CylinderGeometry(.055, .09, 7, 7).translate(0, 3.5, 0), new THREE.CylinderGeometry(.035, .035, 1.7, 6).rotateX(Math.PI / 2 - .15).translate(0, 7, .8), new THREE.BoxGeometry(.24, .1, .62).translate(0, 7.12, 1.75)]);
    this.near.push({ r: 380, items: list(d.lamps, (x, z, a) => ({ x, z, a, y: this.hz(x, z) })), m: [inst(pole, new THREE.MeshLambertMaterial({ color: 0x70757a }), 420)] });
    const post = new THREE.CylinderGeometry(.035, .035, 2.7, 6).translate(0, 1.35, 0); this.near.push({ r: 200, items: list(d.signs, (x, z, a) => ({ x, z, a, y: this.hz(x, z) })), m: [inst(post, new THREE.MeshLambertMaterial({ color: 0x8c9196 }), 200)] });
    // yazılı tabelalar: yalnız yakındakiler sahnede
    this.labels = [...list(d.signs, (x, z, a, n) => ({ x, z, a, y: this.hz(x, z) + 2.45, w: 1.25, h: .39, r: 85, make: () => X.streetSign(d.names[n]), both: true })), ...this.shops.map((s, i) => ({ ...s, h: s.w * .218, r: 190, make: () => X.shopSign(s.name, i) }))];
    this.lgeo = new THREE.PlaneGeometry(1, 1);
  }
  slope(x, z, a) { const s = Math.sin(a), c = Math.cos(a); return -Math.atan((this.hz(x + s * 1.3, z + c * 1.3) - this.hz(x - s * 1.3, z - c * 1.3)) / 2.6); }
  updateNear(px, pz) {
    const M = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ');
    for (const s of this.near) { let n = 0; const max = s.m[0].instanceMatrix.count; for (const o of s.items) { if (n >= max || (o.x - px) ** 2 + (o.z - pz) ** 2 > s.r ** 2) continue; M.makeRotationFromEuler(E.set(o.tilt || 0, o.a, 0)); M.setPosition(o.x, o.y, o.z); s.m.forEach((m, i) => m.setMatrixAt(n, M)); if (o.c) s.m[0].setColorAt(n, o.c); n++; } s.m.forEach(m => { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }); }
    for (const l of this.labels) {
      const on = (l.x - px) ** 2 + (l.z - pz) ** 2 < l.r ** 2;
      if (on && !l.mesh) { l.mat = new THREE.MeshLambertMaterial({ map: l.make(), side: l.both ? THREE.DoubleSide : THREE.FrontSide }); const m = l.mesh = new THREE.Group(), f = new THREE.Mesh(this.lgeo, l.mat); f.scale.set(l.w, l.h, 1); f.position.z = .045; m.add(f); if (l.both) { const b = f.clone(); b.rotation.y = Math.PI; b.position.z = -.045; m.add(b); } m.position.set(l.x, l.y, l.z); m.rotation.y = l.a; this.scene.add(m); }
      else if (!on && l.mesh) { this.scene.remove(l.mesh); l.mat.map.dispose(); l.mat.dispose(); l.mesh = null; }
    }
  }
  time = { value: 0 };
  update(px, py, pz, t) {
    this.time.value = t; this.skyMesh.material.uniforms.time.value = t; this.skyMesh.position.set(px, 0, pz);
    const q = 150 / 2048 * 4, x = Math.round(px / q) * q, z = Math.round(pz / q) * q; this.light.target.position.set(x, py, z); this.light.position.copy(this.light.target.position).addScaledVector(this.sun, 200); this.light.target.updateMatrixWorld();
    if (!this.last || (px - this.last[0]) ** 2 + (pz - this.last[1]) ** 2 > 144) { this.last = [px, pz]; this.updateTrees(px, pz); this.updateNear(px, pz); }
  }
}
