import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFetch } from './helpers.mjs';
import { transportRisk, isLocalTarget, chat } from '../extension/lib/ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(here, '..', 'extension', 'manifest.json'), 'utf8'));

test('isLocalTarget：回环 / 私有网段 / 局域网域名算本地，其余不算', () => {
  for (const h of ['localhost', '127.0.0.1', '127.1.2.3', '0.0.0.0', '::1', '10.1.2.3', '192.168.0.7', '172.16.5.5', '172.31.255.1', 'ollama.local', 'box.lan']) {
    assert.equal(isLocalTarget(h), true, h + ' 应视为本地');
  }
  for (const h of ['api.example.com', '8.8.8.8', '172.32.0.1', '172.15.0.1', 'notlocal.com', 'local.example.com']) {
    assert.equal(isLocalTarget(h), false, h + ' 不应视为本地');
  }
});

test('transportRisk：https 放行、明文仅本地可用、公网明文带 Key 直接拦', () => {
  assert.equal(transportRisk({ baseUrl: 'https://api.deepseek.com/v1', apiKey: 'k' }).level, 'ok');
  assert.equal(transportRisk({ baseUrl: 'http://localhost:11434/v1' }).level, 'warn');
  assert.equal(transportRisk({ baseUrl: 'http://127.0.0.1:8080/v1', apiKey: 'k' }).level, 'warn');
  assert.equal(transportRisk({ baseUrl: 'http://192.168.1.9:8000/v1', apiKey: 'k' }).level, 'warn', '局域网明文 + Key 只警告');
  assert.equal(transportRisk({ baseUrl: 'http://ollama.local:11434/v1', apiKey: 'k' }).level, 'warn');
  assert.equal(transportRisk({ baseUrl: 'http://api.example.com/v1' }).level, 'warn', '没有 Key 时不拦');
  assert.equal(transportRisk({ baseUrl: 'http://8.8.8.8/v1', apiKey: 'k' }).level, 'block');
  const block = transportRisk({ baseUrl: 'http://api.example.com/v1', apiKey: 'sk-secret' });
  assert.match(block.message, /明文 HTTP/);
  assert.match(block.message, /https/);
  assert.equal(transportRisk({ baseUrl: '' }).level, 'ok');
  assert.equal(transportRisk({ baseUrl: '不是地址' }).level, 'ok');
});

test('chat：公网明文 + Key 直接拒绝且不发请求，本地明文照常可用', async () => {
  let calls = 0;
  installFetch([[ /./, () => {
    calls++;
    return { body: JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) };
  } ]]);
  await assert.rejects(
    () => chat({ baseUrl: 'http://api.example.com/v1', apiKey: 'sk-secret', model: 'm' }, [{ role: 'user', content: 'x' }]),
    /明文 HTTP/
  );
  assert.equal(calls, 0, '被拦截时不应发出任何请求');
  const r = await chat({ baseUrl: 'http://127.0.0.1:11434/v1', apiKey: 'k', model: 'm' }, [{ role: 'user', content: 'x' }]);
  assert.equal(calls, 1, '本地明文应照常可用');
  assert.equal(typeof r.text, 'string');
});

test('manifest：可选主机权限不含明文 http 通配，且模式合法', () => {
  const opt = manifest.optional_host_permissions || [];
  assert.ok(!opt.includes('http://*/*'), '不应再声明 http://*/*');
  assert.ok(opt.includes('https://*/*'), '用户可能自填任意 https 端点，需保留按需申请');
  assert.ok(opt.some(p => p.includes('localhost')), '本地 Ollama 需要 localhost');
  assert.ok(opt.some(p => p.includes('127.0.0.1')));
  assert.ok(opt.some(p => p.includes('.local')), '局域网 mDNS 名');
  for (const p of opt) assert.ok(/^(https?):\/\/(\*|[a-z0-9.*\-\[\]:]+)\/\*$/i.test(p), '匹配模式应合法: ' + p);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/, '版本号应为 semver（不锁死具体值，避免每次发版都要改测试）');
});

test('manifest：必需权限里没有 <all_urls> 之类的大范围声明', () => {
  const required = [...(manifest.permissions || []), ...(manifest.host_permissions || [])];
  assert.ok(!required.includes('<all_urls>'));
  assert.ok(!required.some(p => /http:\/\/\*/.test(p)), '安装时不应索取明文 http 权限');
});
