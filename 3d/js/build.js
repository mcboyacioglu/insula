// Ağ kurma yardımcıları.
import * as THREE from 'three';
export const col = h => new THREE.Color(h), rgb = h => col(h).toArray();
export class Build {              // köşe biriktirici; fac: cephe hücresi bilgisi taşır
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.a = []; this.b = []; this.i = []; }
  v(p, n, u, k, a, b) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u[0], u[1]); this.c.push(k[0], k[1], k[2]); if (a) { this.a.push(...a); this.b.push(...b); } return this.p.length / 3 - 1; }
  nrm(a, b, c) { const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = c[0] - a[0], y2 = c[1] - a[1], z2 = c[2] - a[2], n = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2], l = Math.hypot(...n) || 1; return n.map(v => v / l); }
  tri(a, b, c, ua, ub, uc, k = [1, 1, 1]) { const n = this.nrm(a, b, c), i = this.v(a, n, ua, k); this.v(b, n, ub, k); this.v(c, n, uc, k); this.i.push(i, i + 1, i + 2); }
  quad(a, b, c, d, u0, v0, u1, v1, k = [1, 1, 1], fa) {      // a,b alt; c,d üst
    let n = this.nrm(a, b, c); if (!Number.isFinite(n[0]) || n[0] === 0 && n[1] === 0 && n[2] === 0) n = this.nrm(a, c, d);
    const i = this.v(a, n, [u0, v0], k, fa?.[0], fa?.[4]); this.v(b, n, [u1, v0], k, fa?.[1], fa?.[4]); this.v(c, n, [u1, v1], k, fa?.[2], fa?.[4]); this.v(d, n, [u0, v1], k, fa?.[3], fa?.[4]); this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // yönlü kutu: merkez taban c, eksen (ux,uz) boyunca w, dik yönde d
  obox(c, ux, uz, w, h, d, k, skip = '') {
    const P = (s, y, t) => [c[0] + ux * s + uz * -t, c[1] + y, c[2] + uz * s + ux * t], a = w / 2, b = d / 2;     // t ekseni = u'nun dik yönü
    if (!skip.includes('f')) this.quad(P(-a, 0, b), P(a, 0, b), P(a, h, b), P(-a, h, b), 0, 0, w, h, k); if (!skip.includes('b')) this.quad(P(a, 0, -b), P(-a, 0, -b), P(-a, h, -b), P(a, h, -b), 0, 0, w, h, k);
    this.quad(P(a, 0, b), P(a, 0, -b), P(a, h, -b), P(a, h, b), 0, 0, d, h, k); this.quad(P(-a, 0, -b), P(-a, 0, b), P(-a, h, b), P(-a, h, -b), 0, 0, d, h, k);
    this.quad(P(-a, h, b), P(a, h, b), P(a, h, -b), P(-a, h, -b), 0, 0, w, d, k); if (!skip.includes('u')) this.quad(P(-a, 0, -b), P(a, 0, -b), P(a, 0, b), P(-a, 0, b), 0, 0, w, d, k);
  }
  geo() {
    const g = new THREE.BufferGeometry(), F = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), s)); F('position', this.p, 3); F('uv', this.u, 2);
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n, v => Math.round(v * 127)), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.c, v => Math.min(255, v * 255)), 3, true));
    if (this.a.length) { g.setAttribute('a1', new THREE.BufferAttribute(Int16Array.from(this.a), 4)); g.setAttribute('a2', new THREE.BufferAttribute(Int16Array.from(this.b), 4)); }
    g.setIndex(new THREE.BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); return g;
  }
}
export class Chunks {             // malzeme × karo başına tek ağ
  constructor(size) { this.s = size; this.m = new Map(); }
  get(mat, x, z) { const k = mat + '|' + Math.floor(x / this.s) + '|' + Math.floor(z / this.s); let b = this.m.get(k); if (!b) this.m.set(k, b = new Build()); return b; }
  add(scene, mats, { cast = true, far = 0 } = {}) { const r = []; for (const [k, b] of this.m) { const n = k.split('|')[0], g = b.geo(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mats[n]); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; if (far && mats[n].userData.far) m.userData.far = mats[n].userData.far; scene.add(m); r.push(m); } this.m.clear(); return r; }
}
