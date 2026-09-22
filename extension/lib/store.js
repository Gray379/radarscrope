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

export async function getSettings() {
  const obj = await rawGet(KEY_SETTINGS);
  return mergeSettings(obj[KEY_SETTINGS]);
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = mergeSettings({ ...current, ...patch });
  await rawSet({ [KEY_SETTINGS]: next });
  return next;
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
