/**
 * YouTube 支持：分两种情况
 *   1) 配了代理（YOUTUBE_PROXY 或 HTTPS_PROXY）→ 抓标题、作者、缩略图、自动字幕
 *   2) 没配代理 → 明确告诉用户"需要代理"，不假装成功
 *
 * 国内机器直连 YouTube 不通，这是环境限制，不是代码能绕过去的。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const FFMPEG =
  process.env.FFMPEG_PATH || path.join(os.homedir(), '.dsh', 'tools', 'ffmpeg', 'ffmpeg.exe');

const PROXY = process.env.YOUTUBE_PROXY || process.env.HTTPS_PROXY || process.env.https_proxy || '';

const isYoutube = (url) => /(?:youtube\.com\/watch|youtu\.be\/|youtube\.com\/shorts)/i.test(url);

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d.toString()));
    p.stderr.on('data', (d) => (err += d.toString()));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)} ${code}: ${(err || out).slice(-200)}`))));
    p.on('error', reject);
  });
}

/** oEmbed：只要标题和作者，最轻 */
async function meta(url) {
  const args = ['-s', '--max-time', '15', `${url.startsWith('http') ? url : 'https://' + url}`];
  // oEmbed 换成接口地址
  const api = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
  const argv = PROXY ? ['-s', '--max-time', '15', '-x', PROXY, api] : ['-s', '--max-time', '15', api];
  const out = await run('curl', argv);
  return JSON.parse(out);
}

/** 用 yt-dlp 拿自动字幕（有代理才可能成功） */
async function subtitles(url) {
  const args = ['--no-warnings', '--skip-download', '--write-auto-subs', '--sub-langs', 'zh-Hans,zh,en', '--sub-format', 'vtt', '-o', '/tmp/yt-%(id)s', url];
  if (PROXY) args.unshift('--proxy', PROXY);
  await run('yt-dlp', args);

  const dir = '/tmp';
  const file = fs.readdirSync(dir).find((f) => f.startsWith('yt-') && f.endsWith('.vtt'));
  if (!file) return null;
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  try { fs.unlinkSync(path.join(dir, file)); } catch {}

  const lines = raw
    .split(/\r?\n/)
    .filter((l) => l && !/^WEBVTT|^\d+$|-->/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, '').trim())
    .filter(Boolean);

  // 去重（自动字幕常重复上一行）
  const out = [];
  for (const l of lines) if (out[out.length - 1] !== l) out.push(l);
  return out.join(' ').slice(0, 30000);
}

async function ingest(url) {
  if (!PROXY) {
    throw new Error('YouTube 需要代理：请配置 YOUTUBE_PROXY（当前环境直连不通）');
  }

  let m = null;
  try {
    m = await meta(url);
  } catch (e) {
    throw new Error('取 YouTube 信息失败（代理可能没生效）：' + e.message);
  }

  let transcript = null;
  try {
    transcript = await subtitles(url);
  } catch {}

  return {
    bvid: null,
    url,
    title: m.title || 'YouTube 视频',
    uploader: m.author_name || 'youtube.com',
    duration: null,
    transcript: transcript && transcript.length >= 120 ? transcript : null,
    source: 'youtube',
    transcriptFrom: transcript ? 'auto-sub' : 'none',
  };
}

module.exports = { ingest, isYoutube, hasProxy: Boolean(PROXY) };
