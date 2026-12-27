import * as THREE from 'three';
import { Graph, Mover, wrap } from './graph.js';
import { World } from './world.js';
import { Rider } from './rider.js';
import { setAniso } from './textures.js';
import { loadAssets } from './assets.js';
import { Post } from './post.js';
import { CARS, carMaterials, TYPE } from './car.js';
import { PhotoRide } from './photo.js';

const $ = id => document.getElementById(id), fmt = (v, d = 0) => v.toFixed(d).replace('.', ','), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const nice = p => new Promise(r => setTimeout(() => r(p()), 0));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('insula3d.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('insula3d.' + k, JSON.stringify(v)); } catch { /* gizli sekme */ } } };
const bar = (f, t) => { $('load').firstElementChild.style.setProperty('--p', Math.round(f * 100) + '%'); $('load').lastElementChild.textContent = t; };
const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });
async function loadData(on) {
  const r = await fetch('data/zekeriyakoy.json'); if (!r.ok) throw new Error('harita verisi ' + r.status);
  const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; on(Math.min(1, n / 6.7e6)); }
  return JSON.parse(await new Blob(parts).text());
}

const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .25, 12000);
// kalite: telefonda hafif, bilgisayarda yüksek; başlangıç ekranından değiştirilir
const phone = matchMedia('(pointer: coarse)').matches, q0 = new URLSearchParams(location.search).get('q') || store.get('quality', null), lite = q0 ? q0 === 'lite' : phone; let ratio = Math.min(devicePixelRatio, phone ? 1.4 : 1.6); renderer.shadowMap.autoUpdate = false;
const post = new Post(renderer, scene, camera, !lite);
function size() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); post.size(innerWidth, innerHeight, ratio); if (W?.air) W.air.dust.material.uniforms.scale.value = innerHeight * ratio * .85; post.first = undefined; camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 72 : 60; camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (innerHeight < 520 ? .17 : camera.aspect < 1 ? .05 : .09), innerWidth, innerHeight); if (!$('map').hidden) drawMap(); }

let D, G, W, PR = null, me, rider, traffic = [], mode = 'intro', view = store.get('view', 0);
const S = { v: 0, dist: 0, climb: 0, t: 0, grade: 0, power: 150, shown: 0, cad: 0, brake: false, y: 0, lean: 0 };

// ------------------------------------------------------------------ sürüş
const MASS = 83, g0 = 9.81;
function physics(dt) {
  const P = S.brake || me.uturn ? 0 : S.power; S.shown += (P - S.shown) * Math.min(1, dt * 2.5);
  const f = me.p, e = 4, hd = [Math.sin(f.h), -Math.cos(f.h)], gr = (W.hz(f.x + hd[0] * e, f.z + hd[1] * e) - W.hz(f.x - hd[0] * e, f.z - hd[1] * e)) / (2 * e); S.grade += (clamp(gr, -.25, .25) - S.grade) * Math.min(1, dt * 3);
  const F = Math.min(S.shown * .97 / Math.max(S.v, 1.4), 260) - MASS * g0 * (S.grade + (S.v > .05 ? .0055 : 0)) - .5 * 1.2 * .33 * S.v * S.v - (S.brake ? 430 : 0);
  S.v = Math.max(0, S.v + F / MASS * dt);
  // köşede ve U dönüşte güvenli hız
  const a = me.smooth(5), b = me.smooth(9), c = me.smooth(13), k = Math.abs(wrap(Math.atan2(c[0] - b[0], -(c[1] - b[1])) - Math.atan2(b[0] - a[0], -(b[1] - a[1])))) / 4, lim = me.uturn ? 2.6 : Math.sqrt(3.6 / Math.max(k, .003)); if (S.v > lim) S.v = Math.max(lim, S.v - 4.5 * dt);
  const d = S.v * dt, y0 = S.y; if (me.uturn) me.stepTurn(dt); else me.advance(d);
  S.dist += d; if (S.v > .3) S.t += dt; const h0 = me.p.h; me.pose(); if (!me.uturn) me.p.h = wrap(h0 + clamp(wrap(me.p.h - h0), -3.2 * dt, 3.2 * dt)); S.y = W.hz(me.p.x, me.p.z) + .05; if (S.y > y0) S.climb += S.y - y0;
  const cad = S.shown > 15 && S.v > .4 ? clamp(58 + S.v * 3.4 + S.shown * .02 - S.grade * 90, 48, 104) : 0; S.cad += (cad - S.cad) * Math.min(1, dt * 3); return d;
}
// gerçek fotoğraf modu: 1. Cadde boyunca ileri
function photoStep(dt) {
  const s0 = PR.s, at = s => { const P = PR.d.p; let i = 0; while (i < P.length - 2 && P[i + 1][2] < s) i++; const t = clamp((s - P[i][2]) / (P[i + 1][2] - P[i][2]), 0, 1); return W.hz(P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t); }, gr = clamp((at(s0 + 18) - at(s0 - 18)) / 36, -.15, .15);
  const P = S.brake ? 0 : S.power; S.shown += (P - S.shown) * Math.min(1, dt * 2.5); S.grade += (gr - S.grade) * Math.min(1, dt); const F = Math.min(S.shown * .97 / Math.max(S.v, 1.4), 260) - MASS * g0 * (S.grade + (S.v > .05 ? .0055 : 0)) - .5 * 1.2 * .33 * S.v * S.v - (S.brake ? 430 : 0); S.v = Math.max(0, S.v + F / MASS * dt);
  let d = S.v * dt; if (!PR.ready || s0 >= PR.len - 1) { d = 0; if (s0 >= PR.len - 1) S.v = 0; } S.dist += d; S.climb += Math.max(0, S.grade) * d; if (S.v > .3) S.t += dt; const cad = S.shown > 15 && S.v > .4 ? clamp(58 + S.v * 3.4 + S.shown * .02 - S.grade * 90, 48, 104) : 0; S.cad += (cad - S.cad) * Math.min(1, dt * 3);
  rider.first(view === 1); rider.pedal(S.cad / 60 * 6.283 * dt); rider.roll_(d); const y = (PR.d.yaw[PR.i] || 0) / 180 * Math.PI / 12; S.lean += (clamp(y * S.v * .35, -.2, .2) - S.lean) * Math.min(1, dt * 2); const q = PR.place(s0 + d, camera, rider, view === 1, 0, S.lean); PR.pos = { x: q.x, z: q.z, h: q.h }; cam.h += wrap(q.h - cam.h) * Math.min(1, dt * 3); S.y = W.hz(q.x, q.z);
}
async function startPhoto(near) {
  $('street').textContent = TX.street = 'Fotoğraflar iniyor'; $('hud').hidden = false; $('start').classList.add('off'); try { PR ||= await PhotoRide.load(); } catch (e) { console.error(e); text('street', 'Fotoğraflar açılamadı'); return; }
  PR.scene.environment = scene.environment; PR.scene.environmentIntensity = .55; let s = 1240; if (near) { let b = 1e9; for (const p of PR.d.p) { const d = Math.hypot(p[0] - near.x, p[1] - near.z); if (d < b) { b = d; s = p[2]; } } }
  mode = 'photo'; document.body.classList.add('photo'); PR.i = 0; PR.s = s; Object.assign(S, { v: near ? S.v : 0, dist: near ? S.dist : 0, climb: near ? S.climb : 0, t: near ? S.t : 0, grade: 0, lean: 0 }); if (view === 2) view = 0; rider.fp = null; rider.group.rotation.order = 'YXZ'; PR.scene.add(rider.group); post.scene(PR.scene, 1); photoStep(.001); cam.h = PR.pos.h; setPower(S.power || 150); audio(); $('bReal').textContent = '3D görünüm'; $('bReal').hidden = false;
}
function leavePhoto() { if (mode !== 'photo') return; document.body.classList.remove('photo'); scene.add(rider.group); rider.fp = null; post.scene(scene); $('bReal').textContent = 'Gerçek görüntü'; mode = 'ride'; W.last = W.lastG = null; }
const nearPhoto = () => PATH && PATH.some(p => Math.abs(p[0] - me.p.x) < 26 && Math.abs(p[1] - me.p.z) < 26);
let PATH = null; fetch('photos/photos.json').then(r => r.json()).then(j => { PATH = j.p; }).catch(() => {});
function placeRider(dt, d) {
  const p = me.p, q = me.uturn ? p : (() => { const a = me.smooth(3), b = me.smooth(6); return { h: Math.atan2(b[0] - a[0], -(b[1] - a[1])) }; })(), turn = wrap(q.h - p.h);
  S.lean += (clamp(turn * S.v * .11, -.42, .42) - S.lean) * Math.min(1, dt * 5); const r = rider.group; r.position.set(p.x, S.y, p.z); r.rotation.set(Math.atan(S.grade), -p.h, -S.lean, 'YXZ'); rider.bar.rotation.y = 0; rider.head.rotation.y = -clamp(turn * .8, -.6, .6); rider.pedal(S.cad / 60 * 6.283 * dt); rider.roll_(d);
}
const cam = { h: 0, p: new THREE.Vector3(), l: new THREE.Vector3(), first: true };
function placeCamera(dt, t) {
  const p = me.p, y = S.y; if (cam.first) cam.h = p.h;
  if (view === 1) {
    rider.first(true); cam.h += wrap(p.h - cam.h) * Math.min(1, dt * 9); const s = Math.sin(cam.h), c = -Math.cos(cam.h), a = me.smooth(9), bob = Math.sin(rider.a * 2) * .008 * Math.min(1, S.v / 4);
    camera.position.set(p.x - s * .22, y + 1.56 + bob, p.z - c * .22); camera.up.set(0, 1, 0); const dir = Math.atan2(a[0] - p.x, -(a[1] - p.z)), h = cam.h + clamp(wrap(dir - cam.h), -.5, .5) * .6; camera.lookAt(camera.position.x + Math.sin(h) * 8, y + 1.56 + S.grade * 8 - 1.3, camera.position.z - Math.cos(h) * 8); camera.rotateZ(-S.lean * .45);
  } else {
    rider.first(false); const far = view === 2, back = far ? 15 : 4.9, up = far ? 8.5 : 2.25; cam.h += wrap(p.h - cam.h) * Math.min(1, dt * 3.2); const s = Math.sin(cam.h), c = -Math.cos(cam.h);
    const x = p.x - s * back - c * .25, z = p.z - c * back + s * .25, T = new THREE.Vector3(x, Math.max(y + up - S.grade * back * .7, W.hz(x, z) + 1.3), z), L = new THREE.Vector3(p.x + s * 7, y + (innerWidth > innerHeight ? .35 : .75) + S.grade * 7, p.z + c * 7);
    cam.p.lerp(T, cam.first ? 1 : Math.min(1, dt * 12)); cam.l.lerp(L, cam.first ? 1 : Math.min(1, dt * 9)); camera.position.copy(cam.p); camera.lookAt(cam.l);
  }
  cam.first = false;
}

// ------------------------------------------------------------------ trafik
function makeTraffic() {
  for (let i = 0; i < (lite ? 8 : 14); i++) { const o = new THREE.Group(), t = TYPE(i * 7 + 1), g = W.car[t].g, cm = carMaterials(t); cm.body.color.copy(CARS[(i * 3 + 1) % CARS.length]); for (const [q, r] of [[g.body, cm.body], [g.wheel, W.car[t].M.wheel]]) { const k = new THREE.Mesh(q, r); k.castShadow = k.receiveShadow = true; o.add(k); } o.rotation.order = 'YXZ'; scene.add(o); traffic.push({ o, v: 0, m: null }); }
}
function spawn(c, first) {
  for (let i = 0; i < 25; i++) { const E = G.edges[Math.random() * G.edges.length | 0]; if (E.cls > 4 || E.len < 20 || E.rb) continue; const q = G.at(E.i, 1, E.len / 2), d = Math.hypot(q[0] - me.p.x, q[1] - me.p.z); if (d < (first ? 60 : 130) || d > 330) continue; c.m = new Mover(G, E.i, Math.random() < .5 ? 1 : -1, E.len / 2, { random: true }); c.v = 7; c.top = E.cls <= 3 ? 11 : 7.5; return; }
}
function drive(dt, first) {
  for (const c of traffic) {
    if (!c.m || Math.hypot(c.m.p.x - me.p.x, c.m.p.z - me.p.z) > 380) { spawn(c, first); if (!c.m) { c.o.visible = false; continue; } }
    const p = c.m.p, fx = Math.sin(p.h), fz = -Math.cos(p.h), look = (q, h) => { const dx = q.x - p.x, dz = q.z - p.z, a = dx * fx + dz * fz, l = Math.abs(dx * fz - dz * fx); return { a, l, same: Math.cos(h - p.h) > .5 }; };
    let top = Math.min(c.m.cur.cls <= 3 ? 11.5 : 7.5, c.top + 3), side = 0;
    const r = look(me.p, me.p.h); if (r.a > -7 && r.a < 20 && r.l < 4.5 && mode === 'ride') { if (r.same) { if (S.v > 1 || r.a < 7) side = -2.5; if (r.a > 2 && r.a < 9 && c.m.shift > -1.4) top = Math.min(top, S.v * .8); } else side = .5; }
    for (const o of traffic) if (o !== c && o.m) { const q = look(o.m.p, o.m.p.h); if (q.a > 0 && q.a < 11 && q.l < 2.2) top = Math.min(top, q.same ? o.v * .7 : 3); }
    const a = c.m.smooth(6), b = c.m.smooth(12), k = Math.abs(wrap(Math.atan2(b[0] - a[0], -(b[1] - a[1])) - p.h)); top = Math.min(top, 11.5 - Math.min(8, k * 9));
    c.v += clamp(top - c.v, -6 * dt, 2.2 * dt); c.m.shift += (side - c.m.shift) * Math.min(1, dt * 1.4); if (c.m.uturn) c.m.stepTurn(dt); else c.m.advance(Math.max(0, c.v) * dt); c.m.pose();
    c.o.visible = true; c.o.position.set(c.m.p.x, W.hz(c.m.p.x, c.m.p.z) + .05, c.m.p.z); c.o.rotation.set(W.slope(c.m.p.x, c.m.p.z, Math.PI - c.m.p.h), Math.PI - c.m.p.h, 0, 'YXZ');
  }
}

// ------------------------------------------------------------------ ses: rüzgâr, lastik, kaset
let AC = null, snd = null, sound = store.get('sound', true);
function audio() {
  if (AC) return AC.resume(); try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const b = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), a = b.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
  const mk = (type, f, q) => { const s = AC.createBufferSource(); s.buffer = b; s.loop = true; const l = AC.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; const g = AC.createGain(); g.gain.value = 0; s.connect(l).connect(g).connect(AC.destination); s.start(); return { l, g }; };
  snd = { wind: mk('lowpass', 400, .4), tyre: mk('bandpass', 900, .8), next: 0 };
}
function hum() {
  if (!snd) return; const t = AC.currentTime, on = sound && mode !== 'intro' ? 1 : 0; snd.wind.g.gain.setTargetAtTime(on * Math.min(.22, S.v * S.v * .0009), t, .2); snd.wind.l.frequency.setTargetAtTime(250 + S.v * 45, t, .2); snd.tyre.g.gain.setTargetAtTime(on * Math.min(.03, S.v * .0028), t, .2);
  if (on && S.cad < 20 && S.v > 1.5) { snd.next = Math.max(snd.next, t); while (snd.next < t + .12) { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = 2600; g.gain.setValueAtTime(.012, snd.next); g.gain.exponentialRampToValueAtTime(.0001, snd.next + .012); o.connect(g).connect(AC.destination); o.start(snd.next); o.stop(snd.next + .015); snd.next += .36 / S.v; } }
}

// ------------------------------------------------------------------ gösterge
const TX = {}, text = (id, v) => { if (TX[id] !== v) { TX[id] = v; $(id).textContent = v; } };
const tb = Object.fromEntries([...document.querySelectorAll('#turns button')].map(b => [b.dataset.t, b]));
function hud() {
  if (mode === 'photo') { hudNumbers(); text('street', PR.s >= PR.len - 1 ? '1. Cadde sonu' : '1. Cadde · gerçek görüntü'); $('turns').classList.add('none'); return; }
  hudNumbers(); $('bReal').hidden = !nearPhoto();
  text('street', me.cur.name || (me.cur.cls > 4 ? 'Ara yol' : 'İsimsiz sokak'));
  const j = me.j, dj = me.toJunction(), show = j && dj < 170 && !me.uturn;
  for (const k of 'LSR') { const o = show && j.pick[k], b = tb[k], lab = o ? (o.name || (o.cls > 4 ? 'Ara yol' : 'İsimsiz sokak')) : { L: 'Sol', S: 'Düz', R: 'Sağ' }[k]; b.disabled = !o; if (k === 'L') $('turns').classList.toggle('none', !show); b.classList.toggle('on', !!o && j.sel === o); if (TX['t' + k] !== lab) { TX['t' + k] = lab; b.lastElementChild.textContent = lab; } }
}
function hudNumbers() {
  text('mV', String(Math.round(S.v * 3.6))); text('mP', String(Math.round(S.shown))); const g = S.grade * 100; text('mG', (g < -.05 ? '−' : '') + fmt(Math.abs(g), 1)); text('mC', String(Math.round(S.cad))); text('mD', fmt(S.dist / 1000, 2)); text('mU', String(Math.round(S.climb)));
  const t = S.t | 0, h = t / 3600 | 0; text('mT', (h ? h + ':' + String((t / 60 | 0) % 60).padStart(2, '0') : String(t / 60 | 0)) + ':' + String(t % 60).padStart(2, '0'));
}
const CW = [0, 5, 4.2, 3.6, 2.4, 1.3, 1];
function streets(c, k, pick) {
  c.lineCap = c.lineJoin = 'round';
  for (const pass of [0, 1]) for (const E of G.edges) { c.strokeStyle = pass ? (E.cls <= 3 ? '#ffd23f' : E.cls === 4 ? '#e8ecff' : '#7f8ab0') : '#0b0f1c'; c.lineWidth = (CW[E.cls] * 1.6 + (pass ? 0 : 3)) / k * Math.max(1, k * .45); c.beginPath(); E.p.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0], p[1])); c.stroke(); }
}
const mini = $('miniC').getContext('2d'); let base = null;
function baseMap() { const c = document.createElement('canvas'), K = 1.3, H = D.half; c.width = c.height = 2 * H * K; const g = c.getContext('2d'); g.scale(K, K); g.translate(H, H); g.fillStyle = '#26402f'; g.fillRect(-H, -H, 2 * H, 2 * H); g.fillStyle = '#1d3325'; for (const q of D.land) if (q[0] === 0) { g.beginPath(); for (let i = 1; i < q.length; i += 2) g.lineTo(q[i] / 100, q[i + 1] / 100); g.fill(); } g.fillStyle = '#4b5a63'; for (const b of D.bld) { g.beginPath(); for (let i = 0; i < b.p.length; i += 2) g.lineTo(b.p[i] / 100, b.p[i + 1] / 100); g.fill(); } streets(g, K); base = { c, K }; }
function drawMini() {
  const c = $('miniC'), w = c.clientWidth, r = Math.min(2, devicePixelRatio); if (!w) return; if (c.width !== w * r) c.width = c.height = w * r; const k = w / 300, H = D.half, g = mini; g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = '#1d3325'; g.fillRect(0, 0, w, w); g.translate(w / 2, w * .62); g.rotate(-cam.h); g.scale(k, k); g.translate(-me.p.x, -me.p.z); g.drawImage(base.c, -H, -H, 2 * H, 2 * H);
  g.strokeStyle = '#c6ff3d'; g.lineWidth = 7; g.lineJoin = 'round'; g.beginPath(); for (let d = 0; d <= 110; d += 6) { const p = me.raw(d); g[d ? 'lineTo' : 'moveTo'](p[0], p[1]); } g.stroke();
  g.fillStyle = '#ff2e88'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.translate(me.p.x, me.p.z); g.rotate(me.p.h); g.beginPath(); g.moveTo(0, -17); g.lineTo(11, 12); g.lineTo(0, 6); g.lineTo(-11, 12); g.closePath(); g.fill(); g.stroke();
}
// büyük harita
const mv = { x: 0, z: 0, k: .3, sel: null };
function openMap() { $('map').hidden = false; mv.k = Math.min(innerWidth, innerHeight) / (innerWidth < 700 ? 1300 : 2250); const p = me.p; mv.x = innerWidth < 700 ? p.x : 0; mv.z = innerWidth < 700 ? p.z : 0; mv.sel = null; $('mapGo').disabled = true; $('mapN').textContent = 'Bir sokağa dokun'; $('mapS').textContent = 'İki parmakla ya da tekerlekle yakınlaş'; drawMap(); }
function drawMap() {
  const c = $('mapC'), r = Math.min(2, devicePixelRatio), w = innerWidth, h = innerHeight; c.width = w * r; c.height = h * r; const g = c.getContext('2d'), H = D.half; g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = '#16261c'; g.fillRect(0, 0, w, h); g.translate(w / 2, h / 2); g.scale(mv.k, mv.k); g.translate(-mv.x, -mv.z); g.imageSmoothingQuality = 'high'; g.drawImage(base.c, -H, -H, 2 * H, 2 * H);
  if (mv.k > .55) { g.fillStyle = '#fff'; g.strokeStyle = '#0b0f1c'; g.lineWidth = 3.5 / mv.k; g.font = `600 ${12 / mv.k}px Inter,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; const seen = []; for (const E of [...G.edges].sort((a, b) => b.len - a.len)) { if (!E.name) continue; const m = G.at(E.i, 1, E.len / 2), tw = g.measureText(E.name).width; if (tw > E.len * 1.5 && mv.k < 1.6 || seen.some(s => Math.hypot(s[0] - m[0], s[1] - m[1]) < (s[2] === E.name ? 220 : tw * .6))) continue; seen.push([m[0], m[1], E.name]); let a = Math.atan2(m[3], m[2]); if (Math.abs(a) > 1.571) a += Math.PI; g.save(); g.translate(m[0], m[1]); g.rotate(a); g.strokeText(E.name, 0, 0); g.fillText(E.name, 0, 0); g.restore(); } }
  const dot = (x, z, f) => { g.fillStyle = f; g.strokeStyle = '#fff'; g.lineWidth = 3 / mv.k; g.beginPath(); g.arc(x, z, 9 / mv.k, 0, 6.3); g.fill(); g.stroke(); }; if (mode === 'ride') dot(me.p.x, me.p.z, '#ff2e88'); if (mv.sel) { const p = G.at(mv.sel.e, 1, mv.sel.s); dot(p[0], p[1], '#8fce00'); }
}
{ const c = $('mapC'), P = new Map(); let moved = 0, pinch = 0; const w2 = (x, y) => [mv.x + (x - innerWidth / 2) / mv.k, mv.z + (y - innerHeight / 2) / mv.k], zoom = (x, y, f) => { const a = w2(x, y); mv.k = clamp(mv.k * f, .2, 5); const b = w2(x, y); mv.x += a[0] - b[0]; mv.z += a[1] - b[1]; drawMap(); };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); if (!P.size) moved = 0; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); moved = 99; } };
  c.onpointermove = e => { const o = P.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY]; moved += Math.hypot(n[0] - o[0], n[1] - o[1]); P.set(e.pointerId, n); if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); pinch = d; } else if (moved > 8) { mv.x -= (n[0] - o[0]) / mv.k; mv.z -= (n[1] - o[1]) / mv.k; drawMap(); } };
  c.onpointerup = c.onpointercancel = e => { P.delete(e.pointerId); if (moved > 8 || P.size) return; const [x, z] = w2(e.clientX, e.clientY), n = G.nearest(x, z, 40 / mv.k); if (!n) return; mv.sel = n; const E = G.edges[n.e]; $('mapN').textContent = E.name || 'İsimsiz sokak'; $('mapS').textContent = `${Math.round(E.len)} m, ${Math.round(W.hz(...G.at(n.e, 1, n.s)))} m yükseklikte`; $('mapGo').disabled = false; drawMap(); };
  c.addEventListener('wheel', e => { e.preventDefault(); zoom(e.clientX, e.clientY, Math.exp(-e.deltaY * .0015)); }, { passive: false });
}

// ------------------------------------------------------------------ kumanda
function setPower(v) { S.power = clamp(Math.round(v / 5) * 5, 0, 400); $('pIn').value = S.power; $('pIn').style.setProperty('--p', S.power / 4 + '%'); $('powV').textContent = S.power + ' W'; }
function brake(on) { S.brake = on; $('bBrake').classList.toggle('on', on); }
function setView(v) { view = v % 3; store.set('view', view); cam.first = true; }
function startAt(e, s, dir = 1) { leavePhoto(); me.place(e, dir, s); Object.assign(S, { v: 0, dist: 0, climb: 0, t: 0, grade: 0, shown: 0, lean: 0 }); S.y = W.hz(me.p.x, me.p.z) + .05; cam.first = true; W.last = null; mode = 'ride'; $('hud').hidden = false; $('map').hidden = true; $('start').classList.add('off'); traffic.forEach(c => { c.m = null; }); drive(.01, true); setPower(S.power || 150); audio(); }
$('pIn').oninput = e => setPower(+e.target.value);
{ const b = $('bBrake'); b.onpointerdown = e => { b.setPointerCapture(e.pointerId); brake(true); }; b.onpointerup = b.onpointercancel = () => brake(false); b.oncontextmenu = e => e.preventDefault(); }
for (const k of 'LSR') tb[k].onclick = () => { me.choose(k); hud(); };
$('bCam').onclick = () => setView(view + 1); $('bTurn').onclick = () => me.turnBack(); $('bReal').onclick = () => { if (mode === 'photo') { const p = PR.pos, n = G.nearest(p.x, p.z, 60, E => E.name === '1. Cadde') || G.nearest(p.x, p.z, 80); if (!n) return; const keep = { v: S.v, dist: S.dist, climb: S.climb, t: S.t }, q = G.at(n.e, 1, n.s), dir = Math.sin(p.h) * q[2] - Math.cos(p.h) * q[3] >= 0 ? 1 : -1; startAt(n.e, dir > 0 ? n.s : G.edges[n.e].len - n.s, dir); Object.assign(S, keep); } else startPhoto(me.p); }; $('mini').onclick = openMap; $('mapX').onclick = () => { $('map').hidden = true; };
const showSnd = () => $('bSnd').setAttribute('aria-pressed', sound); $('bSnd').onclick = () => { sound = !sound; store.set('sound', sound); showSnd(); audio(); }; showSnd();
$('mapGo').onclick = () => { if (mv.sel) startAt(mv.sel.e, mv.sel.s); };
addEventListener('keydown', e => {
  if (mode === 'intro' || e.ctrlKey || e.metaKey || e.altKey) return; if (!$('map').hidden) { if (e.key === 'Escape') $('map').hidden = true; return; }
  const k = e.key.toLowerCase(); if (mode === 'photo' && 'aqduh'.includes(k) || mode === 'photo' && /arrow(left|right)/.test(k)) return; const f = { arrowleft: () => me.choose('L'), a: () => me.choose('L'), arrowright: () => me.choose('R'), d: () => me.choose('R'), arrowup: () => setPower(S.power + 10), w: () => setPower(S.power + 10), arrowdown: () => setPower(S.power - 10), s: () => setPower(S.power - 10), q: () => me.choose('S'), ' ': () => brake(true), c: () => e.repeat || setView(view + 1), u: () => me.turnBack(), m: () => e.repeat || $('bSnd').click(), h: openMap }[k]; if (f) { e.preventDefault(); f(); }
});
addEventListener('keyup', e => { if (e.key === ' ') brake(false); }); addEventListener('blur', () => brake(false)); addEventListener('resize', size); document.addEventListener('visibilitychange', () => { last = 0; if (AC) document.hidden ? AC.suspend() : AC.resume(); });

// ------------------------------------------------------------------ döngü
let last = 0, clock = 0, slow = 0, fast = 0, tick = 0;
export function step(dt) {
  clock += dt;
  if (mode === 'ride') { if ($('map').hidden) { const d = physics(dt); placeRider(dt, d); drive(dt); placeCamera(dt); W.update(me.p.x, S.y, me.p.z, clock); if (tick++ % 6 === 0) { hud(); drawMini(); post.eye = W.exposure(me.p.x, me.p.z); } } hum(); }
  else if (mode === 'photo') { if ($('map').hidden) { photoStep(dt); if (tick++ % 6 === 0) { hud(); drawMini(); } } hum(); }
  else { const a = clock * .035 + 2.2, p = me.p, y = S.y; camera.position.set(p.x + Math.cos(a) * 120, y + 52, p.z + Math.sin(a) * 120); camera.lookAt(p.x, y + 8, p.z); W.update(p.x, y, p.z, clock); }
}
let frame = 0;
export const render = dt => { if (frame++ % 2 === 0 || !lite) renderer.shadowMap.needsUpdate = true; post.render(dt); };
function loop(t) {
  requestAnimationFrame(loop); const raw = last ? (t - last) / 1000 : .016; last = t; step(Math.min(.06, raw)); if ($('map').hidden) render(raw);
  if (raw < .5) { slow = raw > .03 ? slow + 1 : Math.max(0, slow - 2); fast = raw < .0175 ? fast + 1 : 0; if (slow > 45 && ratio > .6) { ratio = Math.max(.6, ratio - .2); slow = 0; size(); } }   // telefon zorlanırsa çözünürlüğü düşür
}

(async () => {
  try {
    let fa = 0, fm = 0; const show = () => bar(.62 * (fa * .55 + fm * .45), 'Harita ve malzemeler iniyor'), md = loadData(f => { fm = f; show(); }), ma = loadAssets(Math.min(8, renderer.capabilities.getMaxAnisotropy()), f => { fa = f; show(); });
    const [d, T, ground, far, light] = await Promise.all([md, ma, image('data/ground.jpg'), image('data/far.jpg'), image('data/light.jpg'), document.fonts?.load('700 40px Inter').catch(() => {})]); D = d; G = new Graph(d); W = new World(d, { ground, far, light }, T, renderer, scene, lite); size();
    const st = W.steps(); for (let i = 0; i < st.length; i++) { bar(.62 + .36 * i / st.length, st[i][0] + ' kuruluyor'); const t0 = performance.now(); await nice(st[i][1]); (window.__t ||= []).push(st[i][0] + ' ' + (performance.now() - t0 | 0)); }
    const at = (name, x, z) => { const n = G.nearest(x, z, 900, E => E.name === name); return n && { ...n, name }; }, ll = (lo, la) => [(lo - d.lon0) * d.kx, (d.lat0 - la) * d.ky];
    const spots = [['Alaca Menekşe Sokağı', at('Alaca Menekşe Sokağı', ...ll(29.01328, 41.19839)), -1], ['Çarşı, 1. Cadde', at('1. Cadde', ...ll(29.0235, 41.2062))], ['Hercai Menekşe Sokağı', at('Hercai Menekşe Sokağı', ...ll(29.0213, 41.2097))], ['4. Cadde', at('4. Cadde', ...ll(29.0207, 41.2078))], ['Zekeriyaköy Caddesi', at('Zekeriyaköy Caddesi', ...ll(29.0287, 41.1968))]].filter(s => s[1]);
    for (const p of spots) if (p[2] < 0) p[1].s = G.edges[p[1].e].len - p[1].s;      // Mover ilerlemeyi gidiş yönünde ölçer
    const s0 = spots[0][1]; me = new Mover(G, s0.e, spots[0][2] || 1, s0.s); S.y = W.hz(me.p.x, me.p.z); rider = new Rider(T.rider); scene.add(rider.group); rider.group.position.set(me.p.x, S.y, me.p.z); makeTraffic(); baseMap();
    spots.forEach(([n, s, dir], i) => { const b = document.createElement('button'); b.textContent = n; if (!i) b.className = 'go'; b.onclick = () => startAt(s.e, s.s, dir); $('spots').append(b); }); { const b = document.createElement('button'); b.textContent = '1. Cadde, gerçek görüntü'; b.onclick = () => startPhoto(); $('spots').append(b); } const b = document.createElement('button'); b.textContent = 'Haritadan seç'; b.onclick = openMap; $('spots').append(b); { const q = $('qual'); q.textContent = lite ? 'Görüntü: hafif. Yüksek kaliteye geç' : 'Görüntü: yüksek kalite. Hafife geç'; q.hidden = false; q.onclick = () => { store.set('quality', lite ? 'high' : 'lite'); location.reload(); }; } $('load').hidden = true; $('spots').hidden = false;
    window.insula = { startPhoto, get PR() { return PR; }, get mode() { return mode; }, G, W, get me() { return me; }, S, step, render, startAt, setView, setPower, camera, renderer, scene, traffic, post };
    if (!window.__still) requestAnimationFrame(loop);
  } catch (e) { console.error(e); bar(0, 'Açılamadı: ' + e.message + '. Sayfayı yenile.'); }
})();
