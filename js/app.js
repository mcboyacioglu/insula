import { Graph, Coverage } from './graph.js';
import { MapView, drawRider, strokePolyline, C } from './map.js';
import { Ride, toTcx } from './ride.js';
import { Trainer, HeartRate, bleSupport } from './ble.js';
import { LIBRARY, steps, duration, stress, profileSvg, parseZwo, toZwo, fmtDur, zoneColor, ZONES, targetAt } from './workouts.js';
import { load, save, esc, fmt, km, m2, ymd, download } from './store.js';
import { vitalisAccount, vitalisLogin, vitalisSync, vitalisDisconnect, ID_PREFIX } from './vitalis.js';

const $ = id => document.getElementById(id);
const DEF = { name: 'Can', weight: 75, bikeWeight: 9, ftp: 230, maxHr: 185, restHr: 55, difficulty: 50, area: 'kadikoy', autoExplore: true, headingUp: true, bias: 1, sport: 'bike', runThreshold: 12, applyIncline: true };
const AREAS = [{ id: 'kadikoy', name: 'Kadıköy', km: 484 }, { id: 'besiktas', name: 'Beşiktaş', km: 367 }, { id: 'sariyer', name: 'Sarıyer', km: 1196 }];
const SPORTS = { bike: 'Bisiklet', run: 'Koşu', walk: 'Yürüyüş' };
const pace = v => v > 0.3 ? (() => { const s = Math.round(1000 / v); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; })() : '—';
let set = { ...DEF, ...load('settings', {}) };
let G, cov, home, routeMap, ride = null, rideMap = null;
const dev = { trainer: null, trainerName: '', trainerState: '', hr: null, hrName: '' };

// ---------- toast & sheet
function toast(msg, ms = 2200) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), ms); }
function sheet(html, bind) { $('sheetBody').innerHTML = html; $('sheet').hidden = false; bind?.($('sheetBody')); }
function closeSheet() { $('sheet').hidden = true; $('sheetBody').innerHTML = ''; }
$('sheet').addEventListener('click', e => { if (e.target.classList.contains('sheet-bg') || e.target.closest('.sheet-x')) closeSheet(); });

// ---------- boot
async function boot() {
  const A = AREAS.find(a => a.id === set.area) || AREAS[0]; set.area = A.id;
  $('areaName').textContent = A.name + ' · İstanbul ▾';
  $('homePanel').innerHTML = `<p class="mute">${A.name} haritası yükleniyor…</p>`;
  const res = await fetch(A.id + '.json');
  let data;
  if (res.body && res.headers) {
    const rd = res.body.getReader(); const parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('homePanel').innerHTML = `<p class="mute">${A.name} haritası yükleniyor… ${fmt(got / 1e6, 1)} MB</p>`; }
    data = JSON.parse(new TextDecoder().decode(await new Blob(parts).arrayBuffer()));
  } else data = await res.json();
  G = new Graph(data); cov = new Coverage(G, A.id);
  { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const n of G.nodes) { x0 = Math.min(x0, n[0]); y0 = Math.min(y0, n[1]); x1 = Math.max(x1, n[0]); y1 = Math.max(y1, n[1]); } G.box = [x0, y0, x1, y1]; }
  home = new MapView($('homeMap'), G, cov);
  home.overlays.push((ctx, px, t) => { const s = startPoint(); if (s) { const p = G.at(s.edge, s.dir, s.s); drawRider(ctx, px, p, t); } });
  home.onTap = w => { const n = G.nearestEdge(w.x, w.y, 80); if (!n) return; const e = G.edges[n.edge]; (set.starts ||= {})[set.area] = { edge: n.edge, dir: 1, s: n.s }; persist(); home.dirty = true; toast(`Başlangıç: ${e.name || 'isimsiz sokak'}`); renderHome(); };
  $('zIn').onclick = () => home.zoomAt(1.5, home.cv.clientWidth / 2, home.cv.clientHeight / 2);
  $('zOut').onclick = () => home.zoomAt(1 / 1.5, home.cv.clientWidth / 2, home.cv.clientHeight / 2);
  $('zFit').onclick = () => home.fitBox(...G.box);
  setTimeout(() => home.fitBox(...G.box), 50);
  routeMap = new MapView($('routeMap'), G, cov); initRoutes();
  window.addEventListener('hashchange', route); route();
  if (new URLSearchParams(location.search).get('vitalis')) openFromVitalis();
  else if (vitalisAccount()?.refresh) vitalisRun(true);
  requestAnimationFrame(loop);
}
function persist() { save('settings', set); }
function startPoint() {
  const st = (set.starts || {})[set.area]; if (st && G.edges[st.edge]) return st;
  const ax = set.area === 'kadikoy' ? (29.0275 - G.d.lon0) * G.d.kx : 0, ay = set.area === 'kadikoy' ? (G.d.lat0 - 40.9878) * G.d.ky : 0;   // Altıyol / area centre
  const n = G.nearestEdge(ax, ay, 300); return n ? { edge: n.edge, dir: 1, s: n.s } : { edge: 0, dir: 1, s: 0 };
}

// ---------- router
const VIEWS = ['harita', 'antrenman', 'plan', 'rotalar', 'profil'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'harita';
  VIEWS.forEach(x => $('v-' + x).classList.toggle('on', x === v));
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  ({ harita: renderHome, antrenman: renderWorkouts, plan: renderPlan, rotalar: renderRoutes, profil: renderProfile })[v]();
  setTimeout(() => { home.resize(); routeMap.resize(); if (v === 'rotalar' && !routeMap.fitted) { routeMap.fitted = true; routeMap.fitBox(...G.box); } }, 0);
}

// ---------- main loop
let lastT = performance.now();
function loop(t) {
  const dt = Math.min(0.25, (t - lastT) / 1000); lastT = t;
  if (ride) { ride.tick(dt, { trainer: !!dev.trainer && dev.trainerState !== 'disconnected', trainerCtl: dev.trainer, hr: !!dev.hr }); rideMap.draw(t); updateRideHud(t); }
  else {
    if ($('v-harita').classList.contains('on')) home.draw(t);
    if ($('v-rotalar').classList.contains('on')) routeMap.draw(t);
  }
  requestAnimationFrame(loop);
}

// ---------- devices
function pills() {
  const tp = $('btnTrainer'), hp = $('btnHr');
  tp.className = 'pill' + (dev.trainer ? ' on' : ' sim'); tp.querySelector('span').textContent = dev.trainer ? dev.trainerName : 'Cihaz: simülasyon';
  hp.className = 'pill' + (dev.hr ? ' on' : ''); hp.querySelector('span').textContent = dev.hr ? dev.hrName : 'Nabız';
}
function deviceSheet() {
  const sup = bleSupport();
  sheet(`<h2>Cihazlar</h2>
    ${sup.ok ? '' : `<p class="note"><b>Bluetooth kapalı.</b> ${esc(sup.why)} Bu arada her şey simülasyonla çalışır: gücü kaydırıcıyla ayarlarsın, nabız gücünden tahmin edilir.</p>`}
    <button class="opt" id="dT" ${sup.ok ? '' : 'disabled'}><span class="ic">⚙</span><b>${dev.trainer ? esc(dev.trainerName) + ' bağlı' : 'Trainer, koşu bandı ya da ayak sensörü bağla'}</b><small>${dev.trainer ? (dev.trainerState === 'controllable' ? 'ERG ve eğim kontrolü açık' : dev.trainerState === 'readonly' ? 'Sadece güç okunuyor' : esc(dev.trainerState)) : 'Bisiklet: FTMS trainer (Tacx, Wahoo, Elite…) ya da güç ölçer. Koşu: FTMS koşu bandı ya da ayak sensörü (Stryd, Garmin, Polar)'}</small></button>
    <button class="opt" id="dH" ${sup.ok ? '' : 'disabled'}><span class="ic">♥</span><b>${dev.hr ? esc(dev.hrName) + ' bağlı' : 'Nabız bandı bağla'}</b><small>Bluetooth kalp atışı servisi (Garmin, Polar, Wahoo, saat yayını)</small></button>
    ${dev.trainer || dev.hr ? '<button class="btn wide" id="dX" style="margin-top:12px">Tüm bağlantıları kes</button>' : ''}`, b => {
    b.querySelector('#dT').onclick = async () => {
      if (dev.trainer) return;
      try {
        const tr = new Trainer(d => ride?.setLive(d), s => { dev.trainerState = s; pills(); if (s === 'disconnected') toast('Trainer bağlantısı koptu, yeniden deneniyor…'); });
        dev.trainerName = await tr.connect(); dev.trainer = tr; pills(); closeSheet(); toast(dev.trainerName + ' bağlandı');
      } catch (e) { if (e.name !== 'NotFoundError') toast('Bağlanamadı: ' + e.message, 4000); }
    };
    b.querySelector('#dH').onclick = async () => {
      if (dev.hr) return;
      try { const h = new HeartRate(v => ride?.setLive({ hr: v }), s => { if (s === 'disconnected') { dev.hr = null; pills(); toast('Nabız bandı koptu'); } }); dev.hrName = await h.connect(); dev.hr = h; pills(); closeSheet(); toast(dev.hrName + ' bağlandı'); }
      catch (e) { if (e.name !== 'NotFoundError') toast('Bağlanamadı: ' + e.message, 4000); }
    };
    const x = b.querySelector('#dX'); if (x) x.onclick = () => { dev.trainer?.disconnect(); dev.hr?.disconnect(); dev.trainer = dev.hr = null; pills(); closeSheet(); };
  });
}
$('areaName').onclick = () => sheet(`<h2>Harita</h2><p class="mute">İlerlemen her ilçe için ayrı tutulur.</p>${AREAS.map(a => `<button class="opt ${a.id === set.area ? 'sel' : ''}" data-a="${a.id}"><span class="ic">▦</span><b>${a.name}</b><small>İstanbul · ${fmt(a.km)} km sokak</small></button>`).join('')}`, b => b.onclick = e => { const o = e.target.closest('[data-a]'); if (!o || o.dataset.a === set.area) return closeSheet(); set.area = o.dataset.a; persist(); location.hash = '#harita'; location.reload(); });
$('btnTrainer').onclick = deviceSheet; $('btnHr').onclick = deviceSheet;

// ---------- home
function renderHome() {
  const s = cov.stats(); const pct = s.len / G.total * 100;
  const rows = G.mahalle.map((m, i) => ({ name: m.name, p: s.mLen[i] / (G.mahLen[i] || 1) * 100, a: s.mArea[i], b: s.mBlocks[i] })).sort((a, b) => b.p - a.p || a.name.localeCompare(b.name, 'tr'));
  const plan = load('plan', {})[ymd(new Date())] || [];
  const todays = plan.map(planLabel).filter(Boolean);
  const st = startPoint(); const se = G.edges[st.edge];
  $('homePanel').innerHTML = `
    <small class="mute">${esc(G.d.name)} · keşfedilen sokaklar</small>
    <div class="big"><b class="num">%${fmt(pct, 1)}</b><span class="mute num" style="font-size:20px">${km(s.len)} / ${km(G.total)} km</span></div>
    <div class="kpis">
      <div class="kpi"><b>${m2(s.area)}</b><span>ele geçirilen alan</span></div>
      <div class="kpi"><b>${fmt(s.blocks)}</b><span>ada / ${fmt(G.blocks.length)}</span></div>
      <div class="kpi"><b>${rows.filter(r => r.p >= 99.5).length}</b><span>tamamlanan mahalle</span></div>
    </div>
    ${todays.length ? `<div class="today"><small>BUGÜNÜN PLANI</small><h3 style="margin:4px 0 10px">${todays.map(x => esc(x.name)).join(' + ')}</h3><button class="btn pri wide" id="hToday">Plandakini başlat</button></div>` : ''}
    <button class="btn ${todays.length ? '' : 'pri'} wide" id="hStart">Başla · ${SPORTS[set.sport]}</button>
    <p class="mute" style="font-size:13px;margin:8px 2px">Başlangıç: <b style="color:var(--ink)">${esc(se.name || 'isimsiz sokak')}</b>${se.m >= 0 ? ', ' + esc(G.mahalle[se.m].name) : ''}. Değiştirmek için haritaya dokun.</p>
    <div class="sec"><h3>Mahalleler</h3><small class="mute">${G.mahalle.length} mahalle</small></div>
    <div class="mlist">${rows.map(r => `<div class="mrow"><span>${esc(r.name)}</span><small>%${fmt(r.p, 1)} · ${fmt(r.b)} ada</small><div class="bar"><i style="width:${Math.min(100, r.p)}%"></i></div></div>`).join('')}</div>
    <p class="mute" style="font-size:11px;margin-top:20px">Harita verisi © OpenStreetMap katkıcıları, Overture Maps (ODbL). Yükseklik: Mapzen Terrain Tiles (SRTM).</p>`;
  $('hStart').onclick = () => startSheet();
  const ht = $('hToday'); if (ht) ht.onclick = () => startPlanned(plan[0]);
  $('startHint').textContent = 'Başlangıç noktası seçmek için haritaya dokun';
  home.dirty = true;
}
function planLabel(it) {
  if (it.type === 'w') { const w = allWorkouts().find(x => x.id === it.id); return w ? { name: w.name, tss: stress(w.blocks).tss, w } : null; }
  if (it.type === 'r') { const r = areaRoutes().find(x => x.id === it.id); return r ? { name: r.name, r } : null; }
  return { name: 'Serbest sürüş', free: true };
}
function startPlanned(it) {
  const l = planLabel(it); if (!l) return startSheet();
  startRide({ workout: l.w || null, route: l.r || null });
}
function startSheet(pre = {}) {
  const ws = allWorkouts(), rs = areaRoutes();
  let sel = { w: pre.w ?? null, r: pre.r ?? null };
  const draw = () => sheet(`<h2>Başla</h2>
    <div class="row" style="margin:12px 0">${Object.entries(SPORTS).map(([k, l]) => `<button class="btn ${set.sport === k ? 'pri' : ''}" data-sp="${k}" style="flex:1">${l}</button>`).join('')}</div>
    ${set.sport === 'bike' ? `<p class="mute">Antrenman seçersen trainer ERG modunda hedef watt’ı tutar. Seçmezsen sokakların gerçek eğimini hissedersin (zorluk %${set.difficulty}).</p>
    <div class="sec"><h3>Antrenman</h3></div>
    <select id="sW" class="field" style="width:100%;height:44px;border-radius:10px;background:#0f1424;border:1px solid var(--line);padding:0 10px;font-size:16px"><option value="">Yok: serbest sürüş</option>${ws.map(w => `<option value="${esc(w.id)}" ${sel.w === w.id ? 'selected' : ''}>${esc(w.name)} · ${fmtDur(duration(w.blocks))}</option>`).join('')}</select>` : `<p class="mute">Hızı koşu bandın ya da ayak sensörün belirler. Akıllı koşu bandında sokağın eğimi banda uygulanır.</p>`}
    <div class="sec"><h3>Rota</h3></div>
    <select id="sR" style="width:100%;height:44px;border-radius:10px;background:#0f1424;border:1px solid var(--line);padding:0 10px;font-size:16px"><option value="">Yok: kavşaklarda ben seçerim</option>${rs.map(r => `<option value="${esc(r.id)}" ${sel.r === r.id ? 'selected' : ''}>${esc(r.name)} · ${km(r.len)} km</option>`).join('')}</select>
    <div class="row" style="margin-top:18px"><button class="btn pri" id="sGo" style="flex:1">Başla</button></div>
    ${dev.trainer ? '' : '<p class="note" style="margin-top:12px">Cihaz bağlı değil, simülasyonla başlar. Üstteki <b>Cihaz</b> düğmesinden bağlayabilirsin.</p>'}`, b => {
    b.querySelectorAll('[data-sp]').forEach(x => x.onclick = () => { set.sport = x.dataset.sp; persist(); draw(); });
    const sw = b.querySelector('#sW'); if (sw) sw.onchange = e => sel.w = e.target.value || null;
    b.querySelector('#sR').onchange = e => sel.r = e.target.value || null;
    b.querySelector('#sGo').onclick = () => { closeSheet(); startRide({ workout: set.sport === 'bike' ? ws.find(w => w.id === sel.w) || null : null, route: rs.find(r => r.id === sel.r) || null }); };
  });
  draw();
}

// ---------- ride
function startRide({ workout, route }) {
  const opts = { graph: G, cov, settings: set, workout };
  if (route?.type === 'gpx') opts.gpx = route.gpx;
  else if (route?.legs) opts.route = { legs: route.legs.map(x => ({ ...x })) };
  opts.start = startPoint();
  ride = new Ride(opts); ride.startedAt = Date.now(); ride.workoutName = workout?.name; ride.routeName = route?.name;
  ride.onCapture = bs => { const a = bs.reduce((s, b) => s + G.blocks[b].area, 0); rideToast(`+${m2(a)}`, bs.length > 1 ? `${bs.length} ada ele geçirildi` : 'Ada ele geçirildi'); bs.forEach(b => rideMap.marks.push({ b, until: performance.now() + 1500 })); rideMap.rebuildCoverage(); cov.save(); };
  ride.onNew = () => { rideMap.rebuildCoverage(); };
  ride.onRouteDone = () => rideToast('Rota bitti', 'Serbest sürüşe devam');
  $('ride').hidden = false;
  if (!rideMap) {
    rideMap = new MapView($('rideMap'), G, cov);
    rideMap.overlays.push((ctx, px, t) => {
      if (!ride) return;
      if (ride.gpx) strokePolyline(ctx, ride.gpx.pts.map(p => [p.x, p.y]), C.route, 4 * px, [10 * px, 6 * px]);
      else if (ride.route?.legs) { const pts = []; ride.route.legs.slice(ride.legI).forEach(l => { const e = G.edges[l.e]; const p = l.dir > 0 ? e.pts : [...e.pts].reverse(); pts.push(...p); }); strokePolyline(ctx, pts, C.route, 5 * px, [10 * px, 6 * px]); }
      strokePolyline(ctx, ride.trail, 'rgba(255,255,255,.35)', 2.5 * px);
      if (ride.decision && !ride.gpx) {   // where you're heading: rest of this street, pass-through streets, then the chosen turn
        const seg = (ei, dir, from = 0, upto = Infinity) => { const e = G.edges[ei]; const out = []; const step = 4; for (let d = from; d <= Math.min(e.len, upto); d += step) { const p = G.at(ei, dir, d); out.push([p.x, p.y]); } const p = G.at(ei, dir, Math.min(e.len, upto)); out.push([p.x, p.y]); return out; };
        const pts = seg(ride.e, ride.dir, ride.s);
        ride.chain.forEach(c => pts.push(...seg(c.e, c.dir)));
        const o = ride.decision.opts.find(x => x.e === ride.decision.choice);
        if (o) pts.push(...seg(o.e, o.dir, 0, 45));
        let L = 0; const cut = [pts[0]]; for (let i = 1; i < pts.length && L < 320; i++) { L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cut.push(pts[i]); }
        strokePolyline(ctx, cut, '#38e1ff', 5 * px);
        if (cut.length > 1) {      // arrowhead
          const [x1, y1] = cut[cut.length - 1]; let k = cut.length - 2; while (k > 0 && Math.hypot(x1 - cut[k][0], y1 - cut[k][1]) < 6) k--;
          const a = Math.atan2(y1 - cut[k][1], x1 - cut[k][0]), s = 14 * px;
          ctx.fillStyle = '#38e1ff'; ctx.beginPath(); ctx.moveTo(x1 + Math.cos(a) * s, y1 + Math.sin(a) * s); ctx.lineTo(x1 + Math.cos(a + 2.4) * s, y1 + Math.sin(a + 2.4) * s); ctx.lineTo(x1 + Math.cos(a - 2.4) * s, y1 + Math.sin(a - 2.4) * s); ctx.closePath(); ctx.fill();
        }
      }
      drawRider(ctx, px, ride.pos, t);
    });
  }
  rideMap.cov = cov; rideMap.rebuildCoverage(); rideMap.follow = () => ride.pos; rideMap.headingUp = set.headingUp; rideMap.cam.z = 1.1; rideMap.resize();
  buildRideControls(); rideHudCache = {};
  try { document.documentElement.requestFullscreen?.().catch(() => {}); } catch (e) {}
  try { navigator.wakeLock?.request('screen').then(l => ride && (ride.lock = l)).catch(() => {}); } catch (e) {}
}
let toastT;
function rideToast(big, small) { const el = $('rToast'); el.innerHTML = `<b>${esc(big)}</b><span>${esc(small)}</span>`; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2200); }
const ARROW = a => { const d = a * 180 / Math.PI; return `<svg viewBox="0 0 40 40"><g transform="rotate(${d.toFixed(0)} 20 26)"><path d="M20 36V14M12 21l8-9 8 9"/></g></svg>`; };
const UTURN = '<svg viewBox="0 0 40 40"><path d="M14 34V16a7 7 0 0 1 14 0v14M22 25l6 7 6-7"/></svg>';
function buildRideControls() {
  const sim = !dev.trainer;
  $('rCtl').innerHTML = `
    <button class="btn" id="cPause">Duraklat</button>
    ${ride.st ? `<button class="btn ${ride.ergOn ? 'on' : ''}" id="cErg">ERG</button><button class="btn" id="cBm">−5%</button><button class="btn" id="cBp">+5%</button>` : ''}
    ${sim && ride.sport === 'bike' ? `<label class="simp">Güç <input type="range" id="cSim" min="0" max="${Math.round(set.ftp * 1.6)}" step="5" value="${ride.simPower}"><b class="num" id="cSimV">${ride.simPower} W</b></label>` : ''}
    ${sim && ride.sport !== 'bike' ? `<label class="simp">Hız <input type="range" id="cSpd" min="0" max="20" step="0.5" value="${ride.simSpeed}"><b class="num" id="cSpdV">${ride.simSpeed} km/s</b></label>` : ''}
    <button class="btn" id="cU">Geri dön</button>
    <button class="btn" id="cLap">Tur</button>
    <button class="btn ${set.headingUp ? 'on' : ''}" id="cHead">Yön yukarı</button>
    <button class="btn" id="cMore">Tüm metrikler</button>`;
  $('cPause').onclick = e => { ride.paused = !ride.paused; e.target.textContent = ride.paused ? 'Devam' : 'Duraklat'; };
  if (ride.st) {
    $('cErg').onclick = e => { ride.ergOn = !ride.ergOn; e.target.classList.toggle('on', ride.ergOn); toast(ride.ergOn ? 'ERG açık: hedef watt tutuluyor' : 'ERG kapalı: eğim modu'); };
    $('cBm').onclick = () => { set.bias = Math.max(0.5, +(set.bias - 0.05).toFixed(2)); toast(`Yoğunluk %${Math.round(set.bias * 100)}`); };
    $('cBp').onclick = () => { set.bias = Math.min(1.5, +(set.bias + 0.05).toFixed(2)); toast(`Yoğunluk %${Math.round(set.bias * 100)}`); };
  }
  if (sim && ride.sport !== 'bike') $('cSpd').oninput = e => { ride.simSpeed = +e.target.value; $('cSpdV').textContent = e.target.value + ' km/s'; };
  if (sim && ride.sport === 'bike') $('cSim').oninput = e => { ride.simPower = +e.target.value; $('cSimV').textContent = e.target.value + ' W'; };
  $('cU').onclick = () => { ride.uturn(); toast('U dönüşü'); };
  $('cLap').onclick = () => { ride.lap(); toast(`Tur ${ride.laps.length - 1}`); };
  $('cHead').onclick = e => { set.headingUp = !set.headingUp; rideMap.headingUp = set.headingUp; e.target.classList.toggle('on', set.headingUp); persist(); };
  $('cMore').onclick = () => { const m = $('rMore'); m.hidden = !m.hidden; };
  $('rExit').onclick = endRide;
  $('rLeft').onclick = e => { if (e.target.closest('#mPow')) { set.showWkg = !set.showWkg; persist(); } };
  $('rTurn').onclick = e => { const b = e.target.closest('.tb'); if (b && b.dataset.e) { ride.choose(+b.dataset.e); rideHudCache.turn = ''; } };
  document.onkeydown = e => {
    if (!ride) return; const d = ride.decision; if (!d || d.locked) return;
    const o = d.opts; if (e.key === 'ArrowLeft') ride.choose(o[0].e); else if (e.key === 'ArrowRight') ride.choose(o[o.length - 1].e); else if (e.key === 'ArrowUp') ride.choose(o.reduce((a, b) => Math.abs(b.a) < Math.abs(a.a) ? b : a).e); else if (e.key === 'ArrowDown') ride.uturn(); else return;
    rideHudCache.turn = '';
  };
}
let rideHudCache = {}, hudT = 0;
const mt = (label, val, unit = '', sub = '', cls = '', z = '') => `<div class="m ${cls}" ${z ? `style="--z:${z}"` : ''}><span>${label}</span><b class="num">${val}${unit ? `<small>${unit}</small>` : ''}</b>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
function setHtml(id, html) { if (rideHudCache[id] !== html) { rideHudCache[id] = html; $(id).innerHTML = html; } }
function updateRideHud(t) {
  if (t - hudT < 200) return; hudT = t;
  const r = ride, c = r.cur || { P: 0, P3: 0, cad: 0, hr: 0 }, P = Math.round(c.P3 || 0), hr = c.hr || 0;
  const zc = zoneColor(P / set.ftp), hz = hr ? Math.min(5, [0.6, 0.7, 0.8, 0.9, 1.01].findIndex(z => hr / set.maxHr < z) + 1 || 5) : 0;
  const hzC = ['#59617a', '#8a93a6', '#3d8bff', '#2fd07a', '#ffd23f', '#ff3d5a'][hz];
  $('rTime').textContent = fmtDur(r.t); $('rDist').textContent = km(r.dist) + ' km';
  const s = cov.stats(); const e = r.gpx ? null : G.edges[r.e]; const mi = e?.m ?? -1;
  let street = '', mahName = '';
  if (r.gpx) { street = r.routeName || 'GPX rotası'; const n = r.gpx.inArea ? G.nearestEdge(r.pos.x, r.pos.y, 30) : null; if (n) { const e = G.edges[n.edge]; mahName = e.m >= 0 ? G.mahalle[e.m].name : ''; } }
  else { street = e.name || 'İsimsiz sokak'; mahName = e.m >= 0 ? G.mahalle[e.m].name : ''; }
  $('rStreet').textContent = street;
  $('rMah').textContent = (mahName && mi >= 0 ? `${mahName} %${fmt(s.mLen[mi] / G.mahLen[mi] * 100, 1)} · ` : mahName ? mahName + ' · ' : '') + `${G.d.name} %${fmt(s.len / G.total * 100, 2)}`;
  const wkg = set.showWkg;
  if (r.sport !== 'bike') {
    setHtml('rLeft', mt('TEMPO', pace(r.v), '/km', `ort ${pace(r.avgV)}`, 'hero') + mt('NABIZ', hr || '—', 'bpm', hr ? `Z${hz}` : '', 'zone', hzC) + mt('ADIM', Math.round(c.cad || 0), 'spm'));
    setHtml('rRight', mt('HIZ', fmt(r.v * 3.6, 1), 'km/s') + mt('TIRMANIŞ', Math.round(r.climb), 'm', `eğim ${r.grade < 0 ? '−' : ''}${fmt(Math.abs(r.grade * 100), 1)}%`) + mt('BU SEFER', fmt(r.newLen / 1000, 2), 'km yeni', `${r.newBlocks.length} ada · ${m2(r.newBlocks.reduce((a, b) => a + G.blocks[b].area, 0))}`));
  } else {
  setHtml('rLeft',
    `<button class="m hero zone" id="mPow" style="--z:${zc};text-align:left;width:100%"><span>GÜÇ · dokun: ${wkg ? 'W' : 'W/kg'}</span><b class="num">${wkg ? fmt(P / set.weight, 1) : P}<small>${wkg ? 'W/kg' : 'W'}</small></b></button>` +
    mt('NABIZ', hr || '—', 'bpm', hr ? `Z${hz}` : '', 'zone', hzC) +
    mt('KADANS', Math.round(c.cad || 0), 'rpm'));
  setHtml('rRight',
    mt('HIZ', fmt(r.v * 3.6, 1), 'km/s') +
    mt('TIRMANIŞ', Math.round(r.climb), 'm', `eğim ${r.grade < 0 ? '−' : ''}${fmt(Math.abs(r.grade * 100), 1)}%`) +
    mt('BU SÜRÜŞ', fmt(r.newLen / 1000, 2), 'km yeni', `${r.newBlocks.length} ada · ${m2(r.newBlocks.reduce((a, b) => a + G.blocks[b].area, 0))}`));
  }
  // turn choices
  if (!r.gpx && r.decision) {
    const d = r.decision, dist = r.distToDecision();
    if (dist < 160 && !d.deadEnd) {
      const html = `<div class="dist">${Math.round(dist)} m</div>` + d.opts.map(o => `<button class="tb ${o.e === d.choice ? 'sel' : ''} ${d.locked ? 'locked' : ''}" data-e="${o.e}">${ARROW(o.a)}<b>${esc(o.name || 'İsimsiz')}</b>${o.fresh ? '<span class="new">YENİ</span>' : `<span>${fmt(o.len, 0)} m</span>`}</button>`).join('');
      setHtml('rTurn', html);
    } else if (d.deadEnd && dist < 120) setHtml('rTurn', `<div class="dist">${Math.round(dist)} m</div><div class="tb sel">${UTURN}<b>Çıkmaz sokak</b><span>geri döneceksin</span></div>`);
    else setHtml('rTurn', '');
  } else setHtml('rTurn', '');
  // workout strip
  if (r.st) {
    const tg = r.target, T = r.st.reduce((a, x) => a + x.d, 0);
    if (!rideHudCache.prof) { rideHudCache.prof = profileSvg(r.workout ? r.workout.blocks : [], 600, 64); }
    const nxt = tg ? r.st[r.st.indexOf(tg.step) + 1] : null;
    const trace = r.samples.length ? `<svg class="trace" viewBox="0 0 ${T} 64" preserveAspectRatio="none"><polyline fill="none" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke" points="${r.samples.filter((_, i) => i % 2 === 0).map(s => `${s.t},${(64 - Math.min(1, s.p / set.ftp / 1.5) * 64).toFixed(1)}`).join(' ')}"/>${r.samples.some(s => s.hr) ? `<polyline fill="none" stroke="#ff3d5a" stroke-width="1.2" vector-effect="non-scaling-stroke" points="${r.samples.filter((_, i) => i % 2 === 0).map(s => `${s.t},${(64 - s.hr / set.maxHr * 60).toFixed(1)}`).join(' ')}"/>` : ''}</svg>` : '';
    const html = tg ? `<div class="wo-now"><div><div class="mute" style="font-size:11px;font-weight:600">HEDEF${tg.step.label ? ' · ' + tg.step.label : ''}${tg.step.free ? ' · SERBEST' : ''}</div><span class="tw" style="color:${zoneColor(tg.p)}">${tg.step.free ? '—' : tg.w + ' W'}</span></div><div><div class="mute" style="font-size:11px;font-weight:600">KALAN</div><span class="tl">${fmtDur(tg.left)}</span></div>
      <div class="nx">${esc(r.workoutName)}<br>${nxt ? `Sonra: ${fmtDur(nxt.d)} @ ${Math.round(nxt.p0 * set.ftp * (set.bias || 1))} W` : 'Son blok'}</div></div>
      <div class="wo-strip">${rideHudCache.prof}${trace}<i class="cur" style="left:${(r.t / T * 100).toFixed(2)}%"></i></div>`
      : `<div class="wo-now"><b>Antrenman bitti</b><span class="nx">Serbest sürüşe devam ediyorsun</span></div>`;
    $('rWo').innerHTML = html;
  }
  if (!$('rMore').hidden) {
    const b = r.best;
    setHtml('rMore', `<div class="sec" style="margin-top:0"><h3>Tüm metrikler</h3><button class="btn sm" id="mClose">Kapat</button></div><div class="mgrid">` + [
      ['GÜÇ', Math.round(c.P), 'W'], ['3 SN GÜÇ', P, 'W'], ['W/KG', fmt(P / set.weight, 2), ''], ['ORT GÜÇ', Math.round(r.avgP), 'W'], ['NORM. GÜÇ', Math.round(r.NP), 'W'], ['MAKS GÜÇ', Math.round(r.maxP), 'W'],
      ['IF', fmt(r.IF, 2), ''], ['TSS', Math.round(r.TSS), ''], ['İŞ', Math.round(r.kj), 'kJ'], ['KALORİ', Math.round(r.kj), 'kcal'], ['FTP', set.ftp, 'W'], ['GÜÇ BÖLGESİ', 'Z' + (Math.max(0, ZONES.findIndex(z => P / set.ftp < z.max)) + 1), ''],
      ['NABIZ', hr || '—', 'bpm'], ['ORT NABIZ', Math.round(r.avgHr) || '—', 'bpm'], ['MAKS NABIZ', r.maxHr || '—', 'bpm'], ['NABIZ BÖLG.', hz ? 'Z' + hz : '—', ''],
      ['KADANS', Math.round(c.cad), 'rpm'], ['ORT KADANS', Math.round(r.avgCad), 'rpm'], ['HIZ', fmt(r.v * 3.6, 1), 'km/s'], ['ORT HIZ', fmt(r.avgV * 3.6, 1), 'km/s'], ['MAKS HIZ', fmt(r.maxV * 3.6, 1), 'km/s'],
      ['MESAFE', km(r.dist), 'km'], ['TIRMANIŞ', Math.round(r.climb), 'm'], ['RAKIM', Math.round(r.z), 'm'], ['EĞİM', fmt(r.grade * 100, 1), '%'], ['SÜRE', fmtDur(r.t), ''],
      ['TUR SÜRESİ', fmtDur(r.t - r.laps[r.laps.length - 1].t), ''], ['TUR MESAFE', km(r.dist - r.laps[r.laps.length - 1].d), 'km'],
      ['EN İYİ 5 SN', Math.round(b[5] || 0), 'W'], ['EN İYİ 1 DK', Math.round(b[60] || 0), 'W'], ['EN İYİ 5 DK', Math.round(b[300] || 0), 'W'], ['EN İYİ 20 DK', Math.round(b[1200] || 0), 'W'],
      ['TRAINER ZORLUK', set.difficulty, '%'], ['ERG', r.st && r.ergOn ? 'açık' : 'kapalı', ''],
    ].map(([l, v, u]) => mt(l, v, u)).join('') + '</div>');
    const mc = $('mClose'); if (mc) mc.onclick = () => { $('rMore').hidden = true; };
  }
}
function endRide() {
  const r = ride; if (!r) return;
  if (r.t < 5) { ride = null; $('ride').hidden = true; document.exitFullscreen?.().catch(() => {}); return; }
  r.paused = true;
  const sum = { sport: r.sport, id: 'r' + Date.now(), date: ymd(new Date(r.startedAt)), at: r.startedAt, t: r.t, dist: r.dist, climb: r.climb, avgP: r.avgP, NP: r.NP, maxP: r.maxP, IF: r.IF, TSS: r.TSS, kj: r.kj, avgHr: r.avgHr, maxHr: r.maxHr, avgCad: r.avgCad, avgV: r.avgV, maxV: r.maxV, newLen: r.newLen, blocks: r.newBlocks.length, area: r.newBlocks.reduce((a, b) => a + G.blocks[b].area, 0), workout: r.workoutName || null, route: r.routeName || null, best: r.best, zoneT: r.zoneT, hrZoneT: r.hrZoneT };
  const W = 600, H = 140, T = Math.max(1, r.t), sm = r.samples;
  const maxP = Math.max(set.ftp * 1.5, ...sm.map(s => s.p));
  const pl = sm.map(s => `${(s.t / T * W).toFixed(1)},${(H - s.p / maxP * H).toFixed(1)}`).join(' ');
  const hl = sm.some(s => s.hr) ? sm.map(s => `${(s.t / T * W).toFixed(1)},${(H - (s.hr - 40) / (set.maxHr - 30) * H).toFixed(1)}`).join(' ') : '';
  const zsum = r.zoneT.reduce((a, b) => a + b, 0) || 1;
  sheet(`<h2>Özet</h2><p class="mute">${esc([r.workoutName, r.routeName].filter(Boolean).join(' · ') || SPORTS[r.sport])} · ${new Date(r.startedAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</p>
    <div class="kpis"><div class="kpi"><b style="color:var(--lime)">${km(r.newLen)} km</b><span>yeni sokak</span></div><div class="kpi"><b style="color:var(--pink)">${r.newBlocks.length}</b><span>ada · ${m2(sum.area)}</span></div><div class="kpi"><b>%${fmt(cov.stats().len / G.total * 100, 2)}</b><span>${esc(G.d.name)}</span></div></div>
    <div class="mgrid">${((r.sport !== 'bike' ? [['Süre', fmtDur(r.t), ''], ['Mesafe', km(r.dist), 'km'], ['Ort tempo', pace(r.avgV), '/km'], ['Tırmanış', Math.round(r.climb), 'm'], ['Ort nabız', Math.round(r.avgHr) || '—', 'bpm'], ['Maks nabız', r.maxHr || '—', 'bpm'], ['Ort adım', Math.round(r.avgCad), 'spm'], ['Kalori', Math.round(r.kj / 4.184), 'kcal']] : null) || [['Süre', fmtDur(r.t), ''], ['Mesafe', km(r.dist), 'km'], ['Tırmanış', Math.round(r.climb), 'm'], ['Ort güç', Math.round(r.avgP), 'W'], ['Norm. güç', Math.round(r.NP), 'W'], ['Maks güç', Math.round(r.maxP), 'W'], ['IF', fmt(r.IF, 2), ''], ['TSS', Math.round(r.TSS), ''], ['İş', Math.round(r.kj), 'kJ'], ['Ort nabız', Math.round(r.avgHr) || '—', 'bpm'], ['Maks nabız', r.maxHr || '—', 'bpm'], ['Ort kadans', Math.round(r.avgCad), 'rpm'], ['Ort hız', fmt(r.avgV * 3.6, 1), 'km/s'], ['Maks hız', fmt(r.maxV * 3.6, 1), 'km/s'], ['En iyi 1 dk', Math.round(r.best[60] || 0), 'W'], ['En iyi 5 dk', Math.round(r.best[300] || 0), 'W']]).map(([l, v, u]) => mt(l, v, u)).join('')}</div>
    ${r.sport === 'bike' ? '' : '<!--'}<div class="sec"><h3>Güç ve nabız</h3><small class="mute"><span style="color:var(--lime)">güç</span> · <span style="color:#ff3d5a">nabız</span></small></div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${H - set.ftp / maxP * H}" y2="${H - set.ftp / maxP * H}" stroke="#ffd23f" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/><polyline points="${pl}" fill="none" stroke="#c6ff3d" stroke-width="1.5" vector-effect="non-scaling-stroke"/>${hl ? `<polyline points="${hl}" fill="none" stroke="#ff3d5a" stroke-width="1.5" vector-effect="non-scaling-stroke"/>` : ''}</svg>
    <div class="sec"><h3>Güç bölgelerinde süre</h3></div>
    ${ZONES.map((z, i) => `<div class="zb"><span>${z.n}</span><div class="bar"><i style="width:${(r.zoneT[i] / zsum * 100).toFixed(1)}%;background:${z.c}"></i></div><span class="num">${fmtDur(r.zoneT[i])}</span></div>`).join('')}
    ${r.sport === 'bike' ? '' : '-->'}<div class="row" style="margin-top:18px"><button class="btn pri" id="eSave" style="flex:1">Kaydet ve çık</button><button class="btn" id="eTcx">TCX indir</button><button class="btn" id="eBack">Devam et</button></div>
    <p class="mute" style="font-size:12px">TCX dosyasını Strava, Garmin Connect ya da TrainingPeaks’e yükleyebilirsin.</p>`, b => {
    b.querySelector('#eSave').onclick = () => {
      const h = load('history', []); h.unshift(sum); save('history', h.slice(0, 200)); cov.save();
      if (!r.gpx) { (set.starts ||= {})[set.area] = { edge: r.e, dir: r.dir, s: r.s }; persist(); }
      try { r.lock?.release(); } catch (e) {}
      ride = null; $('ride').hidden = true; $('rMore').hidden = true; closeSheet(); document.exitFullscreen?.().catch(() => {}); home.rebuildCoverage(); routeMap.rebuildCoverage(); route(); toast('Kaydedildi');
    };
    b.querySelector('#eTcx').onclick = () => { if (!download(`insula-${sum.date}.tcx`, toTcx(r), 'application/vnd.garmin.tcx+xml')) toast('Bu sayfada indirme kapalı'); };
    b.querySelector('#eBack').onclick = () => { r.paused = false; closeSheet(); };
  });
}

// ---------- workouts
const areaRoutes = () => load('routes', []).filter(r => (r.area || 'kadikoy') === set.area || (r.type === 'gpx' && !r.gpx.inArea));
const saveRoutes = list => { const other = load('routes', []).filter(r => !list.some(x => x.id === r.id) && !areaRoutes().some(x => x.id === r.id)); save('routes', [...list, ...other]); };
const allWorkouts = () => [...load('workouts', []), ...LIBRARY];
function renderWorkouts() {
  const ws = allWorkouts();
  const card = w => { const s = stress(w.blocks); return `<div class="card"><span class="tag">${esc(w.cat)}</span><h3>${esc(w.name)}</h3>${profileSvg(w.blocks)}<div class="meta"><span><b>${fmtDur(s.T)}</b> süre</span><span><b>${Math.round(s.tss)}</b> TSS</span><span><b>${fmt(s.IF, 2)}</b> IF</span></div><p class="mute" style="margin:0;font-size:13px">${esc(w.desc)}</p><div class="row"><button class="btn pri sm" data-go="${esc(w.id)}">Başla</button><button class="btn sm" data-plan="${esc(w.id)}">Planla</button><button class="btn sm" data-edit="${esc(w.id)}">${w.builtin ? 'Kopyala' : 'Düzenle'}</button>${w.builtin ? '' : `<button class="btn sm" data-zwo="${esc(w.id)}">.zwo</button>`}</div></div>`; };
  const own = load('workouts', []), vit = own.filter(w => String(w.id).startsWith(ID_PREFIX)), mine = own.filter(w => !String(w.id).startsWith(ID_PREFIX));
  const v = $('v-antrenman');
  v.innerHTML = `<div><div class="sec" style="margin-top:0"><h2>Antrenmanlar</h2><div class="row"><button class="btn sm" id="wVit">${vitalisAccount()?.refresh ? 'Vitalis ↻' : 'Vitalis’e bağlan'}</button><label class="btn sm">.zwo içe aktar<input type="file" id="zwoIn" accept=".zwo,.xml" hidden></label><button class="btn pri sm" id="wNew">Yeni antrenman</button></div></div>
    <p class="mute" style="margin-top:0">FTP’n ${set.ftp} W. Hedefler FTP yüzdesiyle tanımlı; sürüşte trainer ERG modunda tutar. Zwift’in .zwo dosyalarını içe aktarabilirsin.</p>
    ${vit.length ? `<div class="sec"><h3>Vitalis antrenörü</h3><small class="mute">${vitalisAccount()?.lastSync ? 'eşitlendi ' + new Date(vitalisAccount().lastSync).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</small></div><div class="cards">${vit.map(card).join('')}</div>` : ''}
    ${mine.length ? `<div class="sec"><h3>Benim antrenmanlarım</h3></div><div class="cards">${mine.map(card).join('')}</div>` : ''}
    <div class="sec"><h3>Kütüphane</h3></div><div class="cards">${LIBRARY.map(card).join('')}</div></div>`;
  v.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const id = b.dataset.go || b.dataset.plan || b.dataset.edit || b.dataset.zwo; const w = ws.find(x => x.id === id);
    if (b.dataset.go) startSheet({ w: id });
    else if (b.dataset.plan) planPicker(null, { type: 'w', id });
    else if (b.dataset.edit) builder(w.builtin ? { ...structuredClone(w), id: 'u' + Date.now(), name: w.name + ' (kopya)', builtin: false, cat: 'Benim' } : structuredClone(w));
    else if (b.dataset.zwo) { if (!download(w.name.replace(/\W+/g, '_') + '.zwo', toZwo(w), 'application/xml')) navigator.clipboard?.writeText(toZwo(w)).then(() => toast('ZWO panoya kopyalandı')); }
  };
  $('wNew').onclick = () => builder({ id: 'u' + Date.now(), name: 'Yeni antrenman', cat: 'Benim', desc: '', blocks: [{ t: 'ramp', d: 600, p0: 0.45, p1: 0.72 }, { t: 'int', n: 4, on: 300, off: 180, pOn: 1.0, pOff: 0.5 }, { t: 'ramp', d: 420, p0: 0.65, p1: 0.4 }] });
  $('wVit').onclick = () => vitalisSheet();
  $('zwoIn').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const w = parseZwo(await f.text()); const u = load('workouts', []); u.unshift(w); save('workouts', u); toast(`${w.name} eklendi`); renderWorkouts(); } catch (err) { toast(err.message, 3500); } };
}
// ---------- Vitalis
async function vitalisRun(quiet) {
  try { const r = await vitalisSync(ymd(new Date()), set.ftp); if (r.ftp && r.ftp !== set.ftp) { set.ftp = r.ftp; persist(); } if (!quiet) toast(r.count ? `Vitalis’ten ${r.count} bisiklet seansı alındı` : 'Vitalis’te önümüzdeki günler için bisiklet seansı yok', 3000); return true; }
  catch (e) { if (!quiet) toast(e.message, 3500); return false; }
  finally { refreshView(); }
}
function refreshView() { const v = location.hash.slice(1); if (v === 'antrenman') renderWorkouts(); else if (v === 'plan') renderPlan(); else if (!v || v === 'harita') renderHome(); }
function vitalisSheet(after) {
  const a = vitalisAccount();
  if (a?.refresh) return sheet(`<h2>Vitalis</h2><p class="mute"><b style="color:var(--ink)">${esc(a.email)}</b> hesabına bağlı. Antrenörün planladığı bisiklet seansları antrenmanlara ve plana gelir; uygulama her açılışta eşitler.${a.lastSync ? ` Son eşitleme: ${new Date(a.lastSync).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}, ${a.count} seans.` : ''}</p>
    <p class="note">Hedefler FTP yüzdesiyle gelir. Nabız bölgesiyle tanımlı seanslar yaklaşık güce çevrilir. FTP Vitalis’teki son eşik değerinden alınır.</p>
    <div class="row" style="margin-top:14px"><button class="btn pri" id="vSync" style="flex:1">Şimdi eşitle</button><button class="btn" id="vOut">Bağlantıyı kes</button></div>`, b => {
      b.querySelector('#vSync').onclick = async e => { e.target.disabled = true; e.target.textContent = 'Eşitleniyor…'; await vitalisRun(); closeSheet(); };
      b.querySelector('#vOut').onclick = async () => { await vitalisDisconnect(); closeSheet(); refreshView(); toast('Vitalis bağlantısı kesildi'); };
    });
  sheet(`<h2>Vitalis’e bağlan</h2><p class="mute">Vitalis hesabınla giriş yap; antrenörün planladığı bisiklet seansları Insula’ya gelsin. Şifren saklanmaz, yalnız oturum açık tutulur.</p>
    <form id="vForm" class="vform"><label>E-posta<input type="email" id="vMail" autocomplete="username" required value="${esc(a?.email || '')}"></label><label>Şifre<input type="password" id="vPw" autocomplete="current-password" required></label>
    <button class="btn pri wide" id="vGo">Giriş yap ve eşitle</button></form>`, b => {
    b.querySelector('#vForm').onsubmit = async e => {
      e.preventDefault(); const go = b.querySelector('#vGo'); go.disabled = true; go.textContent = 'Bağlanıyor…';
      try { await vitalisLogin(b.querySelector('#vMail').value, b.querySelector('#vPw').value); }
      catch (err) { toast(err.message, 3500); go.disabled = false; go.textContent = 'Giriş yap ve eşitle'; return; }
      await vitalisRun(); closeSheet(); after?.();
    };
  });
}
// Vitalis'teki "Insula'da aç": ?vitalis=<seans id>
async function openFromVitalis() {
  const id = new URLSearchParams(location.search).get('vitalis'); if (!id) return;
  history.replaceState(null, '', location.pathname + location.hash);
  const open = () => { const w = allWorkouts().find(x => x.id === ID_PREFIX + id); if (!w) return toast('Bu seans Vitalis’te bulunamadı (geçmiş ya da yapılmış olabilir)', 3500); set.sport = 'bike'; persist(); startSheet({ w: w.id }); };
  if (!vitalisAccount()?.refresh) return vitalisSheet(open);
  if (await vitalisRun(true)) open(); else vitalisSheet(open);
}

function builder(w) {
  const pct = p => Math.round(p * 100);
  const blk = (b, i) => {
    const c = b.t === 'free' ? '#59617a' : zoneColor(b.t === 'steady' ? b.p : b.t === 'ramp' ? (b.p0 + b.p1) / 2 : b.pOn);
    const inp = (k, v, unit, step = 1) => `<label>${unit}<input type="number" inputmode="numeric" data-i="${i}" data-k="${k}" value="${v}" step="${step}"></label>`;
    const ins = b.t === 'steady' ? `Sabit ${inp('d', b.d / 60, 'dk ', 0.5)} ${inp('p', pct(b.p), '%FTP ')}`
      : b.t === 'ramp' ? `Rampa ${inp('d', b.d / 60, 'dk ', 0.5)} ${inp('p0', pct(b.p0), '% ')} → ${inp('p1', pct(b.p1), '% ')}`
      : b.t === 'int' ? `${inp('n', b.n, '')} × ${inp('on', b.on, 'açık sn ')} ${inp('pOn', pct(b.pOn), '% ')} / ${inp('off', b.off, 'dinlen sn ')} ${inp('pOff', pct(b.pOff), '% ')}`
      : `Serbest ${inp('d', b.d / 60, 'dk ', 0.5)}`;
    return `<div class="blk"><i class="sw" style="background:${c}"></i><div class="ins">${ins}</div><div class="row" style="gap:4px"><button class="btn sm" data-up="${i}" aria-label="Yukarı">↑</button><button class="btn sm" data-del="${i}" aria-label="Sil">✕</button></div></div>`;
  };
  const draw = () => {
    const s = stress(w.blocks);
    sheet(`<h2>Antrenman oluştur</h2>
      <label class="field" style="margin-top:12px">Ad<input id="bName" value="${esc(w.name)}"></label>
      <div id="bProf" style="margin:12px 0">${profileSvg(w.blocks, 600, 70)}</div>
      <div class="meta row mute" id="bMeta" style="font-size:13px"><span><b class="num" style="color:var(--ink);font-size:18px">${fmtDur(s.T)}</b> süre</span><span><b class="num" style="color:var(--ink);font-size:18px">${Math.round(s.tss)}</b> TSS</span><span><b class="num" style="color:var(--ink);font-size:18px">${fmt(s.IF, 2)}</b> IF</span></div>
      <div class="blocks" style="margin-top:12px">${w.blocks.map(blk).join('')}</div>
      <div class="row" style="margin-top:10px"><button class="btn sm" data-add="steady">+ Sabit</button><button class="btn sm" data-add="ramp">+ Rampa</button><button class="btn sm" data-add="int">+ Interval</button><button class="btn sm" data-add="free">+ Serbest</button></div>
      <div class="row" style="margin-top:18px"><button class="btn pri" id="bSave" style="flex:1">Kaydet</button>${load('workouts', []).some(x => x.id === w.id) ? '<button class="btn" id="bDel">Sil</button>' : ''}</div>`, b => {
      b.querySelector('#bName').oninput = e => w.name = e.target.value;
      b.querySelectorAll('input[data-k]').forEach(inp => inp.onchange = e => {
        const B = w.blocks[+e.target.dataset.i], k = e.target.dataset.k; let v = parseFloat(e.target.value) || 0;
        if (k === 'd') v *= 60; if (/^p/.test(k)) v /= 100; B[k] = Math.max(0, v); draw();
      });
      b.onclick = e => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.add) { w.blocks.push({ steady: { t: 'steady', d: 300, p: 0.75 }, ramp: { t: 'ramp', d: 300, p0: 0.5, p1: 0.8 }, int: { t: 'int', n: 5, on: 60, off: 60, pOn: 1.2, pOff: 0.5 }, free: { t: 'free', d: 600 } }[t.dataset.add]); draw(); }
        else if (t.dataset.del) { w.blocks.splice(+t.dataset.del, 1); draw(); }
        else if (t.dataset.up) { const i = +t.dataset.up; if (i > 0) { [w.blocks[i - 1], w.blocks[i]] = [w.blocks[i], w.blocks[i - 1]]; draw(); } }
        else if (t.id === 'bSave') { const u = load('workouts', []).filter(x => x.id !== w.id); w.builtin = false; w.cat = w.cat || 'Benim'; u.unshift(w); save('workouts', u); closeSheet(); renderWorkouts(); toast('Kaydedildi'); }
        else if (t.id === 'bDel') { save('workouts', load('workouts', []).filter(x => x.id !== w.id)); closeSheet(); renderWorkouts(); }
      };
    });
  };
  draw();
}

// ---------- plan
const DOW = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
let planStart = mondayOf(new Date());
function renderPlan() {
  const plan = load('plan', {}), hist = load('history', []); const today = ymd(new Date());
  const weeks = [0, 1, 2, 3].map(w => Array.from({ length: 7 }, (_, i) => { const d = new Date(planStart); d.setDate(d.getDate() + w * 7 + i); return d; }));
  const v = $('v-plan');
  v.innerHTML = `<div><div class="sec" style="margin-top:0"><h2>Antrenman planı</h2><div class="row"><button class="btn sm" id="pPrev" aria-label="Önceki hafta">‹</button><button class="btn sm" id="pNow">Bugün</button><button class="btn sm" id="pNext" aria-label="Sonraki hafta">›</button><button class="btn pri sm" id="pTpl">Şablon uygula</button></div></div>
  <p class="mute" style="margin-top:0">Bir güne dokunup antrenman, rota ya da serbest sürüş ekle. Tamamlanan sürüşler yeşil görünür.</p>
  ${weeks.map(wk => {
    let tss = 0, T = 0, done = 0;
    const cells = wk.map(d => {
      const k = ymd(d), items = (plan[k] || []).map((it, idx) => ({ ...planLabel(it), idx })).filter(x => x.name);
      items.forEach(x => { if (x.w) { const s = stress(x.w.blocks); tss += s.tss; T += s.T; } });
      const hs = hist.filter(h => h.date === k); hs.forEach(h => done += h.TSS);
      return `<button class="day ${k === today ? 'today-d' : ''} ${k < today ? 'past' : ''}" data-day="${k}"><span class="dn">${d.getDate()}</span>${items.map(x => `<span class="it">${esc(x.name)}</span>`).join('')}${hs.map(h => `<span class="it done">✓ ${km(h.dist)} km · ${Math.round(h.TSS)} TSS</span>`).join('')}</button>`;
    }).join('');
    return `<div class="wk"><span>${wk[0].toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} – ${wk[6].toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</span><span>Plan <b>${Math.round(tss)}</b> TSS · <b>${fmtDur(T)}</b> · Yapılan <b>${Math.round(done)}</b> TSS</span></div><div class="cal">${DOW.map(x => `<span class="dh">${x}</span>`).join('')}${cells}</div>`;
  }).join('')}</div>`;
  v.querySelectorAll('[data-day]').forEach(b => b.onclick = () => dayEditor(b.dataset.day));
  $('pPrev').onclick = () => { planStart.setDate(planStart.getDate() - 7); renderPlan(); };
  $('pNext').onclick = () => { planStart.setDate(planStart.getDate() + 7); renderPlan(); };
  $('pNow').onclick = () => { planStart = mondayOf(new Date()); renderPlan(); };
  $('pTpl').onclick = templateSheet;
}
function dayEditor(k) {
  const plan = load('plan', {}); const items = plan[k] || [];
  const d = new Date(k + 'T12:00:00');
  sheet(`<h2>${d.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    ${items.length ? items.map((it, i) => { const l = planLabel(it); return l ? `<div class="opt"><span class="ic">${it.type === 'w' ? '▮' : it.type === 'r' ? '↝' : '∞'}</span><b>${esc(l.name)}</b><small>${l.w ? `${fmtDur(duration(l.w.blocks))} · ${Math.round(l.tss)} TSS` : l.r ? km(l.r.len) + ' km' : 'Kavşaklarda sen seç'} · <button class="btn sm" data-rm="${i}">Kaldır</button> ${k === ymd(new Date()) ? `<button class="btn sm pri" data-go="${i}">Başlat</button>` : ''}</small></div>` : ''; }).join('') : '<p class="mute">Bu gün için plan yok.</p>'}
    <div class="sec"><h3>Ekle</h3></div><button class="btn wide" id="dAdd">Antrenman ya da rota ekle</button>`, b => {
    b.onclick = e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.rm) { items.splice(+t.dataset.rm, 1); plan[k] = items; save('plan', plan); dayEditor(k); renderPlan(); }
      else if (t.dataset.go) { closeSheet(); startPlanned(items[+t.dataset.go]); }
      else if (t.id === 'dAdd') planPicker(k);
    };
  });
}
function planPicker(day, item) {
  const ws = allWorkouts(), rs = areaRoutes();
  if (item && !day) {   // choose day
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
    sheet(`<h2>Hangi gün?</h2><div class="grid2" style="margin-top:12px">${days.map(d => `<button class="btn" data-d="${ymd(d)}">${d.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' })}</button>`).join('')}</div>`, b => {
      b.onclick = e => { const t = e.target.closest('[data-d]'); if (!t) return; const plan = load('plan', {}); (plan[t.dataset.d] ||= []).push(item); save('plan', plan); closeSheet(); toast('Plana eklendi'); };
    });
    return;
  }
  sheet(`<h2>Ekle</h2>
    <button class="opt" data-t="f"><span class="ic">∞</span><b>Serbest sürüş</b><small>Kavşaklarda yön seçerek yeni sokak topla</small></button>
    <div class="sec"><h3>Antrenmanlar</h3></div>${ws.map(w => `<button class="opt" data-t="w" data-id="${esc(w.id)}"><span class="ic" style="color:${zoneColor(stress(w.blocks).IF)}">▮</span><b>${esc(w.name)}</b><small>${fmtDur(duration(w.blocks))} · ${Math.round(stress(w.blocks).tss)} TSS</small></button>`).join('')}
    ${rs.length ? `<div class="sec"><h3>Rotalar</h3></div>${rs.map(r => `<button class="opt" data-t="r" data-id="${esc(r.id)}"><span class="ic">↝</span><b>${esc(r.name)}</b><small>${km(r.len)} km · ${Math.round(r.climb || 0)} m tırmanış</small></button>`).join('')}` : ''}`, b => {
    b.onclick = e => { const t = e.target.closest('[data-t]'); if (!t) return; const plan = load('plan', {}); (plan[day] ||= []).push({ type: t.dataset.t, id: t.dataset.id }); save('plan', plan); dayEditor(day); renderPlan(); };
  });
}
const TEMPLATES = [
  { name: 'Temel dayanıklılık (4 hafta)', desc: 'Haftada 4 gün: iki tempo, bir sweet spot, hafta sonu uzun keşif sürüşü.', week: { 1: 'tempo-3x10', 3: 'sweet-spot-2x20', 5: 'mahalle-turu', 6: 'dinlenme-s-r-' } },
  { name: 'FTP yükseltme (4 hafta)', desc: 'Salı eşik, perşembe VO2max, cumartesi sweet spot, pazar toparlanma. 4. hafta FTP testi.', week: { 1: 'e-ik-4x8', 3: 'vo2max-5x3', 5: 'sweet-spot-2x20', 6: 'dinlenme-s-r-' }, test: true },
  { name: 'Keşif haftası', desc: 'Antrenman yok: her gün yarım saat serbest sürüş, yeni sokak topla.', free: true },
];
function templateSheet() {
  sheet(`<h2>Plan şablonu</h2><p class="mute">Şablon bu haftanın pazartesisinden başlayarak 4 haftaya yazılır. Var olan günlerin üstüne eklenir.</p>${TEMPLATES.map((t, i) => `<button class="opt" data-i="${i}"><span class="ic">▦</span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></button>`).join('')}`, b => {
    b.onclick = e => {
      const o = e.target.closest('[data-i]'); if (!o) return; const tp = TEMPLATES[+o.dataset.i]; const plan = load('plan', {}); const ids = new Set(allWorkouts().map(w => w.id));
      const m = mondayOf(new Date());
      for (let w = 0; w < 4; w++) for (let i = 0; i < 7; i++) {
        const d = new Date(m); d.setDate(d.getDate() + w * 7 + i); const k = ymd(d);
        if (tp.free) (plan[k] ||= []).push({ type: 'f' });
        else { let id = tp.week[i]; if (tp.test && w === 3 && i === 1) id = 'ramp-ftp-testi'; if (id && ids.has(id)) (plan[k] ||= []).push({ type: 'w', id }); }
      }
      save('plan', plan); closeSheet(); planStart = mondayOf(new Date()); renderPlan(); toast('Şablon uygulandı');
    };
  });
}

// ---------- routes
let rb = null;   // route builder state {pts:[node], legs:[]}
function initRoutes() {
  routeMap.overlays.push((ctx, px, t) => {
    const show = rb ? rb.legs : routePreview?.legs;
    if (show) { const pts = []; show.forEach(l => { const e = G.edges[l.e]; pts.push(...(l.dir > 0 ? e.pts : [...e.pts].reverse())); }); strokePolyline(ctx, pts, C.route, Math.max(3 * px, 5 * px), null); }
    if (routePreview?.gpx) strokePolyline(ctx, routePreview.gpx.pts.map(p => [p.x, p.y]), C.route, 4 * px, null);
    if (rb) rb.nodes.forEach((n, i) => { const p = G.nodes[n]; ctx.fillStyle = i === 0 ? '#c6ff3d' : '#38e1ff'; ctx.beginPath(); ctx.arc(p[0], p[1], 7 * px, 0, 7); ctx.fill(); ctx.strokeStyle = '#0b0f1c'; ctx.lineWidth = 2 * px; ctx.stroke(); });
  });
  routeMap.onTap = w => {
    if (!rb) return; const n = G.nearestNode(w.x, w.y); if (n == null) return;
    if (rb.nodes.length) { const leg = G.route(rb.nodes[rb.nodes.length - 1], n, rb.fresh ? (e => cov.ridden[e.i] ? e.len * 1.8 : e.len) : null); if (!leg) return toast('Oraya yol bulunamadı'); rb.legs.push(...leg); rb.cuts.push(leg.length); }
    rb.nodes.push(n); renderRoutes();
  };
}
let routePreview = null;
function routeStats(legs) {
  let len = 0, climb = 0, fresh = 0, prev = null; const prof = [];
  legs.forEach(l => { const e = G.edges[l.e]; len += e.len; if (!cov.ridden[l.e]) fresh += e.len; const z = l.dir > 0 ? e.z : [...e.z].reverse(); z.forEach(v => { if (prev != null && v > prev) climb += v - prev; prev = v; }); prof.push([len, z[z.length - 1]]); });
  return { len, climb, fresh, prof };
}
function profSvg(prof, w = 300, h = 50) { if (prof.length < 2) return ''; const L = prof[prof.length - 1][0] || 1, zs = prof.map(p => p[1]), lo = Math.min(...zs), hi = Math.max(lo + 10, ...zs); return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="prof"><path d="M0 ${h} ${prof.map(p => `L${(p[0] / L * w).toFixed(1)} ${(h - (p[1] - lo) / (hi - lo) * (h - 6)).toFixed(1)}`).join(' ')} L${w} ${h}Z" fill="#38e1ff55" stroke="#38e1ff" vector-effect="non-scaling-stroke"/></svg>`; }
function renderRoutes() {
  const rs = areaRoutes(); const P = $('routePanel');
  if (rb) {
    const s = routeStats(rb.legs);
    $('routeHint').textContent = rb.nodes.length ? 'Sonraki noktaya dokun. Rota sokaklara oturur.' : 'Başlangıç noktasına dokun';
    P.innerHTML = `<h2>Rota çiz</h2><div class="kpis"><div class="kpi"><b>${km(s.len)}</b><span>km</span></div><div class="kpi"><b>${Math.round(s.climb)}</b><span>m tırmanış</span></div><div class="kpi"><b style="color:var(--lime)">%${s.len ? Math.round(s.fresh / s.len * 100) : 0}</b><span>yeni sokak</span></div></div>
      ${profSvg(s.prof)}
      <label class="row" style="margin:12px 0;font-size:14px"><input type="checkbox" id="rbFresh" ${rb.fresh ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--lime)"> Gezmediğim sokakları tercih et</label>
      <div class="row"><button class="btn sm" id="rbUndo">Geri al</button><button class="btn sm" id="rbLoop">Başa dön</button><button class="btn sm" id="rbClear">Temizle</button></div>
      <label class="field" style="margin-top:14px">Rota adı<input id="rbName" value="${esc(rb.name)}"></label>
      <div class="row" style="margin-top:12px"><button class="btn pri" id="rbSave" style="flex:1" ${rb.legs.length ? '' : 'disabled'}>Kaydet</button><button class="btn" id="rbCancel">Vazgeç</button></div>`;
    $('rbFresh').onchange = e => rb.fresh = e.target.checked;
    $('rbName').oninput = e => rb.name = e.target.value;
    $('rbUndo').onclick = () => { if (rb.nodes.length) { rb.nodes.pop(); const c = rb.cuts.pop() || 0; rb.legs.splice(rb.legs.length - c, c); renderRoutes(); } };
    $('rbClear').onclick = () => { rb.nodes = []; rb.legs = []; rb.cuts = []; renderRoutes(); };
    $('rbLoop').onclick = () => { if (rb.nodes.length > 1) { const leg = G.route(rb.nodes[rb.nodes.length - 1], rb.nodes[0], rb.fresh ? (e => cov.ridden[e.i] ? e.len * 1.8 : e.len) : null); if (leg) { rb.legs.push(...leg); rb.cuts.push(leg.length); rb.nodes.push(rb.nodes[0]); renderRoutes(); } } };
    $('rbSave').onclick = () => { const s2 = routeStats(rb.legs); const r = { id: 'rt' + Date.now(), name: rb.name || 'Rotam', type: 'graph', legs: rb.legs, len: s2.len, climb: s2.climb, prof: s2.prof.filter((_, i) => i % 3 === 0) }; r.area = set.area; saveRoutes([r, ...rs]); rb = null; routePreview = r; renderRoutes(); toast('Rota kaydedildi'); };
    $('rbCancel').onclick = () => { rb = null; renderRoutes(); };
    return;
  }
  $('routeHint').textContent = '';
  P.innerHTML = `<h2>Rotalar</h2><p class="mute">Haritada nokta nokta rota çiz, otomatik keşif rotası oluştur ya da GPX dosyası yükle (Ironman, gran fondo, Strava rotası…).</p>
    <div class="row"><button class="btn pri" id="rNew">Rota çiz</button><button class="btn" id="rGen">Keşif rotası</button><label class="btn">GPX yükle<input type="file" id="gpxIn" accept=".gpx,application/gpx+xml" hidden></label></div>
    <div class="sec"><h3>Kayıtlı rotalar</h3><small class="mute">${rs.length}</small></div>
    <div class="hist">${rs.length ? rs.map(r => `<div class="card" data-id="${esc(r.id)}"><div class="row" style="justify-content:space-between"><h3>${esc(r.name)}</h3><span class="tag">${r.type === 'gpx' ? (r.gpx.inArea ? 'GPX · Kadıköy' : 'GPX') : 'Kadıköy'}</span></div>${profSvg(r.prof || [])}<div class="meta"><span><b>${km(r.len)}</b> km</span><span><b>${Math.round(r.climb || 0)}</b> m tırmanış</span>${r.type === 'graph' ? `<span><b>%${Math.round(routeStats(r.legs).fresh / r.len * 100)}</b> yeni</span>` : ''}</div><div class="row"><button class="btn pri sm" data-go="${esc(r.id)}">Sür</button><button class="btn sm" data-show="${esc(r.id)}">Göster</button><button class="btn sm" data-plan="${esc(r.id)}">Planla</button><button class="btn sm" data-del="${esc(r.id)}">Sil</button></div></div>`).join('') : '<p class="mute">Henüz rota yok.</p>'}</div>`;
  $('rNew').onclick = () => { rb = { nodes: [], legs: [], cuts: [], fresh: true, name: 'Yeni rota' }; routePreview = null; renderRoutes(); };
  $('rGen').onclick = genSheet;
  $('gpxIn').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const r = parseGpx(await f.text(), f.name); r.area = set.area; saveRoutes([r, ...rs]); routePreview = r; if (r.gpx.inArea) fitPts(r.gpx.pts); renderRoutes(); toast(`${r.name}: ${km(r.len)} km`); } catch (err) { toast(err.message, 3500); } };
  P.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const r = rs.find(x => x.id === (b.dataset.go || b.dataset.show || b.dataset.del || b.dataset.plan)); if (!r) return;
    if (b.dataset.go) startRide({ workout: null, route: r });
    else if (b.dataset.show) { routePreview = r; if (r.type === 'gpx') fitPts(r.gpx.pts); else { const pts = r.legs.flatMap(l => G.edges[l.e].pts); fitPts(pts.map(p => ({ x: p[0], y: p[1] }))); } }
    else if (b.dataset.plan) planPicker(null, { type: 'r', id: r.id });
    else if (b.dataset.del) { saveRoutes(rs.filter(x => x.id !== r.id)); if (routePreview?.id === r.id) routePreview = null; renderRoutes(); }
  };
}
function fitPts(pts) { const xs = pts.map(p => p.x), ys = pts.map(p => p.y); routeMap.fitBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); }
function genSheet() {
  sheet(`<h2>Keşif rotası</h2><p class="mute">Başlangıç noktandan çıkıp mümkün olduğunca gezmediğin sokaklardan geçen bir tur oluşturur.</p>
    <label class="field">Hedef mesafe (km)<input type="number" id="gKm" value="15" min="2" max="80"></label>
    <button class="btn pri wide" id="gGo" style="margin-top:14px">Oluştur</button>`, b => {
    b.querySelector('#gGo').onclick = () => {
      const target = (+b.querySelector('#gKm').value || 15) * 1000; const st = startPoint(); const n0 = G.edges[st.edge].a;
      const legs = explore(n0, target); const s = routeStats(legs);
      const r = { id: 'rt' + Date.now(), name: `Keşif ${km(s.len)} km`, type: 'graph', legs, len: s.len, climb: s.climb, prof: s.prof.filter((_, i) => i % 3 === 0) };
      r.area = set.area; saveRoutes([r, ...areaRoutes()]); routePreview = r; closeSheet(); renderRoutes(); fitPts(legs.flatMap(l => G.edges[l.e].pts).map(p => ({ x: p[0], y: p[1] }))); toast(`%${Math.round(s.fresh / s.len * 100)} yeni sokak`);
    };
  });
}
function explore(n0, target) {
  const legs = [], used = new Map(); let n = n0, len = 0, prevE = -1, guard = 0;
  while (len < target * 0.6 && guard++ < 4000) {
    const opts = G.adj[n].filter(x => x !== prevE || G.adj[n].length === 1);
    let best = null, bs = -1e9;
    for (const ei of opts) { const e = G.edges[ei]; const s = (cov.ridden[ei] ? 0 : 3) - (used.get(ei) || 0) * 4 + Math.random() * 1.5 - (e.cls <= 1 ? 1 : 0); if (s > bs) { bs = s; best = ei; } }
    if (best == null) break; const e = G.edges[best]; legs.push({ e: best, dir: e.a === n ? 1 : -1 }); used.set(best, (used.get(best) || 0) + 1); len += e.len; n = G.other(e, n); prevE = best;
  }
  const back = G.route(n, n0, e => (used.has(e.i) ? 3 : 1) * (cov.ridden[e.i] ? 1.5 : 1) * e.len); if (back) legs.push(...back);
  return legs;
}
function parseGpx(text, fname) {
  const x = new DOMParser().parseFromString(text, 'application/xml');
  let nodes = [...x.getElementsByTagName('trkpt')]; if (!nodes.length) nodes = [...x.getElementsByTagName('rtept')];
  if (nodes.length < 2) throw new Error('GPX içinde nokta bulunamadı');
  const raw = nodes.map(n => ({ lat: +n.getAttribute('lat'), lon: +n.getAttribute('lon'), ele: parseFloat(n.getElementsByTagName('ele')[0]?.textContent) }));
  const d = G.d; let proj = { lat0: d.lat0, lon0: d.lon0, kx: d.kx, ky: d.ky };
  const inside = raw.filter(p => { const X = (p.lon - d.lon0) * d.kx, Y = (d.lat0 - p.lat) * d.ky; return X > G.box[0] - 300 && X < G.box[2] + 300 && Y > G.box[1] - 300 && Y < G.box[3] + 300; }).length / raw.length;
  const inArea = inside > 0.6;
  if (!inArea) { const lat0 = raw[0].lat, lon0 = raw[0].lon; proj = { lat0, lon0, kx: 111320 * Math.cos(lat0 * Math.PI / 180), ky: 110540 }; }
  let pts = raw.map(p => ({ x: (p.lon - proj.lon0) * proj.kx, y: (proj.lat0 - p.lat) * proj.ky, z: p.ele }));
  pts = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.5);
  if (pts.some(p => isNaN(p.z))) pts.forEach(p => { if (isNaN(p.z)) { if (inArea) { const n = G.nearestEdge(p.x, p.y, 100); p.z = n ? G.at(n.edge, 1, n.s).z : 0; } else p.z = 0; } });
  const zs = pts.map(p => p.z); pts.forEach((p, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 3); k <= Math.min(pts.length - 1, i + 3); k++) { s += zs[k]; c++; } p.z = s / c; });
  let c = 0, climb = 0; pts.forEach((p, i) => { if (i) { c += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y); if (p.z > pts[i - 1].z) climb += p.z - pts[i - 1].z; } p.c = c; });
  const name = x.getElementsByTagName('name')[0]?.textContent?.trim() || fname.replace(/\.gpx$/i, '');
  const step = Math.max(1, Math.floor(pts.length / 120));
  return { id: 'rt' + Date.now(), name, type: 'gpx', len: c, climb, prof: pts.filter((_, i) => i % step === 0).map(p => [p.c, p.z]), gpx: { pts: pts.map(p => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), c: +p.c.toFixed(1) })), inArea, ...proj } };
}

// ---------- profile
function renderProfile() {
  const hist = load('history', []); const sup = bleSupport();
  const tot = hist.reduce((a, h) => ({ d: a.d + h.dist, t: a.t + h.t, tss: a.tss + h.TSS }), { d: 0, t: 0, tss: 0 });
  const f = (k, l, u, step = 1) => `<label class="field">${l}<input type="number" data-k="${k}" value="${set[k]}" step="${step}" inputmode="decimal">${u ? `<small>${u}</small>` : ''}</label>`;
  $('v-profil').innerHTML = `<div><h2>Profil</h2>
    <div class="kpis" style="max-width:560px"><div class="kpi"><b>${hist.length}</b><span>sürüş</span></div><div class="kpi"><b>${km(tot.d)}</b><span>km toplam</span></div><div class="kpi"><b>${fmtDur(tot.t)}</b><span>süre</span></div></div>
    <div class="sec"><h3>Sporcu</h3></div>
    <div class="grid2">${f('weight', 'Kilo (kg)')}${f('bikeWeight', 'Bisiklet (kg)')}${f('ftp', 'FTP (W)')}${f('maxHr', 'Maks nabız')}${f('restHr', 'Dinlenik nabız')}${f('difficulty', 'Trainer zorluğu (%)', 'Eğimin ne kadarı hissedilsin (Zwift varsayılanı %50)', 5)}${f('runThreshold', 'Eşik koşu hızı (km/s)', '', 0.5)}</div>
    <label class="row" style="margin:14px 0;font-size:14px"><input type="checkbox" id="pAuto" ${set.autoExplore ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--lime)"> Kavşakta seçim yapmazsam gezmediğim sokağa dön</label>
    <div class="sec"><h3>Bağlantı</h3></div>
    <p class="note">${sup.ok ? '<b>Bluetooth hazır.</b> Üstteki Trainer ve Nabız düğmelerinden bağlan.' : `<b>Bluetooth kullanılamıyor.</b> ${esc(sup.why)}`}</p>
    <div class="sec"><h3>Son sürüşler</h3></div>
    <div class="hist">${hist.length ? hist.slice(0, 30).map(h => `<div class="h"><span><b>${esc(SPORTS[h.sport || 'bike'])}${h.workout || h.route ? ' · ' + esc(h.workout || h.route) : ''}</b><br><span class="mute">${new Date(h.at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} · ${fmtDur(h.t)} · ${h.sport && h.sport !== 'bike' ? pace(h.avgV) + ' /km' : Math.round(h.avgP) + ' W ort · ' + Math.round(h.TSS) + ' TSS'}</span></span><span class="num" style="text-align:right;font-size:18px">${km(h.dist)} km<br><small style="color:var(--lime)">+${km(h.newLen)} yeni</small></span></div>`).join('') : '<p class="mute">Henüz sürüş yok.</p>'}</div>
    <div class="sec"><h3>Veri</h3></div>
    <div class="row"><button class="btn" id="pReset">${esc(G.d.name)} ilerlememi sıfırla</button><button class="btn" id="pDemo">Örnek ilerleme yükle</button></div></div>`;
  $('v-profil').querySelectorAll('input[data-k]').forEach(i => i.onchange = e => { set[e.target.dataset.k] = +e.target.value || DEF[e.target.dataset.k]; persist(); });
  $('pAuto').onchange = e => { set.autoExplore = e.target.checked; persist(); };
  $('pReset').onclick = () => { sheet('<h2>Sıfırlansın mı?</h2><p class="mute">Gezilen sokaklar ve ele geçirilen adalar silinir. Sürüş geçmişin kalır.</p><div class="row"><button class="btn pink" id="yes">Sıfırla</button><button class="btn" id="no">Vazgeç</button></div>', b => { b.querySelector('#yes').onclick = () => { cov.reset(); home.rebuildCoverage(); routeMap.rebuildCoverage(); closeSheet(); toast('Sıfırlandı'); }; b.querySelector('#no').onclick = closeSheet; }); };
  $('pDemo').onclick = () => { demoProgress(); home.rebuildCoverage(); routeMap.rebuildCoverage(); toast('Örnek ilerleme eklendi'); };
}
function demoProgress() {    // simulate a few rides around Moda so the map isn't empty on first look
  const mx = set.area === 'kadikoy' ? (29.026 - G.d.lon0) * G.d.kx : 0, my = set.area === 'kadikoy' ? (G.d.lat0 - 40.984) * G.d.ky : 0;
  G.edges.forEach(e => { const p = e.pts[0]; if (Math.hypot(p[0] - mx, p[1] - my) < 650) cov.markEdge(e.i); });
  cov.save();
}

pills();
boot().catch(e => { console.error(e); $('homePanel').innerHTML = `<p>Harita yüklenemedi: ${esc(e.message)}</p>`; });
