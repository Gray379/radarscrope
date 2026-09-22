// 发布日历：把模型按周/月分桶，看"谁在什么时候发了什么"。
const DAY = 86400000;

export function startOfWeek(ms, weekStartsOn = 1) {
  const d = new Date(ms);
  const base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const diff = (d.getUTCDay() - weekStartsOn + 7) % 7;
  return base - diff * DAY;
}

export function startOfMonth(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

export function periodStart(ms, unit) {
  return unit === 'month' ? startOfMonth(ms) : startOfWeek(ms);
}

export function isoWeek(ms) {
  // ISO 8601：第 1 周是含 1 月 4 日的那一周（周一起算）
  const monday = startOfWeek(ms);
  const year = new Date(monday + 3 * DAY).getUTCFullYear();
  const week1Monday = startOfWeek(Date.UTC(year, 0, 4));
  const week = 1 + Math.round((monday - week1Monday) / (7 * DAY));
  return { year, week: Math.max(1, week) };
}

export function periodKey(ms, unit) {
  if (unit === 'month') {
    const d = new Date(ms);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }
  const { year, week } = isoWeek(ms);
  return year + '-W' + String(week).padStart(2, '0');
}

function md(ms) {
  const d = new Date(ms);
  return (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日';
}

export function periodLabel(startMs, unit, endMs) {
  if (unit === 'month') {
    const d = new Date(startMs);
    return d.getUTCFullYear() + '年' + (d.getUTCMonth() + 1) + '月';
  }
  const end = (endMs === undefined ? startMs + 6 * DAY : endMs);
  const y1 = new Date(startMs).getUTCFullYear();
  const y2 = new Date(end).getUTCFullYear();
  return md(startMs) + ' – ' + (y1 === y2 ? md(end) : y2 + '年' + md(end));
}

export function groupByPeriod(models, opts = {}) {
  const unit = opts.unit === 'month' ? 'month' : 'week';
  const span = Math.max(1, Number(opts.span) || 12);
  const now = opts.now || Date.now();
  const buckets = new Map();
  for (const m of models || []) {
    const at = (m && (m.releasedAt || m.firstSeen)) || null;
    if (!at) continue;
    const start = periodStart(at, unit);
    if (!buckets.has(start)) buckets.set(start, []);
    buckets.get(start).push(m);
  }
  const starts = [...buckets.keys()].sort((a, b) => b - a).slice(0, span);
  const periods = starts.map(start => {
    const list = buckets.get(start).slice().sort((a, b) => {
      const ha = a.hotness ? a.hotness.score : 0;
      const hb = b.hotness ? b.hotness.score : 0;
      return hb - ha;
    });
    const byVendor = new Map();
    for (const m of list) {
      const v = m.vendor || 'unknown';
      byVendor.set(v, (byVendor.get(v) || 0) + 1);
    }
    const end = unit === 'month' ? startOfMonth(start + 32 * DAY) - DAY : start + 6 * DAY;
    const newest = list.reduce((mx, m) => Math.max(mx, (m && (m.releasedAt || m.firstSeen)) || 0), 0);
    return {
      key: periodKey(newest || start, unit),
      label: periodLabel(start, unit, end),
      start,
      end,
      models: list,
      count: list.length,
      maxHotness: list.reduce((mx, m) => Math.max(mx, (m.hotness && m.hotness.score) || 0), 0),
      vendors: [...byVendor.entries()].map(([vendor, count]) => ({ vendor, count })).sort((a, b) => b.count - a.count),
      openCount: list.filter(m => m.openWeights === true).length
    };
  });
  const total = periods.reduce((n, p) => n + p.count, 0);
  const vendorTotals = new Map();
  for (const p of periods) for (const v of p.vendors) vendorTotals.set(v.vendor, (vendorTotals.get(v.vendor) || 0) + v.count);
  const busiest = periods.slice().sort((a, b) => b.count - a.count)[0] || null;
  return {
    unit,
    span,
    periods,
    total,
    busiest,
    topVendors: [...vendorTotals.entries()].map(([vendor, count]) => ({ vendor, count })).sort((a, b) => b.count - a.count).slice(0, 5),
    maxCount: periods.reduce((mx, p) => Math.max(mx, p.count), 0)
  };
}
