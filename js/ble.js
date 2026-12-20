// Bluetooth LE: FTMS smart trainers (Tacx, Wahoo, Elite, Saris...), Cycling Power meters, heart-rate straps.
const FTMS = 0x1826, CPS = 0x1818, HRS = 0x180d;
const IBD = 0x2ad2, TMD = 0x2acd, FTMS_CP = 0x2ad9, CPM = 0x2a63, HRM = 0x2a37, RSC = 0x1814, RSCM = 0x2a53;

export const bleSupport = () => {
  if (!('bluetooth' in navigator)) return { ok: false, why: 'Bu tarayıcıda Web Bluetooth yok. Android’de Chrome kullan; iPhone/iPad Safari desteklemiyor.' };
  if (window.top !== window.self) return { ok: false, why: 'Sayfa başka bir sayfanın içinde açıldı ve tarayıcı orada Bluetooth’a izin vermiyor. Uygulamayı kendi adresinde aç.' };
  if (!window.isSecureContext) return { ok: false, why: 'Bluetooth sadece https adreslerinde çalışır.' };
  return { ok: true };
};

class Queue {   // GATT allows one operation at a time
  constructor() { this.p = Promise.resolve(); }
  run(fn) { const r = this.p.then(fn, fn); this.p = r.catch(() => {}); return r; }
}

export class Trainer {
  constructor(onData, onState) { this.onData = onData; this.onState = onState; this.q = new Queue(); this.mode = null; this.lastCrank = null; }
  async connect() {
    const dev = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS] }, { services: [CPS] }, { services: [RSC] }],
      optionalServices: [FTMS, CPS, RSC, 0x180a, 0x180f],
    });
    this.dev = dev; dev.addEventListener('gattserverdisconnected', () => { this.onState('disconnected'); this.reconnect(); });
    await this.setup();
    return dev.name || 'Trainer';
  }
  async reconnect() {
    for (let i = 0; i < 5 && this.dev && !this.dev.gatt.connected; i++) {
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
      try { await this.setup(); return; } catch (e) {}
    }
  }
  async setup() {
    this.onState('connecting');
    const srv = await this.dev.gatt.connect();
    this.ftms = null; this.cp = null;
    try { this.ftms = await srv.getPrimaryService(FTMS); } catch (e) {}
    this.kind = 'bike';
    if (this.ftms) {
      let ibd; try { ibd = await this.ftms.getCharacteristic(TMD); this.kind = 'treadmill'; } catch (e) { ibd = await this.ftms.getCharacteristic(IBD); }
      ibd.addEventListener('characteristicvaluechanged', ev => this.onData(this.kind === 'treadmill' ? parseTreadmill(ev.target.value) : parseIndoorBike(ev.target.value)));
      await ibd.startNotifications();
      try {
        this.cp = await this.ftms.getCharacteristic(FTMS_CP);
        this.cp.addEventListener('characteristicvaluechanged', ev => { const v = ev.target.value; if (v.getUint8(0) === 0x80 && v.getUint8(2) !== 1) console.warn('FTMS op', v.getUint8(1), 'result', v.getUint8(2)); });
        await this.cp.startNotifications();
        await this.write([0x00]);          // request control
        await this.write([0x07]);          // start / resume
      } catch (e) { console.warn('no control point', e); this.cp = null; }
    } else if (await srv.getPrimaryService(RSC).then(() => true, () => false)) {
      this.kind = 'footpod';
      const s = await srv.getPrimaryService(RSC); const m = await s.getCharacteristic(RSCM);
      m.addEventListener('characteristicvaluechanged', ev => { const v = ev.target.value; this.onData({ speed: v.getUint16(1, true) / 256 * 3.6, cadence: v.getUint8(3) * (v.getUint8(3) < 120 ? 2 : 1) }); });
      await m.startNotifications();
    } else {
      const cps = await srv.getPrimaryService(CPS);
      const m = await cps.getCharacteristic(CPM);
      m.addEventListener('characteristicvaluechanged', ev => this.onData(this.parseCps(ev.target.value)));
      await m.startNotifications();
    }
    this.onState(this.cp ? 'controllable' : 'readonly');
    if (this.mode) this.mode.inc != null ? this.setIncline(this.mode.inc, true) : this.mode.erg ? this.setPower(this.mode.w, true) : this.setGrade(this.mode.g, true);
  }
  write(bytes) { return this.q.run(() => this.cp.writeValueWithResponse(new Uint8Array(bytes))); }
  async setPower(w, force) {
    w = Math.max(0, Math.round(w));
    if (!force && this.mode?.erg && this.mode.w === w) return; this.mode = { erg: true, w };
    if (!this.cp) return; try { await this.write([0x05, w & 255, (w >> 8) & 255]); } catch (e) { console.warn(e); }
  }
  async setGrade(g, force) {          // g in % (already scaled by trainer difficulty)
    const gi = Math.round(Math.max(-20, Math.min(20, g)) * 100);
    if (!force && this.mode && !this.mode.erg && Math.abs(this.mode.g - g) < 0.1) return; this.mode = { erg: false, g };
    if (!this.cp) return;
    const v = new DataView(new ArrayBuffer(7)); v.setUint8(0, 0x11); v.setInt16(1, 0, true); v.setInt16(3, gi, true); v.setUint8(5, 40); v.setUint8(6, 51);
    try { await this.q.run(() => this.cp.writeValueWithResponse(v.buffer)); } catch (e) { console.warn(e); }
  }
  async setIncline(pct, force) {      // treadmills: incline in %
    const g = Math.round(Math.max(0, Math.min(15, pct)) * 10) / 10;
    if (!force && this.mode && this.mode.inc === g) return; this.mode = { inc: g };
    if (!this.cp) return; const v = new DataView(new ArrayBuffer(3)); v.setUint8(0, 0x03); v.setInt16(1, Math.round(g * 10), true);
    try { await this.q.run(() => this.cp.writeValueWithResponse(v.buffer)); } catch (e) { console.warn(e); }
  }
  parseCps(v) {
    const f = v.getUint16(0, true); let o = 2; const out = { power: v.getInt16(o, true) }; o += 2;
    if (f & 1) o += 1; if (f & 4) o += 2; if (f & 16) o += 6;
    if (f & 32) {
      const revs = v.getUint16(o, true), t = v.getUint16(o + 2, true);
      if (this.lastCrank) { const dr = (revs - this.lastCrank.revs + 65536) % 65536, dt = ((t - this.lastCrank.t + 65536) % 65536) / 1024; if (dt > 0) this.cad = dr / dt * 60; else if (performance.now() - this.lastCrank.at > 2500) this.cad = 0; }
      if (!this.lastCrank || this.lastCrank.revs !== revs) this.lastCrank = { revs, t, at: performance.now() };
      out.cadence = this.cad;
    }
    return out;
  }
  disconnect() { this.mode = null; const d = this.dev; this.dev = null; try { d?.gatt.disconnect(); } catch (e) {} }
}

export function parseIndoorBike(v) {
  const f = v.getUint16(0, true); let o = 2; const out = {};
  if (!(f & 1)) { out.speed = v.getUint16(o, true) / 100; o += 2; }     // km/h
  if (f & 2) o += 2;
  if (f & 4) { out.cadence = v.getUint16(o, true) / 2; o += 2; }
  if (f & 8) o += 2;
  if (f & 16) o += 3;
  if (f & 32) o += 2;
  if (f & 64) { out.power = v.getInt16(o, true); o += 2; }
  if (f & 128) o += 2;
  if (f & 256) o += 5;
  if (f & 512) { out.hr = v.getUint8(o); o += 1; }
  return out;
}

export function parseTreadmill(v) {   // FTMS Treadmill Data
  const f = v.getUint16(0, true); let o = 2; const out = {};
  if (!(f & 1)) { out.speed = v.getUint16(o, true) / 100; o += 2; }   // km/h
  if (f & 2) o += 2;
  if (f & 4) o += 3;
  if (f & 8) { out.incline = v.getInt16(o, true) / 10; o += 4; }
  if (f & 16) o += 4;
  if (f & 32) o += 1;
  if (f & 64) o += 1;
  if (f & 128) o += 5;
  if (f & 256 && o < v.byteLength) out.hr = v.getUint8(o);
  return out;
}

export class HeartRate {
  constructor(onHr, onState) { this.onHr = onHr; this.onState = onState; }
  async connect() {
    const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [HRS] }] });
    this.dev = dev; dev.addEventListener('gattserverdisconnected', () => this.onState('disconnected'));
    const srv = await dev.gatt.connect(); const s = await srv.getPrimaryService(HRS); const c = await s.getCharacteristic(HRM);
    c.addEventListener('characteristicvaluechanged', ev => { const v = ev.target.value; const f = v.getUint8(0); this.onHr(f & 1 ? v.getUint16(1, true) : v.getUint8(1)); });
    await c.startNotifications(); this.onState('connected');
    return dev.name || 'Nabız';
  }
  disconnect() { try { this.dev?.gatt.disconnect(); } catch (e) {} this.dev = null; }
}
