'use strict';
const crypto = require('crypto');

const env = process.env;

const config = {
  port: parseInt(env.PORT || '3000', 10),
  // The single administrator. Only this email can ever hold the admin role.
  adminEmail: (env.ADMIN_EMAIL || 'nguyenhoaiduc94@gmail.com').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  adminPasswordReset: /^(1|true|yes)$/i.test(env.ADMIN_PASSWORD_RESET || ''),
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
  roles: ['admin', 'editor', 'viewer']
};

if (!config.sessionSecret) {
  config.sessionSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[config] SESSION_SECRET is not set: using a random one. Everyone is signed out when the server restarts.');
}

module.exports = config;
