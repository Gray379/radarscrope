import test from 'node:test';
import assert from 'node:assert/strict';
import { builtinDescription, descriptionFor, shortOf, modalitySummary, strongestCat, modelFacts, factsToText } from '../extension/lib/describe.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 0, 20);

function model(over = {}) {
  return {
    key: 'gpt-5-2',
    id: 'gpt-5.2',
    name: 'GPT-5.2',
    vendor: 'openai',
    releasedAt: NOW - 3 * DAY,
    firstSeen: NOW - 3 * DAY,
    openWeights: false,
    reasoning: true,
    context: 400000,
    maxOutput: 128000,
    modalities: { input: ['text', 'image'], output: ['text'] },
    price: { prompt: 1.25, completion: 10, blended: 3.44, free: false },
    quality: { aaIndex: 68, aaRank: 3, lbAvg: 72.5, arenaElo: 1360, arenaRank: 5, arenaBoards: {} },
    popularity: { orTokens: 1.2e11, orRank: 4, hfTrending: 900 },
    meta: {},
    sources: ['openrouter', 'modelsdev'],
    ...over
  };
}

test('内置中文简介：包含厂商、开源状态、价格、评测与日期', () => {
  const text = builtinDescription(model(), { now: NOW });
  assert.match(text, /OpenAI/);
  assert.match(text, /闭源/);
  assert.match(text, /视觉/);
  assert.match(text, /推理/);
  assert.match(text, /上下文 400K/);
  assert.match(text, /输入 \$1\.25/);
  assert.match(text, /输出 \$10/);
  assert.match(text, /智能指数 68（第 3）/);
  assert.match(text, /Arena Elo 1360/);
  assert.match(text, /3 天前/);
  assert.match(text, /OpenRouter 上周调用/);
  assert.ok(text.endsWith('。'), '应以句号结尾');
  assert.ok(!/[a-z]{4,} description/i.test(text), '不该混入英文原文');
});

test('内置中文简介：免费模型与开源权重', () => {
  const text = builtinDescription(model({ openWeights: true, price: { prompt: 0, completion: 0, blended: 0, free: true }, quality: {}, popularity: {} }), { now: NOW });
  assert.match(text, /开源权重/);
  assert.match(text, /免费开放/);
  assert.match(text, /暂无第三方评测分/);
  assert.match(text, /缺少热度信号/);
});

test('内置中文简介：数据几乎全缺时也能给出可读句子', () => {
  const bare = { key: 'x', name: 'X', vendor: null, modalities: { input: [], output: [] }, price: { prompt: null, completion: null, blended: null, free: false }, quality: {}, popularity: {}, meta: {} };
  const text = builtinDescription(bare, { now: NOW });
  assert.match(text, /文本模型/);
  assert.match(text, /发布日期未知/);
  assert.ok(text.length > 10 && text.length <= 241, '长度受控: ' + text.length);
});

test('模态摘要与最强分类维度', () => {
  assert.equal(modalitySummary(model()), '视觉');
  assert.equal(modalitySummary(model({ modalities: { input: ['text', 'audio'], output: ['text'] } })), '多模态');
  assert.equal(modalitySummary(model({ modalities: { input: ['text'], output: ['text'] } })), '');
  assert.equal(strongestCat(model()), null, '分类不足 4 个时不提强项');

  const withCats = model({
    quality: {
      arenaBoards: {
        text: { elo: 1300, rank: 5, size: 200, cats: { coding: 1400, math: 1200, chinese: 1210, creative_writing: 1190, multi_turn: 1195 } }
      }
    }
  });
  const strong = strongestCat(withCats);
  assert.equal(strong.id, 'coding');
  assert.equal(strong.label, '编码');
  assert.match(builtinDescription(withCats, { now: NOW }), /编码维度最强/);
});

test('descriptionFor：优先用 AI 缓存，否则内置，并保留英文原文', () => {
  const m = model({ meta: { description: 'A frontier model from OpenAI.' } });
  const builtin = descriptionFor(m, { now: NOW });
  assert.equal(builtin.kind, 'builtin');
  assert.equal(builtin.source, 'A frontier model from OpenAI.');
  assert.ok(builtin.text.includes('OpenAI'));

  const ai = descriptionFor(m, { now: NOW, aiDescs: { 'gpt-5-2': { text: 'OpenAI 的旗舰闭源模型，擅长编码与长上下文。', model: 'deepseek-chat', at: NOW } } });
  assert.equal(ai.kind, 'ai');
  assert.equal(ai.text, 'OpenAI 的旗舰闭源模型，擅长编码与长上下文。');
  assert.equal(ai.model, 'deepseek-chat');
  assert.equal(ai.builtin, builtin.text, 'AI 版本仍带内置版本兜底');
  assert.equal(ai.source, 'A frontier model from OpenAI.');
});

test('shortOf：按标点截断且不超长', () => {
  const long = '第一句比较长一些内容；第二句也不短的内容说明；第三句继续补充信息。';
  const s = shortOf(long, 20);
  assert.ok(s.length <= 21, s);
  assert.ok(s.endsWith('…'));
  assert.equal(shortOf('短说明。', 20), '短说明。');
});

test('modelFacts / factsToText：给 AI 的结构化事实', () => {
  const facts = modelFacts(model({ meta: { description: 'Frontier model.' } }), { now: NOW });
  const keys = facts.map(f => f[0]);
  assert.ok(keys.includes('模型'));
  assert.ok(keys.includes('厂商'));
  assert.ok(keys.includes('开源权重'));
  assert.ok(keys.includes('价格'));
  assert.ok(keys.includes('AA 智能指数'));
  assert.ok(keys.includes('上游英文原文'));
  const text = factsToText(model(), { now: NOW });
  assert.match(text, /^模型：GPT-5\.2/m);
  assert.match(text, /厂商：OpenAI/);
});
