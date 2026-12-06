/**
 * 模型调用 · 可切换
 *   LLM_PROVIDER=deepseek（默认）| zhihu
 * zhihu 走知乎直答 API，OpenAI 兼容，但没有 response_format，JSON 靠提示词 + 容错解析。
 */
const PROVIDER = (process.env.LLM_PROVIDER || 'deepseek').toLowerCase();

const DS_URL = process.env.API_URL || 'https://api.deepseek.com/chat/completions';
const DS_MODEL = process.env.MODEL || 'deepseek-chat';

const ZH_BASE = process.env.ZHIHU_BASE || 'https://developer.zhihu.com';
const ZH_CHAT_URL = ZH_BASE + '/v1/chat/completions';
const ZH_MODEL = process.env.ZHIHU_MODEL || 'zhida-thinking-1p5';
const ZH_TOKEN = process.env.ZHIHU_TOKEN || '';

const ts = () => String(Math.floor(Date.now() / 1000));

async function deepseek(messages, { json, temperature, maxTokens }) {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new Error('没有配置 DEEPSEEK_API_KEY');

  const body = { model: DS_MODEL, messages, temperature, max_tokens: maxTokens };
  if (json) body.response_format = { type: 'json_object' };

  const res = await fetch(DS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`DeepSeek ${res.status}：${text.slice(0, 300)}`);
  return JSON.parse(text).choices?.[0]?.message?.content ?? '';
}

async function zhihu(messages, { maxTokens }) {
  if (!ZH_TOKEN) throw new Error('没有配置 ZHIHU_TOKEN');

  const res = await fetch(ZH_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + ZH_TOKEN,
      'X-Request-Timestamp': ts(),
    },
    body: JSON.stringify({ model: ZH_MODEL, messages, stream: false }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`知乎直答 ${res.status}：${text.slice(0, 300)}`);

  const data = JSON.parse(text);
  return data?.choices?.[0]?.message?.content ?? data?.Data?.Content ?? '';
}

async function chat(messages, { json = false, temperature = 1.0, maxTokens = 2000, provider } = {}) {
  const p = (provider || PROVIDER).toLowerCase();
  if (p === 'zhihu') return zhihu(messages, { maxTokens, temperature });
  return deepseek(messages, { json, temperature, maxTokens });
}

/** 模型可能把 JSON 包在 ``` 里，或者在前后唠叨一句，这里兜住 */
function parseJsonLoose(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  const first = s.search(/[[{]/);
  if (first > 0) s = s.slice(first);
  const lastBrace = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']'));
  if (lastBrace > 0) s = s.slice(0, lastBrace + 1);
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

module.exports = { chat, parseJsonLoose, PROVIDER, DS_MODEL, ZH_MODEL };
