import { refreshAll, loadMerged, pickNewModels, commitSeen } from '../lib/pipeline.js';
import * as store from '../lib/store.js';

const ALARM = 'llm-radar-refresh';
const NOTIFY_LIMIT = 3;

async function updateBadge(count) {
  await store.setBadge(count);
  try {
    await chrome.action.setBadgeBackgroundColor({ color: count ? '#e5484d' : '#3b82f6' });
    await chrome.action.setBadgeText({ text: count ? String(count) : '' });
  } catch (e) {
    /* ignore */
  }
}

async function scheduleAlarm() {
  const settings = await store.getSettings();
  const minutes = Math.max(15, Number(settings.refreshMinutes) || 180);
  await chrome.alarms.create(ALARM, { periodInMinutes: minutes, delayInMinutes: 1 });
  return minutes;
}

async function runRefresh(force, sources) {
  const settings = await store.getSettings();
  const results = await refreshAll({ force, sources, settings });
  const { models } = await loadMerged({ settings });
  const found = await pickNewModels(models, { settings });
  await commitSeen(models);
  if (!found.isFirstRun && settings.notify.enabled && found.alertable.length) {
    const top = found.alertable.sort((a, b) => b.hotness.score - a.hotness.score).slice(0, NOTIFY_LIMIT);
    const lines = top.map(m => m.name + '（热度 ' + m.hotness.score + (m.price.blended !== null ? '，$' + m.price.blended + '/1M' : '') + '）');
    chrome.notifications.create('llm-radar-' + Date.now(), {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/icons/icon128.png'),
      title: '发现 ' + found.alertable.length + ' 个高热度新模型',
      message: lines.join('\n'),
      contextMessage: 'LLM Radar 每 ' + settings.refreshMinutes + ' 分钟自动更新'
    });
  }
  const badge = found.isFirstRun ? 0 : found.alertable.length;
  await updateBadge(badge);
  return { results, total: models.length, newCount: found.all.length, alertable: found.alertable.length, firstRun: found.isFirstRun };
}

chrome.runtime.onInstalled.addListener(async () => {
  await scheduleAlarm();
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
  runRefresh(false).catch(() => {});
});

chrome.runtime.onStartup.addListener(async () => {
  await scheduleAlarm();
  runRefresh(false).catch(() => {});
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) runRefresh(false).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (!msg || !msg.type) return sendResponse({ ok: false, error: 'bad message' });
      if (msg.type === 'refresh') {
        const out = await runRefresh(Boolean(msg.force), msg.sources);
        return sendResponse({ ok: true, ...out });
      }
      if (msg.type === 'schedule') {
        const minutes = await scheduleAlarm();
        return sendResponse({ ok: true, minutes });
      }
      if (msg.type === 'markViewed') {
        await store.saveMeta({ lastViewAt: Date.now() });
        await updateBadge(0);
        return sendResponse({ ok: true });
      }
      if (msg.type === 'openTab') {
        const url = chrome.runtime.getURL('ui/app.html' + (msg.hash || ''));
        await chrome.tabs.create({ url });
        return sendResponse({ ok: true });
      }
      return sendResponse({ ok: false, error: 'unknown type' });
    } catch (err) {
      return sendResponse({ ok: false, error: String((err && err.message) || err) });
    }
  })();
  return true;
});

chrome.notifications.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('ui/app.html#radar') });
});
