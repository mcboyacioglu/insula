// Structured workouts: blocks, library, Zwift .zwo import/export, zone colours.
// A block: {t:'steady',d,p} | {t:'ramp',d,p0,p1} | {t:'int',n,on,off,pOn,pOff} | {t:'free',d}   (p = fraction of FTP, d = seconds)
export const ZONES = [
  { n: 'Z1 Aktif dinlenme', max: 0.60, c: '#8a93a6' },
  { n: 'Z2 Dayanıklılık', max: 0.76, c: '#3d8bff' },
  { n: 'Z3 Tempo', max: 0.90, c: '#2fd07a' },
  { n: 'Z4 Eşik', max: 1.05, c: '#ffd23f' },
  { n: 'Z5 VO2max', max: 1.19, c: '#ff8a2a' },
  { n: 'Z6 Anaerobik', max: 9, c: '#ff3d5a' },
];
export const zoneOf = f => ZONES.findIndex(z => f < z.max);
export const zoneColor = f => ZONES[Math.max(0, zoneOf(f))].c;
export const HRZ = [0.6, 0.7, 0.8, 0.9, 1.01];   // fraction of max HR
export const hrZone = (hr, max) => hr ? HRZ.findIndex(z => hr / max < z) + 1 : 0;

const W = (name, cat, desc, blocks) => ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, cat, desc, blocks, builtin: true });
const wu = (d = 600) => ({ t: 'ramp', d, p0: 0.45, p1: 0.72 }), cd = (d = 420) => ({ t: 'ramp', d, p0: 0.65, p1: 0.4 });
export const LIBRARY = [
  W('Mahalle Turu', 'Dayanıklılık', 'Z2’de sakin bir sürüş. Yeni sokak toplamak için ideal.', [wu(300), { t: 'steady', d: 2700, p: 0.68 }, cd(300)]),
  W('Tempo 3x10', 'Tempo', 'Üç uzun tempo bloğu, aralarda kısa dinlenme.', [wu(), { t: 'int', n: 3, on: 600, off: 180, pOn: 0.85, pOff: 0.55 }, cd()]),
  W('Sweet Spot 2x20', 'Sweet spot', 'FTP’nin %88-94’ü: en verimli antrenman alanı.', [wu(), { t: 'int', n: 2, on: 1200, off: 300, pOn: 0.9, pOff: 0.55 }, cd()]),
  W('Eşik 4x8', 'Eşik', 'FTP’de dört blok. Eşiğini yukarı iter.', [wu(), { t: 'int', n: 4, on: 480, off: 180, pOn: 1.0, pOff: 0.5 }, cd()]),
  W('Over-Under 3x9', 'Eşik', 'Her blokta %95 ve %105 arasında gidip gelirsin.', [wu(), ...rep(3, [...rep(3, [{ t: 'steady', d: 120, p: 0.95 }, { t: 'steady', d: 60, p: 1.05 }]), { t: 'steady', d: 240, p: 0.5 }]), cd()]),
  W('VO2max 5x3', 'VO2max', 'Kısa ve sert: 3 dakika %118, 3 dakika dinlenme.', [wu(), { t: 'int', n: 5, on: 180, off: 180, pOn: 1.18, pOff: 0.5 }, cd()]),
  W('40/20 Tabata+', 'Anaerobik', 'İki set 8x(40 sn %130 / 20 sn %50).', [wu(), { t: 'int', n: 8, on: 40, off: 20, pOn: 1.3, pOff: 0.5 }, { t: 'steady', d: 300, p: 0.5 }, { t: 'int', n: 8, on: 40, off: 20, pOn: 1.3, pOff: 0.5 }, cd()]),
  W('Piramit', 'VO2max', '1-2-3-4-3-2-1 dakikalık, giderek sertleşen basamaklar.', [wu(), ...[1, 2, 3, 4, 3, 2, 1].flatMap(m => [{ t: 'steady', d: m * 60, p: 1.1 }, { t: 'steady', d: m * 45, p: 0.5 }]), cd()]),
  W('Ramp FTP Testi', 'Test', 'Her dakika %6 artan rampa. Bırakana kadar sür; FTP = en iyi 1 dk × 0.75.', [{ t: 'steady', d: 300, p: 0.5 }, ...Array.from({ length: 25 }, (_, i) => ({ t: 'steady', d: 60, p: 0.6 + i * 0.06 })), cd(300)]),
  W('Dinlenme Sürüşü', 'Toparlanma', '30 dakika Z1. Bacaklar açılsın.', [{ t: 'steady', d: 1800, p: 0.5 }]),
];
function rep(n, arr) { return Array.from({ length: n }, () => arr).flat(); }

// Expand blocks into flat steps: {d, p0, p1, free, label}
export function steps(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.t === 'steady') out.push({ d: b.d, p0: b.p, p1: b.p });
    else if (b.t === 'ramp') out.push({ d: b.d, p0: b.p0, p1: b.p1 });
    else if (b.t === 'free') out.push({ d: b.d, p0: 0.6, p1: 0.6, free: true });
    else if (b.t === 'int') for (let i = 0; i < b.n; i++) { out.push({ d: b.on, p0: b.pOn, p1: b.pOn, label: `${i + 1}/${b.n}` }); out.push({ d: b.off, p0: b.pOff, p1: b.pOff }); }
  }
  let t = 0; out.forEach(s => { s.t0 = t; t += s.d; });
  return out;
}
export const duration = blocks => steps(blocks).reduce((s, x) => s + x.d, 0);
export function stress(blocks) {   // estimated TSS & IF from the plan
  const st = steps(blocks); let s4 = 0, T = 0;
  for (const s of st) { const n = Math.max(1, Math.round(s.d / 5)); for (let i = 0; i < n; i++) { const p = s.p0 + (s.p1 - s.p0) * (i + 0.5) / n; s4 += p ** 4 * (s.d / n); } T += s.d; }
  const IF = T ? (s4 / T) ** 0.25 : 0; return { IF, tss: T / 3600 * IF * IF * 100, T };
}
export function targetAt(st, t) {
  for (const s of st) if (t < s.t0 + s.d) { const f = (t - s.t0) / s.d; return { step: s, p: s.p0 + (s.p1 - s.p0) * f, left: s.t0 + s.d - t }; }
  return null;
}

// Zwift .zwo import
export function parseZwo(text) {
  const x = new DOMParser().parseFromString(text, 'application/xml');
  if (x.querySelector('parsererror')) throw new Error('ZWO okunamadı');
  const num = (el, a, d = 0) => parseFloat(el.getAttribute(a) ?? el.getAttribute(a.toLowerCase()) ?? d);
  const blocks = [];
  const w = x.querySelector('workout'); if (!w) throw new Error('ZWO içinde <workout> yok');
  for (const el of w.children) {
    const tag = el.tagName.toLowerCase(), d = num(el, 'Duration');
    if (tag === 'steadystate') blocks.push({ t: 'steady', d, p: num(el, 'Power', num(el, 'PowerLow', 0.6)) });
    else if (tag === 'warmup' || tag === 'cooldown' || tag === 'ramp') blocks.push({ t: 'ramp', d, p0: num(el, 'PowerLow'), p1: num(el, 'PowerHigh') });
    else if (tag === 'intervalst') blocks.push({ t: 'int', n: num(el, 'Repeat', 1), on: num(el, 'OnDuration'), off: num(el, 'OffDuration'), pOn: num(el, 'OnPower'), pOff: num(el, 'OffPower') });
    else if (tag === 'freeride' || tag === 'maxeffort') blocks.push({ t: 'free', d });
  }
  const name = x.querySelector('name')?.textContent?.trim() || 'İçe aktarılan antrenman';
  return { id: 'zwo-' + Date.now(), name, cat: 'İçe aktarıldı', desc: x.querySelector('description')?.textContent?.trim() || '', blocks };
}
export function toZwo(w) {
  const esc = s => String(s).replace(/[<&>"]/g, c => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[c]));
  const lines = w.blocks.map(b => b.t === 'steady' ? `<SteadyState Duration="${b.d}" Power="${b.p}"/>`
    : b.t === 'ramp' ? `<Ramp Duration="${b.d}" PowerLow="${b.p0}" PowerHigh="${b.p1}"/>`
    : b.t === 'int' ? `<IntervalsT Repeat="${b.n}" OnDuration="${b.on}" OffDuration="${b.off}" OnPower="${b.pOn}" OffPower="${b.pOff}"/>`
    : `<FreeRide Duration="${b.d}"/>`);
  return `<workout_file>\n<author>Insula</author>\n<name>${esc(w.name)}</name>\n<description>${esc(w.desc || '')}</description>\n<sportType>bike</sportType>\n<workout>\n${lines.join('\n')}\n</workout>\n</workout_file>`;
}

// Profile drawn as SVG bars (used in lists, builder and ride strip)
export function profileSvg(blocks, w = 300, h = 60, ftpMax = 1.5) {
  const st = steps(blocks); const T = st.reduce((s, x) => s + x.d, 0) || 1;
  const y = p => h - Math.min(1, p / ftpMax) * h;
  const parts = st.map(s => {
    const x0 = s.t0 / T * w, x1 = (s.t0 + s.d) / T * w;
    const c = s.free ? '#59617a' : zoneColor((s.p0 + s.p1) / 2);
    return `<path d="M${x0.toFixed(1)} ${h}L${x0.toFixed(1)} ${y(s.p0).toFixed(1)}L${x1.toFixed(1)} ${y(s.p1).toFixed(1)}L${x1.toFixed(1)} ${h}Z" fill="${c}"/>`;
  });
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="prof">${parts.join('')}</svg>`;
}
export const fmtDur = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
