const { categories, articles, adminUsers } = require('./seed-data');
const { nowUtc8String, parsePublishedAt } = require('./datetime');
const { toPostgresSql, normalizeRow, normalizeRows } = require('./sql');

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    sort_order INTEGER DEFAULT 0,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS articles (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    content TEXT DEFAULT '',
    summary TEXT DEFAULT '',
    cover_image TEXT DEFAULT '',
    category_id INTEGER,
    status TEXT DEFAULT 'draft',
    views INTEGER DEFAULT 0,
    is_featured INTEGER DEFAULT 0,
    is_hot INTEGER DEFAULT 0,
    tags TEXT DEFAULT '',
    published_at TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS banners (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    image TEXT NOT NULL,
    link TEXT DEFAULT '',
    sort_order INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS admin_users (
    id SERIAL PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS guests (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    company TEXT DEFAULT '',
    title TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    wechat TEXT DEFAULT '',
    event_name TEXT DEFAULT '',
    registered_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess JSONB NOT NULL,
    expire TIMESTAMPTZ NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS sessions_expire_idx ON sessions (expire)',
  'ALTER TABLE articles ADD COLUMN IF NOT EXISTS published_at TEXT',
  'ALTER TABLE articles ADD COLUMN IF NOT EXISTS created_at TEXT',
  'ALTER TABLE articles ADD COLUMN IF NOT EXISTS updated_at TEXT'
];

function getDatabaseUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}

function createNeonQuery(connectionString) {
  let client = null;
  return async function query(text, params = []) {
    if (!client) {
      const { neon } = require('@neondatabase/serverless');
      client = neon(connectionString);
    }
    const result = await client.query(text, params);
    if (Array.isArray(result)) return result;
    if (result && Array.isArray(result.rows)) return result.rows;
    return [];
  };
}

function createPostgresDb(options = {}) {
  const connectionString = options.connectionString || getDatabaseUrl();
  const query = options.query || (connectionString ? createNeonQuery(connectionString) : null);
  let initPromise = null;

  async function runQuery(text, params = []) {
    if (!query) {
      throw new Error('Postgres query client is not configured');
    }
    return query(text, params);
  }

  async function countOf(table) {
    const rows = await runQuery(`SELECT COUNT(*)::int AS count FROM ${table}`);
    return Number(rows[0] && rows[0].count) || 0;
  }

  async function resetSequence(table) {
    await runQuery(
      `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), (SELECT MAX(id) FROM ${table}) IS NOT NULL)`,
      [table]
    );
  }

  async function seedIfEmpty() {
    if (await countOf('categories') === 0) {
      for (const category of categories) {
        await runQuery(
          `INSERT INTO categories (id, name, description, sort_order, created_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO NOTHING`,
          [category.id, category.name, category.description, category.sort_order, category.created_at]
        );
      }
      await resetSequence('categories');
    }

    if (await countOf('articles') === 0) {
      for (const article of articles) {
        await runQuery(
          `INSERT INTO articles (
            id, title, content, summary, cover_image, category_id, status, views,
            is_featured, is_hot, tags, published_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
          ON CONFLICT (id) DO NOTHING`,
          [
            article.id, article.title, article.content, article.summary, article.cover_image,
            article.category_id, article.status, article.views, article.is_featured, article.is_hot,
            article.tags, article.published_at || article.created_at, article.created_at, article.updated_at
          ]
        );
      }
      await resetSequence('articles');
    }

    if (await countOf('admin_users') === 0) {
      for (const user of adminUsers) {
        await runQuery(
          `INSERT INTO admin_users (id, username, password_hash, created_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (id) DO NOTHING`,
          [user.id, user.username, user.password_hash, user.created_at]
        );
      }
      await resetSequence('admin_users');
    }
  }

  async function init() {
    if (!initPromise) {
      initPromise = (async () => {
        for (const statement of SCHEMA_STATEMENTS) {
          await runQuery(statement);
        }
        await runQuery(`UPDATE articles SET published_at = created_at WHERE published_at IS NULL OR published_at = ''`);
        await seedIfEmpty();
      })().catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    return initPromise;
  }

  function rewriteSql(sql) {
    let text = toPostgresSql(sql);
    if (/^\s*insert\s+into\s+guests\b/i.test(sql) && !/registered_at/i.test(sql)) {
      text = toPostgresSql(
        sql.replace(
          /INSERT INTO guests\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i,
          'INSERT INTO guests ($1, registered_at) VALUES ($2, ?)'
        )
      );
    }
    if (/^\s*insert\s+into\s+articles\b/i.test(sql) && !/created_at/i.test(sql)) {
      text = toPostgresSql(
        sql.replace(
          /INSERT INTO articles\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i,
          'INSERT INTO articles ($1, views, created_at, updated_at) VALUES ($2, 0, ?, ?)'
        )
      );
    }
    if (/^\s*insert\s+into\s+(categories|banners)\b/i.test(sql) && !/created_at/i.test(sql)) {
      text = toPostgresSql(
        sql.replace(
          /INSERT INTO (categories|banners)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i,
          'INSERT INTO $1 ($2, created_at) VALUES ($3, ?)'
        )
      );
    }
    if (/^\s*(insert|update|delete)\s+/i.test(sql) && !/returning\s+/i.test(sql)) {
      text = `${text} RETURNING id`;
    }
    return text;
  }

  function rewriteParams(sql, params) {
    const values = params.slice();
    if (sql.toLowerCase().includes('insert into guests') && !/registered_at/i.test(sql)) {
      values.push(new Date().toISOString().slice(0, 19).replace('T', ' '));
    }
    if (sql.toLowerCase().includes('insert into articles')) {
      const publishedAt = parsePublishedAt(values[9]) || nowUtc8String();
      values[9] = publishedAt;
      if (!/created_at/i.test(sql)) {
        const now = nowUtc8String();
        values.push(now, now);
      }
    }
    if (/insert into (categories|banners)/i.test(sql) && !/created_at/i.test(sql)) {
      values.push(nowUtc8String());
    }
    if (sql.toLowerCase().includes('update articles set') && !sql.toLowerCase().includes('views')) {
      const publishedAt = parsePublishedAt(values[9]);
      if (publishedAt) values[9] = publishedAt;
      else values[9] = values[9] || '';
    }
    return values;
  }

  async function execute(sql, params, mode) {
    await init();
    const text = rewriteSql(sql);
    let values = rewriteParams(sql, params);

    if (sql.toLowerCase().includes('update articles set') && !sql.toLowerCase().includes('views')) {
      const publishedAt = parsePublishedAt(params[9]);
      if (!publishedAt) {
        const id = params[params.length - 1];
        const existing = await runQuery('SELECT published_at, created_at FROM articles WHERE id = $1', [id]);
        values[9] = (existing[0] && (existing[0].published_at || existing[0].created_at)) || nowUtc8String();
      } else {
        values[9] = publishedAt;
      }
    }

    if (/^\s*delete\s+from\s+categories\b/i.test(sql)) {
      await runQuery('UPDATE articles SET category_id = NULL WHERE category_id = $1', [params[0]]);
    }

    const rows = normalizeRows(await runQuery(text, values));
    if (mode === 'all') return rows;
    if (mode === 'get') return rows[0] || null;
    return {
      changes: rows.length,
      lastInsertRowid: rows[0] ? rows[0].id : undefined
    };
  }

  function prepare(sql) {
    return {
      all: (...params) => execute(sql, params, 'all'),
      get: (...params) => execute(sql, params, 'get'),
      run: (...params) => execute(sql, params, 'run')
    };
  }

  return {
    prepare,
    init,
    query: runQuery,
    mode: 'postgres',
    schemaStatements: SCHEMA_STATEMENTS
  };
}

module.exports = {
  SCHEMA_STATEMENTS,
  getDatabaseUrl,
  createNeonQuery,
  createPostgresDb
};
