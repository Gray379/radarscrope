import { fetchText, HttpError } from './http.js';
import { factsToText } from './describe.js';

// 用户自带 Key 的 AI 接入：只依赖 OpenAI 兼容的 /chat/completions 协议，
// 所以 base URL 填什么都行（DeepSeek / OpenAI / Kimi / GLM / 硅基流动 / 本地 Ollama…）。

export const AI_BASE_HINTS = [
  { label: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'Moonshot / Kimi', url: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { label: '智谱 GLM', url: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { label: '阿里百炼 Qwen', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { label: '硅基流动', url: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { label: '本地 Ollama', url: 'http://localhost:11434/v1', model: 'qwen2.5:7b' }
];

export const AI_TIMEOUT_MS = 45000;

export function normalizeBaseUrl(raw) {
  let u = String(raw || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u.replace(/\/+$/, '');
}

// 把用户填的 base URL 补成完整的 chat/completions 端点
export function chatUrl(raw) {
  const u = normalizeBaseUrl(raw);
  if (!u) return '';
  if (/\/chat\/completions$/i.test(u)) return u;
  if (/\/v\d+$/i.test(u)) return u + '/chat/completions';
  return u + '/v1/chat/completions';
}

export function aiReady(ai) {
  return Boolean(ai && ai.baseUrl && ai.model);
}

export function aiSummary(ai) {
  if (!aiReady(ai)) return '未配置';
  return ai.model + ' @ ' + normalizeBaseUrl(ai.baseUrl);
}

export function originPattern(baseUrl) {
  try {
    const u = new URL(normalizeBaseUrl(baseUrl));
    return u.origin + '/*';
  } catch {
    return null;
  }
}

// 扩展要跨域请求用户自填的域名，必须拿到可选主机权限；非扩展环境（预览/测试）自动跳过
// 明文 HTTP 的放行范围：本机回环、私有网段、局域网域名
const LOOPBACK_HOST = /^(localhost|127(\.\d{1,3}){3}|0\.0\.0\.0|::1)$/i;
const PRIVATE_IP = /^(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/;
const LOCAL_NAME = /(^|\.)(local|localhost|lan|internal|home|localdomain)$/i;

export function isLocalTarget(hostname) {
  const h = String(hostname || '').replace(/^\[|\]$/g, '');
  return LOOPBACK_HOST.test(h) || PRIVATE_IP.test(h) || LOCAL_NAME.test(h);
}

// 传输层风险：https 一律放行；明文 http 只在"没有密钥"或"目标是本机/局域网"时放行，
// 其余情况直接拒绝，避免把 API Key 明文发到公网。
export function transportRisk(ai) {
  const cfg = ai || {};
  const base = normalizeBaseUrl(cfg.baseUrl);
  if (!base) return { level: 'ok', message: '' };
  let u = null;
  try {
    u = new URL(base);
  } catch {
    return { level: 'ok', message: '' };
  }
  if (u.protocol !== 'http:') return { level: 'ok', message: '' };
  const hasKey = Boolean(String(cfg.apiKey || '').trim());
  const host = u.hostname;
  if (!hasKey) {
    return { level: 'warn', message: '明文 HTTP 连接：没填 Key 不会泄露密钥，但同网络的人仍可能看到请求内容。' };
  }
  if (isLocalTarget(host)) {
    return { level: 'warn', message: '明文 HTTP + 密钥，但目标是本机/局域网地址（' + host + '），风险较低；同网络内仍可能被嗅探。' };
  }
  return {
    level: 'block',
    message: '已拒绝在明文 HTTP 上发送 API Key：' + host + ' 不是本机或局域网地址，密钥会明文过网。请改用 https，或把服务放到本机（例如 http://localhost:11434/v1）。'
  };
}

export async function ensureHostPermission(baseUrl) {
  const origin = originPattern(baseUrl);
  if (!origin) return { ok: false, error: 'API 地址不合法' };
  const perms = typeof chrome !== 'undefined' && chrome.permissions ? chrome.permissions : null;
  if (!perms || !perms.request) return { ok: true, skipped: true, origin };
  try {
    const has = await perms.contains({ origins: [origin] });
    if (has) return { ok: true, origin };
    const granted = await perms.request({ origins: [origin] });
    if (granted) return { ok: true, origin };
    let host = '';
    try {
      host = new URL(normalizeBaseUrl(baseUrl)).hostname;
    } catch {
      host = '';
    }
    const plaintextHint = /^http:\/\//i.test(normalizeBaseUrl(baseUrl)) && !isLocalTarget(host)
      ? '；本扩展只对 https 与 localhost / 127.0.0.1 / *.local 放行明文 HTTP，其他 http 地址需自行在 manifest 的 optional_host_permissions 中添加'
      : '';
    return { ok: false, origin, error: '未授权访问 ' + origin + '（可以重新点一次按钮授权）' + plaintextHint };
  } catch (err) {
    return { ok: false, origin, error: String((err && err.message) || err) };
  }
}

export function friendlyError(err) {
  const status = err && err.status;
  const msg = String((err && err.message) || err);
  if ((err && err.cancelled) || msg === '已取消') return '已取消';
  if (status === 401 || status === 403) return '鉴权失败（HTTP ' + status + '）：API Key 不正确，或没有该模型的权限';
  if (status === 404) return '接口不存在（HTTP 404）：检查 base URL 是否少了 /v1，以及模型名是否正确';
  if (status === 429) return '被限流（HTTP 429）：稍后重试或换个 Key';
  if (status >= 500) return '服务端错误（HTTP ' + status + '）：对方服务异常，稍后重试';
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(msg)) {
    return '无法访问该地址：可能未经授权、base URL 写错、服务未启动，或对方不允许跨域';
  }
  return msg;
}

function extractText(data) {
  const choice = (data && Array.isArray(data.choices) && data.choices[0]) || null;
  if (!choice) return '';
  const msg = choice.message || {};
  const content = msg.content;
  if (typeof content === 'string' && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const joined = content.map(part => (typeof part === 'string' ? part : (part && part.text) || '')).join('');
    if (joined.trim()) return joined.trim();
  }
  if (typeof msg.reasoning_content === 'string' && msg.reasoning_content.trim()) return msg.reasoning_content.trim();
  if (typeof choice.text === 'string' && choice.text.trim()) return choice.text.trim();
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  return '';
}

export async function chat(ai, messages, opts = {}) {
  const cfg = ai || {};
  const url = chatUrl(cfg.baseUrl);
  if (!url) throw new HttpError('未填写 API 地址（设置 → AI 接入）', 0, '');
  if (!cfg.model) throw new HttpError('未填写模型名（设置 → AI 接入）', 0, '');
  const risk = transportRisk(cfg);
  if (risk.level === 'block') throw Object.assign(new HttpError(risk.message, 0, url), { code: 'plaintext-key' });
  const headers = { 'content-type': 'application/json' };
  if (cfg.apiKey) headers.authorization = 'Bearer ' + cfg.apiKey;
  const timeoutMs = opts.timeoutMs || AI_TIMEOUT_MS;
  const base = { model: cfg.model, messages, stream: false, temperature: opts.temperature === undefined ? 0.2 : opts.temperature };

  const send = async (payload) => {
    const res = await fetchText(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      timeoutMs,
      maxBytes: 2 * 1024 * 1024,
      includeErrorBody: true,
      signal: opts.signal
    });
    let data;
    try {
      data = JSON.parse(res.text);
    } catch {
      throw Object.assign(new HttpError('返回的不是 JSON，可能不是 OpenAI 兼容接口', res.status, url), { ms: res.ms });
    }
    if (data && data.error) {
      const m = typeof data.error === 'string' ? data.error : data.error.message || JSON.stringify(data.error);
      throw Object.assign(new HttpError(String(m).slice(0, 300), res.status, url), { ms: res.ms });
    }
    return { data, ms: res.ms, status: res.status };
  };

  let out;
  try {
    out = await send(opts.maxTokens ? { ...base, max_tokens: opts.maxTokens } : base);
  } catch (err) {
    // 部分推理模型只认 max_completion_tokens / 不接受 max_tokens，去掉再试一次
    if (opts.maxTokens && err && err.status === 400 && /max_tokens|max_completion_tokens|unsupported|invalid/i.test(err.message)) {
      out = await send(base);
    } else {
      throw err;
    }
  }
  const text = extractText(out.data);
  if (!text) throw Object.assign(new HttpError('响应里没有文本内容', out.status, url), { ms: out.ms });
  return { text, ms: out.ms, url, model: (out.data && out.data.model) || cfg.model, usage: (out.data && out.data.usage) || null };
}

export async function testConnection(ai, opts = {}) {
  const t0 = Date.now();
  const r = await chat(ai, [
    { role: 'system', content: '你是连通性测试助手，严格按用户要求回复。' },
    { role: 'user', content: '请只回复两个字：正常' }
  ], { maxTokens: 32, timeoutMs: opts.timeoutMs || 30000, temperature: 0 });
  return { ok: true, ms: Date.now() - t0, model: r.model, reply: r.text.replace(/\s+/g, ' ').slice(0, 40), url: r.url };
}

export const AI_SYSTEM_PROMPT = '你是严谨的模型资料编辑。只依据用户给出的事实作答，不编造参数、价格或评测数据；输出简体中文。';

export function describePrompt(m, opts = {}) {
  return [
    '根据下面的事实，用一句简体中文（40–70 字）概括这个 AI 模型，帮开发者快速判断它是什么、强在哪、贵不贵。',
    '硬性要求：只输出这一句；不要引号、不要 Markdown、不要项目符号、不要以模型名开头；事实里没有的信息不要写。',
    '',
    factsToText(m, { now: opts.now })
  ].join('\n');
}

export function cleanAiText(raw, m) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^```[a-z]*\s*/i, '').replace(/```$/, '').trim();
  s = s.replace(/^["'“”‘’《]+/, '').replace(/["'“”‘’《]+$/, '').trim();
  s = s.replace(/^[-*•\d.、)\s]+/, '').trim();
  const name = m && m.name ? String(m.name) : '';
  if (name && s.startsWith(name)) {
    s = s.slice(name.length).replace(/^[：:，,、\s]+/, '').trim();
  }
  s = s.replace(/[。；;]+$/, '') + '。';
  if (s.length > 240) s = s.slice(0, 239) + '…';
  return s;
}

export async function describeOne(m, opts = {}) {
  const r = await chat(opts.ai, [
    { role: 'system', content: AI_SYSTEM_PROMPT },
    { role: 'user', content: describePrompt(m, opts) }
  ], { maxTokens: opts.maxTokens || 240, timeoutMs: opts.timeoutMs || AI_TIMEOUT_MS, temperature: 0.3, signal: opts.signal });
  const text = cleanAiText(r.text, m);
  if (text.length < 6) throw new HttpError('AI 返回内容过短，已丢弃', 0, r.url);
  return { text, ms: r.ms, model: r.model };
}

// 批量生成：跳过已有缓存的、失败连续 3 次就停（大概率是配置问题，别继续烧钱）
export async function describeModels(models, opts = {}) {
  const existing = opts.existing || {};
  const limit = Math.max(1, Number(opts.limit) || 20);
  const pending = (models || []).filter(m => m && m.key && !(existing[m.key] && existing[m.key].text));
  const todo = pending.slice(0, limit);
  const out = {
    considered: (models || []).length,
    skipped: (models || []).length - pending.length,
    truncated: Math.max(0, pending.length - todo.length),
    todo: todo.length,
    done: [],
    failed: []
  };
  for (const m of todo) {
    if (opts.signal && opts.signal.aborted) {
      out.cancelled = true;
      break;
    }
    try {
      const r = await describeOne(m, opts);
      const entry = { text: r.text, model: r.model, at: Date.now(), ms: r.ms };
      out.done.push({ key: m.key, name: m.name, ...entry });
      if (opts.onEvent) opts.onEvent({ type: 'done', key: m.key, name: m.name, entry, done: out.done.length, todo: out.todo });
    } catch (err) {
      if (err && err.cancelled) {
        out.cancelled = true;
        break;
      }
      const error = friendlyError(err);
      out.failed.push({ key: m.key, name: m.name, error });
      if (opts.onEvent) opts.onEvent({ type: 'error', key: m.key, name: m.name, error, done: out.done.length, todo: out.todo });
      if (!out.done.length && out.failed.length >= 3) {
        out.aborted = true;
        break;
      }
    }
  }
  return out;
}
