import test from 'node:test';
import assert from 'node:assert/strict';
import { installFetch, installChrome, fixture, fixtureJson, fixtureBytes } from './helpers.mjs';

const md = await fixtureJson('modelsdev.json');
const or = await fixtureJson('openrouter.json');
const hf = await fixtureJson('hf_models.json');
const orank = await fixtureJson('orank.json');
const lbTable = await fixture('livebench_table.csv');
const lbCats = await fixture('livebench_categories.json');
const epochCsv = await fixture('epoch_notable.csv');
const lbIndex = await fixtureJson('livebench_index.json');
const arena = await fixtureJson('arena_best.json').catch(() => null);

installFetch([
  [ /models\.dev/, { body: JSON.stringify(md) } ],
  [ /openrouter\.ai\/api\/v1\/models/, { body: JSON.stringify(or) } ],
  [ /rankings/, { body: JSON.stringify(orank) } ],
  [ /hf-mirror\.com\/api\/datasets/, { body: JSON.stringify([{ type: 'file', path: 'text/latest-00000-of-00001.parquet' }]) } ],
  [ /resolve\/main\/text\/latest/, { body: await fixtureBytes('lmarena.parquet'), type: 'application/octet-stream' } ],
  [ /resolve\/main\/vision\/latest/, { body: await fixtureBytes('lmarena_vision.parquet'), type: 'application/octet-stream' } ],
  [ /hf-mirror\.com/, { body: JSON.stringify(hf) } ],
  [ /livebench\.ai\/$/, { body: lbIndex.html, type: 'text/html' } ],
  [ /main\.[a-z0-9]+\.js/, { body: 'const pe=["2025-05-30","2026-06-25"];' } ],
  [ /categories_/, { body: lbCats } ],
  [ /livebench\.ai\/table_/, { body: lbTable, type: 'text/csv' } ],
  [ /epoch\.ai\//, { body: epochCsv, type: 'text/csv' } ]
]);

installChrome();
const storage = globalThis.chrome.storage.local;

const captured = { listeners: {}, alarms: [], badges: [], notifications: [], tabs: [], panelBehavior: null };
globalThis.chrome.runtime = {
  getURL: (p) => 'chrome-extension://testid/' + p,
  getManifest: () => ({ version: '0.1.0' }),
  onInstalled: { addListener: (f) => captured.listeners.installed = f },
  onStartup: { addListener: (f) => captured.listeners.startup = f },
  onMessage: { addListener: (f) => captured.listeners.message = f }
};
globalThis.chrome.alarms = {
  create: async (name, info) => captured.alarms.push({ name, info }),
  onAlarm: { addListener: (f) => captured.listeners.alarm = f }
};
globalThis.chrome.action = {
  setBadgeText: async (o) => captured.badges.push(o.text),
  setBadgeBackgroundColor: async () => {}
};
globalThis.chrome.notifications = {
  create: (id, opts) => { captured.notifications.push(opts); return id; },
  onClicked: { addListener: (f) => captured.listeners.notifClick = f }
};
globalThis.chrome.sidePanel = { setPanelBehavior: async (o) => { captured.panelBehavior = o; } };
globalThis.chrome.tabs = { create: async (o) => captured.tabs.push(o) };

await import('../extension/background/service-worker.js');
const store = await import('../extension/lib/store.js');

async function waitFor(fn, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await fn();
    if (v) return v;
    await new Promise(r => setTimeout(r, 50));
  }
  return null;
}

function sendMessage(msg) {
  return new Promise((resolve) => {
    const ret = captured.listeners.message(msg, {}, resolve);
    assert.equal(ret, true, '异步 sendResponse 必须返回 true');
  });
}

test('安装事件：注册闹钟、设置侧栏行为、首轮抓取并设置角标', async () => {
  assert.ok(captured.listeners.installed, '应注册 onInstalled');
  assert.ok(captured.listeners.alarm, '应注册 alarms.onAlarm');
  assert.ok(captured.listeners.message, '应注册 onMessage');
  await captured.listeners.installed();
  assert.equal(captured.panelBehavior.openPanelOnActionClick, true);
  assert.equal(captured.alarms.length >= 1, true, '应创建定时闹钟');
  assert.equal(captured.alarms[0].info.periodInMinutes, 180);
  const total = await waitFor(async () => {
    const badge = await store.getBadge();
    const meta = await store.getMeta();
    return meta.lastRefreshAt ? meta : null;
  });
  assert.ok(total, '首轮抓取应落库');
  const data = await store.getAllSourceData();
  assert.ok(Object.keys(data).length >= 5, '已抓取源数 ' + Object.keys(data).length);
  assert.equal(captured.notifications.length, 0, '首次安装不应弹通知（只登记不打扰）');
  const meta = await store.getMeta();
  assert.ok(meta.knownKeys.length > 20, '应记录已知模型 keys，实际 ' + meta.knownKeys.length);
  assert.equal(captured.badges[captured.badges.length - 1], '', '首次安装角标应为空');
});

test('闹钟触发：缓存新鲜时不再发网络请求，仍完成 diff', async () => {
  const calls = installFetch([[ /./, { status: 500, body: 'should not be called' } ]]);
  await captured.listeners.alarm({ name: 'llm-radar-refresh' });
  const done = await waitFor(async () => {
    const m = await store.getMeta();
    return m.lastRefreshAt > 0 ? m : null;
  });
  assert.ok(done);
  assert.equal(calls.length, 0, 'TTL 内不应重复抓取，实际请求 ' + calls.length);
  assert.equal(captured.notifications.length, 0, '没有新模型时不应通知');
});

test('手动消息：refresh / schedule / markViewed / openTab', async () => {
  const r1 = await sendMessage({ type: 'refresh', force: false });
  assert.equal(r1.ok, true);
  assert.ok(r1.total > 20, '应返回模型总数，实际 ' + r1.total);
  const r2 = await sendMessage({ type: 'schedule' });
  assert.equal(r2.ok, true);
  assert.equal(r2.minutes, 180);
  await store.setBadge(3);
  const r3 = await sendMessage({ type: 'markViewed' });
  assert.equal(r3.ok, true);
  assert.equal(await store.getBadge(), 0, 'markViewed 应清零角标');
  const r4 = await sendMessage({ type: 'openTab', hash: '#chart' });
  assert.equal(r4.ok, true);
  assert.ok(captured.tabs[0].url.endsWith('#chart'));
  const r5 = await sendMessage({ type: 'nope' });
  assert.equal(r5.ok, false);
});

test('发现达标新模型时弹出通知并设置未读角标', async () => {
  captured.notifications.length = 0;
  captured.badges.length = 0;
  const settings = await store.getSettings();
  settings.enabled.huggingface = true;
  settings.notify = { ...settings.notify, enabled: true, minHotness: 0, onlyOpenWeights: false, vendors: [], includeKeywords: '' };
  settings.refreshMinutes = 180;
  await store.saveSettings(settings);
  const hfData = await store.getSourceData('huggingface');
  hfData.items = [...hfData.items, {
    source: 'huggingface', sid: 'future-lab/Brand-New-9B', id: 'future-lab/Brand-New-9B', stem: 'brand-new-9b',
    name: 'Brand-New-9B', vendor: 'openai', releasedAt: Date.now(), releaseKind: 'repo-created', openWeights: true,
    popularity: { hfTrending: 4000, hfLikes: 9000, hfDownloads: 900000 }, meta: { hfRepo: 'future-lab/Brand-New-9B' }
  }];
  await storage.set({ 'src.huggingface': hfData });
  const r = await sendMessage({ type: 'refresh', force: false });
  assert.equal(r.ok, true);
  assert.ok(r.alertable >= 1, '应识别出达标新模型，实际 ' + r.alertable);
  await waitFor(() => Promise.resolve(captured.notifications.length > 0));
  assert.equal(captured.notifications.length, 1, '应恰好弹一次通知');
  assert.ok(captured.notifications[0].title.includes('新模型'), captured.notifications[0].title);
  assert.ok(captured.notifications[0].message.includes('Brand-New-9B'), captured.notifications[0].message);
  assert.ok(String(captured.badges[captured.badges.length - 1]).length > 0, '角标应显示未读数');
});

async function injectNewModel(id, vendor, name) {
  const hfData = await store.getSourceData('huggingface');
  hfData.items = [...hfData.items, {
    source: 'huggingface', sid: id, id, stem: id.split('/')[1].toLowerCase(),
    name, vendor, releasedAt: Date.now(), releaseKind: 'repo-created', openWeights: true,
    popularity: { hfTrending: 9000, hfLikes: 9000, hfDownloads: 500000 }, meta: { hfRepo: id }
  }];
  await storage.set({ 'src.huggingface': hfData });
}

test('提醒规则：厂商白名单 / 关键词 / 开关', async () => {
  const settings = await store.getSettings();
  captured.notifications.length = 0;

  await store.saveSettings({ notify: { ...settings.notify, enabled: true, minHotness: 0, vendors: ['qwen'], includeKeywords: '' } });
  await injectNewModel('other/Another-New-7B', 'meta', 'Another-New-7B');
  const r1 = await sendMessage({ type: 'refresh', force: false });
  assert.equal(r1.alertable, 0, '厂商不在白名单内时不应进入提醒队列');
  assert.equal(captured.notifications.length, 0);

  await store.saveSettings({ notify: { ...settings.notify, enabled: true, minHotness: 0, vendors: ['meta'], includeKeywords: '' } });
  await injectNewModel('other/Second-New-7B', 'meta', 'Second-New-7B');
  const r2 = await sendMessage({ type: 'refresh', force: false });
  assert.ok(r2.alertable >= 1, '白名单命中应进入提醒队列，实际 ' + r2.alertable);
  await waitFor(() => Promise.resolve(captured.notifications.length > 0));
  assert.equal(captured.notifications.length, 1);
  assert.ok(captured.notifications[0].message.includes('Second-New-7B'));

  await store.saveSettings({ notify: { ...settings.notify, enabled: true, minHotness: 0, vendors: [], includeKeywords: 'zzz-never-match' } });
  await injectNewModel('other/Third-New-7B', 'meta', 'Third-New-7B');
  const r3 = await sendMessage({ type: 'refresh', force: false });
  assert.equal(r3.alertable, 0, '关键词不匹配时不应提醒');
  await new Promise(res => setTimeout(res, 150));
  assert.equal(captured.notifications.length, 1, '不应新增通知');
});

test('关闭提醒后不再弹通知', async () => {
  captured.notifications.length = 0;
  const settings = await store.getSettings();
  await store.saveSettings({ notify: { ...settings.notify, enabled: false, vendors: [], includeKeywords: '' } });
  await injectNewModel('other/Fourth-New-7B', 'meta', 'Fourth-New-7B');
  const r = await sendMessage({ type: 'refresh', force: false });
  assert.ok(r.alertable >= 1, '应识别出达标新模型，实际 ' + r.alertable);
  await new Promise(res => setTimeout(res, 200));
  assert.equal(captured.notifications.length, 0);
});

test('刷新间隔变更后闹钟随之更新', async () => {
  captured.alarms.length = 0;
  await store.saveSettings({ refreshMinutes: 30 });
  const r = await sendMessage({ type: 'schedule' });
  assert.equal(r.minutes, 30);
  assert.equal(captured.alarms[captured.alarms.length - 1].info.periodInMinutes, 30);
  await store.saveSettings({ refreshMinutes: 5 });
  const r2 = await sendMessage({ type: 'schedule' });
  assert.equal(r2.minutes, 15, '过小的间隔应被钳制到 15 分钟');
});
