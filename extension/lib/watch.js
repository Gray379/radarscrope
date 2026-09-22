import { fmtMoney, fmtInt } from './util.js';

// 关注清单：把关注模型的关键指标存成快照，下次刷新后对比出"变动"。
// 纯函数，前台 UI 与后台 Service Worker 共用同一套判定逻辑。

export const DEFAULT_THRESHOLDS = { pricePct: 5, eloPoints: 5, rankDelta: 3, catPoints: 10 };

const PRICE_FIELDS = [
  { field: 'prompt', label: '输入价' },
  { field: 'completion', label: '输出价' },
  { field: 'blended', label: '混合价' }
];

export function watchMetrics(m) {
  const price = m.price || {};
  const q = m.quality || {};
  const board = (q.arenaBoards && q.arenaBoards.text) || null;
  return {
    name: m.name,
    vendor: m.vendor || null,
    prompt: price.prompt === undefined ? null : price.prompt,
    completion: price.completion === undefined ? null : price.completion,
    blended: price.blended === undefined ? null : price.blended,
    elo: q.arenaElo === undefined ? null : q.arenaElo,
    rank: q.arenaRank || null,
    quality: m.qualityScore === undefined || m.qualityScore === null ? null : Number(m.qualityScore.toFixed(3)),
    valuePct: m.valuePct === undefined ? null : m.valuePct,
    hotness: m.hotness ? m.hotness.score : null,
    cats: (board && board.cats) ? { ...board.cats } : null
  };
}

export function buildWatchSnapshot(models, keys, now) {
  const want = new Set((keys || []).filter(Boolean));
  const items = {};
  for (const m of models || []) {
    if (want.size && !want.has(m.key)) continue;
    items[m.key] = watchMetrics(m);
  }
  return { at: now, items };
}

function priceChange(label, from, to, minPct) {
  if (typeof from !== 'number' || typeof to !== 'number' || from <= 0) return null;
  const pct = ((to - from) / from) * 100;
  if (Math.abs(pct) < minPct) return null;
  const down = to < from;
  return {
    id: 'price.' + label,
    kind: 'price',
    dir: down ? 'down' : 'up',
    from,
    to,
    pct,
    text: label + (down ? ' ↓' : ' ↑') + Math.abs(pct).toFixed(Math.abs(pct) >= 10 ? 0 : 1) + '%（' + fmtMoney(from) + ' → ' + fmtMoney(to) + '）'
  };
}

export function diffWatch(prev, models, keys, thresholds, now) {
  const th = { ...DEFAULT_THRESHOLDS, ...(thresholds || {}) };
  const snapshot = buildWatchSnapshot(models, keys, now);
  const prevItems = (prev && prev.items) || {};
  const changed = [];
  for (const [key, cur] of Object.entries(snapshot.items)) {
    const old = prevItems[key];
    if (!old) continue;
    const changes = [];
    for (const { field, label } of PRICE_FIELDS) {
      const c = priceChange(label, old[field], cur[field], th.pricePct);
      if (c) changes.push(c);
    }
    if (typeof old.elo === 'number' && typeof cur.elo === 'number' && Math.abs(cur.elo - old.elo) >= th.eloPoints) {
      const d = cur.elo - old.elo;
      changes.push({
        id: 'elo', kind: 'elo', dir: d > 0 ? 'up' : 'down', from: old.elo, to: cur.elo, delta: d,
        text: 'Arena Elo ' + (d > 0 ? '+' : '') + d.toFixed(1) + '（' + Math.round(old.elo) + ' → ' + Math.round(cur.elo) + '）'
      });
    }
    if (typeof old.rank === 'number' && typeof cur.rank === 'number' && Math.abs(cur.rank - old.rank) >= th.rankDelta) {
      const d = cur.rank - old.rank;
      changes.push({
        id: 'rank', kind: 'rank', dir: d < 0 ? 'up' : 'down', from: old.rank, to: cur.rank, delta: d,
        text: 'Arena 名次 ' + old.rank + ' → ' + cur.rank + (d < 0 ? '（上升 ' + Math.abs(d) + ' 位）' : '（下降 ' + d + ' 位）')
      });
    }
    if (old.cats && cur.cats) {
      const catChanges = [];
      for (const [cat, val] of Object.entries(cur.cats)) {
        const before = old.cats[cat];
        if (typeof before !== 'number' || typeof val !== 'number') continue;
        const d = val - before;
        if (Math.abs(d) < th.catPoints) continue;
        catChanges.push({ cat, d });
      }
      catChanges.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
      for (const c of catChanges.slice(0, 2)) {
        changes.push({
          id: 'cat.' + c.cat, kind: 'cat', dir: c.d > 0 ? 'up' : 'down', from: old.cats[c.cat], to: cur.cats[c.cat], delta: c.d,
          text: '分类「' + c.cat + '」' + (c.d > 0 ? '+' : '') + c.d.toFixed(1)
        });
      }
    }
    if (!old.quality && cur.quality) changes.push({ id: 'quality', kind: 'quality', dir: 'up', text: '首次拿到质量分（' + Math.round(cur.quality * 100) + ' 分）' });
    if (changes.length) {
      changes.sort((a, b) => Math.abs(b.pct || b.delta || 0) - Math.abs(a.pct || a.delta || 0));
      changed.push({ key, name: cur.name, vendor: cur.vendor, changes, metrics: cur });
    }
  }
  changed.sort((a, b) => b.changes.length - a.changes.length);
  const added = Object.keys(snapshot.items).filter(k => !prevItems[k]);
  const removed = Object.keys(prevItems).filter(k => !snapshot.items[k]);
  return { at: now, prevAt: (prev && prev.at) || null, changed, added, removed, snapshot };
}

export function watchSummaryLines(diff, limit = 3) {
  const lines = [];
  for (const item of (diff && diff.changed) || []) {
    if (lines.length >= limit) break;
    lines.push(item.name + '：' + item.changes[0].text);
  }
  return lines;
}

export function fmtWatchMetrics(m) {
  if (!m) return '';
  const bits = [];
  if (typeof m.blended === 'number') bits.push(fmtMoney(m.blended) + '/1M');
  if (typeof m.elo === 'number') bits.push('Elo ' + Math.round(m.elo) + (m.rank ? ' #' + m.rank : ''));
  if (typeof m.hotness === 'number') bits.push('热度 ' + Math.round(m.hotness));
  if (typeof m.valuePct === 'number') bits.push('性价比 ' + m.valuePct + '分');
  return bits.join(' · ');
}

export function fmtWatchCount(n) {
  return fmtInt(n);
}
