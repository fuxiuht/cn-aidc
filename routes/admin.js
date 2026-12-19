const express = require('express');
const router = express.Router();
const { db, hashPassword, nowUtc8String, parsePublishedAt, toDatetimeLocal } = require('../db');
const { uploadSingle, saveUploadedFile } = require('../lib/upload');

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function requireAuth(req, res, next) {
  if (req.session && req.session.adminId) return next();
  res.redirect('/admin/login');
}

router.get('/login', (req, res) => {
  res.render('admin/login', { error: null });
});

router.post('/login', asyncHandler(async (req, res) => {
  const { username, password } = req.body;
  const user = await db.prepare('SELECT * FROM admin_users WHERE username = ? AND password_hash = ?')
    .get(username, hashPassword(password));
  if (user) {
    req.session.adminId = user.id;
    req.session.adminName = user.username;
    res.redirect('/admin');
  } else {
    res.render('admin/login', { error: '用户名或密码错误' });
  }
}));

router.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
});

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const totalArticles = (await db.prepare('SELECT COUNT(*) as count FROM articles').get()).count;
  const publishedArticles = (await db.prepare("SELECT COUNT(*) as count FROM articles WHERE status='published'").get()).count;
  const totalCategories = (await db.prepare('SELECT COUNT(*) as count FROM categories').get()).count;
  const recentArticles = await db.prepare('SELECT * FROM articles ORDER BY published_at DESC LIMIT 5').all();
  res.render('admin/dashboard', { totalArticles, publishedArticles, totalCategories, recentArticles, adminName: req.session.adminName });
}));

router.get('/articles', requireAuth, asyncHandler(async (req, res) => {
  const articles = await db.prepare(`
    SELECT a.*, c.name as category_name
    FROM articles a
    LEFT JOIN categories c ON a.category_id = c.id
    ORDER BY a.published_at DESC
  `).all();
  res.render('admin/articles', { articles, adminName: req.session.adminName });
}));

router.get('/articles/new', requireAuth, asyncHandler(async (req, res) => {
  const categories = await db.prepare('SELECT * FROM categories ORDER BY sort_order').all();
  res.render('admin/article-edit', {
    article: null,
    categories,
    adminName: req.session.adminName,
    publishedAtValue: toDatetimeLocal(nowUtc8String())
  });
}));

router.get('/articles/edit/:id', requireAuth, asyncHandler(async (req, res) => {
  const article = await db.prepare('SELECT * FROM articles WHERE id = ?').get(req.params.id);
  if (!article) return res.redirect('/admin/articles');
  const categories = await db.prepare('SELECT * FROM categories ORDER BY sort_order').all();
  res.render('admin/article-edit', {
    article,
    categories,
    adminName: req.session.adminName,
    publishedAtValue: toDatetimeLocal(article.published_at || article.created_at || nowUtc8String())
  });
}));

router.post('/articles/save', requireAuth, uploadSingle('cover'), asyncHandler(async (req, res) => {
  const { id, title, content, summary, category_id, status, tags } = req.body;
  const uploadedCover = await saveUploadedFile(req.file);
  const cover_image = uploadedCover || (req.body.existing_cover || '');
  const is_featured = req.body.is_featured ? 1 : 0;
  const is_hot = req.body.is_hot ? 1 : 0;
  let publishedAt = parsePublishedAt(req.body.published_at);
  const updatedAt = nowUtc8String();

  if (id) {
    const existing = await db.prepare('SELECT * FROM articles WHERE id = ?').get(id);
    if (!publishedAt) publishedAt = (existing && (existing.published_at || existing.created_at)) || nowUtc8String();
    await db.prepare(`UPDATE articles SET title=?, content=?, summary=?, cover_image=?, category_id=?, status=?, tags=?, is_featured=?, is_hot=?, published_at=?, updated_at=? WHERE id=?`)
      .run(title, content, summary, cover_image, category_id || null, status, tags || '', is_featured, is_hot, publishedAt, updatedAt, id);
  } else {
    if (!publishedAt) publishedAt = nowUtc8String();
    await db.prepare(`INSERT INTO articles (title, content, summary, cover_image, category_id, status, tags, is_featured, is_hot, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(title, content, summary, cover_image, category_id || null, status, tags || '', is_featured, is_hot, publishedAt);
  }
  res.redirect('/admin/articles');
}));

router.post('/articles/delete/:id', requireAuth, asyncHandler(async (req, res) => {
  await db.prepare('DELETE FROM articles WHERE id = ?').run(req.params.id);
  res.redirect('/admin/articles');
}));

router.post('/upload-image', requireAuth, uploadSingle('image'), asyncHandler(async (req, res) => {
  const url = await saveUploadedFile(req.file);
  if (url) {
    res.json({ url });
  } else {
    res.status(400).json({ error: '上传失败' });
  }
}));

// Categories
router.get('/categories', requireAuth, asyncHandler(async (req, res) => {
  const categories = await db.prepare('SELECT c.*, (SELECT COUNT(*) FROM articles WHERE category_id = c.id) as article_count FROM categories c ORDER BY sort_order').all();
  res.render('admin/categories', { categories, adminName: req.session.adminName });
}));

router.post('/categories/save', requireAuth, asyncHandler(async (req, res) => {
  const { id, name, description, sort_order } = req.body;
  if (id) {
    await db.prepare('UPDATE categories SET name=?, description=?, sort_order=? WHERE id=?')
      .run(name, description, sort_order || 0, id);
  } else {
    await db.prepare('INSERT INTO categories (name, description, sort_order) VALUES (?, ?, ?)')
      .run(name, description, sort_order || 0);
  }
  res.redirect('/admin/categories');
}));

router.post('/categories/delete/:id', requireAuth, asyncHandler(async (req, res) => {
  await db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  res.redirect('/admin/categories');
}));

// Banners
router.get('/banners', requireAuth, asyncHandler(async (req, res) => {
  const banners = await db.prepare('SELECT * FROM banners ORDER BY sort_order, id DESC').all();
  res.render('admin/banners', { banners, adminName: req.session.adminName });
}));

router.post('/banners/save', requireAuth, uploadSingle('banner_image'), asyncHandler(async (req, res) => {
  const { title, link, sort_order } = req.body;
  const image = await saveUploadedFile(req.file);
  if (image) {
    await db.prepare('INSERT INTO banners (title, image, link, sort_order) VALUES (?, ?, ?, ?)')
      .run(title, image, link || '', sort_order || 0);
  }
  res.redirect('/admin/banners');
}));

router.post('/banners/toggle/:id', requireAuth, asyncHandler(async (req, res) => {
  const banner = await db.prepare('SELECT is_active FROM banners WHERE id = ?').get(req.params.id);
  if (banner) {
    await db.prepare('UPDATE banners SET is_active = ? WHERE id = ?').run(banner.is_active ? 0 : 1, req.params.id);
  }
  res.redirect('/admin/banners');
}));

router.post('/banners/delete/:id', requireAuth, asyncHandler(async (req, res) => {
  await db.prepare('DELETE FROM banners WHERE id = ?').run(req.params.id);
  res.redirect('/admin/banners');
}));

module.exports = router;
