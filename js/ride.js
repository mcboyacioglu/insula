// Ride engine: physics, movement through the street graph, turn choices, workout targets, metrics.
import { steps, targetAt } from './workouts.js';
const G = 9.81, RHO = 1.2, CRR = 0.004, CDA = 0.32, ETA = 0.97;
const ang = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Ride {
  constructor({ graph, cov, settings, workout, route, gpx, start }) {
    Object.assign(this, { g: graph, cov, set: settings, workout, route, gpx });
    this.st = workout ? steps(workout.blocks) : null;
    this.t = 0; this.v = 0; this.dist = 0; this.climb = 0; this.kj = 0; this.newLen = 0; this.newBlocks = []; this.newEdges = 0;
    this.samples = []; this.trail = []; this.acc = 0; this.p30 = []; this.np4 = 0; this.npN = 0;
    this.maxP = 0; this.maxV = 0; this.maxHr = 0; this.hrSum = 0; this.hrN = 0; this.cadSum = 0; this.cadN = 0;
    this.live = { power: 0, cadence: 0, hr: 0 }; this.lastLive = 0; this.p3 = [];
    this.sport = settings.sport || 'bike'; this.simSpeed = this.sport === 'walk' ? 5 : 10;
    this.simPower = Math.round(settings.ftp * 0.65); this.simHr = settings.restHr + 15;
    this.ergOn = true; this.paused = false; this.laps = [{ t: 0, d: 0 }];
    this.zoneT = [0, 0, 0, 0, 0, 0]; this.hrZoneT = [0, 0, 0, 0, 0, 0];
    this.best = {}; this.pBuf = [];
    if (gpx) { this.gi = 0; this.gs = 0; this.gcov = new Map(); }
    else {
      this.legI = 0;
      if (route?.legs?.length) { const l = route.legs[0]; this.e = l.e; this.dir = l.dir; this.s = 0; }
      else { this.e = start.edge; this.dir = start.dir; this.s = start.s; }
      this.edgeRun = 0; this.planDecision();
    }
    this.pos = this.where(); this.z = this.pos.z; this.grade = 0;
  }
  get mass() { return this.set.weight + this.set.bikeWeight; }
  // --- position helpers
  where() {
    if (this.gpx) {
      const P = this.gpx.pts, i = this.gi, a = P[i], b = P[Math.min(i + 1, P.length - 1)];
      const L = b.c - a.c || 1, f = Math.min(1, this.gs / L);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, h: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    return this.g.at(this.e, this.dir, this.s);
  }
  zAhead(d) {
    if (this.gpx) { const P = this.gpx.pts; const c = P[this.gi].c + this.gs + d; let i = this.gi; while (i < P.length - 2 && P[i + 1].c < c) i++; while (i > 0 && P[i].c > c) i--; const a = P[i], b = P[Math.min(i + 1, P.length - 1)]; const f = Math.max(0, Math.min(1, (c - a.c) / ((b.c - a.c) || 1))); return a.z + (b.z - a.z) * f; }
    const e = this.g.edges[this.e]; const s = this.s + d;
    if (s >= 0 && s <= e.len) return this.g.elevAt(this.e, this.dir, s);
    if (s > e.len && this.chain?.length) {        // look into the next edge on our path
      let rest = s - e.len; for (const c of this.chain) { const L = this.g.edges[c.e].len; if (rest <= L) return this.g.elevAt(c.e, c.dir, rest); rest -= L; }
    }
    return this.g.elevAt(this.e, this.dir, Math.max(0, Math.min(e.len, s)));
  }
  // --- decisions: walk forward through pass-through nodes to the next real junction
  planDecision() {
    this.chain = []; this.decision = null;
    let e = this.e, dir = this.dir, li = this.legI; const legs = this.route?.legs;
    for (let guard = 0; guard < 40; guard++) {
      const E = this.g.edges[e]; const n = dir > 0 ? E.b : E.a;
      const opts = this.g.adj[n].filter(x => x !== e);
      if (legs && li + 1 < legs.length) {
        const nx = legs[++li];
        if (opts.length > 1) { this.decision = this.mkDecision(n, e, opts, nx.e); this.decision.locked = true; return; }
        this.chain.push(nx); e = nx.e; dir = nx.dir; continue;
      }
      if (opts.length === 1) { const ne = opts[0], nE = this.g.edges[ne], nd = nE.a === n ? 1 : -1; this.chain.push({ e: ne, dir: nd }); e = ne; dir = nd; continue; }
      this.decision = this.mkDecision(n, e, opts); return;
    }
    const E = this.g.edges[e]; const n = dir > 0 ? E.b : E.a; this.decision = this.mkDecision(n, e, this.g.adj[n].filter(x => x !== e));
  }
  mkDecision(n, e, opts, forced) {
    const inH = this.g.leaveHeading(e, n) + Math.PI;   // heading arriving at n
    const list = (opts.length ? opts : [e]).map(x => {
      const X = this.g.edges[x]; const a = ang(this.g.leaveHeading(x, n) - inH);
      return { e: x, dir: X.a === n ? 1 : -1, a, name: X.name, fresh: !this.cov.ridden[x], len: X.len };
    }).sort((p, q) => p.a - q.a);
    let pick = forced != null ? list.find(o => o.e === forced) : null;
    if (!pick) {
      const score = o => Math.abs(o.a) + (this.set.autoExplore && !o.fresh ? 2 : 0) + (opts.length === 0 ? 0 : 0);
      pick = list.reduce((b, o) => score(o) < score(b) ? o : b, list[0]);
    }
    return { n, opts: list, choice: pick.e, auto: true, deadEnd: opts.length === 0, edgeIn: e };
  }
  choose(ei) { if (this.decision && !this.decision.locked) { this.decision.choice = ei; this.decision.auto = false; } }
  distToDecision() {
    let d = this.g.edges[this.e].len - this.s;
    for (const c of this.chain) d += this.g.edges[c.e].len;
    return d;
  }
  uturn() {
    if (this.gpx) return;
    const e = this.g.edges[this.e]; this.route = null; this.finishEdge(); this.dir = -this.dir; this.s = e.len - this.s; this.edgeRun = 0; this.planDecision();
  }
  finishEdge() {
    const E = this.g.edges[this.e];
    if (this.edgeRun >= E.len * 0.85) {
      const r = this.cov.markEdge(this.e);
      if (r.edgeNew) { this.newLen += E.len; this.newEdges++; this.onNew?.(E); }
      if (r.blocks.length) { this.newBlocks.push(...r.blocks); this.onCapture?.(r.blocks); }
    }
  }
  advance(ds) {
    if (this.gpx) return this.advanceGpx(ds);
    for (let guard = 0; ds > 0 && guard < 60; guard++) {
      const E = this.g.edges[this.e]; const left = E.len - this.s;
      if (ds < left) { this.s += ds; this.edgeRun += ds; return; }
      ds -= left; this.edgeRun += left; this.finishEdge();
      const legs = this.route?.legs;
      if (legs && this.legI >= legs.length - 1) { this.route = null; if (!this.routeDone) { this.routeDone = true; this.onRouteDone?.(); } }
      let next, replan = false;
      if (this.chain.length) next = this.chain.shift();
      else { const d = this.decision; const o = d.opts.find(x => x.e === d.choice) || d.opts[0]; next = { e: o.e, dir: o.dir }; replan = true; }
      if (this.route) this.legI++;
      this.e = next.e; this.dir = next.dir; this.s = 0; this.edgeRun = 0;
      if (replan) { this.planDecision(); this.onTurn?.(); }
    }
  }
  advanceGpx(ds) {
    const P = this.gpx.pts;
    while (ds > 0) {
      if (this.gi >= P.length - 1) { if (!this.routeDone) { this.routeDone = true; this.onRouteDone?.(); } return; }
      const L = P[this.gi + 1].c - P[this.gi].c; const left = L - this.gs;
      if (ds < left) { this.gs += ds; break; }
      ds -= left; this.gi++; this.gs = 0;
    }
  }
  gpxCoverage(pos, ds) {     // map-match the GPX ride onto streets
    if (!this.gpx.inArea) return;
    const n = this.g.nearestEdge(pos.x, pos.y, 14); if (!n) return;
    const v = (this.gcov.get(n.edge) || 0) + ds; this.gcov.set(n.edge, v);
    const E = this.g.edges[n.edge];
    if (v >= E.len * 0.8 && !this.cov.ridden[n.edge]) { const r = this.cov.markEdge(n.edge); if (r.edgeNew) { this.newLen += E.len; this.newEdges++; this.onNew?.(E); } if (r.blocks.length) { this.newBlocks.push(...r.blocks); this.onCapture?.(r.blocks); } }
    else if (v >= E.len * 0.8) { const r = this.cov.markEdge(n.edge); if (r.blocks.length) { this.newBlocks.push(...r.blocks); this.onCapture?.(r.blocks); } }
  }
  // --- inputs
  setLive(d) { Object.assign(this.live, Object.fromEntries(Object.entries(d).filter(([, v]) => v != null && !isNaN(v)))); if (d.power != null) this.lastLive = performance.now(); }
  get target() {
    if (!this.st) return null; const r = targetAt(this.st, this.t); if (!r) return null;
    return { ...r, w: Math.round(r.p * this.set.ftp * (this.set.bias || 1)) };
  }
  // --- main loop
  tick(dt, sources) {
    if (this.paused) return;
    const set = this.set; const tg = this.target;
    let P, cad, hr;
    if (this.sport !== 'bike') return this.tickFoot(dt, sources);
    if (sources.trainer && performance.now() - this.lastLive < 4000) { P = this.live.power || 0; cad = this.live.cadence || 0; }
    else if (sources.trainer) { P = 0; cad = 0; }
    else {
      const want = tg && !tg.step.free && this.ergOn ? tg.w : this.simPower;
      this.simP = (this.simP ?? want) + (want - (this.simP ?? want)) * Math.min(1, dt * 1.5);
      P = Math.max(0, this.simP + (Math.random() - 0.5) * 12); cad = P > 5 ? 86 + Math.sin(this.t / 7) * 4 + (Math.random() - 0.5) * 3 : 0;
    }
    if (sources.hr) hr = this.live.hr; else if (this.live.hr && sources.trainer) hr = this.live.hr;
    else { const f = Math.min(1.35, P / set.ftp); const tgt = set.restHr + (set.maxHr - set.restHr) * (0.25 + 0.6 * f); this.simHr += (tgt - this.simHr) * dt / 22; hr = Math.round(this.simHr); }
    // physics
    const pos = this.where(); const z1 = this.zAhead(10), z0 = this.zAhead(-10);
    const gr = Math.max(-0.2, Math.min(0.2, (z1 - z0) / 20)); this.grade += (gr - this.grade) * Math.min(1, dt / 1.5);
    const th = Math.atan(this.grade), m = this.mass;
    const F = P * ETA / Math.max(this.v, 1.2) - m * G * Math.sin(th) - CRR * m * G * Math.cos(th) - 0.5 * RHO * CDA * this.v * this.v;
    this.v = Math.max(0, Math.min(20, this.v + F / (m + 1.5) * dt));
    if (P < 1 && this.v < 0.3) this.v = 0;
    const ds = this.v * dt; this.advance(ds); this.dist += ds;
    const np = this.where(); if (np.z > this.z) this.climb += np.z - this.z; this.z = np.z; this.pos = np;
    if (this.gpx) this.gpxCoverage(np, ds);
    // trainer control
    if (sources.trainer && sources.trainerCtl) {
      if (tg && !tg.step.free && this.ergOn) sources.trainerCtl.setPower(tg.w);
      else sources.trainerCtl.setGrade(this.grade * 100 * set.difficulty / 100);
    }
    // metrics
    this.t += dt; this.kj += P * dt / 1000;
    this.p3.push([this.t, P]); while (this.p3.length && this.p3[0][0] < this.t - 3) this.p3.shift();
    this.cur = { P, cad, hr, P3: this.p3.reduce((s, x) => s + x[1], 0) / this.p3.length };
    this.maxP = Math.max(this.maxP, this.cur.P3); this.maxV = Math.max(this.maxV, this.v);
    if (hr) { this.maxHr = Math.max(this.maxHr, hr); this.hrSum += hr * dt; this.hrN += dt; }
    if (cad > 0) { this.cadSum += cad * dt; this.cadN += dt; }
    this.acc += dt;
    if (this.acc >= 1) {
      this.acc -= 1;
      const ll = this.toLatLon(np);
      const smp = { t: Math.round(this.t), p: Math.round(P), hr: hr || 0, cad: Math.round(cad), v: this.v, d: this.dist, z: np.z, lat: ll.lat, lon: ll.lon, tw: tg && !tg.step.free ? tg.w : null };
      this.samples.push(smp);
      this.trail.push([np.x, np.y]); if (this.trail.length > 3600) this.trail.shift();
      this.p30.push(P); if (this.p30.length > 30) this.p30.shift();
      if (this.samples.length >= 30) { const a = this.p30.reduce((s, x) => s + x, 0) / this.p30.length; this.np4 += a ** 4; this.npN++; }
      this.zoneT[Math.max(0, [0.6, 0.76, 0.9, 1.05, 1.19, 99].findIndex(z => P / set.ftp < z))]++;
      if (hr) this.hrZoneT[Math.min(5, [0.6, 0.7, 0.8, 0.9, 1.01].findIndex(z => hr / set.maxHr < z) + 1 || 5)]++;
      this.pBuf.push(P);
      for (const w of [5, 60, 300, 1200]) if (this.pBuf.length >= w) { let s = 0; for (let i = this.pBuf.length - w; i < this.pBuf.length; i++) s += this.pBuf[i]; this.best[w] = Math.max(this.best[w] || 0, s / w); }
      if (this.pBuf.length > 1300) this.pBuf.shift();
    }
  }
  tickFoot(dt, sources) {   // running / walking: speed comes from the treadmill or footpod, no physics
    const set = this.set; let kmh, cad, hr;
    const live = sources.trainer && performance.now() - this.lastLive < 4000;
    if (live) { kmh = this.live.speed || 0; cad = this.live.cadence || 0; }
    else if (sources.trainer) { kmh = 0; cad = 0; }
    else { this.simV = (this.simV ?? this.simSpeed) + (this.simSpeed - (this.simV ?? this.simSpeed)) * Math.min(1, dt * 1.2); kmh = this.simV; cad = kmh > 0.5 ? (kmh < 7 ? 110 + kmh * 2 : 160 + kmh) + (Math.random() - 0.5) * 3 : 0; }
    const thr = set.runThreshold || 12;
    if (sources.hr || (live && this.live.hr)) hr = this.live.hr;
    else { const f = Math.min(1.3, kmh / thr * (1 + Math.max(0, this.grade) * 4)); const tgt = set.restHr + (set.maxHr - set.restHr) * (0.15 + 0.7 * f); this.simHr += (tgt - this.simHr) * dt / 25; hr = Math.round(this.simHr); }
    const z1 = this.zAhead(10), z0 = this.zAhead(-10); const gr = Math.max(-0.2, Math.min(0.2, (z1 - z0) / 20)); this.grade += (gr - this.grade) * Math.min(1, dt / 1.5);
    if (sources.trainer && sources.trainerCtl?.kind === 'treadmill' && set.applyIncline !== false) sources.trainerCtl.setIncline(this.grade * 100);
    this.v = kmh / 3.6; const ds = this.v * dt; this.advance(ds); this.dist += ds;
    const np = this.where(); if (np.z > this.z) this.climb += np.z - this.z; this.z = np.z; this.pos = np;
    if (this.gpx) this.gpxCoverage(np, ds);
    this.t += dt; this.kj += set.weight * ds / 1000 * 4.184 * (this.sport === 'walk' ? 0.5 : 1.0);   // ~1 kcal/kg/km running
    this.cur = { P: 0, P3: 0, cad, hr };
    this.maxV = Math.max(this.maxV, this.v);
    if (hr) { this.maxHr = Math.max(this.maxHr, hr); this.hrSum += hr * dt; this.hrN += dt; }
    if (cad > 0) { this.cadSum += cad * dt; this.cadN += dt; }
    this.acc += dt;
    if (this.acc >= 1) { this.acc -= 1; const ll = this.toLatLon(np); this.samples.push({ t: Math.round(this.t), p: 0, hr: hr || 0, cad: Math.round(cad), v: this.v, d: this.dist, z: np.z, lat: ll.lat, lon: ll.lon }); this.trail.push([np.x, np.y]); if (this.trail.length > 3600) this.trail.shift(); if (hr) this.hrZoneT[Math.min(5, [0.6, 0.7, 0.8, 0.9, 1.01].findIndex(z => hr / set.maxHr < z) + 1 || 5)]++; }
  }
  toLatLon(p) { if (this.gpx && !this.gpx.inArea) return { lat: this.gpx.lat0 - p.y / this.gpx.ky, lon: this.gpx.lon0 + p.x / this.gpx.kx }; const d = this.g.d; return { lat: d.lat0 - p.y / d.ky, lon: d.lon0 + p.x / d.kx }; }
  get avgP() { return this.t ? this.kj * 1000 / this.t : 0; }
  get NP() { return this.npN ? (this.np4 / this.npN) ** 0.25 : this.avgP; }
  get IF() { return this.NP / this.set.ftp; }
  get TSS() { return this.t / 3600 * this.IF * this.IF * 100; }
  get avgV() { return this.t ? this.dist / this.t : 0; }
  get avgHr() { return this.hrN ? this.hrSum / this.hrN : 0; }
  get avgCad() { return this.cadN ? this.cadSum / this.cadN : 0; }
  lap() { this.laps.push({ t: this.t, d: this.dist }); }
}

export function toTcx(ride) {
  const start = new Date(ride.startedAt || Date.now() - ride.t * 1000);
  const tp = ride.samples.map(s => `<Trackpoint><Time>${new Date(start.getTime() + s.t * 1000).toISOString()}</Time><Position><LatitudeDegrees>${s.lat.toFixed(6)}</LatitudeDegrees><LongitudeDegrees>${s.lon.toFixed(6)}</LongitudeDegrees></Position><AltitudeMeters>${s.z.toFixed(1)}</AltitudeMeters><DistanceMeters>${s.d.toFixed(1)}</DistanceMeters>${s.hr ? `<HeartRateBpm><Value>${s.hr}</Value></HeartRateBpm>` : ''}${ride.sport === 'bike' ? `<Cadence>${s.cad}</Cadence>` : ''}<Extensions><ns3:TPX><ns3:Speed>${s.v.toFixed(2)}</ns3:Speed>${ride.sport === 'bike' ? `<ns3:Watts>${s.p}</ns3:Watts>` : `<ns3:RunCadence>${Math.round(s.cad / 2)}</ns3:RunCadence>`}</ns3:TPX></Extensions></Trackpoint>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
<Activities><Activity Sport="${ride.sport === 'bike' ? 'Biking' : 'Running'}"><Id>${start.toISOString()}</Id><Lap StartTime="${start.toISOString()}"><TotalTimeSeconds>${ride.t.toFixed(0)}</TotalTimeSeconds><DistanceMeters>${ride.dist.toFixed(1)}</DistanceMeters><Calories>${Math.round(ride.kj)}</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>
${tp}
</Track></Lap><Creator xsi:type="Device_t" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Name>Insula</Name></Creator></Activity></Activities></TrainingCenterDatabase>`;
}
