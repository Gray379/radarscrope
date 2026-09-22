import { SOURCES } from './sources/index.js';

export const SCHEMA_VERSION = 4;

export const WEIGHT_META = [
  { id: 'recency', label: '新鲜度', hint: '按发布日期指数衰减（半衰期 10 天）' },
  { id: 'hf', label: '开源社区热度', hint: 'HuggingFace trendingScore 与 likes' },
  { id: 'usage', label: '真实调用量', hint: 'OpenRouter 周榜 token 用量占比' },
  { id: 'arena', label: '投票/评测热度', hint: 'LMArena 投票数或评测覆盖度' }
];

// 列表不足 autoWidenMin 个时，自动按 WIDEN_STEPS 放宽时间窗（见 ui/views.js 的 resolveRadarList）
export const DEFAULT_AUTO_WIDEN_MIN = 10;
export const DEFAULT_AI_BATCH_LIMIT = 20;

export function defaultAiSettings() {
  return {
    baseUrl: '',
    apiKey: '',
    model: '',
    batchLimit: DEFAULT_AI_BATCH_LIMIT
  };
}

export function defaultSettings() {
  const enabled = {};
  for (const s of SOURCES) enabled[s.id] = Boolean(s.enabledByDefault);
  return {
    schemaVersion: SCHEMA_VERSION,
    enabled,
    aaApiKey: '',
    epochFile: 'notable',
    arenaBoards: ['text', 'vision', 'webdev', 'agent'],
    refreshMinutes: 180,
    weights: { recency: 25, hf: 20, usage: 40, arena: 15 },
    notify: { enabled: true, minHotness: 55, onlyOpenWeights: false, vendors: [], includeKeywords: '' },
    ai: defaultAiSettings(),
    radarWindow: '30d',
    // 关注清单：收藏的模型 key，以及判定"变动"的阈值
    watchlist: [],
    watch: { pricePct: 5, eloPoints: 5, rankDelta: 3, catPoints: 10 },
    autoWidenMin: DEFAULT_AUTO_WIDEN_MIN,
    chartMetric: 'quality',
    timelineUnit: 'week',
    timelineSpan: 12,
    minHotness: 0,
    showOnlyChat: true,
    sources: {}
  };
}

export function mergeSettings(raw) {
  const def = defaultSettings();
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...def, ...src };
  out.enabled = { ...def.enabled, ...(src.enabled || {}) };
  out.weights = { ...def.weights, ...(src.weights || {}) };
  out.notify = { ...def.notify, ...(src.notify || {}) };
  out.ai = { ...def.ai, ...(src.ai || {}) };
  out.watch = { ...def.watch, ...(src.watch || {}) };
  if (out.timelineUnit !== 'month') out.timelineUnit = 'week';
  if (!Number.isFinite(Number(out.timelineSpan)) || Number(out.timelineSpan) <= 0) out.timelineSpan = def.timelineSpan;
  out.watchlist = Array.isArray(src.watchlist) ? src.watchlist.filter(k => typeof k === 'string') : [];
  out.sources = { ...(src.sources || {}) };
  if (!Array.isArray(out.arenaBoards)) out.arenaBoards = def.arenaBoards;
  if (!Number.isFinite(Number(out.autoWidenMin))) out.autoWidenMin = def.autoWidenMin;
  return out;
}

export const WINDOWS = [
  { id: '1d', label: '24 小时', days: 1 },
  { id: '3d', label: '3 天', days: 3 },
  { id: '7d', label: '7 天', days: 7 },
  { id: '30d', label: '30 天', days: 30 },
  { id: '90d', label: '90 天', days: 90 },
  { id: 'all', label: '全部', days: null }
];

export function windowDays(id) {
  const w = WINDOWS.find(x => x.id === id);
  return w ? w.days : 30;
}
