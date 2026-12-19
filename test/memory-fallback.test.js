process.env.NODE_ENV = 'production';
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
delete process.env.BLOB_READ_WRITE_TOKEN;

const assert = require('assert');
const test = require('node:test');
const { db, store, usingPostgres } = require('../db');

test('未设置数据库环境变量时使用内存存储，init 不会连接外部数据库', async () => {
  assert.strictEqual(usingPostgres(), false);
  assert.strictEqual(db.mode(), 'memory');
  await db.init();
  const categories = await db.prepare('SELECT * FROM categories ORDER BY sort_order').all();
  const articles = await db.prepare('SELECT * FROM articles ORDER BY published_at DESC').all();
  assert.strictEqual(categories.length, 5);
  assert.ok(articles.length >= 8);
  assert.ok(store);
  assert.strictEqual(store.adminUsers[0].username, 'admin');
});

test('内存回退支持分类、Banner 和嘉宾写入', async () => {
  const category = await db.prepare('INSERT INTO categories (name, description, sort_order) VALUES (?, ?, ?)').run('临时分类', '测试', 99);
  const categories = await db.prepare('SELECT c.*, (SELECT COUNT(*) FROM articles WHERE category_id = c.id) as article_count FROM categories c ORDER BY sort_order').all();
  const created = categories.find((item) => item.name === '临时分类');
  assert.ok(created);
  assert.strictEqual(created.article_count, 0);

  await db.prepare('INSERT INTO banners (title, image, link, sort_order) VALUES (?, ?, ?, ?)').run('测试Banner', '/uploads/banner.png', '', 1);
  const banners = await db.prepare('SELECT * FROM banners ORDER BY sort_order, id DESC').all();
  assert.strictEqual(banners[0].image, '/uploads/banner.png');
  await db.prepare('DELETE FROM banners WHERE id = ?').run(banners[0].id);

  await db.prepare(`INSERT INTO guests (name, company, title, phone, email, wechat, event_name) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run('李四', '', '', '', '', '', '');
  const guests = await db.prepare('SELECT * FROM guests ORDER BY registered_at DESC').all();
  assert.ok(guests.some((guest) => guest.name === '李四'));

  await db.prepare('DELETE FROM categories WHERE id = ?').run(created.id);
  assert.strictEqual(category.changes, 1);
});
