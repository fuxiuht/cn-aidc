const express = require('express');
const path = require('path');
const session = require('express-session');
const { db } = require('./db');
const { createSessionStore } = require('./lib/session-store');

const app = express();
const PORT = 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(async (req, res, next) => {
  try {
    await db.init();
    next();
  } catch (err) {
    next(err);
  }
});

app.use(session({
  secret: process.env.SESSION_SECRET || 'zhisuan-aidc-2026',
  resave: false,
  saveUninitialized: false,
  store: createSessionStore(db),
  proxy: true,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(process.env.VERCEL)
  }
}));

app.locals.publishTime = function publishTime(item, len) {
  const raw = (item && (item.published_at || item.created_at)) || '';
  return String(raw).replace('T', ' ').slice(0, len || 10);
};

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// Sitemap
app.get('/sitemap.xml', asyncHandler(async (req, res) => {
  const articles = await db.prepare("SELECT id, updated_at FROM articles WHERE status='published' ORDER BY updated_at DESC").all();
  const categories = await db.prepare('SELECT id FROM categories').all();

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  xml += '  <url><loc>http://localhost:3000/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>\n';
  xml += '  <url><loc>http://localhost:3000/about</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>\n';

  categories.forEach(c => {
    xml += `  <url><loc>http://localhost:3000/category/${c.id}</loc><changefreq>daily</changefreq><priority>0.8</priority></url>\n`;
  });

  articles.forEach(a => {
    xml += `  <url><loc>http://localhost:3000/article/${a.id}</loc><lastmod>${(a.updated_at || '').slice(0, 10)}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>\n`;
  });

  xml += '</urlset>';
  res.set('Content-Type', 'application/xml');
  res.send(xml);
}));

const indexRoutes = require('./routes/index');
const adminRoutes = require('./routes/admin');

app.use('/', indexRoutes);
app.use('/admin', adminRoutes);

app.use((req, res) => {
  res.status(404).render('404');
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).send('服务器错误');
});

// Vercel export
module.exports = app;

// Local dev server
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`\n  CN-AIDC智算之心 门户网站已启动`);
    console.log(`  前台: http://localhost:${PORT}`);
    console.log(`  后台: http://localhost:${PORT}/admin`);
    console.log(`  后台账号: admin / admin123\n`);
  });
}
