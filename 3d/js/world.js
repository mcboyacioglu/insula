// Sahne: arazi, yol yüzeyleri, duvarlar, ağaçlar, otlar, sokak eşyası, gökyüzü.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as X from './textures.js';
import { geometry } from './assets.js';
import { Chunks, col, rgb } from './build.js';
import { buildings } from './buildings.js';
import { carGeometry, carMaterials, CARS } from './car.js';
import { Air } from './air.js';
import { fx, pbr, shared, leafLight, leafTone, SUN } from './shade.js';

const smooth = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export class World {
  constructor(d, img, T, renderer, scene, lite) { Object.assign(this, { d, img, T, renderer, scene, lite }); this.near = []; this.R = X.rng(11); }
  hz(x, z) {
    const { half, cell, n, h } = this.d, fx = (x + half) / cell, fz = (z + half) / cell, i = Math.max(0, Math.min(n - 1, fx | 0)), j = Math.max(0, Math.min(n - 1, fz | 0)), u = fx - i, v = fz - j, w = n + 1;
    const a = h[j * w + i], b = h[j * w + i + 1], c = h[(j + 1) * w + i], e = h[(j + 1) * w + i + 1];
    return (u >= v ? a + (b - a) * u + (e - b) * v : a + (e - c) * u + (c - a) * v) / 100;
  }
  steps() { return [['Gökyüzü', () => this.sky()], ['Arazi', () => this.terrain()], ['Yollar', () => this.roads()], ['Binalar', () => buildings(this)], ['Bahçe duvarları', () => this.walls()], ['Ağaçlar', () => this.trees()], ['Otlar', () => { this.grasses(); this.bushes(); }], ['Sokak eşyası', () => this.props()]]; }
  sky() {
    const { T, scene } = this, g = new THREE.SphereGeometry(6000, 48, 32, 0, 6.28319, 0, Math.PI * (.5 + 1 / 24)); T.sky.wrapS = THREE.RepeatWrapping; T.sky.minFilter = THREE.LinearFilter; T.sky.generateMipmaps = false;
    // dokudaki güneş (u = .6) gerçek güneş yönüne çevrilir
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: T.sky } }, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D map; varying vec3 vD; void main(){ vec3 d = normalize(vD); float az = atan(d.z, d.x) - ${Math.atan2(SUN.z, SUN.x).toFixed(4)}; float u = .6 + az / 6.283185; vec2 uv = vec2(u, 1. - acos(clamp(d.y, -1., 1.)) / 3.14159265 / ${(.5 + 1 / 24).toFixed(6)});
        float f = fract(u); vec3 c = textureGrad(map, vec2(f, uv.y), vec2(dFdx(uv.y)), vec2(dFdy(uv.y))).rgb; float s = max(dot(d, vec3(${SUN.toArray().map(v => v.toFixed(4))})), 0.); c = mix(c * vec3(.86, .98, 1.08), vec3(.74, .70, .64), smoothstep(.16, -.01, d.y) * .75); c += vec3(1.4, 1.0, .62) * (pow(s, 90.) * .5 + pow(s, 9.) * .16) + vec3(8., 7., 5.) * smoothstep(.99985, .99995, s); gl_FragColor = vec4(c * 1.35, 1.); }` });
    this.skyMesh = new THREE.Mesh(g, m); this.skyMesh.renderOrder = -1; this.skyMesh.frustumCulled = false; scene.add(this.skyMesh); this.air = new Air(scene, this.lite, this.skyMesh);
    const pm = new THREE.PMREMGenerator(this.renderer); scene.environment = pm.fromEquirectangular(T.env).texture; pm.dispose(); scene.environmentIntensity = .7; scene.environmentRotation.y = 0;
    scene.fog = new THREE.FogExp2(new THREE.Color(.66, .70, .76), .00062); this.sun = SUN;
    const L = this.light = new THREE.DirectionalLight(new THREE.Color(1, .82, .60), 7.6), S = this.lite ? 2048 : 4096, c = L.shadow.camera; this.shR = 62; L.castShadow = true; L.shadow.mapSize.setScalar(S); c.left = c.bottom = -this.shR; c.right = c.top = this.shR; c.near = 90; c.far = 330; L.shadow.bias = -.00014; L.shadow.normalBias = .055; L.shadow.radius = 1.6; scene.add(L, L.target);
    const lm = new THREE.Texture(this.img.light); lm.flipY = false; lm.minFilter = THREE.LinearMipmapLinearFilter; lm.anisotropy = 4; lm.needsUpdate = true; shared.uLM.value = lm; shared.uHalf.value = this.d.half;
  }
  // zemin ağırlıkları: R kuru ot, G orman altı, B toprak; ayrıca ot serpiştirirken okunur
  ground() {
    const S = 1160, H = this.d.half, k = S / (2 * H), [c, g] = X.canvas(S); g.imageSmoothingQuality = 'high'; g.drawImage(this.img.ground, 0, 0, S, S); const A = g.getImageData(0, 0, S, S); g.drawImage(this.img.light, 0, 0, S, S); const B = this.lit = g.getImageData(0, 0, S, S).data; g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    const F = { 0: '#00c000', 1: '#200000', 2: '#0a0000', 3: '#100000', 4: '#4000ff', 5: '#8000a0', 6: '#4000ff' }; for (const q of this.d.land) { g.fillStyle = F[q[0]]; g.beginPath(); for (let i = 1; i < q.length; i += 2) g.lineTo((q[i] / 100 + H) * k, (q[i + 1] / 100 + H) * k); g.closePath(); g.fill(); } const L = g.getImageData(0, 0, S, S).data;
    g.clearRect(0, 0, S, S); g.fillStyle = '#fff'; for (const b of this.d.bld) { g.beginPath(); for (let i = 0; i < b.p.length; i += 2) g.lineTo((b.p[i] / 100 + H) * k, (b.p[i + 1] / 100 + H) * k); g.closePath(); g.lineWidth = 14 * k; g.strokeStyle = '#fff'; g.stroke(); g.fill(); } const [bc, bg] = X.canvas(S / 4); bg.imageSmoothingQuality = 'high'; bg.filter = `blur(${3 * k}px)`; bg.drawImage(c, 0, 0, S / 4, S / 4); g.clearRect(0, 0, S, S); g.drawImage(bc, 0, 0, S, S); const V = g.getImageData(0, 0, S, S).data;
    const o = A.data; for (let i = 0; i < o.length; i += 4) { const r = o[i], gg = o[i + 1], dry = smooth(.86, 1.16, r / Math.max(1, gg)), yard = V[i + 3] / 255; o[i] = Math.max(0, Math.min(1, dry * 1.1 * (1 - yard * .82) + L[i] / 255 * .4)) * 255; o[i + 1] = Math.max(B[i + 2] / 255 * (1 - yard * .7), L[i + 1] / 255 * .7) * 255; o[i + 2] = L[i + 2]; o[i + 3] = 255; }
    g.putImageData(A, 0, 0); this.gw = { p: A.data, S, k }; const t = X.tex(c, { repeat: false, srgb: false }); t.flipY = false; return t;
  }
  weight(x, z) { const { p, S, k } = this.gw, H = this.d.half, i = (Math.min(S - 1, Math.max(0, (z + H) * k | 0)) * S + Math.min(S - 1, Math.max(0, (x + H) * k | 0))) * 4; return [p[i] / 255, p[i + 1] / 255, p[i + 2] / 255]; }
  // göz uyumu: gölgeli sokakta pozlama artar
  exposure(x, z) { const S = 1160, H = this.d.half; let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = Math.max(0, Math.min(S - 1, (x + i * 6 + H) / 2 | 0)), b = Math.max(0, Math.min(S - 1, (z + j * 6 + H) / 2 | 0)), q = (b * S + a) * 4; s += this.lit[q] * .7 + this.lit[q + 1] * .3; } s /= 25 * 255; return .90 + .55 * smooth(.62, .12, s); }
  groundMat(extra = {}) {
    const { T } = this; this.gwT ||= this.ground(); const u = { tW: { value: this.gwT } }; for (const n of ['grass', 'dry', 'forest', 'dirt']) { u['d_' + n] = { value: T[n + '_d'] }; u['n_' + n] = { value: T[n + '_n'] }; }
    return fx(new THREE.MeshStandardMaterial({ roughness: 1, normalMap: T.grass_n, ...extra }), { uniforms: u, lm: '0.', key: 'zemin' + (extra.name || ''),
      pars: `uniform sampler2D tW, d_grass, d_dry, d_forest, d_dirt, n_grass, n_dry, n_forest, n_dirt; vec4 gN;
        vec4 two(sampler2D t, vec2 p, float m){ return mix(texture2D(t, p), texture2D(t, vec2(p.y, -p.x) * .73 + .37), m); }`,
      map: `vec2 wp = vWP.xz; vec4 gW = texture2D(tW, wp / (2. * uHalf) + .5); float gm = smoothstep(.35, .65, vn(wp * .19)), n1 = fbm(wp * .11), n2 = fbm(wp * .9 + 11.);
        ${extra.name === 'refuj' ? 'gW = vec4(.12, 0., 0., 1.);' : ''}
        float wd = smoothstep(.30, .62, gW.r + (n1 - .5) * .75 + (n2 - .5) * .3), wf = smoothstep(.32, .62, gW.g + (n2 - .5) * .45), wt = smoothstep(.35, .6, gW.b + (n2 - .5) * .3);
        vec3 cg = two(d_grass, wp / 2.4, gm).rgb; float lg = dot(cg, vec3(.3, .59, .11)); cg = mix(cg, lg * vec3(.62, .98, .26), .82) * mix(vec3(.60, .70, .58), vec3(1.02, .98, .80), n1);
        vec3 cd = two(d_dry, wp / 2.6, gm).rgb; cd *= mix(vec3(.80, .74, .50), vec3(1.0, .90, .58), n2) * .80; vec3 cf = two(d_forest, wp / 2.2, gm).rgb * vec3(2.9, 2.7, 1.9); cf = mix(cf, vec3(.085, .115, .035) * mix(.5, 1.5, n1), .45); cf = mix(cf, vec3(.085, .105, .035) * mix(.45, 1.5, n2), smoothstep(45., 160., length(vWP - cameraPosition))); vec3 ct = two(d_dirt, wp / 2.5, gm).rgb * vec3(.85, .76, .62);
        vec3 gc = mix(cg, cd, wd); gc = mix(gc, cf, wf); gc = mix(gc, ct, wt); float nr = smoothstep(420., 30., length(vWP - cameraPosition)); diffuseColor.rgb *= gc;
        gN = mix(two(n_grass, wp / 2.4, 0.), two(n_dry, wp / 2.6, 0.), wd); gN = mix(gN, two(n_forest, wp / 2.2, 0.), wf); gN = mix(gN, two(n_dirt, wp / 2.5, 0.), wt); gN.xy = mix(vec2(.5), gN.xy, nr);`,
      normal: '{ vec2 q = (gN.xy * 2. - 1.) * 1.1; vec3 N0 = normalize(vNormal); normal = normalize(N0 + (viewMatrix * vec4(q.x, 0., -q.y, 0.)).xyz); }', rough: 'roughnessFactor = .75 + .25 * gN.b;' });
  }
  terrain() {
    const { d } = this, w = d.n + 1, H = d.half, N = d.n, mat = this.groundMat({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    const mk = (n, half, hf) => { const p = new Float32Array((n + 1) ** 2 * 3), u = new Float32Array((n + 1) ** 2 * 2); for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) { p[k * 3] = -half + i * 2 * half / n; p[k * 3 + 1] = hf(i, j); p[k * 3 + 2] = -half + j * 2 * half / n; u[k * 2] = i / n; u[k * 2 + 1] = 1 - j / n; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; };
    const full = mk(N, H, (i, j) => d.h[j * w + i] / 100), idx = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * w + i; idx.push(a, a + w + 1, a + 1, a, a + w, a + w + 1); } full.setIndex(idx); full.computeVertexNormals();
    const T = 8, step = Math.ceil(N / T);      // 8×8 parça: görüş alanı dışı çizilmesin
    for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
      const ix = []; for (let j = tj * step; j < Math.min(N, (tj + 1) * step); j++) for (let i = ti * step; i < Math.min(N, (ti + 1) * step); i++) { const a = j * w + i; ix.push(a, a + w + 1, a + 1, a, a + w, a + w + 1); }
      const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, full.getAttribute(k)); g.setIndex(ix); const b = new THREE.Box3(), v = new THREE.Vector3(); for (const a of ix) b.expandByPoint(v.fromBufferAttribute(full.getAttribute('position'), a)); g.boundingBox = b; g.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.scene.add(m);
    }
    const f = d.far, fw = f.n + 1, fs = 2 * f.half / f.n;      // uzak tepeler, orman, Karadeniz
    const far = mk(f.n, f.half, (i, j) => { const x = Math.abs(-f.half + i * fs), z = Math.abs(-f.half + j * fs), m = Math.max(x, z); return f.h[j * fw + i] - (m < H + 120 ? 14 : m < H + 260 ? 4 : 0); }), fi = [];
    for (let j = 0; j < f.n; j++) for (let i = 0; i < f.n; i++) { const x = Math.abs(-f.half + (i + .5) * fs), z = Math.abs(-f.half + (j + .5) * fs); if (Math.max(x, z) < H - 60) continue; const a = j * fw + i; fi.push(a, a + fw + 1, a + 1, a, a + fw, a + fw + 1); }
    far.setIndex(fi); far.computeVertexNormals(); const ft = new THREE.Texture(this.img.far); ft.colorSpace = THREE.SRGBColorSpace; ft.needsUpdate = true;
    this.scene.add(new THREE.Mesh(far, fx(new THREE.MeshStandardMaterial({ map: ft, roughness: 1, envMapIntensity: .8, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }), { key: 'uzak', map: 'float fb = fbm(vWP.xz * .045), fc = fbm(vWP.xz * .16 + 4.); vec3 fo = diffuseColor.rgb; float gr = smoothstep(.0, .05, fo.g - fo.b * 1.02) * step(1., vWP.y); diffuseColor.rgb = mix(fo * .8, mix(vec3(.030, .046, .016), vec3(.105, .125, .045), smoothstep(.25, .75, fc)) * mix(.7, 1.25, fb), max(gr * .85, .25 * step(1., vWP.y)));' })));
  }
  surface(s, y, mat) {
    const n = s.v.length / 2, p = new Float32Array(n * 3), u = new Float32Array(n * 2), N = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const x = s.v[i * 2] / 100, z = s.v[i * 2 + 1] / 100; p[i * 3] = x; p[i * 3 + 1] = this.hz(x, z) + y; p[i * 3 + 2] = z; u[i * 2] = x; u[i * 2 + 1] = z; const e = 3, a = this.hz(x + e, z) - this.hz(x - e, z), b = this.hz(x, z + e) - this.hz(x, z - e), l = Math.hypot(a, 2 * e, b); N[i * 3] = -a / l; N[i * 3 + 1] = 2 * e / l; N[i * 3 + 2] = -b / l; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(s.i);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; this.scene.add(m); return m;
  }
  roads() {
    const { d, T } = this; this.masks(); this.edge = this.edgeTex();
    // asfalt: yama, çatlak, lastik izi ve yağ lekesi gürültüyle; iki ölçekli örnekleme tekrarı gizler
    const asp = (name, tint) => pbr(T, 'asphalt', 3.2, { normalScale: new THREE.Vector2(.8, .8) }, { key: name, map: `vec2 wp = vWP.xz; vec3 a2 = texture2D(map, vec2(vMapUv.y, -vMapUv.x) * .31 + .2).rgb; float n1 = fbm(wp * .16), n2 = fbm(wp * 1.7 + 5.), ed = texture2D(uEd, wp / (2. * uHalf) + .5).r; vec2 ck = wp * mat2(.8, -.6, .6, .8); float cr = min(abs(fract(ck.x / 7.3 + fbm(vec2(ck.y * .55, floor(ck.x / 7.3))) * .34) - .5) * 7.3, abs(fract(ck.y / 11. + fbm(vec2(ck.x * .5, 9.)) * .3) - .5) * 11.);
      diffuseColor.rgb = mix(diffuseColor.rgb, a2, .42) * ${tint} * mix(.78, 1.2, n1) * mix(.9, 1.08, n2); float pt = step(.93, h21(floor(wp / vec2(3.4, 5.2)))); diffuseColor.rgb *= 1. - .13 * pt; float crm = smoothstep(.022, .004, cr) * smoothstep(.5, .66, vn(wp * .13 + 3.)) * smoothstep(45., 8., length(vWP - cameraPosition)); diffuseColor.rgb *= 1. - .5 * crm; float gut = smoothstep(.80, .50, ed + (n2 - .5) * .22); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.095, .085, .070) * (.6 + .8 * n2), gut * .5); for (int k = 0; k < 2; k++) { vec2 lp = wp * (k == 0 ? 9. : 13.) + float(k) * 5.3, lc = floor(lp); float h1 = h21(lc), h2 = h21(lc + 17.); vec2 lq = fract(lp) - .5 - (vec2(h2, h21(lc + 31.)) - .5) * .5; float an = h1 * 40.; lq = mat2(cos(an), -sin(an), sin(an), cos(an)) * lq; float ld = length(lq * vec2(1., 2.3)) - .20 - .1 * h2; float lf = smoothstep(.04, -.04, ld) * step(1. - gut * (.10 + .5 * smoothstep(.5, .75, n1)), fract(h1 * 57.)) * smoothstep(32., 8., length(vWP - cameraPosition)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.16, .085, .03), vec3(.17, .14, .045), h2) * (.6 + .7 * h21(lc + 5.)), lf * .9); }`, pars: 'uniform sampler2D uEd;', uniforms: { uEd: { value: this.edge } }, rough: 'roughnessFactor = clamp(roughnessFactor - .12 * smoothstep(.55, .8, fbm(vWP.xz * .3)), .4, 1.);' });
    this.surface(d.path, .04, pbr(T, 'dirt', 2.4, { color: 0xe6d6ba })); this.surface(d.serv, .045, asp('serv', 'vec3(.62, .61, .60)')); this.surface(d.road, .05, asp('yol', 'vec3(.52, .525, .54)'));
    this.surface(d.walk, .16, pbr(T, 'walk', 2.1, { rot: Math.PI / 4 }, { map: 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.33))), diffuseColor.rgb, .3) * 1.25 + .16; diffuseColor.rgb = mix(vec3(.262, .252, .236), diffuseColor.rgb, .42); { float n3 = fbm(vWP.xz * .5), n4 = fbm(vWP.xz * 3.3 + 8.); diffuseColor.rgb *= mix(.66, 1.1, n3) * mix(.86, 1.08, n4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10, .095, .055), .42 * smoothstep(.56, .8, n3 * .6 + n4 * .45)); }' }));
    this.surface(d.mark, .058, fx(new THREE.MeshStandardMaterial({ color: 0xdedcd3, roughness: .7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 }), { lm: '0.', key: 'cizgi', pars: '\n#define HASM', map: 'float mw = fbm(vWP.xz * 3.1) * .6 + vn(vWP.xz * 23.) * .4; diffuseColor.rgb *= mix(.45, 1., smoothstep(.26, .46, mw)) * .82;' }));
    this.surface(d.med, .17, this.groundMat({ name: 'refuj' }));
    // bordür taşı: ön yüz, pah, üst yüz; 80 cm'de bir derz
    const C = new Chunks(200), H = .165, mat = pbr(T, 'concrete', 1.6, { side: THREE.DoubleSide, vertexColors: true }, { key: 'bordur', map: 'diffuseColor.rgb *= vec3(1.05, 1.06, 1.12) * (1. - .4 * smoothstep(.488, .496, abs(fract(vMapUv.x * 1.6 / .9) - .5))) * mix(.8, 1.1, fbm(vWP.xz * 2.));' });
    for (const [list, inner] of [[d.curb, 0], [d.mcurb, 1]]) for (const q of list) { const n = q.length / 2, P = []; for (let i = 0; i < n; i++) { const p = [q[i * 2] / 100, q[i * 2 + 1] / 100]; if (!i || Math.hypot(p[0] - P.at(-1)[0], p[1] - P.at(-1)[1]) > .03) P.push(p); } let u = 0; if (P.length < 2) continue;
      const N = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }); let vote = 0; for (let i = 0; i < P.length; i++) vote += Math.sign(this.roadAt(P[i][0] - N[i][0] * .7, P[i][1] - N[i][1] * .7) - this.roadAt(P[i][0] + N[i][0] * .7, P[i][1] + N[i][1] * .7)); const g = vote >= 0 ? 1 : -1;
      const at = (i, o, y) => { const x = P[i][0] + N[i][0] * o * g, z = P[i][1] + N[i][1] * o * g; return [x, this.hz(P[i][0], P[i][1]) + y, z]; };
      for (let i = 1; i < P.length; i++) { const L = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), B = C.get('c', P[i][0], P[i][1]), s = (o0, y0, o1, y1, v0, v1) => { const a = at(i - 1, o0, y0), b = at(i, o0, y0), c = at(i, o1, y1), e = at(i - 1, o1, y1); g > 0 ? B.quad(b, a, e, c, u + L, v0, u, v1) : B.quad(a, b, c, e, u, v0, u + L, v1); }; s(0, 0, .015, H - .03, 0, .14); s(.015, H - .03, .05, H + .01, .14, .19); s(.05, H + .01, .19, H + .012, .19, .33); if (inner) s(.19, H + .012, .2, H - .05, .33, .4); u += L; } }
    this.curbs = C.add(this.scene, { c: mat }, { cast: false });
  }
  masks() {                       // yol ve ot maskeleri (1 m)
    const S = 2320, H = this.d.half, k = S / (2 * H), mk = f => { const [c, g] = X.canvas(S); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; f(g); const a = g.getImageData(0, 0, S, S).data, o = new Uint8Array(S * S); for (let i = 0; i < o.length; i++) o[i] = a[i * 4]; return o; };
    const tri = (g, s) => { g.beginPath(); for (let i = 0; i < s.i.length; i += 3) { for (let q = 0; q < 3; q++) { const a = s.i[i + q]; g[q ? 'lineTo' : 'moveTo']((s.v[a * 2] / 100 + H) * k, (s.v[a * 2 + 1] / 100 + H) * k); } } g.fill(); };
    this.mRoad = mk(g => { tri(g, this.d.road); tri(g, this.d.serv); }); this.mPaved = mk(g => { for (const s of ['road', 'serv', 'path', 'walk']) tri(g, this.d[s]); g.lineWidth = 1; for (const b of this.d.bld) { g.beginPath(); for (let i = 0; i < b.p.length; i += 2) g.lineTo((b.p[i] / 100 + H) * k, (b.p[i + 1] / 100 + H) * k); g.closePath(); g.fill(); g.stroke(); } }); this.mMed = mk(g => tri(g, this.d.med));
  }
  edgeTex() {                     // yolun kenarına yumuşak uzaklık: içeride 1, bordürde .5
    const S = 1160, m = this.mRoad, a = new Float32Array(S * S), b = new Float32Array(S * S), o = new Uint8Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const q = j * 2 * 2320 + i * 2; a[j * S + i] = (m[q] + m[q + 1] + m[q + 2320] + m[q + 2321]) / 4; }
    for (let j = 0; j < S; j++) for (let i = 1; i < S - 1; i++) { const q = j * S + i; b[q] = (a[q - 1] + 2 * a[q] + a[q + 1]) / 4; } for (let j = 1; j < S - 1; j++) for (let i = 0; i < S; i++) { const q = j * S + i; o[q] = (b[q - S] + 2 * b[q] + b[q + S]) / 4; }
    const t = new THREE.DataTexture(o, S, S, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  }
  sample(m, x, z) { const S = 2320, i = Math.round(x + this.d.half - .5), j = Math.round(z + this.d.half - .5); return i < 0 || j < 0 || i >= S || j >= S ? 255 : m[j * S + i]; }
  roadAt(x, z) { const S = 2320, fx = x + this.d.half - .5, fz = z + this.d.half - .5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, m = this.mRoad, g = (a, b) => m[Math.max(0, Math.min(S * S - 1, b * S + a))]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; }
  walls() {
    const C = new Chunks(145), { d, T } = this, pt = ['#f6efe1', '#ecdfc6', '#ffffff', '#ddd5c6'].map(rgb), W1 = [1, 1, 1], CAP = [.78, .77, .74]; this.hedge = [];
    const run = (mat, q, w, y0, y1, k, bot = 0) => { let u = 0; const n = q.length / 2, N = []; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), tx = q[b * 2] - q[a * 2], tz = q[b * 2 + 1] - q[a * 2 + 1], l = Math.hypot(tx, tz) || 1; N.push([-tz / l * w / 2, tx / l * w / 2]); }
      const B = C.get(mat, q[0] / 100, q[1] / 100), at = (i, g, y) => { const x = q[i * 2] / 100, z = q[i * 2 + 1] / 100; return [x + N[i][0] * g, this.hz(x, z) + y, z + N[i][1] * g]; };
      for (let i = 1; i < n; i++) { const L = Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1]) / 100, u1 = u + L;
        if (w) { B.quad(at(i - 1, 1, y0), at(i, 1, y0), at(i, 1, y1), at(i - 1, 1, y1), u, y0, u1, y1, k); B.quad(at(i, -1, y0), at(i - 1, -1, y0), at(i - 1, -1, y1), at(i, -1, y1), u1, y0, u, y1, k); B.quad(at(i - 1, 1, y1), at(i, 1, y1), at(i, -1, y1), at(i - 1, -1, y1), u, 0, u1, w, k); if (bot) B.quad(at(i, 1, y0), at(i - 1, 1, y0), at(i - 1, -1, y0), at(i, -1, y0), u, 0, u1, w, k); }
        else B.quad(at(i - 1, 0, y0), at(i, 0, y0), at(i, 0, y1), at(i - 1, 0, y1), u, 0, u1, 1, k); u = u1; }
      if (w) for (const [i, g] of [[0, 1], [n - 1, -1]]) B.quad(at(i, -g, y0), at(i, g, y0), at(i, g, y1), at(i, -g, y1), 0, y0, w, y1, k); };
    const hedge = (q, w, y0, y1, r) => { this.hedgeBody(C, q, w * .8, y0, y1 - .04, r); for (let i = 2; i < q.length; i += 2) { const ax = q[i - 2] / 100, az = q[i - 1] / 100, bx = q[i] / 100, bz = q[i + 1] / 100, L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(L / .34)); for (let j = 0; j < m; j++) { const f = (j + .5) / m, x = ax + (bx - ax) * f, z = az + (bz - az) * f; this.hedge.push([x, this.hz(x, z), z, Math.atan2(bx - ax, bz - az), y0, y1, w, r]); } } };
    for (const [st, r, ...q] of d.walls) {
      const h = r / 100, big = r % 5 < 2 ? 'taş' : 'stone';
      if (st === 0) { const t = .85 + h * .5; run(big, q, .35, -.5, t, W1); run('cap', q, .44, t, t + .07, CAP, 1); hedge(q, .8, t + .02, t + .75 + h * .6, r); }
      else if (st === 1) { run('sıva', q, .24, -.5, .72, pt[r % 4]); run('cap', q, .32, .72, .78, CAP, 1); run('rail', q, 0, .78, 1.75, W1); if (r % 2) hedge(q, .55, .1, 1.45 + h * .4, r); }
      else if (st === 2) hedge(q, .95, -.2, 1.35 + h * .9, r);
      else { run(big, q, .3, -.5, .45, W1); run('cap', q, .36, .45, .5, CAP, 1); run('wood', q, .06, .52, 1.8, W1); }
    }
    const L = { vertexColors: true }, ht = T.leaf_ash; C.add(this.scene, { 'stone': pbr(T, 'stone', 2.4, L), 'taş': pbr(T, 'wall', 2.4, L), 'sıva': pbr(T, 'plaster', 2, L), cap: pbr(T, 'concrete', 1.4, L), wood: pbr(T, 'wood', 1.5, { ...L, color: col(0xffe2c4).multiplyScalar(4.5), roughness: 1, metalness: 0 }), rail: this.mats.rail,
      hedge: fx(new THREE.MeshStandardMaterial({ map: this.hedgeTex(), roughness: .85, vertexColors: true, side: THREE.DoubleSide }), { lm: '.3', key: 'cit', map: leafTone + 'diffuseColor.rgb *= vec3(.92, .95, 1.) * (.55 + .8 * fbm(vec2(vWP.x + vWP.z, vWP.y) * 2.2));', light: '{ float bk = max(dot(-geometryViewDir, directionalLights[0].direction), 0.); reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * .12 * bk; }' }) });
  }
  hedgeBody(C, q, w, y0, y1, r) {    // budanmış ama düzgün olmayan çit: yuvarlak omuz, gürültüyle oynayan yüzey
    const st = this.lite ? 2.2 : 1.1, P = [], H = y1 - y0, wob = (x, z, s) => (Math.sin(x * 1.9 + z * 1.3 + s) + Math.sin(x * .83 - z * 2.3 + s * 2.1) + Math.sin(x * 3.7 + z * 2.9 + s)) / 3; let u = 0;
    for (let i = 2; i < q.length; i += 2) { const ax = q[i - 2] / 100, az = q[i - 1] / 100, bx = q[i] / 100, bz = q[i + 1] / 100, L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(L / st)); if (L < .05) continue; for (let j = i > 2 && P.length ? 1 : 0; j <= m; j++) { const f = j / m; P.push([ax + (bx - ax) * f, az + (bz - az) * f, u + L * f]); } u += L; } if (P.length < 2) return;
    const prof = [[-1, 0, -1, 0], [-1.06, .55, -1, .1], [-.86, .9, -.7, .7], [0, 1, 0, 1], [.86, .9, .7, .7], [1.06, .55, 1, .1], [1, 0, 1, 0]], B = C.get('hedge', P[0][0], P[0][1]), K = prof.length, ids = [];
    P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, y = this.hz(p[0], p[1]), end = i === 0 || i === P.length - 1 ? .72 : 1; let v = 0;
      ids.push(prof.map(([g, h, ng, ny], k) => { const o = g * w / 2 * end + wob(p[0], p[1], k + r) * .07 * (h > 0 ? 1 : .3), yy = y0 + H * h * (h ? end * .1 + .9 : 1) + (h > .5 ? wob(p[0], p[1], r + 5) * .07 : 0), s = 1 + .16 * wob(p[0] + k, p[1], 3); v = k ? v + Math.hypot((g - prof[k - 1][0]) * w / 2, (h - prof[k - 1][1]) * H) : 0; return B.v([p[0] + nx * o, y + yy, p[1] + nz * o], [nx * ng, ny, nz * ng], [p[2], v], [s, s, s]); })); });
    for (let i = 1; i < ids.length; i++) for (let k = 1; k < K; k++) { const a = ids[i - 1][k - 1], b = ids[i][k - 1], c = ids[i][k], e = ids[i - 1][k]; B.i.push(a, c, b, a, e, c); }
    for (const [e, f] of [[0, 1], [ids.length - 1, 0]]) { const a = P[f ? 0 : e - 1], b = P[f ? 1 : e], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, g = f ? -1 : 1, I = ids[e].map((q, k) => B.v(B.p.slice(q * 3, q * 3 + 3), [(b[0] - a[0]) / l * g, .2, (b[1] - a[1]) / l * g], [prof[k][0] * w / 2, prof[k][1] * H], [.9, .9, .9])); for (let k = 2; k < K; k++) f ? B.i.push(I[0], I[k], I[k - 1]) : B.i.push(I[0], I[k - 1], I[k]); }
  }
  hedgeTex() {                    // yaprak dallarını üst üste basarak döşenebilir çit yüzeyi
    const S = 1024, [c, g] = X.canvas(S), R = X.rng(8), l = this.T.leaf_ash.image; g.fillStyle = '#131d0b'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 900; i++) { const f = i / 900, x = R() * S, y = R() * S, s = 150 + R() * 90, a = R() * 6.3; g.filter = 'none'; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { if (x + ox < -s || x + ox > S + s || y + oy < -s || y + oy > S + s) continue; g.save(); g.translate(x + ox, y + oy); g.rotate(a); g.drawImage(l, -s / 2, -s / 2, s, s); g.restore(); } if (i % 90 === 89 && f < .8) { g.fillStyle = 'rgba(10,18,6,.30)'; g.fillRect(0, 0, S, S); } }
    const t = X.tex(c); t.repeat.setScalar(1 / 1.7); return t;
  }
  // --- ağaçlar: yakında tam model, orta uzaklıkta seyrek model, uzakta aynı ağacın ışık alan resmi
  leafMat(tex, tint, o = {}) {
    const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, color: tint, roughness: 1, envMapIntensity: .95 }); if (!this.lite) m.alphaToCoverage = true;
    return fx(m, { flat: true, key: 'yaprak' + (o.key || ''), light: leafLight, map: o.raw ? '' : leafTone, vert: `#ifdef USE_INSTANCING
      { vec3 o0 = instanceMatrix[3].xyz; float ph = o0.x * .7 + o0.z; float hh = max(0., position.y ${o.hedge ? '* 0. + .12' : ''}); transformed.xz += (vec2(sin(time * 1.1 + ph), cos(time * .9 + ph)) * .010 + vec2(sin(time * 3.1 + ph + position.x * 31.), cos(time * 2.7 + position.z * 29.)) * .004) * hh; }
      #endif`, vcolor: `#ifdef USE_INSTANCING
      { float hs = fract(sin(dot(floor(instanceMatrix[3].xz * 3.), vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(hs * 91.7); vColor.rgb *= mix(vec3(.82, .96, .72), vec3(1.05, 1.03, .76), hs) * mix(.82, 1.14, h2); }
      #endif` });
  }
  farForest(N) {                 // sahne sınırının ötesindeki tepeler: uydu renginin yeşil olduğu yere ağaç
    const f = this.d.far, H = this.d.half, w = f.n + 1, s = 2 * f.half / f.n, S = 512, [c, g] = X.canvas(S), R = X.rng(31), o = [], E = 2600; g.drawImage(this.img.far, 0, 0, S, S); const p = g.getImageData(0, 0, S, S).data;
    for (let t = 0; t < N * 6 && o.length < N * 5; t++) { const x = (R() * 2 - 1) * E, z = (R() * 2 - 1) * E, m = Math.max(Math.abs(x), Math.abs(z)); if (m < H + 15) continue; const q = (((z + f.half) / (2 * f.half) * S | 0) * S + ((x + f.half) / (2 * f.half) * S | 0)) * 4; if (p[q + 1] < p[q] * 1.04 || p[q + 1] < p[q + 2] * 1.02) continue;
      const u = (x + f.half) / s, v = (z + f.half) / s, i = u | 0, j = v | 0, a = u - i, b = v - j, h = (I, J) => { const X1 = Math.abs(-f.half + I * s), Z1 = Math.abs(-f.half + J * s), M = Math.max(X1, Z1); return f.h[J * w + I] - (M < H + 120 ? 14 : M < H + 260 ? 4 : 0); }, y = (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; if (y < 3) continue; o.push(x, y - 1, z, R() < .14 ? 2 : R() < .5 ? 0 : 1, 11 + R() * 9); }
    return o;
  }
  trees() {
    const { T, lite } = this, P = this.d.trees, n = P.length / 4, F = this.farForest(lite ? 3500 : 11000), pos = this.tpos = new Float32Array(n * 5 + F.length); for (let i = 0; i < n; i++) { const x = P[i * 4] / 10, z = P[i * 4 + 1] / 10; pos.set([x, this.hz(x, z) - .06, z, P[i * 4 + 2], P[i * 4 + 3] / 10], i * 5); } pos.set(F, n * 5);
    const bark = k => { const t = T['bark_' + k]; t.repeat.set(1, 5); return fx(new THREE.MeshStandardMaterial({ map: t, roughness: 1, vertexColors: true }), { key: 'kabuk' }); }, B = [bark('oak'), bark('pine')], tint = [0xfff6d8, 0xf6ffd0, 0xe4eec4, 0xb4c69c, 0xffffd6].map(h => col(h).multiplyScalar(1.15));
    const C0 = lite ? 10 : 220, C1 = lite ? 420 : 1300, CF = [9000, 9000, 3000, 1600, 1400]; this.tree = [];
    const mk = (g, m, c) => { const q = new THREE.InstancedMesh(g, m, c); q.count = 0; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.scene.add(q); return q; };
    for (let k = 0; k < 5; k++) {
      const M = T.trees[k], leafT = T['leaf_' + M.tex], lm = this.leafMat(leafT, tint[k]), g0 = geometry(M.leaf), g1 = geometry(M.leaf2), b0 = geometry(M.br), b1 = geometry(M.br, true), bm = B[k === 2 || k === 3 ? 1 : 0];
      const e = { L: [mk(g0, lm, C0), mk(g1, lm, C1)], B: [mk(b0, bm, C0), mk(b1, bm, C1)], cap: [C0, C1], fcap: CF[k] };
      // uzak resim: renk ve normal ayrı çizilir, güneş yönüne göre canlı ışıklanır
      const SX = lite ? 256 : 512, SY = SX * 1.5, w = M.rx * 1.04, cam = new THREE.OrthographicCamera(-w, w, 1.03, 0, .1, 60); cam.position.set(0, 0, 30); const sc = new THREE.Scene(), old = new THREE.Color(), oa = this.renderer.getClearAlpha(); this.renderer.getClearColor(old);
      const shot = (nm) => { const rt = new THREE.WebGLRenderTarget(SX, SY, { colorSpace: nm ? THREE.NoColorSpace : THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }); sc.clear();
        const mt = (map, c) => { const q = new THREE.MeshBasicMaterial({ map, alphaTest: map === leafT ? .35 : 0, side: THREE.DoubleSide, vertexColors: true, color: c }); if (nm) q.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNN = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNN;').replace('#include <opaque_fragment>', 'gl_FragColor = vec4(normalize(vec3(vNN.x, vNN.y, abs(vNN.z) + .15)) * .5 + .5, 1.);').replace('#include <colorspace_fragment>', ''); }; q.customProgramCacheKey = () => 'imp' + nm; return q; };
        sc.add(new THREE.Mesh(g0, mt(leafT, 0xffffff)), new THREE.Mesh(b0, mt(bm.map, 0xffffff))); this.renderer.setClearColor(nm ? 0x80c0c0 : k === 2 || k === 3 ? 0x16200f : 0x22301a, 0); this.renderer.setRenderTarget(rt); this.renderer.clear(); this.renderer.render(sc, cam); this.renderer.setRenderTarget(null); return rt.texture; };
      const at = shot(0), nt = shot(1); this.renderer.setClearColor(old, oa); at.anisotropy = 4;
      const pg = new THREE.PlaneGeometry(w * 2, 1.03); pg.translate(0, .515, 0); const fm = new THREE.MeshStandardMaterial({ map: at, alphaTest: .33, side: THREE.DoubleSide, roughness: .85, color: tint[k], envMapIntensity: .95 }); if (!lite) fm.alphaToCoverage = true;
      fx(fm, { flat: true, key: 'uzakagac', uniforms: { nT: { value: nt } }, vpars: 'varying vec2 vCd; varying vec3 vTn;', vnormal: 'objectNormal = vec3(0., 1., 0.);', vert: 'vec2 cd = normalize(cameraPosition.xz - instanceMatrix[3].xz); float fl = fract(instanceMatrix[3].x * 7.13) < .5 ? -1. : 1.; transformed = vec3(cd.y * position.x * fl, position.y, -cd.x * position.x * fl); vCd = cd * vec2(1., 1.); { float hs = fract(sin(dot(floor(instanceMatrix[3].xz * 3.), vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(hs * 91.7); vTn = vec3(fl) ; vTn = mix(vec3(.82, .96, .72), vec3(1.05, 1.03, .76), hs) * mix(.82, 1.14, h2) * (fl > 0. ? 1. : -1.); }',
        pars: 'uniform sampler2D nT; varying vec2 vCd; varying vec3 vTn;', map: leafTone + 'diffuseColor.rgb *= abs(vTn);', normal: '{ vec3 q = texture2D(nT, vMapUv).xyz * 2. - 1.; q.x *= sign(vTn.x); vec3 wn = normalize(vec3(vCd.y, 0., -vCd.x) * q.x + vec3(0., 1., 0.) * q.y + vec3(vCd.x, 0., vCd.y) * q.z); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); }', light: '{ float bk = max(dot(-geometryViewDir, directionalLights[0].direction), 0.); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.05, .5) * directionalLights[0].color * (.03 + .16 * bk * bk * bk); }' });
      const far = e.far = new THREE.InstancedMesh(pg, fm, e.fcap); far.count = 0; far.frustumCulled = false; this.scene.add(far); this.tree.push(e);
    }
  }
  grasses() {
    const { T, lite } = this; this.gR = lite ? 17 : 30; const N = this.gN = lite ? 2600 : 11000, one = (r) => { const g = new THREE.PlaneGeometry(1, 1, 1, 1); g.translate(0, .5, 0); g.rotateY(r); return g; }, g = mergeGeometries([one(0), one(1.05), one(2.1)]); const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0);
    g.setAttribute('aT', this.gA = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4)); T.cards.generateMipmaps = true;
    const m = new THREE.MeshStandardMaterial({ map: T.cards, alphaTest: .3, side: THREE.DoubleSide, roughness: .9 }); if (!lite) m.alphaToCoverage = true;
    fx(m, { flat: true, key: 'ot', lm: '0.', vpars: 'attribute vec4 aT; varying vec4 vT;', vert: `vT = vec4(aT.yzw, position.y); { vec3 o0 = instanceMatrix[3].xyz; float f = 1. - smoothstep(${(this.gR * .68).toFixed(1)}, ${this.gR.toFixed(1)}, distance(o0.xz, uEye.xz)); transformed *= f; transformed.xz += vec2(sin(time * 1.7 + o0.x * .6 + o0.z * .4), cos(time * 1.4 + o0.z * .7)) * .10 * position.y * position.y; }
      vMapUv = vec2((uv.x + aT.x) / 4., uv.y * .985);`, pars: 'varying vec4 vT;', map: 'diffuseColor.rgb *= vT.rgb * mix(.42, 1.15, smoothstep(0., .55, vT.w));', light: '{ float bk = max(dot(-geometryViewDir, directionalLights[0].direction), 0.); reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * .22 * bk * bk; }' });
    this.grass = new THREE.InstancedMesh(g, m, N); this.grass.count = 0; this.grass.frustumCulled = false; this.grass.receiveShadow = true; this.scene.add(this.grass);
    // çit yaprakları
    const hg = []; const R = X.rng(5); for (let i = 0; i < 14; i++) { const p = new THREE.PlaneGeometry(.46, .46); p.rotateZ(R() * 6.3); p.rotateX((R() - .5) * 1.7); p.rotateY(R() * 6.3); const s = i > 9 ? 1 : i % 2 * 2; p.translate((R() - .5) * .6, .12 + (i / 14) * .88, (s - 1) * .42); const nm = p.attributes.normal, po = p.attributes.position, c = new Float32Array(12); for (let v = 0; v < 4; v++) { const q = new THREE.Vector3(po.getX(v) * .3, (po.getY(v) - .45) * 1.1, po.getZ(v) * 1.6).normalize(); nm.setXYZ(v, q.x, q.y, q.z); c.fill(.45 + .55 * Math.max(0, Math.min(1, po.getY(v))), v * 3, v * 3 + 3); } p.setAttribute('color', new THREE.BufferAttribute(c, 3)); hg.push(p); }
    this.hN = lite ? 800 : 3200; this.hedgeM = new THREE.InstancedMesh(mergeGeometries(hg), this.leafMat(T.leaf_ash, col(0xf2ffcf).multiplyScalar(1.1), { hedge: 1, key: 'cit' }), this.hN); this.hedgeM.count = 0; this.hedgeM.frustumCulled = false; this.hedgeM.receiveShadow = this.hedgeM.castShadow = true; this.scene.add(this.hedgeM);
  }
  bushes() {                      // orman kenarı ve ev dibi çalıları; zakkum gibi çiçekli olanlar
    const R = X.rng(23), L = this.bush = [], G = new Map(), put = (x, z, s, f) => { if (this.sample(this.mPaved, x, z) > 40) return; const k = Math.floor(x / 40) + ',' + Math.floor(z / 40), b = [x, this.hz(x, z) - .08, z, s, f, R() * 6.3]; (G.get(k) || G.set(k, []).get(k)).push(b); L.push(b); }, P = this.d.trees; this.bushG = G;
    for (let i = 0; i < P.length; i += 4) { const k = P[i + 2]; if (k === 4) continue; const x = P[i] / 10, z = P[i + 1] / 10, w = this.weight(x, z)[1], n = w > .4 ? 2 : R() < .45 ? 1 : 0; for (let j = 0; j < n; j++) { const a = R() * 6.3, d = 1 + R() * 3; put(x + Math.cos(a) * d, z + Math.sin(a) * d, .7 + R() * (w > .4 ? 1.3 : .6), 0); } }
    for (const b of this.d.bld) { if (b.k) continue; const p = b.p, n = p.length / 2; let ar = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; ar += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; } const sg = ar > 0 ? 1 : -1; for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = p[i * 2] / 100, az = p[i * 2 + 1] / 100, bx = p[j * 2] / 100, bz = p[j * 2 + 1] / 100, l = Math.hypot(bx - ax, bz - az); if (l < 3) continue; for (let s = 1; s < l - .6; s += 1.3 + R() * 2.6) if (R() < .5) { const o = 1 + R() * .7, f = s / l; put(ax + (bx - ax) * f + (bz - az) / l * o * sg, az + (bz - az) * f - (bx - ax) / l * o * sg, .45 + R() * .55, R() < .3 ? 1 + (R() * 3 | 0) : 0); } } }
    const mk = (n, bl) => { const gs = [], Q = X.rng(9); for (let i = 0; i < n; i++) { const a = i * 2.399, h = Math.pow((i + .5) / n, .8), rr = Math.sqrt(1 - h * h * .8), g = new THREE.PlaneGeometry(.62, .62), nx = Math.cos(a) * rr, nz = Math.sin(a) * rr, c = new Float32Array(12); g.rotateZ(Q() * 6.3); g.rotateX((Q() - .5) * 1.1 - h * .9); g.rotateY(Math.PI / 2 - a); g.translate(nx * .52, .16 + h * .72, nz * .52); const N = g.attributes.normal, p = g.attributes.position; for (let v = 0; v < 4; v++) { const q = new THREE.Vector3(p.getX(v), p.getY(v) - .25, p.getZ(v)).normalize(); N.setXYZ(v, q.x, q.y, q.z); const s = .38 + .62 * Math.min(1, Math.max(0, p.getY(v) * 1.1)); c.set(bl && i % 3 === 0 ? bl.map(e => e * (.7 + .3 * s)) : [s, s, s], v * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); gs.push(g); } return mergeGeometries(gs); };
    const n = this.lite ? 12 : 30, cap = this.lite ? 260 : 1800; this.bushM = [0, 1, 2, 3].map(f => { const m = new THREE.InstancedMesh(mk(n, [null, [6.5, 1.1, 5.5], [6.5, 3.6, 9], [6, .9, 1.6]][f]), this.leafMat(f ? this.T.leaf_ash : this.T.leaf_oak, col(f ? 0xe8f2cc : 0xdfe8c0), { key: 'cali' }), f ? cap >> 2 : cap); m.count = 0; m.frustumCulled = false; m.castShadow = !this.lite; m.receiveShadow = true; this.scene.add(m); return m; });
  }
  updateBushes(px, pz) {
    const rr = this.lite ? 38 : 95, n = [0, 0, 0, 0], M = new THREE.Matrix4(), S = new THREE.Vector3(), I = Math.floor(px / 40), J = Math.floor(pz / 40), K = Math.ceil(rr / 40);
    for (let j = -K; j <= K; j++) for (let i = -K; i <= K; i++) for (const b of this.bushG.get((I + i) + ',' + (J + j)) || []) { const f = b[4], m = this.bushM[f], d = Math.hypot(b[0] - px, b[2] - pz); if (d > rr || n[f] >= m.instanceMatrix.count) continue; const s = b[3] * Math.min(1, (rr - d) / 12 + .05); M.makeRotationY(b[5]); M.scale(S.set(s * 1.25, s * (1 + .3 * Math.sin(b[5] * 7)), s * 1.25)); M.setPosition(b[0], b[1], b[2]); m.setMatrixAt(n[f]++, M); }
    this.bushM.forEach((m, f) => { m.count = n[f]; m.instanceMatrix.needsUpdate = true; });
  }
  updateTrees(px, pz) {
    const P = this.tpos, n = P.length / 5, m = new Float32Array(16), r0 = (this.lite ? 13 : 34) ** 2, r1 = (this.lite ? 62 : 125) ** 2, cnt = [0, 1].map(() => [0, 0, 0, 0, 0]), fc = [0, 0, 0, 0, 0]; m[15] = 1;
    for (let i = 0; i < n; i++) {
      const o = i * 5, dx = P[o] - px, dz = P[o + 2] - pz, d2 = dx * dx + dz * dz, k = P[o + 3], T = this.tree[k]; if (d2 > (k === 4 ? 260 ** 2 : 2600 ** 2)) continue;
      const s = P[o + 4], l = d2 < r0 && cnt[0][k] < T.cap[0] ? 0 : d2 < r1 && cnt[1][k] < T.cap[1] ? 1 : 2, a = l < 2 ? (i * 2.399) % 6.283 : 0, wd = s * (k < 2 ? .88 + (i % 5) * .06 : 1) * (l > 1 && k < 2 ? 1 + .3 * Math.min(1, Math.max(0, (Math.sqrt(d2) - 150) / 200)) : 1), c = Math.cos(a) * wd, q = Math.sin(a) * wd;
      m[0] = c; m[2] = -q; m[8] = q; m[10] = c; m[5] = s; m[12] = P[o]; m[13] = P[o + 1]; m[14] = P[o + 2];
      if (l < 2) { const j = cnt[l][k]++ * 16; T.L[l].instanceMatrix.array.set(m, j); T.B[l].instanceMatrix.array.set(m, j); } else if (fc[k] < T.fcap && (this.lite ? d2 < 900 ** 2 || i % 2 : true)) T.far.instanceMatrix.array.set(m, fc[k]++ * 16);
    }
    this.tree.forEach((T, k) => { for (const l of [0, 1]) for (const q of [T.L[l], T.B[l]]) { q.count = cnt[l][k]; q.instanceMatrix.needsUpdate = true; } T.far.count = fc[k]; T.far.instanceMatrix.needsUpdate = true; });
    let c = 0; const M = new THREE.Matrix4(), e = this.hedgeM, rr = (this.lite ? 34 : 75) ** 2; for (const h of this.hedge) { if (c >= this.hN) break; if ((h[0] - px) ** 2 + (h[2] - pz) ** 2 > rr) continue; const H = h[5] - h[4], w = h[6]; M.makeRotationY(h[3] + Math.PI / 2); M.scale(new THREE.Vector3(c % 2 ? .95 : -.95, H, w)); M.setPosition(h[0], h[1] + h[4], h[2]); e.setMatrixAt(c++, M); } e.count = c; e.instanceMatrix.needsUpdate = true;
  }
  updateGrass(px, pz) {           // konuma bağlı sabit ızgara: sürerken otlar yerinde kalır
    const st = this.lite ? .62 : .5, rad = this.gR + 3, gx = Math.round(px / st), gz = Math.round(pz / st), N = Math.ceil(rad / st), arr = this.grass.instanceMatrix.array, A = this.gA.array; let c = 0;
    for (let j = -N; j <= N && c < this.gN; j++) for (let i = -N; i <= N && c < this.gN; i++) {
      if (i * i + j * j > N * N) continue; const a = gx + i, b = gz + j, h = Math.abs(Math.sin(a * 127.1 + b * 311.7) * 43758.5453) % 1, h2 = h * 97.3 % 1, h3 = h * 7919.7 % 1, x = (a + h2 - .5) * st, z = (b + h3 - .5) * st; if (this.sample(this.mPaved, x, z) > 60) continue;
      const med = this.sample(this.mMed, x, z) > 120, [dr, fo, ti] = this.weight(x, z); if (!med && (ti > .4 || h > 1.02 - fo * .75)) continue; const dry = !med && dr + (h2 - .5) * .5 > .5, r = h3 * 13.7 % 1, ty = med ? (r < .16 ? 3 : r < .5 ? 2 : 0) : dry ? (r < .85 ? 1 : 0) : r < .04 ? 3 : r < .16 ? 2 : 0;
      const w = .62 + h2 * .5, H = [.20, .60, .42, .40][ty] * (.65 + h * .75) * (med ? 1.25 : 1), an = h * 40, cs = Math.cos(an) * w, sn = Math.sin(an) * w, q = c * 16; arr[q] = cs; arr[q + 1] = 0; arr[q + 2] = -sn; arr[q + 4] = 0; arr[q + 5] = H; arr[q + 6] = 0; arr[q + 8] = sn; arr[q + 9] = 0; arr[q + 10] = cs; arr[q + 12] = x; arr[q + 13] = this.hz(x, z) + (med ? .15 : -.02); arr[q + 14] = z; arr[q + 15] = 1;
      const v = 1.5 + h2 * .7, K = dry ? [2.2 * v / 1.8, 1.85 * v / 1.8, 1.05 * v / 1.8] : ty === 3 ? [1.5, 1.6, 1.4] : [1.55 * v, 1.75 * v, .95 * v]; A[c * 4] = ty; A[c * 4 + 1] = K[0]; A[c * 4 + 2] = K[1]; A[c * 4 + 3] = K[2]; c++;
    }
    this.grass.count = c; this.grass.instanceMatrix.needsUpdate = true; this.gA.needsUpdate = true;
  }
  props() {
    const { d, T, lite } = this, inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); return m; };
    const list = (a, f) => { const r = []; for (let i = 0; i < a.length; i += 4) r.push(f(a[i] / 100, a[i + 1] / 100, a[i + 2] / 1000, a[i + 3])); return r; };
    const cg = this.carG = carGeometry(lite), cm = this.carM = carMaterials(); this.near.push({ r: lite ? 110 : 230, items: list(d.cars, (x, z, a, c) => ({ x, z, a, y: this.hz(x, z) + .05, c: CARS[c % CARS.length], tilt: this.slope(x, z, a) })), m: [inst(cg.body, cm.body, 420), inst(cg.wheel, cm.wheel, 420)] });
    const tube = (r0, r1, h, x = 0, y = 0, z = 0) => new THREE.CylinderGeometry(r1, r0, h, 10).translate(x, y + h / 2, z), arm = s => mergeGeometries([new THREE.CylinderGeometry(.03, .04, 1.9, 8).rotateX((Math.PI / 2 - .2) * s).translate(0, 8.15, .85 * s), new THREE.BoxGeometry(.22, .07, .62).rotateX(-.12 * s).translate(0, 8.36, 1.95 * s)]);
    const steel = fx(new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: .45, metalness: .55 }), { key: 'celik' }), nearB = (x, z) => d.bld.some(b => { const p = b.p; if (Math.abs(p[0] / 100 - x) > 40 || Math.abs(p[1] / 100 - z) > 40) return false; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, ax = p[i] / 100, az = p[i + 1] / 100, dx = p[j] / 100 - ax, dz = p[j + 1] / 100 - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < 1.1) return true; } return false; }), L = list(d.lamps, (x, z, a, k) => ({ x, z, a, y: this.hz(x, z), k })).filter(l => !nearB(l.x, l.z)), base = mergeGeometries([tube(.1, .055, 8.1), tube(.17, .15, .5)]);
    this.near.push({ r: 420, items: L.filter(l => l.k !== 2), m: [inst(mergeGeometries([base, arm(1)]), steel, 420)] }, { r: 420, items: L.filter(l => l.k === 2), m: [inst(mergeGeometries([base, arm(1), arm(-1)]), steel, 200), inst(new THREE.PlaneGeometry(.75, 2.25).translate(.47, 4.9, 0), fx(new THREE.MeshStandardMaterial({ map: X.banner(), side: THREE.DoubleSide, roughness: .8 }), { key: 'bayrak' }), 200)] });
    const bg = new THREE.CylinderGeometry(.105, .15, .52, 8, 1).translate(0, .26, 0), bt = new THREE.SphereGeometry(.105, 8, 4, 0, 6.3, 0, 1.57).scale(1, .4, 1).translate(0, .52, 0); this.near.push({ r: lite ? 70 : 130, items: list(d.boll, (x, z, a) => ({ x, z, a, y: this.hz(x, z) + .13 })), m: [inst(mergeGeometries([bg, bt]), pbr(T, 'concrete', .8, { color: 0xe6e8ee }, { key: 'baba', map: 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.33))), diffuseColor.rgb, .25) * 1.25;' }), lite ? 160 : 420)] });
    const SG = list(d.signs, (x, z, a, n) => ({ x, z, a, y: this.hz(x, z), n })); this.near.push({ r: 200, items: SG, m: [inst(tube(.03, .03, 3), steel, 200)] });
    // rögar kapakları: yol eksenine yakın, 45 m'de bir
    const mh = []; for (const e of d.edges) { const q = e[6], cls = e[3]; if (cls > 4) continue; let u = 20; for (let i = 2; i < q.length; i += 2) { const ax = q[i - 2] / 100, az = q[i - 1] / 100, bx = q[i] / 100, bz = q[i + 1] / 100, l = Math.hypot(bx - ax, bz - az); while (u < l) { const f = u / l, x = ax + (bx - ax) * f - (bz - az) / l * .9, z = az + (bz - az) * f + (bx - ax) / l * .9; if (this.sample(this.mRoad, x, z) > 200) mh.push({ x, z, a: 0, y: this.hz(x, z) + .062, tilt: 0 }); u += 45; } u -= l; } }
    this.near.push({ r: 90, items: mh, m: [inst(new THREE.CircleGeometry(.36, 24).rotateX(-Math.PI / 2), fx(new THREE.MeshStandardMaterial({ map: X.manhole(), color: 0x8a8580, roughness: .7, metalness: .2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), { lm: '0.', key: 'rogar' }), 120)] }); this.near.at(-1).m[0].castShadow = false;
    this.labels = [...SG.map(s => ({ ...s, y: s.y + 2.72, w: 1.05, h: .36, r: 85, off: .56, make: () => X.streetSign(d.names[s.n]), both: true })), ...this.shops.map((s, i) => ({ ...s, h: s.w * .218, r: 190, make: () => X.shopSign(s.name, i) }))]; this.lgeo = new THREE.PlaneGeometry(1, 1); this.lbox = new THREE.BoxGeometry(1, 1, 1); this.lback = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: .5 });
  }
  slope(x, z, a) { const s = Math.sin(a), c = Math.cos(a); return -Math.atan((this.hz(x + s * 1.3, z + c * 1.3) - this.hz(x - s * 1.3, z - c * 1.3)) / 2.6); }
  updateNear(px, pz) {
    const M = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ');
    for (const s of this.near) { let n = 0; const max = s.m[0].instanceMatrix.count; for (const o of s.items) { if (n >= max || (o.x - px) ** 2 + (o.z - pz) ** 2 > s.r ** 2) continue; M.makeRotationFromEuler(E.set(o.tilt || 0, o.a, 0)); M.setPosition(o.x, o.y, o.z); s.m.forEach(m => m.setMatrixAt(n, M)); if (o.c) s.m[0].setColorAt(n, o.c); n++; } s.m.forEach(m => { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }); }
    for (const l of this.labels) {
      const on = (l.x - px) ** 2 + (l.z - pz) ** 2 < l.r ** 2;
      if (on && !l.mesh) { l.mat = new THREE.MeshStandardMaterial({ map: l.make(), roughness: .45 }); const m = l.mesh = new THREE.Group(), t = l.both ? .02 : .09, b = new THREE.Mesh(this.lbox, this.lback); b.scale.set(l.w + .02, l.h + .02, t); b.castShadow = true; m.add(b); for (const s of l.both ? [1, -1] : [1]) { const f = new THREE.Mesh(this.lgeo, l.mat); f.scale.set(l.w, l.h, 1); f.position.z = s * (t / 2 + .004); if (s < 0) f.rotation.y = Math.PI; f.receiveShadow = true; m.add(f); } m.children.forEach(c => { c.position.x = l.off || 0; }); m.position.set(l.x, l.y, l.z); m.rotation.y = l.a; this.scene.add(m); }
      else if (!on && l.mesh) { this.scene.remove(l.mesh); l.mat.map.dispose(); l.mat.dispose(); l.mesh = null; }
    }
    const dr = (this.lite ? 130 : 420); for (const m of this.detail || []) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - px, s.center.z - pz) - s.radius < dr; } for (const m of this.curbs) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - px, s.center.z - pz) - s.radius < (this.lite ? 160 : 450); }
  }
  update(px, py, pz, t) {
    shared.time.value = t; shared.uEye.value.set(px, py, pz); this.skyMesh.position.set(px, 0, pz);
    const q = 2 * this.shR / this.light.shadow.mapSize.x * 8, x = Math.round(px / q) * q, z = Math.round(pz / q) * q; this.light.target.position.set(x, py, z); this.light.position.copy(this.light.target.position).addScaledVector(SUN, 200); this.light.target.updateMatrixWorld();
    const far = (a, r) => !a || (px - a[0]) ** 2 + (pz - a[1]) ** 2 > r * r; if (far(this.last, 9)) { this.last = [px, pz]; this.updateTrees(px, pz); this.updateBushes(px, pz); this.updateNear(px, pz); } if (far(this.lastG, 2)) { this.lastG = [px, pz]; this.updateGrass(px, pz); }
  }
}
