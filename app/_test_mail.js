// 一次性验证脚本：确认 163 SMTP 能发出去。用完可删。
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

(async () => {
  console.log('连接 smtp.163.com …');
  const t = nodemailer.createTransport({
    host: process.env.MAIL_HOST,
    port: Number(process.env.MAIL_PORT),
    secure: true,
    auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
  });

  await t.verify();
  console.log('✔ 登录成功');

  const info = await t.sendMail({
    from: `"刘看山" <${process.env.MAIL_USER}>`,
    to: process.env.MAIL_TO_TEST,
    subject: '测试：这封信能寄到吗',
    text: [
      '你好，',
      '',
      '这是一封测试信，刘看山想确认一下，信能不能真的寄出去。',
      '',
      '如果这封到了，说明从今以后，刘看山说的话就有地方放了。',
      '',
      '刘看山',
    ].join('\n'),
  });

  console.log('✔ 已发出:', info.messageId, info.accepted);
  console.log('  收件人:', process.env.MAIL_TO_TEST);
})().catch(e => {
  console.error('✘ 失败:', e.message);
  if (e.response) console.error('  服务器说:', e.response);
  process.exit(1);
});
