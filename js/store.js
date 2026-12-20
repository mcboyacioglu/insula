// Tiny localStorage wrapper (falls back to memory when storage is blocked)
const mem = {};
export const load = (k, d) => { try { const v = localStorage.getItem('insula.' + k); return v == null ? (k in mem ? mem[k] : d) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : d; } };
export const save = (k, v) => { mem[k] = v; try { localStorage.setItem('insula.' + k, JSON.stringify(v)); } catch (e) {} };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n, d = 0) => Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const km = m => fmt(m / 1000, m < 10000 ? 2 : 1);
export const m2 = a => a >= 1e6 ? fmt(a / 1e6, 2) + ' km²' : fmt(a) + ' m²';
export const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function download(name, text, type = 'application/octet-stream') {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return true; } catch (e) { return false; }
}
