'use strict';
// Sends the sign-up and password reset emails, either through an email provider's HTTPS API
// (Brevo, Resend or SendGrid) or through SMTP (implicit TLS or STARTTLS, AUTH PLAIN/LOGIN).
// Both use Node's own fetch/net/tls, so there is no extra dependency.
const net = require('net');
const tls = require('tls');
const os = require('os');
const crypto = require('crypto');
const config = require('./config');

const addressOf = s => { const m = /<([^<>\s]+)>\s*$/.exec(s); return (m ? m[1] : s).trim(); };
const headerText = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
function fromHeader(from) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+)>\s*$/.exec(from);
  return m && m[1] ? `${headerText(m[1])} <${m[2]}>` : addressOf(from);
}

function buildMessage({ from, to, subject, text }) {
  const domain = addressOf(from).split('@')[1] || 'localhost';
  const body = Buffer.from(String(text).replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  return [
    `From: ${fromHeader(from)}`,
    `To: ${to}`,
    `Subject: ${headerText(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomBytes(16).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    'Auto-Submitted: auto-generated',
    '', body, ''
  ].join('\r\n');
}

// Reads SMTP replies (possibly multi-line) off a socket, one reply per call to next().
function replyReader(socket) {
  let buf = '', lines = [], waiting = null, error = null;
  const done = [];
  const pump = () => {
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      lines.push(line);
      if (/^\d{3}( |$)/.test(line)) { done.push({ code: parseInt(line.slice(0, 3), 10), lines }); lines = []; }
    }
    if (waiting && (done.length || error)) { const w = waiting; waiting = null; error ? w.reject(error) : w.resolve(done.shift()); }
  };
  const onData = d => { buf += d.toString('utf8'); pump(); };
  const onErr = e => { error = e instanceof Error ? e : new Error('SMTP connection closed'); pump(); };
  const onClose = () => onErr(null);
  socket.on('data', onData); socket.on('error', onErr); socket.on('close', onClose);
  return {
    next: () => new Promise((resolve, reject) => {
      if (done.length) return resolve(done.shift());
      if (error) return reject(error);
      waiting = { resolve, reject };
    }),
    detach: () => { socket.off('data', onData); socket.off('error', onErr); socket.off('close', onClose); }
  };
}

async function sendSmtp({ to, subject, text }, smtp = config.smtp) {
  if (!smtp.host) throw new Error('SMTP is not configured');
  if (/[\r\n<>\s]/.test(to)) throw new Error('Invalid recipient');
  const mode = smtp.secure; // 'tls' | 'starttls' | 'none'
  const timeout = smtp.timeoutMs || 20000;
  const opts = { host: smtp.host, port: smtp.port };
  let socket = await new Promise((resolve, reject) => {
    const s = mode === 'tls' ? tls.connect({ ...opts, servername: smtp.host }, () => resolve(s)) : net.connect(opts, () => resolve(s));
    s.once('error', reject);
    s.setTimeout(timeout, () => s.destroy(new Error('SMTP timeout')));
  });
  let reader = replyReader(socket);
  const expect = async (codes, what) => {
    const r = await reader.next();
    if (!codes.includes(r.code)) throw new Error(`SMTP ${what} rejected: ${r.lines.join(' ').slice(0, 300)}`);
    return r;
  };
  const cmd = async (line, codes, what) => { socket.write(line + '\r\n'); return expect(codes, what || line.split(' ')[0]); };
  try {
    await expect([220], 'greeting');
    const name = (os.hostname() || 'localhost').replace(/[^A-Za-z0-9.-]/g, '') || 'localhost';
    let ehlo = await cmd(`EHLO ${name}`, [250]);
    if (mode === 'starttls') {
      if (!ehlo.lines.some(l => /STARTTLS/i.test(l))) throw new Error('SMTP server does not offer STARTTLS (set SMTP_SECURE=tls or none)');
      await cmd('STARTTLS', [220]);
      reader.detach();
      const plain = socket;
      socket = await new Promise((resolve, reject) => {
        const s = tls.connect({ socket: plain, servername: smtp.host }, () => resolve(s));
        s.once('error', reject);
      });
      reader = replyReader(socket);
      ehlo = await cmd(`EHLO ${name}`, [250]);
    }
    if (smtp.user) {
      const caps = (ehlo.lines.find(l => /^250[ -]AUTH\b/i.test(l)) || '').toUpperCase();
      if (caps.includes('PLAIN') || !caps.includes('LOGIN')) {
        await cmd('AUTH PLAIN ' + Buffer.from(`\0${smtp.user}\0${smtp.pass}`).toString('base64'), [235], 'sign-in');
      } else {
        await cmd('AUTH LOGIN', [334]);
        await cmd(Buffer.from(smtp.user).toString('base64'), [334], 'sign-in');
        await cmd(Buffer.from(smtp.pass).toString('base64'), [235], 'sign-in');
      }
    }
    await cmd(`MAIL FROM:<${addressOf(smtp.from)}>`, [250]);
    await cmd(`RCPT TO:<${to}>`, [250, 251]);
    await cmd('DATA', [354]);
    const data = buildMessage({ from: smtp.from, to, subject, text }).replace(/^\./gm, '..');
    socket.write(data + '\r\n.\r\n');
    await expect([250], 'message');
    socket.write('QUIT\r\n');
  } finally {
    reader.detach();
    socket.on('error', () => {});
    socket.end();
    setTimeout(() => socket.destroy(), 2000).unref();
  }
}

// ---------- HTTPS email APIs ----------
function parseFrom(from) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+)>\s*$/.exec(from || '');
  return m ? { name: m[1].trim(), email: m[2] } : { name: '', email: String(from || '').trim() };
}

const PROVIDERS = {
  brevo: {
    url: 'https://api.brevo.com/v3/smtp/email',
    headers: key => ({ 'api-key': key }),
    body: (f, to, subject, text) => ({ sender: f.name ? f : { email: f.email }, to: [{ email: to }], subject, textContent: text })
  },
  resend: {
    url: 'https://api.resend.com/emails',
    headers: key => ({ authorization: `Bearer ${key}` }),
    body: (f, to, subject, text) => ({ from: f.name ? `${f.name} <${f.email}>` : f.email, to: [to], subject, text })
  },
  sendgrid: {
    url: 'https://api.sendgrid.com/v3/mail/send',
    headers: key => ({ authorization: `Bearer ${key}` }),
    body: (f, to, subject, text) => ({
      personalizations: [{ to: [{ email: to }] }], from: f.name ? f : { email: f.email }, subject,
      content: [{ type: 'text/plain', value: text }]
    })
  }
};

async function sendApi({ to, subject, text }, api = config.mailApi, from = config.smtp.from) {
  const p = PROVIDERS[api.provider];
  if (!p) throw new Error(`Unknown MAIL_PROVIDER: ${api.provider}`);
  if (/[\r\n<>\s]/.test(to)) throw new Error('Invalid recipient');
  const res = await fetch(api.url || p.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...p.headers(api.apiKey) },
    body: JSON.stringify(p.body(parseFrom(from), to, subject, text)),
    signal: AbortSignal.timeout(api.timeoutMs || 20000)
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).replace(/\s+/g, ' ').slice(0, 300); } catch { /* ignore */ }
    throw new Error(`${api.provider} API rejected the email: HTTP ${res.status}${detail ? ' ' + detail : ''}`);
  }
  let info = '';
  try { info = (await res.text()).replace(/\s+/g, ' ').slice(0, 200); } catch { /* ignore */ }
  const id = res.headers.get('x-message-id') || info;
  return { provider: api.provider, status: res.status, id };
}

// The HTTPS API wins when it is configured; otherwise SMTP.
async function sendMail(msg) {
  const r = config.mailApi.enabled ? await sendApi(msg) : (await sendSmtp(msg), { provider: 'smtp', status: 250, id: '' });
  console.log(`[mail] Accepted by ${r.provider} for ${msg.to} (HTTP ${r.status}${r.id ? ', ' + r.id : ''})`);
  return r;
}

module.exports = { sendMail, sendApi, sendSmtp, buildMessage, PROVIDERS };
