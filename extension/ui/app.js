import { h, clear } from './h.js';
import * as store from '../lib/store.js';
import { SOURCES } from '../lib/sources/index.js';
import { loadMerged, refreshSource } from '../lib/pipeline.js';
import { scoreAll } from '../lib/scoring.js';
import { modelsToCsv, modelsToMarkdown, modelsToJson } from '../lib/export.js';
import { download, fmtAgo } from '../lib/util.js';
import { testConnection, describeOne, describeModels, ensureHostPermission, friendlyError, aiReady } from '../lib/ai.js';
import { renderRadarToolbar, renderRadarList, renderWatch, renderTimeline, renderCompare, renderChart, renderDiag, renderSettings, sortModels, resolveRadarList } from './views.js';
import { diffWatch, buildWatchSnapshot } from '../lib/watch.js';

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
  windowStrict: false,
  watchDiff: null,
  watchSnapshot: null,
  filters: { openWeights: false, free: false, vision: false, scored: false, priced: false, watched: false, groupFamily: false, minCoverage: 0, minHotness: 0, vendor: null },
  expandedFamilies: new Set(),
  timelineUnit: 'week',
  timelineSpan: 12,
  selected: new Set(),
  expanded: new Set(),
  refreshing: false,
  toolbar: null,
  listBox: null,
  progress: [],
  usage: null,
  restat: 0,
  aiDescs: {},
  aiJob: { busy: false, done: 0, todo: 0 },
  aiStatus: null,
  aiAbort: null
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
  state.toolbar = null;
  state.models = merged.models;
  state.data = merged.data;
  state.settings = merged.settings;
  state.now = Date.now();
  state.window = merged.settings.radarWindow || state.window;
  state.chartMetric = merged.settings.chartMetric || state.chartMetric;
  state.timelineUnit = merged.settings.timelineUnit || state.timelineUnit;
  state.timelineSpan = Number(merged.settings.timelineSpan) || state.timelineSpan;
  state.watchSnapshot = await store.getWatchSnapshot();
  state.watchDiff = diffWatch(state.watchSnapshot, state.models, state.settings.watchlist, state.settings.watch, Date.now());
  state.aiDescs = await store.getAiDescs();
  state.usage = await store.storageUsage();
}

function renderProgress() {
  if (!state.refreshing) {
    progressEl.classList.add('hidden');
    return;
  }
  progressEl.classList.remove('hidden');
  clear(progressEl);
  if (!state.progress.length) {
    progressEl.textContent = '后台正在同步模型数据，已有记录可继续浏览。';
    return;
  }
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
  refreshBtn.title = state.refreshing ? '正在刷新' : '刷新来源';
  document.querySelector('.topbar .title').textContent = tabs.querySelector('.active .wide')?.textContent || '模型动态';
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
    else if (state.tab === 'watch') view.appendChild(renderWatch(state, actions));
    else if (state.tab === 'timeline') view.appendChild(renderTimeline(state, actions));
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
  // 关注清单的基准快照由 Service Worker 统一推进（见 background/service-worker.js）：
  // 前台这里只重新计算"展示用"的 diff，避免两边各推一次导致变动被吞掉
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

function updateWatchUI() {
  const list = (state.settings && state.settings.watchlist) || [];
  for (const card of view.querySelectorAll('.card[data-key], .fam-row[data-key]')) {
    const on = list.indexOf(card.dataset.key) >= 0;
    const star = card.querySelector('button.star');
    if (star) {
      star.classList.toggle('on', on);
      star.textContent = on ? '★' : '☆';
    }
  }
  const pill = document.getElementById('watch-count');
  if (pill) {
    pill.textContent = String(list.length);
    pill.classList.toggle('hidden', list.length === 0);
  }
  state.toolbar = null;
}

function updateSelectionUI() {
  for (const card of view.querySelectorAll('.card[data-key], .fam-row[data-key]')) {
    const on = state.selected.has(card.dataset.key);
    card.classList.toggle('selected', on);
    const cb = card.querySelector('input[type=checkbox]');
    if (cb && cb.checked !== on) cb.checked = on;
  }
  selCountEl.classList.toggle('hidden', state.selected.size === 0);
  selCountEl.classList.add('gray');
  selCountEl.textContent = String(state.selected.size);
}

// 筛选键白名单：显式列出，避免新增筛选条件时被静默丢弃
const FILTER_KEYS = ['openWeights', 'free', 'vision', 'scored', 'priced', 'watched', 'groupFamily', 'minCoverage', 'minHotness', 'vendor'];

const actions = {
  setFilter(patch) {
    const keys = Object.keys(patch);
    const queryOnly = keys.length > 0 && keys.every(k => k === 'query');
    if (!queryOnly) state.toolbar = null;
    if (patch.window !== undefined) {
      state.window = patch.window;
      persist({ radarWindow: patch.window });
      state.windowStrict = patch.windowStrict === undefined ? true : Boolean(patch.windowStrict);
    } else if (patch.windowStrict !== undefined) {
      state.windowStrict = Boolean(patch.windowStrict);
    }
    if (patch.sort) state.sort = patch.sort;
    if (patch.chartMetric) {
      state.chartMetric = patch.chartMetric;
      persist({ chartMetric: patch.chartMetric });
    }
    if (patch.timelineUnit || patch.timelineSpan) {
      if (patch.timelineUnit) state.timelineUnit = patch.timelineUnit;
      if (patch.timelineSpan) state.timelineSpan = Number(patch.timelineSpan);
      persist({ timelineUnit: state.timelineUnit, timelineSpan: state.timelineSpan });
    }
    if (patch.query !== undefined) state.query = patch.query;
    for (const k of FILTER_KEYS) if (patch[k] !== undefined) state.filters[k] = patch[k];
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
  async toggleWatch(key) {
    const list = new Set((state.settings.watchlist || []));
    const on = !list.has(key);
    if (on) list.add(key); else list.delete(key);
    // persist 是异步的：先让本地 state 生效，星标与角标才能立刻响应，避免"点了没反应"
    state.settings = { ...state.settings, watchlist: [...list] };
    updateWatchUI();
    await persist({ watchlist: [...list] });
    const m = state.models.find(x => x.key === key);
    toast(on ? '已关注 ' + ((m && m.name) || key) + '，价格 / 名次变动会提醒你' : '已取消关注');
    if (state.tab === 'watch') render();
  },
  async snapshotWatch() {
    const snap = buildWatchSnapshot(state.models, state.settings.watchlist, Date.now());
    await store.saveWatchSnapshot(snap);
    state.watchSnapshot = snap;
    state.watchDiff = diffWatch(snap, state.models, state.settings.watchlist, state.settings.watch, Date.now());
    toast('已记录 ' + Object.keys(snap.items).length + ' 个关注模型的当前指标为基准');
    render();
  },
  async clearWatch() {
    await persist({ watchlist: [] });
    state.watchDiff = null;
    render();
    toast('已清空关注');
  },
  toggleFamily(family) {
    const set = state.expandedFamilies || new Set();
    if (set.has(family)) set.delete(family); else set.add(family);
    state.expandedFamilies = set;
    render();
  },
  async toggleExpand(key) {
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
    // 没勾选就导出"雷达里实际显示的这批"，与列表（含自动放宽后的时间窗）保持一致
    const list = picked.length ? picked : sortModels(resolveRadarList(state.models, state).list, state.sort);
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'json') download('radarscope-' + stamp + '.json', modelsToJson(list), 'application/json');
    else if (kind === 'md') download('radarscope-' + stamp + '.md', modelsToMarkdown(list), 'text/markdown');
    else download('radarscope-' + stamp + '.csv', modelsToCsv(list), 'text/csv');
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
    download('radarscope-all-' + new Date().toISOString().slice(0, 10) + '.json', modelsToJson(state.models), 'application/json');
  },
  exportSettings() {
    download('radarscope-settings.json', JSON.stringify(state.settings, null, 2), 'application/json');
  },
  exportDiag() {
    const report = SOURCES.map(s => {
      const d = state.data[s.id] || {};
      const f = d.fetch || {};
      return { id: s.id, label: s.label, ok: Boolean(f.ok), error: f.error || null, at: f.at || 0, detail: f.detail || '', url: f.url || '', items: (d.items || []).length, preview: (d.preview || '').slice(0, 600) };
    });
    download('radarscope-diag.json', JSON.stringify({ generatedAt: Date.now(), version: chrome.runtime.getManifest().version, sources: report, counts: { models: state.models.length } }, null, 2), 'application/json');
  },
  async clearAll() {
    await store.clearAllData();
    state.selected.clear();
    await reload();
    render();
    toast('本地缓存已清空，点"刷新"重新抓取');
  },
  async aiTest() {
    const ai = state.settings.ai;
    if (!aiReady(ai)) {
      state.aiStatus = { ok: false, text: '先填 API 地址与模型名' };
      render();
      return;
    }
    state.aiStatus = { ok: true, text: '正在测试连接…' };
    render();
    // 必须在用户手势里同步发起授权，否则 chrome.permissions.request 会被拒
    const perm = await ensureHostPermission(ai.baseUrl);
    if (!perm.ok) {
      state.aiStatus = { ok: false, text: '✘ ' + perm.error };
      render();
      toast('需要授权访问 ' + perm.origin + ' 才能调用');
      return;
    }
    try {
      const r = await testConnection(ai);
      state.aiStatus = { ok: true, text: '✔ 连接正常：' + r.model + '，用时 ' + r.ms + 'ms，回复「' + r.reply + '」' };
      toast('AI 连接正常（' + r.ms + 'ms）');
    } catch (err) {
      const msg = friendlyError(err);
      state.aiStatus = { ok: false, text: '✘ ' + msg };
      toast('连接失败：' + msg);
    }
    render();
  },
  async aiDescribe(key) {
    const ai = state.settings.ai;
    const m = state.models.find(x => x.key === key);
    if (!m) return;
    if (!aiReady(ai)) {
      toast('先到"设置 → AI 接入"填 API 地址与模型名');
      return;
    }
    const perm = await ensureHostPermission(ai.baseUrl);
    if (!perm.ok) {
      state.aiStatus = { ok: false, text: '✘ ' + perm.error };
      render();
      return;
    }
    state.aiJob = { busy: true, done: 0, todo: 1 };
    state.aiStatus = { ok: true, text: '正在生成《' + m.name + '》的简介…' };
    render();
    try {
      const r = await describeOne(m, { ai, now: state.now });
      state.aiDescs = await store.setAiDesc(m.key, { text: r.text, model: r.model, at: Date.now() });
      state.aiStatus = { ok: true, text: '✔ 已生成《' + m.name + '》的 AI 简介' };
      toast('AI 简介已生成');
    } catch (err) {
      const msg = friendlyError(err);
      state.aiStatus = { ok: false, text: '✘ ' + msg };
      toast('生成失败：' + msg);
    }
    state.aiJob = { busy: false, done: 0, todo: 0 };
    render();
  },
  async aiDescribeList() {
    const ai = state.settings.ai;
    if (!aiReady(ai)) {
      state.tab = 'settings';
      render();
      toast('先到"设置 → AI 接入"填 API 地址与模型名');
      return;
    }
    const perm = await ensureHostPermission(ai.baseUrl);
    if (!perm.ok) {
      state.aiStatus = { ok: false, text: '✘ ' + perm.error };
      render();
      return;
    }
    const list = sortModels(resolveRadarList(state.models, state).list, state.sort);
    const limit = Math.max(1, Number(ai.batchLimit) || 20);
    const controller = new AbortController();
    state.aiAbort = controller;
    state.aiJob = { busy: true, done: 0, todo: Math.min(list.length, limit) };
    state.aiStatus = null;
    render();
    let lastRender = 0;
    let res;
    try {
      res = await describeModels(list, {
        ai,
        existing: state.aiDescs,
        limit,
        now: state.now,
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'done') state.aiDescs = { ...state.aiDescs, [ev.key]: ev.entry };
          state.aiJob = { ...state.aiJob, done: ev.done, todo: ev.todo };
          const t = Date.now();
          if (t - lastRender > 250) {
            lastRender = t;
            render();
          }
        }
      });
    } catch (err) {
      res = { done: [], failed: [{ error: friendlyError(err) }], skipped: 0, truncated: 0, todo: 0 };
    }
    if (res.done.length) {
      const map = { ...state.aiDescs };
      for (const d of res.done) map[d.key] = { text: d.text, model: d.model, at: d.at };
      state.aiDescs = await store.saveAiDescs(map);
    }
    state.aiJob = { busy: false, done: 0, todo: 0 };
    state.aiAbort = null;
    const parts = ['生成 ' + res.done.length + ' 条'];
    if (res.skipped) parts.push('跳过已有 ' + res.skipped + ' 条');
    if (res.cancelled) parts.push('已手动停止');
    else if (res.truncated) parts.push('剩余 ' + res.truncated + ' 条可再点一次');
    if (res.aborted) parts.push('连续失败已中止');
    if (res.failed.length) parts.push('失败 ' + res.failed.length + ' 条（' + res.failed[0].error + '）');
    state.aiStatus = { ok: res.failed.length === 0, text: (res.failed.length ? '✘ ' : '✔ ') + parts.join('，') };
    render();
    toast('AI 简介：' + parts.join('，'));
  },
  aiCancel() {
    if (state.aiAbort) state.aiAbort.abort();
    toast('已请求停止，当前这条结束后就停');
  },
  async aiClear() {
    const n = await store.clearAiDescs();
    state.aiDescs = {};
    state.aiStatus = n ? { ok: true, text: '已清空 ' + n + ' 条 AI 简介（下次会重新生成，注意 token 消耗）' } : null;
    render();
    toast('已清空 ' + n + ' 条 AI 简介');
  }
};

document.getElementById('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (!b) return;
  state.tab = b.dataset.tab;
  view.scrollTop = 0;
  if (window !== parent && location.protocol === 'chrome-extension:') {
    history.replaceState(null, '', '#' + state.tab);
    parent.history.replaceState(null, '', '#' + state.tab);
  }
  render();
});

refreshBtn.addEventListener('click', () => doRefresh(null, true));
document.getElementById('btn-tab').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('ui/hub.html#' + state.tab) });
});

window.addEventListener('resize', () => {
  if (state.tab === 'chart') render();
});

window.addEventListener('radar-visible', async () => {
  if (state.refreshing || state.tab === 'settings') return;
  await reload();
  updateWatchUI();
  render();
});

async function init() {
  const params = new URLSearchParams(location.search);
  const hash = (location.hash || '').replace('#', '');
  state.tab = params.get('tab') || hash || 'radar';
  if (window === window.top && location.protocol === 'chrome-extension:') {
    location.replace(chrome.runtime.getURL('ui/hub.html#' + state.tab));
    return;
  }
  await reload();
  updateWatchUI();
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
  if (need.length) {
    if (window === window.top) return doRefresh(need, false);
    state.refreshing = true;
    state.progress = [];
    render();
    try {
      await chrome.runtime.sendMessage({ type: 'refresh' });
      await reload();
    } finally {
      state.refreshing = false;
      render();
    }
  }
}

init().catch((err) => {
  view.textContent = '';
  view.appendChild(h('div', { class: 'empty' }, [
    h('div', { text: '初始化失败：' + String((err && err.message) || err) }),
    h('div', { class: 'small muted', text: '可以尝试在"设置"里清空缓存，或重新加载扩展。' })
  ]));
  toast('初始化失败：' + String((err && err.message) || err));
});
