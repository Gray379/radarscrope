import test from 'node:test';
import assert from 'node:assert/strict';
import { installChrome } from './helpers.mjs';

installChrome();

const store = await import('../extension/lib/store.js');
const { defaultSettings } = await import('../extension/lib/config.js');

test('设置默认值：AI 接入为空、列表放宽阈值为 10', () => {
  const def = defaultSettings();
  assert.deepEqual(def.ai, { baseUrl: '', apiKey: '', model: '', batchLimit: 20 });
  assert.equal(def.autoWidenMin, 10);
});

test('saveSettings：局部 ai 补丁不会冲掉其它 ai 字段', async () => {
  await store.saveSettings({ ai: { baseUrl: 'https://api.deepseek.com/v1' } });
  await store.saveSettings({ ai: { model: 'deepseek-chat' } });
  await store.saveSettings({ ai: { apiKey: 'sk-x' } });
  const s = await store.getSettings();
  assert.deepEqual(s.ai, { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-x', model: 'deepseek-chat', batchLimit: 20 });
});

test('saveSettings：并发写入被串行化，不会互相覆盖', async () => {
  await Promise.all([
    store.saveSettings({ ai: { baseUrl: 'https://api.openai.com/v1' } }),
    store.saveSettings({ ai: { model: 'gpt-4o-mini' } }),
    store.saveSettings({ autoWidenMin: 0 }),
    store.saveSettings({ ai: { apiKey: 'sk-y' } })
  ]);
  const s = await store.getSettings();
  assert.equal(s.ai.baseUrl, 'https://api.openai.com/v1');
  assert.equal(s.ai.model, 'gpt-4o-mini');
  assert.equal(s.ai.apiKey, 'sk-y');
  assert.equal(s.autoWidenMin, 0);
  await store.saveSettings({ autoWidenMin: 10 });
});

test('saveSettings：notify / enabled 也是键级合并', async () => {
  const before = await store.getSettings();
  await store.saveSettings({ notify: { minHotness: 70 } });
  await store.saveSettings({ enabled: { lmarena: false } });
  const s = await store.getSettings();
  assert.equal(s.notify.minHotness, 70);
  assert.equal(s.notify.enabled, before.notify.enabled, '局部 notify 补丁保留其它键');
  assert.equal(s.enabled.lmarena, false);
  assert.equal(s.enabled.openrouter, before.enabled.openrouter, '局部 enabled 补丁保留其它键');
  await store.saveSettings({ enabled: { lmarena: true } });
});

test('AI 简介缓存：写入、读取、清空与容量上限', async () => {
  assert.deepEqual(await store.getAiDescs(), {});
  assert.equal(await store.clearAiDescs(), 0);

  await store.setAiDesc('gpt-5-2', { text: '第一条', model: 'deepseek-chat', at: 1000 });
  await store.setAiDesc('claude-4', { text: '第二条', model: 'deepseek-chat', at: 2000 });
  let all = await store.getAiDescs();
  assert.equal(Object.keys(all).length, 2);
  assert.equal(all['gpt-5-2'].text, '第一条');

  const saved = await store.saveAiDescs({ ...all, 'glm-5': { text: '第三条', at: 3000 } });
  assert.equal(Object.keys(saved).length, 3);

  const big = {};
  for (let i = 0; i < store.AI_DESC_LIMIT + 25; i++) big['m' + i] = { text: 't' + i, at: i };
  const capped = await store.saveAiDescs(big);
  assert.equal(Object.keys(capped).length, store.AI_DESC_LIMIT);
  assert.ok(!capped.m0, '最旧的条目被淘汰');
  assert.ok(capped['m' + (store.AI_DESC_LIMIT + 24)], '最新的条目保留');

  assert.equal(await store.clearAiDescs(), store.AI_DESC_LIMIT);
  assert.deepEqual(await store.getAiDescs(), {});
});

test('clearAllData 只清数据源与元信息，AI 简介要手动清', async () => {
  await store.saveSourceData('openrouter', { items: [1, 2, 3], fetch: { ok: true, at: Date.now() } });
  await store.saveMeta({ lastRefreshAt: 123 });
  await store.setAiDesc('keep-me', { text: '保留我', at: 1 });
  const removed = await store.clearAllData();
  assert.ok(removed >= 2, '清掉了 src.* 与 meta');
  assert.equal(await store.getSourceData('openrouter'), null);
  assert.equal((await store.getAiDescs())['keep-me'].text, '保留我');
  await store.clearAiDescs();
});
