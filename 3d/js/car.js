// Arabalar: dört gövde tipi (sedan, hatchback, SUV, hafif ticari). Gövde boy kesitlerinden örülür; cam, far, ızgara, kapı çizgisi
// ve jant boşluğu gölgelendiricide aynı ölçülerden çizilir.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fx, SUN } from './shade.js';
export const CARS = ['#f4f4f2', '#f4f4f2', '#e4e6e8', '#0c0d0f', '#1a1c20', '#5f656b', '#9da2a8', '#6d1016', '#14305c', '#3c4248', '#a39a88', '#e9eaeb'].map(c => new THREE.Color(c));
// zf/zr burun ve kuyruk; hf kaput ucu; c ön cam dibi, w ön cam tepesi, e tavan sonu, q arka cam dibi [z, y]; t bagaj ucu; pk tavan; b0/b1 omuz çizgisi önde/arkada; g yerden yükseklik; r teker
const TYPES = [
  { zf: 2.30, zr: -2.30, W: .905, hf: .74, c: [1.02, .97], w: [.12, 1.395], e: [-1.02, 1.385], q: [-1.72, 1.09], t: 1.03, pk: 1.45, b0: .84, b1: .97, g: .20, r: .325, ax: [1.42, -1.36], B: -.22, C: -1.10 },
  { zf: 2.03, zr: -2.03, W: .885, hf: .78, c: [1.00, 1.0], w: [.20, 1.42], e: [-1.42, 1.40], q: [-1.88, 1.04], t: .98, pk: 1.48, b0: .87, b1: .99, g: .20, r: .32, ax: [1.27, -1.27], B: -.20, C: -1.06 },
  { zf: 2.20, zr: -2.20, W: .925, hf: .95, c: [1.05, 1.13], w: [.28, 1.57], e: [-1.62, 1.555], q: [-2.04, 1.17], t: 1.10, pk: 1.64, b0: 1.0, b1: 1.11, g: .27, r: .365, ax: [1.35, -1.33], B: -.18, C: -1.08 },
  { zf: 2.22, zr: -2.22, W: .92, hf: .93, c: [1.28, 1.17], w: [.62, 1.74], e: [-2.06, 1.77], q: [-2.16, 1.16], t: 1.08, pk: 1.83, b0: 1.02, b1: 1.09, g: .21, r: .33, ax: [1.42, -1.40], B: .02, C: -.98, van: 1 }];
export const TYPE = i => [0, 1, 2, 1, 0, 2, 3, 1, 2, 0][i % 10];
const S = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t;
function topAt(P, z) {            // yan siluetin üst çizgisi: tek düze eğimli geçişli noktalar
  const K = [[P.zf, P.hf - .07], [P.zf - .12, P.hf], [(P.zf + P.c[0]) / 2, (P.hf + P.c[1]) / 2 + .035], P.c, P.w, [(P.w[0] * 1.3 + P.e[0]) / 2.3, P.pk], P.e, P.q, [P.zr + .06, P.t], [P.zr, P.t - .05]]; let i = 1; while (i < K.length - 1 && z < K[i][0]) i++;
  const m = j => j <= 0 || j >= K.length - 1 ? 0 : (() => { const a = (K[j][1] - K[j - 1][1]) / (K[j][0] - K[j - 1][0]), b = (K[j + 1][1] - K[j][1]) / (K[j + 1][0] - K[j][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); })(), [x0, y0] = K[i - 1], [x1, y1] = K[i], h = x1 - x0, t = Math.max(0, Math.min(1, (z - x0) / h)), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m(i - 1) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m(i);
}
function body(P, N, sub) {
  const p = [], ix = [], zs = []; for (let i = 0; i <= N; i++) { const u = i / N, v = mix(u, .5 - .5 * Math.cos(Math.PI * u), .55); zs.push(mix(P.zr, P.zf, v)); }
  const half = z => { const f = z > 0 ? z / P.zf : z / P.zr, top = topAt(P, z), belt = Math.min(mix(P.b1, P.b0, S(P.zr, P.zf, z)), top - .035), w = P.W * (1 - (z > 0 ? .12 : .075) * f ** 5), cab = S(.03, .30, top - belt), b = P.g + .10 * f ** 8 + .02;
    const roof = mix(.97, P.van ? .80 : .69, S(0, .50, top - belt)), k = [[0, b], [.80 * w, b], [.95 * w, b + .07], [.985 * w, mix(b, belt, .35)], [w, belt - .16], [.985 * w, belt - .055], [.955 * w, belt], [mix(.90, .925, cab) * w, belt + mix(.012, .03, cab)], [mix(.80, roof + .015, cab) * w, top - mix(.012, .085, cab)], [mix(.66, roof - .06, cab) * w, top - mix(.004, .03, cab)], [.40 * w, top - .003], [0, top]], r = [];
    for (let i = 0; i < k.length - 1; i++) for (let j = 0; j < sub; j++) r.push([mix(k[i][0], k[i + 1][0], j / sub), mix(k[i][1], k[i + 1][1], j / sub)]); r.push(k.at(-1)); return r; };
  // uçlar: burun ve kuyruk yanlara ve yukarı doğru kavislenir
  const bend = (x, y, z) => { const f = z > 0 ? z / P.zf : z / P.zr, s = z > 0 ? 1 : -1, a = S(.72, 1, f), h = z > 0 ? P.hf : P.t; return z - s * a * ((z > 0 ? .30 : .20) * Math.abs(x / P.W) ** 2.6 + (z > 0 ? .10 : .05) * Math.max(0, (y - h * .72) / (h * .3)) ** 2 + .10 * Math.max(0, (.42 - y) / .2) ** 1.5); };
  let M; const ring = (z, sc = 1) => { const h = half(z), full = [...h, ...h.slice(1, -1).reverse().map(([x, y]) => [-x, y])], cy = (P.g + topAt(P, z)) / 2 + .03; M = full.length; for (const [x, y] of full) { const X = x * sc, Y = cy + (y - cy) * sc; p.push(X, Y, bend(X, Y, z)); } };
  const caps = sub > 1 ? [.12, .35, .6, .82, .95] : [.3, .7]; for (const c of caps) ring(P.zr, c); for (const z of zs) ring(z); for (const c of [...caps].reverse()) ring(P.zf, c); const n = p.length / 3 / M;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; ix.push(a, b, a + M, b, b + M, a + M); }
  for (const [o, f] of [[0, 1], [(n - 1) * M, -1]]) for (let j = 1; j < M - 1; j++) f > 0 ? ix.push(o, o + j + 1, o + j) : ix.push(o, o + j, o + j + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeVertexNormals(); return g.toNonIndexed();
}
const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
export function carGeometry(type, lod) {      // lod 0 yakın, 1 uzak
  const P = TYPES[type], G = [body(P, lod ? 22 : 64, lod ? 1 : 3)], W = [], r = P.r;
  const my = P.c[1] + .06; for (const s of [1, -1]) { const m = new THREE.SphereGeometry(1, lod ? 6 : 14, lod ? 4 : 10).scale(.115, .075, .07).translate((P.W + .085) * s, my, P.c[0] - .28).toNonIndexed(); m.deleteAttribute('uv'); G.push(m); }
  const lathe = (pts, c) => paint(new THREE.LatheGeometry(pts.map(a => new THREE.Vector2(...a)), lod ? 12 : 32).rotateZ(-Math.PI / 2), c), R = r - .105;
  for (const z of P.ax) for (const s of [1, -1]) {
    const q = [lathe([[R - .01, .03], [R + .005, .095], [R + .05, .108], [r - .012, .092], [r, .06], [r, -.08], [R, -.1]], '#0b0c0d'), lathe([[0, .035], [.17, .03], [R - .02, -.02], [R, -.09]], '#0d0e10')];
    if (lod) q.push(lathe([[0, .07], [R - .01, .085]], '#6d7276'));
    else { q.push(lathe([[R - .022, .05], [R - .014, .094], [R + .004, .1]], '#a9aeb2'), lathe([[0, .083], [.032, .081], [.04, .06]], '#8f9498')); for (let i = 0; i < 10; i++) { const a = Math.floor(i / 2) * 1.2566 + (i % 2 ? .17 : -.17); q.push(paint(new THREE.BoxGeometry(.022, R - .03, .030).translate(.072, (R - .03) / 2 + .012, 0).rotateX(a), '#9a9fa3')); } }
    for (const g of q) { if (s < 0) g.rotateY(Math.PI); g.translate((P.W - .115) * s, r, z); W.push(g); }
  }
  if (!lod) { W.push(paint(new THREE.BoxGeometry(P.W * 1.45, .12, P.zf - P.zr - 1.1).translate(0, P.g + .06, 0), '#050506')); if (type === 2) for (const s of [1, -1]) W.push(paint(new THREE.BoxGeometry(.03, .035, 1.55).translate(s * .60, P.pk - .062, -.68), '#8b9094')); for (const s of [1, -1]) W.push(paint(new THREE.CylinderGeometry(.004, .004, .2, 4).rotateX(-.6).translate(.0, P.pk - .01, P.e[0] + .15), '#101010')); }
  const strip = g => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; };
  return { body: mergeGeometries(G.map(strip)), wheel: mergeGeometries(W) };
}
let plT; const plate = () => { if (plT) return plT; const c = document.createElement('canvas'); c.width = 256; c.height = 56; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 56); g.fillStyle = '#fff'; g.font = '700 50px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('34 INS 00', 128, 31, 246); plT = new THREE.CanvasTexture(c); plT.anisotropy = 4; return plT; };      // kurgusal plaka
const f = v => v.toFixed(4), line = (a, b) => `(${f(a[1])} + (z - ${f(a[0])}) * ${f((b[1] - a[1]) / (b[0] - a[0]))})`;
export function carMaterials(type) {
  const P = TYPES[type], sun = `vec3(${SUN.toArray().map(f)})`, van = P.van ? 1 : 0;
  const mat = fx(new THREE.MeshPhysicalMaterial({ roughness: .45, metalness: .1, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: .38 }), { lm: 'clamp(vL.y * .7, 0., 1.)', key: 'araba' + type, vpars: 'varying vec3 vL; varying vec3 vLn; varying vec3 vWn;', vert: `vL = position; vLn = normal; vWn = normal;
      #ifdef USE_INSTANCING
      vWn = mat3(instanceMatrix) * normal;
      #endif
      vWn = mat3(modelMatrix) * vWn;`, emit: 'totalEmissiveRadiance += cE;', rough: 'roughnessFactor = cR;',
    uniforms: { uPl: { value: plate() } }, pars: 'uniform sampler2D uPl; varying vec3 vL; varying vec3 vLn; varying vec3 vWn; float cR = .45; vec3 cE = vec3(0.); float cGap = 0.; float ln(float d, float w){ float a = fwidth(d) + .0004; return 1. - smoothstep(w - a * .5, w + a, abs(d)); } float bx(vec2 p, vec2 c, vec2 h, float r){ vec2 q = abs(p - c) - h + r; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; float a = fwidth(d) + .0004; return 1. - smoothstep(-a * .5, a * .5, d); }',
    color: `float z = vL.z, y = vL.y, x = vL.x, ax = abs(x), sN = abs(vLn.x); vec3 paint = diffuseColor.rgb; bool mir = ax > ${f(P.W + .003)};
      float w1 = length(vec2(z - ${f(P.ax[0])}, y - ${f(P.r)})), w2 = length(vec2(z - ${f(P.ax[1])}, y - ${f(P.r)})), wl = min(w1, w2), Rw = ${f(P.r + .055)};
      if (wl < Rw && ax > .52 && !mir) discard;
      float belt = mix(${f(P.b1)}, ${f(P.b0)}, smoothstep(${f(P.zr)}, ${f(P.zf)}, z)), top = min(min(${line(P.c, P.w)}, ${f(P.pk - .012)}), min(${line(P.e, P.q)}, ${f(P.pk)} - .035 * pow(max(0., (${f(P.w[0])} - z) / ${f(P.w[0] - P.e[0])}), 2.)));
      float gl = 0., blk = 0.;
      if (!mir) {
        // yan camlar, direkler, fitil
        float up = y - belt - .028, dn = top - .088 - y, sd = smoothstep(.45, .55, sN) * step(-1., z); sd = smoothstep(.45, .55, sN); float aa = fwidth(y) + .0004, zq = z - ${f(P.q[0] + (type === 0 ? .30 : .27))} - (y - belt) * ${f(type === 0 ? .9 : .25)}, wi = smoothstep(-aa, aa, min(min(up, dn), zq)) * sd, wo = smoothstep(-aa, aa, min(min(up, dn), zq) + .018) * sd;
        float bp = ln(z - ${f(P.B)}, .042), cp = ln(z - ${f(P.C)}, .030); ${van ? `float pn = step(z, ${f(P.C - .03)}); wi *= 1. - pn; wo *= 1. - step(z, ${f(P.C - .05)});` : ''} gl = wi * (1. - max(bp, cp)); blk = max(wo - gl, 0.);
        // ön ve arka cam
        float gw = ${f(P.W * .915)} - (y - belt) * ${van ? '.21' : '.42'}, fr = smoothstep(.3, .4, vLn.z) * step(0., z), rr = smoothstep(.15, .3, -vLn.z) * step(z, 0.);
        float fg = fr * bx(vec2(0., y), vec2(0., ${f((P.c[1] + P.w[1]) / 2 + .012)}), vec2(1., ${f((P.w[1] - P.c[1]) / 2 - .028)}), .01) * step(ax, gw - .075), rg = rr * bx(vec2(0., y), vec2(0., ${f((P.e[1] + P.q[1]) / 2 + .01)}), vec2(1., ${f((P.e[1] - P.q[1]) / 2 - .045)}), .01) * step(ax, gw - .10);
        float fo = fr * step(ax, gw - .055) * step(${f(P.c[1] - .012)}, y) * step(y, ${f(P.w[1] - .004)}); gl = max(gl, max(fg, rg)); blk = max(blk, max(fo - fg, 0.));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .013, .015), blk); cR = mix(cR, .3, blk);
        // sac araları
        float sl = smoothstep(.62, .8, sN), lo = step(${f(P.g + .13)}, y), dl = sl * step(y, belt + .02) * lo * max(max(ln(z - ${f(P.c[0] - .10)}, .0035), ln(z - ${f(P.B - .02)}, .0035)), ln(z - ${f(P.C + .02)} - .22 * smoothstep(${f(P.r * 2.3)}, ${f(P.r)}, y), .0035));
        dl = max(dl, sl * step(${f(P.C)}, z) * step(z, ${f(P.c[0] - .1)}) * ln(y - ${f(P.g + .13)}, .004)); dl = max(dl, step(${f(P.c[0] + .1)}, z) * step(z, ${f(P.zf - .16)}) * step(.3, vLn.y) * ln(ax - .70 + .10 * smoothstep(${f(P.c[0])}, ${f(P.zf)}, z), .004)); dl = max(dl, step(.35, vLn.y) * step(ax, .66) * ln(z - ${f(P.zf - .17)} + .25 * x * x, .004)); dl = max(dl, step(vLn.z, -.4) * step(ax, .62) * ln(y - ${f(P.g + .36)}, .004)); cGap = dl;
        // etek, tampon altı ve çamurluk kaplaması
        float sk = smoothstep(.006, -.006, y - ${f(P.g + (type === 2 ? .17 : .085))}), ar = ${type === 2 ? 'smoothstep(.006, -.006, wl - Rw - .05) * step(.5, ax)' : '0.'}; sk = max(sk, ar); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018), sk); cR = mix(cR, .8, sk); diffuseColor.rgb *= 1. - .55 * smoothstep(.035, .0, wl - Rw) * step(.5, ax);
        // kapı kolu, yan sis
        vec2 hz = vec2(z, y - belt + .115); float hd = sl * max(bx(hz, vec2(${f(P.B + .12)}, 0.), vec2(.085, .012), .01), bx(hz, vec2(${f(P.C + .14)}, 0.), vec2(.085, .012), .01)), hs = sl * max(bx(hz, vec2(${f(P.B + .12)}, -.022), vec2(.08, .016), .01), bx(hz, vec2(${f(P.C + .14)}, -.022), vec2(.08, .016), .01)); diffuseColor.rgb *= 1. - .5 * hs; diffuseColor.rgb = mix(diffuseColor.rgb, paint * .8 + .1, hd);
        vec2 q = vec2(ax, y); float H = ${f(P.hf)};
        if (z > ${f(P.zf - .62)} && vLn.y < .82) {
          float slant = (ax - .55) * .16, hl = bx(q - vec2(0., slant), vec2(${f(P.W * .78)}, H - .135), vec2(.215, .058), .03), led = bx(q - vec2(0., slant), vec2(${f(P.W * .78)}, H - .182), vec2(.19, .007), .005), pr = max(smoothstep(.040, .034, length(q - vec2(.60, H - .125))), smoothstep(.040, .034, length(q - vec2(.71, H - .11))));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045, .05, .055) + pr * vec3(.25, .27, .3), hl); cR = mix(cR, .05, hl); cE += hl * (led * vec3(1.1, 1.15, 1.25) + pr * .10); diffuseColor.rgb *= 1. - .6 * (bx(q - vec2(0., slant), vec2(${f(P.W * .78)}, H - .135), vec2(.223, .066), .035) - hl);
          float gr = bx(q, vec2(0., H - .155), vec2(.44, .062), .03), gi = bx(q, vec2(0., H - .155), vec2(.43, .052), .025), li = bx(q, vec2(0., ${f(P.g + .155)}), vec2(.56, .062), .04), fogl = bx(q, vec2(.70, ${f(P.g + .17)}), vec2(.075, .045), .03); vec3 mesh = vec3(.010) + .035 * step(.62, fract(y * 42.)) ;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42), gr); cR = mix(cR, .15, gr); diffuseColor.rgb = mix(diffuseColor.rgb, mesh, max(gi, max(li, fogl))); cR = mix(cR, .6, max(gi, max(li, fogl))); cE += .12 * smoothstep(.022, .016, length(q - vec2(.70, ${f(P.g + .17)}))); float bd = smoothstep(.047, .043, length(q - vec2(0., H - .15))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.22), bd); cR = mix(cR, .12, bd);
          float pl = bx(vec2(x, y), vec2(0., ${f(P.g + .245)}), vec2(.26, .056), .008); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78), pl); cR = mix(cR, .5, pl); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03), pl * texture2D(uPl, vec2((x + .215) / .46, (y - ${f(P.g + .245)}) / .1 + .5)).r * step(-.21, x) * step(x, .245)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02, .07, .35), pl * step(x, -.225));
        }
        if (z < ${f(P.zr + .42)} && vLn.y < .8) {
          float ty = ${f(P.t - (P.van ? .02 : .155))}, tl = ${P.van ? `bx(q, vec2(${f(P.W * .92)}, ty), vec2(.085, .23), .03)` : type === 2 || type === 1 ? `bx(q, vec2(${f(P.W * .82)}, ty), vec2(.20, .075), .03)` : `max(bx(q, vec2(${f(P.W * .82)}, ty), vec2(.24, .058), .025), bx(q, vec2(0., ty + .02), vec2(.6, .012), .006))`}; float tb = ${P.van ? 'step(abs(y - ty - .08), .05)' : 'step(abs(y - ty - .012), .016)'};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .008, .010) + tb * vec3(.25, .01, .01), tl); cR = mix(cR, .08, tl); cE += tl * (.05 + .25 * tb) * vec3(1., .03, .03);
          float pl = bx(vec2(x, y), vec2(0., ${f(P.t - (P.van ? .32 : type ? .30 : .19))}), vec2(.26, .056), .008), rc = bx(vec2(x, y), vec2(0., ${f(P.t - (P.van ? .31 : type ? .29 : .18))}), vec2(.31, .085), .03); diffuseColor.rgb *= 1. - .45 * rc; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78), pl); cR = mix(cR, .5, pl); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03), pl * texture2D(uPl, vec2((.215 - x) / .46, (y - ${f(P.t - (P.van ? .32 : type ? .30 : .19))}) / .1 + .5)).r * step(-.245, x) * step(x, .21)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02, .07, .35), pl * step(.225, x));
          float bm = bx(q, vec2(0., ${f(P.g + .10)}), vec2(.70, .07), .04); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018), bm); cR = mix(cR, .8, bm);
        }
        diffuseColor.rgb *= 1. - .85 * cGap;
      } else { gl = step(vLn.z, -.75) * step(z, 9.); }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.010, .012, .013), gl); cR = mix(cR, .04, gl);
      // çevre yansıması: gökyüzü, ufuk çizgisindeki ağaç/ev karaltısı, yol
      { vec3 vd = normalize(vWP - cameraPosition), wn = normalize(vWn), rf = reflect(vd, wn); float fz = 1. - max(dot(-vd, wn), 0.), F = (.045 + .50 * pow(fz, 5.)) * (1. - blk * .4), az = atan(rf.x, rf.z), hh = .10 + .16 * vn(vec2(az * 3.5 + vWP.x * .05, 2.)) + .06 * vn(vec2(az * 14., 5.)); vec3 sky = mix(vec3(1.05, .98, .86), vec3(.20, .40, .80), smoothstep(.05, .75, rf.y)); vec3 env = mix(vec3(.045, .055, .03), sky, smoothstep(hh - .03, hh + .03, rf.y)); env = mix(vec3(.09, .085, .08), env, smoothstep(-.03, .02, rf.y));
        float mat_ = step(cR, .5); cE += env * F * mat_ * mix(.95, .85, gl) * (1. - cGap); if (gl > .5) { vec2 ip = vec2(z + vd.z * .35, y + vd.y * .35); float seat = max(bx(ip, vec2(${f(P.B - .06)}, belt + .10), vec2(.11, .16), .06), bx(ip, vec2(${f(P.C - .02)}, belt + .10), vec2(.11, .15), .06)) * step(.45, sN); cE += vec3(.020, .019, .018) * (1. - seat) * (1. - F); } }` });
  return { body: mat, wheel: fx(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .3, side: THREE.DoubleSide }), { key: 'teker' }) };
}
