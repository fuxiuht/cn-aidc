process.env.NODE_ENV = 'production';
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;

const assert = require('assert');
const test = require('node:test');
const { createPostgresDb, SCHEMA_STATEMENTS } = require('../lib/postgres-db');
const { createFakePg } = require('../test-support/fake-pg');
const { hashPassword } = require('../db');

test('Postgres 模式会幂等建表，并在空表时写入种子数据', async () => {
  const fake = createFakePg();
  const db = createPostgresDb({ query: fake.query });
  await db.init();
  await db.init();

  SCHEMA_STATEMENTS.forEach((statement) => {
    if (/CREATE TABLE IF NOT EXISTS (\w+)/i.test(statement)) {
      const table = statement.match(/CREATE TABLE IF NOT EXISTS (\w+)/i)[1];
      assert.ok(fake.calls.some((call) => call.text.includes(`CREATE TABLE IF NOT EXISTS ${table}`)));
    }
  });

  assert.strictEqual(fake.tables.categories.length, 5);
  assert.strictEqual(fake.tables.articles.length, 8);
  assert.strictEqual(fake.tables.admin_users.length, 1);
  assert.strictEqual(fake.tables.articles[0].published_at, '2026-04-20 10:00:00');
  assert.strictEqual(fake.tables.admin_users[0].password_hash, hashPassword('admin123'));

  const categoryInserts = fake.calls.filter((call) => /^INSERT INTO categories/i.test(call.text));
  await db.init();
  const categoryInsertsAfter = fake.calls.filter((call) => /^INSERT INTO categories/i.test(call.text));
  assert.strictEqual(categoryInsertsAfter.length, categoryInserts.length);
});

test('已有线上数据时不会用种子覆盖分类、文章和管理员', async () => {
  const fake = createFakePg({
    categories: [{ id: 9, name: '线上分类', description: '', sort_order: 1, created_at: '2026-05-01 00:00:00' }],
    articles: [{
      id: 21, title: '线上文章', content: '<p>keep</p>', summary: '', cover_image: '', category_id: 9,
      status: 'published', views: 3, is_featured: 0, is_hot: 0, tags: '', published_at: '2026-05-02 09:00:00',
      created_at: '2026-05-02 08:00:00', updated_at: '2026-05-02 08:00:00'
    }],
    admin_users: [{ id: 3, username: 'editor', password_hash: 'abc', created_at: '2026-05-01 00:00:00' }]
  });
  const db = createPostgresDb({ query: fake.query });
  await db.init();

  assert.strictEqual(fake.tables.categories.length, 1);
  assert.strictEqual(fake.tables.categories[0].name, '线上分类');
  assert.strictEqual(fake.tables.articles.length, 1);
  assert.strictEqual(fake.tables.articles[0].title, '线上文章');
  assert.strictEqual(fake.tables.admin_users[0].username, 'editor');
});

test('Postgres CRUD 会保留 published_at，修改发布时间不改 created_at', async () => {
  const fake = createFakePg();
  const db = createPostgresDb({ query: fake.query });
  await db.init();

  const inserted = await db.prepare(`INSERT INTO articles (title, content, summary, cover_image, category_id, status, tags, is_featured, is_hot, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run('Postgres 文章', '<p>正文</p>', '摘要', '', 2, 'published', '测试', 1, 0, '2026-11-11T08:15');
  assert.ok(inserted.lastInsertRowid);

  const created = await db.prepare('SELECT * FROM articles WHERE id = ?').get(inserted.lastInsertRowid);
  assert.strictEqual(created.published_at, '2026-11-11 08:15:00');
  assert.ok(created.created_at);
  assert.notStrictEqual(created.created_at, created.published_at);

  await db.prepare(`UPDATE articles SET title=?, content=?, summary=?, cover_image=?, category_id=?, status=?, tags=?, is_featured=?, is_hot=?, published_at=?, updated_at=? WHERE id=?`)
    .run(created.title, created.content, created.summary, created.cover_image, created.category_id, created.status, created.tags, created.is_featured, created.is_hot, '2026-12-01T09:30', '2026-12-01 09:31:00', created.id);

  const updated = await db.prepare('SELECT * FROM articles WHERE id = ?').get(created.id);
  assert.strictEqual(updated.published_at, '2026-12-01 09:30:00');
  assert.strictEqual(updated.created_at, created.created_at);

  await db.prepare(`UPDATE articles SET title=?, content=?, summary=?, cover_image=?, category_id=?, status=?, tags=?, is_featured=?, is_hot=?, published_at=?, updated_at=? WHERE id=?`)
    .run(created.title, created.content, created.summary, created.cover_image, created.category_id, created.status, created.tags, created.is_featured, created.is_hot, '不是时间', '2026-12-01 09:32:00', created.id);
  const kept = await db.prepare('SELECT * FROM articles WHERE id = ?').get(created.id);
  assert.strictEqual(kept.published_at, '2026-12-01 09:30:00');

  await db.prepare('UPDATE articles SET views = views + 1 WHERE id = ?').run(created.id);
  const viewed = await db.prepare('SELECT * FROM articles WHERE id = ?').get(created.id);
  assert.strictEqual(viewed.views, 1);

  const listed = await db.prepare('SELECT * FROM articles ORDER BY published_at DESC').all();
  assert.strictEqual(listed[0].id, created.id);

  await db.prepare('DELETE FROM articles WHERE id = ?').run(created.id);
  const missing = await db.prepare('SELECT * FROM articles WHERE id = ?').get(created.id);
  assert.strictEqual(missing, null);
});

test('Postgres 模式支持分类、Banner、嘉宾和管理员查询', async () => {
  const fake = createFakePg();
  const db = createPostgresDb({ query: fake.query });
  await db.init();

  await db.prepare('INSERT INTO categories (name, description, sort_order) VALUES (?, ?, ?)').run('新分类', '描述', 9);
  const categories = await db.prepare('SELECT c.*, (SELECT COUNT(*) FROM articles WHERE category_id = c.id) as article_count FROM categories c ORDER BY sort_order').all();
  assert.ok(categories.some((item) => item.name === '新分类'));

  await db.prepare('INSERT INTO banners (title, image, link, sort_order) VALUES (?, ?, ?, ?)').run('首页图', 'https://example.com/a.png', '/article/1', 1);
  const banners = await db.prepare('SELECT * FROM banners ORDER BY sort_order, id DESC').all();
  assert.strictEqual(banners[0].image, 'https://example.com/a.png');
  await db.prepare('UPDATE banners SET is_active = ? WHERE id = ?').run(0, banners[0].id);
  const active = await db.prepare('SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order, id DESC').all();
  assert.strictEqual(active.length, 0);

  await db.prepare(`INSERT INTO guests (name, company, title, phone, email, wechat, event_name) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run('张三', '智算', '工程师', '13800000000', 'a@example.com', 'wx', '论坛');
  const guests = await db.prepare('SELECT * FROM guests ORDER BY registered_at DESC').all();
  assert.strictEqual(guests[0].name, '张三');
  assert.ok(guests[0].registered_at);

  const admin = await db.prepare('SELECT * FROM admin_users WHERE username = ? AND password_hash = ?')
    .get('admin', hashPassword('admin123'));
  assert.strictEqual(admin.username, 'admin');
});
