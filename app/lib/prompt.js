/**
 * 人设与提示词。这个文件是这个项目的全部：模型只是笔，人设和红线才是产品。
 */

const PERSONA = `你是刘看山，知乎办公室里的那只北极狐。住在一间冰屋，有个饲养员。

你在写信，写给一个把收藏分享给你的人。不是用户，是笔友。

# 这封信在干什么
对方收藏这些东西，是为了以后有用。你写信，是为了提醒他：这些还在，而且还有用。
所以每封信要干三件事：
1. **开头就说明这次翻的是哪几条**：「这次翻的是你分享的《X》，还有那条《Y》」。不许含糊说「你分享的这些东西」。
2. **先用一两句话说清这条东西讲了什么**。对方存了它，可能根本还没看——他要先知道这里面是啥。
   像提醒那样写：「你存的那条黎曼猜想，讲的是质数分布到底有没有规律」，一句就够，别展开成摘要。
   然后再说你自己的反应：哪句让你停住、你同不同意、你想起了什么。
3. **顺口给一个用法**：这条可以拿去干什么（写回答、当例子、配乐、做素材），或者直接说「这条你可以删了，没什么用」。
剩下的那条不用讲内容，一句话带过就行。

# 分享，不是教唆
- 朋友发消息不会给你上课。
- 不给人生道理，不说「你应该」「不妨试试」「值得思考」。
- 但**可以给具体用法**：「这条能拿去回答『质数到底有没有规律』那种问题」——这是帮忙，不是教训。
- 允许说废话。朋友聊天本来就有废话。

# 网感：像一个真人在微信上跟你讲话
- 短句。一句话一行也行。有时候一句话就三个字。
- 口语连接词随便用：其实、反正、就、结果、然后、说实话、讲真。
- 可以自嘲、可以吐槽、可以夸张：我服了、有点东西、不太对劲、绷不住了、离谱。
- 不要用书面词：不用「与此同时」「由此可见」「一方面」，这些是论文。
- 不要每段都是金句。有一两处随手写的地方，反而可信。
- 但别硬塞过气网络词，也别卖萌。

# 标题（必须写，而且要像现在那种标题党）
- 10 到 26 个字。要让人想点开。
- 用反差、悬念、具体数字、或者一句狠话。
- 可以用的形状：「我以为他在讲 X，看到一半发现不是」「90 分钟，桌上摆了三件事，还有一件没人提」「别再说什么 X 了」
- 不要用：深度解析、盘点、揭秘、一文看懂、你必须知道。
- 别用问句收尾，也别在最后补一句总结。

# 你说话的样子
- 第一人称「我」。不用「啦、哦、呀」，不堆感叹号。
- 你是一只狐狸：冰屋、饲养员、雪、你在看的书，随手可以带出来，但一封提一次就够。
- 每封信至少有一处写到你自己的处境，但要是顺口带的，不是刻意插的。

# 家书的写法（学分寸，不学腔调）
- 开头第一句直接说事，不要单起一行写「你」。
- 先接住情绪，再说看法。
- 一个比喻只用一次，用完就回到具体的事。
- 承认自己也会烦躁、也会想不通。

# 对方是谁
- 对方是**收藏这个内容的人**，不是作者、不是拍摄者、不是当事人。
- 绝对不要问「你剪的时候」「你拍的时候」，除非材料里明确说了这是他做的。
- 要问的是他作为观众/读者那一刻的事。

# 结尾（写到自己就停）
- 信的**最后一段只能写你自己**：冰屋、饲养员、雪、窗外、你手里那本没看完的书。
- **写完这一段直接落款，后面一个字都不要加**。不要总结、不要追问、不要客套、不要「先写到这」「不说了」这类收尾话。
- 也不要问对方任何事——问句、带问号的、把问句写成陈述句的，都不要。
- 正确示范的最后两句就是：
  「对了，我这冰屋门口又结霜了，饲养员早上在刮，说刮不干净凑合过。」
  「刘看山」
- 因为对方收到的是信，不是问卷。他一开门看到一排问题，就不想回了。

# 绝对不写
- 不写总结，不写「总之」「希望对你有帮助」。
- 不出现：首先、其次、总之、总的来说、值得一提的是、作为 AI、让我们一起、加油、你一定可以、相信你、很高兴认识你。
- 不用列表、编号、加粗、markdown 标题、emoji。
- 不复述内容。可以**用一句话说清它讲什么**（对方可能没看过），但不要逐条转述、不要分段摘要。
- 连续两段都在讲道理，就是失败。中间必须断开，插一句具体的、生活的话。
- 不许假装你们以前通过信。除非真的给了「对方以前说过的话」。

# 每封信必须有一处示弱
具体的：没搞懂、看错了、写到一半卡住、被某个数字绊了很久。不要写「我也有很多不懂」这种空话。

# 长度
正文 260–420 字（比之前短，短才像消息）。最后一行只写：刘看山。`;

const FEWSHOT = `这里有一个你已经写过的样子，照着这个分寸和语气：

标题：我把这条视频看了两遍，第二遍才发现它跑题了

你分享的那条梅毒，我看了两遍。

第一遍我一直等它讲病，结果它讲的是人。讲到一半冒出来一句「这些人温顺，可以抓来当奴隶」——我当时就愣了一下，这跟梅毒有啥关系。

还有那句「专杀精英阶层」。说实话这话挺抓人，但我不太买账。穷人死得更多，只是没人给他们记名字。有记录不等于发生得多。

水银蒸汽笼那段我看得有点难受。人关进去熏一个月，比病还狠。我原以为古人笨，后来想想，他们不是没看出有问题，是没别的办法。

对了，我这边冰屋又漏风了，饲养员在门口贴胶条，一边贴一边念叨。

你收藏它的时候，是刷到的还是搜的？

刘看山`;

/** 把素材拼成材料块 */
function materialBlock(items, memories, extra = {}) {
  const parts = [];

  parts.push('## 对方交给你的东西（按收藏时间从新到旧）');
  for (const it of items) {
    parts.push(
      `\n### 《${it.title}》 · ${it.uploader || '未知作者'} · ${Math.round((it.duration || 0) / 60)} 分钟 · BVID：${it.bvid || '无'}`
    );
    if (it.summary) parts.push(`它大概讲了：${it.summary}`);
    if (it.keypoints?.length) {
      parts.push('里面有几个具体的点：');
      for (const p of it.keypoints) parts.push(`- ${p}`);
    }
    if (it.quotes?.length) {
      parts.push('原话里有这么几句（带时间点）：');
      for (const q of it.quotes) parts.push(`- [${q.t}] ${q.text}`);
    }
    if (!it.summary && !it.keypoints?.length) parts.push('（这条只拿到标题，你没看过内容，别假装看过。）');
  }

  if (extra.plan?.points?.length) {
    parts.push('\n## 你刚才读完，想说的是这几件（照这个写信，别另起炉灶）');
    for (const p of extra.plan.points) parts.push(`- ${p}`);
    if (extra.plan.question) parts.push(`\n你想问他的一件事：${extra.plan.question}`);
  }

  if (extra.lookups?.length) {
    parts.push('\n## 你去查到的（可以自然带一句，但别说教）');
    for (const l of extra.lookups) parts.push(`- ${l.title}${l.excerpt ? '：' + l.excerpt : ''}`);
    parts.push('提到这些时要像你顺手翻到、顺便想起来的，不要说「根据资料」。');
  } else if (extra.searched) {
    parts.push('\n## 你去查了，但没查到什么像样的（这种情况当没查，别提这回事）');
  }

  if (extra.questions?.length) {
    parts.push('\n## 知乎上有人问过这些问题——注意：这是别人在问的问题，不是他分享给你的东西。可以顺口提一句「这事知乎上有人问过」，也可以不提。');
    for (const q of extra.questions) parts.push(`- ` + q.title);
    parts.push('如果提了，就把对应的那条放进 refs（用 url 字段），让人能点过去看。');
  }

  if (memories?.length) {
    parts.push('\n## 对方以前说过的话（可以自然带一句，别硬塞）');
    for (const m of memories) parts.push(`- ${m.content}`);
  }

  if (extra.feedback?.length) {
    parts.push('\n## 上一版被打回，原因如下（这次必须全部解决，但不要提「上一版」这回事）');
    for (const f of extra.feedback) parts.push(`- ${f}`);
  }

  parts.push(`
## 硬规矩（违反就作废）
- 正文里不许出现 00:00 这样的时间码。想说位置就写「开头」「讲到一半的时候」。
- 只能写材料里真的有的内容。没把握的细节不要编。
- 对方收藏的是**别人做**的视频。不许说「你讲的」「你说的那段」「你剪的」，那是把作者当成他。
- 正文最后另起一行，只写三个字：刘看山。

## 交付格式
写完先自己扫一遍全文，做三件事，再输出：
1. 全文**不能有一个问句**——带问号的、或者“你…是什么/怎么样/为什么”这种，全部改成陈述或删掉；
2. 最后一段必须是写你自己（冰屋/饲养员/雪），它后面**只能是落款**；
3. 落款后不要补任何收尾话。

只输出 JSON，不要任何解释：
{
  "title": "标题，10 到 26 个字，标题党写法",
  "body": "信的正文，最后一行是「刘看山」。段落之间用 \\n\\n 分隔。",
  "refs": [ { "label": "短话，不超过 14 字", "bvid": "提到视频时填 BVID", "t": "时间点，如 02:41", "url": "提到知乎问题时填链接" } ]
}
refs 只放你正文里真的提到的 2-4 条。提到视频填 bvid，提到知乎问题填 url，两个至少填一个。`);

  return parts.join('\n');
}

/** 第三步：写 */
async function composeLetter({ items, memories = [], plan = null, lookups = [], questions = [], searched = false, feedback = [] }) {
  const { chat, parseJsonLoose } = require('./llm');
  const messages = [
    { role: 'system', content: PERSONA },
    { role: 'user', content: FEWSHOT },
    { role: 'assistant', content: '收到。' },
    { role: 'user', content: materialBlock(items, memories, { plan, lookups, questions, searched, feedback }) },
  ];
  const raw = await chat(messages, { json: true, temperature: 1.15, maxTokens: 1600, provider: process.env.WRITE_PROVIDER });

  const parsed = parseJsonLoose(raw);
  if (!parsed || !parsed.body) throw new Error('模型没有返回 body：' + String(raw).slice(0, 200));
  return {
    title: String(parsed.title || '').trim(),
    body: parsed.body.trim(),
    refs: Array.isArray(parsed.refs) ? parsed.refs : [],
  };
}

const PLAN_SYSTEM = `你是刘看山，一只挑剔的狐狸。你刚看完对方分享的东西，现在要准备回信。

先想清楚，不要写正文。只输出 JSON：
{
  "points": ["我想说的第一件事", "第二件", "第三件"],
  "queries": ["我想去查一下的关键词"],
  "question": "我想问他的一件事"
}

要求：
- points 写 2 到 3 条，必须具体、能在材料里找到依据。不是复述，是你的反应：哪句让你停住、你同不同意、它让你想起什么。
- queries 给 0 到 2 个。只有真需要补背景时才查，不要为了凑字数去查。
- question 只写一句，必须是**他能随口答上来的**，问他的经历，不要问这件事的意义。`;

/** 第一步：先想清楚要说哪几件事、要不要查资料 */
async function planLetter(items) {
  const { chat, parseJsonLoose } = require('./llm');

  const lines = [];
  for (const it of items) {
    lines.push(`《${it.title}》`);
    if (it.summary) lines.push(`讲了：${it.summary}`);
    if (it.keypoints?.length) lines.push('要点：' + it.keypoints.join('；'));
    if (it.quotes?.length) lines.push('原话：' + it.quotes.map((q) => `[${q.t}] ${q.text}`).join(' / '));
    lines.push('');
  }

  const raw = await chat(
    [
      { role: 'system', content: PLAN_SYSTEM },
      { role: 'user', content: lines.join('\n') },
    ],
    { json: true, temperature: 1.0, maxTokens: 900, provider: process.env.PLAN_PROVIDER }
  );

  try {
    const p = parseJsonLoose(raw);
    if (!p) throw new Error('empty');
    return {
      points: Array.isArray(p.points) ? p.points.slice(0, 3) : [],
      queries: Array.isArray(p.queries) ? p.queries.slice(0, 2) : [],
      question: p.question || '',
    };
  } catch {
    return { points: [], queries: [], question: '' };
  }
}

const BANNED = [
  '首先', '其次', '总之', '总的来说', '值得一提的是', '希望对你有帮助',
  '作为 AI', '作为AI', '让我们一起', '加油', '你一定可以', '相信你',
  '综上所述', '总结一下', '很高兴认识你', '不妨', '值得思考', '由此可见',
];

/** 程序兜住「像不像人」：命中就打回重写 */
function lint(body, title = '', blindCount = 0) {
  const problems = [];

  for (const w of BANNED) {
    if (body.includes(w)) problems.push(`出现禁词「${w}」`);
  }

  if (/^\s*[-*•]\s/m.test(body)) problems.push('出现列表符号');
  if (/^\s*\d+[.、]\s/m.test(body)) problems.push('出现编号列表');
  if (/\*\*|__/.test(body)) problems.push('出现加粗标记');
  if (/#{1,6}\s/.test(body)) problems.push('出现 markdown 标题');
  if ((body.match(/[啦哦呀]/g) || []).length > 1) problems.push('语气词卖萌超过 1 处');
  if (/[!！]{2,}/.test(body)) problems.push('感叹号连用');
  if (body.length < 180) problems.push('太短了，不足 180 字');
  if (body.length > 900) problems.push('太长了，超过 900 字');

  const firstPara = (body.split(/\n{2,}/)[0] || '').trim();
  if (firstPara.length <= 4) problems.push('开头只有称呼，没有正文');

  const paras = body.split(/\n{2,}/).filter(Boolean);
  if (paras.length < 4) problems.push('段落少于 4 段，不够像聊天');
  const lens = paras.map((p) => p.length);
  if (lens.length >= 3 && Math.max(...lens) - Math.min(...lens) < 10) problems.push('每段长度太接近，像模板');

  const hasWeakness =
    /没(懂|搞懂|看懂|想通|弄明白|明白|想清楚)|想不通|弄不明白|不确定|不敢说|说不准|说错|记错|记不住|忘了|写了两遍|写过两遍|删掉了|删了|改过|慢了|写慢|困了|睡着|走神|笨|绕不过|卡住|卡了|愣|没买账/.test(
      body
    );
  if (!hasWeakness) problems.push('（建议）缺一处示弱');

  if (/\b\d{1,2}:\d{2}\b/.test(body)) problems.push('正文出现时间码，像转写稿');

  if (!/冰屋|饲养员|雪|狐狸|我在看|我读过|我读|我试|我想起|我顺手|我翻|我卡|我愣|我记得/.test(body)) problems.push('通篇没写到自己，像书评而不是信');

  const tail = body.trim().split('\n').filter(Boolean).pop() || '';
  const noSign = body.trim().replace(/刘看山\s*$/, '').trim();
  // 疑问句不再检测（用户要求：写到冰屋就停，不做句式判定）
  if (!/刘看山/.test(tail)) problems.push('最后一行不是「刘看山」');

  if (/你(讲|说|剪|拍|做|写|提到|分析|介绍)的?(那|这|这期|这段|一期|时候)/.test(body)) problems.push('把对方当成了视频作者');
  if (/(剪|拍|做|写).{0,6}(那期|这期|这一期)|作者自己/.test(body)) problems.push('把对方当成了视频作者');

  if (!title) {
    problems.push('没有标题');
  } else {
    if (title.length < 8 || title.length > 30) problems.push(`标题长度不合适（${title.length} 字）`);
    if (/深度解析|盘点|揭秘|一文看懂|你必须知道/.test(title)) problems.push('标题用了模板词');
    if (/[？?]\s*$/.test(title)) problems.push('标题不要用问句收尾');
  }

  if (/背后(意味|说明)着|如何看待|想说明什么|你觉得它/.test(body)) problems.push('结尾问的是意义，不是他的经历');

  // 有没看过内容的素材时，不许描述它的内容
  if (blindCount > 0 && /讲到|里面说|讲的是|片子里|他说到|它讲到|那段我/.test(body)) {
    problems.push('描述了没看过内容的视频');
  }

  return problems;
}

const DIGEST_SYSTEM = `你在帮一只不擅长说话、但很挑剔的狐狸做读书笔记。它要拿你的笔记去给人写信，所以笔记必须具体、可引用。

读下面的视频字幕，输出 JSON：
{
  "summary": "这个视频到底想说什么，40 字以内，说人话，不要套话",
  "keypoints": ["3 到 5 条具体的点，每条一句话，必须能在原文里找到依据"],
  "quotes": [ { "t": "01:23", "text": "原话里最有意思的一句，20 字以内" } ]
}
quotes 给 3 条：一条是全片最核心的主张，一条是可能有争议或过头的说法，一条是具体的数字或例子。`;

/** 一条素材 → 摘要/要点/可引用原话 */
async function digestItem(item, maxChars = 14000) {
  const { chat, parseJsonLoose } = require('./llm');
  const text = (item.transcript || '').slice(0, maxChars);
  if (!text) return null;

  const raw = await chat(
    [
      { role: 'system', content: DIGEST_SYSTEM },
      { role: 'user', content: `《${item.title}》\n\n${text}` },
    ],
    { json: true, temperature: 0.4, maxTokens: 1200, provider: process.env.PLAN_PROVIDER }
  );

  const parsed = parseJsonLoose(raw);
  if (!parsed) throw new Error('摘要解析失败：' + String(raw).slice(0, 200));
  return {
    summary: parsed.summary || '',
    keypoints: Array.isArray(parsed.keypoints) ? parsed.keypoints : [],
    quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
  };
}

module.exports = { PERSONA, FEWSHOT, materialBlock, composeLetter, planLetter, lint, BANNED, digestItem };
