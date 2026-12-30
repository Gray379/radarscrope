import { refreshAll, loadMerged, pickNewModels, commitSeen } from '../lib/pipeline.js';
import * as store from '../lib/store.js';
import { diffWatch, watchSummaryLines } from '../lib/watch.js';

import { readRadars, paintBadge } from './radars.js';
import { runCompetition, resumeCompetition, stopCompetition } from '../competition/worker.js';
import { setModelSignal } from '../lib/http.js';

const ALARM = 'llm-radar-refresh';
const NOTIFY_LIMIT = 3;
const CONTEST = 'competition-refresh';
let modelTask;
let modelSession = new AbortController();
setModelSignal(modelSession.signal);

async function updateBadge(count) {
  await store.setBadge(count);
  await paintBadge();
}

async function scheduleAlarm() {
  const settings = await store.getSettings();
  const minutes = Math.max(15, Number(settings.refreshMinutes) || 180);
  await chrome.alarms.create(ALARM, { periodInMinutes: minutes, delayInMinutes: 1 });
  return minutes;
}

async function runRefresh(force, sources, signal) {
  const settings = await store.getSettings();
  const results = await refreshAll({ force, sources, settings, signal });
  if (signal.aborted) return;
  const { models } = await loadMerged({ settings });
  const found = await pickNewModels(models, { settings });
  if (signal.aborted) return;
  await commitSeen(models);
  if (signal.aborted) return;
  if (!found.isFirstRun && settings.notify.enabled && found.alertable.length) {
    const top = found.alertable.sort((a, b) => b.hotness.score - a.hotness.score).slice(0, NOTIFY_LIMIT);
    const lines = top.map(m => m.name + '（热度 ' + m.hotness.score + (m.price.blended !== null ? '，$' + m.price.blended + '/1M' : '') + '）');
    chrome.notifications.create('llm-radar-' + Date.now(), {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/icons/icon128.png'),
      title: '发现 ' + found.alertable.length + ' 个高热度新模型',
      message: lines.join('\n'),
      contextMessage: 'RadarScope 每 ' + settings.refreshMinutes + ' 分钟自动更新'
    });
  }
  // 关注清单：和上次基准比，价格 / Arena 名次 / 分类分变动够大就提醒
  const watchKeys = settings.watchlist || [];
  let watchChanges = 0;
  if (watchKeys.length) {
    const prevSnap = await store.getWatchSnapshot();
    const wDiff = diffWatch(prevSnap, models, watchKeys, settings.watch, Date.now());
    watchChanges = prevSnap ? wDiff.changed.length : 0;
    await store.saveWatchSnapshot(wDiff.snapshot);
    if (!signal.aborted && watchChanges && settings.notify.enabled) {
      chrome.notifications.create('llm-radar-watch-' + Date.now(), {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('assets/icons/icon128.png'),
        title: '关注的 ' + watchChanges + ' 个模型有变动',
        message: watchSummaryLines(wDiff, 3).join('\n'),
        contextMessage: '价格 / Arena 名次 / 分类分变动'
      });
    }
  }

  const badge = found.isFirstRun ? 0 : found.alertable.length;
  if (!signal.aborted) await updateBadge(badge);
  return { results, total: models.length, newCount: found.all.length, alertable: found.alertable.length, watchChanges, firstRun: found.isFirstRun };
}


function refreshModel(force = false, sources) {
  if (modelSession.signal.aborted) return Promise.resolve();
  if (!modelTask) {
    modelTask = runRefresh(force, sources, modelSession.signal).finally(() => { modelTask = null; });
  }
  return modelTask;
}

async function configure(key, enabled) {
  const isModel = key === 'model';
  if (!enabled) {
    if (isModel) {
      modelSession.abort();
      await modelTask?.catch(() => {});
    } else {
      await stopCompetition();
    }
    await chrome.alarms.clear(isModel ? ALARM : CONTEST);
    for (const id of Object.keys(await chrome.notifications.getAll())) {
      if (id.startsWith(isModel ? 'llm-radar-' : 'competition-')) await chrome.notifications.clear(id);
    }
    return;
  }
  if (isModel) {
    if (modelSession.signal.aborted) {
      modelSession = new AbortController();
      setModelSignal(modelSession.signal);
    }
    await scheduleAlarm();
    refreshModel().catch(console.warn);
  } else {
    resumeCompetition();
    await chrome.alarms.create(CONTEST, { periodInMinutes: 30 });
    runCompetition().catch(console.warn);
  }
}

// Serialize changes from side panel and tabs without waiting on long network runs.
let pending = Promise.resolve();
function serialize(fn) {
  const next = pending.then(fn);
  pending = next.catch(() => {});
  return next;
}

function startup() {
  return serialize(async () => {
    const state = await readRadars();
    await configure('model', state.model);
    await configure('competition', state.competition);
    await paintBadge();
  });
}
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.warn);
  await startup();
});
chrome.runtime.onStartup.addListener(() => startup().catch(console.warn));
chrome.alarms.onAlarm.addListener(async ({ name }) => {
  await pending;
  const state = await readRadars();
  if (name === ALARM && state.model) await refreshModel();
  if (name === CONTEST && state.competition) await runCompetition();
});

async function handle(msg) {
  if (!msg?.type) throw Error('bad message');
  if (msg.type === 'toggleRadar') {
    return serialize(async () => {
      const { key, enabled } = msg;
      if (!['model', 'competition'].includes(key) || typeof enabled !== 'boolean') throw Error('开关参数无效');
      const radars = await readRadars();
      if (radars[key] !== enabled) {
        radars[key] = enabled;
        await chrome.storage.local.set({ radars });
        await configure(key, enabled);
        await paintBadge();
      }
      return { radars };
    });
  }
  await pending;
  const state = await readRadars();
  if (msg.type === 'openTab') {
    await chrome.tabs.create({ url: chrome.runtime.getURL('ui/hub.html' + (msg.hash || '')) });
    return;
  }
  if (msg.type === 'competition') {
    if (!state.competition) return { disabled: true };
    await runCompetition(msg.action, msg.source);
    return;
  }
  if (!state.model) return { disabled: true };
  if (msg.type === 'refresh') return refreshModel(Boolean(msg.force), msg.sources);
  if (msg.type === 'schedule') return { minutes: await scheduleAlarm() };
  if (msg.type === 'markViewed') {
    await store.saveMeta({ lastViewAt: Date.now() });
    await updateBadge(0);
    return;
  }
  throw Error('unknown type');
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  handle(msg).then(result => reply({ ok: true, ...result }), err => reply({ ok: false, error: err.message }));
  return true;
});

chrome.notifications.onClicked.addListener(async id => {
  const state = await readRadars();
  const contest = id.startsWith('competition-');
  if (contest ? state.competition : state.model) {
    const hash = contest ? 'competition/inbox' : id.startsWith('llm-radar-watch-') ? 'watch' : 'radar';
    await chrome.tabs.create({ url: chrome.runtime.getURL('ui/hub.html#' + hash) });
  }
  await chrome.notifications.clear(id);
});
