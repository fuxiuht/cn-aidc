function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createFakePg(initial = {}) {
  const tables = {
    categories: clone(initial.categories || []),
    articles: clone(initial.articles || []),
    banners: clone(initial.banners || []),
    admin_users: clone(initial.admin_users || []),
    guests: clone(initial.guests || []),
    sessions: clone(initial.sessions || [])
  };
  const calls = [];

  function nextId(rows) {
    return rows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
  }

  function likeMatch(value, pattern) {
    const text = String(value || '');
    const source = String(pattern ?? '');
    const escaped = source.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
    return new RegExp(`^${escaped}$`, 'i').test(text);
  }

  async function query(text, params = []) {
    const sql = String(text).replace(/\s+/g, ' ').trim();
    calls.push({ text: sql, params: params.slice() });

    const create = sql.match(/^CREATE TABLE IF NOT EXISTS (\w+)/i);
    if (create) {
      if (!tables[create[1]]) tables[create[1]] = [];
      return [];
    }
    if (/^CREATE INDEX IF NOT EXISTS/i.test(sql) || /^ALTER TABLE /i.test(sql)) return [];
    if (/^SELECT setval/i.test(sql)) return [{ setval: 1 }];
    if (/^UPDATE articles SET published_at = created_at/i.test(sql)) {
      tables.articles.forEach((article) => {
        if (!article.published_at) article.published_at = article.created_at || '';
      });
      return [];
    }
    if (/^UPDATE articles SET category_id = NULL WHERE category_id = \$1/i.test(sql)) {
      tables.articles.forEach((article) => {
        if (String(article.category_id) === String(params[0])) article.category_id = null;
      });
      return [];
    }

    const count = sql.match(/^SELECT COUNT\(\*\)(?:::int)? AS count FROM (\w+)/i);
    if (count) return [{ count: tables[count[1]].length }];

    if (/^INSERT INTO categories/i.test(sql)) {
      const row = sql.includes('ON CONFLICT')
        ? { id: params[0], name: params[1], description: params[2], sort_order: params[3], created_at: params[4] }
        : { id: nextId(tables.categories), name: params[0], description: params[1], sort_order: Number(params[2]) || 0, created_at: params[3] };
      if (!tables.categories.some((item) => String(item.id) === String(row.id))) tables.categories.push(row);
      return [{ id: row.id }];
    }

    if (/^INSERT INTO articles/i.test(sql) && sql.includes('ON CONFLICT')) {
      const row = {
        id: params[0], title: params[1], content: params[2], summary: params[3], cover_image: params[4],
        category_id: params[5], status: params[6], views: params[7], is_featured: params[8], is_hot: params[9],
        tags: params[10], published_at: params[11], created_at: params[12], updated_at: params[13]
      };
      if (!tables.articles.some((item) => String(item.id) === String(row.id))) tables.articles.push(row);
      return [{ id: row.id }];
    }

    if (/^INSERT INTO articles/i.test(sql)) {
      const row = {
        id: nextId(tables.articles),
        title: params[0] || '',
        content: params[1] || '',
        summary: params[2] || '',
        cover_image: params[3] || '',
        category_id: params[4] == null || params[4] === '' ? null : Number(params[4]),
        status: params[5] || 'draft',
        tags: params[6] || '',
        is_featured: params[7] ? 1 : 0,
        is_hot: params[8] ? 1 : 0,
        published_at: params[9],
        views: params[10] || 0,
        created_at: params[11],
        updated_at: params[12]
      };
      tables.articles.push(row);
      return [{ id: row.id }];
    }

    if (/^INSERT INTO admin_users/i.test(sql)) {
      const row = { id: params[0], username: params[1], password_hash: params[2], created_at: params[3] };
      if (!tables.admin_users.some((item) => String(item.id) === String(row.id))) tables.admin_users.push(row);
      return [{ id: row.id }];
    }

    if (/^INSERT INTO banners/i.test(sql)) {
      const row = {
        id: nextId(tables.banners),
        title: params[0],
        image: params[1],
        link: params[2] || '',
        sort_order: Number(params[3]) || 0,
        created_at: params[4],
        is_active: 1
      };
      tables.banners.push(row);
      return [{ id: row.id }];
    }

    if (/^INSERT INTO guests/i.test(sql)) {
      const row = {
        id: nextId(tables.guests),
        name: params[0],
        company: params[1] || '',
        title: params[2] || '',
        phone: params[3] || '',
        email: params[4] || '',
        wechat: params[5] || '',
        event_name: params[6] || '',
        registered_at: params[7]
      };
      tables.guests.push(row);
      return [{ id: row.id }];
    }

    if (/^INSERT INTO sessions/i.test(sql)) {
      const existing = tables.sessions.find((item) => item.sid === params[0]);
      const row = { sid: params[0], sess: params[1], expire: params[2] };
      if (existing) Object.assign(existing, row);
      else tables.sessions.push(row);
      return [];
    }

    if (/^SELECT sess, expire FROM sessions WHERE sid = \$1/i.test(sql)) {
      return tables.sessions.filter((item) => item.sid === params[0]);
    }
    if (/^DELETE FROM sessions WHERE sid = \$1/i.test(sql)) {
      tables.sessions = tables.sessions.filter((item) => item.sid !== params[0]);
      return [];
    }

    if (/^SELECT published_at, created_at FROM articles WHERE id = \$1/i.test(sql)) {
      return tables.articles.filter((item) => String(item.id) === String(params[0]));
    }

    if (/^SELECT \* FROM articles WHERE id = \$1/i.test(sql) || /^SELECT a\.\*, c\.name as category_name FROM articles a LEFT JOIN categories c ON a\.category_id = c\.id WHERE a\.id = \$1/i.test(sql)) {
      return tables.articles
        .filter((item) => String(item.id) === String(params[0]))
        .map((article) => {
          const category = tables.categories.find((item) => String(item.id) === String(article.category_id));
          return { ...article, category_name: category ? category.name : null };
        });
    }

    if (/^SELECT \* FROM articles ORDER BY published_at DESC/i.test(sql)) {
      return tables.articles.slice().sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')) || b.id - a.id);
    }

    if (/^UPDATE articles SET views = views \+ 1 WHERE id = \$1/i.test(sql)) {
      const article = tables.articles.find((item) => String(item.id) === String(params[0]));
      if (!article) return [];
      article.views = (Number(article.views) || 0) + 1;
      return [{ id: article.id }];
    }

    if (/^UPDATE articles SET title=/i.test(sql)) {
      const id = params[params.length - 1];
      const article = tables.articles.find((item) => String(item.id) === String(id));
      if (!article) return [];
      article.title = params[0];
      article.content = params[1];
      article.summary = params[2];
      article.cover_image = params[3];
      article.category_id = params[4] == null || params[4] === '' ? null : Number(params[4]);
      article.status = params[5];
      article.tags = params[6] || '';
      article.is_featured = params[7] ? 1 : 0;
      article.is_hot = params[8] ? 1 : 0;
      article.published_at = params[9];
      article.updated_at = params[10] || article.updated_at;
      return [{ id: article.id }];
    }

    if (/^DELETE FROM articles WHERE id = \$1/i.test(sql)) {
      const before = tables.articles.length;
      tables.articles = tables.articles.filter((item) => String(item.id) !== String(params[0]));
      return tables.articles.length < before ? [{ id: Number(params[0]) }] : [];
    }

    if (/^SELECT \* FROM categories ORDER BY sort_order/i.test(sql) || /^SELECT \* FROM categories$/i.test(sql)) {
      return tables.categories.slice().sort((a, b) => a.sort_order - b.sort_order);
    }
    if (/^SELECT \* FROM categories WHERE id = \$1/i.test(sql)) {
      return tables.categories.filter((item) => String(item.id) === String(params[0]));
    }
    if (/^SELECT c\.\*/i.test(sql) && /article_count/i.test(sql)) {
      return tables.categories
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((category) => ({
          ...category,
          article_count: tables.articles.filter((article) => String(article.category_id) === String(category.id)).length
        }));
    }
    if (/^UPDATE categories SET/i.test(sql)) {
      const category = tables.categories.find((item) => String(item.id) === String(params[3]));
      if (!category) return [];
      category.name = params[0];
      category.description = params[1];
      category.sort_order = Number(params[2]) || 0;
      return [{ id: category.id }];
    }
    if (/^DELETE FROM categories WHERE id = \$1/i.test(sql)) {
      const before = tables.categories.length;
      tables.categories = tables.categories.filter((item) => String(item.id) !== String(params[0]));
      return tables.categories.length < before ? [{ id: Number(params[0]) }] : [];
    }

    if (/^SELECT \* FROM banners/i.test(sql)) {
      let rows = tables.banners.slice();
      if (/is_active = 1/i.test(sql)) rows = rows.filter((item) => Number(item.is_active) === 1);
      if (/WHERE id = \$1/i.test(sql)) rows = rows.filter((item) => String(item.id) === String(params[0]));
      rows.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || b.id - a.id);
      return rows;
    }
    if (/^SELECT is_active FROM banners WHERE id = \$1/i.test(sql)) {
      return tables.banners.filter((item) => String(item.id) === String(params[0]));
    }
    if (/^UPDATE banners SET is_active/i.test(sql)) {
      const banner = tables.banners.find((item) => String(item.id) === String(params[1]));
      if (!banner) return [];
      banner.is_active = params[0] ? 1 : 0;
      return [{ id: banner.id }];
    }
    if (/^DELETE FROM banners WHERE id = \$1/i.test(sql)) {
      const before = tables.banners.length;
      tables.banners = tables.banners.filter((item) => String(item.id) !== String(params[0]));
      return tables.banners.length < before ? [{ id: Number(params[0]) }] : [];
    }

    if (/^SELECT \* FROM admin_users WHERE username = \$1 AND password_hash = \$2/i.test(sql)) {
      return tables.admin_users.filter((user) => user.username === params[0] && user.password_hash === params[1]);
    }

    if (/^SELECT \* FROM guests ORDER BY registered_at DESC/i.test(sql)) {
      return tables.guests.slice().sort((a, b) => String(b.registered_at || '').localeCompare(String(a.registered_at || '')));
    }

    if (/FROM articles/i.test(sql) && /ILIKE/i.test(sql)) {
      return tables.articles.filter((article) => (
        likeMatch(article.title, params[0]) || likeMatch(article.summary, params[1] || params[0]) || likeMatch(article.tags, params[2] || params[0])
      ));
    }

    throw new Error(`FakePg 未处理 SQL: ${sql}`);
  }

  return { query, tables, calls };
}

module.exports = { createFakePg };
