import test from 'node:test';
import assert from 'node:assert/strict';
import { modelsToCsv, modelsToMarkdown, modelsToJson } from '../extension/lib/export.js';

const model = {
  key: 'gpt-5.2', name: 'GPT-5.2, "mini"', vendor: 'openai', releasedAt: Date.UTC(2026, 8, 20),
  openWeights: false, context: 400000, maxOutput: null, price: { prompt: 1.25, completion: 10, blended: 3.44, cacheRead: null, free: false },
  quality: { aaIndex: 65, lbAvg: 60, arenaElo: 1440 }, popularity: { hfTrending: 0, hfLikes: 10, orTokens: 5e10 },
  hotness: { score: 71.2, coverage: 85, parts: [] }, qualityScore: 0.92, sources: ['modelsdev', 'openrouter'],
  modalities: { input: ['text'], output: ['text'] }, ids: ['gpt-5.2'], confidence: 'verified', links: []
};

test('CSV 导出正确转义引号与逗号', () => {
  const csv = modelsToCsv([model]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(csv.includes('"GPT-5.2, ""mini"""'));
  assert.ok(lines[1].startsWith('"GPT-5.2, ""mini"""'));
});

test('Markdown 导出转义竖线', () => {
  const md = modelsToMarkdown([{ ...model, name: 'a|b' }]);
  assert.ok(md.includes('a\\|b'));
  assert.ok(md.split('\n')[0].startsWith('| 模型 |'));
  assert.equal(md.split('\n').length, 3);
});

test('JSON 导出保留关键字段且可序列化', () => {
  const parsed = JSON.parse(modelsToJson([model]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].price.prompt, 1.25);
  assert.equal(parsed[0].vendorLabel, 'OpenAI');
  assert.deepEqual(parsed[0].sources, ['modelsdev', 'openrouter']);
  assert.equal(parsed[0].hotness.score, 71.2);
});
