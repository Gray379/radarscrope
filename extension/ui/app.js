import { h, clear } from './h.js';
import * as store from '../lib/store.js';
import { SOURCES } from '../lib/sources/index.js';
import { loadMerged, refreshSource } from '../lib/pipeline.js';
import { scoreAll } from '../lib/scoring.js';
import { modelsToCsv, modelsToMarkdown, modelsToJson } from '../lib/export.js';
import { download, fmtAgo } from '../lib/util.js';
import { renderRadarToolbar, renderRadarList, renderCompare, renderChart, renderDiag, renderSettings, applyFilters, sortModels } from './views.js';

const state = {
  settings: null,
  models: [],
  data: {},
  sources: SOURCES,
  now: Date.now(),
  tab: 'radar',
  query: '',
  window: '30d',
  sort: 'hotness',
  chartMetric: 'quality',
  filters: { openWeights: false, free: false, vision: false, scored: false, priced: false, minCoverage: 0, minHotness: 0, vendor: null },
  selected: new Set(),
  expanded: new Set(),
  refreshing: false,
  toolbar: null,
  listBox: null,
  progress: [],
  usage: null,
  restat: 0
};

const view = document.getElementById('view');
const progressEl = document.getElementById('progress');
const updatedEl = document.getElementById('updated');
const badgeEl = document.getElementById('badge-new');
const selCountEl = document.getElementById('sel-count');
const refreshBtn = document.getElementById('btn-refresh');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function toast(msg, ms) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms || 2600);
}

async function persist(patch, options) {
  state.settings = await store.saveSettings(patch);
  if (options && options.rescore) {
    state.models = scoreAll(state.models, state.settings, state.now);
  }
  if (options && options.schedule && chrome.runtime && chrome.runtime.sendMessage) {
    chrome.runtime.sendMessage({ type: 'schedule' }).catch(() => {});
  }
}

async function reload() {
  const merged = await loadMerged();
  state.models = merged.models;
  state.data = merged.data;
  state.settings = merged.settings;
  state.now = Date.now();
  state.window = merged.settings.radarWindow || state.window;
  state.chartMetric = merged.settings.chartMetric || state.chartMetric;
  state.usage = await store.storageUsage();
}

function renderProgress() {
  if (!state.refreshing) {
    progressEl.classList.add('hidden');
    return;
  }
  progressEl.classList.remove('hidden');
  clear(progressEl);
  progressEl.appendChild(h('div', {}, [
    h('b', { text: '正在抓取数据… ' }),
    h('span', { text: state.progress.filter(p => p.done).length + ' / ' + state.progress.length })
  ]));
  for (const p of state.progress) {
    progressEl.appendChild(h('div', { class: 'small', text: (p.done ? (p.ok ? '✔ ' : '✘ ') : '… ') + p.id + ' ' + (p.detail || p.error || '') }));
  }
}

function render() {
  const tabs = document.getElementById('tabs');
  for (const b of tabs.querySelectorAll('.tab')) b.classList.toggle('active', b.dataset.tab === state.tab);
  selCountEl.classList.toggle('hidden', state.selected.size === 0);
  selCountEl.classList.add('gray');
  selCountEl.textContent = String(state.selected.size);
  refreshBtn.disabled = state.refreshing;
  refreshBtn.textContent = state.refreshing ? '抓取中…' : '刷新';
  const newest = Math.max(0, ...Object.values(state.data).map(d => (d && d.fetch && d.fetch.at) || 0));
  updatedEl.textContent = newest ? '更新于 ' + fmtAgo(newest) : '尚未抓取';

  if (state.tab === 'radar') {
    if (!state.toolbar || !state.listBox) {
      clear(view);
      state.toolbar = renderRadarToolbar(state, actions);
      state.listBox = h('div');
      view.appendChild(state.toolbar);
      view.appendChild(state.listBox);
    }
    clear(state.listBox);
    state.listBox.appendChild(renderRadarList(state, actions));
  } else {
    state.toolbar = null;
    state.listBox = null;
    clear(view);
    if (state.tab === 'compare') view.appendChild(renderCompare(state, actions));
    else if (state.tab === 'chart') view.appendChild(renderChart(state, actions));
    else if (state.tab === 'diag') view.appendChild(renderDiag(state, actions));
    else if (state.tab === 'settings') view.appendChild(renderSettings(state, actions));
  }
  renderProgress();
}

async function doRefresh(ids, force) {
  if (state.refreshing) return;
  state.refreshing = true;
  const targets = (ids && ids.length ? ids : SOURCES.map(s => s.id)).filter(id => state.settings.enabled[id] !== false);
  state.progress = targets.map(id => ({ id, done: false }));
  render();
  const t0 = Date.now();
  for (const id of targets) {
    const entry = state.progress.find(p => p.id === id);
    try {
      const r = await refreshSource(id, { force: Boolean(force), settings: state.settings });
      entry.done = true;
      entry.ok = Boolean(r.ok);
      entry.detail = r.skipped ? '缓存新鲜，跳过' : r.detail || (r.count !== undefined ? r.count + ' 条' : '');
      entry.error = r.error || null;
    } catch (err) {
      entry.done = true;
      entry.ok = false;
      entry.error = String((err && err.message) || err);
    }
    renderProgress();
  }
  await reload();
  state.refreshing = false;
  render();
  toast('抓取完成，用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's，共 ' + state.models.length + ' 个模型');
  pingServiceWorker();
}

async function pingServiceWorker() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'refresh', force: false });
    if (res && res.ok && res.alertable) {
      badgeEl.classList.remove('hidden');
      badgeEl.textContent = '+' + res.alertable;
      badgeEl.title = '这次抓取发现 ' + res.alertable + ' 个达标新模型';
    }
  } catch (err) {
    /* service worker 未就绪时忽略 */
  }
}

function updateSelectionUI() {
  for (const card of view.querySelectorAll('.card[data-key]')) {
    const on = state.selected.has(card.dataset.key);
    card.classList.toggle('selected', on);
    const cb = card.querySelector('input[type=checkbox]');
    if (cb && cb.checked !== on) cb.checked = on;
  }
  selCountEl.classList.toggle('hidden', state.selected.size === 0);
  selCountEl.classList.add('gray');
  selCountEl.textContent = String(state.selected.size);
}

const actions = {
  setFilter(patch) {
    const keys = Object.keys(patch);
    const queryOnly = keys.length > 0 && keys.every(k => k === 'query');
    if (!queryOnly) state.toolbar = null;
    if (patch.window) {
      state.window = patch.window;
      persist({ radarWindow: patch.window });
    }
    if (patch.sort) state.sort = patch.sort;
    if (patch.chartMetric) {
      state.chartMetric = patch.chartMetric;
      persist({ chartMetric: patch.chartMetric });
    }
    if (patch.query !== undefined) state.query = patch.query;
    for (const k of Object.keys(state.filters)) if (patch[k] !== undefined) state.filters[k] = patch[k];
    render();
  },
  toggleSelect(key) {
    if (state.selected.has(key)) state.selected.delete(key);
    else {
      if (state.selected.size >= 6) {
        toast('最多同时对比 6 个模型');
        updateSelectionUI();
        return;
      }
      state.selected.add(key);
    }
    updateSelectionUI();
    if (state.tab === 'compare') render();
  },
  clearSelection() {
    state.selected.clear();
    updateSelectionUI();
    render();
  },
  toggleExpand(key) {
    if (state.expanded.has(key)) state.expanded.delete(key);
    else state.expanded.add(key);
    render();
  },
  refresh(ids, force) {
    doRefresh(ids, force);
  },
  async saveSettings(patch, schedule, rescore) {
    await persist(patch, { schedule, rescore });
    render();
  },
  exportAs(kind) {
    const picked = [...state.selected].map(k => state.models.find(m => m.key === k)).filter(Boolean);
    const list = picked.length ? picked : sortModels(applyFilters(state.models, state), state.sort);
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'json') download('llm-radar-' + stamp + '.json', modelsToJson(list), 'application/json');
    else if (kind === 'md') download('llm-radar-' + stamp + '.md', modelsToMarkdown(list), 'text/markdown');
    else download('llm-radar-' + stamp + '.csv', modelsToCsv(list), 'text/csv');
    toast('已导出 ' + list.length + ' 个模型');
  },
  async copyTable() {
    const picked = [...state.selected].map(k => state.models.find(m => m.key === k)).filter(Boolean);
    const md = modelsToMarkdown(picked);
    try {
      await navigator.clipboard.writeText(md);
      toast('对比表已复制为 Markdown');
    } catch (err) {
      toast('复制失败：' + err.message);
    }
  },
  exportAll() {
    download('llm-radar-all-' + new Date().toISOString().slice(0, 10) + '.json', modelsToJson(state.models), 'application/json');
  },
  exportSettings() {
    download('llm-radar-settings.json', JSON.stringify(state.settings, null, 2), 'application/json');
  },
  exportDiag() {
    const report = SOURCES.map(s => {
      const d = state.data[s.id] || {};
      const f = d.fetch || {};
      return { id: s.id, label: s.label, ok: Boolean(f.ok), error: f.error || null, at: f.at || 0, detail: f.detail || '', url: f.url || '', items: (d.items || []).length, preview: (d.preview || '').slice(0, 600) };
    });
    download('llm-radar-diag.json', JSON.stringify({ generatedAt: Date.now(), version: chrome.runtime.getManifest().version, sources: report, counts: { models: state.models.length } }, null, 2), 'application/json');
  },
  async clearAll() {
    await store.clearAllData();
    state.selected.clear();
    await reload();
    render();
    toast('本地缓存已清空，点"刷新"重新抓取');
  }
};

document.getElementById('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (!b) return;
  state.tab = b.dataset.tab;
  render();
});

refreshBtn.addEventListener('click', () => doRefresh(null, true));
document.getElementById('btn-tab').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('ui/app.html#' + state.tab) });
});

window.addEventListener('resize', () => {
  if (state.tab === 'chart') render();
});

async function init() {
  const params = new URLSearchParams(location.search);
  const hash = (location.hash || '').replace('#', '');
  state.tab = params.get('tab') || hash || 'radar';
  await reload();
  render();
  try {
    await chrome.runtime.sendMessage({ type: 'markViewed' });
  } catch (err) {
    /* ignore */
  }
  badgeEl.classList.add('hidden');
  const stale = Object.entries(state.data).filter(([id, d]) => {
    const s = SOURCES.find(x => x.id === id);
    if (!s || state.settings.enabled[id] === false) return false;
    const at = d && d.fetch && d.fetch.at;
    return !at || Date.now() - at > s.ttlMinutes * 60000;
  });
  const missing = SOURCES.filter(s => state.settings.enabled[s.id] !== false && !state.data[s.id]).map(s => s.id);
  const need = [...new Set([...stale.map(([id]) => id), ...missing])];
  if (need.length) doRefresh(need, false);
}

init().catch((err) => {
  view.textContent = '';
  view.appendChild(h('div', { class: 'empty' }, [
    h('div', { text: '初始化失败：' + String((err && err.message) || err) }),
    h('div', { class: 'small muted', text: '可以尝试在"设置"里清空缓存，或重新加载扩展。' })
  ]));
  toast('初始化失败：' + String((err && err.message) || err));
});
