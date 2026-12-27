// Tarayıcıda çizilen küçük dokular: tabelalar, parmaklık, bayrak.
import * as THREE from 'three';
export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
let ANISO = 4; export const setAniso = a => { ANISO = a; };
export const tex = (c, { repeat = true, srgb = true } = {}) => { const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; };
export function rail() { const [c, g] = canvas(256, 256); g.fillStyle = '#23262b'; for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 12, 10, 8, 246); g.fillRect(0, 26, 256, 9); g.fillRect(0, 226, 256, 9); return tex(c); }
export function streetSign(name) {   // kırmızı bayrak tabela, altta beyaz şerit
  const [c, g] = canvas(512, 176); g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, 512, 176); g.fillStyle = '#b3161d'; g.fillRect(7, 7, 498, 124); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; let s = 68; const n = name.toLocaleUpperCase('tr'); do g.font = `700 ${s}px Inter,Arial,sans-serif`; while (g.measureText(n).width > 468 && --s > 18); g.fillText(n, 256, 72);
  g.fillStyle = '#23262b'; g.font = '600 25px Inter,Arial,sans-serif'; g.fillText('ZEKERİYAKÖY MAH.   SARIYER', 256, 153); return tex(c, { repeat: false });
}
export function banner() { const [c, g] = canvas(128, 384); const q = g.createLinearGradient(0, 0, 0, 384); q.addColorStop(0, '#3f8f4f'); q.addColorStop(1, '#9cc65a'); g.fillStyle = q; g.fillRect(0, 0, 128, 384); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 84, 34, 0, 6.3); g.fill(); g.save(); g.translate(64, 250); g.rotate(-Math.PI / 2); g.font = '700 34px Inter,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ZEKERİYAKÖY', 0, 0); g.restore(); return tex(c, { repeat: false }); }
export function manhole() { const S = 256, [c, g] = canvas(S); g.translate(128, 128); g.fillStyle = '#4a4744'; g.beginPath(); g.arc(0, 0, 126, 0, 6.3); g.fill(); g.fillStyle = '#6b655f'; g.beginPath(); g.arc(0, 0, 108, 0, 6.3); g.fill(); g.save(); g.clip(); g.fillStyle = '#45413d'; for (let y = -6; y < 7; y++) for (let x = -6; x < 7; x++) g.fillRect(x * 18 + (y & 1 ? 9 : 0) - 5, y * 18 - 3, 11, 6); g.restore(); g.strokeStyle = '#383532'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 108, 0, 6.3); g.stroke(); return tex(c, { repeat: false }); }
export function shopSign(name, i) {
  const [c, g] = canvas(512, 112), P = [['#1d2b3a', '#fff'], ['#f4efe4', '#3b2a1e'], ['#7d1f26', '#fff'], ['#1f4a3a', '#f2e9cf'], ['#2a2a2c', '#ffd98a'], ['#d9e3e6', '#17323c']][i % 6];
  g.fillStyle = P[0]; g.fillRect(0, 0, 512, 112); g.fillStyle = P[1]; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 60; do g.font = `700 ${s}px Inter,sans-serif`; while (g.measureText(name).width > 470 && --s > 16); g.fillText(name, 256, 58); return tex(c, { repeat: false });
}
