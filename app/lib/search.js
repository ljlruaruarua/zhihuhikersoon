/**
 * 知乎搜索（官方开放平台）
 * GET /api/v1/content/zhihu_search?Query=&Count=
 * 鉴权：Bearer + 秒级 X-Request-Timestamp
 */
const BASE = process.env.ZHIHU_BASE || 'https://developer.zhihu.com';
const TOKEN = process.env.ZHIHU_TOKEN || '';

const hasSearch = Boolean(TOKEN);

async function searchZhihu(query, limit = 3) {
  if (!hasSearch || !query) return [];

  const url = `${BASE}/api/v1/content/zhihu_search?Query=${encodeURIComponent(query)}&Count=${Math.min(
    Math.max(limit, 1),
    10
  )}`;

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: 'Bearer ' + TOKEN,
        'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) {
      console.warn('[zhihu search]', res.status, (await res.text()).slice(0, 200));
      return [];
    }
    const j = await res.json();
    const items = j?.Data?.Items || [];
    return items.slice(0, limit).map((x) => ({
      title: x.Title || '',
      excerpt: (x.ContentText || '').replace(/\s+/g, ' ').trim().slice(0, 240),
      url: x.Url || '',
      author: x.AuthorName || '',
      votes: x.VoteUpCount || 0,
    }));
  } catch (e) {
    console.warn('[zhihu search] 失败:', e.message);
    return [];
  }
}

module.exports = { searchZhihu, hasSearch };
