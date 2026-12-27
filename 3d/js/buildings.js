// Binalar: gerçek taban planı ve kat sayısı; cephe düzeni, balkon, saçak, baca, dış ünite tohumdan türetilir.
import * as THREE from 'three';
import { Chunks, rgb } from './build.js';
import { facade } from './facade.js';
import { pbr, fx } from './shade.js';
import * as X from './textures.js';

const TINT = ['#fffdf6', '#fff6e2', '#f7e3bd', '#f3cfa0', '#f2c3a4', '#eedcbc', '#e9e6de', '#fbe6a8', '#e6c9a0', '#ffffff', '#fbf3e4', '#d9b48f', '#f4efe6'].map(rgb), ROOF = ['#ffffff', '#ffe9dc', '#f3d6c8', '#ffeadf', '#e6cfc4', '#fff5ec', '#c9b3a8'].map(rgb);
const WHITE = rgb('#f2efe8'), DARK = rgb('#33363b'), WOOD = rgb('#6b4329'), GREY = rgb('#a5a49f'), ZINC = rgb('#8d9298');
export function materials(T, lite) {
  const D = THREE.DoubleSide, std = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, ...o });
  return {
    plaster: facade(T, 'plaster', 2.2, { normalScale: new THREE.Vector2(.35, .35), color: new THREE.Color(1.75, 1.75, 1.75) }), brick: facade(T, 'brick', 2, { color: new THREE.Color(2.7, 2.3, 2.1) }), stone: facade(T, 'stone', 3, { color: new THREE.Color(1.5, 1.5, 1.5) }),
    roof: pbr(T, 'roof', 2.6, { vertexColors: true, side: D, normalScale: new THREE.Vector2(1.3, 1.3) }, { map: 'diffuseColor.rgb *= vec3(1.05, .82, .72); diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.34, .5, .16))), diffuseColor.rgb, .70) * vec3(.96, .93, .92) * (.62 + .5 * fbm(vWP.xz * .7)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10, .095, .075), .35 * smoothstep(.55, .8, fbm(vWP.xz * .23 + 4.)));', lm: null }),
    base: pbr(T, 'wall', 1.7, { vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }, { key: 'temel', map: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.40, .375, .33), .38);' }), plain: fx(std({ side: D }), { key: 'pl' }), deck: pbr(T, 'concrete', 3, { vertexColors: true, side: D }, { lm: null }),
    rail: fx(new THREE.MeshStandardMaterial({ map: X.rail(), alphaTest: .5, side: D, roughness: .5 }), { key: 'rail' }), glass: fx(new THREE.MeshStandardMaterial({ color: 0x9fb4b8, transparent: true, opacity: .28, roughness: .05, side: D, depthWrite: false, envMapIntensity: 1.5 }), { key: 'gl' }),
  };
}
export function buildings(W) {
  const { d, R } = W, C = new Chunks(290), E = new Chunks(145), m = W.mats = materials(W.T, W.lite); W.shops = [];
  const R2 = X.rng(77), parts = [], place = function* () { yield* d.bld; yield* parts; };      // parts: evlerden çıkan cumba hacimleri
  for (const b of place()) {
    const P = []; for (let i = 0; i < b.p.length; i += 2) P.push([b.p[i] / 100, b.p[i + 1] / 100]);
    const n = P.length, cx = P.reduce((s, p) => s + p[0], 0) / n, cz = P.reduce((s, p) => s + p[1], 0) / n, hs = P.map(p => W.hz(p[0], p[1])), lo = Math.min(...hs), g0 = b.g0 ?? Math.min(lo + 2.2, hs.reduce((a, c) => a + c, 0) / n + .35), fh = b.k === 1 ? 3.5 : b.k === 2 ? 3.6 : b.k === 3 ? 2.5 : 3, top = g0 + b.f * fh;
    const st = b.st, style = st ? st.style : b.k === 1 ? 3 : b.k === 2 ? 4 : b.k === 3 ? 5 : [0, 0, 0, 0, 1, 1, 2][R() * 7 | 0], tint = st ? st.tint : TINT[R() * TINT.length | 0], rc = st ? st.rc : ROOF[R() * ROOF.length | 0], wall = st ? st.wall : b.k === 0 && R() < .1 ? 'brick' : 'plaster', low = style === 2 ? 'stone' : wall, seed = R() * 900 | 0;
    const ww = .5 + R() * .35, wh = st ? st.wh : 1.25 + R() * .3, shut = st ? st.shut : style === 0 && R() < .3 ? [WOOD, rgb('#3f4b3a'), WHITE][R() * 3 | 0] : null, trim = st ? st.trim : R() < .8 ? WHITE : tint, glassy = style === 1 && R() < .6;
    const pl = E.get('plain', cx, cz), ST = C.get('base', cx, cz), dx = b.d[0] / 100 - cx, dz = b.d[1] / 100 - cz, S = []; let best = null, area = 0; for (let i = 0; i < n; i++) { const a = P[i], c = P[(i + 1) % n]; area += a[0] * c[1] - c[0] * a[1]; }
    for (let i = 0; i < n; i++) {
      const A = P[(i + 1) % n], B = P[i], ex = B[0] - A[0], ez = B[1] - A[1], L = Math.hypot(ex, ez); if (L < .15) continue; const w = { A, B, L, ux: ex / L, uz: ez / L, nx: -ez / L, nz: ex / L }; S.push(w);
      w.sc = (w.nx * dx + w.nz * dz) / (Math.hypot(dx, dz) || 1) * Math.min(L, 9); if (!best || w.sc > best.sc) best = w;
    }
    if (st) S.splice(0, S.length, ...S.filter(w => w.nx * st.nx + w.nz * st.nz > -.5)); let bayAt = -1;
    for (const w of S) {
      const { A, B, L, ux, uz, nx, nz } = w, bays = L < 2.2 ? 1 : Math.max(1, Math.round(L / (style === 4 ? 3.8 : 3.2))), bw = L / bays, front = w === best, at = (s, o, y) => [A[0] + ux * s + nx * o, y, A[1] + uz * s + nz * o];
      ST.quad(at(0, .03, lo - 1), at(L, .03, lo - 1), at(L, .03, g0), at(0, .03, g0), 0, lo - 1, L, g0, [.95, .95, .95]);
      const door = front && style < 3 && !st ? bays >> 1 : -1, garage = front && style < 3 && bays > 3 && R() < .45 ? 0 : -1, balc = front && b.k === 0 && L > 5 && !st ? (R() < .75 ? new Set(bays < 4 ? [bays >> 1] : [1, bays - 2]) : new Set()) : new Set();
      // cumba: kapı ve balkon olmayan bir göz, zeminden saçağa kadar 1 m öne çıkar, kendi beşik çatısıyla
      if (front && !st && b.k === 0 && b.r === 1 && style < 3 && bays > 2 && L > 8 && bw > 2.5 && R2() < .55) { const c = [0, bays - 1].filter(j => j !== door && j !== garage && !balc.has(j)); if (c.length) { bayAt = c[R2() * c.length | 0]; const o = .9 + R2() * .4, s0 = bayAt * bw + .12, s1 = (bayAt + 1) * bw - .12, dp = (s1 - s0) * .62 + .4, q = (s, t) => { const v = at(s, t, 0); return [v[0], v[2]]; }, C4 = [q(s0, o), q(s1, o), q(s1, -dp), q(s0, -dp)], ok = W.sample(W.mPaved, ...q(s0, o + .4)) < 60 || W.roadAt(...q((s0 + s1) / 2, o + 1)) < 20; if (ok && dp * 1.05 + o > (s1 - s0) * .9) { let a = 0; for (let i = 0; i < 4; i++) { const u = C4[i], v = C4[(i + 1) % 4]; a += u[0] * v[1] - v[0] * u[1]; } if (a * area < 0) C4.reverse(); parts.push({ p: C4.flat().map(v => v * 100), f: b.f, k: 0, r: 1, d: [(at((s0 + s1) / 2, 30, 0)[0]) * 100, (at((s0 + s1) / 2, 30, 0)[2]) * 100], g0, st: { style, tint: R2() < .35 ? TINT[R2() * TINT.length | 0] : tint, rc, wall: wall, wh, shut, trim, nx, nz } }); } else bayAt = -1; } }
      for (let f = 0; f < b.f; f++) {
        const W1 = C.get(f ? wall : low, cx, cz), k = f || low !== 'stone' ? tint : [1, .97, .92], y = g0 + f * fh;
        for (let j = 0; j < bays; j++) {
          if (j === bayAt && front) { const s0 = j * bw, a = bw / 2 * 100, H = fh * 100; W1.quad(at(s0, 0, y), at(s0 + bw, 0, y), at(s0 + bw, 0, y + fh), at(s0, 0, y + fh), s0, y, s0 + bw, y + fh, k, [[-a, 0, 0, 0], [a, 0, 0, 0], [a, H, 0, 0], [-a, H, 0, 0], [0, 0, seed, f * fh * 100]]); continue; }
          let ty = 1, hw = Math.min(ww, bw / 2 - .3), h = wh, sill = .95; const r = R();
          if (L < 2.2 || hw < .3 || style === 5 && !front) ty = 0; else if (style === 3) { if (f === 0 && (front || r < .5)) { ty = 3; hw = bw / 2 - .14; h = 2.75; sill = .12; } else { hw = Math.min(1, bw / 2 - .3); } }
          else if (style === 4) { hw = bw / 2 - .35; h = 1.7; } else if (style === 1) { ty = 4; if (front || r < .4) { hw = bw / 2 - .28; h = 2.25; sill = .25; } else { h = 1.5; } }
          if (style < 3) { if (f === 0 && j === door) { ty = 5; hw = .55; h = 2.2; sill = .02; } else if (f === 0 && j === garage) { ty = 6; hw = Math.min(1.35, bw / 2 - .15); h = 2.2; sill = 0; } else if (f && balc.has(j) || f === 0 && style === 0 && r < .16) { ty = ty === 4 ? 4 : 2; hw = Math.min(.85, bw / 2 - .25); h = 2.2; sill = .03; } else if (!front && r > .8) ty = 0; }
          if (style === 5 && ty) { ty = 6; hw = Math.min(1.3, bw / 2 - .2); h = 2; sill = 0; }
          const s0 = j * bw, s1 = s0 + bw, a = bw / 2 * 100, H = fh * 100, wa = hw * 100, B2 = [sill * 100, ty, (seed + f * 97 + j * 31 + (nx * 50 | 0) + 400) % 3000, f * fh * 100], c = s0 + bw / 2;
          W1.quad(at(s0, 0, y), at(s1, 0, y), at(s1, 0, y + fh), at(s0, 0, y + fh), s0, y, s1, y + fh, k, [[-a, 0, wa, h * 100], [a, 0, wa, h * 100], [a, H, wa, h * 100], [-a, H, wa, h * 100], B2]);
          if (ty && ty < 5 && ty !== 3 && sill > .1) pl.obox(at(c, .05, y + sill - .06), ux, uz, hw * 2 + .2, .06, .14, trim, 'b');
          if (shut && ty === 1) for (const q of [-1, 1]) pl.obox(at(c + q * (hw + hw * .48 + .03), .035, y + sill - .02), ux, uz, hw * .92, h + .04, .05, shut, 'b');
          if (ty === 5) {                  // sahanlık, zemine kadar inen basamaklar; sundurma ya da sütunlu giriş
            const Q = E.get('plain', cx, cz), SB = E.get('deck', cx, cz), G = (o) => { const v = at(c, o, 0); return W.hz(v[0], v[2]); }, por = style !== 1 && R2() < .55, D = por ? 1.5 : 1.05, hwL = por ? 1.35 : 1;
            const cnt = (g) => Math.max(0, Math.min(11, Math.ceil((y - g - .08) / .17))), run = (pt) => { let g = pt(.6), n = cnt(g); g = pt(n * .29); return [g, cnt(g)]; };
            let [gy, ns] = run(o => G(D + o)), side = 0; const paved = o => { const v = at(c, o, 0); return W.sample(W.mPaved, v[0], v[2]) > 40; };
            if (ns > 1 && [.3, .7, 1.1].some(k => paved(D + ns * .29 * k))) { side = c < L / 2 ? 1 : -1; [gy, ns] = run(o => { const v = at(c + side * (hwL + o), D / 2, 0); return W.hz(v[0], v[2]); }); }      // kaldırıma taşacaksa merdiven duvar boyunca iner
            const bt = Math.min(gy, G(0), G(D)) - .6, sp = (o, e, h) => side ? at(c + side * (hwL + o), D / 2 + e * (D / 2 - .05), h) : at(c + e * .82, D + o, h);
            SB.obox(at(c, D / 2, bt), ux, uz, hwL * 2, y - .03 - bt, D, [1.15, 1.12, 1.06]); for (let i = 0; i < ns; i++) SB.obox(sp(.145 + i * .29, 0, bt), ux, uz, side ? .3 : 1.7, y - .03 - (i + 1) * .17 - bt, side ? D : .3, [1.2, 1.17, 1.1]);
            if (ns > 3) for (const g of side ? [1] : [-1, 1]) E.get('rail', cx, cz).quad(sp(0, g, y - .02), sp(ns * .29, g, y - .02 - ns * .17), sp(ns * .29, g, y + .9 - ns * .17), sp(0, g, y + .9), 0, 0, ns * .29, 1);
            if (side && y - gy > .5) E.get('rail', cx, cz).quad(at(c - hwL, D - .05, y - .02), at(c + hwL, D - .05, y - .02), at(c + hwL, D - .05, y + .9), at(c - hwL, D - .05, y + .9), 0, 0, hwL * 2, 1);
            if (por) { for (const g of [-1, 1]) { Q.obox(at(c + g * 1.15, D - .2, y - .03), ux, uz, .24, 2.6, .24, trim); Q.obox(at(c + g * 1.15, D - .2, y - .03), ux, uz, .34, .16, .34, trim); Q.obox(at(c + g * 1.15, D - .2, y + 2.42), ux, uz, .34, .1, .34, trim); } Q.obox(at(c, D / 2, y + 2.52), ux, uz, 2.75, .24, D + .1, trim); if (style === 0 && fh > 2.9) gablet(C.get('roof', cx, cz), Q, at, c, 1.38, D + .05, 0, y + 2.76, .5, rc, trim); }
            else Q.obox(at(c, .6, y + 2.42), ux, uz, 2.1, .11, 1.2, trim);
          }
          if (ty === 1 && f && !front && r < .22) pl.obox(at(c + hw + .6, .24, y + .5), ux, uz, .8, .56, .3, WHITE, 'b');       // klima dış ünitesi
          if (f && balc.has(j)) balcony(E, at, c, y, Math.min(bw * (bays < 4 ? 1.1 : .96), 4.2), 1.35, cx, cz, ux, uz, trim, glassy || seed % 3 === 0);
        }
        if (f && style !== 1 && L > 2.2) pl.quad(at(0, .035, y - .1), at(L, .035, y - .1), at(L, .035, y + .06), at(0, .035, y + .06), 0, 0, 1, 1, trim), pl.quad(at(0, .035, y + .06), at(L, .035, y + .06), at(L, 0, y + .06), at(0, 0, y + .06), 0, 0, 1, 1, trim);
      }
      if (w !== best && L > 5 && R() < .5) pl.obox(at(.18, .07, g0 - .2), ux, uz, .09, top - g0 + .15, .09, b.k ? ZINC : trim, 'bu');
    }
    if (b.s && best) b.s.slice(0, Math.max(1, Math.floor(best.L / 4))).forEach((name, i, a) => { const f = (i + .5) / a.length, w = Math.min(4.2, best.L / a.length * .9); W.shops.push({ name, x: best.A[0] + best.ux * best.L * f + best.nx * .16, z: best.A[1] + best.uz * best.L * f + best.nz * .16, y: g0 + 3.2, a: Math.atan2(best.nx, best.nz), w }); });
    const Q = C.get('roof', cx, cz), dk = C.get('deck', cx, cz);
    if (b.r === 1) { const h = hip(Q, pl, P, top, rc, st ? () => 0 : R, trim, b.k === 0, !!st); if (b.k === 0 && !st && best && best.L > 7 && R2() < .45 && (h.hipped || Math.abs(h.ux * best.nx + h.uz * best.nz) < .5)) dormers(W, C, E, best, h, top, rc, tint, trim, wall, cx, cz, seed, R2, bayAt); }
    else if (b.r === 2) { const [V, I] = b.m, v = i => [V[i * 3] / 100, top - .1 + V[i * 3 + 2] / 100, V[i * 3 + 1] / 100]; for (let i = 0; i < I.length; i += 3) { const [a, c, e] = [v(I[i]), v(I[i + 1]), v(I[i + 2])], N = Q.nrm(a, c, e), l = Math.hypot(N[0], N[2]) || 1, sx = N[0] / l, sz = N[2] / l, u = p => [p[0] * -sz + p[2] * sx, (p[1] - top) * 2.2]; Q.tri(a, c, e, u(a), u(c), u(e), rc); } }
    else {
      const sh = P.map(p => new THREE.Vector2(p[0], p[1])), v = i => [P[i][0], top, P[i][1]], u = i => [P[i][0], P[i][1]];
      for (const [a, c, e] of THREE.ShapeUtils.triangulateShape(sh, [])) dk.tri(v(a), v(e), v(c), u(a), u(e), u(c), [.8, .8, .8]);
      for (const { A, B, L, nx, nz } of S) { const p = (q, o, h) => [q[0] + nx * o, top + h, q[1] + nz * o]; pl.quad(p(A, .06, -.12), p(B, .06, -.12), p(B, .06, .6), p(A, .06, .6), 0, 0, L, 1, trim); pl.quad(p(A, .06, .6), p(B, .06, .6), p(B, -.18, .6), p(A, -.18, .6), 0, 0, L, 1, trim); pl.quad(p(B, -.18, 0), p(A, -.18, 0), p(A, -.18, .6), p(B, -.18, .6), 0, 0, L, 1, trim); }
    }
    if (b.k === 0 && !st) {
      const a = P[0], c = P[n >> 1], pt = f => [a[0] + (c[0] - a[0]) * f, 0, a[1] + (c[1] - a[1]) * f], ux = best.ux, uz = best.uz;
      if (b.r && R() < .85) { const q = pt(.36 + R() * .1); q[1] = top + .5; pl.obox(q, ux, uz, .75, 2.3 + R() * .4, .6, tint); q[1] += 2.5; pl.obox(q, ux, uz, .95, .12, .8, GREY); }
      if (R() < .3) { const q = pt(.6); q[1] = top + (b.r ? 1.7 : .3); pl.obox(q, 1, 0, 1.9, .5, .5, WHITE); const Z = q[2], Y = q[1]; pl.quad([q[0] - .9, Y - .55, Z + 1.7], [q[0] + .9, Y - .55, Z + 1.7], [q[0] + .9, Y + .3, Z + .2], [q[0] - .9, Y + .3, Z + .2], 0, 0, 1, 1, [.03, .04, .07]); }      // güneş enerjili su ısıtıcı
    }
  }
  if (d.mosque) mosque(W);
  C.add(W.scene, m); W.detail = E.add(W.scene, m);
}
function balcony(E, at, c, y, w, D, cx, cz, ux, uz, trim, glass) {
  const pl = E.get('plain', cx, cz), ra = E.get(glass ? 'glass' : 'rail', cx, cz), a = c - w / 2, b = c + w / 2; pl.obox(at(c, D / 2, y - .2), ux, uz, w, .2, D, trim, 'b');
  const q = (p, r, L) => ra.quad(at(...p, y + .02), at(...r, y + .02), at(...r, y + 1.02), at(...p, y + 1.02), 0, 0, L, 1); q([a, D - .05], [b, D - .05], w); q([a + .04, 0], [a + .04, D - .05], D); q([b - .04, D - .05], [b - .04, 0], D);
  const h = [.12, .125, .14]; pl.obox(at(c, D - .05, y + 1), ux, uz, w, .05, .06, h); pl.obox(at(a + .04, D / 2, y + 1), -uz, ux, D, .05, .05, h); pl.obox(at(b - .04, D / 2, y + 1), -uz, ux, D, .05, .05, h);
}
function gablet(Q, pl, at, c, hw, o1, o0, y, sl, rc, trim) {      // küçük beşik çatı: cepheye dik mahya
  const h = hw * sl, x = .16, d = x * sl, t = .09, O = o1 + .18, l = Math.hypot(hw + x, h + d); for (const g of [-1, 1]) { const e = c + g * (hw + x); Q.quad(at(e, O, y - d), at(e, o0, y - d), at(c, o0, y + h), at(c, O, y + h), 0, 0, O - o0, l, rc); pl.quad(at(e, O, y - d - t), at(c, O, y + h - t), at(c, O, y + h + .02), at(e, O, y - d + .02), 0, 0, 1, 1, trim); pl.quad(at(e, O, y - d - t), at(e, o0, y - d - t), at(e, o0, y - d + .02), at(e, O, y - d + .02), 0, 0, 1, 1, trim); }
  pl.tri(at(c - hw, o1, y), at(c + hw, o1, y), at(c, o1, y + h), [0, 0], [0, 0], [0, 0], trim);
}
function dormers(W, C, E, w, h, top, rc, tint, trim, wall, cx, cz, seed, R, bay) {      // çatı katı pencereleri
  const { A, L, ux, uz, nx, nz } = w, at = (s, o, y) => [A[0] + ux * s + nx * o, y, A[1] + uz * s + nz * o], n = L > 12 && R() < .6 ? 2 : 1, back = .55, y0 = top - .1 + (back + h.e) * .5 - .12, H = 1.32, hw = .78, dp = Math.min(3.4, (H + .3) * 2), pl = E.get('plain', cx, cz), F = C.get(wall, cx, cz); if (h.hw < 3.2) return;
  for (let i = 0; i < n; i++) { const c = n > 1 ? L * (i ? .7 : .3) : L * .5, a = hw * 100; F.quad(at(c - hw, -back, y0), at(c + hw, -back, y0), at(c + hw, -back, y0 + H), at(c - hw, -back, y0 + H), 0, 0, 2 * hw, H, tint, [[-a, 0, 48, 88], [a, 0, 48, 88], [a, H * 100, 48, 88], [-a, H * 100, 48, 88], [26, 1, seed + i * 7 + 11, 600]]);
    for (const g of [-1, 1]) { const q = [at(c + g * hw, -back, y0), at(c + g * hw, -back - dp, y0), at(c + g * hw, -back - dp, y0 + H), at(c + g * hw, -back, y0 + H)]; pl.quad(...(g > 0 ? q : [q[1], q[0], q[3], q[2]]), 0, 0, 1, 1, tint); }
    gablet(C.get('roof', cx, cz), pl, at, c, hw, -back, -back - dp - .6, y0 + H, .55, rc, trim); }
}
function hip(Q, pl, P, y, k, R, trim, eave, part) {      // dikdörtgen plan: kırma ya da beşik çatı, saçak, mahya
  let [a, b, c, d] = P; const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]); if (len(a, b) < len(b, c)) [a, b, c, d] = [b, c, d, a];
  const L = len(a, b), W = len(b, c), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, vx = (c[0] - b[0]) / W, vz = (c[1] - b[1]) / W, e = part ? .28 : eave ? .65 : .35, q = (s, t) => [a[0] + ux * s + vx * t, a[1] + uz * s + vz * t], hw = W / 2 + e, H = hw * .5, gable = R() < .22 ? 0 : 1;
  const o = [q(-e, -e), q(L + e, -e), q(L + e, W + e), q(-e, W + e)], i0 = gable ? Math.min(hw, L / 2 + e) - e : -e, r0 = q(i0, W / 2), r1 = q(L - i0, W / 2), sl = Math.hypot(hw, H), V = (p, h = 0) => [p[0], y - .1 + h, p[1]], ll = L + 2 * e;
  const face = (p1, p2, r2, r1, u, s1, s2) => { Q.tri(V(p1), V(p2), V(r2, H), [0, 0], [u, 0], [s2, sl], k); if (r1) Q.tri(V(p1), V(r2, H), V(r1, H), [0, 0], [s2, sl], [s1, sl], k); };
  face(o[1], o[0], r0, r1, ll, i0 + e, ll - i0 - e); face(o[3], o[2], r1, r0, ll, i0 + e, ll - i0 - e);
  if (gable) { face(o[2], o[1], r1, null, W + 2 * e, 0, hw); face(o[0], o[3], r0, null, W + 2 * e, 0, hw); }
  else { const A = q(0, 0), B = q(0, W), C = q(L, 0), D = q(L, W), m0 = q(0, W / 2), m1 = q(L, W / 2); pl.tri(V(B), V(A), V(m0, H), [0, 0], [0, 0], [0, 0], trim); pl.tri(V(C), V(D), V(m1, H), [0, 0], [0, 0], [0, 0], trim);
    for (const [E1, E2, r, g0, g1] of [[o[0], o[3], r0, A, B], [o[1], o[2], r1, C, D]]) for (const [E, g] of [[E1, g0], [E2, g1]]) { const m = r === r0 ? m0 : m1, bx = (r[0] - m[0]) / e * .03, bz = (r[1] - m[1]) / e * .03, X = [E[0] + bx, E[1] + bz], Y = [r[0] + bx, r[1] + bz], gi = [E[0] + m[0] - r[0], E[1] + m[1] - r[1]]; pl.quad(V(X, -.2), V(Y, H - .2), V(Y, H + .05), V(X, .05), 0, 0, 1, 1, trim); pl.quad(V(Y, H - .2), V(X, -.2), V(X, .05), V(Y, H + .05), 0, 0, 1, 1, trim); pl.quad(V(E, -.05), V(r, H - .05), V(m, H - .05), V(gi, -.05), 0, 0, 1, 1, trim); pl.quad(V(r, H - .05), V(E, -.05), V(gi, -.05), V(m, H - .05), 0, 0, 1, 1, trim); } }      // alınlık: rüzgâr tahtası ve saçak altı
  for (let i = 0; i < 4; i++) { const A = o[(i + 1) % 4], B = o[i]; pl.quad(V(A, -.2), V(B, -.2), V(B, .03), V(A, .03), 0, 0, 1, 1, trim); }
  for (let i = 0; i < 4 && eave; i++) { if (!gable && i % 2) continue; const A = o[(i + 1) % 4], B = o[i], dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz), gx = -dz / l * .09, gz = dx / l * .09, m = p => [p[0] + gx, y - .19, p[1] + gz], t = p => [p[0] + gx * 1.35, y - .06, p[1] + gz * 1.35], b = p => [p[0], y - .24, p[1]], G = [.30, .27, .25]; pl.quad(b(A), b(B), m(B), m(A), 0, 0, 1, 1, G); pl.quad(m(A), m(B), t(B), t(A), 0, 0, 1, 1, G); }      // yağmur oluğu
  pl.quad(V(o[0], -.19), V(o[1], -.19), V(o[2], -.19), V(o[3], -.19), 0, 0, 1, 1, [.62, .58, .52]);
  const out = { hipped: !!gable, ux, uz, e, hw };
  const cap = (p, h0, r, h1) => { const A = V(p, h0), B = V(r, h1), dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1, X = -dz / l * .16, Z = dx / l * .16, t = Math.hypot(l, h1 - h0), up = v => [v[0], v[1] + .11, v[2]], s = (v, g) => [v[0] + X * g, v[1] - .02, v[2] + Z * g]; Q.quad(s(A, 1), s(B, 1), up(B), up(A), 0, .1, t, .3, k); Q.quad(s(B, -1), s(A, -1), up(A), up(B), 0, .1, t, .3, k); };
  cap(r0, H, r1, H); if (gable) { cap(o[0], 0, r0, H); cap(o[3], 0, r0, H); cap(o[1], 0, r1, H); cap(o[2], 0, r1, H); }
  return out;
}
function mosque(W) {
  const m = W.d.mosque, x = m[0] / 100, z = m[1] / 100, w = m[2], a = Math.atan2(m[6] - m[4], m[5] - m[3]), y = W.hz(x, z), G = new THREE.Group(), st = pbr(W.T, 'plaster', 1, { color: 0xf5ead4 }, { lm: null, key: 'mq' }), ld = new THREE.MeshStandardMaterial({ color: 0x8a959c, roughness: .42, metalness: .6 }), glass = new THREE.MeshStandardMaterial({ color: 0x1b2730, roughness: .1 });
  const add = (g, mt, px, py, pz) => { const q = new THREE.Mesh(g, mt); q.position.set(px, py, pz); q.castShadow = q.receiveShadow = true; G.add(q); return q; };
  add(new THREE.BoxGeometry(w, 8, w), st, 0, 3, 0); add(new THREE.BoxGeometry(w + .5, .35, w + .5), st, 0, 7, 0); add(new THREE.CylinderGeometry(w * .4, w * .42, 1.8, 32), st, 0, 7.8, 0); add(new THREE.SphereGeometry(w * .41, 48, 24, 0, 6.3, 0, Math.PI / 2), ld, 0, 8.6, 0); add(new THREE.CylinderGeometry(.05, .05, 1.8), new THREE.MeshStandardMaterial({ color: 0xd8b04a, metalness: .9, roughness: .3 }), 0, 8.6 + w * .41 + .8, 0);
  for (const s of [-1, 1]) for (const t of [-1, 1]) add(new THREE.SphereGeometry(w * .14, 24, 12, 0, 6.3, 0, Math.PI / 2), ld, s * w * .36, 7.1, t * w * .36);
  for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) { add(new THREE.BoxGeometry(1, 2.6, .1), glass, i * w * .29, 3.6, s * w / 2); add(new THREE.BoxGeometry(.1, 2.6, 1), glass, s * w / 2, 3.6, i * w * .29); add(new THREE.BoxGeometry(1.4, .2, .3), st, i * w * .29, 5.05, s * w / 2); add(new THREE.BoxGeometry(.3, .2, 1.4), st, s * w / 2, 5.05, i * w * .29); }
  const px = w / 2 + 1.4, pz = -w / 2 + 1; add(new THREE.BoxGeometry(2.4, 6, 2.4), st, px, 2, pz); add(new THREE.CylinderGeometry(.8, .95, 20, 20), st, px, 14, pz); add(new THREE.CylinderGeometry(1.45, .9, 1, 20), st, px, 18.5, pz); add(new THREE.CylinderGeometry(1.45, 1.45, .9, 20, 1, true), st, px, 19.4, pz); add(new THREE.ConeGeometry(.98, 5.5, 20), ld, px, 26.7, pz);
  G.position.set(x, y, z); G.rotation.y = -a; W.scene.add(G);
}
