const crypto = require('crypto');
const { createMemoryDb } = require('./lib/memory-db');
const { createPostgresDb, getDatabaseUrl } = require('./lib/postgres-db');
const { nowUtc8String, toDatetimeLocal, parsePublishedAt, publishTimeOf } = require('./lib/datetime');

// 有 DATABASE_URL / POSTGRES_URL 时走 Neon Postgres；否则回退到进程内存，方便本地和测试。
// 连接与建表都是惰性的，require 本模块不会在构建阶段访问数据库。
let backend = null;
let memoryBackend = null;

function usingPostgres() {
  return Boolean(getDatabaseUrl());
}

function getBackend() {
  if (usingPostgres()) {
    if (!backend || backend.mode !== 'postgres') {
      backend = createPostgresDb();
    }
    return backend;
  }
  if (!memoryBackend) memoryBackend = createMemoryDb();
  backend = memoryBackend;
  return backend;
}

const db = {
  prepare(sql) {
    return getBackend().prepare(sql);
  },
  async init() {
    return getBackend().init();
  },
  async query(text, params) {
    const current = getBackend();
    if (typeof current.query === 'function') return current.query(text, params);
    throw new Error('当前存储后端不支持原始 SQL 查询');
  },
  mode() {
    return getBackend().mode;
  }
};

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

function getStore() {
  const current = getBackend();
  return current.store || null;
}

module.exports = {
  db,
  hashPassword,
  nowUtc8String,
  toDatetimeLocal,
  parsePublishedAt,
  publishTimeOf,
  usingPostgres,
  getStore,
  get store() {
    return getStore();
  }
};
