import fs from 'node:fs/promises';
import path from 'node:path';
import { csvObjects, toCsv } from '../extension/lib/util.js';

const OUT = path.resolve('tests/fixtures');
await fs.mkdir(OUT, { recursive: true });

async function get(url, headers) {
  const res = await fetch(url, { headers, redirect: 'follow' });
  if (!res.ok) throw new Error(url + ' → HTTP ' + res.status);
  return await res.text();
}

async function writeJson(name, obj) {
  const text = JSON.stringify(obj);
  await fs.writeFile(path.join(OUT, name), text);
  console.log(name, (text.length / 1024).toFixed(0) + 'KB');
}

const orText = await get('https://openrouter.ai/api/v1/models');
const or = JSON.parse(orText);
const orTrim = { data: or.data.slice(0, 30) };
const freeOne = or.data.find(m => /:free$/.test(m.id));
if (freeOne && !orTrim.data.some(m => m.id === freeOne.id)) orTrim.data.push(freeOne);
await writeJson('openrouter.json', orTrim);

const md = JSON.parse(await get('https://models.dev/api.json'));
const keepProviders = ['openai', 'anthropic', 'google', 'deepseek', 'zhipuai', 'xiaomi', 'alibaba', 'huggingface', 'nano-gpt'];
const mdTrim = {};
for (const pid of keepProviders) {
  const p = md[pid];
  if (!p) continue;
  const models = {};
  const keys = Object.keys(p.models).slice(0, 12);
  for (const k of keys) models[k] = p.models[k];
  mdTrim[pid] = { ...p, models };
}
await writeJson('modelsdev.json', mdTrim);

const hf = JSON.parse(await get('https://hf-mirror.com/api/models?sort=trendingScore&direction=-1&limit=60'));
const noisy = [
  { _id: 'x1', id: 'spamuser/experiment-quant-gguf', likes: 0, trendingScore: 3, downloads: 12, tags: ['text-generation', 'transformers'], pipeline_tag: 'text-generation', createdAt: '2026-09-20T00:00:00.000Z' },
  { _id: 'x2', id: 'spamuser/my-cool-finetune', likes: 1, trendingScore: 0, downloads: 200, tags: ['text-generation'], pipeline_tag: 'text-generation', createdAt: '2026-09-19T00:00:00.000Z' },
  { _id: 'x3', id: 'someone/bert-classifier', likes: 500, trendingScore: 200, downloads: 100000, tags: ['text-classification'], pipeline_tag: 'text-classification', createdAt: '2026-09-18T00:00:00.000Z' }
];
await writeJson('hf_models.json', [...hf.slice(0, 24), ...noisy]);

const orank = JSON.parse(await get('https://openrouter.ai/api/frontend/v1/rankings/models?view=week'));
const rows = Object.values(orank.data || {}).slice(0, 60);
await writeJson('orank.json', { data: rows });

const lbTable = await get('https://livebench.ai/table_2026_06_25.csv');
await fs.writeFile(path.join(OUT, 'livebench_table.csv'), lbTable);
console.log('livebench_table.csv', (lbTable.length / 1024).toFixed(0) + 'KB');
const lbCats = await get('https://livebench.ai/categories_2026_06_25.json');
await fs.writeFile(path.join(OUT, 'livebench_categories.json'), lbCats);

const epochCsv = await get('https://epoch.ai/data/notable_ai_models.csv');
const rowsEpoch = csvObjects(epochCsv);
const picked = [];
const seen = new Set();
for (const r of rowsEpoch) {
  const key = r['Model'];
  if (!key || seen.has(key)) continue;
  seen.add(key);
  if (!/language/i.test(r['Domain'] || '')) continue;
  picked.push(r);
  if (picked.length >= 60) break;
}
const header = Object.keys(rowsEpoch[0]);
const epochTrim = toCsv([header, ...picked.map(r => header.map(h2 => r[h2]))]);
await fs.writeFile(path.join(OUT, 'epoch_notable.csv'), epochTrim);
console.log('epoch_notable.csv', (epochTrim.length / 1024).toFixed(0) + 'KB', picked.length + ' rows');

const lbIndex = await get('https://livebench.ai/');
const m = lbIndex.match(/src="[./]*static\/js\/(main\.[a-z0-9]+\.js)"/i);
await writeJson('livebench_index.json', { html: lbIndex.slice(0, 4000), bundleName: m ? m[1] : null });

const lmarenaRows = {
  features: [{ feature_idx: 0, name: 'model_name' }],
  rows: [
    { row_idx: 0, row: { model_name: 'claude-4.8-opus', organization: 'Anthropic', rating: 1472.5, vote_count: 45120, rank: 1, category: 'overall', leaderboard_publish_date: '2026-09-15' } },
    { row_idx: 1, row: { model_name: 'gemini-4-pro', organization: 'Google', rating: 1455.1, vote_count: 38900, rank: 2, category: 'overall', leaderboard_publish_date: '2026-09-15' } },
    { row_idx: 2, row: { model_name: 'claude-4.8-opus', organization: 'Anthropic', rating: 1300.0, vote_count: 900, rank: 9, category: 'overall', leaderboard_publish_date: '2026-08-01' } },
    { row_idx: 3, row: { model_name: 'gpt-5.5', organization: 'OpenAI', rating: 1440.0, vote_count: 21000, rank: 3, category: 'coding', leaderboard_publish_date: '2026-09-15' } }
  ],
  num_rows_total: 4
};
await writeJson('lmarena_rows.json', lmarenaRows);

const aaData = {
  status: 200,
  data: [
    { id: 'abc', name: 'Claude 4.8 Opus', slug: 'claude-4-8-opus', release_date: '2026-05-28', model_creator: { id: 'anthropic', name: 'Anthropic' }, evaluations: { artificial_analysis_intelligence_index: 68.4, artificial_analysis_coding_index: 71.2, artificial_analysis_math_index: 70.1 }, pricing: { price_1m_input_tokens: 5, price_1m_output_tokens: 25, price_1m_blended_3_to_1: 10, price_1m_input_tokens_cache_hit: 0.5 }, median_output_tokens_per_second: 62.3, median_time_to_first_token_seconds: 1.1 },
    { id: 'def', name: 'GLM 5.3 Flash', slug: 'glm-5-3-flash', release_date: '2026-09-18', model_creator: { id: 'z-ai', name: 'Z.ai' }, evaluations: { artificial_analysis_intelligence_index: 51.2 }, pricing: { price_1m_input_tokens: 0.15, price_1m_output_tokens: 0.5, price_1m_blended_3_to_1: 0.24 }, median_output_tokens_per_second: 210, median_time_to_first_token_seconds: 0.4 }
  ]
};
await writeJson('artificialanalysis.json', aaData);
console.log('fixtures written to', OUT);
