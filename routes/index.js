const express = require('express');
const router = express.Router();
const { db } = require('../db');

const PER_PAGE = 12;

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

async function getAllTags() {
  const rows = await db.prepare("SELECT tags FROM articles WHERE status='published' AND tags != ''").all();
  const tagMap = {};
  rows.forEach(r => {
    r.tags.split(',').forEach(t => {
      t = t.trim();
      if (t) tagMap[t] = (tagMap[t] || 0) + 1;
    });
  });
  return Object.entries(tagMap).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

async function getHotArticles(limit = 10) {
  return db.prepare(`
    SELECT id, title, views, cover_image, created_at FROM articles
    WHERE status = 'published'
    ORDER BY views DESC LIMIT ?
  `).all(limit);
}

async function getCategories() {
  return db.prepare('SELECT * FROM categories ORDER BY sort_order').all();
}

router.get('/', asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const offset = (page - 1) * PER_PAGE;

  const totalCount = (await db.prepare("SELECT COUNT(*) as count FROM articles WHERE status='published'").get()).count;
  const totalPages = Math.ceil(totalCount / PER_PAGE);

  const articles = await db.prepare(`
    SELECT a.*, c.name as category_name
    FROM articles a
    LEFT JOIN categories c ON a.category_id = c.id
    WHERE a.status = 'published'
    ORDER BY a.published_at DESC
    LIMIT ? OFFSET ?
  `).all(PER_PAGE, offset);

  const featuredArticles = await db.prepare(`
    SELECT a.*, c.name as category_name
    FROM articles a
    LEFT JOIN categories c ON a.category_id = c.id
    WHERE a.status = 'published' AND a.is_featured = 1
    ORDER BY a.published_at DESC LIMIT 5
  `).all();

  const banners = await db.prepare("SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order, id DESC").all();

  const categories = await getCategories();
  const hotArticles = await getHotArticles();
  const tags = (await getAllTags()).slice(0, 20);

  const categoryArticles = [];
  for (const cat of categories) {
    const catArticles = await db.prepare(`
      SELECT a.id, a.title, a.summary, a.cover_image, a.created_at, a.published_at, a.views
      FROM articles a WHERE a.category_id = ? AND a.status = 'published'
      ORDER BY a.published_at DESC LIMIT 4
    `).all(cat.id);
    if (catArticles.length > 0) categoryArticles.push({ ...cat, articles: catArticles });
  }

  res.render('index', {
    articles, categories, featuredArticles, banners, hotArticles, tags,
    categoryArticles, page, totalPages, totalCount
  });
}));

router.get('/article/:id', asyncHandler(async (req, res) => {
  const article = await db.prepare(`
    SELECT a.*, c.name as category_name
    FROM articles a
    LEFT JOIN categories c ON a.category_id = c.id
    WHERE a.id = ?
  `).get(req.params.id);
  if (!article) return res.status(404).render('404');

  await db.prepare('UPDATE articles SET views = views + 1 WHERE id = ?').run(req.params.id);
  article.views += 1;

  const related = await db.prepare(`
    SELECT id, title, cover_image, created_at, published_at, views FROM articles
    WHERE category_id = ? AND id != ? AND status = 'published'
    ORDER BY published_at DESC LIMIT 5
  `).all(article.category_id, article.id);

  const publishedAt = article.published_at || article.created_at;
  const prevArticle = await db.prepare(`
    SELECT id, title FROM articles
    WHERE status = 'published' AND published_at > ? AND id != ?
    ORDER BY published_at ASC LIMIT 1
  `).get(publishedAt, article.id);

  const nextArticle = await db.prepare(`
    SELECT id, title FROM articles
    WHERE status = 'published' AND published_at < ? AND id != ?
    ORDER BY published_at DESC LIMIT 1
  `).get(publishedAt, article.id);

  const hotArticles = await getHotArticles();
  const categories = await getCategories();

  res.render('article', { article, related, prevArticle, nextArticle, hotArticles, categories });
}));

router.get('/category/:id', asyncHandler(async (req, res) => {
  const category = await db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
  if (!category) return res.status(404).render('404');

  const page = Math.max(1, parseInt(req.query.page) || 1);
  const offset = (page - 1) * PER_PAGE;
  const totalCount = (await db.prepare("SELECT COUNT(*) as count FROM articles WHERE category_id = ? AND status='published'").get(req.params.id)).count;
  const totalPages = Math.ceil(totalCount / PER_PAGE);

  const articles = await db.prepare(`
    SELECT a.*, c.name as category_name
    FROM articles a
    LEFT JOIN categories c ON a.category_id = c.id
    WHERE a.category_id = ? AND a.status = 'published'
    ORDER BY a.published_at DESC
    LIMIT ? OFFSET ?
  `).all(req.params.id, PER_PAGE, offset);

  const categories = await getCategories();
  const hotArticles = await getHotArticles();
  const tags = (await getAllTags()).slice(0, 20);

  res.render('category', { category, articles, categories, hotArticles, tags, page, totalPages });
}));

router.get('/search', asyncHandler(async (req, res) => {
  const q = (req.query.q || '').trim();
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const offset = (page - 1) * PER_PAGE;
  let articles = [];
  let totalCount = 0;
  let totalPages = 0;

  if (q) {
    const like = `%${q}%`;
    totalCount = (await db.prepare("SELECT COUNT(*) as count FROM articles WHERE status='published' AND (title LIKE ? OR summary LIKE ? OR tags LIKE ?)").get(like, like, like)).count;
    totalPages = Math.ceil(totalCount / PER_PAGE);
    articles = await db.prepare(`
      SELECT a.*, c.name as category_name
      FROM articles a
      LEFT JOIN categories c ON a.category_id = c.id
      WHERE a.status = 'published' AND (a.title LIKE ? OR a.summary LIKE ? OR a.tags LIKE ?)
      ORDER BY a.published_at DESC
      LIMIT ? OFFSET ?
    `).all(like, like, like, PER_PAGE, offset);
  }

  const categories = await getCategories();
  const hotArticles = await getHotArticles();
  res.render('search', { q, articles, categories, hotArticles, page, totalPages, totalCount });
}));

router.get('/tag/:name', asyncHandler(async (req, res) => {
  const tagName = req.params.name;
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const offset = (page - 1) * PER_PAGE;
  const like = `%${tagName}%`;

  const totalCount = (await db.prepare("SELECT COUNT(*) as count FROM articles WHERE status='published' AND tags LIKE ?").get(like)).count;
  const totalPages = Math.ceil(totalCount / PER_PAGE);

  const articles = await db.prepare(`
    SELECT a.*, c.name as category_name
    FROM articles a
    LEFT JOIN categories c ON a.category_id = c.id
    WHERE a.status = 'published' AND a.tags LIKE ?
    ORDER BY a.published_at DESC
    LIMIT ? OFFSET ?
  `).all(like, PER_PAGE, offset);

  const categories = await getCategories();
  const hotArticles = await getHotArticles();
  const tags = (await getAllTags()).slice(0, 20);

  res.render('tag', { tagName, articles, categories, hotArticles, tags, page, totalPages, totalCount });
}));

router.get('/about', asyncHandler(async (req, res) => {
  const categories = await getCategories();
  res.render('about', { categories });
}));

// 嘉宾注册页面
router.get('/register', asyncHandler(async (req, res) => {
  const categories = await getCategories();
  res.render('register', { categories, success: null, error: null });
}));

// 提交注册
router.post('/register', asyncHandler(async (req, res) => {
  const { name, company, title, phone, email, wechat, event_name } = req.body;

  if (!name) {
    const categories = await getCategories();
    return res.render('register', { categories, success: null, error: '请填写姓名' });
  }

  try {
    await db.prepare(`
      INSERT INTO guests (name, company, title, phone, email, wechat, event_name)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(name, company || '', title || '', phone || '', email || '', wechat || '', event_name || '');

    const categories = await getCategories();
    res.render('register', { categories, success: '报名成功！感谢您的参与，届时请准时到场。', error: null });
  } catch (err) {
    const categories = await getCategories();
    res.render('register', { categories, success: null, error: '提交失败，请稍后重试' });
  }
}));

// 管理后台：查看注册列表
router.get('/admin/guests', asyncHandler(async (req, res) => {
  if (!req.session || !req.session.adminId) {
    return res.redirect('/admin/login');
  }

  const guests = await db.prepare(`
    SELECT * FROM guests ORDER BY registered_at DESC
  `).all();

  const totalCount = guests.length;
  const categories = await getCategories();

  res.render('admin/guests', { guests, totalCount, categories, adminName: req.session.adminName });
}));

module.exports = router;
