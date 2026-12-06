// 用登录态抓 B 站字幕，存成纯文本（带时间码）。抓完就删 .sessdata。
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36';
const sess = fs.readFileSync(path.join(__dirname, '.sessdata'), 'utf8').trim();
const H = { 'User-Agent': UA, Referer: 'https://www.bilibili.com/', Cookie: 'SESSDATA=' + sess };

const bvids = process.argv.slice(2);
const outDir = path.join(__dirname, 'data', 'transcripts');
fs.mkdirSync(outDir, { recursive: true });

const ts = s => {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

(async () => {
  for (const b of bvids) {
    try {
      const page = await (await fetch(`https://api.bilibili.com/x/player/pagelist?bvid=${b}`, { headers: H })).json();
      const cid = page?.data?.[0]?.cid;
      const info = await (await fetch(`https://api.bilibili.com/x/player/v2?bvid=${b}&cid=${cid}`, { headers: H })).json();
      const subs = info?.data?.subtitle?.subtitles || [];
      console.log(`${b}: 登录态可见字幕 ${subs.length} 条 ->`, subs.map(s => s.lan + '/' + s.lan_doc).join(', ') || '无');

      if (!subs.length) continue;

      const pick = subs.find(s => s.lan === 'zh-CN') || subs.find(s => s.lan === 'ai-zh') || subs[0];
      let url = pick.subtitle_url;
      if (url.startsWith('//')) url = 'https:' + url;

      const body = await (await fetch(url, { headers: H })).json();
      const lines = (body.body || []).map(x => `[${ts(x.from)}] ${x.content.trim()}`);
      const text = lines.join('\n');
      fs.writeFileSync(path.join(outDir, b + '.txt'), text, 'utf8');
      console.log(`  ✔ 写入 ${b}.txt  行数 ${lines.length}  字数 ${text.length}`);
    } catch (e) {
      console.log(`  ✘ ${b} 失败: ${e.message}`);
    }
  }
})();
