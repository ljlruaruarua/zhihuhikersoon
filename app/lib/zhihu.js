/**
 * 知乎收藏：只用 Access Secret，读「当前调用方本人」的公开收藏。
 * 不传 X-OAuth-Token 就是查自己，不需要 OAuth 审批。
 */
const BASE = process.env.ZHIHU_BASE || 'https://developer.zhihu.com';
const TOKEN = process.env.ZHIHU_TOKEN || '';

const headers = () => ({
  Authorization: 'Bearer ' + TOKEN,
  'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
  'Content-Type': 'application/json',
});

const hasToken = Boolean(TOKEN);

async function api(path) {
  const res = await fetch(BASE + path, { headers: headers() });
  const text = await res.text();
  if (!res.ok) throw new Error(`知乎 ${res.status}: ${text.slice(0, 200)}`);
  const j = JSON.parse(text);
  if (j.Code !== 0) throw new Error(j.Message || '知乎接口返回错误');
  return j.Data;
}

/** 近期公开收藏 */
async function fetchCollections(limit = 30) {
  const d = await api(`/api/v1/user/collections?Limit=${limit}`);
  return (d.Items || []).map((x) => ({
    source: 'zhihu',
    type: x.ContentType || 'answer',
    extId: (x.Url || '').split('/').pop() || String(x.FavTime || ''),
    url: x.Url || '',
    title: x.Title || '',
    summary: x.Summary || '',
    author: x.Author?.Name || '',
    favTime: x.FavTime || 0,
    favlists: (x.Favlists || []).map((f) => f.Title).filter(Boolean),
    likes: x.LikeCount || 0,
  }));
}

/** 收藏夹列表 */
async function fetchFavlists(limit = 20) {
  const d = await api(`/api/v1/user/favlists?Limit=${limit}`);
  return (d.Items || []).map((x) => ({
    title: x.Title || '',
    url: x.Url || '',
    token: x.UrlToken || 0,
    count: x.ContentCount ?? x.Count ?? null,
  }));
}


/** 官方「问题推荐」：给出适合回答的问题（比搜索准，因为它知道你是谁） */
async function recommendQuestions(topic, count = 5) {
  const q = String(topic || '').trim();
  if (!q) return [];
  const d = await api('/api/v1/user/question_recommendations?Query=' + encodeURIComponent(q) + '&Count=' + count);
  return (d.Items || []).map((x) => ({ title: x.Title || '', url: x.Url || '' })).filter((x) => x.title);
}

/** 官方「我的创作全文」：能读到本人已发布内容的全文（绕过 403） */
async function contentDetail(url) {
  const d = await api('/api/v1/user/content_detail?ContentUrl=' + encodeURIComponent(url));
  return { title: d.Title || '', body: d.Body || '', type: d.ContentType || '' };
}

module.exports = { fetchCollections, fetchFavlists, recommendQuestions, contentDetail, hasToken };
