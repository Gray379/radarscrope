export const DAY = 86400000;
export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);

export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/[,_\s$%]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function pos(v) {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
}

export function toMs(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^\d+(\.\d+)?$/.test(s)) return toMs(Number(s));
    const norm = s.includes('T') ? s : s.includes('-') ? s + 'T00:00:00Z' : s.replace(' ', 'T') + 'Z';
    const t = Date.parse(s.includes('T') || s.endsWith('Z') ? s : norm);
    if (Number.isFinite(t)) return t;
    const t2 = Date.parse(s.replace(' ', 'T'));
    return Number.isFinite(t2) ? t2 : null;
  }
  const n = num(v);
  if (n === null) return null;
  if (n > 1e11) return n;
  if (n > 1e8) return n * 1000;
  return null;
}

export function ageDays(ms, now = Date.now()) {
  return ms ? (now - ms) / DAY : null;
}

export function mean(list) {
  const xs = list.filter(v => typeof v === 'number' && Number.isFinite(v));
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function groupBy(list, fn) {
  const map = new Map();
  for (const item of list) {
    const k = fn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

export function uniq(list) { return [...new Set(list)]; }

export function fmtMoney(v, digits = 2) {
  if (v === null || v === undefined) return '—';
  if (v === 0) return '免费';
  if (v < 0.01) return '$' + v.toPrecision(2);
  if (v < 1) return '$' + v.toFixed(digits);
  return '$' + v.toFixed(v < 10 ? digits : 1);
}

export function fmtTokens(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(n % 1e3 === 0 ? 0 : 0) + 'K';
  return String(n);
}

export function fmtInt(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e4) return (n / 1e4).toFixed(1) + '万';
  return String(Math.round(n));
}

export function fmtDate(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const p = (x) => String(x).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

export function fmtAgo(ms, now = Date.now()) {
  if (!ms) return '—';
  const diff = now - ms;
  if (diff < 0) return '即将';
  const d = Math.floor(diff / DAY);
  if (d >= 365) return Math.floor(d / 365) + ' 年前';
  if (d >= 30) return Math.floor(d / 30) + ' 个月前';
  if (d >= 1) return d + ' 天前';
  const h = Math.floor(diff / 3600000);
  if (h >= 1) return h + ' 小时前';
  const m = Math.floor(diff / 60000);
  return m >= 1 ? m + ' 分钟前' : '刚刚';
}

export function truncate(s, n = 220) {
  const str = String(s ?? '');
  return str.length > n ? str.slice(0, n - 1) + '…' : str;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function csvCell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toCsv(rows) {
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n') {
      row.push(field); field = ''; rows.push(row); row = [];
    } else if (c === '\r') {
      if (src[i + 1] === '\n') i++;
      row.push(field); field = ''; rows.push(row); row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function csvObjects(text) {
  const rows = parseCsv(text).filter(r => r.some(c => c !== ''));
  if (!rows.length) return [];
  const header = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => {
    const o = {};
    header.forEach((h, i) => { o[h] = r[i] === undefined ? '' : r[i]; });
    return o;
  });
}

export function download(filename, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
