// 家族归并：把同一代同一系列的模型（Qwen3.8 27B / Flash / Flash-Next…）折叠成一组。
// 规则：从 key（= stem）里找到第一个含数字的 token，截到它为止作为家族名。
// 这样 qwen3-8-27b / qwen3-8-flash → qwen3；claude-opus-4-6 / claude-opus-4-8 → claude-opus-4；
// claude-opus-5 单独一族；没有版本号的 key 各自成族（不折叠）。

export function familyKey(m) {
  const key = String((m && (m.key || m.stem)) || '');
  const tokens = key.split('-').filter(Boolean);
  if (!tokens.length) return key;
  const idx = tokens.findIndex(t => /\d/.test(t));
  if (idx < 0) return key;
  return tokens.slice(0, idx + 1).join('-');
}

export function modelDate(m) {
  return (m && (m.releasedAt || m.firstSeen)) || null;
}

function stripVendorPrefix(name) {
  return String(name || '').replace(/^[^:：]{1,14}[:：]\s*/, '').trim();
}

// 用成员名字的公共前缀做展示名，比裸 key 好看：claude-opus-4 → "Claude Opus 4"
export function familyLabel(members, fallback) {
  const names = (members || []).map(m => stripVendorPrefix(m.name)).filter(Boolean);
  if (!names.length) return fallback || '';
  let words = names[0].split(/[\s\-_/]+/).filter(Boolean);
  for (const n of names.slice(1)) {
    const other = n.split(/[\s\-_/]+/).filter(Boolean);
    let i = 0;
    while (i < words.length && i < other.length && words[i].toLowerCase() === other[i].toLowerCase()) i += 1;
    words = words.slice(0, i);
    if (!words.length) break;
  }
  const label = words.slice(0, 3).join(' ').replace(/[,:：、\-]+$/, '').trim();
  return label.length >= 3 ? label : (fallback || names[0]);
}

function priceOf(m) {
  const v = m && m.price ? m.price.blended : null;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function codingOf(m) {
  const board = m && m.quality && m.quality.arenaBoards ? m.quality.arenaBoards.text : null;
  const cats = board && board.cats ? board.cats : null;
  return cats && typeof cats.coding === 'number' ? cats.coding : null;
}

export function groupFamilies(models, opts = {}) {
  const minSize = opts.minSize === undefined ? 2 : opts.minSize;
  const byFamily = new Map();
  for (const m of models || []) {
    const key = familyKey(m);
    if (!byFamily.has(key)) byFamily.set(key, []);
    byFamily.get(key).push(m);
  }
  const groups = [];
  for (const [family, members] of byFamily.entries()) {
    if (members.length < minSize) continue;
    const sorted = members.slice().sort((a, b) => {
      const ha = a.hotness ? a.hotness.score : 0;
      const hb = b.hotness ? b.hotness.score : 0;
      return hb - ha;
    });
    const prices = members.map(priceOf).filter(v => v !== null);
    const byQuality = members.filter(m => m.qualityScore !== null && m.qualityScore !== undefined)
      .sort((a, b) => b.qualityScore - a.qualityScore);
    const byCoding = members.map(m => ({ m, c: codingOf(m) })).filter(x => x.c !== null).sort((a, b) => b.c - a.c);
    const dates = members.map(modelDate).filter(Boolean);
    groups.push({
      family,
      label: familyLabel(members, family),
      members: sorted,
      count: members.length,
      lead: sorted[0],
      priceMin: prices.length ? Math.min(...prices) : null,
      priceMax: prices.length ? Math.max(...prices) : null,
      bestQuality: byQuality.length ? byQuality[0] : null,
      bestCoding: byCoding.length ? byCoding[0] : null,
      newestAt: dates.length ? Math.max(...dates) : null,
      hotness: sorted[0].hotness ? sorted[0].hotness.score : 0
    });
  }
  return groups;
}

export function foldStats(models) {
  const groups = groupFamilies(models, { minSize: 2 });
  const folded = groups.reduce((n, g) => n + g.count, 0);
  return { families: groups.length, folded, total: (models || []).length, saved: folded - groups.length };
}
