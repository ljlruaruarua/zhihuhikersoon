/**
 * 寄信 · 163 / QQ SMTP
 */
const nodemailer = require('nodemailer');

let transport = null;

function getTransport() {
  if (transport) return transport;
  if (!process.env.MAIL_USER || !process.env.MAIL_PASS) throw new Error('没有配置 MAIL_USER / MAIL_PASS');

  transport = nodemailer.createTransport({
    host: process.env.MAIL_HOST || 'smtp.163.com',
    port: Number(process.env.MAIL_PORT || 465),
    secure: true,
    auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
  });
  return transport;
}

/** 纯文本正文：信 + 附件（带链接） */
function buildText({ body, refs = [], siteUrl }) {
  const lines = [body, '', '刘看山'];

  if (refs.length) {
    lines.push('', '——', '信里提到的东西：');
    for (const r of refs) {
      const url = `https://www.bilibili.com/video/${r.bvid}/?t=${toSeconds(r.t)}`;
      lines.push(`· ${r.label}　${r.t ? '[' + r.t + ']' : ''}　${url}`);
    }
  }

  lines.push('', `回信：${siteUrl || ''}`);
  return lines.join('\n');
}

function toSeconds(t) {
  if (!t) return 0;
  const [m, s] = String(t).split(':').map(Number);
  return (m || 0) * 60 + (s || 0);
}

async function sendLetter({ to, title, body, refs, siteUrl }) {
  const t = getTransport();
  const subject = title || '一封信';

  const info = await t.sendMail({
    from: `"刘看山" <${process.env.MAIL_USER}>`,
    to,
    subject,
    text: buildText({ body, refs, siteUrl }),
  });

  return { messageId: info.messageId, accepted: info.accepted };
}

async function verify() {
  await getTransport().verify();
  return true;
}

module.exports = { sendLetter, verify, buildText };
