import { BOARDS } from './sources/lmarena.js';

// 展示用中文标签集中放这里：UI（ui/views.js）与简介生成（lib/describe.js）都要用，避免互相 import 成环。

export const CAT_LABELS = {
  coding: '编码',
  math: '数学',
  instruction_following: '指令遵循',
  creative_writing: '创意写作',
  multi_turn: '多轮对话',
  hard_prompts: '难题',
  chinese: '中文',
  japanese: '日语',
  korean: '韩语',
  expert: '专家级',
  captioning: '图像描述',
  ocr: 'OCR',
  diagram: '图表理解'
};

export const BOARD_LABELS = Object.fromEntries(BOARDS.map(b => [b.id, b.label]));

export const LINK_LABELS = {
  openrouter: 'OpenRouter',
  modelsdev: 'models.dev',
  huggingface: 'HuggingFace',
  lmarena: 'LMArena 榜单',
  livebench: 'LiveBench',
  epoch: 'Epoch AI',
  orank: '用量榜',
  artificialanalysis: 'Artificial Analysis'
};

export function catLabel(id) {
  return CAT_LABELS[id] || id;
}

export function boardLabel(id) {
  return BOARD_LABELS[id] || id;
}

export function linkLabel(id) {
  return LINK_LABELS[id] || id;
}
