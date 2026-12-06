/**
 * 音频转写 · faster-whisper（免费、离线）
 * 音频不走 yt-dlp（机房 IP 会 412），改走 B 站 playurl API 取流，ffmpeg 直接转 wav。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const FFMPEG =
  process.env.FFMPEG_PATH || path.join(os.homedir(), '.dsh', 'tools', 'ffmpeg', 'ffmpeg.exe');

const PYTHON = process.env.PYTHON_PATH || 'python3';

const SCRIPT = path.join(__dirname, 'whisper_local.py');
const DATA = path.join(__dirname, '..', '..', 'data', 'audio');
fs.mkdirSync(DATA, { recursive: true });

const TMP = path.join(__dirname, '..', '..', 'data', 'transcripts');
fs.mkdirSync(TMP, { recursive: true });

const WHISPER_MODEL = process.env.WHISPER_MODEL || 'base';

// 这台机器只有 2 核 1.6G，长视频转写会把 nginx/node 一起拖死（2026-12-06 真出过事）
const MAX_SECONDS = Number(process.env.ASR_MAX_SECONDS || 900); // 15 分钟
const MAX_AUDIO_MB = 60;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BUVID = process.env.BILI_BUVID || '8E7A1B2C-5D3F-4A21-9C8B-0123456789ABinfoc';

const headers = () => ({
  'User-Agent': UA,
  Referer: 'https://www.bilibili.com/',
  Accept: 'application/json, text/plain, */*',
  Cookie: 'buvid3=' + BUVID + '; b_nut=1700000000; ' + (process.env.BILI_SESSDATA ? 'SESSDATA=' + process.env.BILI_SESSDATA : ''),
});

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, HF_ENDPOINT: 'https://hf-mirror.com', HF_HUB_DISABLE_SYMLINKS_WARNING: '1' },
      ...opts,
    });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d.toString()));
    p.stderr.on('data', (d) => (err += d.toString()));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)} 退出 ${code}: ${(err || out).slice(-400)}`))));
    p.on('error', reject);
  });
}

/** 内存不够就别跑，免得把同机的笔帽主站拖垮 */
function availableMB() {
  try {
    const info = fs.readFileSync('/proc/meminfo', 'utf8');
    const m = info.match(/MemAvailable:\s+(\d+)/);
    return m ? Math.round(Number(m[1]) / 1024) : 9999;
  } catch {
    return 9999;
  }
}

/** 用 playurl API 取音频流地址 */
async function audioUrl(bvid) {
  const get = async (u) => {
    const r = await fetch(u, { headers: headers() });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  const pg = await get(`https://api.bilibili.com/x/player/pagelist?bvid=${bvid}`);
  const cid = pg?.data?.[0]?.cid;
  if (!cid) throw new Error('拿不到 cid');

  const pu = await get(`https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=64&fnval=16&fourk=1`);
  const dash = pu?.data?.dash;
  const a = dash?.audio?.[0];
  const url = a?.baseUrl || a?.base_url || pu?.data?.durl?.[0]?.url;
  if (!url) throw new Error('拿不到音频地址');
  return url;
}

/** 下载音频（直接转成 16k 单声道 wav，给 whisper 用） */
async function downloadAudio(bvid) {
  const url = await audioUrl(bvid);
  const out = path.join(DATA, bvid + '.wav');
  await run(FFMPEG, [
    '-y', '-v', 'error',
    '-headers', 'Referer: https://www.bilibili.com/\r\nUser-Agent: ' + UA + '\r\n',
    '-i', url,
    '-vn', '-ac', '1', '-ar', '16000',
    out,
  ]);
  if (!fs.existsSync(out) || fs.statSync(out).size < 1000) throw new Error('音频没下下来');
  const mb = fs.statSync(out).size / 1048576;
  if (mb > MAX_AUDIO_MB) {
    try { fs.unlinkSync(out); } catch {}
    throw new Error('音频 ' + Math.round(mb) + 'MB 太大，这台机器跑不动，请用「粘贴文字」');
  }
  return out;
}

/** whisper 转写，返回带 [mm:ss] 的文本 */
async function transcribeLocal(bvid, audioPath, hint = '') {
  const outTxt = path.join(TMP, bvid + '.asr.txt');
  const args = [SCRIPT, audioPath, WHISPER_MODEL, outTxt];
  if (hint) args.push(hint);
  // Linux 上绑到 1 个核 + 最低优先级，给 nginx/node 留出余量
  const cmd = process.platform === 'linux' ? 'taskset' : PYTHON;
  const argv = process.platform === 'linux' ? ['-c', '1', 'nice', '-n', '19', PYTHON, ...args] : args;

  await run(cmd, argv);
  if (!fs.existsSync(outTxt)) throw new Error('转写没有产出文件');
  return fs.readFileSync(outTxt, 'utf8');
}

async function transcribeVideo(bvid, hint = '', durationSec = 0) {
  const dur = Number(durationSec) || 0;
  if (dur > MAX_SECONDS) {
    throw new Error(
      '这条 ' + Math.round(dur / 60) + ' 分钟，太长了——这台机器转写会把整台服务器拖慢，' +
      '请用「粘贴文字」贴一段，或者换一条短一点的'
    );
  }

  const free = availableMB();
  if (free < 350) {
    throw new Error(`内存只剩 ${free}MB，现在不适合跑转写（会拖慢同机上的其它服务），请用「粘贴文字」`);
  }

  const audio = await downloadAudio(bvid);
  try {
    return await transcribeLocal(bvid, audio, hint);
  } finally {
    try { fs.unlinkSync(audio); } catch {}
  }
}

module.exports = { transcribeVideo, downloadAudio, transcribeLocal, audioUrl, WHISPER_MODEL, availableMB };
