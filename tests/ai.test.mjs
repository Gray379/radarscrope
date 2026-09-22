import test from 'node:test';
import assert from 'node:assert/strict';
import { installFetch } from './helpers.mjs';
import { chatUrl, normalizeBaseUrl, aiReady, originPattern, chat, testConnection, describeOne, describeModels, cleanAiText, friendlyError, ensureHostPermission } from '../extension/lib/ai.js';

const NOW = Date.UTC(2026, 0, 20);

function ai(over = {}) {
  return { baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test', model: 'test-model', batchLimit: 20, ...over };
}

function model(key, name) {
  return {
    key,
    name: name || key,
    vendor: 'openai',
    releasedAt: NOW - 86400000,
    openWeights: false,
    context: 128000,
    modalities: { input: ['text'], output: ['text'] },
    price: { prompt: 1, completion: 2, blended: 1.25, free: false },
    quality: {},
    popularity: {},
    meta: {}
  };
}

function okReply(text) {
  return {
    body: JSON.stringify({ id: 'x', model: 'test-model', choices: [{ message: { role: 'assistant', content: text } }], usage: { total_tokens: 12 } })
  };
}

test('base URL 归一化与端点补全', () => {
  assert.equal(normalizeBaseUrl('api.deepseek.com/v1/'), 'https://api.deepseek.com/v1');
  assert.equal(normalizeBaseUrl('http://localhost:11434'), 'http://localhost:11434');
  assert.equal(normalizeBaseUrl(''), '');
  assert.equal(chatUrl('https://api.deepseek.com/v1'), 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(chatUrl('https://api.deepseek.com'), 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(chatUrl('https://open.bigmodel.cn/api/paas/v4'), 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
  assert.equal(chatUrl('http://localhost:11434/v1/'), 'http://localhost:11434/v1/chat/completions');
  assert.equal(chatUrl('https://x.dev/v1/chat/completions'), 'https://x.dev/v1/chat/completions', '已经是完整端点就不动');
  assert.equal(originPattern('https://api.deepseek.com/v1'), 'https://api.deepseek.com/*');
  assert.equal(originPattern(''), null);
});

test('aiReady 只要求地址与模型名（本地 Ollama 可以没 Key）', () => {
  assert.equal(aiReady(ai()), true);
  assert.equal(aiReady(ai({ apiKey: '' })), true);
  assert.equal(aiReady(ai({ baseUrl: '' })), false);
  assert.equal(aiReady(ai({ model: '' })), false);
  assert.equal(aiReady(null), false);
});

test('chat：正确解析 OpenAI 兼容响应并带上鉴权头', async () => {
  const calls = installFetch([
    [/api\.example\.com/, (url, opts) => {
      const body = JSON.parse(opts.body);
      assert.equal(body.model, 'test-model');
      assert.equal(body.messages[0].content, '你好');
      assert.equal(opts.headers.authorization, 'Bearer sk-test');
      return okReply('正常');
    }]
  ]);
  const r = await chat(ai(), [{ role: 'user', content: '你好' }], { maxTokens: 16 });
  assert.equal(r.text, '正常');
  assert.equal(r.model, 'test-model');
  assert.equal(calls[0], 'https://api.example.com/v1/chat/completions');
});

test('chat：content 为分段数组时拼接文本', async () => {
  installFetch([
    [/api\.example\.com/, { body: JSON.stringify({ choices: [{ message: { content: [{ type: 'text', text: '分' }, { type: 'text', text: '段' }] } }] }) }]
  ]);
  const r = await chat(ai(), [{ role: 'user', content: 'hi' }]);
  assert.equal(r.text, '分段');
});

test('chat：推理模型拒绝 max_tokens 时不带该参数重试一次', async () => {
  let seen = 0;
  installFetch([
    [/api\.example\.com/, (url, opts) => {
      const body = JSON.parse(opts.body);
      seen += 1;
      if (body.max_tokens) return { status: 400, body: JSON.stringify({ error: { message: 'Unsupported parameter: max_tokens' } }) };
      return okReply('重试成功');
    }]
  ]);
  const r = await chat(ai(), [{ role: 'user', content: 'hi' }], { maxTokens: 32 });
  assert.equal(r.text, '重试成功');
  assert.equal(seen, 2, '应该正好请求两次');
});

test('chat：未配置时报错、HTTP 错误带响应体、错误可读化', async () => {
  await assert.rejects(() => chat(ai({ baseUrl: '' }), []), /未填写 API 地址/);
  await assert.rejects(() => chat(ai({ model: '' }), []), /未填写模型名/);

  installFetch([[/api\.example\.com/, { status: 401, body: JSON.stringify({ error: { message: 'Invalid API key' } }) }]]);
  const err = await chat(ai(), [{ role: 'user', content: 'hi' }]).then(() => null, e => e);
  assert.ok(err, '应该抛错');
  assert.equal(err.status, 401);
  assert.match(err.message, /Invalid API key/);
  assert.match(friendlyError(err), /鉴权失败/);

  installFetch([[/api\.example\.com/, { status: 404, body: 'nope' }]]);
  const err2 = await chat(ai(), [{ role: 'user', content: 'hi' }]).then(() => null, e => e);
  assert.match(friendlyError(err2), /接口不存在/);
  assert.match(friendlyError(new TypeError('Failed to fetch')), /无法访问该地址/);
  assert.match(friendlyError(new Error('随便什么错')), /随便什么错/);
});

test('chat：返回非 JSON 时给出可定位的错误', async () => {
  installFetch([[/api\.example\.com/, { body: '<html>502 Bad Gateway</html>' }]]);
  const err = await chat(ai(), [{ role: 'user', content: 'hi' }]).then(() => null, e => e);
  assert.match(err.message, /不是 JSON/);
  assert.match(friendlyError(err), /不是 OpenAI 兼容接口/);
});

test('testConnection：成功返回模型与耗时，失败抛出可读错误', async () => {
  installFetch([[/api\.example\.com/, () => okReply('正常')]]);
  const ok = await testConnection(ai());
  assert.equal(ok.ok, true);
  assert.equal(ok.reply, '正常');
  assert.equal(ok.model, 'test-model');
  assert.ok(ok.ms >= 0 && ok.ms < 5000);

  installFetch([[/api\.example\.com/, { status: 429, body: JSON.stringify({ error: { message: 'rate limited' } }) }]]);
  const err = await testConnection(ai()).then(() => null, e => e);
  assert.match(friendlyError(err), /限流/);
});

test('describeOne：清洗 AI 输出（去引号/前缀/换行）', async () => {
  installFetch([[/api\.example\.com/, () => okReply('“GPT-5.2：OpenAI 的旗舰模型，长上下文、适合编码。”')]]);
  const r = await describeOne(model('gpt-5-2', 'GPT-5.2'), { ai: ai(), now: NOW });
  assert.equal(r.text, 'OpenAI 的旗舰模型，长上下文、适合编码。');
  assert.equal(r.model, 'test-model');
  assert.equal(cleanAiText('  - 一句话说明  ', { name: 'X' }), '一句话说明。');
  assert.equal(cleanAiText('X 是一个测试模型', { name: 'X' }), '是一个测试模型。');
});

test('describeOne：内容过短直接判失败，避免把噪声写进缓存', async () => {
  installFetch([[/api\.example\.com/, () => okReply('好')]]);
  await assert.rejects(() => describeOne(model('m1'), { ai: ai(), now: NOW }), /过短/);
});

test('describeModels：跳过已有缓存、受上限约束、连续失败即中止', async () => {
  const models = [model('a'), model('b'), model('c'), model('d')];
  const calls = installFetch([[/api\.example\.com/, (url, opts) => {
    const body = JSON.parse(opts.body);
    const asked = body.messages[1].content;
    const name = (asked.match(/模型：(.+)/) || [])[1];
    return okReply('这是 ' + name + ' 的中文简介。');
  }]]);
  const res = await describeModels(models, { ai: ai(), existing: { a: { text: '已有' } }, limit: 2, now: NOW });
  assert.equal(res.skipped, 1, 'a 已有缓存');
  assert.equal(res.todo, 2);
  assert.equal(res.truncated, 1, 'd 因上限被推迟');
  assert.equal(res.done.length, 2);
  assert.equal(calls.length, 2);
  assert.deepEqual(res.done.map(d => d.key), ['b', 'c'], 'a 有缓存被跳过');
  assert.match(res.done[0].text, /这是 b 的中文简介。/);
  assert.equal(res.failed.length, 0);

  installFetch([[/api\.example\.com/, { status: 401, body: JSON.stringify({ error: { message: 'bad key' } }) }]]);
  const bad = await describeModels(models, { ai: ai(), limit: 4, now: NOW });
  assert.equal(bad.done.length, 0);
  assert.equal(bad.failed.length, 3, '连续失败 3 次后中止，不再继续烧 token');
  assert.equal(bad.aborted, true);
  assert.match(bad.failed[0].error, /鉴权失败/);
});

test('describeModels：支持中途取消', async () => {
  const models = [model('a'), model('b'), model('c')];
  const controller = new AbortController();
  let n = 0;
  installFetch([[/api\.example\.com/, () => {
    n += 1;
    controller.abort();
    return okReply('这是第一条中文简介，长度足够。');
  }]]);
  const res = await describeModels(models, { ai: ai(), limit: 3, signal: controller.signal, now: NOW });
  assert.equal(n, 1, '取消后不再发第二次请求');
  assert.equal(res.done.length, 1);
  assert.equal(res.cancelled, true);
  assert.equal(res.failed.length, 0, '取消不算失败');
});

test('ensureHostPermission：非扩展环境跳过、扩展环境申请失败要报错', async () => {
  const saved = globalThis.chrome;
  delete globalThis.chrome;
  const skipped = await ensureHostPermission('https://api.example.com/v1');
  assert.equal(skipped.ok, true);
  assert.equal(skipped.skipped, true);

  const requested = [];
  globalThis.chrome = {
    permissions: {
      contains: async () => false,
      request: async (arg) => { requested.push(arg); return false; }
    }
  };
  const denied = await ensureHostPermission('https://api.example.com/v1');
  assert.equal(denied.ok, false);
  assert.deepEqual(requested, [{ origins: ['https://api.example.com/*'] }]);
  assert.match(denied.error, /未授权访问/);

  globalThis.chrome.permissions.request = async () => true;
  const granted = await ensureHostPermission('https://api.example.com/v1');
  assert.equal(granted.ok, true);

  const bad = await ensureHostPermission('');
  assert.equal(bad.ok, false);

  if (saved === undefined) delete globalThis.chrome;
  else globalThis.chrome = saved;
});
