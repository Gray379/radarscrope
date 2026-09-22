import test from 'node:test';
import assert from 'node:assert/strict';
import { installFetch, installChrome, fixture, fixtureJson, fixtureBytes } from './helpers.mjs';

installChrome();
const md = await fixtureJson('modelsdev.json');
const or = await fixtureJson('openrouter.json');
const hf = await fixtureJson('hf_models.json');
const orank = await fixtureJson('orank.json');
const lbTable = await fixture('livebench_table.csv');
const lbCats = await fixture('livebench_categories.json');
const epochCsv = await fixture('epoch_notable.csv');
const lbIndex = await fixtureJson('livebench_index.json');
const lbParquet = await fixtureBytes('lmarena.parquet');

const routes = [
  [ /models\.dev/, { body: JSON.stringify(md) } ],
  [ /openrouter\.ai\/api\/v1\/models/, { body: JSON.stringify(or) } ],
  [ /rankings/, { body: JSON.stringify(orank) } ],
  [ /hf-mirror\.com\/api\/datasets/, { body: JSON.stringify([{ type: 'file', path: 'text/latest-00000-of-00001.parquet' }]) } ],
  [ /resolve\/main\/text\/latest/, { body: lbParquet, type: 'application/octet-stream' } ],
  [ /resolve\/main\/vision\/latest/, { body: await fixtureBytes('lmarena_vision.parquet'), type: 'application/octet-stream' } ],
  [ /hf-mirror\.com/, { body: JSON.stringify(hf) } ],
  [ /livebench\.ai\/$/, { body: lbIndex.html, type: 'text/html' } ],
  [ /main\.[a-z0-9]+\.js/, { body: 'const pe=["2025-05-30","2026-06-25"];' } ],
  [ /categories_/, { body: lbCats } ],
  [ /livebench\.ai\/table_.*\.csv/, { body: lbTable, type: 'text/csv' } ],
  [ /epoch\.ai\//, { body: epochCsv, type: 'text/csv' } ]
];

const { refreshAll, loadMerged, refreshSource, pickNewModels, commitSeen } = await import('../extension/lib/pipeline.js');
const store = await import('../extension/lib/store.js');

test('全链路：抓取 → 归一化 → 合并 → 打分', async () => {
  installFetch(routes);
  const settings = await store.getSettings();
  settings.aaApiKey = '';
  const results = await refreshAll({ force: true, settings });
  const ok = results.filter(r => r.ok);
  assert.equal(ok.length, results.length, '所有启用的数据源都应成功: ' + JSON.stringify(results.filter(r => !r.ok)));
  const { models } = await loadMerged({ settings });
  assert.ok(models.length > 50, '合并后模型数 ' + models.length);
  const multi = models.filter(m => m.sources.length >= 2);
  assert.ok(multi.length > 3, '应存在跨源合并的模型，实际 ' + multi.length);
  const priced = models.filter(m => m.price.blended !== null);
  assert.ok(priced.length > 10);
  assert.ok(priced.every(m => m.price.blended >= 0));
  const sorted = [...models].sort((a, b) => b.hotness.score - a.hotness.score);
  assert.ok(sorted[0].hotness.score > 40, '榜首热度应显著，实际 ' + sorted[0].hotness.score);
  assert.ok(sorted.every(m => m.hotness.score >= 0 && m.hotness.score <= 100));
});

test('增量刷新：缓存新鲜时跳过抓取', async () => {
  const calls = installFetch(routes);
  const settings = await store.getSettings();
  const r = await refreshSource('epoch', { force: false, settings });
  assert.equal(r.skipped, true);
  assert.equal(calls.length, 0);
});

test('新模型检测：首次运行不打扰，第二次能识别新增', async () => {
  const settings = await store.getSettings();
  const { models } = await loadMerged({ settings });
  const first = await pickNewModels(models, { settings });
  assert.equal(first.isFirstRun, true, '首次运行应标记为 firstRun（后台据此跳过通知）');
  assert.ok(first.all.length > 0, '首次运行所有模型都算新发现');
  assert.ok(first.alertable.every(m => m.hotness.score >= settings.notify.minHotness));
  await commitSeen(models);
  const second = await pickNewModels(models, { settings });
  assert.equal(second.isFirstRun, false);
  assert.equal(second.all.length, 0, '已登记过的不应再算新模型');
  const extra = [...models, { ...models[0], key: 'brand-new-model', name: 'Brand New', hotness: { score: 99, coverage: 100, parts: [] }, price: { blended: 1 }, openWeights: true, vendor: 'openai' }];
  const third = await pickNewModels(extra, { settings });
  assert.equal(third.all.length, 1);
  assert.equal(third.alertable.length, 1);
  const fourth = await pickNewModels(extra, { settings: { ...settings, notify: { ...settings.notify, minHotness: 100 } } });
  assert.equal(fourth.all.length, 1);
  assert.equal(fourth.alertable.length, 0, '低于阈值不应提醒');
});

test('数据源失败时保留旧数据并记录错误', async () => {
  installFetch([[ /epoch\.ai\//, { status: 503, body: 'unavailable' } ]]);
  const settings = await store.getSettings();
  const r = await refreshSource('epoch', { force: true, settings });
  assert.equal(r.ok, false);
  const stored = await store.getSourceData('epoch');
  assert.ok(stored.items.length > 0, '旧数据应保留');
  assert.equal(stored.fetch.ok, false);
  assert.ok(stored.fetch.error.includes('503'));
});

test('禁用数据源后不再抓取', async () => {
  const calls = installFetch(routes);
  const settings = await store.getSettings();
  settings.enabled.huggingface = false;
  const results = await refreshAll({ force: true, settings });
  assert.ok(!results.some(r => r.id === 'huggingface'));
  assert.ok(!calls.some(u => u.includes('hf-mirror') && u.includes('/api/models')));
});
