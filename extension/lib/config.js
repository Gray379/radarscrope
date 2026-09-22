import { SOURCES } from './sources/index.js';

export const SCHEMA_VERSION = 3;

export const WEIGHT_META = [
  { id: 'recency', label: '新鲜度', hint: '按发布日期指数衰减（半衰期 10 天）' },
  { id: 'hf', label: '开源社区热度', hint: 'HuggingFace trendingScore 与 likes' },
  { id: 'usage', label: '真实调用量', hint: 'OpenRouter 周榜 token 用量占比' },
  { id: 'arena', label: '投票/评测热度', hint: 'LMArena 投票数或评测覆盖度' }
];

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
    radarWindow: '30d',
    chartMetric: 'quality',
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
  out.sources = { ...(src.sources || {}) };
  if (!Array.isArray(out.arenaBoards)) out.arenaBoards = def.arenaBoards;
  return out;
}

export const WINDOWS = [
  { id: '1d', label: '24 小时', days: 1 },
  { id: '7d', label: '7 天', days: 7 },
  { id: '30d', label: '30 天', days: 30 },
  { id: '90d', label: '90 天', days: 90 },
  { id: 'all', label: '全部', days: null }
];

export function windowDays(id) {
  const w = WINDOWS.find(x => x.id === id);
  return w ? w.days : 30;
}
