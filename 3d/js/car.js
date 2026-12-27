// Araba: tek parça yumuşak gövde; cam, far, kapı çizgisi ve panjur gölgelendiricide yan/ön/arka izdüşümden boyanır.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fx } from './shade.js';
export const CARS = ['#f4f4f2', '#f4f4f2', '#e4e6e8', '#0c0d0f', '#1a1c20', '#5f656b', '#9da2a8', '#7d1218', '#14305c', '#3c4248', '#b9b09f', '#e9eaeb'].map(c => new THREE.Color(c));
const lin = (T, z) => { for (let i = 1; i < T.length; i++) if (z <= T[i][0]) { const [a, b] = [T[i - 1], T[i]], t = (z - a[0]) / (b[0] - a[0]), s = t * t * (3 - 2 * t) * .5 + t * .5; return a.slice(1).map((v, k) => v + (b[k + 1] - v) * s); } return T.at(-1).slice(1); };
export function carGeometry(lite) {
  // boy kesitleri: z, alt, bel, tavan, yarı genişlik (bel), yarı genişlik (tavan)
  const K = [[-2.14, .36, .80, .84, .74, .62], [-2.09, .28, .86, .90, .81, .66], [-1.98, .25, .93, .97, .83, .68], [-1.72, .22, .97, 1.08, .87, .66], [-1.35, .2, .95, 1.33, .89, .60], [-.85, .2, .93, 1.46, .895, .58], [-.2, .2, .92, 1.49, .9, .585], [.3, .2, .91, 1.44, .9, .58], [.75, .2, .9, 1.22, .89, .62], [1.12, .2, .88, .97, .885, .69], [1.5, .21, .82, .875, .87, .68], [1.85, .22, .76, .81, .84, .66], [2.05, .24, .69, .73, .79, .60], [2.14, .32, .62, .65, .70, .52]];
  const N = lite ? 38 : 72, M = lite ? 24 : 40, p = [], ix = [], ring = (z) => { const [b, w, t, hw, hr] = lin(K, z), r = []; for (let j = 0; j < M; j++) { const a = j / M * 2 * Math.PI, s = Math.sin(a), c = -Math.cos(a), side = Math.sign(s); let x, y; const v = (c + 1) / 2;       // v 0 alt, 1 üst
    const sx = Math.min(1, Math.abs(s) * 1.0) ** .24; if (v < .5) { const q = v * 2; y = b + (w - b) * (q ** 1.1); x = hw * (.86 + .14 * Math.sin(Math.min(1, q * 1.25) * 1.571)) * sx; } else { const q = (v - .5) * 2; y = w + (t - w) * Math.sin(q * 1.571) ** .92; x = (hw + (hr - hw) * q ** .8) * sx; } r.push([side * x, y, z]); } return r; };
  for (let i = 0; i <= N; i++) { const z = -2.14 + 4.28 * (.5 - .5 * Math.cos(Math.PI * (i / N) ** 1)) * 1; p.push(...ring(Math.max(-2.14, Math.min(2.14, z))).flat()); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; ix.push(a, b, a + M, b, b + M, a + M); }
  for (const [o, f] of [[0, 1], [N * M, -1]]) { const c = p.length / 3; p.push(0, o ? .46 : .54, o ? 2.14 : -2.14); for (let j = 0; j < M; j++) { const a = o + j, b = o + (j + 1) % M; f > 0 ? ix.push(c, b, a) : ix.push(c, a, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeVertexNormals();
  const mir = [1, -1].map(s => { const m = new THREE.SphereGeometry(1, 12, 8).scale(.17, .065, .06).translate(.89 * s, .985, .74).toNonIndexed(); m.deleteAttribute('uv'); return m; }), body = mergeGeometries([g.toNonIndexed(), ...mir]);
  const W = []; const lathe = (pts, c, m, r) => { const q = new THREE.LatheGeometry(pts.map(a => new THREE.Vector2(...a)), lite ? 14 : 24); q.rotateZ(-Math.PI / 2); q.deleteAttribute('uv'); const n = q.attributes.position.count; const k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; };
  for (const z of [1.32, -1.3]) for (const s of [1, -1]) { const parts = [lathe([[.2, .02], [.215, .1], [.3, .105], [.325, .07], [.33, 0], [.325, -.09], [.2, -.1]], '#0d0e0f'), lathe([[.0, .055], [.05, .06], [.06, .04], [.17, .055], [.205, .09], [.215, .1]], '#8e9398')]; for (let i = 0; i < 5; i++) { const b = new THREE.BoxGeometry(.03, .15, .05).translate(.062, .12, 0).rotateX(i * 1.2566); b.deleteAttribute('uv'); const n = b.attributes.position.count; b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(.42), 3)); parts.push(b); } for (const q of parts) { if (s < 0) q.rotateY(Math.PI); q.translate(.78 * s, .33, z); W.push(q); } }
  return { body, wheel: mergeGeometries(W) };
}
export function carMaterials() {
  const body = fx(new THREE.MeshPhysicalMaterial({ roughness: .42, metalness: .15, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.25 }), { lm: 'clamp(vL.y * .7, 0., 1.)', key: 'araba', vpars: 'varying vec3 vL; varying vec3 vLn;', vert: 'vL = position; vLn = normal;', emit: 'totalEmissiveRadiance += cE;', rough: 'roughnessFactor = cR;',
    pars: 'varying vec3 vL; varying vec3 vLn; float cR = .42; vec3 cE = vec3(0.); float ln(float d, float w){ float a = fwidth(d); return 1. - smoothstep(w, w + a, abs(d)); }',
    color: `vec3 paint = diffuseColor.rgb; float z = vL.z, y = vL.y, ax = abs(vL.x), sd = step(.55, abs(vLn.x)); vec3 dk = vec3(.012, .014, .017);
      float bel = .95 + .02 * z, top = 1.40 - .10 * smoothstep(-.9, -1.6, z);
      // yan camlar
      float side = smoothstep(.25, .45, abs(vLn.x)) * step(bel, y) * step(y, top) * step(z, 1.02 - (y - .95) * 1.42) * step(-1.72 + (y - .95) * 1.25, z); float pil = max(ln(z + .28, .035), ln(z + 1.22, .02));
      float fw = step(.2, vLn.z) * step(.98, y) * step(y, 1.435) * step(.25, z) * step(ax, .70 - (y - .95) * .22), rw = step(vLn.z, -.2) * step(1.03, y) * step(y, 1.42) * step(z, -.9) * step(ax, .66 - (y - .95) * .2); float gl = max(max(side * (1. - pil), fw), rw);
      diffuseColor.rgb = mix(diffuseColor.rgb, dk, max(gl, side * pil)); cR = mix(cR, .06, gl);
      // kapı ve kaput çizgileri
      float sn = smoothstep(.6, .8, abs(vLn.x)); float dl = sn * step(y, bel) * step(.32, y) * max(max(ln(z - .86, .006), ln(z + .28, .006)), ln(z + 1.2 + .3 * smoothstep(.7, .4, y), .006)); dl = max(dl, sn * step(-1.2, z) * step(z, .86) * ln(y - .32, .006)); dl = max(dl, step(.5, vLn.y) * ln(z - 1.06, .008)); diffuseColor.rgb *= 1. - .8 * dl;
      float hd = sn * step(abs(y - .80), .014) * max(step(abs(z + .14), .09), step(abs(z + 1.04), .09)); diffuseColor.rgb = mix(diffuseColor.rgb, paint * .5 + .06, hd);
      // tekerlek yuvası ve eşik
      float wl = min(length(vec2(z - 1.32, y - .33)), length(vec2(z + 1.3, y - .33))); if (wl < .385 && ax > .5 || y < .27) { diffuseColor.rgb = vec3(.008); cR = .95; }
      // farlar, stoplar, panjur, plaka
      if (z > 1.55) { float hl = step(.36, ax) * step(abs(y - .70 + (ax - .5) * -.08), .050) * step(z, 2.2) * step(1.72, z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .33, .36), hl); cR = mix(cR, .08, hl); cE += hl * vec3(.25, .27, .3); float gr = step(ax, .42) * step(abs(y - .49), .085) * step(.4, vLn.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012) + .05 * step(.6, fract(y * 34.)), gr); float pl = step(ax, .26) * step(abs(y - .40), .055) * step(.3, vLn.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8), pl); }
      if (z < -1.75) { float tl = step(.44, ax) * step(abs(y - .83), .075); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .012, .014), tl); cR = mix(cR, .1, tl); cE += tl * vec3(.10, .003, .004); float pl = step(ax, .26) * step(abs(y - .62), .058) * step(vLn.z, -.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8) - .7 * step(.55, h21(floor(vec2(vL.x * 34., 1.)))) * step(abs(y - .62), .032) * step(ax, .21), pl); float bm = step(y, .42); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02), bm * step(ax, .7)); }` });
  return { body, wheel: fx(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .25, side: THREE.DoubleSide }), { key: 'teker' }) };
}
