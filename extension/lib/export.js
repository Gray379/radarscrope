import { toCsv, fmtDate } from './util.js';
import { vendorDisplay, VENDOR_NAMES } from './schema.js';

const HEAD = ['模型', '厂商', '发布日期', '开源权重', '上下文', '输入价$/1M', '输出价$/1M', '混合价$/1M',
  'AA 指数', 'LiveBench 均分', 'Arena Elo', 'HF trending', 'HF likes', 'OR 周 token', '热度分', '数据完整度', '数据源'];

export function modelsToRows(models) {
  return models.map(m => [
    m.name,
    m.vendor ? (VENDOR_NAMES[m.vendor] || m.vendor) : '',
    m.releasedAt ? fmtDate(m.releasedAt) : '',
    m.openWeights === true ? '是' : m.openWeights === false ? '否' : '',
    m.context || '',
    m.price.prompt === null ? '' : m.price.prompt,
    m.price.completion === null ? '' : m.price.completion,
    m.price.blended === null ? '' : m.price.blended,
    m.quality.aaIndex === undefined || m.quality.aaIndex === null ? '' : m.quality.aaIndex,
    m.quality.lbAvg === undefined || m.quality.lbAvg === null ? '' : m.quality.lbAvg,
    m.quality.arenaElo === undefined || m.quality.arenaElo === null ? '' : Math.round(m.quality.arenaElo),
    m.popularity.hfTrending || '',
    m.popularity.hfLikes || '',
    m.popularity.orTokens || '',
    m.hotness ? m.hotness.score : '',
    m.hotness ? m.hotness.coverage + '%' : '',
    (m.sources || []).join(' + ')
  ]);
}

export function modelsToCsv(models) {
  return toCsv([HEAD, ...modelsToRows(models)]);
}

export function modelsToMarkdown(models) {
  const rows = modelsToRows(models);
  const lines = ['| ' + HEAD.join(' | ') + ' |', '|' + HEAD.map(() => '---').join('|') + '|'];
  for (const r of rows) lines.push('| ' + r.map(v => String(v).replace(/\|/g, '\\|')).join(' | ') + ' |');
  return lines.join('\n');
}

export function modelsToJson(models) {
  return JSON.stringify(models.map(m => ({
    key: m.key,
    name: m.name,
    vendor: m.vendor,
    vendorLabel: vendorDisplay(m.vendor),
    releasedAt: m.releasedAt,
    context: m.context,
    maxOutput: m.maxOutput,
    openWeights: m.openWeights,
    modalities: m.modalities,
    price: m.price,
    quality: m.quality,
    popularity: m.popularity,
    hotness: m.hotness,
    qualityScore: m.qualityScore,
    sources: m.sources,
    confidence: m.confidence,
    ids: m.ids,
    links: m.links
  })), null, 2);
}

export function modelsToChartCsv(models) {
  return toCsv([['模型', '质量分', '混合价', '热度分'], ...models.map(m => [m.name, m.qualityScore, m.price.blended, m.hotness ? m.hotness.score : ''])]);
}
