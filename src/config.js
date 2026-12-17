'use strict';
const crypto = require('crypto');

const env = process.env;
const yes = v => /^(1|true|yes)$/i.test(v || '');
const list = v => String(v || '').split(',').map(x => x.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);

const config = {
  port: parseInt(env.PORT || '3000', 10),
  // The single administrator. Only this email can ever hold the admin role.
  adminEmail: (env.ADMIN_EMAIL || 'nguyenhoaiduc94@gmail.com').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  adminPasswordReset: yes(env.ADMIN_PASSWORD_RESET),
  sessionSecret: env.SESSION_SECRET || '',
  // Postgres when DATABASE_URL is set (Render), SQLite file otherwise (self-hosting).
  databaseUrl: env.DATABASE_URL || '',
  sqlitePath: env.SQLITE_PATH || './data/labplaybook.sqlite',
  seedSamples: !/^(0|false|no)$/i.test(env.SEED_SAMPLE_TECHNIQUES || 'true'),
  secureCookies: /^(1|true|yes)$/i.test(env.SECURE_COOKIES || (env.RENDER ? 'true' : 'false')),
  appName: env.APP_NAME || 'Lab Playbook',
  // Platforms a technique can target. Order is the display order.
  platforms: ['Windows', 'Linux', 'macOS', 'Entra ID', 'AWS'],
  difficulties: ['Beginner', 'Intermediate', 'Advanced'],
  roles: ['admin', 'editor', 'viewer'],
  // Largest SQLite file the admin can import, in megabytes.
  importMaxMb: Math.max(1, parseInt(env.IMPORT_MAX_MB || '200', 10) || 200),

  // Cloudflare R2: the SQLite file is restored from the bucket at start-up and uploaded after every change.
  r2: {
    endpoint: (env.R2_ENDPOINT || (env.R2_ACCOUNT_ID ? `https://${env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com` : '')).trim().replace(/\/+$/, ''),
    bucket: (env.R2_BUCKET || '').trim(),
    accessKeyId: (env.R2_ACCESS_KEY_ID || '').trim(),
    secretAccessKey: (env.R2_SECRET_ACCESS_KEY || '').trim(),
    key: (env.R2_OBJECT_KEY || 'labplaybook.sqlite').trim().replace(/^\/+/, ''),
    region: 'auto',
    // Wait this long after a change before uploading, so a burst of edits becomes one upload.
    syncDelayMs: Math.max(1, parseInt(env.R2_SYNC_DELAY_SECONDS || '5', 10) || 5) * 1000
  },

  // Self-service accounts: people with an address in these domains can sign up as viewers and reset their own password.
  signupDomains: list(env.SIGNUP_DOMAINS === undefined ? 'acloud.asia' : env.SIGNUP_DOMAINS),
  // Public address of the app, used in the links that are emailed (e.g. https://playbook.example.com).
  appUrl: (env.APP_URL || env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, ''),
  linkMinutes: Math.max(5, parseInt(env.LINK_VALID_MINUTES || '60', 10) || 60),
  // Send through an email provider's HTTPS API instead of SMTP (works on hosts that block SMTP ports,
  // such as Render's free plan). MAIL_PROVIDER: brevo | resend | sendgrid. Empty = use SMTP.
  mailApi: {
    provider: (env.MAIL_PROVIDER || '').trim().toLowerCase(),
    apiKey: (env.MAIL_API_KEY || '').trim(),
    url: (env.MAIL_API_URL || '').trim() // optional override of the provider's endpoint
  },
  smtp: {
    host: (env.SMTP_HOST || '').trim(),
    port: parseInt(env.SMTP_PORT || '587', 10) || 587,
    secure: '', // filled in below: tls | starttls | none
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: (env.MAIL_FROM || env.SMTP_FROM || env.SMTP_USER || '').trim()
  }
};

config.smtp.secure = ['tls', 'starttls', 'none'].includes((env.SMTP_SECURE || '').toLowerCase())
  ? env.SMTP_SECURE.toLowerCase() : (config.smtp.port === 465 ? 'tls' : 'starttls');

const r2 = config.r2;
const r2Given = [r2.endpoint, r2.bucket, r2.accessKeyId, r2.secretAccessKey];
r2.enabled = r2Given.every(Boolean) && !config.databaseUrl;
if (r2Given.some(Boolean) && !r2Given.every(Boolean)) {
  console.warn('[config] R2 backup is OFF: set R2_ACCOUNT_ID (or R2_ENDPOINT), R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY.');
} else if (r2Given.every(Boolean) && config.databaseUrl) {
  console.warn('[config] R2 backup is OFF because DATABASE_URL is set (it only applies to the SQLite file).');
}

if (config.mailApi.provider && !['brevo', 'resend', 'sendgrid'].includes(config.mailApi.provider)) {
  console.warn(`[config] MAIL_PROVIDER "${config.mailApi.provider}" is not supported (use brevo, resend or sendgrid).`);
  config.mailApi.provider = '';
}
config.mailApi.enabled = !!(config.mailApi.provider && config.mailApi.apiKey);
config.mailReady = !!((config.mailApi.enabled || config.smtp.host) && config.smtp.from);
config.selfService = !!(config.signupDomains.length && config.mailReady && config.appUrl);
if (config.signupDomains.length && !config.selfService) {
  console.warn('[config] Self-service sign-up and password reset are OFF: set SMTP_FROM, APP_URL and either MAIL_PROVIDER + MAIL_API_KEY or SMTP_HOST.');
}

if (!config.sessionSecret) {
  config.sessionSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[config] SESSION_SECRET is not set: using a random one. Everyone is signed out when the server restarts.');
}

module.exports = config;
