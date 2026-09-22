import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeAll } from '../extension/lib/merge.js';
import { stem } from '../extension/lib/schema.js';

function wrap(items) {
  return { items };
}

test('跨源合并同一模型并保留字段优先级', () => {
  const data = {
    modelsdev: wrap([{ source: 'modelsdev', sid: 'openai/gpt-5.2', id: 'gpt-5.2', stem: stem('gpt-5.2'), name: 'GPT-5.2', vendor: 'openai', releasedAt: 1755000000000, releaseKind: 'published', context: 400000, maxOutput: 128000, price: { prompt: 1.25, completion: 10, cacheRead: 0.125, free: false }, meta: { provider: 'OpenAI', description: 'short' } }]),
    openrouter: wrap([{ source: 'openrouter', sid: 'openai/gpt-5.2', id: 'gpt-5.2', stem: stem('gpt-5.2'), name: 'OpenAI: GPT-5.2', vendor: 'openai', releasedAt: 1754500000000, releaseKind: 'first-seen', context: 400000, price: { prompt: 1.19, completion: 9.6, free: false }, meta: { description: 'a much longer description of the model for testing purposes', pageUrl: 'https://openrouter.ai/openai/gpt-5.2' }, popularity: { orTokens: 1.2e11, orRank: 3, orShare: 0.08 } }]),
    huggingface: wrap([{ source: 'huggingface', sid: 'openai/gpt-oss-20b', id: 'gpt-oss-20b', stem: stem('gpt-oss-20b'), name: 'gpt-oss-20b', vendor: 'openai', openWeights: true, popularity: { hfTrending: 900, hfLikes: 2000, hfDownloads: 900000 }, meta: { hfRepo: 'openai/gpt-oss-20b' } }])
  };
  const models = mergeAll(data);
  assert.equal(models.length, 2);
  const gpt = models.find(m => m.key === 'gpt-5-2' || m.key === stem('gpt-5.2'));
  assert.ok(gpt, '应合并出 gpt-5.2');
  assert.deepEqual(gpt.sources.sort(), ['modelsdev', 'openrouter']);
  assert.equal(gpt.confidence, 'verified');
  assert.equal(gpt.price.prompt, 1.25, '价格优先取 models.dev');
  assert.equal(gpt.price.blended, Math.round(((3 * 1.25 + 10) / 4) * 1000) / 1000);
  assert.equal(gpt.popularity.orTokens, 1.2e11);
  assert.equal(gpt.meta.description.length > 20, true, '描述取更长的一条');
  assert.equal(gpt.releasedAt, 1755000000000);
  assert.equal(Object.keys(gpt.priceConflicts).length, 0, '价差 <30% 不报警');
  const oss = models.find(m => m.openWeights === true);
  assert.equal(oss.confidence, 'single');
});

test('价格差异超过 30% 时标记冲突', () => {
  const data = {
    modelsdev: wrap([{ source: 'modelsdev', id: 'glm-5.3-flash', stem: stem('glm-5.3-flash'), vendor: 'zhipu', price: { prompt: 0.15, completion: 0.5, free: false } }]),
    openrouter: wrap([{ source: 'openrouter', id: 'z-ai/glm-5.3-flash', stem: stem('glm-5.3-flash'), vendor: 'zhipu', price: { prompt: 0.075, completion: 0.25, free: false } }])
  };
  const m = mergeAll(data)[0];
  assert.equal(m.price.prompt, 0.15);
  assert.deepEqual(m.priceConflicts.prompt, { openrouter: 0.075, modelsdev: 0.15 });
});

test('同 stem 不同厂商不会被错误合并', () => {
  const data = {
    huggingface: wrap([
      { source: 'huggingface', sid: 'acme/awesome-8b', id: 'acme/awesome-8b', stem: 'awesome-8b', vendor: 'acme', name: 'awesome-8b' },
      { source: 'openrouter', sid: 'other/awesome-8b', id: 'other/awesome-8b', stem: 'awesome-8b', vendor: 'other', name: 'Awesome 8B' }
    ])
  };
  const models = mergeAll(data);
  assert.equal(models.length, 2);
});

test('未知厂商的条目并入已有聚类', () => {
  const data = {
    huggingface: wrap([{ source: 'huggingface', sid: 'Qwen/Qwen3.8-27B', id: 'Qwen/Qwen3.8-27B', stem: stem('Qwen3.8-27B'), vendor: 'qwen', name: 'Qwen3.8-27B', openWeights: true }]),
    livebench: wrap([{ source: 'livebench', sid: 'qwen3.8-27b', id: 'qwen3.8-27b', stem: stem('qwen3.8-27b'), name: 'qwen3.8-27b', vendor: null, quality: { lbAvg: 61.2 } }])
  };
  const models = mergeAll(data);
  assert.equal(models.length, 1);
  assert.equal(models[0].quality.lbAvg, 61.2);
  assert.equal(models[0].sources.length, 2);
});

test('合并后保留 LMArena 多榜单与分类数据', () => {
  const data = {
    lmarena: wrap([{
      source: 'lmarena', sid: 'lmarena#claude-opus-5', id: 'claude-opus-5', stem: stem('claude-opus-5'), name: 'claude-opus-5', vendor: 'anthropic',
      quality: {
        arenaElo: 1505, arenaRank: 1, arenaVotes: 20706,
        arenaBoards: {
          text: { elo: 1505, rank: 1, votes: 20706, size: 402, date: '2026-09-13', cats: { coding: 1502, math: 1490.3 } },
          vision: { elo: 1275.1, rank: 2, votes: 18000, size: 140, date: '2026-09-14', cats: { ocr: 1230.5 } }
        }
      }
    }]),
    openrouter: wrap([{ source: 'openrouter', sid: 'anthropic/claude-opus-5', id: 'anthropic/claude-opus-5', stem: stem('claude-opus-5'), name: 'Anthropic: Claude Opus 5', vendor: 'anthropic', price: { prompt: 5, completion: 25, free: false } }])
  };
  const m = mergeAll(data)[0];
  assert.ok(m.quality.arenaBoards, '多榜单对象不应在合并时被丢弃');
  assert.deepEqual(Object.keys(m.quality.arenaBoards).sort(), ['text', 'vision']);
  assert.equal(m.quality.arenaBoards.text.cats.coding, 1502);
  assert.equal(m.quality.arenaBoards.vision.cats.ocr, 1230.5);
  assert.equal(m.quality.arenaElo, 1505);
  assert.equal(m.sources.length, 2);
});

test('缺失字段不会抛异常且置空', () => {
  const models = mergeAll({ broken: wrap([null, {}, { source: 'broken', id: '' }]) });
  assert.equal(models.length, 0);
  const one = mergeAll({ broken: wrap([{ source: 'broken', id: 'x-1', stem: 'x-1' }]) });
  assert.equal(one.length, 1);
  assert.equal(one[0].price.prompt, null);
  assert.equal(one[0].hotness, null);
});
