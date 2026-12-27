// Sokak ağı ve üzerinde ilerleyen her şey (bisiklet, arabalar).
export const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Graph {
  constructor(d) {
    this.names = d.names;
    this.nodes = d.nodes.map(p => [p[0] / 100, p[1] / 100]);
    this.adj = this.nodes.map(() => []);
    this.edges = d.edges.map(([a, b, w, cls, name, one, flat], i) => {
      const p = []; for (let k = 0; k < flat.length; k += 2) p.push([flat[k] / 100, flat[k + 1] / 100]);
      const c = [0]; for (let k = 1; k < p.length; k++) c.push(c[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
      this.adj[a].push({ e: i, dir: 1 }); this.adj[b].push({ e: i, dir: -1 });
      return { i, a, b, w: w / 10, cls, name: name < 0 ? '' : d.names[name], one: !!one, p, c, len: c[c.length - 1], rb: false };
    });
    this.markLoops();
  }
  // Göbekler: kısa, tek yönlü, kapalı halkalar.
  markLoops() {
    const out = n => this.adj[n].filter(o => o.dir === 1 && this.edges[o.e].one);
    for (const e of this.edges) {
      if (!e.one || e.rb || e.len > 90) continue;
      const stack = [[e.b, e.len, [e.i]]];
      let found = null;
      while (stack.length && !found) {
        const [n, L, path] = stack.pop();
        if (n === e.a) { found = path; break; }
        if (path.length > 11) continue;
        for (const o of out(n)) { const q = this.edges[o.e]; if (L + q.len < 150 && !path.includes(o.e)) stack.push([q.b, L + q.len, [...path, o.e]]); }
      }
      if (found) found.forEach(i => { this.edges[i].rb = true; });
    }
  }
  at(e, dir, s) {               // yol ekseninde nokta ve gidiş yönü
    const E = this.edges[e]; let u = dir > 0 ? s : E.len - s; u = Math.max(0, Math.min(E.len, u));
    let k = 1; while (k < E.c.length - 1 && E.c[k] < u) k++;
    const A = E.p[k - 1], B = E.p[k], L = E.c[k] - E.c[k - 1] || 1, f = (u - E.c[k - 1]) / L;
    return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, (B[0] - A[0]) / L * dir, (B[1] - A[1]) / L * dir];
  }
  end(e, dir) { return dir > 0 ? this.edges[e].b : this.edges[e].a; }
  headingIn(e, dir) { const E = this.edges[e], a = this.at(e, dir, Math.max(0, E.len - 14)), b = this.at(e, dir, E.len); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); }
  headingOut(e, dir) { const a = this.at(e, dir, 0), b = this.at(e, dir, 14); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); }
  // e kenarının sonundaki seçenekler. Göbek tek kavşak sayılır; path göbek içindeki kenarları da taşır.
  options(e, dir) {
    const n = this.end(e, dir), h = this.headingIn(e, dir), res = [];
    const go = (n, pre, from, L) => {
      for (const o of this.adj[n]) {
        const E = this.edges[o.e];
        if (o.e === from || (E.one && o.dir < 0) || pre.some(p => p.e === o.e)) continue;
        if (E.rb && !this.edges[e].rb || E.rb && pre.length) { if (L < 170) go(this.end(o.e, o.dir), [...pre, o], o.e, L + E.len); continue; }
        if (E.rb && this.edges[e].rb) { if (L < 170) go(this.end(o.e, o.dir), [...pre, o], o.e, L + E.len); continue; }
        res.push({ path: [...pre, o], ang: wrap(this.headingOut(o.e, o.dir) - h), name: E.name, cls: E.cls });
      }
    };
    go(n, [], e, 0);
    const fwd = res.filter(o => Math.abs(o.ang) < 2.75);
    const list = fwd.length ? fwd : res, cur = this.edges[e], pick = {};
    if (!list.length) return { list, pick };
    const cost = o => Math.abs(o.ang) + (o.cls > 4 && cur.cls <= 4 ? .9 : 0) - (o.name && o.name === cur.name ? .45 : 0);
    const S = list.reduce((a, b) => cost(b) < cost(a) ? b : a);
    const def = S;
    for (const o of list) if (o !== S || Math.abs(S.ang) > .95) {
      const t = o.ang < 0 ? 'L' : 'R', want = 1.4;
      if (!pick[t] || Math.abs(Math.abs(o.ang) - want) < Math.abs(Math.abs(pick[t].ang) - want)) pick[t] = o;
    }
    if (Math.abs(S.ang) <= .95) pick.S = S;
    return { list, pick, def };
  }
  nearest(x, z, max = 60, ok = () => true) {
    let best = null;
    for (const E of this.edges) {
      if (!ok(E)) continue;
      for (let k = 1; k < E.p.length; k++) {
        const [ax, az] = E.p[k - 1], [bx, bz] = E.p[k], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < max && (!best || d < best.d)) best = { e: E.i, s: E.c[k - 1] + Math.sqrt(L2) * t, d };
      }
    }
    return best;
  }
}

const K = []; { let s = 0; for (let i = -6; i <= 6; i++) { const w = Math.cos(i / 7 * Math.PI / 2) ** 2; K.push([i, w]); s += w; } K.forEach(k => { k[1] /= s; }); }

// Sokak ağı üzerinde bir gezgin: sağ şeritten gider, köşeleri yumuşak döner.
export class Mover {
  constructor(g, e, dir, s, { random = false, lane = 0 } = {}) { this.g = g; this.random = random; this.shift = lane; this.place(e, dir, s); }
  place(e, dir, s) {
    if (this.g.edges[e].one) dir = 1;
    this.back = null; this.q = [{ e, dir }]; this.s = s; this.want = null; this.j = null; this.uturn = 0; this.plan(); this.pose();
  }
  get cur() { return this.g.edges[this.q[0].e]; }
  plan() {                      // ileriyi 120 m doldur; ilk gerçek kavşağı j olarak işaretle
    const len = () => this.q.reduce((s, o) => s + this.g.edges[o.e].len, 0) - this.s;
    let guard = 0;
    while (len() < 120 && guard++ < 40) {
      const last = this.q[this.q.length - 1], o = this.g.options(last.e, last.dir);
      if (!o.list.length) { this.dead = true; break; }
      const real = o.list.length > 1;
      let c = o.def;
      if (real && this.random) { const r = o.list.filter(x => x.cls <= 4 && Math.abs(x.ang) < 2); if (r.length) c = r[Math.random() * r.length | 0]; }
      if (real && !this.j && !this.random) { this.j = { at: this.q.length, pick: o.pick, def: o.def, sel: c }; if (this.want && o.pick[this.want]) { c = o.pick[this.want]; this.j.sel = c; } }
      this.q.push(...c.path); this.dead = false;
    }
  }
  toJunction() { if (!this.j) return Infinity; let d = -this.s; for (let i = 0; i < this.j.at; i++) d += this.g.edges[this.q[i].e].len; return d; }
  choose(t) {
    const j = this.j; if (!j || !j.pick[t] || this.toJunction() < 7) return false;
    this.want = t; j.sel = j.pick[t]; this.q.length = j.at; this.q.push(...j.sel.path); this.plan(); return true;
  }
  advance(d) {
    if (this.uturn) return;
    this.s += d;
    while (this.s >= this.cur.len) {
      if (this.q.length < 2) { this.s = this.cur.len - .01; this.turnBack(true); return; }
      this.s -= this.cur.len; this.back = this.q.shift();
      if (this.j) { this.j.at--; if (this.j.at <= 0) { this.j = null; this.want = null; } }
    }
    this.plan();
  }
  canTurn() { return !this.uturn && !this.cur.one && !this.cur.rb; }
  turnBack(force) {
    if (!force && !this.canTurn()) return false;
    const p = this.pose(); this.u0 = { ...p }; this.uturn = 1e-3;
    const c = this.q[0], s = this.cur.len - this.s;
    const next = { e: c.e, dir: -c.dir };
    this.after = { q: [next], s: Math.max(.01, s) }; return true;
  }
  stepTurn(dt) {                // yerinde geniş bir U
    this.uturn = Math.min(1, this.uturn + dt / 2.6);
    if (this.uturn >= 1) { this.q = this.after.q; this.s = this.after.s; this.back = null; this.j = null; this.want = null; this.uturn = 0; this.plan(); }
  }
  raw(d) {
    let s = this.s + d, i = 0;
    if (s < 0) { if (this.back) { const E = this.g.edges[this.back.e]; return this.lane(this.back, Math.max(0, E.len + s)); } const p = this.lane(this.q[0], 0); return [p[0] + p[2] * s, p[1] + p[3] * s, p[2], p[3]]; }
    while (i < this.q.length - 1 && s > this.g.edges[this.q[i].e].len) s -= this.g.edges[this.q[i++].e].len;
    const E = this.g.edges[this.q[i].e], over = Math.max(0, s - E.len), p = this.lane(this.q[i], s);
    return over ? [p[0] + p[2] * over, p[1] + p[3] * over, p[2], p[3]] : p;
  }
  lane(o, s) {
    const E = this.g.edges[o.e], p = this.g.at(o.e, o.dir, s), off = (E.one ? E.w * .18 : Math.min(1.75, E.w * .235)) + this.shift;
    p[0] += -p[3] * off; p[1] += p[2] * off; return p;
  }
  smooth(d) { let x = 0, z = 0; for (const [i, w] of K) { const p = this.raw(d + i); x += p[0] * w; z += p[1] * w; } return [x, z]; }
  pose() {
    if (this.uturn) {
      const { x, z, h } = this.u0, c = this.after, t = this.uturn, f = t * t * (3 - 2 * t);
      const old = [this.q, this.s, this.back]; this.q = c.q; this.s = c.s; this.back = null; const e = this.smooth(0); [this.q, this.s, this.back] = old;
      const b = Math.sin(Math.PI * f) * 1.6;
      return this.p = { x: x + (e[0] - x) * f + Math.sin(h) * b, z: z + (e[1] - z) * f - Math.cos(h) * b, h: wrap(h - Math.PI * f) };
    }
    const a = this.smooth(-.9), b = this.smooth(.9), m = this.smooth(0);
    return this.p = { x: m[0], z: m[1], h: Math.atan2(b[0] - a[0], -(b[1] - a[1])) };   // h: 0 kuzey, + doğu
  }
}
