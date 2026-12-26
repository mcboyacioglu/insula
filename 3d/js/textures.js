// Tüm dokular burada, tarayıcıda çizilir; dışarıdan görsel yüklenmez.
import * as THREE from 'three';
export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
let ANISO = 4; export const setAniso = a => { ANISO = a; };
export const tex = (c, { repeat = true, srgb = true } = {}) => { const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; };
function speckle(g, S, n, r, cols, a, R) { for (let i = 0; i < n; i++) { g.globalAlpha = a * (.4 + R() * .6); g.fillStyle = cols[R() * cols.length | 0]; const s = r * (.5 + R()); g.fillRect(R() * S, R() * S, s, s); } g.globalAlpha = 1; }

export function asphalt(base = '#747270', seed = 1) {
  const S = 1024, [c, g] = canvas(S), R = rng(seed); g.fillStyle = base; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) { const x = R() * S, y = R() * S, r = 60 + R() * 200, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, R() < .5 ? 'rgba(40,40,44,.10)' : 'rgba(170,168,160,.09)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, S, S); }
  speckle(g, S, 26000, 2.2, ['#45464a', '#8b8b8a', '#57585b', '#9b9a96', '#3a3b3f'], .55, R);
  g.strokeStyle = 'rgba(35,35,38,.4)'; g.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) { let x = R() * S, y = R() * S, a = R() * 6.3; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 22; k++) { a += (R() - .5) * .6; x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y); } g.stroke(); }
  return tex(c);
}
export function pavers(seed = 2) {
  const S = 512, [c, g] = canvas(S), R = rng(seed); g.fillStyle = '#8b867d'; g.fillRect(0, 0, S, S);
  const w = 64, h = 32; for (let y = 0; y < S; y += h) for (let x = -w; x < S; x += w) { const v = 150 + R() * 34 | 0; g.fillStyle = `rgb(${v + 6},${v},${v - 9})`; g.fillRect(x + (y / h % 2 ? 32 : 0) + 1.5, y + 1.5, w - 3, h - 3); }
  speckle(g, S, 6000, 2, ['#5d5a55', '#c5bfb2'], .25, R); return tex(c);
}
export function dirt(seed = 3) { const S = 512, [c, g] = canvas(S), R = rng(seed); g.fillStyle = '#94846a'; g.fillRect(0, 0, S, S); speckle(g, S, 14000, 3.5, ['#7b6c54', '#a99a7e', '#6a5c47', '#b7aa90'], .5, R); return tex(c); }
export function noise(seed = 4) {   // zemine yakından bakınca çim dokusu
  const S = 512, [c, g] = canvas(S), R = rng(seed); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 15000; i++) { const v = 60 + R() * 150 | 0; g.strokeStyle = `rgba(${v},${v},${v},.5)`; g.lineWidth = 1 + R() * 1.4; const x = R() * S, y = R() * S, a = R() * 6.3, l = 3 + R() * 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  return tex(c, { srgb: false });
}
export function roofTiles(seed = 5) {
  const S = 512, [c, g] = canvas(S), R = rng(seed); g.fillStyle = '#b9b0aa'; g.fillRect(0, 0, S, S);
  const n = 16, w = S / n, h = S / 12;
  for (let r = 0; r < 12; r++) for (let k = 0; k < n; k++) {
    const x = k * w, y = r * h, v = .78 + R() * .24, q = g.createLinearGradient(x, 0, x + w, 0), m = a => { const u = 255 * v * a | 0; return `rgb(${u},${u},${u})`; };
    q.addColorStop(0, m(.55)); q.addColorStop(.35, m(1)); q.addColorStop(.7, m(.88)); q.addColorStop(1, m(.5)); g.fillStyle = q; g.fillRect(x, y, w, h);
    const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, 'rgba(0,0,0,.42)'); s.addColorStop(.2, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x, y, w, h);
  }
  return tex(c);
}
// Cephe: 4 aks × 2 kat. kind: 0 kepenkli villa, 1 modern, 2 taş/ahşap, 3 dükkân, 4 okul
export function facade(kind) {
  const U = 256, W = U * 4, H = U * 2, [c, g] = canvas(W, H), [rc, rg] = canvas(W / 2, H / 2), R = rng(40 + kind);
  g.fillStyle = '#ece9e2'; g.fillRect(0, 0, W, H); rg.fillStyle = '#e8e8e8'; rg.fillRect(0, 0, W, H); rg.scale(.5, .5);
  speckle(g, W, 9000, 3, ['#d8d4ca', '#fbf9f4'], .35, R);
  if (kind === 2) for (let y = U; y < H; y += 26) for (let x = 0; x < W;) { const w = 30 + R() * 46, v = 140 + R() * 60 | 0; g.fillStyle = `rgb(${v + 12},${v + 2},${v - 16})`; g.fillRect(x, y, w - 3, 23); x += w; }
  if (kind === 4) for (let r = 0; r < 2; r++) { g.fillStyle = '#c9a368'; g.fillRect(0, r * U + 215, W, 41); }
  const glass = (x, y, w, h) => { const q = g.createLinearGradient(x, y, x + w * .5, y + h); q.addColorStop(0, '#6f8798'); q.addColorStop(.45, '#33424f'); q.addColorStop(1, '#1d262e'); g.fillStyle = q; g.fillRect(x, y, w, h); rg.fillStyle = '#1c1c1c'; rg.fillRect(x, y, w, h); if (R() < .6) { g.fillStyle = 'rgba(240,236,225,.5)'; g.fillRect(x, y, w * (.18 + R() * .2), h); g.fillRect(x + w * .78, y, w * .22, h); } };
  const win = (x, y, w, h, n, fr, sill = true) => {
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x - 7, y - 4, w + 16, h + 12); g.fillStyle = fr; g.fillRect(x - 6, y - 6, w + 12, h + 12);
    for (let i = 0; i < n; i++) glass(x + i * w / n + 3, y + 3, w / n - 6, h - 6);
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y, w, 7); if (sill) { g.fillStyle = '#f7f4ee'; g.fillRect(x - 12, y + h + 5, w + 24, 9); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x - 10, y + h + 14, w + 20, 5); }
  };
  for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
    const x = k * U, y = r * U, gr = r === 1;
    if (kind === 0) {
      if (k === 3) { win(x + 92, y + 78, 72, 80, 1, '#fff'); continue; }
      if (k === 1) win(x + 62, y + 46, 132, 200, 2, '#fff', false);
      else { win(x + 70, y + 62, 116, 122, 2, '#fff'); if (k === 0) for (const s of [28, 192]) { g.fillStyle = '#7a5137'; g.fillRect(x + s, y + 56, 36, 134); g.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 12; i++) g.fillRect(x + s + 4, y + 62 + i * 10.5, 28, 3); } }
    } else if (kind === 1) {
      if (k === 3) { g.fillStyle = '#8d6a4b'; g.fillRect(x, y, U, U); g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 16; i++) g.fillRect(x, y + i * 16, U, 2); continue; }
      if (k === 1) win(x + 10, y + 34, 236, 214, 3, '#3a3d42', false); else win(x + 50, y + 54, 156, 134, 2, '#3a3d42');
      g.fillStyle = 'rgba(60,60,64,.5)'; g.fillRect(x, y + 248, U, 6);
    } else if (kind === 2) {
      if (k === 1) win(x + 58, y + 44, 140, 202, 2, '#6b4a30', false); else if (k !== 3) win(x + 66, y + 62, 124, 120, 2, '#6b4a30'); else win(x + 98, y + 70, 60, 90, 1, '#6b4a30');
    } else if (kind === 3) {
      if (gr) { g.fillStyle = '#4a4d52'; g.fillRect(x, y, U, U); win(x + 12, y + 58, 232, 190, k % 2 ? 2 : 3, '#2b2d31', false); g.fillStyle = 'rgba(255,214,150,.22)'; g.fillRect(x + 16, y + 62, 224, 90); }
      else win(x + 44, y + 58, 168, 126, 2, '#f4f4f4');
    } else win(x + 30, y + 54, 196, 120, 3, '#f1f1f1');
    if (kind !== 3 && gr) { const q = g.createLinearGradient(0, y + 200, 0, y + U); q.addColorStop(0, 'rgba(90,80,60,0)'); q.addColorStop(1, 'rgba(90,80,60,.22)'); g.fillStyle = q; g.fillRect(x, y + 200, U, 56); }
  }
  return { map: tex(c), rough: tex(rc, { srgb: false }) };
}
export function stone(seed = 6) {
  const S = 512, [c, g] = canvas(S), R = rng(seed); g.fillStyle = '#8f877a'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 64) for (let x = -R() * 60; x < S;) { const w = 60 + R() * 90, v = 158 + R() * 54 | 0; g.fillStyle = `rgb(${v + 8},${v - 2},${v - 22})`; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, 58, 12); g.fill(); x += w; }
  speckle(g, S, 9000, 3, ['#6e675b', '#cfc6b4'], .25, R); return tex(c);
}
export function leafWall(seed = 7) {   // çit bitkisi
  const S = 512, [c, g] = canvas(S), R = rng(seed); g.fillStyle = '#223316'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) { const f = i / 5200, l = 15 + f * 24 + R() * 8; g.fillStyle = `hsl(${84 + R() * 20},${26 + R() * 16}%,${l * .9}%)`; g.beginPath(); g.ellipse(R() * S, R() * S, 4 + R() * 6, 2.4 + R() * 3, R() * 3.14, 0, 6.3); g.fill(); }
  return tex(c);
}
export function rail() { const [c, g] = canvas(256, 256); g.fillStyle = '#23262b'; for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 12, 10, 8, 246); g.fillRect(0, 26, 256, 9); g.fillRect(0, 226, 256, 9); return tex(c); }
export function wood() { const [c, g] = canvas(256, 256), R = rng(9); for (let i = 0; i < 8; i++) { const v = R() * 26 | 0; g.fillStyle = `rgb(${134 + v},${94 + v},${62 + v})`; g.fillRect(0, i * 32, 256, 30); g.fillStyle = '#3f2b1c'; g.fillRect(0, i * 32 + 30, 256, 2); } speckle(g, 256, 1500, 3, ['#5e4128', '#a77d57'], .3, R); return tex(c); }
// Yaprak kümesi (alfa). kind 0 geniş yapraklı, 1 çam
export function leaves(kind) {
  const S = 512, [c, g] = canvas(S), R = rng(20 + kind);
  const n = kind ? 900 : 620;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, d = Math.sqrt(R()) * S * .44, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d * .82, f = i / n;
    g.save(); g.translate(x, y); g.rotate(R() * 6.283);
    if (kind) { g.strokeStyle = `hsl(${105 + R() * 25},${26 + R() * 14}%,${13 + f * 17 + R() * 6}%)`; g.lineWidth = 3; g.beginPath(); for (let k = -3; k <= 3; k++) { g.moveTo(0, 0); g.lineTo(k * 7, -34 + Math.abs(k) * 3); } g.stroke(); }
    else { g.fillStyle = `hsl(${74 + R() * 30},${28 + R() * 18}%,${17 + f * 18 + R() * 9}%)`; g.beginPath(); g.ellipse(0, 0, 15 + R() * 7, 7 + R() * 4, 0, 0, 6.3); g.fill(); }
    g.restore();
  }
  // saydam kenarların kararmaması için rengi dışarı taşı
  const [o, q] = canvas(S); q.fillStyle = kind ? '#24351f' : '#3c5423'; q.fillRect(0, 0, S, S); q.globalAlpha = 1; q.drawImage(c, 0, 0);
  const A = g.getImageData(0, 0, S, S), B = q.getImageData(0, 0, S, S); for (let i = 3; i < A.data.length; i += 4) B.data[i] = A.data[i];
  const t = new THREE.DataTexture(new Uint8Array(B.data.buffer), S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = ANISO; t.needsUpdate = true; return t;
}
export function grassTuft() {
  const S = 128, [c, g] = canvas(S), R = rng(31);
  for (let i = 0; i < 46; i++) { const x = 14 + R() * 100, h = 40 + R() * 78; g.strokeStyle = `hsl(${66 + R() * 30},${28 + R() * 16}%,${30 + R() * 24}%)`; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, S); g.quadraticCurveTo(x, S - h * .6, x + (R() - .5) * 40, S - h); g.stroke(); }
  return tex(c, { repeat: false });
}
export function streetSign(name) {
  const [c, g] = canvas(512, 160); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#123f8c'; g.fillRect(8, 8, 496, 144);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '500 26px Inter,sans-serif'; g.fillText('ZEKERİYAKÖY MAHALLESİ', 256, 46);
  let s = 58; do g.font = `700 ${s}px Inter,sans-serif`; while (g.measureText(name).width > 470 && --s > 18); g.fillText(name, 256, 112); return tex(c, { repeat: false });
}
export function shopSign(name, i) {
  const [c, g] = canvas(512, 112), P = [['#1d2b3a', '#fff'], ['#f4efe4', '#3b2a1e'], ['#7d1f26', '#fff'], ['#1f4a3a', '#f2e9cf'], ['#2a2a2c', '#ffd98a'], ['#d9e3e6', '#17323c']][i % 6];
  g.fillStyle = P[0]; g.fillRect(0, 0, 512, 112); g.fillStyle = P[1]; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 60; do g.font = `700 ${s}px Inter,sans-serif`; while (g.measureText(name).width > 470 && --s > 16); g.fillText(name, 256, 58); return tex(c, { repeat: false });
}
