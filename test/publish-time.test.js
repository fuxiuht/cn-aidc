process.env.NODE_ENV = 'production';

const assert = require('assert');
const test = require('node:test');
const { db, nowUtc8String, parsePublishedAt, publishTimeOf, store, toDatetimeLocal } = require('../db');

function restoreArticle(snapshot) {
  const article = store.articles.find((item) => item.id === snapshot.id);
  if (!article) return;
  Object.assign(article, snapshot);
}

test('发布时间解析接受 datetime-local，并拒绝非法日期', () => {
  assert.strictEqual(parsePublishedAt('2026-04-20T10:00'), '2026-04-20 10:00:00');
  assert.strictEqual(parsePublishedAt('2026-04-20 10:00:08'), '2026-04-20 10:00:08');
  assert.strictEqual(parsePublishedAt('2026-02-31T10:00'), '');
  assert.strictEqual(parsePublishedAt('昨天'), '');
  assert.match(nowUtc8String(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.strictEqual(toDatetimeLocal('2026-04-20 10:00:00'), '2026-04-20T10:00');
});

test('没有 published_at 的历史文章回退到 created_at，并参与排序', async () => {
  store.articles.push({
    id: 900,
    title: '历史文章',
    content: '<p>旧数据</p>',
    summary: '',
    cover_image: '',
    category_id: 1,
    status: 'published',
    views: 0,
    is_featured: 0,
    is_hot: 0,
    tags: '',
    created_at: '2020-01-02 08:30:00',
    updated_at: '2020-01-02 08:30:00'
  });

  try {
    const row = await db.prepare('SELECT * FROM articles WHERE id = ?').get('900');
    assert.strictEqual(row.published_at, '2020-01-02 08:30:00');
    assert.strictEqual(publishTimeOf({ created_at: '2020-01-02 08:30:00' }), '2020-01-02 08:30:00');

    const oldest = await db.prepare(`
      SELECT id FROM articles
      WHERE status = 'published'
      ORDER BY published_at ASC LIMIT 1
    `).all();
    assert.strictEqual(oldest[0].id, 900);
  } finally {
    store.articles = store.articles.filter((item) => item.id !== 900);
  }
});

test('修改发布时间会改变前台倒序，且不改创建时间', async () => {
  const article = store.articles.find((item) => item.id === 8);
  const snapshot = { ...article };
  const update = `UPDATE articles SET title=?, content=?, summary=?, cover_image=?, category_id=?, status=?, tags=?, is_featured=?, is_hot=?, published_at=?, updated_at=? WHERE id=?`;

  try {
    await db.prepare(update).run(
      article.title, article.content, article.summary, article.cover_image,
      article.category_id, article.status, article.tags, article.is_featured, article.is_hot,
      '2026-12-01T09:30', '2026-12-01 09:31:00', article.id
    );
    const saved = await db.prepare('SELECT * FROM articles WHERE id = ?').get(8);
    assert.strictEqual(saved.published_at, '2026-12-01 09:30:00');
    assert.strictEqual(saved.created_at, '2026-03-28 10:00:00');

    await db.prepare(update).run(
      article.title, article.content, article.summary, article.cover_image,
      article.category_id, article.status, article.tags, article.is_featured, article.is_hot,
      '不是时间', '2026-12-01 09:32:00', article.id
    );
    const kept = await db.prepare('SELECT * FROM articles WHERE id = ?').get(8);
    assert.strictEqual(kept.published_at, '2026-12-01 09:30:00');

    const home = await db.prepare(`
      SELECT a.id, a.published_at, c.name as category_name
      FROM articles a
      LEFT JOIN categories c ON a.category_id = c.id
      WHERE a.status = 'published'
      ORDER BY a.published_at DESC
      LIMIT ? OFFSET ?
    `).all(12, 0);
    assert.strictEqual(home[0].id, 8);

    const prev = await db.prepare(`
      SELECT id FROM articles
      WHERE status = 'published' AND published_at > ? AND id != ?
      ORDER BY published_at ASC LIMIT 1
    `).get(kept.published_at, kept.id);
    assert.strictEqual(prev, null);
  } finally {
    restoreArticle(snapshot);
  }
});

test('后台可以修改发布时间，前台按新时间展示和排序', async () => {
  const app = require('../server');
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const article = store.articles.find((item) => item.id === 8);
  const snapshot = { ...article };

  function cookieHeader(res) {
    const list = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie')].filter(Boolean);
    return list.map((item) => item.split(';')[0]).join('; ');
  }

  try {
    const badLogin = await fetch(`${base}/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: 'admin', password: 'wrong' }),
      redirect: 'manual'
    });
    assert.strictEqual(badLogin.status, 200);

    const login = await fetch(`${base}/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: 'admin', password: 'admin123' }),
      redirect: 'manual'
    });
    assert.strictEqual(login.status, 302);
    const cookie = cookieHeader(login);
    assert.ok(cookie);

    const listRes = await fetch(`${base}/admin/articles`, { headers: { cookie } });
    const listHtml = await listRes.text();
    assert.strictEqual(listRes.status, 200);
    assert.match(listHtml, /发布时间/);
    assert.match(listHtml, /2026-04-20 10:00/);
    assert.match(listHtml, /2026-03-28 10:00/);

    const editRes = await fetch(`${base}/admin/articles/edit/8`, { headers: { cookie } });
    const editHtml = await editRes.text();
    assert.match(editHtml, /name="published_at"[^>]*value="2026-03-28T10:00"/);

    const createRes = await fetch(`${base}/admin/articles/new`, { headers: { cookie } });
    const createHtml = await createRes.text();
    const defaultValue = createHtml.match(/name="published_at"[^>]*value="([^"]+)"/);
    assert.ok(defaultValue);
    const expected = toDatetimeLocal(nowUtc8String());
    const toMinutes = (value) => {
      const match = value.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
    };
    assert.ok(Math.abs(toMinutes(defaultValue[1]) - toMinutes(expected)) <= 2 * 60 * 1000);

    const form = new FormData();
    form.set('id', '8');
    form.set('title', article.title);
    form.set('content', article.content);
    form.set('summary', article.summary);
    form.set('category_id', String(article.category_id));
    form.set('status', article.status);
    form.set('tags', article.tags);
    form.set('published_at', '2026-12-01T09:30');
    const saveRes = await fetch(`${base}/admin/articles/save`, {
      method: 'POST',
      headers: { cookie },
      body: form,
      redirect: 'manual'
    });
    assert.strictEqual(saveRes.status, 302);

    const saved = store.articles.find((item) => item.id === 8);
    assert.strictEqual(saved.published_at, '2026-12-01 09:30:00');
    assert.strictEqual(saved.created_at, snapshot.created_at);

    const afterRes = await fetch(`${base}/admin/articles`, { headers: { cookie } });
    const afterHtml = await afterRes.text();
    const editIds = [...afterHtml.matchAll(/\/admin\/articles\/edit\/(\d+)/g)].map((item) => item[1]);
    assert.strictEqual(editIds[0], '8');
    assert.match(afterHtml, /2026-12-01 09:30/);
    assert.match(afterHtml, /2026-03-28 10:00/);

    const homeRes = await fetch(`${base}/`);
    const homeHtml = await homeRes.text();
    const firstId = homeHtml.match(/article-card-featured[\s\S]*?href="\/article\/(\d+)"/);
    assert.strictEqual(firstId[1], '8');
    assert.match(homeHtml, /2026-12-01/);

    const articleRes = await fetch(`${base}/article/8`);
    const articleHtml = await articleRes.text();
    assert.match(articleHtml, /发布时间：2026-12-01 09:30/);

    const categoryRes = await fetch(`${base}/category/2`);
    const categoryHtml = await categoryRes.text();
    const categoryFirst = categoryHtml.match(/article-list[\s\S]*?href="\/article\/(\d+)"/);
    assert.strictEqual(categoryFirst[1], '8');

    const fresh = new FormData();
    fresh.set('title', '新建发布时间测试');
    fresh.set('content', '<p>正文</p>');
    fresh.set('summary', '摘要');
    fresh.set('category_id', '1');
    fresh.set('status', 'published');
    fresh.set('tags', '测试');
    fresh.set('published_at', '2026-11-11T08:15');
    const createSave = await fetch(`${base}/admin/articles/save`, {
      method: 'POST',
      headers: { cookie },
      body: fresh,
      redirect: 'manual'
    });
    assert.strictEqual(createSave.status, 302);
    const created = store.articles.find((item) => item.title === '新建发布时间测试');
    assert.ok(created);
    assert.strictEqual(created.published_at, '2026-11-11 08:15:00');
    assert.notStrictEqual(created.created_at, created.published_at);

    const remove = await fetch(`${base}/admin/articles/delete/${created.id}`, {
      method: 'POST',
      headers: { cookie },
      redirect: 'manual'
    });
    assert.strictEqual(remove.status, 302);
    assert.strictEqual(store.articles.find((item) => item.id === created.id), undefined);
  } finally {
    restoreArticle(snapshot);
    await new Promise((resolve) => server.close(resolve));
  }
});
