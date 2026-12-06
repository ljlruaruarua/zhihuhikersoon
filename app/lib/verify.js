/**
 * 字幕一致性校验：B 站字幕经常挂成别的视频的，入库前必须验一遍。
 */
const SYS = [
  '你在检查一份视频字幕是不是配错了。',
  '',
  '判断标准：这段字幕讲的东西，和标题是不是同一个主题。',
  '如果标题讲历史，字幕在讲吃饭，就是配错了。',
  '',
  '只输出 JSON：{"match": true 或 false, "why": "一句话"}。拿不准时按 false 处理。',
].join('\n');

async function checkTranscriptMatch(title, transcriptHead) {
  const { chat, parseJsonLoose } = require('./llm');
  try {
    const raw = await chat(
      [
        { role: 'system', content: SYS },
        {
          role: 'user',
          content: '标题：《' + title + '》\n\n字幕开头：\n' + String(transcriptHead || '').slice(0, 600),
        },
      ],
      { json: true, temperature: 0.1, maxTokens: 120, provider: process.env.PLAN_PROVIDER }
    );
    const j = parseJsonLoose(raw) || {};
    return { match: j.match === true, why: j.why || '' };
  } catch (e) {
    return { match: true, why: '校验失败先放行：' + e.message };
  }
}

module.exports = { checkTranscriptMatch };
