'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const knexLib = require('knex');
const config = require('./config');

function makeKnex() {
  if (config.databaseUrl) {
    const ssl = /sslmode=disable/.test(config.databaseUrl) || /@(localhost|127\.0\.0\.1|db|postgres)[:/]/.test(config.databaseUrl)
      ? false : { rejectUnauthorized: false };
    return knexLib({ client: 'pg', connection: { connectionString: config.databaseUrl, ssl }, pool: { min: 0, max: 10 } });
  }
  const file = path.resolve(config.sqlitePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return knexLib({ client: 'better-sqlite3', connection: { filename: file }, useNullAsDefault: true });
}

const knex = makeKnex();
const isSqlite = !config.databaseUrl;
const sqliteFile = isSqlite ? path.resolve(config.sqlitePath) : null;

async function migrate() {
  if (!(await knex.schema.hasTable('users'))) {
    await knex.schema.createTable('users', t => {
      t.increments('id');
      t.string('email', 254).notNullable().unique();
      t.string('name', 120).notNullable().defaultTo('');
      t.string('password_hash', 100).notNullable();
      t.string('role', 16).notNullable().defaultTo('viewer');
      t.boolean('active').notNullable().defaultTo(true);
      t.boolean('must_change_password').notNullable().defaultTo(false);
      t.integer('session_version').notNullable().defaultTo(1);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('last_login_at').nullable();
    });
  }
  if (!(await knex.schema.hasTable('techniques'))) {
    await knex.schema.createTable('techniques', t => {
      t.increments('id');
      t.string('title', 200).notNullable();
      t.string('attack_id', 16).nullable();
      t.string('tactic', 64).notNullable();
      t.text('platforms').notNullable().defaultTo('[]');
      t.string('difficulty', 20).notNullable().defaultTo('Beginner');
      t.integer('est_minutes').nullable();
      t.text('summary').notNullable().defaultTo('');
      t.text('objective').notNullable().defaultTo('');
      t.text('prerequisites').notNullable().defaultTo('');
      t.text('steps').notNullable().defaultTo('[]');
      t.text('verification').notNullable().defaultTo('');
      t.text('detection').notNullable().defaultTo('');
      t.text('cleanup').notNullable().defaultTo('');
      t.text('references').notNullable().defaultTo('[]');
      t.boolean('is_sample').notNullable().defaultTo(false);
      t.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
      t.integer('updated_by').nullable().references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      t.index(['tactic']);
    });
  }
  if (!(await knex.schema.hasTable('templates'))) {
    await knex.schema.createTable('templates', t => {
      t.increments('id');
      t.string('name', 200).notNullable();
      t.text('description').notNullable().defaultTo('');
      t.text('meta').notNullable().defaultTo('{}');
      t.text('technique_ids').notNullable().defaultTo('[]');
      t.integer('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    });
  }
  // One-time links for self-service sign-up and password reset. Only a hash of the link's token is kept.
  if (!(await knex.schema.hasTable('auth_tokens'))) {
    await knex.schema.createTable('auth_tokens', t => {
      t.increments('id');
      t.string('email', 254).notNullable();
      t.string('purpose', 16).notNullable(); // signup | reset
      t.string('name', 120).notNullable().defaultTo('');
      t.string('token_hash', 64).notNullable().unique();
      t.bigInteger('expires_at').notNullable(); // epoch milliseconds
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['email']);
    });
  }
}

async function ensureAdmin() {
  const email = config.adminEmail;
  let admin = await knex('users').where({ email }).first();
  if (!admin) {
    let password = config.adminPassword;
    let generated = false;
    if (!password) { password = crypto.randomBytes(12).toString('base64url'); generated = true; }
    await knex('users').insert({
      email, name: 'Administrator', role: 'admin', active: true,
      password_hash: await bcrypt.hash(password, 12), must_change_password: generated
    });
    if (generated) {
      console.log('='.repeat(72));
      console.log(`[setup] Admin account created: ${email}`);
      console.log(`[setup] One-time password: ${password}`);
      console.log('[setup] Sign in and change it. Set ADMIN_PASSWORD to choose it yourself.');
      console.log('='.repeat(72));
    } else {
      console.log(`[setup] Admin account created: ${email} (password from ADMIN_PASSWORD)`);
    }
  } else {
    const patch = {};
    if (admin.role !== 'admin') patch.role = 'admin';
    if (!admin.active) patch.active = true;
    if (config.adminPasswordReset && config.adminPassword) {
      patch.password_hash = await bcrypt.hash(config.adminPassword, 12);
      patch.session_version = admin.session_version + 1;
      patch.must_change_password = false;
      console.log('[setup] Admin password reset from ADMIN_PASSWORD. Remove ADMIN_PASSWORD_RESET now.');
    }
    if (Object.keys(patch).length) await knex('users').where({ id: admin.id }).update(patch);
  }
  // There is only ever one admin: anyone else holding the role is demoted to editor.
  await knex('users').where('role', 'admin').whereNot('email', email).update({ role: 'editor' });
  return knex('users').where({ email }).first();
}

async function seedSamples(adminId) {
  if (!config.seedSamples) return;
  const count = await knex('techniques').count({ n: '*' }).first();
  if (Number(count.n) > 0) return;
  let samples;
  try { samples = require('./data/sample-techniques'); }
  catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e;
    console.warn('[setup] No sample techniques file (src/data/sample-techniques.js): starting with an empty library.');
    return;
  }
  for (const s of samples) {
    await knex('techniques').insert({
      ...s,
      platforms: JSON.stringify(s.platforms),
      steps: JSON.stringify(s.steps),
      references: JSON.stringify(s.references || []),
      is_sample: true, created_by: adminId, updated_by: adminId
    });
  }
  console.log(`[setup] Added ${samples.length} sample techniques (marked SAMPLE). Set SEED_SAMPLE_TECHNIQUES=false to start empty.`);
}

async function init() {
  await migrate();
  const admin = await ensureAdmin();
  await seedSamples(admin.id);
}

module.exports = { knex, init, migrate, ensureAdmin, isSqlite, sqliteFile };
