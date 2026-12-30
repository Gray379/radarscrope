import test from 'node:test';
import assert from 'node:assert/strict';
import { installFetch, fixture, fixtureJson, fixtureBytes } from './helpers.mjs';

const md = await fixtureJson('modelsdev.json');
const or = await fixtureJson('openrouter.json');
const hf = await fixtureJson('hf_models.json');
const orank = await fixtureJson('orank.json');
const lbIndex = await fixtureJson('livebench_index.json');
const lbTable = await fixture('livebench_table.csv');
const lbCats = await fixture('livebench_categories.json');
const epochCsv = await fixture('epoch_notable.csv');
const aa = await fixtureJson('artificialanalysis.json');

const SETTINGS = { enabled: {}, epochFile: 'notable', aaApiKey: 'test-key' };

test('models.dev 适配器：过滤转售商 + 归一化价格', async () => {
  installFetch([[ /models\.dev/, { body: JSON.stringify(md) } ]]);
  const src = (await import('../extension/lib/sources/modelsdev.js')).default;
  const out = await src.run({ settings: SETTINGS });
  assert.ok(out.partials.length >= 10, '应保留第一方厂商模型');
  const nano = out.partials.find(p => p.meta.providerId === 'openai' && p.id === 'gpt-5-nano');
  assert.ok(nano, '应保留 OpenAI 官方条目');
  assert.equal(nano.price.prompt, 0.05);
  assert.equal(nano.price.completion, 0.4);
  assert.equal(nano.vendor, 'openai');
  assert.equal(nano.context, 400000);
  assert.equal(nano.openWeights, false);
  const zhipu = out.partials.filter(p => p.vendor === 'zhipu');
  assert.ok(zhipu.length >= 1);
  assert.ok(out.notes.detail.includes('保留'));
});

test('openrouter 适配器：每 token 价格换算为每 1M', async () => {
  installFetch([[ /openrouter\.ai/, { body: JSON.stringify(or) } ]]);
  const src = (await import('../extension/lib/sources/openrouter.js')).default;
  const out = await src.run({ settings: SETTINGS });
  assert.ok(out.partials.length > 10);
  const p = out.partials.find(x => x.price.prompt && x.price.prompt > 0);
  assert.ok(p.price.prompt < 1000, '价格应为每 1M token 的美元数，而不是每 token');
  const free = out.partials.find(x => x.price.free);
  if (free) assert.equal(free.price.prompt, 0);
  for (const x of out.partials) assert.ok(!x.id.includes(':'), '变体后缀应被剥离');
});

test('huggingface 适配器：镜像优先 + 过滤低质仓库', async () => {
  const calls = installFetch([
    [ /hf-mirror\.com/, { body: JSON.stringify(hf) } ],
    [ /huggingface\.co/, { body: JSON.stringify(hf) } ]
  ]);
  const src = (await import('../extension/lib/sources/huggingface.js')).default;
  const out = await src.run({ settings: SETTINGS });
  assert.ok(calls.every(u => u.includes('hf-mirror.com')), '镜像可用时不应回落到 huggingface.co');
  assert.ok(out.partials.length > 5);
  assert.ok(!out.partials.some(p => p.id.includes('spamuser')), '低热度社区仓库应被过滤');
  assert.ok(!out.partials.some(p => p.id.includes('bert-classifier')), '非对话模型应被过滤');
  assert.ok(out.partials.every(p => p.openWeights === true));
  assert.ok(out.partials.every(p => p.stem && p.stem === p.stem.toLowerCase()));
});

test('huggingface 适配器：镜像失败时回落到官方站', async () => {
  const calls = installFetch([
    [ /hf-mirror\.com/, { status: 502, body: 'bad gateway' } ],
    [ /huggingface\.co/, { body: JSON.stringify(hf) } ]
  ]);
  const src = (await import('../extension/lib/sources/huggingface.js')).default;
  const out = await src.run({ settings: SETTINGS });
  assert.ok(calls.some(u => u.includes('huggingface.co')));
  assert.ok(out.partials.length > 5);
  assert.ok(out.notes.url.includes('huggingface.co'));
});

test('openrouter 用量榜：聚合并计算占比', async () => {
  installFetch([[ /openrouter\.ai/, { body: JSON.stringify(orank) } ]]);
  const src = (await import('../extension/lib/sources/openrouter_rankings.js')).default;
  const out = await src.run({ settings: SETTINGS });
  assert.ok(out.partials.length > 5);
  for (let i = 1; i < out.partials.length; i++) {
    assert.ok(out.partials[i - 1].popularity.orTokens >= out.partials[i].popularity.orTokens, '应按用量降序');
  }
  const sum = out.partials.reduce((s, p) => s + p.popularity.orShare, 0);
  assert.ok(Math.abs(sum - 1) < 0.01, '份额之和应约为 1，实际 ' + sum);
  assert.equal(out.partials[0].popularity.orRank, 1);
});

test('livebench 适配器：自动发现评测表日期并计算分类均分', async () => {
  const calls = installFetch([
    [ /livebench\.ai\/$/, { body: lbIndex.html, type: 'text/html' } ],
    [ /main\.[a-z0-9]+\.js/, { body: 'x=1;const pe=["2025-05-30","2026-06-25"];y=2;' } ],
    [ /categories_2026_06_25\.json/, { body: lbCats } ],
    [ /table_2026_06_25\.csv/, { body: lbTable, type: 'text/csv' } ],
    [ /table_.*\.csv/, { status: 404, body: 'nope' } ]
  ]);
  const src = (await import('../extension/lib/sources/livebench.js')).default;
  const out = await src.run({ settings: SETTINGS, prev: null });
  assert.ok(out.partials.length > 30);
  assert.equal(out.meta.tableDate, '2026-06-25');
  const top = out.partials[0];
  assert.equal(top.quality.lbRank, 1);
  assert.ok(Object.keys(top.quality.lbCats).length >= 5, '应带分类均分');
  assert.ok(top.quality.lbAvg > 0 && top.quality.lbAvg <= 100);
  assert.ok(calls.some(u => u.includes('table_2026_06_25.csv')));
});

test('livebench 缓存日期后只发一次请求', async () => {
  const calls = installFetch([
    [ /table_2026_06_25\.csv/, { body: lbTable, type: 'text/csv' } ],
    [ /categories_2026_06_25\.json/, { body: lbCats } ],
    [ /livebench\.ai\/$/, { body: lbIndex.html, type: 'text/html' } ]
  ]);
  const src = (await import('../extension/lib/sources/livebench.js')).default;
  const out = await src.run({ settings: SETTINGS, prev: { meta: { tableDate: '2026-06-25' }, fetch: { at: Date.now() } } });
  assert.ok(out.partials.length > 30);
  assert.ok(!calls.some(u => u.includes('static/js')), '命中缓存不应再下载 bundle');
});

test('epoch 适配器：解析参数量、开放权重与发布日期', async () => {
  installFetch([[ /epoch\.ai/, { body: epochCsv, type: 'text/csv' } ]]);
  const src = (await import('../extension/lib/sources/epoch.js')).default;
  const out = await src.run({ settings: SETTINGS });
  assert.ok(out.partials.length >= 55 && out.partials.length <= 60, '模型数 ' + out.partials.length);
  const withParams = out.partials.filter(p => p.meta.params);
  assert.ok(withParams.length > 5);
  assert.ok(withParams.every(p => p.meta.params > 1e5));
  const withDate = out.partials.filter(p => p.releasedAt);
  assert.ok(withDate.length > 40);
  assert.ok(out.partials.some(p => p.openWeights === true));
  assert.ok(out.partials.some(p => p.openWeights === false));
});

test('lmarena：文本榜解析、effort 变体归并、旧快照与白名单外分类过滤', async () => {
  const bytes = await fixtureBytes('lmarena.parquet');
  installFetch([[ /resolve\/main\/text\//, { body: bytes, type: 'application/octet-stream' } ]]);
  const src = (await import('../extension/lib/sources/lmarena.js')).default;
  const out = await src.run({ settings: { ...SETTINGS, arenaBoards: ['text'] } });
  assert.equal(out.partials.length, 6, '最新 overall 快照应有 6 个模型，实际 ' + out.partials.map(p => p.name).join(','));
  const claude = out.partials.find(p => p.name === 'claude-opus-5');
  assert.equal(claude.quality.arenaElo, 1505, 'effort 变体应取最高分');
  assert.equal(claude.quality.arenaRank, 1);
  assert.equal(claude.meta.arenaVariant, 'max');
  assert.equal(claude.vendor, 'anthropic');
  assert.equal(claude.quality.arenaVotes, 20706);
  assert.equal(claude.quality.arenaBoards.text.elo, 1505);
  assert.equal(claude.quality.arenaBoards.text.size, 6);
  assert.equal(claude.quality.arenaBoards.text.cats.coding, 1502, '应带分类 Elo');
  assert.equal(claude.quality.arenaBoards.text.cats.math, 1490.3);
  assert.equal(claude.quality.arenaBoards.text.cats.chinese, 1460);
  assert.equal(claude.quality.arenaBoards.text.cats.polish, undefined, '白名单外的分类不应保留');
  assert.equal(out.partials.some(p => p.name === 'gpt-5.6-sol'), false, '不应包含旧日期快照');
  assert.equal(out.partials.some(p => p.name === 'claude-opus-5-high' || p.name === 'claude-opus-5-max'), false, '有基础名时变体不应单独成条');
  const soloVariant = out.partials.find(p => p.name === 'claude-opus-4-6-high');
  assert.ok(soloVariant, '基础名不在榜上时（claude-opus-4-6 无榜）变体应独立成条，而不是被错误合并');
  assert.equal(soloVariant.quality.arenaBoards.text.rank > 0, true);
  const qwen = out.partials.find(p => p.name === 'qwen-max');
  assert.ok(qwen, 'qwen-max 不应被误并到不存在的 qwen');
  assert.equal(qwen.stem, 'qwen-max');
  assert.ok(out.notes.detail.includes('text(6)'), out.notes.detail);
});

test('lmarena：多榜单并行抓取并合并到同一模型', async () => {
  const text = await fixtureBytes('lmarena.parquet');
  const vision = await fixtureBytes('lmarena_vision.parquet');
  installFetch([
    [ /resolve\/main\/text\//, { body: text, type: 'application/octet-stream' } ],
    [ /resolve\/main\/vision\//, { body: vision, type: 'application/octet-stream' } ],
    [ /resolve\/main\/(webdev|agent|search)\//, { status: 404, body: 'nope' } ]
  ]);
  const src = (await import('../extension/lib/sources/lmarena.js')).default;
  const out = await src.run({ settings: { ...SETTINGS, arenaBoards: ['text', 'vision', 'webdev'] } });
  const gemini = out.partials.find(p => p.name === 'gemini-4-pro');
  assert.deepEqual(Object.keys(gemini.quality.arenaBoards).sort(), ['text', 'vision']);
  assert.equal(gemini.quality.arenaBoards.vision.elo, 1290.4);
  assert.equal(gemini.quality.arenaBoards.vision.rank, 1, '视觉榜名次应独立重排');
  assert.equal(gemini.quality.arenaBoards.text.rank, 3);
  assert.equal(gemini.quality.arenaBoards.vision.cats.captioning, 1210, '视觉榜的分类维度应保留在视觉榜单下');
  assert.equal(gemini.quality.arenaBoards.vision.cats.ocr, 1180, '视觉 OCR 应取该分类最新快照');
  assert.equal(gemini.quality.arenaBoards.vision.cats.humor, undefined, '未在白名单里的视觉分类不应保留');
  const ocrClaude = out.partials.find(p => p.name === 'claude-opus-5');
  assert.equal(ocrClaude.quality.arenaBoards.vision.cats.ocr, 1230.5, '分类应取该分类自己的最新快照');
  assert.equal(ocrClaude.quality.arenaBoards.vision.elo, 1275.1, '综合分仍取综合分类的日期');
  assert.equal(ocrClaude.quality.arenaBoards.vision.date, '2026-09-16', '该模型在榜日期取它最新的分类快照');
  const vl = out.partials.find(p => p.name === 'qwen3.8-vl-max');
  assert.ok(vl, '只在视觉榜上的模型也应被收录');
  assert.equal(vl.quality.arenaElo, undefined, '非文本榜模型不应冒充分类综合 Elo');
  assert.equal(vl.quality.arenaBoards.vision.elo, 1268);
  assert.ok(out.notes.detail.includes('vision(3)'), out.notes.detail);
  assert.ok(out.notes.detail.includes('webdev') && out.notes.detail.includes('失败'), '失败的榜单应写进诊断信息');
  assert.ok(out.partials.length >= 6);
});

test('lmarena：首次请求失败会自动重试（带缓存破坏参数）', async () => {
  const bytes = await fixtureBytes('lmarena.parquet');
  let calls = 0;
  const seen = [];
  installFetch([
    [ /resolve\/main\/text\//, (u) => {
      calls++;
      seen.push(u);
      return calls === 1 ? { status: 500, body: 'boom' } : { body: bytes, type: 'application/octet-stream' };
    } ]
  ]);
  const src = (await import('../extension/lib/sources/lmarena.js')).default;
  const out = await src.run({ settings: { ...SETTINGS, arenaBoards: ['text'] } });
  assert.equal(calls, 2, '应在第二次尝试成功，实际请求 ' + calls + ' 次');
  assert.ok(!/[?&]r=/.test(seen[0]) && /[?&]r=/.test(seen[1]), '重试应带缓存破坏参数: ' + seen.join(' | '));
  assert.equal(out.partials.length, 6);
});

test('lmarena：榜单抓取失败时沿用上次数据并标注', async () => {
  const text = await fixtureBytes('lmarena.parquet');
  const vision = await fixtureBytes('lmarena_vision.parquet');
  installFetch([
    [ /resolve\/main\/text\//, { body: text, type: 'application/octet-stream' } ],
    [ /resolve\/main\/vision\//, { body: vision, type: 'application/octet-stream' } ]
  ]);
  const src = (await import('../extension/lib/sources/lmarena.js')).default;
  const settings = { ...SETTINGS, arenaBoards: ['text', 'vision'] };
  const first = await src.run({ settings });
  assert.equal(first.partials.length, 7);

  installFetch([
    [ /resolve\/main\/text\//, { status: 503, body: 'unavailable' } ],
    [ /resolve\/main\/vision\//, { body: vision, type: 'application/octet-stream' } ]
  ]);
  const second = await src.run({ settings, prev: { items: first.partials } });
  const qwen = second.partials.find(p => p.name === 'qwen-max');
  assert.ok(qwen, '文本榜独有的模型应从上一次数据恢复');
  assert.equal(qwen.quality.arenaElo, 1401.1, '文本榜 Elo 应保留');
  assert.equal(qwen.quality.arenaBoards.text.cats.coding, 1470.5);
  assert.deepEqual(qwen.meta.staleBoards, ['text']);
  const gemini = second.partials.find(p => p.name === 'gemini-4-pro');
  assert.equal(gemini.quality.arenaBoards.text.elo, 1460.3, '本次成功的 vision 与新恢复的 text 应共存');
  assert.equal(gemini.quality.arenaBoards.vision.elo, 1290.4);
  assert.ok(second.notes.detail.includes('沿用上次数据'), second.notes.detail);
});

test('lmarena：全部榜单失败时报错而不是静默返回空', async () => {
  installFetch([[ /resolve\/main/, { status: 500, body: 'boom' } ]]);
  const src = (await import('../extension/lib/sources/lmarena.js')).default;
  await assert.rejects(() => src.run({ settings: { ...SETTINGS, arenaBoards: ['text'] } }), /抓取失败|失败/);
});

test('lmarena：parquet 内容损坏时报错而不是静默返回空', async () => {
  installFetch([[ /resolve\/main/, { body: 'not a parquet file at all', type: 'application/octet-stream' } ]]);
  const src = (await import('../extension/lib/sources/lmarena.js')).default;
  await assert.rejects(() => src.run({ settings: { ...SETTINGS, arenaBoards: ['text'] }, urls: ['https://x.test/a.parquet'] }));
});

test('artificial analysis：无 Key 时报错，有 Key 时解析指数', async () => {
  installFetch([[ /artificialanalysis/, { body: JSON.stringify(aa) } ]]);
  const src = (await import('../extension/lib/sources/artificialanalysis.js')).default;
  await assert.rejects(() => src.run({ settings: { aaApiKey: '' } }), /API Key/);
  const out = await src.run({ settings: SETTINGS });
  assert.equal(out.partials.length, 2);
  const claude = out.partials.find(p => p.vendor === 'anthropic');
  assert.equal(claude.quality.aaIndex, 68.4);
  assert.equal(claude.quality.aaRank, 1);
  assert.equal(claude.price.prompt, 5);
  assert.equal(claude.meta.outputSpeed, 62.3);
});

test('LiveBench 2.0 使用最新发布目录、加权分类与缓存目录', async () => {
  const calls = installFetch([
    [ /livebench\.ai\/$/, { body: lbIndex.html } ],
    [ /main\.[a-z0-9]+\.js/, { body: 'dates=["20261106","20261216"]' } ],
    [ /data\/20261216\/table\.csv/, { body: 'model,long_agentic,browser\nexample,90,30\n' } ],
    [ /data\/20261216\/categories\.json/, { body: '{"Agent":["long_agentic"],"Browser":["browser"],"_overall_weights":{"Agent":2}}' } ]
  ]);
  const src = (await import('../extension/lib/sources/livebench.js')).default;
  const result = await src.run({});
  assert.equal(result.meta.tableDate, '2026-12-16');
  assert.equal(result.partials[0].quality.lbAvg, 70);
  calls.length = 0;
  const cached = await src.run({ prev: result });
  assert.equal(cached.partials[0].quality.lbAvg, 70);
  assert.equal(calls.length, 2);
});
