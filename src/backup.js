'use strict';
// Keeps the SQLite database safe outside the container:
//  - Cloudflare R2: restore the file at start-up, upload a fresh snapshot after every change and on shutdown.
//  - Manual export / import for the admin.
const fs = require('fs');
const crypto = require('crypto');
const knexLib = require('knex');
const config = require('./config');
const db = require('./db');
const r2 = require('./r2');

const MAGIC = Buffer.from('SQLite format 3\0', 'latin1');
const REQUIRED_TABLES = ['users', 'techniques', 'templates'];
const RETRY_MS = 60000;

const state = {
  restore: null,        // what happened at start-up
  lastUploadAt: null, lastUploadBytes: null, lastError: null, lastErrorAt: null,
  dirty: false
};
let timer = null;
let chain = Promise.resolve();
let busy = false; // true while an import swaps the database file

const isSqliteFile = buf => Buffer.isBuffer(buf) && buf.length >= 100 && buf.subarray(0, 16).equals(MAGIC);
const rm = f => { try { fs.rmSync(f, { force: true }); } catch { /* ignore */ } };
const rmSidecars = f => ['-wal', '-shm', '-journal'].forEach(s => rm(f + s));
const tmpName = tag => `${db.sqliteFile}.${tag}-${crypto.randomBytes(6).toString('hex')}`;
const log = msg => console.log(`[backup] ${msg}`);

class BackupError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
function needSqlite() {
  if (!db.isSqlite) throw new BackupError(400, 'Export and import work with the SQLite database only. This server uses PostgreSQL (DATABASE_URL).');
}

// A consistent copy of the live database as a Buffer (safe while the app is writing).
async function snapshot() {
  needSqlite();
  const tmp = tmpName('snapshot');
  try {
    await db.knex.raw('VACUUM INTO ?', [tmp]);
    return fs.readFileSync(tmp);
  } finally { rm(tmp); }
}

// ---------- R2 ----------
// Called before the database is opened. Brings labplaybook.sqlite back from R2 when the bucket has it.
async function restoreOnStart() {
  if (!config.r2.enabled) return;
  const file = db.sqliteFile;
  const local = fs.existsSync(file) ? fs.statSync(file) : null;
  let remote;
  try {
    remote = await r2.head();
    if (!remote) {
      state.restore = local ? 'R2 had no backup yet; the local database was kept' : 'R2 had no backup yet; a new database was created';
      log(`${state.restore}. It will be uploaded to ${config.r2.bucket}/${config.r2.key}.`);
      return;
    }
    // A local file that changed after the last upload (e.g. the upload failed before a crash) is the newer copy.
    if (local && local.size > 0 && local.mtimeMs > remote.lastModified.getTime()) {
      state.restore = 'The local database was newer than the R2 backup and was kept';
      log(`${state.restore}.`);
      return;
    }
    const obj = await r2.get();
    if (!obj) throw new Error('the backup disappeared from R2 while downloading');
    if (!isSqliteFile(obj.body)) throw new Error(`${config.r2.bucket}/${config.r2.key} is not a SQLite database`);
    const tmp = tmpName('download');
    fs.writeFileSync(tmp, obj.body);
    fs.renameSync(tmp, file);
    rmSidecars(file);
    try { fs.utimesSync(file, obj.lastModified, obj.lastModified); } catch { /* ignore */ }
    state.restore = `Restored from R2 (${obj.body.length} bytes, saved ${obj.lastModified.toISOString()})`;
    log(`${state.restore}.`);
  } catch (e) {
    if (local && local.size > 0) {
      state.restore = `R2 could not be reached at start-up (${e.message}); the local database was kept`;
      state.lastError = e.message; state.lastErrorAt = new Date();
      console.warn(`[backup] ${state.restore}.`);
      return;
    }
    // No local copy and no way to read the backup: stop rather than start empty and later overwrite the backup.
    throw new Error(`Could not restore the database from R2: ${e.message}`);
  }
}

function uploadNow() {
  if (!config.r2.enabled) return Promise.resolve(false);
  clearTimeout(timer); timer = null;
  chain = chain.then(async () => {
    if (busy) { schedule(); return false; }
    state.dirty = false;
    try {
      const buf = await snapshot();
      await r2.put(buf);
      state.lastUploadAt = new Date(); state.lastUploadBytes = buf.length; state.lastError = null; state.lastErrorAt = null;
      return true;
    } catch (e) {
      state.dirty = true;
      state.lastError = e.message; state.lastErrorAt = new Date();
      console.error(`[backup] Upload to R2 failed, retrying in ${RETRY_MS / 1000}s: ${e.message}`);
      schedule(RETRY_MS);
      return false;
    }
  });
  return chain;
}

function schedule(delay = config.r2.syncDelayMs) {
  if (!config.r2.enabled || timer) return;
  timer = setTimeout(() => { timer = null; uploadNow(); }, delay);
  timer.unref();
}

// The database changed: upload a snapshot shortly.
function markDirty() {
  if (!config.r2.enabled) return;
  state.dirty = true;
  schedule();
}

// Upload what is still pending (used on shutdown).
async function flush() {
  if (!config.r2.enabled) return;
  await chain;
  if (state.dirty) await uploadNow();
}

// ---------- manual import ----------
async function inspect(file) {
  const probe = knexLib({ client: 'better-sqlite3', connection: { filename: file }, useNullAsDefault: true });
  try {
    const rows = await probe.raw('PRAGMA integrity_check');
    const first = Array.isArray(rows) && rows[0] ? Object.values(rows[0])[0] : null;
    if (first !== 'ok') throw new BackupError(400, 'The file is damaged (SQLite integrity check failed)');
    for (const t of REQUIRED_TABLES) {
      if (!(await probe.schema.hasTable(t))) throw new BackupError(400, `This is not a Lab Playbook database (no "${t}" table)`);
    }
    const count = async t => Number((await probe(t).count({ n: '*' }).first()).n);
    return { users: await count('users'), techniques: await count('techniques'), templates: await count('templates') };
  } catch (e) {
    if (e instanceof BackupError) throw e;
    throw new BackupError(400, 'The file could not be read as a Lab Playbook database');
  } finally {
    await probe.destroy();
    rmSidecars(file);
  }
}

// Replaces the live database with an uploaded SQLite file. The previous database is kept next to it as
// "<file>.before-import" and is put back automatically if the new one cannot be started.
async function importDatabase(buf) {
  needSqlite();
  if (busy) throw new BackupError(409, 'Another import is running');
  if (!isSqliteFile(buf)) throw new BackupError(400, 'Choose a SQLite database file exported from Lab Playbook');
  const file = db.sqliteFile;
  const incoming = tmpName('import');
  const previous = `${file}.before-import`;
  fs.writeFileSync(incoming, buf);
  let counts;
  try { counts = await inspect(incoming); } catch (e) { rm(incoming); throw e; }

  busy = true;
  try {
    await chain.catch(() => {});
    fs.writeFileSync(previous, await snapshot()); // consistent copy of the current data
    let swapped = false;
    await db.knex.destroy();
    try {
      rmSidecars(file);
      fs.renameSync(incoming, file);
      swapped = true;
    } finally {
      db.knex.initialize(); // always reopen, whatever happened to the files
    }
    try {
      await db.migrate();      // bring an older export up to the current schema
      await db.ensureAdmin();  // the configured admin always exists and is the only admin
    } catch (e) {
      console.error('[backup] Imported database could not be started, putting the previous one back:', e);
      try { await db.knex.destroy(); } catch { /* ignore */ }
      try {
        if (swapped) { rmSidecars(file); fs.copyFileSync(previous, file); }
      } finally {
        db.knex.initialize();
      }
      throw new BackupError(400, 'The imported database could not be started. The previous data was put back.');
    }
  } finally {
    busy = false;
    rm(incoming);
  }
  log(`Database imported by the admin (${counts.users} users, ${counts.techniques} techniques, ${counts.templates} templates).`);
  state.dirty = true;
  const uploaded = await uploadNow();
  return { ...counts, r2: config.r2.enabled ? (uploaded ? 'uploaded' : 'failed') : 'off' };
}

function status() {
  return {
    sqlite: db.isSqlite,
    r2: {
      enabled: config.r2.enabled,
      bucket: config.r2.enabled ? config.r2.bucket : null,
      key: config.r2.enabled ? config.r2.key : null,
      restore: state.restore, pending: state.dirty,
      lastUploadAt: state.lastUploadAt, lastUploadBytes: state.lastUploadBytes,
      lastError: state.lastError, lastErrorAt: state.lastErrorAt
    }
  };
}

module.exports = { restoreOnStart, markDirty, uploadNow, flush, snapshot, importDatabase, status, isBusy: () => busy, isSqliteFile };
