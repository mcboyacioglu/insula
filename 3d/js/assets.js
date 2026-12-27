// Malzeme dosyaları: fotoğraftan yapılmış dokular (renk + normal/pürüz), ağaç modelleri, gökyüzü.
import * as THREE from 'three';
const NAMES = ['asphalt', 'walk', 'paver', 'concrete', 'roof', 'plaster', 'stone', 'wall', 'brick', 'wood', 'grass', 'forest', 'dry', 'dirt'], EXTRA = ['leaf_oak', 'leaf_ash', 'leaf_pine', 'bark_oak', 'bark_pine', 'cards', 'sky'];
const bytes = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); return u; };
const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });
export function geometry(g, short) {          // tools/assets3d.py çıktısındaki sıkıştırılmış ağ
  const q = new THREE.BufferGeometry(), c = bytes(g.c), n = c.length, k = new Uint8Array(n * 3); for (let i = 0; i < n; i++) k.fill(c[i], i * 3, i * 3 + 3);
  q.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(g.p).buffer), v => v / 16384), 3)); q.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(g.n).buffer), 3, true));
  q.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(g.u).buffer), v => v / 4096), 2)); q.setAttribute('color', new THREE.BufferAttribute(k, 3, true)); q.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(short ? g.i2 : g.i).buffer), 1)); return q;
}
export async function loadAssets(aniso, step) {
  const T = {}, jobs = [], tex = (i, srgb, wrap) => { const t = new THREE.Texture(i); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; return t; };
  for (const n of NAMES) for (const s of 'dn') jobs.push(img(`assets/${n}_${s}.webp`).then(i => { T[n + '_' + s] = tex(i, s === 'd', true); }));
  for (const n of EXTRA) jobs.push(img(`assets/${n}.webp`).then(i => { T[n] = tex(i, true, n.startsWith('bark')); }));
  jobs.push(img('assets/env.png').then(i => {           // karekök kodlu küçük HDR
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const p = g.getImageData(0, 0, 256, 128).data, f = new Float32Array(256 * 128 * 4);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { const a = (y * 256 + x) * 4, b = ((127 - y) * 256 + x) * 4; const L = (p[a] ** 2 * .3 + p[a + 1] ** 2 * .6 + p[a + 2] ** 2 * .1) ** .5; for (let k = 0; k < 3; k++) f[b + k] = y < 65 ? Math.min(6, ((p[a + k] * .5 + L * .5 * [1.03, 1, .95][k]) / 255) ** 2 * 16) : [.62, .6, .47][k]; f[b + 3] = 1; }
    const t = new THREE.DataTexture(f, 256, 128, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; T.env = t;
  }));
  for (const k of ['trees', 'rider']) jobs.push(fetch(`assets/${k}.json`).then(r => { if (!r.ok) throw new Error(k + ' ' + r.status); return r.json(); }).then(t => { T[k] = t; }));
  let n = 0; jobs.forEach(j => j.then(() => step(++n / jobs.length)).catch(() => {})); await Promise.all(jobs); return T;
}
