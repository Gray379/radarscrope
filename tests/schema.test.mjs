import test from 'node:test';
import assert from 'node:assert/strict';
import { stem, inferVendor, normVendor, isFreeVariant, vendorDisplay, titleCase } from '../extension/lib/schema.js';

test('stem 统一同一模型的多种写法', () => {
  const groups = [
    ['Qwen/Qwen3.8-27B', 'qwen/qwen3.8-27b', 'qwen3.8-27b-instruct'],
    ['meta-llama/Llama-3.1-8B-Instruct', 'llama-3.1-8b-instruct', 'Llama-3.1-8B'],
    ['anthropic/claude-3.7-sonnet', 'claude-3-7-sonnet-20250219', 'claude-3.7-sonnet-preview'],
    ['deepseek/deepseek-v4-flash-20260731', 'deepseek-v4-flash', 'DeepSeek-V4-Flash'],
    ['z-ai/glm-5.3-flashx', 'zhipuai/glm-5.3-flashx-20260918', 'GLM-5.3-FlashX'],
    ['Ternary-Bonsai-2-27B-gguf', 'prism-ml/Ternary-Bonsai-2-27B', 'ternary-bonsai-2-27b-awq']
  ];
  for (const g of groups) {
    const stems = g.map(stem);
    assert.equal(new Set(stems).size, 1, g.join(' vs ') + ' → ' + stems.join(' , '));
  }
});

test('stem 不误合并不同模型', () => {
  const pairs = [
    ['gpt-4o', 'gpt-4o-mini'],
    ['gpt-4o', 'gpt-4.1'],
    ['qwen3-32b', 'qwen3-235b-a22b'],
    ['gemini-2.5-pro', 'gemini-2.5-flash'],
    ['claude-4.8-opus', 'claude-4.8-sonnet'],
    ['deepseek-v4-flash', 'deepseek-v4-pro']
  ];
  for (const [a, b] of pairs) assert.notEqual(stem(a), stem(b), a + ' 与 ' + b + ' 不应合并');
});

test('inferVendor 能识别厂商与托管商', () => {
  assert.equal(inferVendor({ id: 'qwen/qwen3-max', provider: 'qwen' }), 'qwen');
  assert.equal(inferVendor({ id: 'llama-3.1-8b-instant', provider: 'groq' }), 'meta');
  assert.equal(inferVendor({ id: 'grok-4.7', author: 'xai' }), 'xai');
  assert.equal(inferVendor({ id: 'mimo-v2.6-pro', author: 'XiaomiMiMo' }), 'xiaomi');
  assert.equal(inferVendor({ id: 'glm-5.3', provider: 'z-ai' }), 'zhipu');
  assert.equal(inferVendor({ id: 'claude-4.8-opus', provider: 'anthropic' }), 'anthropic');
  assert.equal(inferVendor({ id: 'claude-4.8-opus', provider: 'bedrock' }), 'anthropic');
  assert.equal(normVendor('meta-llama'), 'meta');
  assert.equal(normVendor('未知厂商'), null);
});

test('免费变体与展示名', () => {
  assert.equal(isFreeVariant('deepseek/deepseek-v4:free', 1), true);
  assert.equal(isFreeVariant('deepseek/deepseek-v4', 0), true);
  assert.equal(isFreeVariant('deepseek/deepseek-v4', 0.5), false);
  assert.equal(vendorDisplay('qwen'), 'Alibaba / Qwen');
  assert.equal(titleCase('prism-ml'), 'Prism Ml');
});
