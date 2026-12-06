/**
 * 收藏夹控制台 · 分享 → 分类 → 让她写信 → 定时寄出
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const envPath = path.join(__dirname, 'lib', '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const store = require('./lib/db');
const als = require('./lib/als');
const bili = require('./lib/bili');
const mail = require('./lib/mail');
const { composeLetter, planLetter, lint, digestItem } = require('./lib/prompt');
const { chat, parseJsonLoose } = require('./lib/llm');
const { buildRoute, progressOf } = require('./lib/route');
const { searchZhihu, hasSearch } = require('./lib/search');
const zhihu = require('./lib/zhihu');
const web = require('./lib/web');
const youtube = require('./lib/youtube');
const { checkTranscriptMatch } = require('./lib/verify');
const asr = require('./lib/asr');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MODEL = process.env.MODEL || 'deepseek-chat';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const sendJson = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
};

async function readBody(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    return JSON.parse(body || '{}');
  } catch {
    return null;
  }
}


const asArray = (v) => {
  if (Array.isArray(v)) return v;
  if (!v) return [];
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};

const safe = (s, f) => {
  try {
    return s ? JSON.parse(s) : f;
  } catch {
    return f;
  }
};

// ---------- 素材 ----------
function itemView(i) {
  return {
    id: i.id,
    bvid: i.bvid,
    title: i.title,
    uploader: i.uploader,
    duration: i.duration,
    topic: i.topic || '',
    shared: Boolean(i.shared_at),
    hasTranscript: Boolean(i.transcript),
    source: i.source || 'bili',
    site: i.source === 'web' ? (i.uploader || '') : '',
    transcriptOk: i.trans_flag !== 0,
    used: Boolean(i.used_at),
    groupId: i.value_group_id || null,
    useNote: i.use_note || '',
    shots: store.shotsFor(i.id),
    shotPath: i.shot_path || '',
    shotColors: (() => { try { return i.shot_colors ? JSON.parse(i.shot_colors) : []; } catch { return []; } })(),
    musicFrom: i.music_from ?? null,
    musicTo: i.music_to ?? null,
    summary: i.summary || '',
    keypoints: safe(i.keypoints, []),
    cover: i.bvid ? `https://i0.hdslb.com/bfs/archive/${i.bvid}.jpg` : '',
    url: i.url,
  };
}

/**
 * 分类：按「学科 / 领域」分，不按「内容形式」分。
 * 只看标题必然分错，所以带上摘要和正文开头。
 */
const TAXONOMY = [
  '历史', '科普', '数学', '物理', '生物', '医学', '天文',
  '经济', '社会', '心理', '哲学', '文学', '写作',
  '技术', '产品', '设计', '职场', '教育', '法律',
  '国际关系', '军事', '艺术', '音乐', '影视',
];

async function classify(title, summary, transcriptHead) {
  const ctx = [
    '标题：' + (title || ''),
    summary ? '摘要：' + summary : '',
    transcriptHead ? '正文开头：' + String(transcriptHead).slice(0, 300) : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const raw = await chat(
      [
        {
          role: 'system',
          content: `你在给一条内容打「学科领域」标签。

规则：
- 标签是它讲的东西属于哪个领域，不是它做成什么形式。
- 「探店」「vlog」「开箱」「reaction」「合集」这类是形式，禁止使用。
- 优先从这份清单里选：${TAXONOMY.join('、')}。
- 清单里确实没有合适的，才自己造一个 2 到 4 个字的领域名。
- 只输出 JSON：{"label":"标签","why":"一句话理由"}`,
        },
        { role: 'user', content: ctx },
      ],
      { json: true, temperature: 0.2, maxTokens: 120, provider: process.env.PLAN_PROVIDER }
    );

    const parsed = parseJsonLoose(raw) || {};
    const label = String(parsed.label || '').replace(/["'「」\s。.]/g, '').slice(0, 6);
    if (!label) return '未分类';

    // 兜一层：形式类标签不接受
    if (/探店|vlog|开箱|合集|reaction|测评/i.test(label)) return '未分类';

    return label;
  } catch {
    return '未分类';
  }
}

/** 重新分类全部素材（改了分类规则之后用） */
async function apiReclassify(req, res) {
  const items = store.allItems();
  let changed = 0;
  for (const it of items) {
    const before = it.topic || '';
    const after = await classify(it.title, it.summary, it.transcript);
    if (after && after !== before) {
      store.setTopic(it.id, after);
      changed++;
    }
  }
  sendJson(res, 200, { total: items.length, changed });
}

// ---------- 接口 ----------
async function apiShare(req, res) {
  const p = await readBody(req);
  if (!p) return sendJson(res, 400, { error: '请求体不是合法 JSON' });

  // 已经入库的素材，只补一次分享
  if (Array.isArray(p.ids) && p.ids.length) {
    for (const id of p.ids) {
      const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(Number(id));
      if (!row) continue;
      store.shareItem(row.id);
      if (!row.topic) store.setTopic(row.id, await classify(row.title, row.summary, row.transcript));
    }
    return sendJson(res, 200, { results: p.ids.map((id) => ({ ok: true, id })) });
  }

  const urls = (p.urls || []).map((s) => String(s).trim()).filter(Boolean);
  if (!urls.length) return sendJson(res, 400, { error: '没有收到链接' });

  const out = [];
  for (const u of urls) {
    try {
      // B 站视频走视频管线，其它链接（知乎文章/图文/博客）走通用网页管线
      const isBiliVideo = /bilibili\.com\/video\/BV|b23\.tv\//i.test(u);
      let got;
      if (isBiliVideo) got = await bili.ingest(u);
      else if (youtube.isYoutube(u)) got = await youtube.ingest(u);
      else {
        try {
          got = await web.ingest(u);
        } catch (e) {
          // 知乎文章对爬虫 403，但官方「我的创作全文」能读本人发布的
          if (/zhihu\.com/.test(u) && zhihu.hasToken) {
            const d = await zhihu.contentDetail(u);
            if (d && d.body) {
              got = {
                bvid: null,
                url: u,
                title: d.title || '知乎内容',
                uploader: 'zhihu.com',
                duration: null,
                transcript: d.body.slice(0, 30000),
                source: 'zhihu',
                transcriptFrom: 'api',
              };
            } else throw e;
          } else throw e;
        }
      }

      // 字幕可能挂错：先验一遍再入库
      if (got.transcript) {
        const chk = await checkTranscriptMatch(got.title, got.transcript);
        if (!chk.match) {
          got.transcript = null;
          got.transcriptFrom = 'mismatch:' + chk.why;
          dropTranscriptCache(got.bvid); // 缓存里的也是串台稿，删掉
        }
      }

      const saved = store.addItem(got);
      if (got.transcript) {
        store.setTransFlag(saved.id, true); // 抓到了就复位，别留着旧的「存疑」标记
      } else {
        store.clearTranscript(saved.id);
      }
      const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(saved.id);

      if (!row.shared_at) store.shareItem(row.id);

      let digest = null;
      if (row.transcript && !row.summary) {
        digest = await digestItem(row);
        if (digest) store.saveDigest(row.id, { summary: digest.summary, keypoints: digest.keypoints, notes: JSON.stringify(digest.quotes || []) });
      }

      let topic = row.topic;
      if (!topic) {
        topic = await classify(row.title, digest?.summary || row.summary, row.transcript);
        store.setTopic(row.id, topic);
      }

      out.push({ ok: true, id: row.id, title: row.title, topic, hasTranscript: Boolean(row.transcript) });
    } catch (e) {
      out.push({ ok: false, url: u, error: e.message });
    }
  }
  sendJson(res, 200, { results: out });
}

function apiLibrary(res) {
  const items = store.allItems().map(itemView);
  sendJson(res, 200, { items, topics: store.topics() });
}

function apiShared(res) {
  sendJson(res, 200, { items: store.sharedItems().map(itemView) });
}

/** 取这批素材所在分区的知乎问答（只读缓存） */
function groupQuestionsFor(items) {
  const gids = [...new Set(items.map((i) => i.value_group_id).filter(Boolean))];
  const out = [];
  for (const gid of gids) {
    for (const q of store.questionsByGroup(gid).slice(0, 2)) {
      out.push({ title: q.title, url: q.url });
    }
  }
  return out.slice(0, 4);
}
async function apiCompose(req, res) {
  const p = (await readBody(req)) || {};
  const topic = p.topic || null;
  const count = Math.min(Number(p.count) || 3, 5);

  const groupId = p.groupId ? Number(p.groupId) : null;
  const itemIds = Array.isArray(p.itemIds) ? p.itemIds.map(Number).filter(Boolean) : [];

  let pool = store.sharedByTopic(null, 400);
  if (itemIds.length) {
    // 用户明确勾了几条，就只写这几条
    pool = pool.filter((i) => itemIds.includes(i.id));
  } else if (groupId) {
    pool = pool.filter((i) => i.value_group_id === groupId);
  } else if (topic) {
    pool = pool.filter((i) => i.topic === topic);
  }
  if (!pool.length) return sendJson(res, 400, { error: '这个分类下还没有分享给她的东西' });

  // 只拿「真看过」的素材：没有摘要/要点的（字幕缺失、字幕不符）不参与写信，
  // 否则模型会为了凑内容而编。
  const fresh = pool.filter((i) => !i.used_at);
  const items = fresh
    .filter((i) => i.summary || (i.keypoints && i.keypoints.length))
    .slice(0, count);
  if (!items.length) {
    return sendJson(res, 400, {
      error: fresh.length
        ? '这些都还没有内容（字幕缺失或字幕对不上），先补一条有字幕的再来'
        : '能用的素材都已经写过了，先去收藏几条新的',
      skipped: pool.map((i) => ({ id: i.id, title: i.title, used: Boolean(i.used_at) })),
    });
  }

  const memories = store.recentMemories(3).map((m) => ({ content: m.content }));

  // 第一步：先想清楚要说什么、要不要查资料
  const plan = await planLetter(items);

  // 第二步：真去查（没配知乎 token 就跳过，绝不编）
  const lookups = [];
  for (const q of plan.queries || []) {
    const found = await searchZhihu(q, 2);
    lookups.push(...found);
  }

  // 第三步：写。不合格就带着打回原因重写一次
  let letter = null;
  let problems = [];
  let attempts = 0;
  while (attempts < 3) {
    attempts++;
    letter = await composeLetter({ items, memories, plan, lookups, searched: hasSearch, feedback: problems });
    problems = lint(
      letter.body,
      letter.title,
      items.filter((i) => !i.summary && !i.keypoints?.length).length
    );
    if (!problems.length) break;
  }

  const hard = problems.filter((x) => !x.startsWith('（建议）'));

  if (hard.length) {
    return sendJson(res, 200, {
      rejected: true,
      problems: hard,
      draft: { title: letter.title, body: letter.body },
      material: items.map((i) => ({ id: i.id, title: i.title })),
    });
  }

  const saved = store.saveLetter(letter.title, letter.body, letter.refs);
  for (const it of items) store.markUsed(it.id);

  // 默认写完就寄：用户先收到邮件，平台只是存档
  const recipient = p.to || process.env.MAIL_TO_TEST || '';
  let sent = null;
  if (p.autoSend !== false && recipient) {
    try {
      await mail.sendLetter({
        to: recipient,
        title: saved.title,
        body: saved.body,
        refs: saved.refs,
        siteUrl: p.siteUrl || '',
      });
      store.markSent(saved.id, recipient);
      store.setSchedule(saved.id, p.scheduledAt || null, 'sent');
      sent = recipient;
    } catch (e) {
      sent = null;
      problems.push('寄出失败：' + e.message);
    }
  }
  if (!sent) {
    store.setSchedule(saved.id, p.scheduledAt || null, p.scheduledAt ? 'scheduled' : 'draft');
  }

  sendJson(res, 200, {
    letter: saved,
    sent,
    attempts,
    problems,
    plan,
    lookups: lookups.map((l) => ({ title: l.title, url: l.url })),
    searched: hasSearch,
    material: items.map((i) => ({ id: i.id, title: i.title, bvid: i.bvid, topic: i.topic })),
  });
}

async function apiSend(req, res) {
  const p = await readBody(req);
  if (!p?.to) return sendJson(res, 400, { error: '缺少收件地址' });

  const id = p.letterId || store.latestLetter()?.id;
  const letter = store.letterById(id);
  if (!letter) return sendJson(res, 404, { error: '没有这封信' });

  const info = await mail.sendLetter({ to: p.to, title: letter.title, body: letter.body, refs: letter.refs, siteUrl: p.siteUrl || '' });
  store.markSent(letter.id, p.to);
  store.setSchedule(letter.id, letter.scheduled_at || null, 'sent');

  sendJson(res, 200, { ok: true, messageId: info.messageId, accepted: info.accepted });
}

async function apiSchedule(req, res) {
  const p = await readBody(req);
  const id = p?.letterId || store.latestLetter()?.id;
  if (!id) return sendJson(res, 404, { error: '没有这封信' });
  store.setSchedule(id, p.at || null, p.at ? 'scheduled' : 'draft');
  sendJson(res, 200, { ok: true, letterId: id, at: p.at || null });
}

async function apiDigestAll(req, res) {
  const pending = store.itemsNeedingDigest();
  let done = 0;
  for (const it of pending.slice(0, 6)) {
    if (!it.transcript) continue;
    try {
      const d = await digestItem(it);
      if (d) {
        store.saveDigest(it.id, { summary: d.summary, keypoints: d.keypoints, notes: JSON.stringify(d.quotes || []) });
        done++;
      }
    } catch {}
  }
  sendJson(res, 200, { done, pending: pending.length });
}

async function apiTopicalize(req, res) {
  const items = store.allItems().filter((i) => !i.topic);
  let done = 0;
  for (const it of items.slice(0, 20)) {
    const t = await classify(it.title, it.summary);
    store.setTopic(it.id, t);
    done++;
  }
  sendJson(res, 200, { done });
}


/** 看看能读到什么知乎收藏 */
async function apiZhihuPreview(req, res) {
  if (!zhihu.hasToken) return sendJson(res, 400, { error: '没有配置 ZHIHU_TOKEN' });
  try {
    const [collections, favlists] = await Promise.all([
      zhihu.fetchCollections(20),
      zhihu.fetchFavlists(20),
    ]);
    sendJson(res, 200, { collections, favlists });
  } catch (e) {
    sendJson(res, 500, { error: e.message });
  }
}

/** 一键导入知乎公开收藏 */
async function apiImportZhihu(req, res) {
  if (!zhihu.hasToken) return sendJson(res, 400, { error: '没有配置 ZHIHU_TOKEN' });
  const p = (await readBody(req)) || {};
  const limit = Math.min(Number(p.limit) || 10, 20);

  try {
    const list = await zhihu.fetchCollections(limit);
    if (!list.length) {
      return sendJson(res, 200, {
        results: [],
        note: '知乎只返回公开收藏。你的收藏可能是私密的，去知乎把某个收藏夹设为公开后再试。',
      });
    }

    const out = [];
    for (const x of list) {
      const saved = store.addItem({
        bvid: null,
        url: x.url,
        title: x.title,
        uploader: x.author,
        duration: null,
        transcript: x.summary,     // 知乎给的是摘要，够写信
        source: 'zhihu',
      });
      const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(saved.id);
      if (!row.shared_at) store.shareItem(row.id);
      if (row.transcript && !row.summary) {
        try {
          const d = await digestItem(row);
          if (d) store.saveDigest(row.id, { summary: d.summary, keypoints: d.keypoints, notes: JSON.stringify(d.quotes || []) });
        } catch {}
      }
      if (!row.topic) store.setTopic(row.id, await classify(row.title, row.summary));
      out.push({ ok: true, id: row.id, title: row.title });
    }
    sendJson(res, 200, { results: out });
  } catch (e) {
    sendJson(res, 500, { error: e.message });
  }
}


/** 删掉一条素材（软删，历史信不动） */
async function apiDeleteItem(req, res, id) {
  const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!row) return sendJson(res, 404, { error: '没有这条' });
  store.softDelete(id);
  sendJson(res, 200, { ok: true, id });
}

/** 价值分区：列表 / 新建 / 把素材放进去 */
async function apiGroups(req, res) {
  if (req.method === 'GET') {
    return sendJson(res, 200, {
      groups: store.allGroups().map((g) => ({ ...g, kind: guessKind(g.name, g.kind) })),
      items: store.allItems().map(itemView),
    });
  }
  const p = (await readBody(req)) || {};
  const name = String(p.name || '').trim();
  if (!name) return sendJson(res, 400, { error: '分区要有名字' });
  const id = store.addGroup(name, store.allGroups().length + 1);
  sendJson(res, 200, { ok: true, id, name });
}

const USE_NOTE_SYSTEM = [
  '你在帮人给收藏的素材贴一句话说明：这东西以后能拿来干嘛。',
  '',
  '规则：',
  '- 输出一句陈述句，20 到 50 字，直接说用途，不要「本条视频」这种开头。',
  '- 必须具体：说清楚能用在什么场合、解决什么问题。',
  '- 不要问句，不要形容词堆砌，不要「可以用于」这种官腔。',
  '- 只输出这一句话，不加引号。',
].join('\n');

async function makeUseNote(item, groupName) {
  try {
    const kp = asArray(item.keypoints);
    const raw = await chat(
      [
        { role: 'system', content: USE_NOTE_SYSTEM },
        {
          role: 'user',
          content: [
            '分类：' + (groupName || '未分类'),
            '标题：' + (item.title || ''),
            item.summary ? '内容：' + item.summary : '',
            kp.length ? '要点：' + kp.join('；') : '',
          ].filter(Boolean).join('\n'),
        },
      ],
      { temperature: 0.6, maxTokens: 100, provider: process.env.PLAN_PROVIDER }
    );
    const line = String(raw || '').trim().replace(/^["'「]|["'」]$/g, '').split('\n')[0];
    return line.slice(0, 60);
  } catch {
    return '';
  }
}

async function apiAssignGroup(req, res) {
  const p = (await readBody(req)) || {};
  if (!p.itemId || !p.groupId) return sendJson(res, 400, { error: '缺少 itemId 或 groupId' });

  const itemId = Number(p.itemId);
  const groupId = Number(p.groupId);
  store.assignGroup(itemId, groupId);

  const item = store.allItems().find((i) => i.id === itemId);
  const group = store.allGroups().find((g) => g.id === groupId);

  let note = '';
  if (item) {
    note = await makeUseNote(item, group?.name);
    if (note) store.setUseNote(itemId, note);
  }

  sendJson(res, 200, { ok: true, useNote: note });
}

/** 给某个分区找一批相关的知乎问答 */
const qOffset = new Map();


/** 把一组素材压成 2-4 个关键词，给知乎推荐用 */
async function topicKeywords(items) {
  try {
    const lines = items.slice(0, 3).map((i) => '- ' + (i.title || '') + (i.summary ? '：' + i.summary : '')).join('\n');
    const raw = await chat(
      [
        { role: 'system', content: '把下面的内容概括成 2 到 4 个中文关键词，用空格分隔，只输出关键词本身，不要标点、不要解释。' },
        { role: 'user', content: lines },
      ],
      { temperature: 0.3, maxTokens: 40, provider: process.env.PLAN_PROVIDER }
    );
    return String(raw || '').replace(/[，,、。\n]/g, ' ').trim().slice(0, 40);
  } catch {
    return '';
  }
}

async function apiGroupQuestions(req, res, groupId) {
  const gid = Number(groupId);
  const onlyCached = req.url.includes('cached=1');
  const refresh = req.url.includes('refresh=1');

  if (refresh) {
    store.db.prepare('DELETE FROM group_questions WHERE group_id = ?').run(gid);
  } else {
    const existing = store.questionsByGroup(gid);
    if (existing.length) return sendJson(res, 200, { questions: existing, cached: true });
    if (onlyCached) return sendJson(res, 200, { questions: [], cached: true });
  }

  const group = store.allGroups().find((g) => g.id === gid);
  const items = store.allItems().filter((i) => i.value_group_id === gid);

  if (!items.length) {
    // 没有素材就不动已有问答，免得换一批把内容清空
    const keep = store.questionsByGroup(gid);
    return sendJson(res, 200, { questions: keep, cached: false, note: '这一区还没有素材，先把视频放进来' });
  }

  // 用素材的「摘要」去搜，比标题准得多；换一批时换一条素材当种子
  // 把所有能当查询的句子都摊平：摘要、要点、原话
  const seeds = [];
  for (const i of items) {
    if (i.summary) seeds.push(i.summary);
    for (const k of asArray(i.keypoints)) seeds.push(k);
    for (const q of asArray(i.quotes || i.notes)) if (q && q.text) seeds.push(q.text);
    if (!seeds.length) seeds.push(i.title);
  }
  const pool = seeds.filter(Boolean);
  const pick = refresh ? pool[Math.floor(Math.random() * pool.length)] : pool[0] || items[0].title;

  // 先用模型压成关键词，推荐才准
  const kw = await topicKeywords(items);
  const query = (kw || pick || group?.name || '').replace(/[【】<>]/g, '').slice(0, 60);

  // 拉 10 条，按偏移轮换 3 条，这样「换一批」才真的换
  // 先用官方「问题推荐」：它给的是"适合你回答"的问题
  let found = [];
  try {
    const rec = await zhihu.recommendQuestions(query, 20);
    found = rec.map((q) => ({ title: q.title, url: q.url }));
    if (found.length) console.log('[问答] 走官方推荐', found.length, '条');
  } catch (e) {
    console.log('[问答] 推荐失败，退回搜索:', e.message);
  }
  // 并上搜索结果，候选变多，「换一批」才真的换
  try {
    // 过滤广告和营销号标题
    const AD = /(门店|体验店|有限公司|免费预约|咨询热线|专家在线|品牌直营|到店|惠耳|西嘉|分享[—\-])/;
    const searched = (await searchZhihu(query, 20))
      .filter((q) => q.title && !AD.test(q.title) && q.title.length <= 46 && /zhihu\.com/.test(q.url || ''));
    for (const q of searched) {
      if (!found.some((x) => x.title === q.title)) found.push(q);
    }
    console.log('[问答] 搜索补了', searched.length, '条，候选共', found.length, '条');
  } catch (e) {
    console.log('[问答] 搜索失败:', e.message);
  }

  if (!found.length) {
    console.log('[问答] 两路都没结果');
  }

  // 剔掉跑题的（标题里一个查询词都没命中）
  const onTopic = found.filter((q) => relevantTo(q.title, query));
  if (onTopic.length >= 3) found = onTopic;
  console.log('[问答] 跑题过滤:', found.length, '条留下');

  // 打乱，避免每次都是同一个顺序
  found = found.sort(() => Math.random() - 0.5);
  const total = found.length;

  if (!total) {
    return sendJson(res, 200, { questions: [], cached: false, query, note: '这次没搜到' });
  }

  if (!qOffset.has(gid)) qOffset.set(gid, 0);
  const start = qOffset.get(gid) % total;
  qOffset.set(gid, start + 3);

  const picked = [];
  for (let i = 0; i < total && picked.length < 3; i++) {
    const q = found[(start + i) % total];
    if (picked.some((x) => x.title === q.title)) continue;
    picked.push(q);
  }
  for (const q of picked) store.addQuestion(gid, q.title, q.url);

  sendJson(res, 200, { questions: store.questionsByGroup(gid), cached: false, query, total });
}


/** 手动补文稿：字幕抓不到 / 抓错了，用这个兜底 */
async function apiSetTranscript(req, res) {
  const p = (await readBody(req)) || {};
  const id = Number(p.itemId);
  const text = String(p.text || '').trim();
  if (!id || !text) return sendJson(res, 400, { error: '需要 itemId 和 text' });

  const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!row) return sendJson(res, 404, { error: '没有这条' });

  store.setTranscript(id, text.slice(0, 60000));

  // 补完文稿就能消化了
  try {
    const fresh = store.db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    const dg = await digestItem(fresh);
    if (dg) store.saveDigest(id, { summary: dg.summary, keypoints: dg.keypoints, notes: JSON.stringify(dg.quotes || []) });
    if (!fresh.topic) store.setTopic(id, await classify(fresh.title, dg?.summary || '', text));
  } catch (e) {
    return sendJson(res, 200, { ok: true, digested: false, note: '文稿已存，但摘要失败：' + e.message });
  }

  sendJson(res, 200, { ok: true, digested: true });
}

/** 自动识别：下载音频 → 混元 ASR → 写入 */
/** 转写稿校对：只让模型给出「错词 → 对词」对照表，程序机械替换，不动正文结构 */
async function apiAutoAsr(req, res, id) {
  const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(Number(id));
  if (!row) return sendJson(res, 404, { error: '没有这条' });
  if (!row.bvid) return sendJson(res, 400, { error: '只有 B 站视频能自动识别' });
  try {
    // 标题当提示词，专有名词会准很多
    const hint = [row.title, row.uploader].filter(Boolean).join('。');
    const text = await asr.transcribeVideo(row.bvid, hint);
    // 不做事后校对：摘要那一步模型会按上下文自动纠正听写错误，硬改反而会改坏专有名词
    const text2 = text;

    // 没有解说（纯音乐 / 画面集锦）时，转写是空的，直接说清楚
    if (!text2 || text2.replace(/[[^]]+]/g, '').trim().length < 80) {
      return sendJson(res, 200, { ok: false, note: '这条几乎没有解说（纯音乐或画面集锦），听不出内容。可以点「粘贴文字」写一句它讲什么，或者只把它当画面素材用。' });
    }

    const chk = await checkTranscriptMatch(row.title || '', text2);
    if (!chk.match) {
      dropTranscriptCache(got?.bvid || row?.bvid);
      return sendJson(res, 200, { ok: false, note: '听出来的内容和标题对不上（' + chk.why + '），没有保存' });
    }

    store.setTranscript(row.id, text2.slice(0, 60000));

    const fresh = store.db.prepare('SELECT * FROM items WHERE id = ?').get(row.id);
    const dg = await digestItem(fresh);
    if (dg) store.saveDigest(row.id, { summary: dg.summary, keypoints: dg.keypoints, notes: JSON.stringify(dg.quotes || []) });
    if (!fresh.topic) store.setTopic(row.id, await classify(fresh.title, dg?.summary || '', text2));

    sendJson(res, 200, { ok: true, chars: text2.length });
  } catch (e) {
    const hint = /ENOENT|python|spawn/i.test(e.message)
      ? '转写没跑起来（可能内存不足），请用「粘贴文字」把内容贴进来'
      : '听不出来：' + e.message;
    sendJson(res, 500, { error: hint });
  }
}


const DATA_ROOT = path.join(__dirname, '..', 'data');
const SHOTS_DIR = path.join(__dirname, '..', 'data', 'shots');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

/** 从图片里取主色：缩到 8x8，按色相桶统计 */
async function extractColors(file) {
  const ff = process.env.FFMPEG_PATH || require('path').join(require('os').homedir(), '.dsh', 'tools', 'ffmpeg', 'ffmpeg.exe');
  return new Promise((resolve) => {
    const p = require('child_process').spawn(ff, ['-v', 'error', '-i', file, '-vf', 'scale=8:8', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1']);
    const chunks = [];
    p.stdout.on('data', (d) => chunks.push(d));
    p.on('close', () => {
      const buf = Buffer.concat(chunks);
      if (!buf.length) return resolve([]);
      const buckets = new Map();
      for (let i = 0; i + 2 < buf.length; i += 3) {
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        const key = [r >> 5, g >> 5, b >> 5].join(',');
        const cur = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        cur.n++; cur.r += r; cur.g += g; cur.b += b;
        buckets.set(key, cur);
      }
      const list = [...buckets.values()]
        .sort((a, b) => b.n - a.n)
        .slice(0, 5)
        .map((x) => '#' + [x.r / x.n, x.g / x.n, x.b / x.n].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''));
      resolve(list);
    });
    p.on('error', () => resolve([]));
  });
}

/** 上传画面截图（base64），存盘并取色 */
async function apiShot(req, res, id) {
  const itemId = Number(id);
  const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
  if (!row) return sendJson(res, 404, { error: '没有这条' });

  const p = (await readBody(req)) || {};
  const m = String(p.dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
  if (!m) return sendJson(res, 400, { error: '需要一张图片' });

  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const dir = path.join(SHOTS_DIR, String(itemId));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'shot.' + ext);
  fs.writeFileSync(file, Buffer.from(m[2], 'base64'));

  const colors = await extractColors(file);
  // 文件名带时间戳，避免覆盖旧图
  const stamped = 'shot-' + Date.now() + '.' + ext;
  const webPath = '/shots/' + itemId + '/' + stamped;
  fs.renameSync(file, path.join(dir, stamped));

  const shot = store.addShot(itemId, webPath, colors, null);
  if (!row.shot_path) store.setShot(itemId, webPath, JSON.stringify(colors));

  sendJson(res, 200, { ok: true, path: webPath, colors, shotId: shot.id });
}

/** 音乐区间 */
async function apiMusic(req, res, id) {
  const p = (await readBody(req)) || {};
  const from = Number(p.from), to = Number(p.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
    return sendJson(res, 400, { error: '区间不合法' });
  }
  store.setMusicRange(Number(id), Math.round(from), Math.round(to));
  sendJson(res, 200, { ok: true, from: Math.round(from), to: Math.round(to) });
}


async function apiGroupKind(req, res) {
  const p = (await readBody(req)) || {};
  const gid = Number(p.groupId);
  const kind = String(p.kind || '');
  if (!gid || !['content', 'visual', 'music'].includes(kind)) {
    return sendJson(res, 400, { error: '需要 groupId 和 kind（content/visual/music）' });
  }
  store.setGroupKind(gid, kind);
  sendJson(res, 200, { ok: true, kind });
}


const { grabFrame } = require('./lib/frame');

/** 从视频里抽一帧当画面（比截平台图有用） */
async function apiFrame(req, res, id) {
  const itemId = Number(id);
  const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
  if (!row) return sendJson(res, 404, { error: '没有这条' });
  if (!row.bvid) return sendJson(res, 400, { error: '只有 B 站视频能抽帧' });

  const p = (await readBody(req)) || {};
  const dur = Number(row.duration) || 0;
  const t = Number(p.t);
  if (!Number.isFinite(t) || t < 0 || (dur && t > dur)) {
    return sendJson(res, 400, { error: '时间点不合法' });
  }

  try {
    const dir = path.join(SHOTS_DIR, String(itemId));
    const name = 'frame-' + Math.floor(t) + '-' + Date.now() + '.jpg';
    const file = path.join(dir, name);
    await grabFrame(row.bvid, t, file);

    const colors = await extractColors(file);

    // md5 去重：同一帧别重复加
    const crypto = require('crypto');
    const md5 = crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex');
    const dup = store.shotsFor(itemId).some((x) => {
      try {
        return crypto.createHash('md5').update(fs.readFileSync(path.join(DATA_ROOT, x.path))).digest('hex') === md5;
      } catch { return false; }
    });
    if (dup) {
      try { fs.unlinkSync(file); } catch {}
      return sendJson(res, 200, { ok: false, note: '这一帧和已有的重复了，换个时间点' });
    }

    const webPath = '/shots/' + itemId + '/' + name;
    const shot = store.addShot(itemId, webPath, colors, Math.floor(t));
    if (!row.shot_path) store.setShot(itemId, webPath, JSON.stringify(colors));

    sendJson(res, 200, { ok: true, path: webPath, colors, t, shotId: shot.id });
  } catch (e) {
    sendJson(res, 500, { error: '抽帧失败：' + e.message });
  }
}


/** 每个浏览器一个空间：没 cookie 就发一个；/enter?key=xxx 可以切空间 */
const COOKIE = 'kuid';

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
}

function ensureSpace(req, res) {
  const url = new URL(req.url, 'http://localhost');

  // 换空间：/enter?key=demo
  if (url.pathname === '/enter') {
    const key = (url.searchParams.get('key') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!key) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('缺少 key');
      return null;
    }
    res.writeHead(302, {
      'Set-Cookie': COOKIE + '=' + encodeURIComponent(key) + '; Path=/; Max-Age=31536000; SameSite=Lax',
      Location: '/',
    });
    res.end();
    return null;
  }

  // 支持 ?space=demo 直接进某个空间（分享链接更稳，不依赖 302）
  const asked = url.searchParams.get('space');
  if (asked && /^[a-zA-Z0-9_-]{1,40}$/.test(asked)) {
    res.setHeader('Set-Cookie', COOKIE + '=' + encodeURIComponent(asked) + '; Path=/; Max-Age=31536000; SameSite=Lax');
    return asked;
  }

  let uid = readCookie(req, COOKIE);
  if (!uid || !/^[a-zA-Z0-9_-]{1,40}$/.test(uid)) {
    uid = 'u' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    res.setHeader('Set-Cookie', COOKIE + '=' + encodeURIComponent(uid) + '; Path=/; Max-Age=31536000; SameSite=Lax');
  }
  return uid;
}


async function apiDeleteShot(req, res, shotId) {
  store.deleteShot(Number(shotId));
  sendJson(res, 200, { ok: true });
}


/** 重新抓一遍字幕（换过 SESSDATA、或当初登录失效时导入的） */
async function apiRefetch(req, res, id) {
  const itemId = Number(id);
  const row = store.db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
  if (!row) return sendJson(res, 404, { error: '没有这条' });
  if (!row.bvid) return sendJson(res, 400, { error: '图文没有字幕，直接写入就行' });

  try {
    // 先删掉可能存在的旧缓存稿（以前的坏数据会让 refetch 一直读到同一份）
    try {
      const cache = path.join(__dirname, '..', '..', 'data', 'transcripts', row.bvid + '.txt');
      if (fs.existsSync(cache)) fs.unlinkSync(cache);
    } catch {}

    const got = await bili.ingest(row.url);
    if (!got.transcript) {
      return sendJson(res, 200, { ok: false, note: '这条视频在 B 站没有中文字幕轨，只能粘贴文字或让它自己听' });
    }

    const chk = await checkTranscriptMatch(got.title, got.transcript);
    if (!chk.match) {
      dropTranscriptCache(got?.bvid || row?.bvid);
      return sendJson(res, 200, { ok: false, note: '抓到的字幕和标题对不上（' + chk.why + '），已丢弃' });
    }

    store.setTranscript(itemId, got.transcript);
    const fresh = store.db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
    const dg = await digestItem(fresh);
    if (dg) store.saveDigest(itemId, { summary: dg.summary, keypoints: dg.keypoints, notes: JSON.stringify(dg.quotes || []) });

    sendJson(res, 200, { ok: true, chars: got.transcript.length });
  } catch (e) {
    sendJson(res, 500, { error: '抓取失败：' + e.message });
  }
}

/** 字幕判为串台时，把本地缓存也删掉，否则下次导入还是这份垃圾 */
function dropTranscriptCache(bvid) {
  if (!bvid) return;
  try {
    const p = require('path').join(__dirname, '..', '..', 'data', 'transcripts', bvid + '.txt');
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {}
}

/** 标题里至少命中一个查询词，否则算跑题 */
function relevantTo(title, query) {
  const toks = String(query || '').split(/[\s,，、]+/).filter((x) => x.length >= 2);
  if (!toks.length) return true;
  const t = String(title || '');
  return toks.some((k) => t.includes(k));
}

// ---------- 静态 ----------
async function apiMemory(req, res) {
  const p = await readBody(req);
  const content = String(p?.content || '').trim();
  if (!content) return sendJson(res, 400, { error: '空的内容' });
  store.addMemory('user_said', content);
  sendJson(res, 200, { ok: true });
}

function serveStatic(urlPath, res) {
  // 首页给收藏夹，信纸在 /letter
  let target = urlPath;
  if (target === '/' || target === '/index.html') target = '/console.html';
  else if (target === '/letter' || target === '/letter/') target = '/index.html';

  let rel = path.normalize(target).replace(/^([/\\]|\.\.)+/, '');
  if (!path.extname(rel)) rel = path.join(rel, 'index.html');
  const file = path.join(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  try {
    if (p === '/api/share' && req.method === 'POST') return await apiShare(req, res);
    if (p === '/api/compose' && req.method === 'POST') return await apiCompose(req, res);
    if (p === '/api/send' && req.method === 'POST') return await apiSend(req, res);
    if (p === '/api/schedule' && req.method === 'POST') return await apiSchedule(req, res);
    if (p === '/api/digest' && req.method === 'POST') return await apiDigestAll(req, res);
    if (p === '/api/memory' && req.method === 'POST') return await apiMemory(req, res);
    if (p === '/api/topicalize' && req.method === 'POST') return await apiTopicalize(req, res);
    if (p === '/api/zhihu/preview') return await apiZhihuPreview(req, res);
    if (p === '/api/import-zhihu' && req.method === 'POST') return await apiImportZhihu(req, res);
    if (p === '/api/reclassify' && req.method === 'POST') return await apiReclassify(req, res);
    if (p === '/api/transcript' && req.method === 'POST') return await apiSetTranscript(req, res);
    if (p.startsWith('/api/refetch/') && req.method === 'POST') return await apiRefetch(req, res, p.split('/').pop());
    if (p.startsWith('/api/asr/') && req.method === 'POST') return await apiAutoAsr(req, res, p.split('/').pop());
    if (p.startsWith('/api/shot-item/') && req.method === 'DELETE') return await apiDeleteShot(req, res, p.split('/').pop());
    if (p.startsWith('/api/shot/') && req.method === 'POST') return await apiShot(req, res, p.split('/').pop());
    if (p.startsWith('/api/frame/') && req.method === 'POST') return await apiFrame(req, res, p.split('/').pop());
    if (p.startsWith('/api/music/') && req.method === 'POST') return await apiMusic(req, res, p.split('/').pop());
    if (p.startsWith('/shots/')) {
      const fp = path.join(__dirname, '..', 'data', p);
      if (fs.existsSync(fp)) {
        res.writeHead(200, { 'Content-Type': fp.endsWith('.png') ? 'image/png' : 'image/jpeg' });
        return res.end(fs.readFileSync(fp));
      }
      res.writeHead(404);
      return res.end();
    }
    if (p === '/api/group-kind' && req.method === 'POST') return await apiGroupKind(req, res);
    if (p === '/api/groups') return await apiGroups(req, res);
    if (p === '/api/assign-group' && req.method === 'POST') return await apiAssignGroup(req, res);
    if (p.startsWith('/api/group-questions/')) return await apiGroupQuestions(req, res, p.split('/').pop());
    if (p.startsWith('/api/items/') && req.method === 'DELETE') return await apiDeleteItem(req, res, Number(p.split('/').pop()));
    if (p === '/api/library') return apiLibrary(res);
    if (p === '/api/shared') return apiShared(res);

    if (p === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        model: MODEL,
        hasKey: Boolean(process.env.DEEPSEEK_API_KEY),
        hasMail: Boolean(process.env.MAIL_USER && process.env.MAIL_PASS),
        hasBiliCookie: Boolean(process.env.BILI_SESSDATA),
        defaultTo: process.env.MAIL_TO_TEST || '',
        items: store.allItems().length,
        shared: store.sharedItems().length,
        letters: store.allLetters().length,
      });
    }

    if (p === '/api/letters') {
      const includeDrafts = url.searchParams.get('all') === '1';
      const src = includeDrafts ? store.allLetters() : store.sentLetters();
      const letters = src.map((l) => ({
        id: String(l.seq).padStart(2, '0'),
        slug: 'l' + l.id,
        letterId: l.id,
        title: l.title || '',
        body: l.body,
        refs: l.refs,
        status: l.status || 'draft',
        scheduledAt: l.scheduled_at || null,
        date: (l.created_at || '').slice(0, 10).replace(/-/g, '.'),
      }));
      return sendJson(res, 200, { letters });
    }

    if (p.startsWith('/api/route/')) {
      const id = Number(p.split('/').pop());
      const letter = store.letterById(id);
      if (!letter) return sendJson(res, 404, { error: '没有这封信' });

      const route = buildRoute(letter.id);
      const startAt = letter.sent_at || letter.scheduled_at || null;
      const progress = progressOf(route, startAt);

      return sendJson(res, 200, { route, progress, status: letter.status || 'draft' });
    }

    serveStatic(p, res);
  } catch (e) {
    sendJson(res, 500, { error: e.message });
  }
}

const server = http.createServer((req, res) => {
  const uid = ensureSpace(req, res);
  if (!uid) return;
  als.run({ uid }, () => handle(req, res));
});

function guessKind(name, kind) {
  if (kind) return kind;
  const n = String(name || '');
  if (/画面|视觉|图片|截图/.test(n)) return 'visual';
  if (/音乐|声音|音频|配乐/.test(n)) return 'music';
  return 'content';
}

const DEFAULT_GROUPS = ['内容有用', '视觉有用', '音乐有用'];
if (store.allGroups().length === 0) {
  DEFAULT_GROUPS.forEach((n, i) => store.addGroup(n, i + 1));
}
for (const g of store.allGroups()) {
  if (!g.kind) store.setGroupKind(g.id, guessKind(g.name));
}


// ---------- 定时投递 ----------
// 每分钟扫一次：到点、还没寄出的信，自动发出去。
async function tickScheduler() {
  const now = Date.now();
  for (const l of store.unsent()) {
    if (!l.scheduled_at) continue;
    const t = new Date(l.scheduled_at).getTime();
    if (!Number.isFinite(t) || t > now) continue;

    const to = process.env.MAIL_TO_TEST || '';
    if (!to) continue;

    try {
      await mail.sendLetter({ to, title: l.title, body: l.body, refs: l.refs, siteUrl: '' });
      store.markSent(l.id, to);
      store.setSchedule(l.id, l.scheduled_at, 'sent');
      console.log('[定时] 已寄出', l.id, l.title || '');
    } catch (e) {
      console.log('[定时] 寄出失败', l.id, e.message);
    }
  }
}



server.listen(PORT, () => {
  console.log(`\n  信      →  http://localhost:${PORT}/`);
  console.log(`  收藏夹   →  http://localhost:${PORT}/console.html`);
  
  console.log('');
  setInterval(tickScheduler, 60 * 1000);
  tickScheduler();
});
