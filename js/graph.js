// Street graph for one area: loading, geometry along edges, routing, coverage.
export class Graph {
  constructor(d) {
    this.d = d;
    this.names = d.names;
    this.nodes = d.nodes;                       // [x, y, z]
    this.mahalle = d.mahalle;
    this.blocks = d.blocks.map(([area, m, e, poly], i) => ({ i, area, m, e, poly }));
    this.edges = d.edges.map(([a, b, len, cls, name, m, flat, zs], i) => {
      const pts = [];
      for (let k = 0; k < flat.length; k += 2) pts.push([flat[k], flat[k + 1]]);
      const cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      const L = cum[cum.length - 1] || len;
      const za = d.nodes[a][2], zb = d.nodes[b][2];
      const z = zs ? zs : cum.map(c => za + (zb - za) * (c / (L || 1)));   // bridges & tunnels: straight line
      return { i, a, b, len: L, cls, name: name >= 0 ? d.names[name] : '', m, pts, cum, z, blocks: [] };
    });
    this.blocks.forEach(b => b.e.forEach(ei => this.edges[ei].blocks.push(b.i)));
    this.adj = d.nodes.map(() => []);
    this.edges.forEach(e => { this.adj[e.a].push(e.i); if (e.b !== e.a) this.adj[e.b].push(e.i); });
    this.total = this.edges.reduce((s, e) => s + e.len, 0);
    this.mahLen = this.mahalle.map(() => 0);
    this.edges.forEach(e => { if (e.m >= 0) this.mahLen[e.m] += e.len; });
    this.mahArea = this.mahalle.map(() => 0);
    this.blocks.forEach(b => { if (b.m >= 0) this.mahArea[b.m] += b.area; });
    this.buildGrid();
  }
  buildGrid() {           // 100 m buckets for nearest-edge queries
    this.G = 100; this.grid = new Map();
    this.edges.forEach(e => {
      for (let k = 0; k < e.pts.length; k++) {
        const key = this.key(e.pts[k][0], e.pts[k][1]);
        let s = this.grid.get(key); if (!s) this.grid.set(key, s = new Set()); s.add(e.i);
        if (k) { const mx = (e.pts[k][0] + e.pts[k - 1][0]) / 2, my = (e.pts[k][1] + e.pts[k - 1][1]) / 2;
          const k2 = this.key(mx, my); let s2 = this.grid.get(k2); if (!s2) this.grid.set(k2, s2 = new Set()); s2.add(e.i); }
      }
    });
  }
  key(x, y) { return Math.floor(x / this.G) + ',' + Math.floor(y / this.G); }
  nearestEdge(x, y, maxD = 60) {
    let best = null, bd = maxD;
    const gx = Math.floor(x / this.G), gy = Math.floor(y / this.G);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const s = this.grid.get((gx + i) + ',' + (gy + j)); if (!s) continue;
      for (const ei of s) {
        const r = projectOnEdge(this.edges[ei], x, y);
        if (r.d < bd) { bd = r.d; best = { edge: ei, s: r.s, d: r.d, dirx: r.dirx, diry: r.diry }; }
      }
    }
    return best;
  }
  nearestNode(x, y) {
    const n = this.nearestEdge(x, y, 200); if (!n) return null;
    const e = this.edges[n.edge]; return n.s < e.len / 2 ? e.a : e.b;
  }
  other(e, n) { return e.a === n ? e.b : e.a; }
  // position on an edge travelling dir (+1 a→b, -1 b→a) at distance s from the start node
  at(ei, dir, s) {
    const e = this.edges[ei]; const t = dir > 0 ? s : e.len - s;
    const c = e.cum; let k = 1; while (k < c.length - 1 && c[k] < t) k++;
    const f = Math.max(0, Math.min(1, (t - c[k - 1]) / ((c[k] - c[k - 1]) || 1)));
    const p0 = e.pts[k - 1], p1 = e.pts[k];
    const x = p0[0] + (p1[0] - p0[0]) * f, y = p0[1] + (p1[1] - p0[1]) * f;
    const z = e.z[k - 1] + (e.z[k] - e.z[k - 1]) * f;
    let hx = (p1[0] - p0[0]) * dir, hy = (p1[1] - p0[1]) * dir;
    return { x, y, z, h: Math.atan2(hy, hx) };
  }
  elevAt(ei, dir, s) { return this.at(ei, dir, Math.max(0, Math.min(this.edges[ei].len, s))).z; }
  // heading leaving node n along edge ei
  leaveHeading(ei, n) {
    const e = this.edges[ei]; const p = e.pts; let a, b;
    if (e.a === n) { a = p[0]; b = pick(p, 1, 12, +1); } else { a = p[p.length - 1]; b = pick(p, p.length - 2, 12, -1); }
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  // Dijkstra from node a to node b; weight favours (optionally) unridden edges
  route(a, b, weightFn) {
    const N = this.nodes.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1);
    dist[a] = 0; const heap = new Heap(); heap.push(0, a);
    while (heap.size) {
      const [d, u] = heap.pop(); if (d > dist[u]) continue; if (u === b) break;
      for (const ei of this.adj[u]) {
        const e = this.edges[ei], v = this.other(e, u), w = d + (weightFn ? weightFn(e) : e.len);
        if (w < dist[v]) { dist[v] = w; prev[v] = ei; heap.push(w, v); }
      }
    }
    if (!isFinite(dist[b])) return null;
    const out = []; let v = b;
    while (v !== a) { const ei = prev[v]; const e = this.edges[ei]; const u = this.other(e, v); out.push({ e: ei, dir: e.a === u ? 1 : -1 }); v = u; }
    return out.reverse();
  }
}
function pick(p, k, minD, step) { const o = p[k - step]; let q = p[k]; while (p[k + step] && Math.hypot(q[0] - o[0], q[1] - o[1]) < minD) { k += step; q = p[k]; } return q; }
export function projectOnEdge(e, x, y) {
  let best = { d: Infinity, s: 0 };
  for (let k = 1; k < e.pts.length; k++) {
    const [ax, ay] = e.pts[k - 1], [bx, by] = e.pts[k];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    let t = ((x - ax) * dx + (y - ay) * dy) / L2; t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(x - px, y - py);
    if (d < best.d) { const L = Math.sqrt(L2); best = { d, s: e.cum[k - 1] + t * L, dirx: dx / L, diry: dy / L }; }
  }
  return best;
}
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
}
// Coverage of streets and blocks for the player, persisted per area
export class Coverage {
  constructor(g, key) {
    this.g = g; this.key = 'insula.cov.' + key;
    this.ridden = new Uint8Array(g.edges.length);     // 0/1
    this.progress = new Float32Array(g.edges.length); // metres ridden on the edge in current pass
    this.captured = new Set();
    try { const s = JSON.parse(localStorage.getItem(this.key) || 'null'); if (s) { s.r.forEach(i => this.ridden[i] = 1); s.c.forEach(i => this.captured.add(i)); } } catch (e) {}
  }
  save() { try { const r = []; this.ridden.forEach((v, i) => v && r.push(i)); localStorage.setItem(this.key, JSON.stringify({ r, c: [...this.captured] })); } catch (e) {} }
  reset() { this.ridden.fill(0); this.captured.clear(); this.save(); }
  // returns {edgeNew:bool, blocks:[captured block ids]}
  markEdge(ei) {
    const res = { edgeNew: false, blocks: [] };
    if (!this.ridden[ei]) { this.ridden[ei] = 1; res.edgeNew = true; }
    for (const bi of this.g.edges[ei].blocks) {
      if (this.captured.has(bi)) continue;
      const b = this.g.blocks[bi];
      if (this.blockFrac(bi) >= 0.8) { this.captured.add(bi); res.blocks.push(bi); }
    }
    return res;
  }
  blockFrac(bi) { const b = this.g.blocks[bi]; let r = 0, t = 0; for (const x of b.e) { const L = this.g.edges[x].len; t += L; if (this.ridden[x]) r += L; } return t ? r / t : 0; }
  stats() {
    const g = this.g; let len = 0; const mLen = g.mahalle.map(() => 0), mArea = g.mahalle.map(() => 0), mBlocks = g.mahalle.map(() => 0);
    g.edges.forEach(e => { if (this.ridden[e.i]) { len += e.len; if (e.m >= 0) mLen[e.m] += e.len; } });
    let area = 0; for (const bi of this.captured) { const b = g.blocks[bi]; area += b.area; if (b.m >= 0) { mArea[b.m] += b.area; mBlocks[b.m]++; } }
    return { len, area, blocks: this.captured.size, mLen, mArea, mBlocks };
  }
}
