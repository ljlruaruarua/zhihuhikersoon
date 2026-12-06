/**
 * 从 B 站视频里抽一帧：走官方 API 拿流地址，不靠 yt-dlp。
 * yt-dlp 在机房 IP 上会被 412（它要先抓网页），API 这条路能过。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const FFMPEG =
  process.env.FFMPEG_PATH || path.join(os.homedir(), '.dsh', 'tools', 'ffmpeg', 'ffmpeg.exe');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BUVID = process.env.BILI_BUVID || '8E7A1B2C-5D3F-4A21-9C8B-0123456789ABinfoc';

const headers = () => ({
  'User-Agent': UA,
  Referer: 'https://www.bilibili.com/',
  Accept: 'application/json, text/plain, */*',
  Cookie: 'buvid3=' + BUVID + '; b_nut=1700000000; ' + (process.env.BILI_SESSDATA ? 'SESSDATA=' + process.env.BILI_SESSDATA : ''),
});

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d.toString()));
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} ${code}: ${err.slice(-300)}`))));
    p.on('error', reject);
  });
}

async function getJson(url) {
  const r = await fetch(url, { headers: headers() });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/** 取一条可直接给 ffmpeg 用的视频流地址（挑最低清晰度，够用且快） */
async function streamUrl(bvid) {
  const pg = await getJson(`https://api.bilibili.com/x/player/pagelist?bvid=${bvid}`);
  const cid = pg?.data?.[0]?.cid;
  if (!cid) throw new Error('拿不到 cid');

  const pu = await getJson(
    `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=64&fnval=16&fourk=1`
  );
  if (pu.code !== 0) throw new Error('取播放地址失败：' + (pu.message || pu.code));

  const dash = pu?.data?.dash;
  if (dash?.video?.length) {
    const v = dash.video.slice().sort((a, b) => (a.height || 0) - (b.height || 0))[0];
    const url = v.baseUrl || v.base_url;
    if (url) return url;
  }

  const durl = pu?.data?.durl?.[0]?.url;
  if (durl) return durl;

  throw new Error('没有可用的视频流');
}

/** 在 t 秒处抽一帧，存成 jpg */
async function grabFrame(bvid, t, outPath) {
  const url = await streamUrl(bvid);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  // -ss 必须在 -i 之后：放在前面是"快速定位"，对 HTTP 流常常失效，
  // 结果每次都抽到第一帧（同一条素材加多张图会全一样）。
  await run(FFMPEG, [
    '-y',
    '-v', 'error',
    '-headers', 'Referer: https://www.bilibili.com/\r\nUser-Agent: ' + UA + '\r\n',
    '-i', url,
    '-ss', String(Math.max(0, Math.floor(t))),
    '-frames:v', '1',
    '-q:v', '3',
    outPath,
  ]);

  if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1000) {
    throw new Error('没有抽到画面（时间点可能超出视频长度）');
  }
  return outPath;
}

module.exports = { grabFrame, streamUrl };
