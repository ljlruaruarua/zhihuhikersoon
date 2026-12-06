/**
 * B 站采集：拿标题/时长/字幕。
 * 字幕优先本地缓存，其次用 SESSDATA 走接口（会过期，赛前要重取）。
 */
const fs = require('fs');
const path = require('path');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36';

const TRANS_DIR = path.join(__dirname, '..', '..', 'data', 'transcripts');

const bvOf = (input) => {
  const m = String(input).match(/BV[0-9A-Za-z]{10}/);
  return m ? m[0] : null;
};

const cookie = () => {
  const s = process.env.BILI_SESSDATA || '';
  return s ? { Cookie: 'SESSDATA=' + s } : {};
};

// 机房 IP 不带 buvid3 会被 B 站风控返回 412
const BUVID = process.env.BILI_BUVID || '8E7A1B2C-5D3F-4A21-9C8B-0123456789ABinfoc';

const headers = () => ({
  'User-Agent': UA,
  Referer: 'https://www.bilibili.com/',
  Origin: 'https://www.bilibili.com',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  Cookie: 'buvid3=' + BUVID + '; b_nut=1700000000; ' + (process.env.BILI_SESSDATA ? 'SESSDATA=' + process.env.BILI_SESSDATA : ''),
});

const ts = (s) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

async function getJson(url) {
  const r = await fetch(url, { headers: headers() });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/** 标题、作者、时长、cid */
async function fetchMeta(bvid) {
  const j = await getJson(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`);
  if (j.code !== 0) throw new Error('取视频信息失败：' + j.message);
  const d = j.data;
  const cid = d.cid || d.pages?.[0]?.cid;
  return { bvid, title: d.title, uploader: d.owner?.name, duration: d.duration, cid };
}

/** 字幕：本地缓存 > 接口 */
async function fetchTranscript(bvid, cid) {
  const cache = path.join(TRANS_DIR, bvid + '.txt');
  if (fs.existsSync(cache)) {
    const cached = fs.readFileSync(cache, 'utf8');
    // 太短的多半是上次失败写进去的坏稿，不能信
    if (cached.trim().length >= 120) return { text: cached, from: 'cache' };
    try { fs.unlinkSync(cache); } catch {}
  }

  if (!process.env.BILI_SESSDATA) return { text: null, from: 'none' };

  try {
    const j = await getJson(`https://api.bilibili.com/x/player/v2?bvid=${bvid}&cid=${cid}`);
    const subs = j?.data?.subtitle?.subtitles || [];
    if (!subs.length) return { text: null, from: 'no-subtitle' };

    // 有的轨道会返回空的 subtitle_url，跳过它们
    const order = ['zh-CN', 'ai-zh'];
    let pick = null;
    for (const lan of order) {
      pick = subs.find((x) => x.lan === lan && x.subtitle_url);
      if (pick) break;
    }
    if (!pick) pick = subs.find((x) => x.subtitle_url);
    if (!pick) return { text: null, from: 'no-url' };

    let url = pick.subtitle_url;
    if (url.startsWith('//')) url = 'https:' + url;

    const body = await getJson(url);
    const text = (body.body || []).map((x) => `[${ts(x.from)}] ${x.content.trim()}`).join('\n');
    if (!text || text.trim().length < 120) return { text: null, from: 'too-short' };
    fs.mkdirSync(TRANS_DIR, { recursive: true });
    fs.writeFileSync(cache, text, 'utf8');
    return { text, from: 'api' };
  } catch (e) {
    return { text: null, from: 'error:' + e.message };
  }
}

/** 一条链接 → 一条素材 */
async function ingest(input) {
  const bvid = bvOf(input);
  if (!bvid) throw new Error('不是可识别的 B 站链接：' + input);

  const meta = await fetchMeta(bvid);
  const sub = await fetchTranscript(bvid, meta.cid);

  return {
    bvid,
    url: `https://www.bilibili.com/video/${bvid}/`,
    title: meta.title,
    uploader: meta.uploader,
    duration: meta.duration,
    transcript: sub.text,
    transcriptFrom: sub.from,
  };
}

module.exports = { ingest, fetchMeta, fetchTranscript, bvOf, TRANS_DIR };
