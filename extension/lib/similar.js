// 同类替代推荐：找出"同价位更强"和"同能力更便宜"的候选，帮选型做决策。
export const DEFAULT_TOL = { priceTol: 1.25, qualityTol: 0.95, limit: 3, sameVendorOnly: false };

function usable(m) {
  const price = m.price ? m.price.blended : null;
  const quality = m.qualityScore === undefined ? null : m.qualityScore;
  return { price, quality, ok: typeof price === 'number' && typeof quality === 'number' && Number.isFinite(price) && Number.isFinite(quality) };
}

export function alternatives(model, models, opts = {}) {
  const cfg = { ...DEFAULT_TOL, ...(opts || {}) };
  const self = usable(model);
  if (!self.ok) {
    return { cheaper: [], stronger: [], reason: self.quality === null ? '这个模型还没有质量分，暂时无法比较' : '这个模型还没有价格数据，暂时无法比较' };
  }
  const cheaper = [];
  const stronger = [];
  for (const m of models || []) {
    if (!m || m.key === model.key) continue;
    if (cfg.sameVendorOnly && m.vendor && model.vendor && m.vendor !== model.vendor) continue;
    const other = usable(m);
    if (!other.ok) continue;
    if (other.price < self.price && other.quality >= self.quality * cfg.qualityTol) {
      cheaper.push({
        model: m,
        savePct: (1 - other.price / self.price) * 100,
        qualityDelta: other.quality - self.quality
      });
    }
    if (other.price <= self.price * cfg.priceTol && other.quality > self.quality) {
      stronger.push({
        model: m,
        qualityDelta: other.quality - self.quality,
        priceDelta: other.price - self.price
      });
    }
  }
  cheaper.sort((a, b) => (b.savePct - a.savePct) || (b.qualityDelta - a.qualityDelta));
  stronger.sort((a, b) => (b.qualityDelta - a.qualityDelta) || (a.priceDelta - b.priceDelta));
  return {
    cheaper: cheaper.slice(0, cfg.limit),
    stronger: stronger.slice(0, cfg.limit),
    self: { price: self.price, quality: self.quality }
  };
}

export function altReason(kind, item, base) {
  if (kind === 'cheaper') {
    const pct = item.savePct.toFixed(0);
    const q = item.qualityDelta;
    const qText = Math.abs(q) < 0.005 ? '质量持平' : q > 0 ? '质量还高 ' + Math.round(q * 100) + ' 分' : '质量低 ' + Math.round(Math.abs(q) * 100) + ' 分';
    return '省 ' + pct + '%，' + qText;
  }
  const q = Math.round(item.qualityDelta * 100);
  const priceText = item.priceDelta === 0 ? '同价' : (item.priceDelta > 0 ? '贵 ' + Math.abs(item.priceDelta).toFixed(2) + ' 美元/1M' : '还便宜 ' + Math.abs(item.priceDelta).toFixed(2) + ' 美元/1M');
  return '质量高 ' + q + ' 分，' + priceText;
}
