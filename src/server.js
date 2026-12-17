'use strict';
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieSession = require('cookie-session');
const bcrypt = require('bcryptjs');
const config = require('./config');
const { knex, init } = require('./db');
const backup = require('./backup');
const mailer = require('./mailer');
const attack = require('./attack');
const { renderPlaybook } = require('./playbook/render');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'SAMEORIGIN'
  });
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(cookieSession({
  name: 'lpb_session',
  keys: [config.sessionSecret],
  maxAge: 7 * 24 * 3600 * 1000,
  httpOnly: true,
  sameSite: 'lax',
  secure: config.secureCookies
}));

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const parseJson = (s, d) => { try { return typeof s === 'string' ? JSON.parse(s) : (s ?? d); } catch { return d; } };
const bool = v => v === true || v === 1 || v === '1' || v === 'true';
const isEmail = e => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
const str = (v, max, name) => {
  if (v == null) return '';
  if (typeof v !== 'string') fail(400, `${name} must be text`);
  if (v.length > max) fail(400, `${name} is too long (max ${max} characters)`);
  return v;
};

function publicUser(u) {
  return u && {
    id: u.id, email: u.email, name: u.name, role: u.role, active: bool(u.active),
    must_change_password: bool(u.must_change_password), created_at: u.created_at, last_login_at: u.last_login_at
  };
}

// Mutating API calls must come from our own scripts (blocks cross-site form posts).
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Requested-With') !== 'LabPlaybook') {
    return res.status(403).json({ error: 'Missing request header' });
  }
  next();
});

// While an imported database is being swapped in, ask callers to retry.
app.use('/api', (req, res, next) => {
  if (backup.isBusy() && req.path !== '/health') return res.status(503).json({ error: 'The database is being replaced. Try again in a moment.' });
  // Every successful change is followed by an upload of the database to R2 (when configured).
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.on('finish', () => { if (res.statusCode < 400) backup.markDirty(); });
  }
  next();
});

// Load the signed-in user on every request so role changes and deactivation apply at once.
app.use(async (req, res, next) => {
  try {
    const s = req.session;
    if (s && s.uid) {
      const u = await knex('users').where({ id: s.uid }).first();
      if (u && bool(u.active) && u.session_version === s.sv) req.user = u;
      else req.session = null;
    }
    next();
  } catch (e) { next(e); }
});

const requireAuth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please sign in' });
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please sign in' });
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Your role does not allow this' });
  next();
};
const canWrite = requireRole('admin', 'editor');
const adminOnly = requireRole('admin');

// ---------- auth ----------
const attempts = new Map(); // simple brute-force brake: 10 failures per 15 min per IP+email
function tooMany(key) {
  const now = Date.now(), a = attempts.get(key);
  if (!a || now - a.t > 15 * 60e3) return false;
  return a.n >= 10;
}
function noteFail(key) {
  const now = Date.now(), a = attempts.get(key);
  if (!a || now - a.t > 15 * 60e3) attempts.set(key, { n: 1, t: now }); else a.n++;
  if (attempts.size > 5000) attempts.clear();
}

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const key = `${req.ip}|${email}`;
  if (tooMany(key)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const u = await knex('users').where({ email }).first();
  if (!u || !bool(u.active) || !(await bcrypt.compare(password, u.password_hash))) {
    noteFail(key);
    return res.status(401).json({ error: 'Email or password is incorrect' });
  }
  attempts.delete(key);
  await knex('users').where({ id: u.id }).update({ last_login_at: new Date() });
  req.session = { uid: u.id, sv: u.session_version };
  res.json({ user: publicUser(u) });
});

app.post('/api/auth/logout', (req, res) => { req.session = null; res.json({ ok: true }); });

app.get('/api/auth/me', (req, res) => res.json({ user: publicUser(req.user) || null }));

app.post('/api/auth/password', requireAuth, async (req, res) => {
  const { current, next: nextPw } = req.body;
  if (!(await bcrypt.compare(String(current || ''), req.user.password_hash))) fail(400, 'Current password is incorrect');
  if (typeof nextPw !== 'string' || nextPw.length < 10) fail(400, 'New password must be at least 10 characters');
  const sv = req.user.session_version + 1;
  await knex('users').where({ id: req.user.id }).update({ password_hash: await bcrypt.hash(nextPw, 12), must_change_password: false, session_version: sv });
  req.session = { uid: req.user.id, sv };
  res.json({ ok: true });
});

// ---------- self-service: sign up as a viewer, reset a forgotten password ----------
// Both work the same way: a one-time link is emailed, and opening it lets the person choose a password.
// That proves they own the mailbox, so nobody can claim or reset someone else's address.
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const domainAllowed = email => config.signupDomains.includes(email.slice(email.lastIndexOf('@') + 1));
const domainList = () => config.signupDomains.map(d => '@' + d).join(', ');
const needSelfService = () => { if (!config.selfService) fail(404, 'Self-service accounts are not enabled on this server'); };
const GENERIC_SENT = 'If that address can use this service, an email with a link is on its way. The link works once and expires in ' +
  (config.linkMinutes >= 120 ? `${Math.round(config.linkMinutes / 60)} hours` : `${config.linkMinutes} minutes`) + '.';

const mailHits = new Map(); // 3 emails per address and 20 per IP in 15 minutes
function mailAllowed(key, max) {
  const now = Date.now(), a = mailHits.get(key);
  if (mailHits.size > 5000) mailHits.clear();
  if (!a || now - a.t > 15 * 60e3) { mailHits.set(key, { n: 1, t: now }); return true; }
  return ++a.n <= max;
}

async function issueLink(email, purpose, name) {
  const token = crypto.randomBytes(32).toString('base64url');
  await knex('auth_tokens').where({ email }).orWhere('expires_at', '<', Date.now()).del();
  await knex('auth_tokens').insert({
    email, purpose, name: name || '', token_hash: sha256(token),
    expires_at: Date.now() + config.linkMinutes * 60e3, created_at: new Date()
  });
  return `${config.appUrl}/#/set-password/${token}`;
}

function sendLinkMail(email, purpose, link, existing) {
  const mins = config.linkMinutes;
  const lines = purpose === 'signup'
    ? [`Welcome to ${config.appName}.`, '', 'Open this link to choose a password and finish creating your account:', link]
    : [existing ? `Someone asked to create a ${config.appName} account for this address, but you already have one. If you forgot your password, open this link to choose a new one:`
      : `Open this link to choose a new password for ${config.appName}:`, link];
  lines.push('', `The link works once and expires in ${mins} minutes.`, 'If you did not ask for this, ignore this email. Nothing changes until the link is used.');
  const subject = purpose === 'signup' ? `${config.appName}: finish creating your account` : `${config.appName}: reset your password`;
  // Sent in the background so the response does not reveal whether an account exists.
  mailer.sendMail({ to: email, subject, text: lines.join('\n') })
    .catch(e => console.error(`[mail] Could not send the ${purpose} email to ${email}: ${e.message}`));
}

app.get('/api/auth/options', (req, res) => res.json({
  appName: config.appName, selfService: config.selfService, signupDomains: config.selfService ? config.signupDomains : []
}));

function selfServiceEmail(req) {
  needSelfService();
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!isEmail(email)) fail(400, 'Enter a valid email address');
  if (!domainAllowed(email)) fail(403, `Only ${domainList()} addresses can do this here. Ask the administrator for help.`);
  if (!mailAllowed('ip|' + req.ip, 20) || !mailAllowed('to|' + email, 3)) fail(429, 'Too many requests. Try again in 15 minutes.');
  return email;
}
// Self-service never touches the admin account or a disabled one.
const selfServiceUser = u => u && bool(u.active) && u.role !== 'admin';

app.post('/api/auth/register', async (req, res) => {
  const email = selfServiceEmail(req);
  const name = str(req.body.name, 120, 'Name').trim();
  const u = await knex('users').where({ email }).first();
  if (!u) sendLinkMail(email, 'signup', await issueLink(email, 'signup', name));
  else if (selfServiceUser(u)) sendLinkMail(email, 'reset', await issueLink(email, 'reset'), true);
  res.json({ ok: true, message: GENERIC_SENT });
});

app.post('/api/auth/forgot', async (req, res) => {
  const email = selfServiceEmail(req);
  const u = await knex('users').where({ email }).first();
  if (selfServiceUser(u)) sendLinkMail(email, 'reset', await issueLink(email, 'reset'));
  res.json({ ok: true, message: GENERIC_SENT });
});

async function loadLink(req) {
  needSelfService();
  const token = String(req.body.token || '');
  const row = token.length >= 20 && token.length <= 200 ? await knex('auth_tokens').where({ token_hash: sha256(token) }).first() : null;
  if (!row || Number(row.expires_at) < Date.now() || !domainAllowed(row.email)) fail(400, 'This link is not valid any more. Ask for a new one.');
  return row;
}

app.post('/api/auth/link', async (req, res) => {
  const row = await loadLink(req);
  res.json({ purpose: row.purpose, email: row.email, name: row.name });
});

app.post('/api/auth/complete', async (req, res) => {
  const row = await loadLink(req);
  const password = req.body.password;
  if (typeof password !== 'string' || password.length < 10) fail(400, 'Password must be at least 10 characters');
  if (password.length > 200) fail(400, 'Password is too long');
  const password_hash = await bcrypt.hash(password, 12);
  let u = await knex('users').where({ email: row.email }).first();
  if (u) {
    if (!selfServiceUser(u)) fail(400, 'This link is not valid any more. Ask the administrator for help.');
    await knex('users').where({ id: u.id }).update({
      password_hash, must_change_password: false, session_version: u.session_version + 1, last_login_at: new Date()
    });
  } else {
    if (row.purpose !== 'signup') fail(400, 'This link is not valid any more. Ask for a new one.');
    const name = 'name' in req.body ? str(req.body.name, 120, 'Name').trim() : row.name;
    // Self-service accounts are always viewers. The admin can raise the role afterwards.
    await knex('users').insert({ email: row.email, name, role: 'viewer', active: true, password_hash, must_change_password: false, last_login_at: new Date() });
  }
  await knex('auth_tokens').where({ email: row.email }).del();
  u = await knex('users').where({ email: row.email }).first();
  req.session = { uid: u.id, sv: u.session_version };
  res.json({ user: publicUser(u), created: row.purpose === 'signup' });
});

// ---------- reference data ----------
app.get('/api/meta', requireAuth, (req, res) => {
  res.json({
    appName: config.appName, platforms: config.platforms, difficulties: config.difficulties,
    attackVersion: attack.data.version, tactics: attack.data.tactics, adminEmail: config.adminEmail,
    selfService: config.selfService, signupDomains: config.selfService ? config.signupDomains : []
  });
});
app.get('/api/attack/techniques', requireAuth, (req, res) => {
  res.set('Cache-Control', 'private, max-age=3600');
  res.json(attack.data.techniques.map(({ id, name, sub, tactics, platforms, url, parentName, desc }) => ({ id, name, sub, tactics, platforms, url, parentName, desc })));
});

// ---------- techniques ----------
function techOut(t, users) {
  const by = users && users.get(t.created_by);
  return {
    ...t,
    platforms: parseJson(t.platforms, []), steps: parseJson(t.steps, []), references: parseJson(t.references, []),
    is_sample: bool(t.is_sample), author: by ? (by.name || by.email) : null,
    tactic_order: attack.tacticOrder(t.tactic), column_order: attack.columnOrder(t.tactic, t.attack_id)
  };
}
async function userMap() {
  const us = await knex('users').select('id', 'name', 'email');
  return new Map(us.map(u => [u.id, u]));
}

function validateTechnique(b) {
  const title = str(b.title, 200, 'Title').trim();
  if (!title) fail(400, 'Title is required');
  const tactic = String(b.tactic || '');
  if (!attack.tacticIndex.has(tactic)) fail(400, 'Choose a tactic from the ATT&CK Enterprise matrix');
  let attackId = String(b.attack_id || '').trim().toUpperCase();
  if (attackId) {
    if (!/^T\d{4}(\.\d{3})?$/.test(attackId)) fail(400, 'ATT&CK ID must look like T1059 or T1059.001');
    const ref = attack.techById.get(attackId);
    if (!ref) fail(400, `${attackId} is not in ATT&CK Enterprise v${attack.data.version}`);
    if (!ref.tactics.includes(tactic)) fail(400, `${attackId} does not belong to the chosen tactic`);
  }
  const platforms = Array.isArray(b.platforms) ? [...new Set(b.platforms.map(String))] : [];
  if (!platforms.length) fail(400, 'Choose at least one platform');
  for (const p of platforms) if (!config.platforms.includes(p)) fail(400, `Unknown platform: ${p}`);
  const difficulty = config.difficulties.includes(b.difficulty) ? b.difficulty : config.difficulties[0];
  const est = b.est_minutes === '' || b.est_minutes == null ? null : parseInt(b.est_minutes, 10);
  if (est != null && (!Number.isFinite(est) || est < 0 || est > 10000)) fail(400, 'Estimated time must be a number of minutes');
  const steps = Array.isArray(b.steps) ? b.steps : [];
  if (steps.length > 100) fail(400, 'Too many steps');
  const cleanSteps = steps.map((s, i) => ({
    title: str(s && s.title, 300, `Step ${i + 1} title`).trim(),
    body: str(s && s.body, 20000, `Step ${i + 1} text`),
    command: str(s && s.command, 20000, `Step ${i + 1} command`).replace(/\s+$/, '')
  })).filter(s => s.title || s.body || s.command);
  const refs = (Array.isArray(b.references) ? b.references : String(b.references || '').split('\n'))
    .map(r => str(String(r), 1000, 'Reference').trim()).filter(Boolean).slice(0, 50);
  return {
    title, tactic, attack_id: attackId || null, platforms: JSON.stringify(platforms), difficulty, est_minutes: est,
    summary: str(b.summary, 2000, 'Summary'), objective: str(b.objective, 10000, 'Objective'),
    prerequisites: str(b.prerequisites, 10000, 'Prerequisites'), steps: JSON.stringify(cleanSteps),
    verification: str(b.verification, 10000, 'Expected result'), detection: str(b.detection, 10000, 'Detection'),
    cleanup: str(b.cleanup, 10000, 'Clean up'), references: JSON.stringify(refs)
  };
}

app.get('/api/techniques', requireAuth, async (req, res) => {
  const rows = await knex('techniques').select('*');
  const users = await userMap();
  res.json(attack.sortByMatrix(rows).map(t => techOut(t, users)));
});

app.get('/api/techniques/:id', requireAuth, async (req, res) => {
  const t = await knex('techniques').where({ id: req.params.id }).first();
  if (!t) fail(404, 'Technique not found');
  res.json(techOut(t, await userMap()));
});

app.post('/api/techniques', canWrite, async (req, res) => {
  const data = validateTechnique(req.body);
  const now = new Date();
  const [row] = await knex('techniques').insert({ ...data, created_by: req.user.id, updated_by: req.user.id, created_at: now, updated_at: now }).returning('id');
  const id = typeof row === 'object' ? row.id : row;
  res.status(201).json(techOut(await knex('techniques').where({ id }).first(), await userMap()));
});

// Editors may change their own techniques and the shared samples; the admin may change any.
async function loadEditable(req) {
  const t = await knex('techniques').where({ id: req.params.id }).first();
  if (!t) fail(404, 'Technique not found');
  if (req.user.role !== 'admin' && t.created_by !== req.user.id && !bool(t.is_sample)) fail(403, 'Only the author or the admin can change this technique');
  return t;
}

app.put('/api/techniques/:id', canWrite, async (req, res) => {
  const t = await loadEditable(req);
  const data = validateTechnique(req.body);
  await knex('techniques').where({ id: t.id }).update({ ...data, updated_by: req.user.id, updated_at: new Date() });
  res.json(techOut(await knex('techniques').where({ id: t.id }).first(), await userMap()));
});

app.delete('/api/techniques/:id', canWrite, async (req, res) => {
  const t = await loadEditable(req);
  await knex('techniques').where({ id: t.id }).del();
  res.json({ ok: true });
});

// ---------- templates (shared starting playbooks) ----------
app.get('/api/templates', requireAuth, async (req, res) => {
  const rows = await knex('templates').select('*').orderBy('name');
  const users = await userMap();
  res.json(rows.map(r => ({ ...r, meta: parseJson(r.meta, {}), technique_ids: parseJson(r.technique_ids, []), author: (users.get(r.created_by) || {}).name || null })));
});
app.post('/api/templates', canWrite, async (req, res) => {
  const name = str(req.body.name, 200, 'Name').trim();
  if (!name) fail(400, 'Template name is required');
  const ids = (Array.isArray(req.body.technique_ids) ? req.body.technique_ids : []).map(Number).filter(Number.isInteger);
  const now = new Date();
  await knex('templates').insert({
    name, description: str(req.body.description, 5000, 'Description'), meta: JSON.stringify(req.body.meta || {}),
    technique_ids: JSON.stringify(ids), created_by: req.user.id, created_at: now, updated_at: now
  });
  res.status(201).json({ ok: true });
});
app.delete('/api/templates/:id', canWrite, async (req, res) => {
  const t = await knex('templates').where({ id: req.params.id }).first();
  if (!t) fail(404, 'Template not found');
  if (req.user.role !== 'admin' && t.created_by !== req.user.id) fail(403, 'Only the author or the admin can delete this template');
  await knex('templates').where({ id: t.id }).del();
  res.json({ ok: true });
});

// ---------- users (admin) ----------
const tempPassword = () => crypto.randomBytes(9).toString('base64url');

app.get('/api/users', adminOnly, async (req, res) => {
  const rows = await knex('users').select('*').orderBy('email');
  res.json(rows.map(publicUser));
});

app.post('/api/users', adminOnly, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!isEmail(email)) fail(400, 'Enter a valid email address');
  const role = req.body.role;
  if (!['editor', 'viewer'].includes(role)) fail(400, 'Role must be editor or viewer. There is only one admin.');
  if (await knex('users').where({ email }).first()) fail(409, 'A user with this email already exists');
  let password = req.body.password ? String(req.body.password) : '';
  if (password && password.length < 10) fail(400, 'Password must be at least 10 characters');
  const generated = !password;
  if (generated) password = tempPassword();
  await knex('users').insert({
    email, name: str(req.body.name, 120, 'Name').trim(), role, active: true,
    password_hash: await bcrypt.hash(password, 12), must_change_password: true
  });
  res.status(201).json({ user: publicUser(await knex('users').where({ email }).first()), temporaryPassword: password });
});

async function loadManagedUser(req) {
  const u = await knex('users').where({ id: req.params.id }).first();
  if (!u) fail(404, 'User not found');
  if (u.role === 'admin') fail(400, 'The admin account cannot be changed here');
  return u;
}

app.patch('/api/users/:id', adminOnly, async (req, res) => {
  const u = await loadManagedUser(req);
  const patch = {};
  if ('role' in req.body) {
    if (!['editor', 'viewer'].includes(req.body.role)) fail(400, 'Role must be editor or viewer. There is only one admin.');
    patch.role = req.body.role;
  }
  if ('name' in req.body) patch.name = str(req.body.name, 120, 'Name').trim();
  if ('active' in req.body) { patch.active = bool(req.body.active); if (!patch.active) patch.session_version = u.session_version + 1; }
  if (Object.keys(patch).length) await knex('users').where({ id: u.id }).update(patch);
  res.json({ user: publicUser(await knex('users').where({ id: u.id }).first()) });
});

app.post('/api/users/:id/reset-password', adminOnly, async (req, res) => {
  const u = await loadManagedUser(req);
  const password = tempPassword();
  await knex('users').where({ id: u.id }).update({ password_hash: await bcrypt.hash(password, 12), must_change_password: true, session_version: u.session_version + 1 });
  res.json({ temporaryPassword: password });
});

app.delete('/api/users/:id', adminOnly, async (req, res) => {
  const u = await loadManagedUser(req);
  await knex('techniques').where({ created_by: u.id }).update({ created_by: req.user.id });
  await knex('users').where({ id: u.id }).del();
  res.json({ ok: true });
});

// ---------- database backup (admin) ----------
app.get('/api/admin/database/status', adminOnly, (req, res) => res.json(backup.status()));

// Download a consistent copy of the SQLite database.
app.get('/api/admin/database/export', adminOnly, async (req, res) => {
  const buf = await backup.snapshot();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  res.set({
    'Content-Type': 'application/vnd.sqlite3',
    'Content-Disposition': `attachment; filename="labplaybook-${stamp}.sqlite"`,
    'Cache-Control': 'no-store'
  });
  res.send(buf);
});

// Replace the database with an uploaded SQLite file (the request body is the file itself).
app.post('/api/admin/database/import', adminOnly, express.raw({ type: () => true, limit: config.importMaxMb + 'mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) fail(400, 'Choose a SQLite database file to import');
  const result = await backup.importDatabase(req.body);
  req.session = null; // accounts may differ in the imported data: sign in again
  res.json({ ok: true, ...result });
});

// Upload to R2 right now instead of waiting for the next change.
app.post('/api/admin/database/sync', adminOnly, async (req, res) => {
  if (!backup.status().r2.enabled) fail(400, 'R2 backup is not configured on this server');
  const ok = await backup.uploadNow();
  if (!ok) fail(502, 'Upload to R2 failed: ' + (backup.status().r2.lastError || 'unknown error'));
  res.json(backup.status());
});

// ---------- email test (admin) ----------
// Sends one email right away and returns the provider's answer, so delivery problems show on screen.
app.post('/api/admin/mail/test', adminOnly, async (req, res) => {
  const to = String(req.body.to || req.user.email).trim().toLowerCase();
  if (!isEmail(to)) fail(400, 'Enter a valid email address');
  const how = config.mailApi.enabled ? `${config.mailApi.provider} API` : (config.smtp.host ? `SMTP ${config.smtp.host}:${config.smtp.port}` : null);
  const settings = { method: how, from: config.smtp.from || null, appUrl: config.appUrl || null, selfService: config.selfService, signupDomains: config.signupDomains };
  if (!how || !config.smtp.from) return res.status(400).json({ error: 'Email sending is not configured (set MAIL_PROVIDER, MAIL_API_KEY and MAIL_FROM).', settings });
  try {
    const r = await mailer.sendMail({ to, subject: `${config.appName}: test email`, text: `This is a test email from ${config.appName}.\nIf you can read it, sign-up and password reset emails can be delivered to this address.` });
    res.json({ ok: true, to, settings, provider: r });
  } catch (e) {
    console.error(`[mail] Test email to ${to} failed: ${e.message}`);
    res.status(502).json({ error: e.message, settings });
  }
});

// ---------- playbook generation ----------
app.post('/api/playbook/render', requireAuth, async (req, res) => {
  const ids = (Array.isArray(req.body.techniqueIds) ? req.body.techniqueIds : []).map(Number).filter(Number.isInteger);
  if (ids.length > 2000) fail(400, 'Too many techniques');
  const rows = ids.length ? await knex('techniques').whereIn('id', ids) : [];
  const meta = typeof req.body.meta === 'object' && req.body.meta ? req.body.meta : {};
  const clean = {};
  for (const k of ['title', 'course', 'author', 'organization', 'version', 'date', 'label', 'intro', 'environment', 'rules']) {
    if (meta[k] != null) clean[k] = str(String(meta[k]), 10000, k);
  }
  clean.options = {};
  for (const k of ['detection', 'cleanup', 'references', 'notes']) clean.options[k] = meta.options ? meta.options[k] !== false : true;
  const html = renderPlaybook({
    meta: clean, techniques: rows.map(r => techOut(r)), appName: config.appName,
    generatedBy: req.user.name || req.user.email
  });
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- static front end ----------
// No long caching: browsers check for a newer app.js/app.css on every load, so a redeploy shows at once.
app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html', maxAge: 0 }));
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The file is too large' });
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Server error' : err.message });
});

async function start() {
  await backup.restoreOnStart(); // bring the SQLite file back from R2 before it is opened
  await init();
  const server = app.listen(config.port, () => console.log(`${config.appName} listening on port ${config.port}`));
  backup.markDirty(); // make sure R2 holds what this start-up created or changed
  let stopping = false;
  const stop = async sig => {
    if (stopping) return;
    stopping = true;
    console.log(`${sig} received, shutting down`);
    server.close();
    const giveUp = setTimeout(() => process.exit(1), 15000); // stay inside the container's stop grace period
    try { await backup.flush(); } catch (e) { console.error('[backup] Final upload failed:', e.message); }
    clearTimeout(giveUp);
    process.exit(0);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

if (require.main === module) {
  start().catch(e => { console.error('Startup failed:', e); process.exit(1); });
}

module.exports = { app, init };
