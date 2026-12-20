// Canvas map: water, parks, mahalle borders, streets, captured blocks, routes, rider.
export const C = {
  bg: '#0b0f1c', land: '#121829', water: '#0a1f3d', park: '#11281f', border: '#2a3352',
  road: ['#000', '#3a4566', '#36405e', '#323b57', '#2b3450', '#262e47', '#2a3b45'],
  ridden: '#c6ff3d', block: '#ff2e88', blockEdge: '#ff6aa9', route: '#38e1ff', me: '#ffffff', trail: '#ffffff',
};
const WIDTH = [0, 9, 7.5, 6.5, 5, 4, 3.5];

export class MapView {
  constructor(canvas, graph, cov) {
    Object.assign(this, { cv: canvas, g: graph, cov });
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 0, z: 0.12, r: 0 };   // z = px per metre, r = rotation
    this.follow = null; this.headingUp = true; this.overlays = []; this.marks = [];
    this.build(); this.dirty = true;
    this.bind();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    const fit = () => { const W = this.cv.clientWidth || 360, H = this.cv.clientHeight || 400; this.cam.z = Math.min(W / 8200, H / 6800) * 0.95; this.cam.x = 200; this.cam.y = -200; };
    fit();
  }
  build() {
    const poly = (rings) => { const p = new Path2D(); for (const r of rings) { p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); } return p; };
    this.pWater = new Path2D(); this.g.d.water.forEach(w => this.pWater.addPath(poly(w)));
    this.pParks = new Path2D(); this.g.d.parks.forEach(w => this.pParks.addPath(poly(w)));
    this.pOutline = new Path2D(); this.g.d.outline.forEach(w => w && this.pOutline.addPath(poly(w)));
    this.pMah = new Path2D(); this.g.mahalle.forEach(m => this.pMah.addPath(poly(m.poly)));
    this.mahLabel = this.g.mahalle.map(m => { const r = m.poly[0]; let x = 0, y = 0, n = r.length / 2; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; } return [x / n, y / n]; });
    this.pRoad = WIDTH.map(() => new Path2D());
    this.edgePath = this.g.edges.map(e => { const p = new Path2D(); p.moveTo(...e.pts[0]); for (let k = 1; k < e.pts.length; k++) p.lineTo(...e.pts[k]); this.pRoad[e.cls].addPath(p); return p; });
    this.blockPath = this.g.blocks.map(b => { const p = new Path2D(); const r = b.poly; p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); return p; });
    this.rebuildCoverage();
  }
  rebuildCoverage() {
    this.pRidden = new Path2D(); this.cov.ridden.forEach((v, i) => v && this.pRidden.addPath(this.edgePath[i]));
    this.pBlocks = new Path2D(); for (const b of this.cov.captured) this.pBlocks.addPath(this.blockPath[b]);
  }
  resize() {
    const d = Math.min(2, devicePixelRatio || 1); this.dpr = d;
    this.cv.width = Math.max(1, this.cv.clientWidth * d); this.cv.height = Math.max(1, this.cv.clientHeight * d); this.dirty = true;
  }
  bind() {
    const pts = new Map(); let last = null, moved = 0;
    this.cv.addEventListener('pointerdown', e => { this.cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); moved = 0; last = null; });
    this.cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pts.size === 1) {
        const dx = e.offsetX - prev[0], dy = e.offsetY - prev[1]; moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) { this.userPan = performance.now(); const c = Math.cos(-this.cam.r), s = Math.sin(-this.cam.r); this.cam.x -= (dx * c - dy * s) / this.cam.z; this.cam.y -= (dx * s + dy * c) / this.cam.z; this.dirty = true; }
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (last) this.zoomAt(d / last, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); last = d; moved = 99;
      }
    });
    const up = e => { if (pts.has(e.pointerId) && pts.size === 1 && moved < 6 && this.onTap) this.onTap(this.toWorld(e.offsetX, e.offsetY)); pts.delete(e.pointerId); if (pts.size < 2) last = null; };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', e => { pts.delete(e.pointerId); last = null; });
    this.cv.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
  }
  zoomAt(f, sx, sy) {
    const before = this.toWorld(sx, sy); this.cam.z = Math.max(0.03, Math.min(6, this.cam.z * f));
    if (this.follow) { this.dirty = true; return; }
    const after = this.toWorld(sx, sy); this.cam.x += before.x - after.x; this.cam.y += before.y - after.y; this.dirty = true;
  }
  toWorld(sx, sy) {
    const W = this.cv.clientWidth, H = this.cv.clientHeight, oy = this.follow ? H * 0.62 : H / 2;
    let dx = (sx - W / 2) / this.cam.z, dy = (sy - oy) / this.cam.z; const c = Math.cos(-this.cam.r), s = Math.sin(-this.cam.r);
    return { x: this.cam.x + dx * c - dy * s, y: this.cam.y + dx * s + dy * c };
  }
  center(x, y, z) { this.cam.x = x; this.cam.y = y; if (z) this.cam.z = z; this.dirty = true; }
  fitBox(x0, y0, x1, y1) { const W = this.cv.clientWidth, H = this.cv.clientHeight; this.cam.r = 0; this.cam.x = (x0 + x1) / 2; this.cam.y = (y0 + y1) / 2; this.cam.z = Math.max(0.03, Math.min(3, Math.min(W / (x1 - x0 + 80), H / (y1 - y0 + 80)))); this.dirty = true; }
  draw(t = performance.now()) {
    const { ctx, cam } = this, d = this.dpr, W = this.cv.width / d, H = this.cv.height / d;
    if (this.follow) {
      const f = this.follow(); if (!this.userPan || t - this.userPan > 4000) { cam.x = f.x; cam.y = f.y; this.userPan = 0; }
      const tr = this.headingUp ? -f.h - Math.PI / 2 : 0; let dr = tr - cam.r; while (dr > Math.PI) dr -= 2 * Math.PI; while (dr < -Math.PI) dr += 2 * Math.PI; cam.r += dr * 0.08;
    }
    const oy = this.follow ? H * 0.62 : H / 2;
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, oy); ctx.rotate(cam.r); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
    const px = 1 / cam.z;
    ctx.fillStyle = C.land; ctx.fill(this.pOutline);
    ctx.fillStyle = C.water; ctx.fill(this.pWater, 'evenodd');
    ctx.fillStyle = C.park; ctx.fill(this.pParks);
    // captured blocks
    ctx.fillStyle = C.block; ctx.globalAlpha = 0.42; ctx.fill(this.pBlocks); ctx.globalAlpha = 1;
    ctx.strokeStyle = C.blockEdge; ctx.lineWidth = 1.2 * px; ctx.stroke(this.pBlocks);
    for (const m of this.marks) { if (m.until < t) continue; ctx.globalAlpha = Math.min(1, (m.until - t) / 800); ctx.fillStyle = '#ffffff'; ctx.fill(this.blockPath[m.b]); ctx.globalAlpha = 1; }
    this.marks = this.marks.filter(m => m.until > t);
    // mahalle borders
    ctx.strokeStyle = C.border; ctx.lineWidth = 1.5 * px; ctx.setLineDash([6 * px, 5 * px]); ctx.stroke(this.pMah); ctx.setLineDash([]);
    // roads
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const zw = Math.max(0.6 * px, Math.min(1, cam.z * 0.9));
    for (let c = WIDTH.length - 1; c >= 1; c--) { ctx.strokeStyle = C.road[c]; ctx.lineWidth = Math.max(px * (c < 4 ? 1.2 : 0.6), WIDTH[c] * zw); ctx.stroke(this.pRoad[c]); }
    ctx.strokeStyle = C.ridden; ctx.lineWidth = Math.max(1.6 * px, 4.5 * zw); ctx.shadowColor = C.ridden; ctx.shadowBlur = cam.z > 0.4 ? 6 : 0; ctx.stroke(this.pRidden); ctx.shadowBlur = 0;
    for (const o of this.overlays) o(ctx, px, t);
    // mahalle labels when zoomed out
    if (cam.z < 0.45 && this.showLabels !== false) {
      ctx.save(); ctx.fillStyle = 'rgba(220,228,255,.55)'; ctx.font = `600 ${11 * px}px Inter, system-ui`; ctx.textAlign = 'center';
      this.g.mahalle.forEach((m, i) => { const [x, y] = this.mahLabel[i]; ctx.save(); ctx.translate(x, y); ctx.rotate(-cam.r); ctx.fillText(m.name, 0, 0); ctx.restore(); });
      ctx.restore();
    }
    this.dirty = false;
  }
}
export function drawRider(ctx, px, p, t, color = C.me) {
  const pulse = 1 + Math.sin(t / 300) * 0.15;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.h);
  ctx.fillStyle = 'rgba(255,46,136,.25)'; ctx.beginPath(); ctx.arc(0, 0, 22 * px * pulse, 0, 7); ctx.fill();
  ctx.fillStyle = color; ctx.strokeStyle = '#ff2e88'; ctx.lineWidth = 3 * px;
  ctx.beginPath(); ctx.moveTo(13 * px, 0); ctx.lineTo(-8 * px, 8 * px); ctx.lineTo(-4 * px, 0); ctx.lineTo(-8 * px, -8 * px); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
export function strokePolyline(ctx, pts, color, w, dash) {
  if (!pts.length) return; ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w; if (dash) ctx.setLineDash(dash);
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke(); ctx.restore();
}
