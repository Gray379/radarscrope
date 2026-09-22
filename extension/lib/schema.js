const OWNER = {
  openai: 'openai', chatgpt: 'openai', 'openai-community': 'openai',
  anthropic: 'anthropic', claude: 'anthropic',
  google: 'google', 'google-ai': 'google', 'google-deepmind': 'google', deepmind: 'google', gemini: 'google',
  'google-vertex': 'google', vertex: 'google', gemma: 'google', learnlm: 'google',
  meta: 'meta', 'meta-llama': 'meta', llama: 'meta', facebook: 'meta',
  mistralai: 'mistral', mistral: 'mistral', 'mistral-ai': 'mistral',
  deepseek: 'deepseek', 'deepseek-ai': 'deepseek',
  qwen: 'qwen', qwenlm: 'qwen', alibaba: 'qwen', 'alibaba-cn': 'qwen', tongyi: 'qwen',
  moonshotai: 'moonshot', moonshot: 'moonshot', kimi: 'moonshot',
  'z-ai': 'zhipu', zai: 'zhipu', 'zai-org': 'zhipu', zhipu: 'zhipu', zhipuai: 'zhipu', thudm: 'zhipu', glm: 'zhipu',
  xai: 'xai', 'x-ai': 'xai', grok: 'xai',
  microsoft: 'microsoft', msft: 'microsoft', phi: 'microsoft',
  amazon: 'amazon', nova: 'amazon',
  nvidia: 'nvidia', nemotron: 'nvidia',
  cohere: 'cohere', aya: 'cohere',
  ai21: 'ai21', 'ai21labs': 'ai21', jamba: 'ai21',
  ibm: 'ibm', 'ibm-granite': 'ibm', granite: 'ibm',
  bytedance: 'bytedance', 'byte-dance': 'bytedance', 'bytedance-seed': 'bytedance', seed: 'bytedance', doubao: 'bytedance', volcengine: 'bytedance',
  minimax: 'minimax', minimaxi: 'minimax', minimaxai: 'minimax',
  baidu: 'baidu', ernie: 'baidu',
  tencent: 'tencent', hunyuan: 'tencent',
  stepfun: 'stepfun', 'stepfun-ai': 'stepfun',
  xiaomi: 'xiaomi', mimo: 'xiaomi', xiaomimimo: 'xiaomi',
  '01-ai': '01ai', '01ai': '01ai', yi: '01ai',
  inclusionai: 'inclusionai', 'inclusion-ai': 'inclusionai', ant: 'inclusionai',
  longcat: 'longcat', meituan: 'longcat',
  sensenova: 'sensenova', sensetime: 'sensenova', sensechat: 'sensenova',
  openbmb: 'openbmb', minicpm: 'openbmb',
  allenai: 'allenai', ai2: 'allenai',
  nousresearch: 'nous', nous: 'nous',
  liquid: 'liquid', liquidai: 'liquid',
  sakana: 'sakana', sakanaai: 'sakana',
  upstage: 'upstage', solar: 'upstage',
  reka: 'reka', rekaai: 'reka',
  tii: 'tii', falcon: 'tii',
  sarvam: 'sarvam', 'sarvam-ai': 'sarvam',
  perplexity: 'perplexity', pplx: 'perplexity', sonar: 'perplexity',
  'LG AI Research': 'lg', lg: 'lg', exaone: 'lg',
  openchat: 'openchat', stabilityai: 'stability', 'stability-ai': 'stability',
  baichuan: 'baichuan', internlm: 'internlm', 'shanghai-ai-lab': 'internlm', opengvlab: 'opengvlab', baai: 'baai',
  iflytek: 'iflytek', spark: 'iflytek', 'zhipuai-cn': 'zhipu'
};

const HOST = {
  groq: 'groq', cerebras: 'cerebras', togetherai: 'together', together: 'together',
  deepinfra: 'deepinfra', 'fireworks-ai': 'fireworks', fireworks: 'fireworks',
  nebius: 'nebius', siliconflow: 'siliconflow', 'siliconflow-cn': 'siliconflow',
  'novita-ai': 'novita', novita: 'novita', modelscope: 'modelscope', openrouter: 'openrouter',
  hyperbolic: 'hyperbolic', baseten: 'baseten', parasail: 'parasail', lambda: 'lambda',
  'ollama-cloud': 'ollama', ollama: 'ollama', vercel: 'vercel', cloudflare: 'cloudflare',
  'cloudflare-ai-gateway': 'cloudflare', 'cloudflare-workers-ai': 'cloudflare',
  'github-copilot': 'github', databricks: 'databricks', scaleway: 'scaleway',
  'sap-ai-core': 'sap', digitalocean: 'digitalocean', vultr: 'vultr', chutes: 'chutes',
  nvidia: 'nvidia', 'azure-ai': 'azure', 'amazon': 'amazon', 'google-vertex': 'google',
  'inference-net': 'inference-net', 'nex-agi': 'nex', aliyun: 'qwen', 'alibaba-cloud': 'qwen',
  'volcengine-ark': 'bytedance', 'tencent-cloud': 'tencent', 'baidu-qianfan': 'baidu'
};

export const VENDOR_NAMES = {
  openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google', meta: 'Meta', mistral: 'Mistral',
  deepseek: 'DeepSeek', qwen: 'Alibaba / Qwen', moonshot: 'Moonshot (Kimi)', zhipu: 'Z.ai / 智谱',
  xai: 'xAI', microsoft: 'Microsoft', azure: 'Azure', amazon: 'Amazon', nvidia: 'NVIDIA',
  cohere: 'Cohere', ai21: 'AI21', ibm: 'IBM', bytedance: '字节跳动 / Seed', minimax: 'MiniMax',
  baidu: '百度', tencent: '腾讯', stepfun: '阶跃星辰', xiaomi: '小米', '01ai': '01.AI',
  inclusionai: 'InclusionAI', longcat: '美团 / LongCat', sensenova: '商汤', openbmb: '面壁智能',
  allenai: 'Allen AI', nous: 'Nous Research', liquid: 'Liquid AI', sakana: 'Sakana AI',
  upstage: 'Upstage', reka: 'Reka', tii: 'TII', sarvam: 'Sarvam', perplexity: 'Perplexity',
  lg: 'LG AI', stability: 'Stability AI', baichuan: '百川智能', internlm: '上海AI Lab',
  opengvlab: 'OpenGVLab', baai: 'BAAI', iflytek: '科大讯飞', groq: 'Groq', cerebras: 'Cerebras',
  together: 'Together', deepinfra: 'DeepInfra', fireworks: 'Fireworks', nebius: 'Nebius',
  siliconflow: 'SiliconFlow', novita: 'Novita', modelscope: 'ModelScope', openrouter: 'OpenRouter',
  ollama: 'Ollama', vercel: 'Vercel', cloudflare: 'Cloudflare', github: 'GitHub', databricks: 'Databricks'
};

const PATTERNS = [
  [/(^|[\W_])(gpt|chatgpt|davinci|codex|gpt-oss|o[1-9](-mini|-pro)?)([\W_]|$)/, 'openai'],
  [/claude/, 'anthropic'],
  [/(gemini|gemma|palm-|learnlm)/, 'google'],
  [/(llama|meta-llama)/, 'meta'],
  [/(qwen|qwq|tongyi|qwenvl)/, 'qwen'],
  [/deepseek/, 'deepseek'],
  [/(mistral|mixtral|codestral|magistral|devstral|pixtral|ministral)/, 'mistral'],
  [/(^|[\W_])(glm|chatglm)/, 'zhipu'],
  [/(kimi|moonshot)/, 'moonshot'],
  [/grok/, 'xai'],
  [/(ernie|wenxin)/, 'baidu'],
  [/hunyuan/, 'tencent'],
  [/(doubao|seed-oss|seed1|ui-tars)/, 'bytedance'],
  [/minimax/, 'minimax'],
  [/step-[0-9]/, 'stepfun'],
  [/(^|[\W_])yi(-|[\d])/, '01ai'],
  [/mimo/, 'xiaomi'],
  [/granite/, 'ibm'],
  [/(^|[\W_])(command|aya|embed-english)/, 'cohere'],
  [/(jamba|jurassic)/, 'ai21'],
  [/nemotron/, 'nvidia'],
  [/(phi-[0-9]|wizardlm)/, 'microsoft'],
  [/falcon/, 'tii'],
  [/(olmo|molmo)/, 'allenai'],
  [/(hermes|nous-)/, 'nous'],
  [/(lfm[0-9]|liquid)/, 'liquid'],
  [/sarvam/, 'sarvam'],
  [/reka/, 'reka'],
  [/(amazon[.-]?nova|nova[.-](lite|pro|micro|premier)|titan-)/, 'amazon'],
  [/(ling-|ring-)/, 'inclusionai'],
  [/longcat/, 'longcat'],
  [/(sensenova|sensechat)/, 'sensenova'],
  [/minicpm/, 'openbmb'],
  [/exaone/, 'lg'],
  [/baichuan/, 'baichuan'],
  [/internlm/, 'internlm']
];

export const HF_CHAT_TAGS = new Set([
  'text-generation', 'conversational', 'image-text-to-text', 'any-to-any', 'text2text-generation',
  'audio-text-to-text', 'visual-question-answering', 'video-text-to-text', 'text-generation-inference'
]);

export function titleCase(s) {
  return String(s || '').split(/[-_\s]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

export function normVendor(raw) {
  const k = String(raw || '').toLowerCase().trim();
  if (!k) return null;
  return OWNER[k] || HOST[k] || null;
}

export function isKnownVendor(raw) {
  const k = String(raw || '').toLowerCase().trim();
  return Boolean(OWNER[k]);
}

export function vendorDisplay(id) {
  if (!id) return '未知';
  return VENDOR_NAMES[id] || titleCase(id);
}

export function inferVendor(hints) {
  const { id, provider, author } = hints || {};
  const pid = String(provider || '').toLowerCase().trim();
  const aid = String(author || '').toLowerCase().trim();
  const raw = String(id || '').toLowerCase();
  const prefix = raw.includes('/') ? raw.split('/')[0] : '';
  if (prefix) {
    if (OWNER[prefix]) return OWNER[prefix];
  }
  for (const c of [pid, aid]) {
    if (c && OWNER[c]) return OWNER[c];
  }
  for (const [re, v] of PATTERNS) if (re.test(raw)) return v;
  for (const c of [aid, pid]) {
    if (c) return HOST[c] || c;
  }
  if (prefix) return HOST[prefix] || prefix;
  return null;
}

export function stripVariant(id) {
  return String(id || '').trim().split(':')[0];
}

export function variantOf(id) {
  const s = String(id || '');
  return s.includes(':') ? s.split(':').slice(1).join(':') : null;
}

export function modelId(id) {
  const parts = stripVariant(id).toLowerCase().trim().split('/');
  return parts[parts.length - 1];
}

const STRIP_SUFFIX = ['preview', 'latest', 'exp', 'experimental', 'rc', 'beta', 'instruct', 'chat',
  'it', 'base', 'hf', 'gguf', 'awq', 'gptq', 'fp8', 'fp16', 'bf16', 'int4', 'int8', 'quantized',
  'free', 'online', 'extended', 'nostream', 'stable', 'ga', 'final'];

export function stem(id) {
  let s = stripVariant(id).toLowerCase().trim();
  s = s.split('/').pop() || s;
  s = s.replace(/[_.\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  for (let pass = 0; pass < 6; pass++) {
    const before = s;
    s = s.replace(/-(19|20)\d{2}-\d{1,2}-\d{1,2}$/, '');
    s = s.replace(/-(19|20)\d{6}$/, '');
    s = s.replace(/-(19|20)\d{2}$/, '');
    s = s.replace(/-(\d{1,2})-(\d{1,2})-(19|20)\d{2}$/, '');
    s = s.replace(/-\d{6}$/, '');
    s = s.replace(/-\d{4}$/, (m) => /\d/.test(s.slice(0, -m.length)) ? '' : m);
    s = s.replace(/-\d{3}$/, (m) => /\d/.test(s.slice(0, -m.length)) ? '' : m);
    for (const t of STRIP_SUFFIX) {
      if (s.endsWith('-' + t)) s = s.slice(0, -(t.length + 1));
    }
    s = s.replace(/-+/g, '-').replace(/^-|-$/g, '');
    if (s === before) break;
  }
  return s;
}

export function isFreeVariant(id, promptPrice) {
  const s = String(id || '').toLowerCase();
  if (/:free$/.test(s)) return true;
  return promptPrice === 0;
}
