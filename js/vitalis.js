// Vitalis bağlantısı: Vitalis hesabıyla giriş yapıp antrenörün planladığı bisiklet seanslarını
// Insula antrenmanlarına ve planına çeker. Supabase REST'e doğrudan gider (kütüphane yok).
// Vitalis'e hiçbir şey yazmaz. Saklanan tek şey oturumun yenileme anahtarı; şifre saklanmaz. Okuma Vitalis'in RLS kurallarıyla
// sınırlı: kullanıcı yalnız kendi seanslarını görür.
import { load, save } from './store.js';

const URL_ = 'https://cekqbvrxvatidsdkdjyz.supabase.co';
// Herkese açık (anon) istemci anahtarı: Vitalis uygulamasının kendisinde de bulunan anahtar.
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNla3FidnJ4dmF0aWRzZGtkanl6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4NTg5NjUsImV4cCI6MjA4OTQzNDk2NX0.sMBlSCcFZJ6dzhEa54_IUaSPvf8cAHNYdQRQvg7PRL8';
export const ID_PREFIX = 'vit-';

export const vitalisAccount = () => load('vitalis', null);   // { email, refresh, access, exp, lastSync, count }
export async function vitalisDisconnect() {
  save('vitalis', null);
  save('workouts', load('workouts', []).filter(w => !String(w.id).startsWith(ID_PREFIX)));
  save('plan', dropVitalis(load('plan', {})));
}

async function auth(grant, body) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || j.message || 'Vitalis girişi başarısız');
  const acc = { ...(vitalisAccount() || {}), email: j.user?.email, refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 - 60000 };
  save('vitalis', acc); return acc;
}
export async function vitalisLogin(email, password) {
  return auth('password', { email: email.trim(), password });
}

async function token() {
  const a = vitalisAccount(); if (!a) throw new Error('Vitalis bağlı değil');
  if (a.access && a.exp > Date.now()) return a.access;
  try { return (await auth('refresh_token', { refresh_token: a.refresh })).access; }
  catch (e) { save('vitalis', { ...a, access: null, refresh: null }); throw new Error('Vitalis oturumu düştü, yeniden giriş yap'); }
}
async function get(path) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { headers: { apikey: ANON, Authorization: `Bearer ${await token()}`, 'Accept-Profile': 'vitalis' } });
  if (!r.ok) throw new Error(`Vitalis okunamadı (${r.status})`);
  return r.json();
}

// ---- Vitalis seans adımları → Insula blokları
// Vitalis adımı: { kind: warmup|work|recovery|steady|cooldown|repeat, duration_s | distance_m, target: { type, low, high }, steps, count, note }
const HRZ_FTP = { 1: 0.5, 2: 0.65, 3: 0.82, 4: 0.95, 5: 1.08, 6: 1.2, 7: 1.4 };   // nabız bölgesi ≈ güç (Coggan)
const r2 = x => Math.round(x * 100) / 100;
function frac(tg, kind, ftp) {   // [düşük, yüksek] FTP oranı ya da null (serbest)
  const lo = Number(tg?.low), hi = Number(tg?.high ?? tg?.low);
  if (tg && Number.isFinite(lo) && Number.isFinite(hi)) {
    if (tg.type === '%FTP') return [lo / 100, hi / 100];
    if (tg.type === 'watts' && ftp) return [lo / ftp, hi / ftp];
    if (tg.type === 'hr_zone') return [HRZ_FTP[Math.round(lo)] ?? 0.6, HRZ_FTP[Math.round(hi)] ?? 0.6];
    if (tg.type === 'rpe') return [0.4 + lo * 0.08, 0.4 + hi * 0.08];
  }
  return { warmup: [0.45, 0.7], cooldown: [0.65, 0.45], recovery: [0.5, 0.5], steady: [0.65, 0.65] }[kind] || null;
}
function block(s, ftp) {
  const d = Number(s.duration_s) || (Number(s.distance_m) ? Math.round(Number(s.distance_m) / (30 / 3.6)) : 0);   // mesafe: ~30 km/s
  if (!d) return null;
  const f = frac(s.target, s.kind, ftp);
  if (!f) return { t: 'free', d };
  let [a, b] = f.map(r2);
  if (a === b) return { t: 'steady', d, p: a };
  if (s.kind === 'warmup') return { t: 'ramp', d, p0: Math.min(a, b), p1: Math.max(a, b) };
  if (s.kind === 'cooldown') return { t: 'ramp', d, p0: Math.max(a, b), p1: Math.min(a, b) };
  return { t: 'steady', d, p: r2((a + b) / 2) };   // aralık hedefi: ortası
}
export function toBlocks(stepsIn, ftp) {
  const out = [];
  for (const s of Array.isArray(stepsIn) ? stepsIn : []) {
    if (!s || typeof s !== 'object') continue;
    if (s.kind === 'repeat') {
      const n = Math.max(1, Math.round(Number(s.count) || 1)), inner = toBlocks(s.steps, ftp);
      if (inner.length === 2 && inner.every(x => x.t === 'steady')) out.push({ t: 'int', n, on: inner[0].d, off: inner[1].d, pOn: inner[0].p, pOff: inner[1].p });
      else for (let i = 0; i < n; i++) out.push(...structuredClone(inner));
      continue;
    }
    const b = block(s, ftp); if (b) out.push(b);
  }
  return out;
}
export function toWorkout(s, ftp) {
  let blocks = toBlocks(s.steps, ftp);
  if (!blocks.length && s.planned_duration_min) blocks = [{ t: 'steady', d: s.planned_duration_min * 60, p: 0.65 }];
  const hr = JSON.stringify(s.steps || []).includes('hr_zone');
  const desc = [s.purpose, hr ? 'Nabız bölgeleri yaklaşık FTP yüzdesine çevrildi.' : ''].filter(Boolean).join(' ');
  return { id: ID_PREFIX + s.id, name: s.title, cat: 'Vitalis · ' + new Date(s.date + 'T12:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' }), desc, blocks, date: s.date, vitalis: true };
}

function dropVitalis(plan) {
  for (const k of Object.keys(plan)) { plan[k] = plan[k].filter(it => !String(it.id).startsWith(ID_PREFIX)); if (!plan[k].length) delete plan[k]; }
  return plan;
}

// Bugünden itibaren planlı bisiklet seanslarını çeker; eski Vitalis kayıtlarının yerine yazar.
export async function vitalisSync(today, ftpNow) {
  const [sessions, ftpRows] = await Promise.all([
    get(`coach_sessions?select=id,date,order_in_day,title,purpose,planned_duration_min,steps,status&sport=eq.bike&date=gte.${today}&status=in.(planned,moved)&order=date,order_in_day`),
    get('athlete_thresholds?select=value,measured_at&metric=eq.ftp&order=measured_at.desc&limit=1').catch(() => []),
  ]);
  const ftp = Math.round(Number(ftpRows[0]?.value)) || null;
  const ws = sessions.map(s => toWorkout(s, ftp || ftpNow));
  save('workouts', [...ws, ...load('workouts', []).filter(w => !String(w.id).startsWith(ID_PREFIX))]);
  const plan = dropVitalis(load('plan', {}));
  for (const w of ws) (plan[w.date] ||= []).push({ type: 'w', id: w.id });
  save('plan', plan);
  save('vitalis', { ...vitalisAccount(), lastSync: Date.now(), count: ws.length });
  return { count: ws.length, ftp };
}
