import { defaultSettings, mergeSettings } from './config.js';

const memory = new Map();
const useNative = () => typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

async function rawGet(keys) {
  if (useNative()) return await chrome.storage.local.get(keys);
  const list = keys === null || keys === undefined ? [...memory.keys()] : Array.isArray(keys) ? keys : [keys];
  const out = {};
  for (const k of list) if (memory.has(k)) out[k] = memory.get(k);
  return out;
}

async function rawSet(obj) {
  if (useNative()) return await chrome.storage.local.set(obj);
  for (const [k, v] of Object.entries(obj)) memory.set(k, v);
}

async function rawRemove(keys) {
  if (useNative()) return await chrome.storage.local.remove(keys);
  for (const k of Array.isArray(keys) ? keys : [keys]) memory.delete(k);
}

export const SRC_PREFIX = 'src.';
export const KEY_SETTINGS = 'settings';
export const KEY_META = 'meta';
export const KEY_BADGE = 'badge';
export const KEY_WATCH = 'watch.snapshot';
export const KEY_AI_DESC = 'ai.desc';

// AI 生成的简介是花钱换来的，单独存一份、并且"清空本地缓存"不会删掉它（只有显式点清空 AI 简介才会删）
export const AI_DESC_LIMIT = 3000;

// 这些设置项是对象，按"键级合并"写入：局部补丁不会把兄弟键冲掉
const NESTED_SETTINGS = ['enabled', 'weights', 'notify', 'ai', 'sourceUrls', 'watch'];

// 串行化写入：并发的 saveSettings 若同时读到旧值会互相覆盖
let writeChain = Promise.resolve();

export async function getSettings() {
  const obj = await rawGet(KEY_SETTINGS);
  return mergeSettings(obj[KEY_SETTINGS]);
}

export function saveSettings(patch) {
  const run = writeChain.then(async () => {
    const current = await getSettings();
    const next = mergeSettings({ ...current, ...patch });
    for (const k of NESTED_SETTINGS) {
      const p = patch && patch[k];
      if (p && typeof p === 'object' && !Array.isArray(p)) next[k] = { ...(current[k] || {}), ...p };
    }
    await rawSet({ [KEY_SETTINGS]: next });
    return next;
  });
  writeChain = run.then(() => {}, () => {});
  return run;
}

export async function getMeta() {
  const obj = await rawGet(KEY_META);
  const meta = obj[KEY_META] || {};
  return {
    knownKeys: [],
    firstRunAt: Date.now(),
    lastRefreshAt: 0,
    lastViewAt: 0,
    refreshCount: 0,
    ...meta
  };
}

export async function saveMeta(patch) {
  const meta = await getMeta();
  const next = { ...meta, ...patch };
  await rawSet({ [KEY_META]: next });
  return next;
}

export async function getSourceData(id) {
  const obj = await rawGet(SRC_PREFIX + id);
  return obj[SRC_PREFIX + id] || null;
}

export async function getAllSourceData() {
  const all = await rawGet(null);
  const out = {};
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith(SRC_PREFIX)) out[k.slice(SRC_PREFIX.length)] = v;
  }
  return out;
}

export async function saveSourceData(id, payload) {
  return await rawSet({ [SRC_PREFIX + id]: payload });
}

export async function clearAllData() {
  const all = await rawGet(null);
  const keys = Object.keys(all).filter(k => k.startsWith(SRC_PREFIX) || k === KEY_META || k === KEY_BADGE);
  if (keys.length) await rawRemove(keys);
  return keys.length;
}

export async function getAiDescs() {
  const obj = await rawGet(KEY_AI_DESC);
  const map = obj[KEY_AI_DESC];
  return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
}

function capAiDescs(map) {
  const entries = Object.entries(map);
  if (entries.length <= AI_DESC_LIMIT) return map;
  entries.sort((a, b) => Number((b[1] && b[1].at) || 0) - Number((a[1] && a[1].at) || 0));
  return Object.fromEntries(entries.slice(0, AI_DESC_LIMIT));
}

export async function saveAiDescs(map) {
  const next = capAiDescs({ ...(map || {}) });
  await rawSet({ [KEY_AI_DESC]: next });
  return next;
}

export async function setAiDesc(key, entry) {
  const all = await getAiDescs();
  all[key] = entry;
  const next = capAiDescs(all);
  await rawSet({ [KEY_AI_DESC]: next });
  return next;
}

export async function clearAiDescs() {
  const all = await getAiDescs();
  const n = Object.keys(all).length;
  await rawRemove(KEY_AI_DESC);
  return n;
}

export async function getWatchSnapshot() {
  const obj = await rawGet(KEY_WATCH);
  return obj[KEY_WATCH] || null;
}

export async function saveWatchSnapshot(snapshot) {
  return await rawSet({ [KEY_WATCH]: snapshot });
}

export async function setBadge(count) {
  return await rawSet({ [KEY_BADGE]: count });
}

export async function getBadge() {
  const obj = await rawGet(KEY_BADGE);
  return obj[KEY_BADGE] || 0;
}

export async function storageUsage() {
  if (useNative() && chrome.storage.local.getBytesInUse) {
    const bytes = await chrome.storage.local.getBytesInUse(null);
    return { bytes };
  }
  let bytes = 0;
  for (const [k, v] of memory.entries()) bytes += k.length + JSON.stringify(v).length;
  return { bytes };
}
