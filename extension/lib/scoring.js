import { clamp, ageDays, mean } from './util.js';

export const HALF_LIFE_DAYS = 10;
export const REF_TRENDING = 3000;
export const REF_LIKES = 15000;
export const REF_OR_TOKENS = 5e11;

export function recencyScore(ms, now) {
  const d = ageDays(ms, now);
  if (d === null) return null;
  if (d <= 0) return 1;
  return Math.exp(-(Math.LN2 * d) / HALF_LIFE_DAYS);
}

export function hfScore(p) {
  if (!p) return null;
  const t = p.hfTrending || 0;
  const l = p.hfLikes || 0;
  if (!t && !l) return null;
  const a = clamp(Math.log10(1 + t) / Math.log10(1 + REF_TRENDING));
  const b = clamp(Math.log10(1 + l) / Math.log10(1 + REF_LIKES));
  return clamp(0.65 * a + 0.35 * b);
}

export function usageScore(p, maxTokens) {
  if (!p || !p.orTokens) return null;
  const ref = Math.max(REF_OR_TOKENS * 0.2, maxTokens || 0);
  return clamp(Math.log10(1 + p.orTokens) / Math.log10(1 + ref));
}

export function arenaScore(q) {
  if (!q) return null;
  if (q.arenaVotes) return clamp(Math.log10(1 + q.arenaVotes) / Math.log10(1 + 2e5)) * 0.6 + clamp(1 - (q.arenaRank || 60) / 80) * 0.4;
  if (q.aaIndex !== null && q.aaIndex !== undefined) return clamp((q.aaIndex - 5) / 65);
  if (q.lbAvg !== null && q.lbAvg !== undefined) return clamp(q.lbAvg / 100);
  return null;
}

export function computeHotness(m, weights, now) {
  const w = weights || {};
  const pop = m.popularity || {};
  const q = m.quality || {};
  const parts = [
    { id: 'recency', label: '新鲜度', weight: w.recency || 0, sub: recencyScore(m.releasedAt || m.firstSeen, now), detail: m.releasedAt ? null : '无发布日期' },
    { id: 'hf', label: '开源热度', weight: w.hf || 0, sub: hfScore(pop), detail: null },
    { id: 'usage', label: '调用量', weight: w.usage || 0, sub: null, detail: null },
    { id: 'arena', label: '投票热度', weight: w.arena || 0, sub: arenaScore(q), detail: null }
  ];
  parts[2].sub = usageScore(pop, m.__maxTokens);
  const avail = parts.filter(p => p.sub !== null && p.sub !== undefined);
  const totalW = parts.reduce((s, p) => s + (p.weight || 0), 0) || 1;
  const availW = avail.reduce((s, p) => s + (p.weight || 0), 0);
  let score = 0;
  for (const p of avail) score += ((p.weight || 0) / totalW) * p.sub;
  const out = parts.map(p => ({
    id: p.id,
    label: p.label,
    weight: p.weight,
    sub: p.sub === undefined ? null : p.sub,
    detail: p.detail,
    contrib: p.sub === null || p.sub === undefined ? null : Math.round(((p.weight || 0) / totalW) * p.sub * 1000) / 10
  }));
  return {
    score: Math.round(score * 1000) / 10,
    coverage: Math.round((availW / totalW) * 100),
    parts: out
  };
}

export function qualityScore(m) {
  const q = m.quality || {};
  if (q.aaIndex !== null && q.aaIndex !== undefined) return clamp((q.aaIndex - 5) / 65);
  if (q.lbAvg !== null && q.lbAvg !== undefined) return clamp(q.lbAvg / 100);
  if (q.arenaElo !== null && q.arenaElo !== undefined) return clamp((q.arenaElo - 900) / 550);
  return null;
}

export function qualityRate(m) {
  const q = qualityScore(m);
  const price = m.price && m.price.blended;
  if (q === null || price === null || price === undefined) return null;
  return q / Math.max(0.05, price);
}

export function scoreAll(models, settings, now = Date.now()) {
  const weights = (settings && settings.weights) || {};
  let maxTokens = 0;
  for (const m of models) {
    const t = (m.popularity && m.popularity.orTokens) || 0;
    if (t > maxTokens) maxTokens = t;
  }
  for (const m of models) {
    m.__maxTokens = maxTokens;
    m.hotness = computeHotness(m, weights, now);
    m.qualityScore = qualityScore(m);
    m.qualityRate = qualityRate(m);
    delete m.__maxTokens;
  }
  const rates = models.map(m => m.qualityRate).filter(v => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  const ref = rates.length ? rates[Math.min(rates.length - 1, Math.floor(rates.length * 0.9))] : 1;
  for (const m of models) {
    m.valuePct = m.qualityRate === null ? null : Math.round(clamp(m.qualityRate / (ref || 1)) * 100);
  }
  return models;
}

export function qualityLabel(m) {
  const q = m.quality || {};
  if (q.aaIndex !== null && q.aaIndex !== undefined) return 'AA ' + q.aaIndex;
  if (q.lbAvg !== null && q.lbAvg !== undefined) return 'LB ' + q.lbAvg;
  if (q.arenaElo !== null && q.arenaElo !== undefined) return 'Elo ' + Math.round(q.arenaElo);
  return null;
}

export function tagsOf(m) {
  const tags = [];
  if (m.openWeights === true) tags.push('开源权重');
  if (m.price && m.price.free) tags.push('免费');
  if (m.reasoning) tags.push('推理');
  if (m.context && m.context >= 200000) tags.push('长上下文');
  if (m.modalities && m.modalities.input && m.modalities.input.includes('image')) tags.push('视觉');
  if (m.modalities && (m.modalities.input || []).some(x => x === 'audio' || x === 'video')) tags.push('多模态');
  return tags;
}
